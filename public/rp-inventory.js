// ============================================================================
// ROLE PLAY — FiveM-style inventory, containers, dumpsters, wardrobe, money
// ----------------------------------------------------------------------------
// Built as its own file so the game page only needs small hooks. Everything is
// drawn in code (no art assets): boxed dark panels (ox_inventory look), a grid
// of item slots with counts, a weight bar, the first row as the hotbar (guns in
// that row are the ones that can be drawn), drag and drop between slots and
// containers (backpack, dumpsters, wardrobe, ground), guns as items with their
// own random/default attachments, exclusive holster state, and cash.
//
// State lives in RP_INV (client) and is saved through the Role Play room
// (SMNet room message "rp") so the persistent server keeps it between visits.
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const SLOTS = 30;            // 3 rows of 10: row 1 is the hotbar
  const ROW = 10;
  const WEIGHT_MAX = 60;       // kg

  // ---- item registry -------------------------------------------------------
  // icon: short code drawn in the slot box; col: its box colour
  const ITEMS = {
    money: { name: 'CASH', col: '#2f9a52', code: '$', stack: 100000, w: 0, kind: 'cash' },
    greenleaf: { name: 'GREEN LEAF', col: '#3f7d33', code: 'GL', stack: 50, w: 0.05, kind: 'leaf', price: 60 },
    blunt: { name: 'BLUNT', col: '#4f7a3a', code: 'BL', stack: 5, w: 0.02, kind: 'blunt' },
    water: { name: 'WATER', col: '#2f6aa8', code: 'WA', stack: 10, w: 0.5, kind: 'food', heal: 15 },
    snack: { name: 'SNACK', col: '#b7752a', code: 'SN', stack: 10, w: 0.1, kind: 'food', heal: 10 },
    bandage: { name: 'BANDAGE', col: '#c8bda6', code: 'BD', stack: 10, w: 0.05, kind: 'heal', heal: 25 },
    medkit: { name: 'MEDKIT', col: '#b83a3a', code: 'MK', stack: 5, w: 0.6, kind: 'heal', heal: 80 },
    ammo_pistol: { name: 'PISTOL AMMO', col: '#8a6a2a', code: 'AP', stack: 200, w: 0.01, kind: 'ammo', ammo: 'pistol', count: 30 },
    ammo_rifle: { name: 'RIFLE AMMO', col: '#8a6a2a', code: 'AR', stack: 200, w: 0.02, kind: 'ammo', ammo: 'rifle', count: 30 }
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
  function makeGunItem(gun, attach) {
    const w = WEAPONS[gun] || WEAPONS.deagle;
    itemSeq++;
    return {
      uid: 'g' + Date.now().toString(36) + (itemSeq % 97),
      id: 'weapon', gun: gun, attach: attach || rndAttach(gun),
      count: 1, ammo: w.ammo === 'pistol' ? 12 : 20
    };
  }
  function itemDef(it) {
    if (!it) return null;
    if (it.id === 'weapon') {
      const w = WEAPONS[it.gun] || WEAPONS.deagle;
      return { name: w.name, col: '#3a3d45', code: w.name.slice(0, 2), kind: 'weapon', w: w.w, stack: 1 };
    }
    if (String(it.id).indexOf('wear_') === 0) {
      const slot = String(it.id).slice(5);
      const lab = (typeof CLOTHES_LABELS === 'object' && CLOTHES_LABELS[equippedLook[slot]]) || slot.toUpperCase();
      return { name: lab, col: '#6a5aa0', code: slot.slice(0, 2).toUpperCase(), kind: 'wear', w: 0, stack: 1 };
    }
    return ITEMS[it.id] || { name: String(it.id).toUpperCase(), col: '#444', code: '??', kind: 'misc', w: 0.1, stack: 1 };
  }

  // ---- state ---------------------------------------------------------------
  const RP = {
    ready: false, open: false, money: 2000,
    inv: new Array(SLOTS).fill(null),       // slot -> item or null
    pack: new Array(16).fill(null),         // backpack (nested)
    hot: -1,                                // drawn gun slot (-1 = empty hands)
    lastGun: -1,
    box: null,                              // open container { id, title, slots, kind }
    saveAcc: 0, dirty: true, panel: null, drag: null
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
    // stack first (same id, same gun/attach, room in the stack)
    if ((def.stack || 1) > 1) {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (!s || s.id !== it.id || s.gun !== it.gun || s.attach !== it.attach) continue;
        const room = (def.stack || 1) - (s.count || 1);
        if (room <= 0) continue;
        const put = Math.min(room, it.count || 1);
        s.count = (s.count || 1) + put;
        it.count = (it.count || 1) - put;
        if ((it.count || 0) <= 0) return true;
      }
    }
    const at = firstEmpty(slots, from);
    if (at < 0) return false;
    slots[at] = { ...it };
    return true;
  }
  function giveItem(it, silent) {
    if (it.id === 'money') { RP.money += it.count || 0; RP.dirty = true; syncHud(); return true; }
    const ok = addTo(RP.inv, it, 0);
    if (ok) { RP.dirty = true; render(); syncHud(); if (typeof playPickupBlip === 'function') playPickupBlip(); }
    else if (!silent && typeof showRpToast === 'function') showRpToast('INVENTORY FULL');
    return ok;
  }
  function removeFrom(slots, i, n) {
    const it = slots[i]; if (!it) return null;
    const take = Math.min(n || 1, it.count || 1);
    const out = { ...it, count: take };
    if ((it.count || 1) > take) it.count = (it.count || 1) - take;
    else slots[i] = null;
    RP.dirty = true;
    return out;
  }

  // ---- weapon / holster wiring (the FiveM rule) -----------------------------
  // The first row is the hotbar: only a gun in the first row can be drawn. The
  // state is exclusive (in hand <-> holstered): picking a slot holsters what
  // she holds and draws what was picked; empty hands put the gun away.
  function gunInSlot(i) {
    const it = RP.inv[i];
    return (it && it.id === 'weapon') ? it : null;
  }
  function holsterAll() {
    RP.hot = -1;
    if (typeof state !== 'undefined' && state) {
      loadoutState.activeSlot = 'melee';
      loadoutState.melee = 'knife';
      state.usingKnife = true;
      try { applyEquippedWeaponToRig(true); } catch (_) {}
    }
  }
  function drawSlot(i) {
    if (i < 0 || i >= ROW) { holsterAll(); syncHud(); return; }
    const it = gunInSlot(i);
    if (!it) { holsterAll(); syncHud(); return; }
    if (RP.hot === i) { holsterAll(); syncHud(); return; } // holster what is in hand
    RP.hot = i; RP.lastGun = i;
    if (typeof state !== 'undefined' && state) {
      loadoutState.activeSlot = 'primary';
      loadoutState.primary = it.gun;
      loadoutState.melee = 'knife';
      state.usingKnife = false;
      try {
        applyEquippedWeaponToRig(true);
        state.ammo = Math.min(getMagCapacity(getEquippedWeaponSpec()), it.ammo || 1);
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
    .rp-grid.narrow { grid-template-columns: repeat(8, 40px); }
    .rp-cell { width: 40px; height: 40px; border-radius: 7px; background: rgba(30, 32, 38, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.06); position: relative; display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 800; letter-spacing: 0.4px; color: #f1ece1; cursor: pointer; touch-action: none;
      transition: transform 0.06s ease, border-color 0.1s ease; user-select: none; }
    .rp-cell.hot { border-color: rgba(246, 201, 90, 0.5); }
    .rp-cell.hotrow { border-color: rgba(246, 201, 90, 0.2); }
    .rp-cell.on { border-color: #f6c95a; box-shadow: 0 0 0 1px rgba(246, 201, 90, 0.35) inset; }
    .rp-cell:active { transform: scale(0.94); }
    .rp-cell .n { position: absolute; right: 3px; bottom: 2px; font-size: 9px; font-weight: 800; color: #fff;
      text-shadow: 0 1px 2px #000; }
    .rp-cell .k { position: absolute; left: 3px; top: 2px; font-size: 8px; color: #8d8574; }
    .rp-cell .ico { width: 26px; height: 26px; border-radius: 6px; display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 900; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,0.5); }
    .rp-weight { height: 6px; border-radius: 4px; background: rgba(255, 255, 255, 0.08); overflow: hidden; margin: 8px 0 2px; }
    .rp-weight i { display: block; height: 100%; background: linear-gradient(90deg, #f6c95a, #e09a2a); width: 0%; }
    .rp-close { border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(30, 32, 38, 0.9); color: #d9d3c4;
      border-radius: 6px; font-size: 10px; font-weight: 800; letter-spacing: 0.8px; padding: 5px 9px; cursor: pointer; }
    #rp-enter-btn { display: none; }
    /* the old bottom-centre prompt is gone: interaction is a regular HUD button */
    #nyc-prompt { display: none !important; }
    .rp-enter-btn { display: none; flex-direction: column; align-items: center; justify-content: center; }
    .rp-enter-btn.on { display: flex; }
    .rp-enter-btn span { font-size: 9px; letter-spacing: 0.6px; text-align: center; line-height: 1.1; max-width: 60px; }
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

  // ---- DOM -----------------------------------------------------------------
  function slotHtml(it, i, slots, opts) {
    const def = itemDef(it);
    const key = opts && opts.hot ? `<div class="k">${i < ROW ? (i + 1) : ''}</div>` : '';
    const on = opts && opts.hot && i === RP.hot ? ' on' : '';
    const hotrow = opts && opts.hot && i < ROW ? ' hotrow' : '';
    const draggable = it ? ` data-uid="${it.uid}"` : '';
    const ico = it ? `<div class="ico" style="background:${def.col}">${def.code}</div>` : '';
    const cnt = it && (it.count || 1) > 1 ? `<div class="n">${it.count}</div>` : '';
    return `<div class="rp-cell${on}${hotrow}" data-slot="${i}" data-list="${opts && opts.list}"${draggable}>${key}${ico}${cnt}</div>`;
  }
  function panelHtml(title, sub, slots, opts) {
    let cells = '';
    for (let i = 0; i < slots.length; i++) cells += slotHtml(slots[i], i, slots, opts);
    const w = weightOf(slots), wMax = opts && opts.maxW ? opts.maxW : WEIGHT_MAX;
    const pct = Math.max(0, Math.min(100, (w / wMax) * 100));
    const cls = opts && opts.narrow ? 'rp-grid narrow' : 'rp-grid';
    return `<div class="rp-box"><div class="rp-head"><div><div class="rp-title">${title}</div>
      <div class="rp-sub">${sub}</div></div>${opts && opts.closable ? '<button class="rp-close">CLOSE</button>' : ''}</div>
      <div class="${cls}">${cells}</div>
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
    html += panelHtml('INVENTORY', 'FIRST ROW = HOTBAR · ' + RP.money + ' CASH', RP.inv, { hot: true, list: 'inv', closable: true });
    if (RP.box) {
      html += panelHtml(RP.box.title, RP.box.sub || 'CONTAINER', RP.box.slots, { list: 'box', narrow: true, maxW: RP.box.maxW || 80 });
    } else if (RP.packOpen) {
      html += panelHtml('BACKPACK', 'STORAGE (NESTED)', RP.pack, { list: 'pack', narrow: true, maxW: 25 });
    }
    root.innerHTML = html;
    wireCells();
  }

  // ---- drag and drop between slots and containers ---------------------------
  function listOf(name) { return name === 'pack' ? RP.pack : (name === 'box' ? (RP.box ? RP.box.slots : null) : RP.inv); }
  function wireCells() {
    const dragEl = $('rp-drag');
    document.querySelectorAll('#rp-inv-root .rp-close').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); API.close(); });
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); API.close(); }, { passive: false });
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
    if (target.list === 'inv' && target.slot >= ROW ? false : true) { /* noop */ }
    if (fi === target.slot && target.list === d.from) return;
    const dst = to[target.slot];
    // gun rule: a gun in a nested container cannot be used; it is only moved
    if (dst && dst.uid === it.uid) return;
    from[fi] = dst || null;
    to[target.slot] = it;
    RP.dirty = true;
    // if the drawn gun was moved out of the first row, holster it
    if (d.from === 'inv' && fi === RP.hot && (target.list !== 'inv' || target.slot >= ROW)) holsterAll();
    if (target.list === 'inv' && target.slot === RP.hot && it.id !== 'weapon') holsterAll();
    render(); syncHud();
  }
  function useSlot(listName, slot) {
    const slots = listOf(listName);
    const it = slots && slots[slot];
    if (!it) return;
    const def = itemDef(it);
    if (it.id === 'weapon') {
      if (listName === 'inv' && slot < ROW) drawSlot(slot);
      else showRpToast('MOVE THE GUN TO THE FIRST ROW');
      return;
    }
    if (def.kind === 'food' || def.kind === 'heal') {
      if (typeof state === 'undefined' || !state) return;
      state.hp = Math.min(state.maxHp || 300, (state.hp || 0) + (def.heal || 10));
      try { updateHUD(); } catch (_) {}
      removeFrom(slots, slot, 1);
      showRpToast('USED ' + def.name);
      render(); syncHud();
      return;
    }
    if (def.kind === 'leaf') {
      // smoke it: a blunt appears in her left hand (held, puffed, passed or
      // dropped through the RP smoke helpers)
      removeFrom(slots, slot, 1);
      giveItem({ uid: 'b' + Date.now().toString(36), id: 'blunt', count: 1 }, true);
      showRpToast('ROLLED A BLUNT · USE IT AGAIN TO LIGHT IT');
      return;
    }
    if (def.kind === 'wear') {
      // the wardrobe: tapping a slot puts the next piece on her right there in
      // the room (no extra screen) — her look travels to everyone online
      const slot = String(it.id).slice(5);
      const list = (typeof CLOTHES_SLOTS === 'object' && CLOTHES_SLOTS[slot]) || [];
      const next = list.indexOf(equippedLook[slot]) + 1;
      equippedLook[slot] = next >= list.length ? null : list[next];
      try { applyEquippedLook(); } catch (_) {}
      showRpToast(equippedLook[slot] ? (CLOTHES_LABELS[equippedLook[slot]] || equippedLook[slot]) : 'REMOVED');
      if (RP.box) {
        for (let i = 0; i < RP.box.slots.length; i++) {
          const s = RP.box.slots[i];
          if (s && s.id === it.id) { RP.box.title = 'WARDROBE'; break; }
        }
      }
      render();
      return;
    }
    if (def.kind === 'blunt' && window.RP_SMOKE) {
      RP_SMOKE.toggle(true);
      render();
    }
  }

  // ---- pointer wiring (window level: drag/drop + tap) ------------------------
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
    else { const dragEl = $('rp-drag'); if (dragEl) dragEl.style.display = 'none'; RP.drag = null; }
  });

  // ---- world interactables: dumpsters + wardrobes ----------------------------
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
    if (document.body) document.body.classList.toggle('rp-cash', !!RP.ready && typeof state !== 'undefined' && state.activeMode === 'role-play');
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
  function boot() {
    if (RP.ready) return;
    injectCss();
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
    // starter kit (for now): $2,000 and one of everything that can be carried
    // — two guns (first row, the hotbar), both ammo types, food, heals, a blunt
    // and a small stack of Green Leaf (a stack, never unlimited)
    if (!RP.inv.some(Boolean)) {
      RP.money = 2000;
      RP.inv[0] = makeGunItem('deagle');
      RP.inv[1] = makeGunItem('m4');
      RP.inv[2] = { uid: 'w1', id: 'water', count: 3 };
      RP.inv[3] = { uid: 's1', id: 'snack', count: 3 };
      RP.inv[4] = { uid: 'b1', id: 'bandage', count: 3 };
      RP.inv[5] = { uid: 'm1', id: 'medkit', count: 1 };
      RP.inv[6] = { uid: 'ap1', id: 'ammo_pistol', count: 60 };
      RP.inv[7] = { uid: 'ar1', id: 'ammo_rifle', count: 90 };
      RP.inv[8] = { uid: 'l1', id: 'greenleaf', count: 5 };
      RP.inv[9] = { uid: 'bl1', id: 'blunt', count: 1 };
    }
    RP.ready = true;
    RP.open = true; render(); RP.open = false; render();   // pre-wire the cells once
    syncHud();
  }

  // ---- public API ------------------------------------------------------------
  // ---- world: dumpsters along the streets + an apartment wardrobe -----------
  let worldMade = false, lastWardrobe = '';
  let cboxSeq = 0;
  function makeDumpsterContent() {
    const slots = new Array(8).fill(null);
    if (Math.random() < 0.45) {
      const g = GUN_IDS[Math.floor(Math.random() * GUN_IDS.length)];
      slots[Math.floor(Math.random() * slots.length)] = makeGunItem(g);
    }
    if (Math.random() < 0.3) slots[2 + Math.floor(Math.random() * 5)] = { uid: 'tr' + (++cboxSeq), id: 'bandage', count: 1 };
    return slots;
  }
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
    let placed = 0;
    for (let i = 0; i < st.streets.length && placed < 70; i++) {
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
      } catch (_) { continue; }
      const y = (typeof NYCRolePlay.supportY === 'function' && NYCRolePlay.supportY(x, z)) || 0;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y + 0.63, z);
      m.rotation.y = Math.atan2(dx, dz);
      const lid = new THREE.Mesh(lidGeo, lidMat);
      lid.position.set(0, 0.68, 0);
      m.add(lid);
      group.add(m);
      const slots = makeDumpsterContent();
      addBoxTarget(x, z, 'DUMPSTER', function () {
        API.openBox('DUMPSTER', 'SEARCH · DRAG WHAT YOU WANT INTO YOUR POCKETS', slots, 'dumpster');
      });
      placed++;
    }
    mapWorldGroup.add(group);
    RP.dumpstersPlaced = placed;
  }
  function ensureWardrobe() {
    if (typeof NYCRolePlay === 'undefined' || typeof THREE === 'undefined') return;
    const I = NYCRolePlay.state && NYCRolePlay.state.interior;
    if (!I || I.kind !== 'apt') { lastWardrobe = ''; return; }
    const key = I.ox + ':' + I.oz;
    if (key === lastWardrobe) return;
    lastWardrobe = key;
    // the wardrobe stands against the bedroom wall; it opens with the ENTER button
    const lx = 2.0, lz = 6.6;
    const x = I.ox + lx, z = I.oz + lz;
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.6), new THREE.MeshLambertMaterial({ color: 0x5a3f28 }));
    m.position.set(x, 1.05, z);
    I.group.add(m);
    addBoxTarget(x, z, 'WARDROBE', function () {
      const slots = ['shirt', 'pants', 'shoes', 'hat', 'back', 'face'].map((sl) => ({ uid: 'wear_' + sl, id: 'wear_' + sl, count: 1 }));
      API.openBox('WARDROBE', 'TAP A SLOT TO CYCLE · LIVE ON YOUR CHARACTER', slots, 'wardrobe');
    });
  }
  function worldFrame() {
    buildDumpsters();
    ensureWardrobe();
  }

  const API = {
    boot: boot,
    state: RP,
    give: giveItem,
    toggle(open) {
      RP.open = (open === undefined) ? !RP.open : !!open;
      if (!RP.open) { RP.box = null; RP.packOpen = false; }
      if (typeof state !== 'undefined' && state && state.activeMode) state.isPaused = false;
      render();
    },
    close() { RP.open = false; RP.box = null; render(); },
    // open a container panel beside the inventory (dumpster, wardrobe, ...)
    openBox(title, sub, slots, kind) {
      RP.box = { title: title, sub: sub, slots: slots, kind: kind || 'box', maxW: 80 };
      RP.open = true;
      render();
    },
    addTarget: addBoxTarget,
    openTarget(i) { const t = RP_TARGETS[i]; if (t && t.open) t.open(); },
    targets: RP_TARGETS,
    nearest: nearestTarget,
    money(v) { if (v !== undefined) { RP.money = Math.max(0, v | 0); syncHud(); } return RP.money; },
    spend(n) { n = n | 0; if (RP.money < n) return false; RP.money -= n; RP.dirty = true; syncHud(); return true; },
    payoff: function (base, save) { return { base: base, save: save }; },
    onRolePlayStart(saved) {
      boot();
      if (saved && typeof saved === 'object') {
        if (typeof saved.money === 'number') RP.money = saved.money | 0;
        if (Array.isArray(saved.inv) && saved.inv.length) {
          RP.inv = new Array(SLOTS).fill(null);
          for (let i = 0; i < Math.min(SLOTS, saved.inv.length); i++) {
            const it = saved.inv[i];
            if (it && it.id) RP.inv[i] = { uid: it.uid || ('s' + i), id: it.id, gun: it.gun, attach: it.attach, count: it.count || 1, ammo: it.ammo };
          }
        }
        RP.hot = -1; RP.lastGun = -1;
      }
      if (document.body) document.body.classList.add('rp-map');
      syncHud();
    },
    // save snapshot for the server (sent as the room's "rp" message)
    snapshot() {
      const s = { money: RP.money, inv: [], hot: RP.hot };
      for (let i = 0; i < SLOTS; i++) {
        const it = RP.inv[i];
        s.inv.push(it ? { uid: it.uid, id: it.id, gun: it.gun, attach: it.attach, count: it.count, ammo: it.ammo } : null);
      }
      return s;
    },
    /* game frame hook: the ENTER HUD button, the bag button and saving */
    frame(dt, net) {
      if (!RP.ready || typeof state === 'undefined' || !state) return;
      if (state.activeMode === 'role-play') worldFrame();
      const inRp = state.activeMode === 'role-play' && !state.isPaused;
      // the regular HUD ENTER button: a dumpster / wardrobe / door prompt
      const btn = $('rp-enter-btn');
      const doorEl = $('nyc-prompt');
      const doorOn = !!(doorEl && doorEl.style.display === 'block');
      if (inRp) {
        const t = nearestTarget();
        const label = t ? t.label : (doorOn ? (($('nyc-prompt-btn') || {}).textContent || 'ENTER') : '');
        if (btn) {
          btn.classList.toggle('on', !!label);
          const lbl = btn.querySelector('span');
          if (lbl) lbl.textContent = label;
          btn.setAttribute('data-target', t ? String(RP_TARGETS.indexOf(t)) : '-1');
          btn.style.display = label ? 'flex' : 'none';
        }
      } else if (btn) btn.classList.remove('on');
      // save the world state to the server now and then (and on changes)
      RP.saveAcc += dt || 0.016;
      if (inRp && net && net.room && net.phase === 'playing' && RP.saveAcc >= 1.5 && RP.dirty) {
        RP.saveAcc = 0; RP.dirty = false;
        const s = API.snapshot();
        s.x = head.position.x; s.y = head.position.y - 1.65; s.z = head.position.z;
        s.yaw = state.bodyYaw || state.yaw || 0;
        if (typeof NYCRolePlay !== 'undefined') {
          const I = NYCRolePlay.state.interior;
          s.room = I ? (I.kind || 'int') : '';
          s.bld = I && I.bld ? (I.bld.name || '') + '|' + (I.label || '') : '';
          if (I) { s.x = head.position.x - I.ox; s.y = head.position.y - 1.65; s.z = head.position.z - I.oz; }
        }
        try { net.room.send('rp', s); } catch (_) {}
      }
      // keys: B opens the bag, 1..5 draw the hotbar guns, G drops the blunt
      if (RP.open && !RP.box && !RP.packOpen && state.isPaused) { /* keep open while the panel is up */ }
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
  });
  window.addEventListener('DOMContentLoaded', () => { /* boot is called when Role Play starts */ });

  // ---- smoke: the blunt in her left hand (puff, pass, throw away) -------------
  const SMOKE = {
    on: false, lit: 0, puffT: 0, timer: 0,
    toggle(v) {
      SMOKE.on = (v === undefined) ? !SMOKE.on : !!v;
      SMOKE.lit = SMOKE.on ? 0.01 : 0;
      showRpToast(SMOKE.on ? 'BLUNT LIT' : 'PUT OUT');
    },
    frame(dt) {
      if (!SMOKE.on) return;
      SMOKE.lit = Math.min(1, SMOKE.lit + dt / 90);
      SMOKE.timer += dt;
      // the left hand holds it: the arm stays up in a smoking idle while the
      // rest of her body keeps doing its own thing (walk, run, aim, fire)
      const d = (typeof playerCharacter !== 'undefined' && playerCharacter) ? playerCharacter.userData : null;
      if (d && d.leftArm && d.leftArm.rootPivot) {
        const rest = SMOKE.timer * 1.4;
        const up = 0.34 + Math.sin(SMOKE.puffT * 3.2) * 0.02;
        d.leftArm.rootPivot.rotation.x = -1.15 - up;
        d.leftArm.rootPivot.rotation.y = 0.28;
        d.leftArm.rootPivot.rotation.z = -0.22;
        d.leftArm.jointPivot.rotation.x = -1.05 + Math.sin(rest) * 0.03;
      }
      // puff every few seconds: a brief hand-to-mouth raise
      SMOKE.puffT += dt;
      if (SMOKE.puffT > 6.5) SMOKE.puffT = 0;
      if (SMOKE.lit >= 1) { SMOKE.on = false; showRpToast('BLUNT FINISHED'); }
    },
    pass() { SMOKE.on = false; showRpToast('PASSED THE BLUNT'); }
  };
  window.RP_SMOKE = SMOKE;
})();
