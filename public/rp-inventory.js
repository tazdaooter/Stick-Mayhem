// ============================================================================
// ROLE PLAY — FiveM-style inventory, containers, dumpsters, wardrobe, money
// ----------------------------------------------------------------------------
// Built as its own file so the game page only needs small hooks. Everything is
// drawn in code (no art assets): boxed dark panels (ox_inventory look), a grid
// of item slots with counts, a weight bar, the first row as the hotbar (guns in
// that row are the ones that can be drawn), drag and drop between slots and
// containers (backpack, dumpsters, wardrobe, ground), guns as items with their
// own random/default attachments, exclusive holster state, live ammo, a real
// blunt she smokes in her left hand, ground drops and cash.
//
// Online (Role Play room) the server is the source of truth for cash, the
// inventory and every shared container; the snapshot is saved through the
// room ("rp") so a persistent server keeps it between visits.
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const SLOTS = 30;            // 3 rows of 10: row 1 is the hotbar
  const ROW = 10;
  const WEIGHT_MAX = 60;       // kg
  const PACK_SLOTS = 16;
  const STASH_SLOTS = 20;

  // ---- item registry -------------------------------------------------------
  // icon: short code drawn in the slot box; col: its box colour
  const ITEMS = {
    money: { name: 'CASH', col: '#2f9a52', code: '$', stack: 100000, w: 0, kind: 'cash' },
    greenleaf: { name: 'GREEN LEAF', col: '#3f7d33', code: 'GL', stack: 50, w: 0.05, kind: 'leaf', price: 60 },
    blunt: { name: 'BLUNT', col: '#4f7a3a', code: 'BL', stack: 5, w: 0.02, kind: 'blunt', price: 0 },
    lean: { name: 'CUP OF LEAN', col: '#7a4fb0', code: 'LC', stack: 5, w: 0.3, kind: 'lean', price: 90 },
    water: { name: 'WATER', col: '#2f6aa8', code: 'WA', stack: 10, w: 0.5, kind: 'food', heal: 15, thirst: 45, price: 8 },
    snack: { name: 'SNACK', col: '#b7752a', code: 'SN', stack: 10, w: 0.1, kind: 'food', heal: 10, hunger: 35, price: 5 },
    bandage: { name: 'BANDAGE', col: '#c8bda6', code: 'BD', stack: 10, w: 0.05, kind: 'heal', heal: 25, price: 15 },
    medkit: { name: 'MEDKIT', col: '#b83a3a', code: 'MK', stack: 5, w: 0.6, kind: 'heal', heal: 80, price: 60 },
    ammo_pistol: { name: 'PISTOL AMMO', col: '#8a6a2a', code: 'AP', stack: 200, w: 0.01, kind: 'ammo', ammo: 'pistol', count: 30, price: 1 },
    ammo_rifle: { name: 'RIFLE AMMO', col: '#8a6a2a', code: 'AR', stack: 200, w: 0.02, kind: 'ammo', ammo: 'rifle', count: 30, price: 1.5 },
    lighter: { name: 'LIGHTER', col: '#c0392b', code: 'LT', stack: 5, w: 0.02, kind: 'misc', price: 12 },
    wrap: { name: 'BLUNT WRAP', col: '#6b8e4a', code: 'WR', stack: 10, w: 0.01, kind: 'wrap', price: 6 },
    fuel: { name: 'FUEL CAN', col: '#b04a2a', code: 'FU', stack: 5, w: 1.5, kind: 'fuel', price: 40 },
    repairkit: { name: 'REPAIR KIT', col: '#5a6a7a', code: 'RK', stack: 3, w: 1.2, kind: 'repair', price: 150 }
  };
  const WEAPONS = {
    deagle: { name: 'DEAGLE', ammo: 'pistol', w: 1.4 },
    g17: { name: 'G17', ammo: 'pistol', w: 0.9 },
    magnum: { name: 'MAGNUM', ammo: 'pistol', w: 1.2 },
    m4: { name: 'M4', ammo: 'rifle', w: 3.0 },
    ak47: { name: 'AK-47', ammo: 'rifle', w: 3.4 },
    mp5: { name: 'MP5', ammo: 'rifle', w: 2.6 },
    p90: { name: 'P90', ammo: 'rifle', w: 2.8 },
    shotgun: { name: 'SHOTGUN', ammo: 'rifle', w: 3.2 },
    sniper: { name: 'SNIPER', ammo: 'rifle', w: 4.2 }
  };
  const GUN_IDS = Object.keys(WEAPONS);
  const ATT_SLOTS = 5;

  function rndAttach(gun) {
    // every found / bought gun rolls its own random attachments (the FiveM
    // rule): five digits, 0 = empty; seen guns are a bit more likely to carry
    let s = '';
    for (let i = 0; i < ATT_SLOTS; i++) {
      const r = Math.random();
      if (WEAPONS[gun].ammo === 'pistol') s += r < 0.72 ? '0' : String(1 + Math.floor(Math.random() * 2));
      else s += r < 0.5 ? '0' : String(1 + Math.floor(Math.random() * 3));
    }
    return s;
  }
  let itemSeq = 0;
  function newUid(p) {
    itemSeq++;
    return (p || 'i') + Date.now().toString(36) + (itemSeq % 46656).toString(36);
  }
  function makeGunItem(gun, attach) {
    const w = WEAPONS[gun] || WEAPONS.deagle;
    return {
      uid: 'g' + Date.now().toString(36) + (itemSeq % 97),
      id: 'weapon', gun: gun, attach: attach || rndAttach(gun),
      count: 1, ammo: w.ammo === 'pistol' ? 12 : 20
    };
  }
  function clothesStyle(it) {
    // owned clothes carry their style as an index into CLOTHES_SLOTS[slot]
    const slot = String(it.id).slice(5);
    const list = (typeof CLOTHES_SLOTS === 'object' && CLOTHES_SLOTS[slot]) || [];
    const n = parseInt(it.style, 10);
    return (n >= 0 && n < list.length) ? list[n] : null;
  }
  function itemDef(it) {
    if (!it) return null;
    if (it.id === 'weapon') {
      const w = WEAPONS[it.gun] || WEAPONS.deagle;
      return { name: w.name, col: '#3a3d45', code: w.name.slice(0, 2), kind: 'weapon', w: w.w, stack: 1 };
    }
    if (String(it.id).indexOf('wear_') === 0) {
      const slot = String(it.id).slice(5);
      const st = clothesStyle(it);
      const lab = st ? ((typeof CLOTHES_LABELS === 'object' && CLOTHES_LABELS[st]) || slot.toUpperCase()) : slot.toUpperCase();
      return { name: lab, col: '#6a5aa0', code: slot.slice(0, 2).toUpperCase(), kind: 'wear', w: 0, stack: 1, slot: slot, style: st };
    }
    return ITEMS[it.id] || { name: String(it.id).toUpperCase(), col: '#444', code: '??', kind: 'misc', w: 0.1, stack: 1 };
  }
  function sameStack(a, b) {
    if (!a || !b) return false;
    if (a.id !== b.id) return false;
    if (a.id === 'weapon') return a.gun === b.gun;
    if (String(a.id).indexOf('wear_') === 0) return a.style === b.style;
    return true;
  }
  function stackOf(it) {
    const def = itemDef(it);
    return def.stack || 1;
  }

  // ---- state ---------------------------------------------------------------
  const RP = {
    ready: false, open: false, money: 10000, bank: 0, hunger: 100, thirst: 100,
    inv: new Array(SLOTS).fill(null),       // slot -> item or null
    pack: new Array(PACK_SLOTS).fill(null), // backpack (nested)
    stash: new Array(STASH_SLOTS).fill(null), // safehouse stash
    hot: -1,                                // drawn gun slot (-1 = empty hands)
    lastGun: -1,
    box: null,                              // open container {id,title,sub,slots,kind,server}
    packOpen: false,
    saveAcc: 0, dirty: true, drag: null
  };
  window.RP_INV = RP;

  // ---- helpers -------------------------------------------------------------
  function findSlot(slots, uid) {
    for (let i = 0; i < slots.length; i++) if (slots[i] && slots[i].uid === uid) return i;
    return -1;
  }
  function weightOf(slots) {
    let w = 0;
    for (let i = 0; i < slots.length; i++) {
      const it = slots[i]; if (!it) continue;
      const def = itemDef(it);
      w += (def.w || 0) * (it.count || 1);
    }
    return w;
  }
  function firstEmpty(slots, from) {
    for (let i = (from || 0); i < slots.length; i++) if (!slots[i]) return i;
    for (let i = 0; i < (from || 0); i++) if (!slots[i]) return i;
    return -1;
  }
  function addTo(slots, it, from) {
    const def = itemDef(it);
    const max = Math.max(1, def.stack || 1);
    // stack first (same id, same gun/style, room in the stack)
    if (max > 1) {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (!s || !sameStack(s, it)) continue;
        const room = max - (s.count || 1);
        if (room <= 0) continue;
        const put = Math.min(room, it.count || 1);
        s.count = (s.count || 1) + put;
        it.count = (it.count || 1) - put;
        if ((it.count || 0) <= 0) return true;
      }
    }
    // the rest goes into empty slots, split to the stack size: a box of 25
    // waters fills two full stacks and a part stack, never a stack over the cap
    let need = Math.ceil((it.count || 1) / max);
    let free = 0;
    for (let i = 0; i < slots.length; i++) if (!slots[i]) free++;
    if (free < need) return false;
    while ((it.count || 0) > 0) {
      const at = firstEmpty(slots, from);
      if (at < 0) break;
      const put = Math.min(max, it.count || 1);
      slots[at] = { ...it, count: put };
      it.count = (it.count || 1) - put;
    }
    return true;
  }
  function countOf(slots, it) {
    // is there room for this item? (stack room or an empty slot)
    const def = itemDef(it);
    let need = it.count || 1;
    if ((def.stack || 1) > 1) {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (!s || !sameStack(s, it)) continue;
        need -= Math.max(0, (def.stack || 1) - (s.count || 1));
        if (need <= 0) return true;
      }
    }
    let empty = 0;
    for (let i = 0; i < slots.length; i++) if (!slots[i]) empty++;
    return empty >= Math.ceil(need / Math.max(1, def.stack || 1));
  }
  // ---- local save: her guns, clothes and cash stay on this device -----------
  // Everything she owns is written to this phone's storage: a gun picked up,
  // bought or found in the trash is still hers after the page is closed, with
  // its own ammo and attachments, and so are her clothes, cash and bank
  const SAVE_KEY = 'sm_rp_save_v1';
  function itemPack(it) {
    return it ? { uid: it.uid, id: it.id, gun: it.gun, attach: it.attach, style: it.style, count: it.count, ammo: it.ammo } : null;
  }
  function itemUnpack(it, i) {
    if (!it || !it.id) return null;
    return { uid: it.uid || ('s' + i), id: it.id, gun: it.gun, attach: it.attach, style: it.style, count: it.count || 1, ammo: it.ammo };
  }
  function saveLocal() {
    if (!RP.ready) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 1, money: RP.money | 0, bank: RP.bank | 0, hunger: RP.hunger, thirst: RP.thirst,
        inv: RP.inv.map(itemPack), pack: RP.pack.map(itemPack), stash: RP.stash.map(itemPack)
      }));
    } catch (_) {}
  }
  function readLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      return (raw && raw.v === 1 && Array.isArray(raw.inv)) ? raw : null;
    } catch (_) { return null; }
  }
  function applySavedItems(s) {
    if (!s || typeof s !== 'object') return;
    if (typeof s.money === 'number') RP.money = s.money | 0;
    if (typeof s.bank === 'number') RP.bank = s.bank | 0;
    if (typeof s.hunger === 'number') RP.hunger = s.hunger;
    if (typeof s.thirst === 'number') RP.thirst = s.thirst;
    if (Array.isArray(s.inv) && s.inv.length) {
      RP.inv = new Array(SLOTS).fill(null);
      for (let i = 0; i < Math.min(SLOTS, s.inv.length); i++) RP.inv[i] = itemUnpack(s.inv[i], i);
    }
    if (Array.isArray(s.pack) && s.pack.length) {
      RP.pack = new Array(PACK_SLOTS).fill(null);
      for (let i = 0; i < Math.min(PACK_SLOTS, s.pack.length); i++) RP.pack[i] = s.pack[i] && s.pack[i].id ? { ...s.pack[i] } : null;
    }
    if (Array.isArray(s.stash) && s.stash.length) {
      RP.stash = new Array(STASH_SLOTS).fill(null);
      for (let i = 0; i < Math.min(STASH_SLOTS, s.stash.length); i++) RP.stash[i] = s.stash[i] && s.stash[i].id ? { ...s.stash[i] } : null;
    }
  }

  function giveItem(it, silent) {
    if (!it || !it.id) return false;
    if (it.id === 'money') { RP.money += it.count || 0; RP.dirty = true; syncHud(); return true; }
    // the first row is the holster bar: a new gun fills an open slot below it
    // (row 2 or 3), never a hotbar gun or anything else in the first row
    const ok = addTo(RP.inv, it, it.id === 'weapon' ? ROW : 0);
    if (ok) {
      RP.dirty = true; render(); syncHud();
      if (typeof window.playPickupBlip === 'function' && !silent) window.playPickupBlip();
    } else if (!silent && typeof window.showRpToast === 'function') window.showRpToast('INVENTORY FULL');
    return ok;
  }
  function removeFrom(slots, i, n) {
    const it = slots[i]; if (!it) return null;
    const take = Math.min(n || 1, it.count || 1);
    const out = { ...it, count: take };
    if ((it.count || 1) > take) it.count = (it.count || 1) - take;
    else slots[i] = null;
    // a gun that leaves the first row (sold, used up, given away) is holstered
    if (slots === RP.inv && i === RP.hot && (!slots[i] || slots[i].id !== 'weapon')) {
      try { holsterAll(); } catch (_) {}
    }
    RP.dirty = true;
    return out;
  }
  function removeById(id, n) {
    // take rounds / items of one id out of the inventory (ammo for a reload)
    let need = n;
    for (let i = 0; i < SLOTS && need > 0; i++) {
      const it = RP.inv[i];
      if (!it || it.id !== id) continue;
      const take = Math.min(need, it.count || 1);
      if ((it.count || 1) > take) it.count = (it.count || 1) - take;
      else RP.inv[i] = null;
      need -= take;
    }
    if (need !== n) { RP.dirty = true; render(); }
    return n - need;
  }
  function countId(id) {
    let c = 0;
    for (let i = 0; i < SLOTS; i++) {
      const it = RP.inv[i];
      if (it && it.id === id) c += it.count || 1;
    }
    return c;
  }

  // ---- server apply (authoritative cash / inventory) -----------------------
  function onServerApply(d) {
    if (!d || typeof d !== 'object') return;
    if (typeof d.money === 'number' && isFinite(d.money)) RP.money = d.money | 0;
    if (typeof d.bank === 'number' && isFinite(d.bank)) RP.bank = d.bank | 0;
    if (Array.isArray(d.inv)) {
      const keepHot = RP.hot >= 0 ? RP.inv[RP.hot] : null;
      const newInv = new Array(SLOTS).fill(null);
      for (let i = 0; i < Math.min(SLOTS, d.inv.length); i++) {
        const it = d.inv[i];
        if (it && it.id) newInv[i] = { ...it };
      }
      RP.inv = newInv;
      // the drawn gun may have been moved out of the first row: holster it
      const g = RP.hot >= 0 ? RP.inv[RP.hot] : null;
      if (RP.hot >= 0 && (!g || g.id !== 'weapon' || (keepHot && g.uid !== keepHot.uid) || RP.hot >= ROW)) holsterAll();
      if (RP.hot >= 0 && RP.inv[RP.hot] && RP.inv[RP.hot].id === 'weapon' && typeof state !== 'undefined' && state && state.ammo !== undefined) {
        RP.inv[RP.hot].ammo = state.ammo | 0;
      }
    }
    if (Array.isArray(d.pack)) {
      RP.pack = new Array(PACK_SLOTS).fill(null);
      for (let i = 0; i < Math.min(PACK_SLOTS, d.pack.length); i++) {
        if (d.pack[i] && d.pack[i].id) RP.pack[i] = { ...d.pack[i] };
      }
    }
    if (Array.isArray(d.stash)) {
      RP.stash = new Array(STASH_SLOTS).fill(null);
      for (let i = 0; i < Math.min(STASH_SLOTS, d.stash.length); i++) {
        if (d.stash[i] && d.stash[i].id) RP.stash[i] = { ...d.stash[i] };
      }
    }
    RP.dirty = true;
    render(); syncHud();
  }

  // ---- weapon / holster wiring (the FiveM rule) -----------------------------
  // The first row is the hotbar: only a gun in the first row can be drawn. The
  // state is exclusive (in hand <-> holstered): picking a slot holsters what
  // she holds and draws what was picked; empty hands put the gun away.
  function gunInSlot(i) {
    const it = RP.inv[i];
    return (it && it.id === 'weapon') ? it : null;
  }
  function drawnGun() {
    return (RP.hot >= 0 && RP.hot < ROW) ? gunInSlot(RP.hot) : null;
  }
  // keep the hotbar's drawn gun in step with what the game holds: the SWAP
  // button and the game's weapon slots change the gun in hand on their own,
  // so the inventory follows the hand (highlight + ammo of the right gun)
  function syncHotWithHand() {
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') return;
    // the holster bar is the first row only: a slot that is empty or no longer
    // holds a gun (moved, sold, dropped) holsters what was in her hand
    if (RP.hot >= 0) {
      const held = RP.inv[RP.hot];
      if (RP.hot >= ROW || !held || held.id !== 'weapon') { holsterAll(); return; }
    }
    let wantGun = null;
    try {
      if (!state.rpHands && !state.usingKnife) {
        wantGun = loadoutState[loadoutState.activeSlot] || loadoutState.primary;
      }
    } catch (_) { return; }
    if (!wantGun) {
      if (RP.hot >= 0) { RP.hot = -1; RP.dirty = true; syncHud(); if (RP.open) render(); }
      return;
    }
    const cur = RP.hot >= 0 ? RP.inv[RP.hot] : null;
    if (cur && cur.id === 'weapon' && cur.gun === wantGun) return;
    let slot = -1;
    for (let i = 0; i < ROW; i++) {
      const it = RP.inv[i];
      if (it && it.id === 'weapon' && it.gun === wantGun) { slot = i; break; }
    }
    if (slot === RP.hot) return;
    RP.hot = slot;
    RP.dirty = true;
    syncHud();
    if (RP.open) render();
  }
  // the guns the holster bar can draw: only weapons in the first row
  function hotGunSlots() {
    const out = [];
    for (let i = 0; i < ROW; i++) {
      const it = RP.inv[i];
      if (it && it.id === 'weapon') out.push(i);
    }
    return out;
  }
  // Role Play's SWAP walks the guns in the first row, then back to her hands —
  // never the lobby loadout, so a gun she does not carry can never appear
  function cycleHotGun() {
    const slots = hotGunSlots();
    if (!slots.length) { holsterAll(); return; }
    const at = slots.indexOf(RP.hot);
    if (at < 0) { drawSlot(slots[0]); return; }
    if (at + 1 >= slots.length) { holsterAll(); return; }
    drawSlot(slots[at + 1]);
  }
  function holsterAll() {
    RP.hot = -1;
    if (typeof state !== 'undefined' && state) {
      // Role Play's empty slot is her hands (no knife blade); other modes keep
      // the knife in the melee slot
      if (state.activeMode === 'role-play') loadoutState.activeSlot = 'hands';
      else { loadoutState.activeSlot = 'melee'; loadoutState.melee = 'knife'; }
      try { applyEquippedWeaponToRig(true); } catch (_) {}
    }
    RP.dirty = true;
    syncHud();
  }
  function drawSlot(i) {
    if (i < 0 || i >= ROW) { holsterAll(); render(); return; }
    const it = gunInSlot(i);
    if (!it) { holsterAll(); render(); return; }
    if (RP.hot === i) { holsterAll(); render(); return; } // holster what is in hand
    RP.hot = i; RP.lastGun = i;
    if (typeof state !== 'undefined' && state) {
      loadoutState.activeSlot = 'primary';
      loadoutState.primary = it.gun;
      state.usingKnife = false;
      try {
        applyEquippedWeaponToRig(true);
        state.ammo = Math.min(getMagCapacity(getEquippedWeaponSpec()), it.ammo | 0);
        if (state.activeMode === 'role-play') it.ammo = state.ammo;
        updateHUD();
      } catch (_) {}
    }
    RP.dirty = true;
    render(); syncHud();
  }

  // ---- CSS (ox_inventory style boxed panels) --------------------------------
  function injectCss() {
    if ($('rp-inv-css')) return;
    const s = document.createElement('style');
    s.id = 'rp-inv-css';
    s.textContent = `
    #rp-inv-root { position: fixed; inset: 0; z-index: 268; display: none; align-items: center; justify-content: center;
      background: rgba(6, 7, 9, 0.55); font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    #rp-inv-root.open { display: flex; }
    .rp-box { background: rgba(16, 17, 20, 0.94); border: 1px solid rgba(245, 190, 80, 0.26); border-radius: 10px;
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.6); padding: 10px; color: #ece6d8; pointer-events: auto; }
    .rp-box + .rp-box { margin-left: 12px; }
    .rp-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
    .rp-title { font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: #f6c95a; }
    .rp-sub { font-size: 10px; color: #9d9686; letter-spacing: 0.6px; }
    .rp-grid { display: grid; grid-template-columns: repeat(10, 40px); gap: 5px; }
    .rp-box .rp-grid { max-height: 62vh; overflow-y: auto; padding-right: 2px; }
    .rp-box .rp-grid::-webkit-scrollbar { width: 4px; }
    .rp-box .rp-grid::-webkit-scrollbar-thumb { background: rgba(245, 190, 80, 0.4); border-radius: 2px; }
    .rp-cell { width: 40px; height: 40px; border-radius: 7px; background: rgba(30, 32, 38, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.06); position: relative; display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 800; letter-spacing: 0.4px; color: #f1ece1; cursor: pointer; touch-action: none;
      transition: transform 0.06s ease, border-color 0.1s ease; user-select: none; -webkit-user-select: none; }
    .rp-cell.hot { border-color: rgba(246, 201, 90, 0.5); }
    .rp-cell.hotrow { border-color: rgba(246, 201, 90, 0.2); }
    .rp-cell.on { border-color: #f6c95a; box-shadow: 0 0 0 1px rgba(246, 201, 90, 0.35) inset; }
    .rp-cell:active { transform: scale(0.94); }
    .rp-cell .n { position: absolute; right: 3px; bottom: 2px; font-size: 9px; font-weight: 800; color: #fff;
      text-shadow: 0 1px 2px #000; }
    .rp-cell .k { position: absolute; left: 3px; top: 2px; font-size: 8px; color: #8d8574; }
    .rp-cell .ico { width: 36px; height: 36px; border-radius: 6px; display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 900; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,0.5); }
    .rp-cell img.ico { display: block; width: 36px; height: 36px; border-radius: 6px; pointer-events: none; object-fit: contain; }
    .rp-weight { height: 6px; border-radius: 4px; background: rgba(255, 255, 255, 0.08); overflow: hidden; margin: 8px 0 2px; }
    .rp-weight i { display: block; height: 100%; background: linear-gradient(90deg, #f6c95a, #e09a2a); width: 0%; }
    .rp-close { border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(30, 32, 38, 0.9); color: #d9d3c4;
      border-radius: 6px; font-size: 10px; font-weight: 800; letter-spacing: 0.8px; padding: 5px 9px; cursor: pointer; }
    .rp-close + .rp-close { margin-left: 5px; }
    #rp-enter-btn { display: none; align-items: center; justify-content: center; }
    /* the old bottom-centre prompt is gone: interaction is a regular HUD button */
    #nyc-prompt { display: none !important; }
    .rp-enter-btn { display: none; flex-direction: column; align-items: center; justify-content: center; }
    .rp-enter-btn.on { display: flex; }
    #rp-enter-btn { left: calc(160px + env(safe-area-inset-left, 0px)); top: calc(24px + env(safe-area-inset-top, 0px));
      width: 88px; height: 44px; border-radius: 14px; padding: 3px 6px; }
    #rp-enter-btn span { font-size: 8px; letter-spacing: 0.4px; text-align: center; line-height: 1.1; max-width: 80px; }
    /* the blunt is lit: a HUD button hands it to the friend next to her */
    #btn-passblunt { left: calc(160px + env(safe-area-inset-left, 0px)); top: calc(74px + env(safe-area-inset-top, 0px));
      width: 88px; height: 44px; border-radius: 14px; padding: 3px 6px; display: none; align-items: center; justify-content: center;
      font-size: 8px; font-weight: 800; letter-spacing: 0.5px; }
    #btn-passblunt.on { display: flex; }
    #rp-cash { position: fixed; right: 14px; top: 44px; z-index: 30; font-size: 11px; font-weight: 800; letter-spacing: 1px;
      color: #9fe08a; text-shadow: 0 1px 3px #000; display: none; pointer-events: none; }
    body.in-match.rp-cash #rp-cash { display: block; }
    #rp-toast { position: fixed; left: 50%; top: 74px; transform: translateX(-50%); z-index: 269; padding: 7px 12px;
      border-radius: 7px; background: rgba(16, 17, 20, 0.94); border: 1px solid rgba(245, 190, 80, 0.3); color: #f6c95a;
      font-size: 10px; font-weight: 800; letter-spacing: 0.8px; opacity: 0; transition: opacity 0.15s ease; pointer-events: none; }
    #rp-toast.on { opacity: 1; }
    #rp-drag { position: fixed; z-index: 280; width: 40px; height: 40px; pointer-events: none; display: none; border-radius: 7px;
      background: rgba(30, 32, 38, 0.96); border: 1px solid rgba(246, 201, 90, 0.5); align-items: center; justify-content: center;
      font-size: 10px; font-weight: 800; color: #fff; }`;
    document.head.appendChild(s);
  }

  // ---- item pictures: drawn in code, the FiveM item tile look ---------------
  // Every slot shows a real little picture of the thing (a sculpted gun, a
  // bottle, a medical kit, the clothes piece) instead of a lettered box.
  const ICON_CACHE = {};
  function iconUrl(it) {
    if (!it || !it.id) return '';
    // every piece has its own picture: a weapon by its gun, a piece of clothing
    // by its style (so two shirts never share the first shirt's icon)
    const key = it.id === 'weapon' ? ('w:' + it.gun)
      : (String(it.id).indexOf('wear_') === 0
        ? ('c:' + it.id + ':' + (clothesStyle(it) || String(it.style || '')))
        : String(it.id));
    if (ICON_CACHE[key] !== undefined) return ICON_CACHE[key];
    let url = '';
    try {
      const cv = document.createElement('canvas');
      cv.width = 48; cv.height = 48;
      const c = cv.getContext('2d');
      if (c) { drawItemIcon(c, it); url = cv.toDataURL('image/png'); }
    } catch (_) { url = ''; }
    ICON_CACHE[key] = url;
    return url;
  }
  const ICON_METAL = '#c4cbd4', ICON_METAL2 = '#8d96a2', ICON_DARK = '#23262d', ICON_DARK2 = '#3e434d';
  const ICON_WOOD = '#a06a34', ICON_WOOD2 = '#6f4522', ICON_BRASS = '#e2b94a', ICON_WHITE = '#eceff3';
  function iPoly(c, pts, col) {
    c.fillStyle = col; c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath(); c.fill();
  }
  function iRect(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }
  function iRound(c, x, y, w, h, r, col) {
    c.fillStyle = col; c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); c.fill();
  }
  function iCircle(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  function iLine(c, x0, y0, x1, y1, col, w) {
    c.strokeStyle = col; c.lineWidth = w || 2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  }
  // a gun stock, barrel and grip drawn around one anchor, then details
  function drawGunIcon(c, gun) {
    if (gun === 'deagle') {
      // big hand cannon: heavy slide, wide grip, brushed steel
      iRound(c, 8, 15, 27, 8, 2, ICON_METAL);
      iRect(c, 33, 17, 6, 4, ICON_METAL2);
      iRound(c, 11, 22, 13, 4, 1.5, ICON_DARK2);
      iPoly(c, [[20, 22], [28, 22], [25, 40], [15, 40]], ICON_DARK);
      iPoly(c, [[21, 24], [26, 24], [24, 37], [18, 37]], ICON_DARK2);
      iLine(c, 10, 20, 20, 20, ICON_METAL2, 1.4);
      iRect(c, 16, 13, 4, 2, ICON_METAL);
      iRect(c, 29, 13, 4, 2, ICON_METAL);
      return;
    }
    if (gun === 'magnum') {
      // revolver: cylinder, long barrel, wood grip
      iRound(c, 10, 17, 12, 9, 2, ICON_METAL2);
      iCircle(c, 21, 21, 5.4, ICON_DARK2);
      iCircle(c, 21, 21, 3.2, ICON_METAL2);
      iRect(c, 26, 18, 17, 4, ICON_METAL);
      iPoly(c, [[14, 25], [22, 25], [19, 40], [9, 40]], ICON_WOOD);
      iRect(c, 36, 17, 2, 3, ICON_METAL2);
      iLine(c, 12, 26, 17, 26, ICON_DARK, 1.4);
      return;
    }
    if (gun === 'g17' || gun === 'deagle') {
      iRound(c, 10, 16, 22, 7, 2, ICON_DARK2);
      iRect(c, 31, 18, 5, 3.4, ICON_METAL);
      iRound(c, 12, 22, 12, 4, 1.4, ICON_DARK);
      iPoly(c, [[21, 22], [28, 22], [25, 39], [17, 39]], ICON_DARK2);
      iRect(c, 14, 14.5, 3, 1.8, ICON_METAL);
      iRect(c, 28, 14.5, 3, 1.8, ICON_METAL);
      iRect(c, 12, 18, 18, 1, ICON_METAL2);
      return;
    }
    if (gun === 'mp5') {
      // submachine gun: slim body, stock, curved mag, foregrip
      iPoly(c, [[3, 18], [11, 17], [12, 22], [3, 25]], ICON_DARK);
      iRound(c, 11, 15, 19, 8, 2, ICON_DARK2);
      iRect(c, 29, 17, 10, 3.4, ICON_METAL);
      iRect(c, 37, 15.5, 2, 2, ICON_METAL2);
      iPoly(c, [[18, 23], [24, 23], [22, 35], [15, 35]], ICON_DARK);
      iPoly(c, [[28, 23], [33, 23], [32, 32], [27, 32]], ICON_DARK2);
      iRect(c, 26, 13.5, 4, 2, ICON_METAL);
      return;
    }
    if (gun === 'm4') {
      // carbine: stock, receiver, handguard, magazine, front sight
      iPoly(c, [[2, 17], [10, 15], [11, 23], [3, 23]], ICON_METAL2);
      iRound(c, 10, 15, 15, 8, 1.6, ICON_DARK2);
      iRound(c, 25, 15.5, 14, 6, 1.4, ICON_DARK);
      iRect(c, 39, 17, 7, 2.6, ICON_METAL);
      iPoly(c, [[17, 23], [23, 23], [25, 34], [19, 34]], ICON_METAL);
      iPoly(c, [[18, 25], [22, 25], [23.4, 32], [20, 32]], ICON_METAL2);
      iRect(c, 24, 12.5, 3, 3.4, ICON_METAL);
      iLine(c, 12, 19, 38, 19, ICON_METAL2, 1);
      return;
    }
    if (gun === 'ak47') {
      // the classic: wood stock and handguard, curved magazine
      iPoly(c, [[2, 20], [11, 17], [12, 24], [3, 27]], ICON_WOOD);
      iPoly(c, [[3, 21], [10, 19], [11, 23], [4, 25]], ICON_WOOD2);
      iRound(c, 11, 15, 19, 8, 1.6, ICON_DARK);
      iRound(c, 29, 16, 10, 6, 1.4, ICON_WOOD);
      iRect(c, 38, 17.5, 8, 2.6, ICON_DARK2);
      iPoly(c, [[18, 23], [24, 23], [27, 30], [28, 36], [23, 36], [21, 29]], ICON_DARK2);
      iRect(c, 24, 12.5, 4, 3, ICON_DARK2);
      iLine(c, 12, 19, 37, 19, ICON_METAL2, 1);
      return;
    }
    if (gun === 'p90') {
      // bullpup: one thick body, top magazine, short barrel
      iPoly(c, [[6, 15], [36, 15], [43, 21], [43, 27], [10, 28], [5, 22]], ICON_DARK2);
      iRound(c, 7, 17, 30, 6, 2, ICON_DARK);
      iRound(c, 15, 10, 22, 6, 1.6, ICON_METAL2);
      iRect(c, 41, 19, 6, 3, ICON_METAL);
      iRound(c, 25, 20, 8, 5, 1.4, ICON_METAL);
      iCircle(c, 12, 21, 2.4, ICON_METAL2);
      return;
    }
    if (gun === 'shotgun') {
      // pump shotgun: long barrel, wood pump and stock
      iPoly(c, [[2, 21], [11, 17], [20, 17], [20, 24], [10, 26], [2, 27]], ICON_WOOD2);
      iRound(c, 18, 14.5, 12, 8, 1.6, ICON_DARK);
      iRect(c, 29, 15, 18, 4.4, ICON_METAL);
      iRect(c, 30, 18.6, 16, 1.2, ICON_METAL2);
      iRound(c, 31, 20, 11, 6, 2, ICON_WOOD);
      iRect(c, 43, 14.4, 2, 2, ICON_METAL2);
      iLine(c, 20, 18.5, 45, 18.5, ICON_METAL2, 1);
      return;
    }
    // sniper: long rifle with a big scope and a bipod
    iPoly(c, [[2, 21], [12, 17], [22, 17], [22, 24], [12, 26], [2, 27]], ICON_WOOD2);
    iRound(c, 21, 15, 15, 8, 1.6, ICON_DARK);
    iRect(c, 35, 17.6, 13, 3, ICON_METAL);
    iRound(c, 22, 9.5, 17, 6.4, 2, ICON_DARK2);
    iCircle(c, 39, 12.7, 2.6, ICON_METAL);
    iCircle(c, 22, 12.7, 2.2, ICON_METAL);
    iLine(c, 41, 20.6, 44, 27, ICON_METAL2, 1.4);
    iLine(c, 43, 20.6, 47, 27, ICON_METAL2, 1.4);
    iLine(c, 24, 18.6, 46, 18.6, ICON_METAL2, 1);
  }
  function drawWearIcon(c, slot, style) {
    // the piece's colour follows its style name (designer hues) and its SHAPE
    // follows the family of the piece — a hoodie is a hoodie, a tee is a tee,
    // jeans are jeans, boots are boots (the wardrobe's clothes, never one
    // shirt painted in other colours)
    let h = 0;
    const s = String(style || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    const col = 'hsl(' + h + ', 52%, 54%)';
    const col2 = 'hsl(' + h + ', 52%, 36%)';
    const has = (w) => s.indexOf(w) >= 0;
    if (slot === 'shirt') {
      if (has('hood')) {
        // hoodie: the hood round her neck, the draw strings, the front pocket
        iPoly(c, [[15, 16], [33, 16], [37, 20], [40, 31], [34, 33], [33, 25], [33, 42], [15, 42], [15, 25], [14, 33], [8, 31], [11, 20]], col);
        iCircle(c, 24, 16, 9.5, col2);
        iCircle(c, 24, 17, 6.6, col);
        iRound(c, 17, 33, 14, 8, 2, col2);
        iLine(c, 21, 18, 21, 28, col2, 1.4);
        iLine(c, 27, 18, 27, 28, col2, 1.4);
        return;
      }
      if (has('tee') || has('box')) {
        // tee: short sleeves and a round collar; the print on the graphic tees
        iPoly(c, [[17, 13], [31, 13], [40, 18], [38, 26], [33, 23], [33, 41], [15, 41], [15, 23], [10, 26], [8, 18]], col);
        iCircle(c, 24, 13, 4.4, col2);
        iRound(c, 17, 21, 14, 9, 2, col2);
        if (has('graphic') || has('flame') || has('red') || has('box')) {
          iRound(c, 18, 25, 12, 11, 2, 'rgba(0,0,0,0.28)');
          iCircle(c, 24, 31, 3, ICON_WHITE);
        }
        return;
      }
      if (has('vest')) {
        // vest: sleeveless, zipped, two pockets
        iPoly(c, [[17, 13], [31, 13], [35, 22], [34, 41], [14, 41], [13, 22]], col);
        iLine(c, 24, 14, 24, 41, col2, 1.6);
        iRect(c, 16, 27, 6, 5, col2);
        iRect(c, 26, 27, 6, 5, col2);
        return;
      }
      if (has('jersey')) {
        // jersey: sleeveless sports top with the two sport stripes
        iPoly(c, [[16, 13], [32, 13], [37, 20], [35, 27], [32, 24], [32, 41], [16, 41], [16, 24], [13, 27], [11, 20]], col);
        iRound(c, 20, 15, 8, 5, 2, col2);
        iLine(c, 17, 31, 31, 31, ICON_WHITE, 1.6);
        iLine(c, 17, 34.5, 31, 34.5, ICON_WHITE, 1.6);
        return;
      }
      // a jacket / coat: collar, zip down the front, pockets
      iPoly(c, [[17, 13], [31, 13], [37, 17], [40, 30], [35, 33], [33, 24], [33, 41], [15, 41], [15, 24], [13, 33], [8, 30], [11, 17]], col);
      iPoly(c, [[20, 13], [28, 13], [24, 19]], col2);
      iLine(c, 24, 19, 24, 41, col2, 1.6);
      iLine(c, 16, 32, 21, 32, col2, 1.4);
      iLine(c, 27, 32, 32, 32, col2, 1.4);
      return;
    }
    if (slot === 'pants') {
      if (has('short')) {
        // shorts: the short hem, the waistband
        iPoly(c, [[15, 12], [33, 12], [35, 20], [34, 31], [26, 31], [24, 22], [22, 31], [14, 31], [13, 20]], col);
        iLine(c, 16, 17, 32, 17, col2, 1.6);
        return;
      }
      if (has('legging')) {
        // leggings: skin tight down to the ankle
        iPoly(c, [[17, 11], [31, 11], [33, 40], [26, 40], [24, 22], [22, 40], [15, 40], [15, 20]], col);
        iLine(c, 17, 15, 31, 15, col2, 1.6);
        return;
      }
      if (has('jogger') || has('sweat') || has('track') || has('work') || has('tech')) {
        // joggers / track pants: cuffed at the ankle, a side stripe
        iPoly(c, [[15, 11], [33, 11], [35, 21], [33, 41], [26, 41], [24, 26], [22, 41], [15, 41], [13, 21]], col);
        iLine(c, 16, 16, 32, 16, col2, 1.6);
        iLine(c, 15, 20, 14, 39, ICON_WHITE, 1.4);
        iLine(c, 33, 20, 34, 39, ICON_WHITE, 1.4);
        iRect(c, 15, 38, 8, 3, col2);
        iRect(c, 25, 38, 8, 3, col2);
        return;
      }
      if (has('jean') || has('baggy') || has('skate') || has('parachute')) {
        // jeans: baggy denim, the pockets and the seams
        iPoly(c, [[14, 11], [34, 11], [36, 22], [34, 42], [27, 42], [24, 26], [21, 42], [14, 42], [12, 22]], col);
        iLine(c, 15, 16, 33, 16, col2, 1.6);
        iLine(c, 16, 21, 19, 26, col2, 1.2);
        iLine(c, 32, 21, 29, 26, col2, 1.2);
        iLine(c, 24, 17, 24, 26, col2, 1.2);
        return;
      }
      // cargo: the side pockets on the thighs
      iPoly(c, [[15, 11], [33, 11], [35, 21], [32, 41], [25, 41], [24, 26], [23, 41], [16, 41], [13, 21]], col);
      iLine(c, 16, 16, 32, 16, col2, 1.6);
      iRound(c, 14, 26, 6, 8, 1, col2);
      iRound(c, 28, 26, 6, 8, 1, col2);
      return;
    }
    if (slot === 'shoes') {
      if (has('boot')) {
        // boots: the high shaft up the shin, the sole
        iPoly(c, [[12, 8], [26, 8], [27, 30], [40, 31], [42, 37], [10, 37], [8, 33]], col);
        iRect(c, 7, 36, 36, 4, ICON_WHITE);
        iLine(c, 13, 12, 26, 12, col2, 1.6);
        iLine(c, 13, 17, 26, 17, col2, 1.4);
        return;
      }
      if (has('slide') || has('sandal')) {
        // slides: the band over the foot, the sole
        iPoly(c, [[8, 28], [20, 26], [32, 26], [41, 30], [41, 35], [8, 35]], col);
        iRect(c, 6, 35, 38, 4, ICON_WHITE);
        iRect(c, 16, 28, 16, 4, col2);
        return;
      }
      if (has('high') || has('jump') || has('court') || has('dunk')) {
        // high-tops: the ankle collar, the laces, the sole
        iPoly(c, [[10, 14], [24, 12], [28, 22], [36, 25], [41, 30], [41, 35], [8, 35], [7, 27]], col);
        iRound(c, 10, 14, 10, 10, 2, col2);
        iRect(c, 6, 34, 38, 4, ICON_WHITE);
        iLine(c, 14, 21, 27, 20, ICON_WHITE, 1.4);
        iLine(c, 15, 25, 28, 24, ICON_WHITE, 1.4);
        iLine(c, 16, 29, 29, 28, ICON_WHITE, 1.4);
        return;
      }
      // sneakers / runners: the low court shoe with its laces
      iPoly(c, [[8, 28], [18, 23], [30, 22], [40, 26], [42, 32], [40, 35], [10, 35], [7, 32]], col);
      iRect(c, 6, 35, 37, 4, ICON_WHITE);
      iLine(c, 15, 28, 24, 26, col2, 1.6);
      iLine(c, 21, 29, 30, 26, col2, 1.6);
      iLine(c, 26, 25, 34, 24, ICON_WHITE, 1.4);
      return;
    }
    if (slot === 'hat') {
      if (has('beanie')) {
        // beanie: the knit dome and the folded cuff
        c.fillStyle = col; c.beginPath(); c.arc(24, 25, 13, Math.PI, 0); c.fill();
        iRound(c, 10, 23, 28, 6, 2, col2);
        iRound(c, 14, 29, 20, 4, 2, col);
        iLine(c, 14, 18, 34, 18, col2, 1.4);
        return;
      }
      if (has('bucket')) {
        // bucket hat: the soft crown and the brim all round
        c.fillStyle = col; c.beginPath(); c.arc(24, 22, 11, Math.PI, 0); c.fill();
        iRound(c, 6, 22, 36, 6, 3, col2);
        iRound(c, 8, 26, 32, 3, 2, col);
        iCircle(c, 24, 14, 2, col2);
        return;
      }
      if (has('shade') || has('glass')) {
        // shades: two dark lenses, the bridge and the arms
        iRound(c, 8, 18, 14, 10, 4, '#16181d');
        iRound(c, 26, 18, 14, 10, 4, '#16181d');
        iLine(c, 22, 21, 26, 21, col, 2.4);
        iLine(c, 4, 21, 8, 21, col, 2);
        iLine(c, 40, 21, 44, 21, col, 2);
        iLine(c, 12, 21, 18, 20, ICON_WHITE, 1.4);
        iLine(c, 30, 21, 36, 20, ICON_WHITE, 1.4);
        return;
      }
      if (has('headband')) {
        // headband: the band round her forehead
        iRound(c, 5, 20, 38, 8, 4, col);
        iLine(c, 8, 24, 40, 24, col2, 1.4);
        return;
      }
      // cap / trucker: the crown, the button, the brim
      c.fillStyle = col; c.beginPath(); c.arc(24, 24, 12, Math.PI, 0); c.fill();
      iRound(c, 9, 23, 30, 5, 2, col2);
      iRound(c, 28, 24, 18, 5, 2, col);
      iCircle(c, 24, 12, 2, col2);
      return;
    }
    if (slot === 'back') {
      if (has('sling') || has('waist') || has('shoulder') || has('cross')) {
        // sling / waist bag: the strap over the shoulder and the small bag
        iLine(c, 14, 10, 34, 34, col2, 3);
        iRound(c, 18, 26, 20, 13, 4, col);
        iLine(c, 21, 32, 35, 32, col2, 1.4);
        return;
      }
      if (has('duffel')) {
        // duffel: the long bag, the strap, the zip
        iRound(c, 9, 20, 30, 16, 5, col);
        iLine(c, 10, 24, 38, 24, col2, 1.4);
        iLine(c, 16, 20, 20, 12, col2, 2.4);
        iLine(c, 32, 20, 28, 12, col2, 2.4);
        iRect(c, 16, 30, 16, 3, col2);
        return;
      }
      // backpack: the pack with the zip, the pocket and the straps
      iRound(c, 13, 11, 22, 30, 5, col);
      iRound(c, 17, 24, 14, 12, 3, col2);
      iRound(c, 16, 12, 16, 8, 3, 'rgba(0,0,0,0.25)');
      iLine(c, 16, 15, 12, 24, col2, 2.4);
      iLine(c, 32, 15, 36, 24, col2, 2.4);
      iRect(c, 22, 14, 4, 3, ICON_BRASS);
      return;
    }
    // face: a bandana / gaiter over the lower face, or the mask with eye holes
    if (has('bandana') || has('gaiter') || has('sneak')) {
      iRound(c, 11, 16, 26, 20, 7, col);
      iPoly(c, [[10, 26], [38, 26], [30, 42], [24, 34], [18, 42]], col2);
      iLine(c, 14, 24, 34, 24, col2, 1.4);
      return;
    }
    iRound(c, 13, 10, 22, 28, 9, col);
    iRound(c, 15, 19, 6, 4, 2, '#16181d');
    iRound(c, 27, 19, 6, 4, 2, '#16181d');
    iLine(c, 18, 29, 30, 29, col2, 2);
  }
  function drawThingIcon(c, id) {
    if (id === 'water') {
      iRound(c, 17, 14, 14, 27, 4, '#2f7ad0');
      iRound(c, 17, 14, 6, 27, 3, '#5aa0ea');
      iRound(c, 20, 8, 8, 7, 2, '#e8ecf2');
      iRect(c, 17, 21, 14, 9, '#e8f0fa');
      iLine(c, 19, 25, 29, 25, '#2f6aa8', 1.6);
      return;
    }
    if (id === 'snack') {
      iPoly(c, [[12, 15], [15, 11], [18, 15], [21, 11], [24, 15], [27, 11], [30, 15], [33, 11], [36, 15], [37, 41], [11, 41]], '#d8862a');
      iCircle(c, 24, 27, 8, '#e0b04a');
      iCircle(c, 24, 27, 4.4, '#b23a2a');
      iLine(c, 14, 18, 34, 18, 'rgba(255,255,255,0.25)', 1.4);
      return;
    }
    if (id === 'bandage') {
      iCircle(c, 20, 24, 12, '#e8dfc8');
      iCircle(c, 20, 24, 6, '#d4c8ac');
      iCircle(c, 20, 24, 2, '#a89878');
      iPoly(c, [[28, 20], [44, 25], [43, 32], [27, 27]], '#e8dfc8');
      iLine(c, 31, 24, 31, 29, '#c8bda6', 1.2);
      iLine(c, 36, 25, 36, 30, '#c8bda6', 1.2);
      return;
    }
    if (id === 'medkit') {
      iRound(c, 8, 14, 32, 26, 4, '#e8ecf2');
      iRect(c, 8, 20, 32, 4, '#c8ccd4');
      iRound(c, 19, 13, 10, 5, 2, '#8d96a2');
      iRect(c, 21, 24, 6, 15, '#d33a3a');
      iRect(c, 16, 28.5, 16, 6, '#d33a3a');
      return;
    }
    if (id === 'greenleaf') {
      iRound(c, 13, 17, 22, 25, 6, '#3a8a3a');
      iPoly(c, [[20, 12], [28, 12], [30, 18], [18, 18]], '#2f6a2f');
      c.fillStyle = '#9fe08a'; c.beginPath(); c.ellipse(24, 29, 7, 4.4, -0.6, 0, Math.PI * 2); c.fill();
      iLine(c, 19, 31, 29, 27, '#2f6a2f', 1.2);
      return;
    }
    if (id === 'blunt') {
      c.save(); c.translate(24, 26); c.rotate(-0.55);
      iRound(c, -17, -3.4, 30, 7, 3, '#a07a44');
      iRound(c, -17, -3.4, 30, 3, 2, '#b8904f');
      iCircle(c, 14, 0, 3.4, '#ff8a2a');
      iCircle(c, 14, 0, 1.8, '#ffe08a');
      c.restore();
      return;
    }
    if (id === 'lighter') {
      iRound(c, 17, 20, 14, 20, 2, '#c0392b');
      iRound(c, 17, 15, 14, 6, 2, '#b0b6c0');
      iPoly(c, [[24, 7], [28, 11], [26, 14], [22, 14], [20, 11]], '#ffb02a');
      iPoly(c, [[24, 9.4], [26, 12], [24, 13.4], [22, 12]], '#fff0a0');
      iRect(c, 19, 24, 10, 5, '#8a2a20');
      return;
    }
    if (id === 'wrap') {
      iRound(c, 9, 15, 30, 22, 3, '#e8ecf2');
      iRound(c, 13, 19, 22, 11, 2, '#4f8a3a');
      iLine(c, 10, 23, 38, 23, 'rgba(0,0,0,0.15)', 1.2);
      iLine(c, 10, 30, 38, 30, 'rgba(0,0,0,0.15)', 1.2);
      iRound(c, 19, 22, 10, 5, 1.4, '#e8ecf2');
      return;
    }
    if (id === 'fuel') {
      iRound(c, 11, 13, 25, 27, 3, '#d04a2a');
      iRound(c, 11, 25, 25, 15, 3, '#b23a20');
      iRound(c, 18, 9, 10, 3.4, 1.6, '#b23a20');
      iRound(c, 31, 16, 6, 12, 2, '#b23a20');
      iLine(c, 16, 18, 30, 33, '#f0d8cc', 2);
      iLine(c, 30, 18, 16, 33, '#f0d8cc', 2);
      return;
    }
    if (id === 'repairkit') {
      c.save(); c.translate(24, 24); c.rotate(-0.75);
      iRound(c, -17, -2.6, 28, 5.2, 2.4, ICON_METAL);
      iCircle(c, -17, 0, 5.6, ICON_METAL);
      iCircle(c, -17, 0, 2.2, '#20242b');
      iRound(c, 9, -6.6, 6.4, 13.2, 2, ICON_METAL2);
      iRect(c, 10.4, -3, 3.4, 6, '#20242b');
      c.restore();
      return;
    }
    if (id === 'money') {
      iRound(c, 5, 15, 38, 19, 3, '#3a9a5a');
      iRound(c, 8, 18, 32, 13, 2, '#2f7a48');
      iCircle(c, 24, 24.5, 5, '#9fe08a');
      iRect(c, 22.4, 21, 3.2, 7, '#2f7a48');
      iCircle(c, 11, 24.5, 1.6, '#9fe08a');
      iCircle(c, 37, 24.5, 1.6, '#9fe08a');
      return;
    }
    if (id === 'ammo_pistol' || id === 'ammo_rifle') {
      const w = id === 'ammo_rifle' ? 8 : 6.4;
      iRound(c, 6, 22, 36, 16, 2.4, '#4a3a20');
      for (let i = 0; i < 3; i++) {
        const x = 10 + i * 10.4;
        iRound(c, x, 15, w * 0.72, 15, 1.4, ICON_BRASS);
        iPoly(c, [[x, 15], [x + w * 0.36, 7.4], [x + w * 0.72, 15]], '#f0d87a');
      }
      iLine(c, 8, 30, 40, 30, '#2f2414', 1.4);
      return;
    }
    // anything else: a small parcel box
    iRound(c, 12, 14, 24, 22, 3, '#8d7a5a');
    iLine(c, 12, 22, 36, 22, '#6a5a3a', 2);
    iLine(c, 24, 14, 24, 36, '#6a5a3a', 2);
  }
  function drawItemIcon(c, it) {
    const bg = c.createLinearGradient(0, 0, 0, 48);
    bg.addColorStop(0, '#2a2e36'); bg.addColorStop(1, '#15171c');
    c.fillStyle = bg; c.fillRect(0, 0, 48, 48);
    iLine(c, 0.5, 0.5, 47.5, 0.5, 'rgba(255,255,255,0.08)', 1);
    iLine(c, 0.5, 47.5, 47.5, 47.5, 'rgba(0,0,0,0.45)', 1);
    if (it.id === 'weapon') { drawGunIcon(c, it.gun); return; }
    if (String(it.id).indexOf('wear_') === 0) { drawWearIcon(c, String(it.id).slice(5), clothesStyle(it)); return; }
    drawThingIcon(c, it.id);
  }

  // ---- DOM -----------------------------------------------------------------
  function slotHtml(it, i, opts) {
    const def = itemDef(it);
    const key = opts && opts.hot ? `<div class="k">${i < ROW ? (i + 1) : ''}</div>` : '';
    const on = opts && opts.hot && opts.list === 'inv' && i === RP.hot ? ' on' : '';
    const hotrow = opts && opts.hot && i < ROW ? ' hotrow' : '';
    const draggable = it ? ` data-uid="${it.uid}"` : '';
    const pic = it ? iconUrl(it) : '';
    const ico = it ? (pic ? `<img class="ico" src="${pic}" alt="" draggable="false">`
      : `<div class="ico" style="background:${def.col}">${def.code}</div>`) : '';
    const cnt = it && (it.count || 1) > 1 ? `<div class="n">${it.count}</div>` : '';
    const ammo = it && it.id === 'weapon' ? `<div class="k">${(it.ammo | 0)}</div>` : '';
    return `<div class="rp-cell${on}${hotrow}" data-slot="${i}" data-list="${opts && opts.list}"${draggable}>${key}${ico}${cnt}${ammo}</div>`;
  }
  function panelHtml(title, sub, slots, opts) {
    let cells = '';
    for (let i = 0; i < slots.length; i++) cells += slotHtml(slots[i], i, opts);
    const w = weightOf(slots), wMax = opts && opts.maxW ? opts.maxW : WEIGHT_MAX;
    const pct = Math.max(0, Math.min(100, (w / wMax) * 100));
    const colCls = (opts && opts.cols) ? ` style="grid-template-columns: repeat(${opts.cols}, 40px)"` : '';
    return `<div class="rp-box"><div class="rp-head"><div><div class="rp-title">${title}</div>
      <div class="rp-sub">${sub}</div></div><div>${(opts && opts.buttons) || ''}${opts && opts.closable ? '<button class="rp-close" data-act="close">CLOSE</button>' : ''}</div></div>
      <div class="rp-grid"${colCls}>${cells}</div>
      <div class="rp-weight"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="rp-sub">${w.toFixed(1)} / ${wMax} KG</div></div>`;
  }
  function render() {
    if (!RP.ready) return;
    const root = $('rp-inv-root');
    if (!root) return;
    root.classList.toggle('open', RP.open);
    if (!RP.open) return;
    let html = '';
    // the boxed panels: your inventory first, then the open container beside it
    let acts = '';
    if (SMOKE.on) acts += '<button class="rp-close" data-act="smoke-pass">PASS</button><button class="rp-close" data-act="smoke-toss">TOSS</button>';
    if (typeof RPWorld !== 'undefined' && RPWorld.online && typeof head !== 'undefined' && head &&
        RPWorld.nearestPlayer(head.position.x, head.position.z, 3.4)) {
      acts += '<button class="rp-close" data-act="trade">TRADE</button>';
    }
    html += panelHtml('INVENTORY', 'FIRST ROW = HOTBAR · $' + (RP.money | 0), RP.inv,
      { hot: true, list: 'inv', closable: true, buttons: acts });
    if (RP.box) {
      // the wardrobe holds every piece in the catalogs: six across and
      // scrolling, so the whole wardrobe fits the screen
      const bcols = RP.box.kind === 'wardrobe' ? 6 : (RP.box.slots.length === 8 ? 8 : 10);
      html += panelHtml(RP.box.title, RP.box.sub || 'CONTAINER', RP.box.slots,
        { list: 'box', cols: bcols, maxW: RP.box.maxW || 80 });
    } else if (RP.packOpen) {
      html += panelHtml('BACKPACK', 'STORAGE (NESTED)', RP.pack, { list: 'pack', cols: 8, maxW: 25 });
    }
    root.innerHTML = html;
    wireCells();
    syncPassBtn();
  }

  // ---- drag and drop between slots and containers ---------------------------
  function listOf(name) {
    if (name === 'pack') return RP.pack;
    if (name === 'stash') return RP.stash;
    if (name === 'box') return RP.box ? RP.box.slots : null;
    return RP.inv;
  }
  function wireCells() {
    const dragEl = $('rp-drag');
    document.querySelectorAll('#rp-inv-root .rp-close').forEach((b) => {
      const act = b.getAttribute('data-act');
      const go = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (act === 'close') API.close();
        else if (act === 'trade') { API.close(); if (window.RPShops) window.RPShops.openTrade(); }
        else if (act === 'smoke-pass') SMOKE.pass();
        else if (act === 'smoke-toss') SMOKE.toss();
      };
      b.addEventListener('click', go);
      b.addEventListener('touchstart', go, { passive: false });
    });
    const cells = document.querySelectorAll('#rp-inv-root .rp-cell');
    cells.forEach((cell) => {
      const listName = cell.getAttribute('data-list');
      const slot = +cell.getAttribute('data-slot');
      const slots = listOf(listName);
      if (!slots) return;
      const start = (e) => {
        const it = slots[slot];
        if (!it) return;
        RP.drag = { from: listName, slot, uid: it.uid, x: e.clientX, y: e.clientY, moved: false };
        const def = itemDef(it);
        if (dragEl) {
          dragEl.textContent = def.code; dragEl.style.background = def.col;
          dragEl.style.left = (e.clientX - 20) + 'px'; dragEl.style.top = (e.clientY - 20) + 'px';
          dragEl.style.display = 'flex';
        }
        e.preventDefault();
      };
      cell.addEventListener('pointerdown', start);
      cell.addEventListener('contextmenu', (e) => { e.preventDefault(); useSlot(listName, slot); });
    });
  }
  function dropOn(target) {
    const d = RP.drag; RP.drag = null;
    const dragEl = $('rp-drag'); if (dragEl) dragEl.style.display = 'none';
    if (!d) return;
    const from = listOf(d.from), to = listOf(target.list);
    if (!from || !to) return;
    const fi = findSlot(from, d.uid);
    if (fi < 0) return;
    const it = from[fi];
    // the open dumpster is server-owned: move through the server
    if (target.list === 'box' && RP.box && RP.box.server && typeof RPWorld !== 'undefined' && RPWorld.online) {
      if (d.from === 'inv') RPWorld.send('box-put', { id: RP.box.id, uid: it.uid, slot: target.slot });
      else if (d.from === 'box') useSlot('box', fi);
      return;
    }
    if (d.from === 'box' && RP.box && RP.box.server && typeof RPWorld !== 'undefined' && RPWorld.online) {
      if (target.list === 'inv') RPWorld.send('box-take', { id: RP.box.id, slot: fi });
      return;
    }
    if (fi === target.slot && target.list === d.from) return;
    const dst = to[target.slot];
    if (dst && dst.uid === it.uid) return;
    // nested storage (backpack) only holds items; guns are dragged to the first
    // row to be drawn (a gun in storage is storage until it is dragged up)
    from[fi] = dst || null;
    to[target.slot] = it;
    RP.dirty = true;
    if (d.from === 'inv' && fi === RP.hot && (target.list !== 'inv' || target.slot >= ROW)) holsterAll();
    if (target.list === 'inv' && target.slot === RP.hot && it.id !== 'weapon') holsterAll();
    render(); syncHud();
  }
  // dragged out of the panel: drop on the ground at her feet, or hand it to the
  // player standing right next to her
  function dropOut() {
    const d = RP.drag; RP.drag = null;
    const dragEl = $('rp-drag'); if (dragEl) dragEl.style.display = 'none';
    if (!d || !d.moved) return;
    const from = listOf(d.from);
    if (!from) return;
    const fi = findSlot(from, d.uid);
    if (fi < 0) return;
    const it = from[fi];
    if (!it) return;
    // dragging the gun in her hand out of the panel holsters it
    if (d.from === 'inv' && fi === RP.hot) { try { holsterAll(); } catch (_) {} }
    const online = (typeof RPWorld !== 'undefined' && RPWorld.online) && typeof head !== 'undefined' && head;
    // a dumpster item goes out through the container first
    if (d.from === 'box' && RP.box && RP.box.server) {
      if (online && RPWorld.send('box-take', { id: RP.box.id, slot: fi })) return;
      removeFrom(from, fi, 1);
      render(); return;
    }
    // hand it to a player close by
    if (online && d.from === 'inv') {
      const other = RPWorld.nearestPlayer(head.position.x, head.position.z, 3.2);
      if (other && RPWorld.send('give', { to: other.sid, uid: it.uid })) {
        window.showRpToast('GAVE IT TO ' + String(other.name || 'THEM').slice(0, 12));
        return;
      }
    }
    if (online && d.from === 'inv' && RPWorld.send('drop', { uid: it.uid, count: 1 })) {
      window.showRpToast('DROPPED IT ON THE GROUND');
      return;
    }
    // offline: it is just gone from her hands (there is no server to share it)
    removeFrom(from, fi, 1);
    if (typeof window.playPickupBlip === 'function') window.playPickupBlip();
    window.showRpToast('DROPPED IT');
    render(); syncHud();
  }
  function useSlot(listName, slot) {
    const slots = listOf(listName);
    const it = slots && slots[slot];
    if (!it) return;
    const def = itemDef(it);
    if (it.id === 'weapon') {
      if (listName === 'inv' && slot < ROW) drawSlot(slot);
      else window.showRpToast('MOVE THE GUN TO THE FIRST ROW');
      return;
    }
    if (def.kind === 'food' || def.kind === 'heal') {
      if (typeof state === 'undefined' || !state) return;
      if (window.RP_LIFE && window.RP_LIFE.useItem && !window.RP_LIFE.useItem(it, def)) return;
      state.hp = Math.min(state.maxHp || 300, (state.hp || 0) + (def.heal || 10));
      try { updateHUD(); } catch (_) {}
      removeFrom(slots, slot, 1);
      window.showRpToast('USED ' + def.name);
      render(); syncHud();
      return;
    }
    if (def.kind === 'wrap' || def.kind === 'leaf') {
      // roll it: a straight roll off the leaf (or their own wrap when carried)
      removeFrom(slots, slot, 1);
      giveItem({ uid: newUid('b'), id: 'blunt', count: 1 }, true);
      window.showRpToast('ROLLED A BLUNT · TAP IT TO LIGHT IT');
      render(); syncHud();
      return;
    }
    if (def.kind === 'wear') {
      // the wardrobe: tapping a piece puts it on her right there in the room
      // (no extra screen) — her look travels to everyone online. The panels
      // close at once so nothing is in the way of the view while she changes
      const wt = clothesStyle(it);
      if (!wt) return;
      if (equippedLook[def.slot] === wt) equippedLook[def.slot] = null;
      else equippedLook[def.slot] = wt;
      try { applyEquippedLook(); } catch (_) {}
      const worn = equippedLook[def.slot] === wt;
      window.showRpToast(worn ? def.name : 'REMOVED');
      RP.dirty = true;
      API.close();
      return;
    }
    if (def.kind === 'blunt') {
      if (SMOKE.on) { SMOKE.putOut(); return; }
      SMOKE.light(it, slots, slot);
      render();
      return;
    }
    if (def.kind === 'lean') {
      if (SIP.on) { SIP.stop(); return; }
      SIP.start(it);
      render();
      return;
    }
    if (def.kind === 'fuel' || def.kind === 'repair') {
      if (window.RPCars && window.RPCars.useKit && window.RPCars.useKit(def.kind, it, slots, slot)) { render(); return; }
    }
    window.showRpToast(def.name);
  }

  // ---- pointer wiring (window level: drag/drop + tap) -----------------------
  window.addEventListener('pointermove', (e) => {
    if (!RP.drag) return;
    const dx = e.clientX - RP.drag.x, dy = e.clientY - RP.drag.y;
    if (Math.hypot(dx, dy) > 6) RP.drag.moved = true;
    const dragEl = $('rp-drag');
    if (dragEl) { dragEl.style.left = (e.clientX - 20) + 'px'; dragEl.style.top = (e.clientY - 20) + 'px'; }
  }, { passive: true });
  window.addEventListener('pointerup', (e) => {
    if (!RP.drag) return;
    const d = RP.drag;
    if (!d.moved) { RP.drag = null; const dragEl = $('rp-drag'); if (dragEl) dragEl.style.display = 'none'; useSlot(d.from, d.slot); return; }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el && el.closest ? el.closest('#rp-inv-root .rp-cell') : null;
    if (cell) dropOn({ list: cell.getAttribute('data-list'), slot: +cell.getAttribute('data-slot') });
    else dropOut();
  });

  // ---- world interactables: dumpsters + wardrobes + drops --------------------
  const RP_TARGETS = [];
  function addBoxTarget(x, z, label, open) {
    RP_TARGETS.push({ x: x, z: z, label: label, open: open });
  }
  function nearestTarget() {
    if (typeof head === 'undefined' || !head) return null;
    let best = null, bd = 2.1 * 2.1;
    for (let i = 0; i < RP_TARGETS.length; i++) {
      const t = RP_TARGETS[i];
      const dx = t.x - head.position.x, dz = t.z - head.position.z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  // ---- money HUD + toasts ----------------------------------------------------
  function syncHud() {
    const el = $('rp-cash');
    if (el) el.textContent = '$' + (RP.money | 0).toLocaleString('en-US');
    if (document.body) document.body.classList.toggle('rp-cash', !!RP.ready && typeof state !== 'undefined' && !!state && state.activeMode === 'role-play');
  }
  let toastTimer = 0;
  window.showRpToast = function (text) {
    const el = $('rp-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 1500);
  };
  window.playPickupBlip = function () {
    try {
      const ctx = typeof ensureAudio === 'function' ? ensureAudio() : null;
      if (!ctx || !ctx.createOscillator) return;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = 660;
      g.gain.setValueAtTime(0.06, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.1);
    } catch (_) {}
  };

  // ---- boot -----------------------------------------------------------------
  function starterKit() {
    // a new character's pocket money; a saved character keeps whatever it left with
    RP.money = 10000; RP.bank = 0; RP.hunger = 100; RP.thirst = 100;
    // Role Play has no loadout screen: she wakes up with ONE random gun and
    // one box of its own ammo — nothing picked in the lobby comes into the city
    const gun = GUN_IDS[Math.floor(Math.random() * GUN_IDS.length)];
    RP.inv[0] = makeGunItem(gun);
    RP.inv[2] = { uid: 'w1', id: 'water', count: 3 };
    RP.inv[3] = { uid: 's1', id: 'snack', count: 3 };
    RP.inv[4] = { uid: 'b1', id: 'bandage', count: 3 };
    RP.inv[5] = { uid: 'm1', id: 'medkit', count: 1 };
    RP.inv[6] = { uid: 'ap1', id: WEAPONS[gun].ammo === 'pistol' ? 'ammo_pistol' : 'ammo_rifle', count: 60 };
    RP.inv[8] = { uid: 'l1', id: 'greenleaf', count: 5 };
    RP.inv[9] = { uid: 'bl1', id: 'blunt', count: 1 };
    // the clothes she has on are hers: one piece of each for her wardrobe
    const look0 = { shirt: 'jacket', pants: 'cargo', shoes: 'sneakers', hat: 'cap', back: 'schoolpack', face: 'mask' };
    let ps = 0;
    Object.keys(look0).forEach((slot) => {
      const list = (typeof CLOTHES_SLOTS === 'object' && CLOTHES_SLOTS[slot]) || [];
      const idx = list.indexOf((typeof equippedLook === 'object' && equippedLook[slot]) || look0[slot]);
      if (idx < 0) return;
      RP.pack[ps++] = { uid: 'c' + slot, id: 'wear_' + slot, style: String(idx), count: 1 };
    });
  }
  // the HUD PASS button shows only while a blunt is lit in her hand
  function syncPassBtn() {
    const b = $('btn-passblunt');
    if (!b) return;
    b.classList.toggle('on', !!SMOKE.on);
    if (!SMOKE.on) return;
    const near = (typeof RPWorld !== 'undefined' && RPWorld.online) && typeof head !== 'undefined' && head &&
      RPWorld.nearestPlayer(head.position.x, head.position.z, 3.2);
    b.textContent = near ? 'PASS BLUNT' : 'PASS BLUNT';
  }
  function boot() {
    if (RP.ready) return;
    injectCss();
    const pb = $('btn-passblunt');
    if (pb) {
      const go = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } if (SMOKE.on) SMOKE.pass(); };
      pb.addEventListener('touchstart', go, { passive: false });
      pb.addEventListener('mousedown', go);
    }
    const root = document.createElement('div');
    root.id = 'rp-inv-root';
    root.addEventListener('click', (e) => { if (e.target === root) API.close(); });
    document.body.appendChild(root);
    const drag = document.createElement('div');
    drag.id = 'rp-drag';
    document.body.appendChild(drag);
    const cash = document.createElement('div');
    cash.id = 'rp-cash';
    document.body.appendChild(cash);
    const toast = document.createElement('div');
    toast.id = 'rp-toast';
    document.body.appendChild(toast);
    if (!RP.inv.some(Boolean)) {
      // this phone's own save first, then a fresh character's kit: nothing
      // collected in Role Play is lost when the page is closed
      const loc = readLocal();
      if (loc) applySavedItems(loc); else starterKit();
    }
    RP.ready = true;
    RP.open = true; render(); RP.open = false; render();   // pre-wire the cells once
    syncHud();
  }

  // ---- world: dumpsters along the streets + an apartment wardrobe -----------
  let worldMade = false, lastWardrobe = '', dropsMade = false;
  let dropGroup = null;
  const dropMeshes = {};
  function buildDumpsters() {
    if (worldMade) return;
    if (typeof NYCRolePlay === 'undefined' || !NYCRolePlay.active() || typeof THREE === 'undefined') return;
    const st = NYCRolePlay.state;
    if (!st || !st.streets || !st.streets.length || typeof mapWorldGroup === 'undefined' || !mapWorldGroup) return;
    worldMade = true;
    const group = new THREE.Group();
    group.name = 'rp-dumpsters';
    const mat = new THREE.MeshLambertMaterial({ color: 0x2f4a3a });
    const lidMat = new THREE.MeshLambertMaterial({ color: 0x22362a });
    const geo = new THREE.BoxGeometry(1.9, 1.25, 1.05);
    const lidGeo = new THREE.BoxGeometry(2.0, 0.12, 1.15);
    const spots = [];
    for (let i = 0; i < st.streets.length && spots.length < 70; i++) {
      const s = st.streets[i];
      const pts = s.pts || [];
      if (pts.length < 2) continue;
      const k = Math.max(1, Math.floor(pts.length * 0.5));
      const a = pts[k - 1], b = pts[k];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const side = (i % 2) ? 1 : -1;
      const off = ((s.w || 8) / 2) + 1.7;
      const x = a[0] + nx * off * side, z = a[1] + nz * off * side;
      try {
        if (typeof NYCRolePlay.blocksAt === 'function' && NYCRolePlay.blocksAt(x, z, 0, 0.25)) continue;
        // a dumpster stands on a sidewalk, never on a bridge deck or over water
        if (typeof NYCRolePlay.onBridge === 'function' && NYCRolePlay.onBridge(x, z, 1.2)) continue;
        if (typeof NYCRolePlay.inLand === 'function' && !NYCRolePlay.inLand(x, z)) continue;
      } catch (_) { continue; }
      const y = (typeof NYCRolePlay.supportY === 'function' && NYCRolePlay.supportY(x, z)) || 0;
      spots.push({ x: x, y: y, z: z, yaw: Math.atan2(dx, dz) });
      const boxId = 'd' + (spots.length - 1);
      addBoxTarget(x, z, 'DUMPSTER', function () {
        API.openBox('DUMPSTER', 'SHARED · DRAG WHAT YOU WANT IN OR OUT', null, 'dumpster', boxId);
      });
    }
    const placed = spots.length;
    if (placed) {
      // draw-call pass: every dumpster body and lid in two instanced draws
      const bodyIM = new THREE.InstancedMesh(geo, mat, placed);
      const lidIM = new THREE.InstancedMesh(lidGeo, lidMat, placed);
      bodyIM.name = 'rp-dumpster-body';
      lidIM.name = 'rp-dumpster-lid';
      bodyIM.frustumCulled = false;
      lidIM.frustumCulled = false;
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const p = new THREE.Vector3();
      const one = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < placed; i++) {
        const s = spots[i];
        q.setFromAxisAngle(up, s.yaw);
        p.set(s.x, s.y + 0.63, s.z);
        m4.compose(p, q, one);
        bodyIM.setMatrixAt(i, m4);
        p.set(s.x, s.y + 0.63 + 0.68, s.z);
        m4.compose(p, q, one);
        lidIM.setMatrixAt(i, m4);
      }
      bodyIM.instanceMatrix.needsUpdate = true;
      lidIM.instanceMatrix.needsUpdate = true;
      group.add(bodyIM);
      group.add(lidIM);
    }
    mapWorldGroup.add(group);
    RP.dumpstersPlaced = placed;
  }
  function buildDropMeshes() {
    if (dropsMade) return;
    if (typeof THREE === 'undefined' || typeof mapWorldGroup === 'undefined' || !mapWorldGroup) return;
    dropsMade = true;
    dropGroup = new THREE.Group();
    dropGroup.name = 'rp-ground-drops';
    mapWorldGroup.add(dropGroup);
  }
  function syncDrops(list) {
    if (typeof THREE === 'undefined' || !dropGroup || !Array.isArray(list)) return;
    const seen = {};
    for (let i = 0; i < list.length; i++) {
      const dr = list[i];
      if (!dr || !dr.uid) continue;
      seen[dr.uid] = true;
      let m = dropMeshes[dr.uid];
      if (!m) {
        const def = itemDef(dr.item);
        const col = parseInt(String(def.col || '#888888').slice(1), 16) || 0x888888;
        m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.22), new THREE.MeshLambertMaterial({ color: col }));
        m.position.set(dr.x, (dr.y || 0) + 0.09, dr.z);
        dropGroup.add(m);
        dropMeshes[dr.uid] = m;
        const uid = dr.uid, x = dr.x, z = dr.z;
        addBoxTarget(x, z, 'PICK UP ' + def.name, function () {
          if (typeof RPWorld !== 'undefined' && RPWorld.online) RPWorld.send('drop-take', { id: uid });
          else window.showRpToast('IT IS NOT A HOTBAR GUN');
        });
      }
    }
    Object.keys(dropMeshes).forEach((uid) => {
      if (seen[uid]) return;
      const m = dropMeshes[uid];
      if (m && m.parent) m.parent.remove(m);
      delete dropMeshes[uid];
    });
  }
  let wardrobeTarget = null;
  function dropWardrobeTarget() {
    if (!wardrobeTarget) return;
    const at = RP_TARGETS.indexOf(wardrobeTarget);
    if (at >= 0) RP_TARGETS.splice(at, 1);
    wardrobeTarget = null;
  }
  // the wardrobe: a real cabinet standing against a free stretch of wall in the
  // apartment (in the room's own coordinates, never on top of furniture, never
  // in the doorway), opening the whole catalog with the ENTER button
  // clothes racks stand in every room that is not a shop: apartments, hallways,
  // the police station and the trap houses (shops keep their own shelves)
  function canWardrobeInterior(I) {
    if (!I || !I.kit || !I.kit.bounds) return false;
    if (I.kind === 'deli' && !(I.bld && I.bld.trapHouse)) return false;
    return true;
  }
  function ensureWardrobe() {
    if (typeof NYCRolePlay === 'undefined' || typeof THREE === 'undefined') return;
    const I = NYCRolePlay.state && NYCRolePlay.state.interior;
    if (!canWardrobeInterior(I)) { lastWardrobe = ''; dropWardrobeTarget(); return; }
    if (I.wardrobeDone) return;
    I.wardrobeDone = true;
    const b = I.kit.bounds;
    const doors = I.kit.doors || [];
    const cols = I.kit.colliders || [];
    function rectFree(cx, cz, hw, hd) {
      if (cx - hw < b.minX + 0.03 || cx + hw > b.maxX - 0.03) return false;
      if (cz - hd < b.minZ + 0.4 || cz + hd > b.maxZ - 0.005) return false;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0);
        const chx = Math.abs(cs) * c.hw + Math.abs(sn) * c.hd;
        const chz = Math.abs(sn) * c.hw + Math.abs(cs) * c.hd;
        // the room's own walls are colliders too: only furniture inside counts
        if (c.x - chx <= b.minX + 0.02 || c.x + chx >= b.maxX - 0.02 ||
            c.z - chz <= b.minZ + 0.02 || c.z + chz >= b.maxZ - 0.02) continue;
        if (Math.abs(cx - c.x) < hw + chx + 0.06 && Math.abs(cz - c.z) < hd + chz + 0.06) return false;
      }
      // the doorway (and the path in front of it) stays clear
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if (Math.abs(cx - d.x) < hw + 0.75 && cz < 2.3) return false;
      }
      return true;
    }
    const depth = 0.55;
    // the widest cabinet the wall has room for; a very tight flat gets a slim one
    const widths = [1.5, 1.3, 1.1, 0.95, 0.8, 0.62];
    let spot = null;
    // back wall first (its face looks into the room), then the two side walls
    for (let wi = 0; wi < widths.length && !spot; wi++) {
      const w = widths[wi];
      for (let x = b.minX + w / 2 + 0.03; x <= b.maxX - w / 2 - 0.03 + 1e-6; x += 0.08) {
        const z = b.maxZ - depth / 2 - 0.01;
        if (rectFree(x, z, w / 2, depth / 2)) { spot = { x: x, z: z, w: w, yaw: 0 }; break; }
      }
    }
    for (let wi = 0; wi < widths.length && !spot; wi++) {
      const w = widths[wi];
      for (const side of [-1, 1]) {
        const x = side < 0 ? b.minX + depth / 2 + 0.02 : b.maxX - depth / 2 - 0.02;
        for (let z = 1.0 + w / 2; z <= b.maxZ - w / 2 - 0.03 + 1e-6; z += 0.08) {
          if (rectFree(x, z, depth / 2, w / 2)) {
            spot = { x: x, z: z, w: w, yaw: side < 0 ? -Math.PI / 2 : Math.PI / 2 };
            break;
          }
        }
        if (spot) break;
      }
    }
    if (!spot) return;
    const w = spot.w, h = 2.05;
    // the cabinet: wooden body, two doors, brass pulls and a top cornice
    const g = new THREE.Group();
    const wood = new THREE.MeshLambertMaterial({ color: 0x5a3f28 });
    const woodDark = new THREE.MeshLambertMaterial({ color: 0x3f2c1b });
    const brass = new THREE.MeshLambertMaterial({ color: 0xb8a26a });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), wood);
    body.position.y = h / 2;
    g.add(body);
    const dw = (w - 0.07) / 2;
    for (const s of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(dw, h - 0.14, 0.035), woodDark);
      door.position.set(s * (dw / 2 + 0.02), h / 2, -depth / 2 - 0.018);
      g.add(door);
      const knob = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.035), brass);
      knob.position.set(s * 0.05, h * 0.52, -depth / 2 - 0.05);
      g.add(knob);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.07, depth + 0.05), woodDark);
    cornice.position.y = h + 0.035;
    g.add(cornice);
    g.position.set(spot.x, 0, spot.z);
    g.rotation.y = spot.yaw;
    g.name = 'rp-wardrobe';
    I.group.add(g);
    cols.push({ x: spot.x, z: spot.z, hw: w / 2, hd: depth / 2, yaw: spot.yaw });
    lastWardrobe = I.ox + ':' + I.oz;
    // its ENTER target sits at the real world spot of the room's wardrobe
    const cs = I.cos || 1, sn = I.sin || 0;
    const wx = I.ox + spot.x * cs + spot.z * sn;
    const wz = I.oz - spot.x * sn + spot.z * cs;
    dropWardrobeTarget();
    addBoxTarget(wx, wz, 'WARDROBE', function () {
      // only what she owns: the pieces she came in with and the ones she bought
      // at a clothing store (in her inventory, backpack or stash) — never the
      // whole catalogue for free
      const seen = {};
      const slots = [];
      const lists = [RP.inv, RP.pack, RP.stash];
      for (let l = 0; l < lists.length; l++) {
        const list = lists[l] || [];
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          if (!it || String(it.id).indexOf('wear_') !== 0) continue;
          const key = it.id + ':' + it.style;
          if (seen[key]) continue;
          seen[key] = true;
          slots.push({ uid: 'wrd_' + key, id: it.id, style: it.style, count: 1 });
        }
      }
      if (!slots.length) {
        window.showRpToast('NO CLOTHES YET · BUY SOME AT A CLOTHING STORE');
        return;
      }
      API.openBox('WARDROBE', 'YOUR CLOTHES · TAP ONE TO WEAR IT · THE PANEL CLOSES TO SHOW YOU',
        slots, 'wardrobe');
    });
    wardrobeTarget = RP_TARGETS[RP_TARGETS.length - 1];
  }
  function worldFrame() {
    buildDumpsters();
    buildDropMeshes();
    ensureWardrobe();
  }

  // ---- the real blunt: model, smoke, puff, pass, toss -----------------------
  // Her LEFT hand is the off hand on this rig (rightArm, +X): the gun is in the
  // other one. The pose is applied inside the body driver (RP_SMOKE.pose) so the
  // rest of her body keeps walking, running, jumping and aiming normally.
  const SMOKE = {
    on: false, lit: 0, puffT: 0, puffPhase: 0, timer: 0, exhale: 0,
    uid: '', model: null, ember: null, puffs: [], tex: null, arm: null, localAim: null
  };
  function smokeTex() {
    if (SMOKE.tex) return SMOKE.tex;
    const cv = document.createElement('canvas');
    cv.width = 32; cv.height = 32;
    const c = cv.getContext('2d');
    const gr = c.createRadialGradient(16, 16, 1, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,0.6)');
    gr.addColorStop(0.5, 'rgba(235,235,235,0.22)');
    gr.addColorStop(1, 'rgba(230,230,230,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
    const t = new THREE.CanvasTexture(cv);
    SMOKE.tex = t;
    return t;
  }
  function makeBluntModel() {
    const g = new THREE.Group();
    // a rolled blunt: brown paper cylinder, twisted end, lit ember at the tip
    const paper = new THREE.MeshLambertMaterial({ color: 0x9a7442 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.17, 10), paper);
    body.rotation.x = Math.PI / 2;     // lie it along the hand's forward axis
    g.add(body);
    const twist = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.026, 8), paper);
    twist.rotation.x = -Math.PI / 2;
    twist.position.z = -0.098;
    g.add(twist);
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), emberMat);
    ember.position.z = 0.086;
    g.add(ember);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.5, depthWrite: false });
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), glowMat);
    glow.position.z = 0.09;
    g.add(glow);
    // a little smoke wisp rising off the lit end so it reads from behind
    const wispMat = new THREE.MeshBasicMaterial({ color: 0xd8d8d8, transparent: true, opacity: 0.4, depthWrite: false });
    const wisp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), wispMat);
    wisp.position.set(0, 0.05, 0.1);
    wisp.scale.set(1, 1.6, 1);
    g.add(wisp);
    g.visible = false;
    g.userData.ember = ember;
    g.userData.glow = glow;
    g.userData.body = body;
    if (typeof scene !== 'undefined' && scene) scene.add(g);
    return g;
  }
  function ensureSmokeModel(d) {
    if (!d || !d.rightArm) return;
    if (!SMOKE.model) SMOKE.model = makeBluntModel();
    if (!SMOKE.model) return;
    const arm = d.rightArm;
    if (SMOKE.model.parent !== arm.jointPivot) {
      arm.jointPivot.add(SMOKE.model);
      // in her fist, poking out past her thumb
      SMOKE.model.position.set(0, -CHARACTER_SPEC.armLower - 0.01, 0.03);
      SMOKE.model.rotation.set(0.5, 0.3, -0.25);
    }
    SMOKE.arm = arm;
    if (SMOKE.model.userData.ember) SMOKE.ember = SMOKE.model.userData.ember;
  }
  function makePuff() {
    const mat = new THREE.SpriteMaterial({ map: smokeTex(), transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.1, 0.1, 0.1);
    sp.visible = false;
    if (typeof scene !== 'undefined' && scene) scene.add(sp);
    return { sp: sp, life: 0, dur: 0.01, vx: 0, vy: 0, vz: 0, size: 0.1 };
  }
  function spawnPuff(x, y, z, big) {
    if (typeof THREE === 'undefined' || typeof scene === 'undefined') return;
    let p = SMOKE.puffs.find((q) => q.life <= 0);
    if (!p) {
      if (SMOKE.puffs.length >= 10) return;
      p = makePuff();
      SMOKE.puffs.push(p);
    }
    p.life = p.dur = big ? 1.9 : 1.4;
    p.size = big ? 0.34 : 0.14;
    p.sp.position.set(x, y, z);
    p.sp.visible = true;
    p.sp.scale.setScalar(0.04);
    p.vx = (Math.random() - 0.5) * 0.1;
    p.vy = big ? 0.28 : 0.22;
    p.vz = (Math.random() - 0.5) * 0.1;
  }
  const smokeWorldV = { a: null };
  let smokeAimZ = null, smokeAimV = null, smokeAimM = null, smokeHandV = null, smokeMouthV = null;
  let smokeRootQ = null, smokeFwdV = null, smokeFlipV = null;
  // online: which players in the city have a lit blunt right now (the server
  // relays every light / put out / pass / toss), so their blunt shows in
  // their hand on every client, not only on their own
  const remoteSmoke = {};
  function smokeTell(on) {
    if (typeof RPWorld !== 'undefined' && RPWorld.online) RPWorld.send('smoke', { on: on ? 1 : 0 });
  }
  if (typeof RPWorld !== 'undefined' && RPWorld.on) {
    RPWorld.on('smoke', function (d) {
      if (!d || typeof d !== 'object') return;
      const from = String(d.from || '');
      if (!from) return;
      if (d.on) {
        // every client runs the lit player's own puff cycle for them, so you
        // watch them raise the blunt and breathe the smoke too
        if (!remoteSmoke[from]) remoteSmoke[from] = { ph: 0, t: Math.random() * 4, ex: 0 };
      } else delete remoteSmoke[from];
    });
  }
  function remoteSmokePos(sid) {
    try {
      const list = (typeof RPWorld !== 'undefined' && RPWorld.players) ? RPWorld.players() : null;
      if (!list) return null;
      for (let i = 0; i < list.length; i++) {
        if (String(list[i].sid) === String(sid)) return { x: list[i].x || 0, y: list[i].y || 0, z: list[i].z || 0 };
      }
    } catch (_) {}
    return null;
  }
  SMOKE.light = function (it) {
    if (SIP.on) SIP.stop(true);
    SMOKE.on = true; SMOKE.uid = it.uid; SMOKE.lit = 0; SMOKE.timer = 0; SMOKE.puffT = 0;
    SMOKE.puffPhase = 0;
    ensureSmokeModel(typeof playerCharacter !== 'undefined' && playerCharacter ? playerCharacter.userData : null);
    if (SMOKE.model) SMOKE.model.visible = true;
    syncPassBtn();
    window.showRpToast('BLUNT LIT');
    smokeTell(true);
  };
  // a lit blunt passed to her: the server says which item arrived from the
  // other player's hand, and she takes it lit at once — in her hand, puffing,
  // with the blunt showing in her hand on every client
  if (typeof RPWorld !== 'undefined' && RPWorld.on) {
    RPWorld.on('blunt', function (d) {
      if (!d || !d.uid || !d.on) return;
      // the passed blunt may have stacked into one she already carried, in
      // which case its own uid is gone: take the blunt she has
      let at = findSlot(RP.inv, d.uid);
      if (at < 0) at = RP.inv.findIndex((x) => x && x.id === 'blunt');
      if (at < 0 || !RP.inv[at]) return;
      SMOKE.light(RP.inv[at]);
      window.showRpToast('THEY PASSED YOU THE BLUNT');
      render();
    });
  }
  SMOKE.putOut = function () {
    SMOKE.on = false;
    smokeTell(false);
    syncPassBtn();
    window.showRpToast('PUT IT OUT');
    render();
  };
  SMOKE.pass = function () {
    if (typeof RPWorld === 'undefined' || !RPWorld.online || typeof head === 'undefined' || !head) { window.showRpToast('NOBODY CLOSE ENOUGH'); return; }
    const uid = SMOKE.uid || (RP.inv.find((x) => x && x.id === 'blunt') || {}).uid;
    if (!uid) { window.showRpToast('NO BLUNT'); return; }
    const other = RPWorld.nearestPlayer(head.position.x, head.position.z, 3.2);
    // lit: 1 — it leaves her hand still burning, so the other player takes it
    // lit in theirs instead of pocketing an unlit one
    if (!other || !RPWorld.send('give', { to: other.sid, uid: uid, lit: 1 })) { window.showRpToast('NOBODY CLOSE ENOUGH'); return; }
    SMOKE.on = false; SMOKE.uid = '';
    smokeTell(false);
    window.showRpToast('PASSED IT TO ' + String(other.name || 'THEM').slice(0, 12));
    render();
  };
  SMOKE.toss = function () {
    const uid = SMOKE.uid || (RP.inv.find((x) => x && x.id === 'blunt') || {}).uid;
    if (!uid) { window.showRpToast('NO BLUNT'); return; }
    if (typeof RPWorld !== 'undefined' && RPWorld.online && RPWorld.send('drop', { uid: uid, count: 1 })) {
      SMOKE.on = false; SMOKE.uid = '';
      smokeTell(false);
      window.showRpToast('THREW IT AWAY');
      render();
      return;
    }
    const at = findSlot(RP.inv, uid);
    if (at >= 0) removeFrom(RP.inv, at, 1);
    SMOKE.on = false; SMOKE.uid = '';
    smokeTell(false);
    window.showRpToast('THREW IT AWAY');
    render();
  };
  // the arm pose, called from inside the body driver right after it poses the
  // arms (before the skinned body is synced), so the rest of her body is free.
  // It runs for HER and for every ONLINE player: a lit blunt shows in the hand
  // of the player who lit it on every other client too.
  SMOKE.pose = function (d, dt) {
    if (!d || typeof THREE === 'undefined') return;
    const isMe = typeof playerCharacter !== 'undefined' && playerCharacter && d === playerCharacter.userData;
    const netId = String(d.netId || '');
    const rs = (!isMe && netId && remoteSmoke[netId]) ? remoteSmoke[netId] : null;
    const active = isMe ? SMOKE.on : !!rs;
    const rate = 1 - Math.exp(-13 * (dt || 0.016));
    if (isMe) d.gtaBluntW = THREE.MathUtils.clamp((d.gtaBluntW || 0) + (active ? 1 : -1) * rate, 0, 1);
    else d.rpBluntW = THREE.MathUtils.clamp((d.rpBluntW || 0) + (active ? 1 : -1) * rate, 0, 1);
    const w = isMe ? d.gtaBluntW : d.rpBluntW;
    if (!d.rightArm || !d.rightArm.rootPivot) return;
    if (w <= 0.002) {
      if (isMe && SMOKE.model) SMOKE.model.visible = false;
      if (!isMe && d.rpBlunt) d.rpBlunt.visible = false;
      return;
    }
    if (isMe) ensureSmokeModel(d);
    else if (!d.rpBlunt && d.rightArm.jointPivot) {
      d.rpBlunt = makeBluntModel();
      d.rightArm.jointPivot.add(d.rpBlunt);
    }
    const mine = isMe ? SMOKE.model : d.rpBlunt;
    if (!mine) return;
    mine.visible = active || w > 0.1;
    // the puff: raise the blunt up to her mouth for a beat, then lower it
    const puff = isMe ? SMOKE.puffPhase : (rs ? rs.ph : 0);
    const up = puff > 0 ? Math.min(1, puff / 0.25) * (1 - Math.max(0, Math.min(1, (puff - 1.15) / 0.35))) : 0;
    const b = (typeof gtaSmooth01 === 'function') ? gtaSmooth01(up) : up;
    const ra = d.rightArm;
    // shoulder slightly forward and out, elbow folded so the fist sits at her
    // chest; the puff lifts the fist up to her mouth and turns it in
    const sx = THREE.MathUtils.lerp(-0.70, -1.60, b);
    const sy = THREE.MathUtils.lerp(-0.15, -0.50, b);
    const sz = THREE.MathUtils.lerp(0.45, 0.0, b);
    const ex = THREE.MathUtils.lerp(-1.40, -1.00, b);
    const ez = THREE.MathUtils.lerp(0, 0, b);
    ra.rootPivot.rotation.x = THREE.MathUtils.lerp(ra.rootPivot.rotation.x, sx, w);
    ra.rootPivot.rotation.y = THREE.MathUtils.lerp(ra.rootPivot.rotation.y, sy, w);
    ra.rootPivot.rotation.z = THREE.MathUtils.lerp(ra.rootPivot.rotation.z, sz, w);
    ra.jointPivot.rotation.x = THREE.MathUtils.lerp(ra.jointPivot.rotation.x, ex, w);
    ra.jointPivot.rotation.y = THREE.MathUtils.lerp(ra.jointPivot.rotation.y, 0, w);
    ra.jointPivot.rotation.z = THREE.MathUtils.lerp(ra.jointPivot.rotation.z, ez, w);
    // held correctly in her hand like a blunt in the fingers (the reference):
    // the lit end (the blunt's local +Z) is angled up at her MOUTH — a
    // diagonal, never straight up. The angle is worked out once while her
    // hand rests at her chest (in the elbow joint's own space), then it stays
    // the same in her hand while she walks, runs, aims or lifts it to puff —
    // it never flips round as the arm swings
    {
      const jp = ra.jointPivot;
      const handV = smokeHandV || (smokeHandV = new THREE.Vector3());
      const mouthV = smokeMouthV || (smokeMouthV = new THREE.Vector3());
      const dirV = smokeAimV || (smokeAimV = new THREE.Vector3());
      if (isMe && typeof head !== 'undefined' && head) {
        const yaw = (typeof state !== 'undefined' && state && typeof state.bodyYaw === 'number') ? state.bodyYaw : 0;
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        mouthV.set(head.position.x + fx * 0.11, head.position.y - 0.05, head.position.z + fz * 0.11);
      } else {
        // an online player's mouth: from their own body (their facing is the
        // root's +Z, the same way every character rig faces)
        const root = d.bodyRig && d.bodyRig.parent;
        jp.updateWorldMatrix(true, false);
        if (root) {
          root.updateWorldMatrix(true, false);
          const rq = smokeRootQ || (smokeRootQ = new THREE.Quaternion());
          const fwd = smokeFwdV || (smokeFwdV = new THREE.Vector3());
          root.getWorldQuaternion(rq);
          fwd.set(0, 0, 1).applyQuaternion(rq);
          mouthV.set(root.position.x + fwd.x * 0.11, root.position.y + 1.60, root.position.z + fwd.z * 0.11);
        } else {
          mouthV.set(0, -CHARACTER_SPEC.armLower, 0).applyMatrix4(jp.matrixWorld);
          mouthV.y += 0.2;
        }
      }
      if (!d.bluntAim || (puff <= 0 && w > 0.95)) {
        jp.updateWorldMatrix(true, false);
        handV.set(0, -CHARACTER_SPEC.armLower - 0.01, 0.03).applyMatrix4(jp.matrixWorld);
        dirV.subVectors(mouthV, handV);
        if (dirV.lengthSq() > 0.09) {
          const invM = smokeAimM || (smokeAimM = new THREE.Matrix4());
          invM.copy(jp.matrixWorld).invert();
          dirV.normalize().transformDirection(invM).normalize();
          if (Math.abs(dirV.y) > 0.2) {
            d.bluntAim = (d.bluntAim || new THREE.Vector3()).copy(dirV);
          }
        }
      }
      // the angle is right, flipped 180°: the lit end must point AWAY (up and
      // out of her fist), not toward her mouth
      const aimLocal = smokeFlipV || (smokeFlipV = new THREE.Vector3());
      const baseAim = d.bluntAim || dirV.set(0.3, 0.9, 0.3).normalize();
      aimLocal.copy(baseAim).negate();
      if (!smokeAimZ) smokeAimZ = new THREE.Vector3(0, 0, 1);
      mine.quaternion.setFromUnitVectors(smokeAimZ, aimLocal);
      // the fist holds it near the twisted end, the ember rising out of it
      mine.position.set(0, -CHARACTER_SPEC.armLower - 0.01, 0.03).addScaledVector(aimLocal, 0.055);
    }
    // burn down: the blunt shortens as it is smoked
    if (isMe && SMOKE.model && SMOKE.model.userData.body) {
      const left = Math.max(0.2, 1 - SMOKE.lit * 0.85);
      SMOKE.model.userData.body.scale.y = left;
      SMOKE.model.userData.body.position.z = -0.055 * (1 - left);
    }
  };
  SMOKE.frame = function (dt) {
    if (typeof THREE === 'undefined') return;
    syncPassBtn();
    // online: the lit blunt is told again every few seconds, so a player who
    // joins the city later still sees it in her hand
    SMOKE.tellT = (SMOKE.tellT || 0) + (dt || 0.016);
    if (SMOKE.tellT > 4) { SMOKE.tellT = 0; smokeTell(!!SMOKE.on); }
    const d = (typeof playerCharacter !== 'undefined' && playerCharacter) ? playerCharacter.userData : null;
    const active = SMOKE.on && d;
    // smoke puffs drift from the ember up and away, and fade
    for (let i = 0; i < SMOKE.puffs.length; i++) {
      const p = SMOKE.puffs[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      const t = 1 - p.life / p.dur;
      p.sp.position.x += p.vx * dt;
      p.sp.position.y += p.vy * dt;
      p.sp.position.z += p.vz * dt;
      p.sp.scale.setScalar(p.size * (0.5 + t * 1.6));
      p.sp.material.opacity = Math.max(0, 0.34 * (1 - t));
      if (p.life <= 0) p.sp.visible = false;
    }
    // online: the other lit players puff too — raise the blunt to their mouth
    // every few seconds and breathe out a cloud, with wisps rising from the
    // lit end in their hand (runs whether or not she is smoking herself)
    for (const k in remoteSmoke) {
      const rr = remoteSmoke[k];
      rr.t = (rr.t || 0) + dt;
      if (rr.ph <= 0 && rr.t > 5.5) { rr.ph = 0.001; rr.t = 0; }
      if (rr.ph > 0) {
        rr.ph += dt;
        if (rr.ph > 1.5) rr.ph = 0;
        if (rr.ph > 1.0 && (rr.ex || 0) < rr.ph) {
          rr.ex = rr.ph;
          const w = remoteSmokePos(k);
          if (w) spawnPuff(w.x, w.y - 0.05, w.z, true);
        }
        if (rr.ph < 0.02) rr.ex = 0;
      }
      if (Math.random() < dt * 2.5) {
        const w = remoteSmokePos(k);
        if (w) spawnPuff(w.x + (Math.random() - 0.5) * 0.12, w.y - 0.38, w.z + (Math.random() - 0.5) * 0.12, false);
      }
    }
    if (!active) {
      if (SMOKE.model && !(d && (d.gtaBluntW || 0) > 0.05)) SMOKE.model.visible = false;
      return;
    }
    SMOKE.lit = Math.min(1, SMOKE.lit + dt / 80);
    SMOKE.timer += dt;
    // puff every ~5.5 s
    SMOKE.puffT += dt;
    if (SMOKE.puffPhase <= 0 && SMOKE.puffT > 5.5) { SMOKE.puffPhase = 0.001; SMOKE.puffT = 0; }
    if (SMOKE.puffPhase > 0) {
      SMOKE.puffPhase += dt;
      if (SMOKE.puffPhase > 1.5) SMOKE.puffPhase = 0;
    }
    // smoke at the lit end
    if (SMOKE.model && SMOKE.model.visible && SMOKE.ember) {
      SMOKE.model.updateWorldMatrix(true, true);
      if (!smokeWorldV.a) smokeWorldV.a = new THREE.Vector3();
      SMOKE.ember.getWorldPosition(smokeWorldV.a);
      if (Math.random() < dt * 6) spawnPuff(smokeWorldV.a.x, smokeWorldV.a.y, smokeWorldV.a.z, false);
    }
    // the exhale: a bigger cloud in front of her face after the puff peaks
    if (SMOKE.puffPhase > 1.0 && SMOKE.exhale < SMOKE.puffPhase) {
      SMOKE.exhale = SMOKE.puffPhase;
      if (typeof head !== 'undefined' && head) {
        const fx = -Math.sin((typeof state !== 'undefined' && state && state.bodyYaw) || 0);
        const fz = -Math.cos((typeof state !== 'undefined' && state && state.bodyYaw) || 0);
        spawnPuff(head.position.x + fx * 0.3, head.position.y - 0.05, head.position.z + fz * 0.3, true);
      }
    }
    if (SMOKE.puffPhase < 0.02) SMOKE.exhale = 0;
    if (SMOKE.lit >= 1) {
      // burned out: one blunt leaves the inventory
      const at = findSlot(RP.inv, SMOKE.uid);
      if (at >= 0) removeFrom(RP.inv, at, 1);
      SMOKE.on = false; SMOKE.uid = '';
      smokeTell(false);
      window.showRpToast('THE BLUNT IS FINISHED');
      render();
    }
  };
  window.RP_SMOKE = SMOKE;

  // ---- the lean cup: double styrofoam cup with the purple drink, sipped idle -
  // Same hand and same idea as the blunt: she carries the cup at her chest and
  // lifts it to her mouth for a sip every few seconds. Tapping the cup in the
  // bag starts or stops it; when the cup is drained one leaves the bag.
  const SIP = {
    on: false, drank: 0, sipT: 0, sipPhase: 0, uid: '', model: null, arm: null
  };
  function makeLeanModel() {
    const g = new THREE.Group();
    // the double cup: a white foam cup with a second cup nested over it, the
    // step showing around the upper half the way the street cups look
    const foam = new THREE.MeshLambertMaterial({ color: 0xe6e3da, side: THREE.DoubleSide });
    const band = new THREE.MeshLambertMaterial({ color: 0xd9d5cb, side: THREE.DoubleSide });
    // built around the grip point: her fist wraps the cup just under the rim
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.029, 0.14, 16, 1, true), foam);
    cup.position.y = -0.042;
    g.add(cup);
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.0425, 0.054, 16, 1, true), band);
    outer.position.y = 0.001;
    g.add(outer);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0032, 6, 20), foam);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.028;
    g.add(lip);
    // the drink inside: dark purple with a lighter swirl on top
    const drink = new THREE.Mesh(new THREE.CircleGeometry(0.041, 18), new THREE.MeshLambertMaterial({ color: 0x5a1e8f }));
    drink.rotation.x = -Math.PI / 2;
    drink.position.y = 0.013;
    g.add(drink);
    const swirl = new THREE.Mesh(new THREE.CircleGeometry(0.026, 12), new THREE.MeshBasicMaterial({ color: 0x9a5fd0, transparent: true, opacity: 0.5, depthWrite: false }));
    swirl.rotation.x = -Math.PI / 2;
    swirl.position.y = 0.014;
    g.add(swirl);
    // scaled to the chunky rig so the cup reads like the reference in her fist
    g.scale.setScalar(1.35);
    g.visible = false;
    if (typeof scene !== 'undefined' && scene) scene.add(g);
    return g;
  }
  function ensureLeanModel(d) {
    if (!d || !d.rightArm) return;
    if (!SIP.model) SIP.model = makeLeanModel();
    if (!SIP.model) return;
    const arm = d.rightArm;
    if (SIP.model.parent !== arm.jointPivot) {
      arm.jointPivot.add(SIP.model);
      SIP.model.position.set(0, -CHARACTER_SPEC.armLower - 0.005, 0.04);
    }
    SIP.arm = arm;
  }
  // online: which players in the city are sipping a cup right now, so the cup
  // shows in their hand on every client too
  const remoteSip = {};
  function sipTell(on) {
    if (typeof RPWorld !== 'undefined' && RPWorld.online) RPWorld.send('sip', { on: on ? 1 : 0 });
  }
  if (typeof RPWorld !== 'undefined' && RPWorld.on) {
    RPWorld.on('sip', function (d) {
      if (!d || typeof d !== 'object') return;
      const from = String(d.from || '');
      if (!from) return;
      if (d.on) {
        if (!remoteSip[from]) remoteSip[from] = { ph: 0, t: Math.random() * 3 };
      } else delete remoteSip[from];
    });
  }
  SIP.start = function (it) {
    if (SMOKE.on) {
      SMOKE.on = false;
      smokeTell(false);
      if (SMOKE.model) SMOKE.model.visible = false;
      syncPassBtn();
    }
    SIP.on = true; SIP.uid = it.uid; SIP.drank = 0; SIP.sipT = 0; SIP.sipPhase = 0;
    ensureLeanModel(typeof playerCharacter !== 'undefined' && playerCharacter ? playerCharacter.userData : null);
    if (SIP.model) SIP.model.visible = true;
    window.showRpToast('SIPPING LEAN');
    sipTell(true);
  };
  SIP.stop = function (silent) {
    SIP.on = false;
    sipTell(false);
    if (silent) return;
    window.showRpToast('PUT THE CUP DOWN');
    render();
  };
  let sipDirV = null, sipInvM = null, sipUpV = null, sipRootQ = null, sipFwdV = null;
  // the cup hand, called from inside the body driver right after it poses the
  // arms (exactly where the blunt is posed) for HER and for ONLINE players
  SIP.pose = function (d, dt) {
    if (!d || typeof THREE === 'undefined') return;
    const isMe = typeof playerCharacter !== 'undefined' && playerCharacter && d === playerCharacter.userData;
    const netId = String(d.netId || '');
    const rs = (!isMe && netId && remoteSip[netId]) ? remoteSip[netId] : null;
    const active = isMe ? SIP.on : !!rs;
    const rate = 1 - Math.exp(-13 * (dt || 0.016));
    if (isMe) d.gtaLeanW = THREE.MathUtils.clamp((d.gtaLeanW || 0) + (active ? 1 : -1) * rate, 0, 1);
    else d.rpLeanW = THREE.MathUtils.clamp((d.rpLeanW || 0) + (active ? 1 : -1) * rate, 0, 1);
    const w = isMe ? d.gtaLeanW : d.rpLeanW;
    if (!d.rightArm || !d.rightArm.rootPivot) return;
    if (w <= 0.002) {
      if (isMe && SIP.model) SIP.model.visible = false;
      if (!isMe && d.rpLean) d.rpLean.visible = false;
      return;
    }
    if (isMe) ensureLeanModel(d);
    else if (!d.rpLean && d.rightArm.jointPivot) {
      d.rpLean = makeLeanModel();
      d.rightArm.jointPivot.add(d.rpLean);
      d.rpLean.position.set(0, -CHARACTER_SPEC.armLower - 0.005, 0.04);
    }
    const mine = isMe ? SIP.model : d.rpLean;
    if (!mine) return;
    mine.visible = active || w > 0.1;
    // the sip: lift the cup up under her chin for a beat, then lower it
    const sip = isMe ? SIP.sipPhase : (rs ? rs.ph : 0);
    const up = sip > 0 ? Math.min(1, sip / 0.3) * (1 - Math.max(0, Math.min(1, (sip - 1.15) / 0.35))) : 0;
    const b = (typeof gtaSmooth01 === 'function') ? gtaSmooth01(up) : up;
    const ra = d.rightArm;
    // shoulder tucked in, elbow folded so the cup sits in front of her chest; a
    // sip brings it up to her mouth
    const sx = THREE.MathUtils.lerp(-0.30, -1.30, b);
    const sy = THREE.MathUtils.lerp(-0.40, -0.80, b);
    const sz = -0.10;
    const ex = THREE.MathUtils.lerp(-1.90, -1.60, b);
    ra.rootPivot.rotation.x = THREE.MathUtils.lerp(ra.rootPivot.rotation.x, sx, w);
    ra.rootPivot.rotation.y = THREE.MathUtils.lerp(ra.rootPivot.rotation.y, sy, w);
    ra.rootPivot.rotation.z = THREE.MathUtils.lerp(ra.rootPivot.rotation.z, sz, w);
    ra.jointPivot.rotation.x = THREE.MathUtils.lerp(ra.jointPivot.rotation.x, ex, w);
    ra.jointPivot.rotation.y = THREE.MathUtils.lerp(ra.jointPivot.rotation.y, 0, w);
    ra.jointPivot.rotation.z = THREE.MathUtils.lerp(ra.jointPivot.rotation.z, 0, w);
    // the cup is gripped upright in her hand while she carries it, and tips
    // back toward her mouth as she sips. Worked out in world space and put
    // into the elbow joint's own space (the same way the blunt is angled) so
    // it never flips round while she walks, runs or aims
    {
      const jp = ra.jointPivot;
      let fx, fz;
      if (isMe) {
        const yaw = (typeof state !== 'undefined' && state && typeof state.bodyYaw === 'number') ? state.bodyYaw : 0;
        fx = -Math.sin(yaw); fz = -Math.cos(yaw);
      } else {
        const root = d.bodyRig && d.bodyRig.parent;
        if (root) {
          root.updateWorldMatrix(true, false);
          const rq = sipRootQ || (sipRootQ = new THREE.Quaternion());
          const fwd = sipFwdV || (sipFwdV = new THREE.Vector3());
          root.getWorldQuaternion(rq);
          fwd.set(0, 0, 1).applyQuaternion(rq);
          fx = fwd.x; fz = fwd.z;
        } else { fx = 0; fz = 1; }
      }
      // idle: straight up; sipping: tipped ~35° back toward her face
      const dir = sipDirV || (sipDirV = new THREE.Vector3());
      const tilt = 0.60 * b;
      dir.set(-fx * Math.sin(tilt), Math.cos(tilt), -fz * Math.sin(tilt));
      jp.updateWorldMatrix(true, false);
      const invM = sipInvM || (sipInvM = new THREE.Matrix4());
      invM.copy(jp.matrixWorld).invert();
      dir.transformDirection(invM).normalize();
      const upV = sipUpV || (sipUpV = new THREE.Vector3(0, 1, 0));
      mine.quaternion.setFromUnitVectors(upV, dir);
    }
  };
  SIP.frame = function (dt) {
    if (typeof THREE === 'undefined') return;
    // online: the sipping cup is told again every few seconds, so a player who
    // joins the city later still sees it in her hand
    SIP.tellT = (SIP.tellT || 0) + (dt || 0.016);
    if (SIP.tellT > 4) { SIP.tellT = 0; sipTell(!!SIP.on); }
    const d = (typeof playerCharacter !== 'undefined' && playerCharacter) ? playerCharacter.userData : null;
    const active = SIP.on && d;
    // online: the other sippers lift their cup on their own cycle too
    for (const k in remoteSip) {
      const rr = remoteSip[k];
      rr.t = (rr.t || 0) + dt;
      if (rr.ph <= 0 && rr.t > 4.5) { rr.ph = 0.001; rr.t = 0; }
      if (rr.ph > 0) {
        rr.ph += dt;
        if (rr.ph > 1.5) rr.ph = 0;
      }
    }
    if (!active) {
      if (SIP.model && !(d && (d.gtaLeanW || 0) > 0.05)) SIP.model.visible = false;
      return;
    }
    SIP.drank = Math.min(1, SIP.drank + dt / 90);
    // a sip every ~4.5 s
    SIP.sipT += dt;
    if (SIP.sipPhase <= 0 && SIP.sipT > 4.5) { SIP.sipPhase = 0.001; SIP.sipT = 0; }
    if (SIP.sipPhase > 0) {
      SIP.sipPhase += dt;
      if (SIP.sipPhase > 1.5) SIP.sipPhase = 0;
    }
    if (SIP.drank >= 1) {
      // drained: the cup leaves the inventory
      const at = findSlot(RP.inv, SIP.uid);
      if (at >= 0) removeFrom(RP.inv, at, 1);
      SIP.on = false; SIP.uid = '';
      sipTell(false);
      window.showRpToast('THE CUP IS EMPTY');
      render();
    }
  };
  window.RP_SIP = SIP;

  // ---- live ammo: the drawn gun's item is the real magazine ----------------
  function syncAmmo() {
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') return;
    const wasReload = RP.wasReload;
    RP.wasReload = !!state.isReloading;
    const g = drawnGun();
    if (!g || state.usingKnife) return;
    const pistol = (WEAPONS[g.gun] || WEAPONS.deagle).ammo === 'pistol';
    const ammoId = pistol ? 'ammo_pistol' : 'ammo_rifle';
    if (wasReload && !state.isReloading) {
      // the reload just finished: fill the magazine from the ammo boxes she has
      const cap = (typeof getMagCapacity === 'function') ? getMagCapacity(getEquippedWeaponSpec()) : 30;
      const need = Math.max(0, cap - (g.ammo | 0));
      const got = need > 0 ? removeById(ammoId, need) : 0;
      g.ammo = (g.ammo | 0) + got;
      state.ammo = Math.min(cap, g.ammo | 0);
      if (got === 0) window.showRpToast('NO ' + (pistol ? 'PISTOL' : 'RIFLE') + ' AMMO');
      RP.dirty = true;
      try { updateHUD(); } catch (_) {}
    } else if (!state.isReloading) {
      // firing spends the gun item's own rounds
      g.ammo = Math.max(0, state.ammo | 0);
    }
  }

  // ---- boxes: open a container, shared dumpsters online ---------------------
  function openBox(title, sub, slots, kind, boxId) {
    const server = (kind === 'dumpster') && typeof RPWorld !== 'undefined' && RPWorld.online;
    if (server) {
      const id = boxId || 'd0';
      RP.box = { id: id, title: title, sub: sub, slots: new Array(8).fill(null), kind: kind, maxW: 80, server: true };
      RPWorld.send('box-open', { id: id });
      const cached = RPWorld.state.lastBox && RPWorld.state.lastBox['box:' + id];
      if (cached && Array.isArray(cached.slots)) RP.box.slots = cached.slots;
    } else {
      let localSlots = slots;
      if (!localSlots || kind === 'dumpster') {
        // an offline test city: the dumpster still holds its loot (own copy)
        localSlots = new Array(8).fill(null);
        if (kind === 'dumpster') {
          if (Math.random() < 0.45) {
            const g = GUN_IDS[Math.floor(Math.random() * GUN_IDS.length)];
            localSlots[Math.floor(Math.random() * 8)] = makeGunItem(g);
          }
          if (Math.random() < 0.3) localSlots[2 + Math.floor(Math.random() * 5)] = { uid: newUid('bd'), id: 'bandage', count: 1 };
          if (Math.random() < 0.25) localSlots[1 + Math.floor(Math.random() * 6)] = { uid: newUid('lt'), id: 'lighter', count: 1 };
        }
      }
      RP.box = { title: title, sub: sub, slots: localSlots, kind: kind, maxW: 80, server: false };
    }
    RP.open = true;
    render();
  }

  // ---- server events -------------------------------------------------------
  function bindServer() {
    if (typeof RPWorld === 'undefined' || RPWorld.__invBound) return;
    RPWorld.__invBound = true;
    RPWorld.on('rp-apply', onServerApply);
    RPWorld.on('box', (d) => {
      if (!RP.box || !RP.box.server) return;
      if (d.id !== 'box:' + RP.box.id) return;
      RP.box.slots = Array.isArray(d.slots) ? d.slots : new Array(8).fill(null);
      render();
    });
    RPWorld.on('drops', (d) => syncDrops(d.list || []));
  }

  // ---- public API ------------------------------------------------------------
  const API = {
    boot: boot,
    state: RP,
    give: giveItem,
    drop: function (uid) { if (typeof RPWorld !== 'undefined' && RPWorld.online) return RPWorld.send('drop', { uid: uid, count: 1 }); return false; },
    toggle(open) {
      RP.open = (open === undefined) ? !RP.open : !!open;
      if (!RP.open) { RP.box = null; RP.packOpen = false; }
      if (typeof state !== 'undefined' && state && state.activeMode) state.isPaused = false;
      render();
    },
    close() { RP.open = false; RP.box = null; render(); },
    // Role Play has ended (the player left the city): the bag panel, the ENTER
    // button and the cash HUD belong to the city, never to the next game mode
    onRolePlayEnd() {
      RP.open = false; RP.box = null; RP.packOpen = false; RP.started = false;
      try { render(); } catch (_) {}
      const btn = document.getElementById('rp-enter-btn');
      if (btn) { btn.classList.remove('on'); btn.style.display = 'none'; }
      if (document.body) document.body.classList.remove('rp-cash', 'rp-map');
    },
    // open a container panel beside the inventory (dumpster, wardrobe, ...)
    openBox: openBox,
    openStash() {
      RP.box = { title: 'STASH', sub: 'SAFEHOUSE STORAGE', slots: RP.stash, kind: 'stash', maxW: 60, server: false };
      RP.open = true; render();
    },
    findSlot: findSlot,
    removeById: removeById,
    countId: countId,
    itemDef: itemDef,
    icon: iconUrl,
    sameStack: sameStack,
    ITEMS: ITEMS,
    WEAPONS: WEAPONS,
    rndAttach: rndAttach,
    newUid: newUid,
    // the holster bar: draw / holster / swap through the first row's guns
    drawSlot: drawSlot,
    holsterAll: holsterAll,
    cycleHotGun: cycleHotGun,
    hotGunSlots: hotGunSlots,
    // local save (this phone's storage) + wardrobe rules for people and tests
    saveLocal: saveLocal,
    loadLocal: readLocal,
    applySavedItems: applySavedItems,
    canWardrobeInterior: canWardrobeInterior,
    addTarget: addBoxTarget,
    openTarget(i) { const t = RP_TARGETS[i]; if (t && t.open) t.open(); },
    targets: RP_TARGETS,
    nearest: nearestTarget,
    money(v) {
      if (v !== undefined) { RP.money = Math.max(0, v | 0); RP.dirty = true; syncHud(); }
      return RP.money;
    },
    spend(n) { n = n | 0; if (RP.money < n) return false; RP.money -= n; RP.dirty = true; syncHud(); return true; },
    earn(n) { RP.money += n | 0; RP.dirty = true; syncHud(); },
    applyServer: onServerApply,
    applyServerBank(d) { if (d && typeof d.bank === 'number') RP.bank = d.bank | 0; if (d && typeof d.money === 'number') RP.money = d.money | 0; syncHud(); },
    payoff: function (base, save) { return { base: base, save: save }; },
    onRolePlayStart(saved) {
      boot();
      bindServer();
      if (saved && typeof saved === 'object') {
        // the server's save wins when it has items; a new character keeps what
        // this phone already saved locally (nothing picked up is thrown away)
        if (Array.isArray(saved.inv) && saved.inv.length) applySavedItems(saved);
        else if (typeof saved.money === 'number') { RP.money = saved.money | 0; }
        if (Array.isArray(saved.pack) && saved.pack.length && !(RP.pack && RP.pack.some(Boolean))) {
          applySavedItems({ pack: saved.pack });
        }
        if (Array.isArray(saved.stash) && saved.stash.length && !(RP.stash && RP.stash.some(Boolean))) {
          applySavedItems({ stash: saved.stash });
        }
      }
      RP.hot = -1; RP.lastGun = -1; RP.started = false;
      // she starts with her hands empty (no gun in them yet)
      try { holsterAll(); } catch (_) {}
      // back into the room she left: the server kept which one it was
      if (saved && window.NYCRolePlay && saved.room) {
        try { window.NYCRolePlay.restore(saved); } catch (_) {}
      }
      RP.dirty = true;
      saveLocal();
      if (document.body) document.body.classList.add('rp-map');
      syncHud();
      // other RP systems come up with the same saved bundle
      if (window.RPShops && window.RPShops.onRolePlayStart) { try { RPShops.onRolePlayStart(saved || {}); } catch (_) {} }
      if (window.RP_LIFE && window.RP_LIFE.onRolePlayStart) { try { RP_LIFE.onRolePlayStart(saved || {}); } catch (_) {} }
      if (window.RPCars && window.RPCars.onRolePlayStart) { try { RPCars.onRolePlayStart(saved || {}); } catch (_) {} }
      if (window.RP_PHONE && window.RP_PHONE.onRolePlayStart) { try { RP_PHONE.onRolePlayStart(saved || {}); } catch (_) {} }
      if (window.RPPolice && window.RPPolice.onSaved) { try { RPPolice.onSaved(saved || {}); } catch (_) {} }
    },
    // save snapshot for the server (sent as the room's "rp" message)
    snapshot() {
      const s = { money: RP.money, inv: [], hot: RP.hot, bank: RP.bank, hunger: RP.hunger, thirst: RP.thirst };
      try { s.job = (window.RPPolice && RPPolice.P) ? (RPPolice.P.job || '') : ''; } catch (_) {}
      for (let i = 0; i < SLOTS; i++) {
        const it = RP.inv[i];
        s.inv.push(it ? { uid: it.uid, id: it.id, gun: it.gun, attach: it.attach, style: it.style, count: it.count, ammo: it.ammo } : null);
      }
      const packOne = (it) => it ? { uid: it.uid, id: it.id, gun: it.gun, attach: it.attach, style: it.style, count: it.count, ammo: it.ammo } : null;
      s.pack = RP.pack.map(packOne);
      s.stash = RP.stash.map(packOne);
      try { s.name = (typeof smPlayerName === 'function') ? smPlayerName() : ''; } catch (_) {}
      // real door coordinates for job destinations (the station + store doors)
      try {
        if (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.state) {
          const st = NYCRolePlay.state;
          const spots = [];
          if (st.station && st.station.x) spots.push({ x: Math.round(st.station.x), z: Math.round(st.station.z) });
          const dl = st.doorList || [];
          for (let i = 0; i < dl.length && spots.length < 16; i += Math.max(1, Math.floor(dl.length / 14))) {
            const b = dl[i];
            if (b && b.door) spots.push({ x: Math.round(b.door.x + b.door.nx * 1.6), z: Math.round(b.door.z + b.door.nz * 1.6) });
          }
          if (spots.length) s.spots = spots;
        }
      } catch (_) {}
      return s;
    },
    /* game frame hook: the ENTER HUD button, the bag button and saving */
    frame(dt, net) {
      if (typeof state === 'undefined' || !state) return;
      // an offline Role Play (a local test city) boots her inventory here too
      if (!RP.ready && state.activeMode === 'role-play') boot();
      if (!RP.ready) return;
      if (state.activeMode === 'role-play') {
        // she comes into the city with her hands empty (not a gun in them)
        if (!RP.started) { RP.started = true; holsterAll(); }
        worldFrame();
        bindServer();
        syncHotWithHand();
        syncAmmo();
      }
      const inRp = state.activeMode === 'role-play' && !state.isPaused;
      // the regular HUD ENTER button: a dumpster / wardrobe / door prompt
      const btn = $('rp-enter-btn');
      const doorEl = $('nyc-prompt');
      const doorOn = !!(doorEl && doorEl.style.display === 'block');
      if (inRp) {
        const t = nearestTarget();
        const doorTxt = doorOn ? (($('nyc-prompt-btn') || {}).textContent || 'ENTER') : '';
        // inside a room a door prompt (exit / back to the hallway) comes
        // first unless a container is right beside her: a stash a few steps
        // away never keeps her from leaving the apartment
        let useT = t;
        if (t && doorOn && typeof NYCRolePlay !== 'undefined' && NYCRolePlay.state &&
            NYCRolePlay.state.interior && /EXIT|BACK TO|LEAVE|HALLWAY|STREET/i.test(doorTxt) &&
            typeof head !== 'undefined' && head) {
          const dx = t.x - head.position.x, dz = t.z - head.position.z;
          if (dx * dx + dz * dz > 1.5 * 1.5) useT = null;
        }
        const label = useT ? useT.label : doorTxt;
        if (btn) {
          btn.classList.toggle('on', !!label);
          const lbl = btn.querySelector('span');
          if (lbl) lbl.textContent = label;
          btn.setAttribute('data-target', useT ? String(RP_TARGETS.indexOf(useT)) : '-1');
          btn.style.display = label ? 'flex' : 'none';
        }
      } else if (btn) btn.classList.remove('on');
      // save the world state to this phone (and to the server when online):
      // a gun picked up, bought or stored is never lost on a reload
      RP.saveAcc += dt || 0.016;
      if (inRp && RP.saveAcc >= 1.5 && RP.dirty) {
        RP.saveAcc = 0; RP.dirty = false;
        saveLocal();
        if (!(net && net.room && net.phase === 'playing')) return;
        const s = API.snapshot();
        // world position + facing (interiors are far off the map: keep both)
        s.x = head.position.x; s.y = head.position.y - 1.65; s.z = head.position.z;
        s.yaw = state.bodyYaw || state.yaw || 0;
        if (typeof NYCRolePlay !== 'undefined') {
          const I = NYCRolePlay.state.interior;
          s.room = I ? (I.kind || 'int') : '';
          s.bld = I && I.bld ? (I.bld.name || '') + '|' + (I.label || '') : '';
          if (I) { s.lx = head.position.x - I.ox; s.lz = head.position.z - I.oz; }
        }
        try { net.room.send('rp', s); } catch (_) {}
      }
    }
  };
  window.RPInv = API;

  // ---- key + HUD button wiring ------------------------------------------------
  window.addEventListener('keydown', (e) => {
    const code = e.code || '';
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') return;
    if (code === 'KeyB') { API.toggle(); e.preventDefault(); }
    else if (code === 'Escape' && RP.open) { API.close(); e.preventDefault(); }
    else if (/^Digit[1-5]$/.test(code) && !RP.open) { drawSlot(+code.slice(5) - 1); e.preventDefault(); }
    else if (code === 'KeyQ' && !RP.open) { drawSlot(RP.hot === RP.lastGun ? -1 : RP.lastGun); e.preventDefault(); }
    else if (code === 'KeyG' && !RP.open) { if (SMOKE.on) SMOKE.toss(); e.preventDefault(); }
  });
  window.addEventListener('DOMContentLoaded', () => { /* boot is called when Role Play starts */ });
  // closing or hiding the page writes what she owns to this phone at once
  window.addEventListener('pagehide', () => { try { saveLocal(); } catch (_) {} });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { try { saveLocal(); } catch (_) {} } });
})();
