// ============================================================================
// ROLE PLAY — shops, gun shop fitting, ATM/bank, job board, marketplace, trade
// ----------------------------------------------------------------------------
// Phase 4 of the live city. Every one of the store doors is a real shop with
// real stock (restocked over time), cash on the HUD buys it and the item lands
// in her inventory. The gun shop fits attachments to the gun you own, the pawn
// shop and the Green Leaf buyer pay for what you bring, the job board at the
// station pays for runs across the city, the ATM takes and gives cash, the
// marketplace lists your items for other players, and a face-to-face trade is
// two boxed panels side by side (drag & drop, live mirrored offers, server
// escrow, both confirm, cancel returns, walking off cancels).
//
// Online the server (RpWorld) owns stock, cash, escrow and listings; offline
// the same panels work on her own inventory.
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const SHOP_KINDS = [
    'corner', 'corner', 'corner', 'liquor', 'corner', 'gun', 'clothes', 'pawn',
    'corner', 'corner', 'gas', 'corner', 'corner', 'corner', 'pawn', 'gas'
  ];
  const KIND_NAME = {
    corner: 'CORNER STORE', liquor: 'LIQUOR STORE', gun: 'GUN SHOP',
    clothes: 'CLOTHING STORE', pawn: 'PAWN SHOP', gas: 'GAS STATION',
    trap: 'TRAP HOUSE'
  };
  const CLOTHES_SLOTS_LOCAL = { shirt: 42, pants: 31, shoes: 23, hat: 15, back: 14, face: 4 };
  const CLOTHES_PRICE = 160;
  const WEAR_SLOTS = ['shirt', 'pants', 'shoes', 'hat', 'back', 'face'];
  // every style of a clothing slot, in the same order the wardrobe uses
  function wearCount(slot) {
    const list = (typeof CLOTHES_SLOTS === 'object' && CLOTHES_SLOTS[slot]) || [];
    return list.length || CLOTHES_SLOTS_LOCAL[slot] || 8;
  }
  function wearLabel(slot, style) {
    const list = (typeof CLOTHES_SLOTS === 'object' && CLOTHES_SLOTS[slot]) || [];
    const key = list[parseInt(style, 10)];
    const lab = (key && typeof CLOTHES_LABELS === 'object' && CLOTHES_LABELS[key]) || '';
    const n = parseInt(style, 10);
    return lab || (String(slot || 'CLOTHING').toUpperCase() + (isFinite(n) ? ' #' + (n + 1) : ''));
  }
  // the clothing store rack: every style of every slot, one line each, so the
  // whole wardrobe can be bought instead of a random piece per slot
  function clothesRows() {
    const out = [];
    for (let si = 0; si < WEAR_SLOTS.length; si++) {
      const slot = WEAR_SLOTS[si];
      const n = wearCount(slot);
      for (let k = 0; k < n; k++) {
        out.push({
          key: 'clothes:' + slot + ':' + k, id: 'wear_' + slot, slot: slot, style: String(k),
          count: 99, price: CLOTHES_PRICE, kind: 'wear', label: wearLabel(slot, k)
        });
      }
    }
    return out;
  }
  function ownsWear(slot, style) {
    const st = window.RPInv && window.RPInv.state;
    if (!st) return false;
    const lists = [st.inv, st.pack, st.stash];
    for (let li = 0; li < lists.length; li++) {
      const arr = lists[li] || [];
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        if (it && it.id === 'wear_' + slot && String(it.style) === String(style)) return true;
      }
    }
    return false;
  }
  const GUN_PRICE = {
    deagle: 1200, g17: 700, magnum: 1500, m4: 2600, ak47: 2400, mp5: 1700,
    p90: 2100, shotgun: 1400, sniper: 3000
  };
  const ATT_NAMES = ['OPTIC', 'SUPPRESSOR', 'MAGAZINE', 'LASER', 'STOCK'];
  const ATT_PRICE = [220, 340, 180, 140, 260];
  const LOCAL_STOCK = {
    corner: [['water', 8], ['snack', 8], ['bandage', 5], ['medkit', 2], ['lighter', 3], ['wrap', 6], ['ammo_pistol', 60], ['ammo_rifle', 30]],
    liquor: [['water', 6], ['snack', 4], ['lighter', 2], ['wrap', 4], ['bandage', 2]],
    gun: [['gun:deagle', 1], ['gun:g17', 1], ['gun:magnum', 1], ['gun:mp5', 1], ['gun:m4', 1], ['gun:ak47', 1], ['gun:shotgun', 1], ['gun:p90', 1], ['ammo_pistol', 120], ['ammo_rifle', 90]],
    clothes: [['clothes:shirt', 6], ['clothes:pants', 6], ['clothes:shoes', 5], ['clothes:hat', 5], ['clothes:back', 4], ['clothes:face', 3]],
    pawn: [['bandage', 3], ['medkit', 1]],
    gas: [['fuel', 4], ['repairkit', 2], ['snack', 5], ['water', 5], ['lighter', 2]],
    // the trap house shelves the gun shop stock with its green leaf and cups of lean
    trap: [['gun:deagle', 1], ['gun:g17', 1], ['gun:magnum', 1], ['gun:mp5', 1], ['gun:m4', 1], ['gun:ak47', 1], ['gun:shotgun', 1], ['gun:p90', 1], ['ammo_pistol', 120], ['ammo_rifle', 90], ['greenleaf', 5], ['lean', 5]]
  };

  const S = {
    open: false, kind: '', shop: 0, trap: false, kindName: '', stock: [], restockAt: 0,
    tab: 'buy', gunUid: '', sel: '', price: 0, sell: null,
    trade: null, tradeId: '', tradeOther: '', tradeFrom: '', tradeTo: '',
    tradeReq: null, tradeWait: '', tradeDone: '',
    jobs: [], activeJob: null, market: [], atm: null, msg: ''
  };
  let root = null, cssDone = false, dragEl = null;

  function toast(t) { if (typeof window.showRpToast === 'function') window.showRpToast(String(t || '').slice(0, 40)); }
  function money() { return (window.RPInv ? RPInv.money() : 0) | 0; }

  // ---- CSS -----------------------------------------------------------------
  function injectCss() {
    if (cssDone) return;
    cssDone = true;
    const s = document.createElement('style');
    s.id = 'rp-shop-css';
    s.textContent = `
    #rp-shop-root { position: fixed; inset: 0; z-index: 271; display: none; align-items: center; justify-content: center;
      background: rgba(6, 7, 9, 0.6); font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    #rp-shop-root.open { display: flex; }
    .rps-box { background: rgba(16, 17, 20, 0.96); border: 1px solid rgba(245, 190, 80, 0.28); border-radius: 10px;
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.6); padding: 10px; color: #ece6d8; pointer-events: auto; max-height: 86vh;
      overflow-y: auto; overflow-x: hidden; }
    .rps-box + .rps-box { margin-left: 10px; }
    .rps-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
    .rps-title { font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: #f6c95a; }
    .rps-sub { font-size: 10px; color: #9d9686; letter-spacing: 0.6px; }
    .rps-row { display: flex; align-items: center; gap: 7px; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.05); }
    .rps-ico { width: 28px; height: 28px; border-radius: 6px; display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 900; color: #fff; flex: none; }
    .rps-name { flex: 1; min-width: 0; font-size: 10px; font-weight: 700; letter-spacing: 0.4px; overflow: hidden;
      text-overflow: ellipsis; white-space: nowrap; }
    .rps-meta { font-size: 9px; color: #9d9686; }
    .rps-btn { border: 1px solid rgba(246, 201, 90, 0.4); background: rgba(30, 32, 38, 0.95); color: #f6c95a;
      border-radius: 6px; font-size: 10px; font-weight: 800; letter-spacing: 0.6px; padding: 5px 8px; cursor: pointer; flex: none; }
    .rps-btn.off { border-color: rgba(255,255,255,0.12); color: #6d675c; }
    .rps-btn.sel { border-color: #9fe08a; color: #9fe08a; }
    .rps-tabs { display: flex; gap: 5px; margin-bottom: 6px; flex-wrap: wrap; }
    .rps-pic { width: 30px; height: 30px; border-radius: 6px; display: block; flex: none; object-fit: contain; }
    .rps-pic.ico { width: 28px; height: 28px; border-radius: 5px; pointer-events: none; }
    .rps-box .rps-pic.ico { flex: none; }
    .rps-cell { width: 34px; height: 34px; border-radius: 6px; background: rgba(30, 32, 38, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.06); position: relative; display: flex; align-items: center; justify-content: center;
      cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none; flex: none; }
    .rps-cell .ico { width: 24px; height: 24px; border-radius: 5px; display: flex; align-items: center; justify-content: center;
      font-size: 9px; font-weight: 900; color: #fff; }
    .rps-cell .n { position: absolute; right: 2px; bottom: 1px; font-size: 8px; font-weight: 800; color: #fff;
      text-shadow: 0 1px 2px #000; }
    .rps-grid { display: grid; grid-template-columns: repeat(6, 34px); gap: 4px; }
    .rps-cash { font-size: 11px; font-weight: 800; letter-spacing: 0.8px; color: #9fe08a; }
    .rps-note { font-size: 9px; color: #f6c95a; min-height: 12px; letter-spacing: 0.5px; }
    .rps-drop { min-height: 42px; border: 1px dashed rgba(246, 201, 90, 0.4); border-radius: 7px; padding: 4px;
      display: flex; gap: 4px; flex-wrap: wrap; }
    .rps-rowline { display: flex; gap: 6px; align-items: center; }
    .rps-x { width: 34px; display: flex; align-items: center; justify-content: center; color: #9d9686; font-size: 12px; }`;
    document.head.appendChild(s);
  }

  // ---- shared helpers --------------------------------------------------------
  function gunName(id) { return (RPInv.WEAPONS[id] || { name: String(id).toUpperCase() }).name; }
  function gunPrice(id) { return GUN_PRICE[id] || 800; }
  // the same little pictures the inventory draws for every item
  function picOf(it) { return (window.RPInv && RPInv.icon) ? RPInv.icon(it) : ''; }
  function picRow(row) {
    let it = null;
    if (row.kind === 'gun') it = { id: 'weapon', gun: row.gun };
    else if (row.kind === 'wear') it = { id: row.id, style: (row.style !== undefined && row.style !== null && row.style !== '') ? String(row.style) : '0' };
    else it = { id: row.id, gun: row.gun };
    return picOf(it);
  }
  function picImg(url, col, code, kind) {
    if (url) return `<img class="${kind ? 'rps-pic ' + kind : 'rps-pic'}" src="${url}" alt="" draggable="false">`;
    return `<div class="${kind ? 'ico ' + kind : 'rps-ico'}" style="background:${col}">${code}</div>`;
  }
  function stockRow(sell) {
    // one shop line
    const R = window.RPInv, def = R.itemDef(sell.item);
    let row = sell;
    if (!row) return '';
    if (row.kind === 'gun') {
      const g = row.gun;
      const price = row.price || gunPrice(g);
      return `<div class="rps-row">${picImg(picRow(row), '#3a3d45', gunName(g).slice(0, 2))}
        <div class="rps-name">${gunName(g)}<div class="rps-meta">IN STOCK ${row.count} · RANDOM ATTACHMENTS</div></div>
        <button class="rps-btn ${row.count > 0 ? '' : 'off'}" data-buy="${row.key}" data-n="${row.kind === 'ammo' ? 1 : 1}">$${price}</button></div>`;
    }
    const name = row.id.indexOf('wear_') === 0
      ? ('CLOTHING · ' + String(row.slot || '').toUpperCase())
      : def.name;
    const col = row.id.indexOf('wear_') === 0 ? '#6a5aa0' : def.col;
    const code = row.id.indexOf('wear_') === 0 ? String(row.slot || 'cl').slice(0, 2).toUpperCase() : def.code;
    const meta = row.kind === 'ammo' ? ('BOX OF 30 · STOCK ' + row.count)
      : ('STOCK ' + row.count);
    // ammo is sold by the 30-round box, so the button shows the box price
    const unit = typeof row.price === 'number' ? row.price : 10;
    const price = row.kind === 'ammo' ? Math.ceil(unit * 30) : unit;
    return `<div class="rps-row">${picImg(picRow(row), col, code)}
      <div class="rps-name">${name}<div class="rps-meta">${meta}</div></div>
      <button class="rps-btn ${row.count > 0 ? '' : 'off'}" data-buy="${row.key}">$${price}</button></div>`;
  }

  // ---- opening the panels ----------------------------------------------------
  function ensureRoot() {
    if (root) return;
    injectCss();
    root = document.createElement('div');
    root.id = 'rp-shop-root';
    root.addEventListener('click', (e) => { if (e.target === root) close(); });
    document.body.appendChild(root);
    if (!dragEl) {
      dragEl = document.createElement('div');
      dragEl.id = 'rp-drag';
      dragEl.style.cssText = 'position:fixed;z-index:280;width:34px;height:34px;pointer-events:none;display:none;border-radius:6px;align-items:center;justify-content:center;font-size:9px;font-weight:800;color:#fff;';
      document.body.appendChild(dragEl);
    }
  }
  function close() {
    if (S.kind === 'trade') sendTradeCancel();
    S.open = false; S.kind = ''; S.trade = null; S.tradeId = ''; S.tradeReq = null; S.tradeWait = ''; S.tradeDone = '';
    if (root) { root.classList.remove('open'); root.innerHTML = ''; }
  }
  function show() {
    ensureRoot();
    S.open = true;
    if (root) root.classList.add('open');
    render();
  }

  // ---- shop ------------------------------------------------------------------
  function shopKindOf(shop) { return SHOP_KINDS[Math.abs(shop | 0) % SHOP_KINDS.length]; }
  // a trap house is a gun shop with its own shelves, keyed by the building flag
  function curKind() { return S.trap ? 'trap' : shopKindOf(S.shop); }
  function localStock(shop, trap) {
    const kind = trap ? 'trap' : shopKindOf(shop);
    if (kind === 'clothes') return clothesRows();
    const list = LOCAL_STOCK[kind] || LOCAL_STOCK.corner;
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const key = list[i][0], count = list[i][1];
      if (key.indexOf('gun:') === 0) {
        const g = key.slice(4);
        out.push({ key: key, id: 'weapon', gun: g, count: count, price: gunPrice(g), kind: 'gun' });
      } else if (key.indexOf('clothes:') === 0) {
        const slot = key.slice(8);
        out.push({ key: key, id: 'wear_' + slot, slot: slot, count: count, price: CLOTHES_PRICE, kind: 'wear' });
      } else {
        const def = window.RPInv.ITEMS[key] || {};
        const isAmmo = key === 'ammo_pistol' || key === 'ammo_rifle';
        const price = typeof def.price === 'number' ? def.price : 10;
        out.push({ key: key, id: key, count: count, price: price, kind: isAmmo ? 'ammo' : 'item' });
      }
    }
    return out;
  }
  function openShop(bldOrIdx) {
    const bld = (bldOrIdx && typeof bldOrIdx === 'object') ? bldOrIdx : null;
    const shop = bld ? (bld.store | 0) : (bldOrIdx | 0);
    const trap = !!(bld && bld.trapHouse);
    S.kind = 'shop'; S.shop = shop; S.trap = trap;
    S.kindName = trap ? KIND_NAME.trap : (KIND_NAME[shopKindOf(shop)] || 'STORE');
    S.tab = 'buy'; S.gunUid = ''; S.sel = ''; S.price = 0;
    if (window.RPWorld && RPWorld.online) {
      S.stock = [];
      RPWorld.send('shop-open', { shop: shop, trap: trap ? 1 : 0 });
    } else {
      S.stock = localStock(shop, trap);
    }
    show();
    if (window.RPWorld && RPWorld.online) render();
  }
  function findStock(key) {
    for (let i = 0; i < S.stock.length; i++) if (S.stock[i].key === key) return S.stock[i];
    return null;
  }
  function buyLocal(key) {
    const R = window.RPInv;
    const row = findStock(key);
    if (!row) return;
    if (row.count <= 0) { toast('OUT OF STOCK'); return; }
    let item = null, price = row.price;
    if (row.kind === 'gun') {
      item = { id: 'weapon', gun: row.gun, attach: R.rndAttach(row.gun), count: 1, ammo: (R.WEAPONS[row.gun] || {}).ammo === 'pistol' ? 12 : 20 };
    } else if (row.kind === 'wear') {
      const total = wearCount(row.slot);
      const given = (row.style !== undefined && row.style !== null && row.style !== '') ? (parseInt(row.style, 10) | 0) : -1;
      const stIdx = given >= 0 ? ((given % total) + total) % total : Math.floor(Math.random() * total);
      item = { id: row.id, style: String(stIdx), count: 1 };
    } else if (row.kind === 'ammo') {
      price = Math.ceil(row.price * 30);
      item = { id: row.id, count: 30 };
    } else {
      item = { id: row.id, count: 1 };
    }
    if (R.money() < price) { toast('NOT ENOUGH CASH'); return; }
    item.uid = R.newUid('b');
    if (!R.give(item)) return;
    R.money(R.money() - price);
    row.count--;
    toast('BOUGHT ' + R.itemDef(item).name);
    render();
  }
  function buy(key, n) {
    if (window.RPWorld && RPWorld.online) { RPWorld.send('shop-buy', { shop: S.shop, key: key, n: n || 1, trap: S.trap ? 1 : 0 }); return; }
    buyLocal(key);
  }
  function sellableHere(kind, it) {
    const R = window.RPInv, def = R.itemDef(it);
    if (it.id === 'greenleaf') return Math.round(def.price * 0.75);
    if (kind === 'pawn' && R.ITEMS[it.id]) return Math.round((R.ITEMS[it.id].price || 0) * 0.45);
    return 0;
  }
  function sell(uid, count) {
    if (window.RPWorld && RPWorld.online) { RPWorld.send('shop-sell', { shop: S.shop, uid: uid, count: count || 1, trap: S.trap ? 1 : 0 }); return; }
    const R = window.RPInv, st = R.state;
    const at = R.findSlot(st.inv, uid);
    if (at < 0) return;
    const it = st.inv[at];
    const unit = sellableHere(curKind(), it);
    if (!(unit > 0)) { toast("THEY WON'T BUY THAT"); return; }
    const take = Math.min(it.count || 1, count || 1);
    if ((it.count || 1) > take) it.count -= take; else st.inv[at] = null;
    R.earn(unit * take);
    toast('SOLD FOR $' + (unit * take));
    render();
  }
  function fitAttachment(uid, slot) {
    if (window.RPWorld && RPWorld.online) {
      const R = window.RPInv, st = R.state;
      const at = R.findSlot(st.inv, uid);
      const it = at >= 0 ? st.inv[at] : null;
      if (!it) return;
      const cur = parseInt(String(it.attach || '00000').charAt(slot), 10) || 0;
      const maxAtt = (R.WEAPONS[it.gun] || {}).ammo === 'pistol' ? 2 : 3;
      const next = cur >= maxAtt ? 0 : cur + 1;
      RPWorld.send('gun-att', { uid: uid, slot: slot, att: next });
      return;
    }
    const R = window.RPInv, st = R.state;
    const at = R.findSlot(st.inv, uid);
    if (at < 0) return;
    const it = st.inv[at];
    if (!it || it.id !== 'weapon') return;
    const bits = String(it.attach || '00000').padEnd(5, '0').split('');
    const cur = parseInt(bits[slot], 10) || 0;
    const maxAtt = (R.WEAPONS[it.gun] || {}).ammo === 'pistol' ? 2 : 3;
    const next = cur >= maxAtt ? 0 : cur + 1;
    if (next > 0) {
      if (R.money() < ATT_PRICE[slot]) { toast('NOT ENOUGH CASH'); return; }
      R.money(R.money() - ATT_PRICE[slot]);
    }
    bits[slot] = String(next);
    it.attach = bits.join('');
    toast(next > 0 ? ('FITTED ' + ATT_NAMES[slot]) : ('REMOVED ' + ATT_NAMES[slot]));
    render();
  }

  // ---- bank / ATM -------------------------------------------------------------
  function openAtm() {
    S.kind = 'atm'; S.atm = { money: money(), bank: (window.RPInv ? RPInv.state.bank : 0) | 0 };
    if (window.RPWorld && RPWorld.online) RPWorld.send('bank', { op: 'show' });
    show();
  }
  function bankOp(op, amount) {
    if (window.RPWorld && RPWorld.online) { RPWorld.send('bank', { op: op, amount: amount | 0 }); return; }
    const R = window.RPInv, st = R.state;
    if (op === 'deposit') { if (st.money < amount) { toast('NOT ENOUGH CASH'); return; } st.money -= amount; st.bank = (st.bank | 0) + amount; }
    else if (op === 'withdraw') { if ((st.bank | 0) < amount) { toast('NOT ENOUGH IN BANK'); return; } st.bank -= amount; st.money += amount; }
    R.money(st.money);
    toast((op === 'deposit' ? 'DEPOSITED $' : 'WITHDREW $') + amount);
    render();
  }

  // ---- job board --------------------------------------------------------------
  function openBoard() {
    S.kind = 'board';
    if (window.RPWorld && RPWorld.online) RPWorld.send('job-list', {});
    show();
  }
  function jobTake(id) {
    if (window.RPWorld && RPWorld.online) RPWorld.send('job-take', { id: id });
  }
  function jobCancel() {
    if (window.RPWorld && RPWorld.online) RPWorld.send('job-cancel', {});
  }
  function jobMarker() {
    // a glowing ring where the job wants her (drawn in the world)
    if (typeof THREE === 'undefined' || typeof mapWorldGroup === 'undefined' || !mapWorldGroup) return;
    if (!S.marker) {
      S.marker = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.05, 20),
        new THREE.MeshBasicMaterial({ color: 0xf6c95a, transparent: true, opacity: 0.7, depthWrite: false }));
      mapWorldGroup.add(S.marker);
    }
    const job = S.activeJob;
    if (!job || !job.to) { S.marker.visible = false; return; }
    let y = 0;
    try { y = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.supportY) ? (NYCRolePlay.supportY(job.to.x, job.to.z) || 0) : 0; } catch (_) {}
    S.marker.position.set(job.to.x, y + 0.08, job.to.z);
    S.marker.visible = true;
  }

  // ---- marketplace -------------------------------------------------------------
  function openMarket() {
    S.kind = 'market'; S.sel = ''; S.price = 0;
    if (window.RPWorld && RPWorld.online) RPWorld.send('market', {});
    show();
  }
  function marketSell(uid, price) {
    if (window.RPWorld && RPWorld.online) RPWorld.send('market-sell', { uid: uid, price: price });
    render();
  }
  function marketBuy(id) {
    if (window.RPWorld && RPWorld.online) RPWorld.send('market-buy', { id: id });
  }
  function marketCancel(id) {
    if (window.RPWorld && RPWorld.online) RPWorld.send('market-cancel', { id: id });
  }

  // ---- face-to-face trade (two panels, server escrow) ------------------------
  function openTrade() {
    if (!(window.RPWorld && RPWorld.online)) { toast('TRADE NEEDS ANOTHER PLAYER ONLINE'); return; }
    if (typeof head === 'undefined' || !head) return;
    const other = RPWorld.nearestPlayer(head.position.x, head.position.z, 4.2);
    if (!other) { toast('NOBODY CLOSE ENOUGH TO TRADE'); return; }
    S.kind = 'trade'; S.trade = null; S.tradeId = ''; S.tradeDone = '';
    S.tradeOther = other.sid;
    RPWorld.send('trade', { op: 'req', to: other.sid });
    S.tradeWait = other.name || 'THEM';
    show();
    render();
  }
  function sendTradeCancel() {
    if (S.kind !== 'trade') return;
    const id = S.tradeId || S.tradeReq;
    if (id && window.RPWorld && RPWorld.online) RPWorld.send('trade', { op: 'cancel', id: id });
    S.tradeId = ''; S.tradeReq = '';
  }
  function tradeOp(op, d) {
    if (!(window.RPWorld && RPWorld.online)) return;
    const id = S.tradeId;
    if (!id) return;
    RPWorld.send('trade', Object.assign({ op: op, id: id }, d || {}));
  }

  // ---- rendering ---------------------------------------------------------------
  function closeBtn() { return '<button class="rps-btn" data-act="close">CLOSE</button>'; }
  function header(title, sub, extra) {
    return `<div class="rps-head"><div><div class="rps-title">${title}</div><div class="rps-sub">${sub}</div></div>
      <div>${extra || ''}${closeBtn()}</div></div>`;
  }
  function shopHtml() {
    const R = window.RPInv, st = R.state;
    if (S.kind === '') return '';
    let html = `<div class="rps-box">${header(S.kindName, 'REAL STOCK · RESTOCKS OVER TIME · $' + money(),
      '')}`;
    const tabs = (S.kindName === 'GUN SHOP' || S.kindName === 'TRAP HOUSE') ? ['buy', 'fit', 'sell'] : (S.kindName === 'CLOTHING STORE' ? ['buy', 'sell'] : ['buy', 'sell']);
    html += '<div class="rps-tabs">' + tabs.map((t) =>
      `<button class="rps-btn ${S.tab === t ? 'sel' : ''}" data-tab="${t}">${t === 'buy' ? 'BUY' : (t === 'fit' ? 'FIT ATTACHMENTS' : 'SELL')}</button>`).join('') + '</div>';
    if (S.tab === 'buy') {
      const list = S.stock || [];
      if (!list.length) html += '<div class="rps-sub">SHELVES ARE EMPTY</div>';
      for (let i = 0; i < list.length; i++) {
        const row = list[i];
        const unit = typeof row.price === 'number' ? row.price : 10;
        const shown = row.kind === 'ammo' ? Math.ceil(unit * 30) : unit;
        if (row.kind === 'gun') {
          const price = row.price || gunPrice(row.gun);
          html += `<div class="rps-row">${picImg(picRow(row), '#3a3d45', gunName(row.gun).slice(0, 2))}
            <div class="rps-name">${gunName(row.gun)}<div class="rps-meta">STOCK ${row.count} · ITS OWN RANDOM ATTACHMENTS</div></div>
            <button class="rps-btn ${row.count > 0 ? '' : 'off'}" data-buy="${row.key}">$${price}</button></div>`;
        } else if (row.kind === 'wear') {
          const lab = row.label || wearLabel(row.slot, row.style);
          const hasStyle = row.style !== undefined && row.style !== null && row.style !== '';
          const owned = hasStyle && ownsWear(row.slot, row.style);
          const meta = owned ? 'OWNED · YOU HAVE IT' : (String(row.slot || '').toUpperCase() + ' · STOCK ' + row.count);
          html += `<div class="rps-row">${picImg(picRow(row), '#6a5aa0', String(row.slot || 'cl').slice(0, 2).toUpperCase())}
            <div class="rps-name">${lab}<div class="rps-meta">${meta}</div></div>
            ${owned ? '<button class="rps-btn off" disabled>OWNED</button>'
              : `<button class="rps-btn ${row.count > 0 ? '' : 'off'}" data-buy="${row.key}">$${shown}</button>`}</div>`;
        } else {
          const def = R.itemDef({ id: row.id });
          const meta = row.kind === 'ammo' ? ('BOX OF 30 · STOCK ' + row.count) : ('STOCK ' + row.count);
          html += `<div class="rps-row">${picImg(picRow(row), def.col, def.code)}
            <div class="rps-name">${def.name}<div class="rps-meta">${meta}</div></div>
            <button class="rps-btn ${row.count > 0 ? '' : 'off'}" data-buy="${row.key}">$${shown}</button></div>`;
        }
      }
      if (S.kindName === 'CORNER STORE' || S.kindName === 'LIQUOR STORE' || S.kindName === 'PAWN SHOP' || S.kindName === 'GAS STATION') {
        const gl = R.ITEMS.greenleaf.price;
        html += `<div class="rps-row">${picImg(picOf({ id: 'greenleaf' }), '#3f7d33', 'GL')}
          <div class="rps-name">GREEN LEAF BUYER<div class="rps-meta">SELLS AT $${Math.round(gl * 0.75)} EACH (50 G BAG)</div></div>
          <button class="rps-btn" data-tab="sell">SELL</button></div>`;
      }
    } else if (S.tab === 'fit') {
      // the gun shop fits attachments to the gun you own
      html += '<div class="rps-sub">YOUR GUNS — FITTED ON THE SPOT</div>';
      let any = false;
      for (let i = 0; i < st.inv.length && i < 30; i++) {
        const it = st.inv[i];
        if (!it || it.id !== 'weapon') continue;
        any = true;
        const bits = String(it.attach || '00000').padEnd(5, '0');
        const sel = S.gunUid === it.uid;
        html += `<div class="rps-row"><button class="rps-btn ${sel ? 'sel' : ''}" data-gun="${it.uid}">${gunName(it.gun)}</button>
          <div class="rps-name"><div class="rps-meta">SLOTS ${bits}</div></div></div>`;
        if (sel) {
          for (let sl = 0; sl < 5; sl++) {
            const cur = parseInt(bits.charAt(sl), 10) || 0;
            html += `<div class="rps-row"><div class="rps-name">${ATT_NAMES[sl]}<div class="rps-meta">LEVEL ${cur} · $${ATT_PRICE[sl]}</div></div>
              <button class="rps-btn" data-att="${it.uid}:${sl}">${cur > 0 ? 'REMOVE' : 'FIT $' + ATT_PRICE[sl]}</button></div>`;
          }
        }
      }
      if (!any) html += '<div class="rps-sub">BUY A GUN FIRST</div>';
    } else {
      // sell: green leaf at the buyer (any store) and odd finds at the pawn shop
      const kind = curKind();
      let any = false;
      for (let i = 0; i < st.inv.length && i < 30; i++) {
        const it = st.inv[i];
        if (!it) continue;
        const unit = sellableHere(kind, it);
        if (!(unit > 0)) continue;
        any = true;
        const def = R.itemDef(it);
        html += `<div class="rps-row">${picImg(picOf(it), def.col, def.code)}
          <div class="rps-name">${def.name}<div class="rps-meta">X${it.count || 1} · $${unit} EACH</div></div>
          <button class="rps-btn" data-sell="${it.uid}">SELL $${unit * (it.count || 1)}</button></div>`;
      }
      if (!any) html += '<div class="rps-sub">NOTHING THEY WANT FROM YOU</div>';
    }
    html += `<div class="rps-note">${S.msg || ''}</div></div>`;
    return html;
  }
  function atmHtml() {
    const R = window.RPInv, st = R.state;
    const cash = money(), bank = (st.bank | 0);
    let html = `<div class="rps-box" style="width:280px">${header('ATM · BANK', 'CASH ON HAND · BANK ACCOUNT', '')}`;
    html += `<div class="rps-row"><div class="rps-name">CASH ON HAND</div><div class="rps-cash">$${cash}</div></div>`;
    html += `<div class="rps-row"><div class="rps-name">BANK ACCOUNT</div><div class="rps-cash">$${bank}</div></div>`;
    const amts = [100, 500, 1000];
    html += '<div class="rps-tabs">' + amts.map((a) => `<button class="rps-btn" data-dep="${a}">DEPOSIT $${a}</button>`).join('') + '</div>';
    html += '<div class="rps-tabs">' + amts.map((a) => `<button class="rps-btn" data-wd="${a}">WITHDRAW $${a}</button>`).join('') + '</div>';
    html += `<button class="rps-btn" data-dep="${cash}">DEPOSIT ALL CASH</button>`;
    html += `<button class="rps-btn" data-wd="${bank}" style="margin-left:5px">WITHDRAW ALL</button>`;
    html += `<div class="rps-note">${S.msg || ''}</div></div>`;
    return html;
  }
  function boardHtml() {
    let html = `<div class="rps-box" style="width:300px">${header('JOB BOARD', 'PAYING RUNS ACROSS THE CITY', '')}`;
    if (S.activeJob) {
      const j = S.activeJob;
      let dist = 0;
      if (typeof head !== 'undefined' && head) dist = Math.hypot(head.position.x - j.to.x, head.position.z - j.to.z);
      html += `<div class="rps-row"><div class="rps-name">${j.title} · $${j.pay}<div class="rps-meta">DESTINATION ${Math.round(dist)} M AWAY · FOLLOW THE RING</div></div>
        <button class="rps-btn" data-act="jobc">CANCEL</button></div>`;
      html += `<div class="rps-note">WALK INTO THE GOLD RING TO GET PAID</div>`;
    } else if (!S.jobs.length) {
      html += '<div class="rps-sub">NO JOBS POSTED RIGHT NOW</div>';
    } else {
      for (let i = 0; i < S.jobs.length; i++) {
        const j = S.jobs[i];
        html += `<div class="rps-row"><div class="rps-name">${j.title}<div class="rps-meta">PAYS $${j.pay}</div></div>
          <button class="rps-btn" data-job="${j.id}">TAKE</button></div>`;
      }
    }
    html += `<div class="rps-note">${S.msg || ''}</div></div>`;
    return html;
  }
  function marketHtml() {
    const R = window.RPInv, st = R.state;
    let html = `<div class="rps-box" style="max-width:340px">${header('MARKETPLACE', 'BUY FROM OTHER NEW YORKERS · YOUR CASH $' + money(), '')}`;
    const list = S.market || [];
    if (!list.length) html += '<div class="rps-sub">NOTHING LISTED YET</div>';
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      const def = R.itemDef(l.item);
      const mine = window.RPWorld && RPWorld.online && l.mine;
      html += `<div class="rps-row">${picImg(picOf(l.item), def.col, def.code)}
        <div class="rps-name">${def.name}${l.item.count > 1 ? ' X' + l.item.count : ''}<div class="rps-meta">${String(l.sellerName || 'NEW YORKER').slice(0, 14)}</div></div>
        <button class="rps-btn" data-mbuy="${l.id}">$${l.price}</button>
        ${mine ? `<button class="rps-btn" data-mcancel="${l.id}">X</button>` : ''}</div>`;
    }
    html += '<div class="rps-sub" style="margin-top:8px">SELL FROM YOUR INVENTORY</div>';
    let any = false;
    for (let i = 0; i < st.inv.length && i < 30; i++) {
      const it = st.inv[i];
      if (!it) continue;
      any = true;
      const def = R.itemDef(it);
      const sel = S.sel === it.uid;
      html += `<div class="rps-row">${picImg(picOf(it), def.col, def.code)}
        <div class="rps-name">${def.name}${(it.count || 1) > 1 ? ' X' + it.count : ''}</div>
        <button class="rps-btn ${sel ? 'sel' : ''}" data-msel="${it.uid}">${sel ? 'PICK PRICE' : 'SELL'}</button></div>`;
      if (sel) {
        html += '<div class="rps-tabs">' + [50, 100, 250, 500, 1000].map((p) =>
          `<button class="rps-btn" data-mprice="${p}">$${p}</button>`).join('') + '</div>';
      }
    }
    if (!any) html += '<div class="rps-sub">YOUR INVENTORY IS EMPTY</div>';
    html += `<div class="rps-note">${S.msg || ''}</div></div>`;
    return html;
  }
  function tradeHtml() {
    const R = window.RPInv, st = R.state;
    const tr = S.trade;
    if (!tr) {
      const asked = !!S.tradeReq && !S.tradeId;
      let html = `<div class="rps-box" style="width:290px">${header('TRADE', asked ? (String(S.tradeWait || 'THEM') + ' WANTS TO TRADE') : ('WAITING FOR ' + String(S.tradeWait || 'THEM') + ' …'), '')}`;
      if (asked) {
        html += '<div class="rps-tabs"><button class="rps-btn sel" data-act="taccept">ACCEPT</button>' +
          '<button class="rps-btn" data-act="tdecline">DECLINE</button></div>';
      }
      html += '<div class="rps-sub">STANDING FACE TO FACE · WALKING OFF CANCELS</div>';
      html += `<div class="rps-note">${S.msg || ''}</div></div>`;
      return html;
    }
    const meA = tr.a === tr.me;
    const mine = meA ? tr.offerA : tr.offerB;
    const theirs = meA ? tr.offerB : tr.offerA;
    const myCash = meA ? tr.cashA : tr.cashB;
    const theirCash = meA ? tr.cashB : tr.cashA;
    const myOk = meA ? tr.okA : tr.okB;
    const theirOk = meA ? tr.okB : tr.okA;
    const myName = meA ? tr.aName : tr.bName;
    const theirName = meA ? tr.bName : tr.aName;
    // left panel: your inventory + your offer; right panel: their offer
    let html = `<div class="rps-box" style="max-width:236px">${header('YOUR OFFER', String(myName || 'YOU').slice(0, 12), '')}`;
    html += '<div class="rps-grid">';
    for (let i = 0; i < st.inv.length && i < 30; i++) {
      const it = st.inv[i];
      const def = it ? R.itemDef(it) : null;
      html += `<div class="rps-cell" data-offer-src="${it ? it.uid : ''}">${it ? picImg(picOf(it), def.col, def.code, 'ico') : ''}${it && (it.count || 1) > 1 ? `<div class="n">${it.count}</div>` : ''}</div>`;
    }
    html += '</div>';
    html += '<div class="rps-sub" style="margin-top:6px">IN THE OFFER (ESCROW)</div><div class="rps-drop" id="rps-offer-drop">';
    for (let i = 0; i < mine.length; i++) {
      const it = mine[i], def = R.itemDef(it);
      html += `<div class="rps-cell" data-unoffer="${it.uid}">${picImg(picOf(it), def.col, def.code, 'ico')}${(it.count || 1) > 1 ? `<div class="n">${it.count}</div>` : ''}</div>`;
    }
    html += '</div>';
    html += `<div class="rps-row" style="border:none"><div class="rps-name">YOUR CASH</div><div class="rps-cash">$${myCash | 0}</div></div>`;
    html += '<div class="rps-tabs">' + [0, 50, 100, 250, 500].map((a) =>
      `<button class="rps-btn ${((myCash | 0) === a) ? 'sel' : ''}" data-tcash="${a}">${a === 0 ? 'NO CASH' : '$' + a}</button>`).join('') + '</div>';
    html += `<div class="rps-tabs"><button class="rps-btn ${myOk ? 'sel' : ''}" data-act="tconfirm">${myOk ? 'CONFIRMED' : 'CONFIRM'}</button>
      <button class="rps-btn" data-act="tcancel">CANCEL</button></div></div>`;

    html += `<div class="rps-box" style="max-width:236px">${header('THEIR OFFER', String(theirName || 'THEM').slice(0, 12), '')}`;
    html += '<div class="rps-sub">ON THE TABLE</div><div class="rps-drop">';
    if (!theirs.length) html += '<div class="rps-sub">NOTHING OFFERED YET</div>';
    for (let i = 0; i < theirs.length; i++) {
      const it = theirs[i], def = R.itemDef(it);
      html += `<div class="rps-cell">${picImg(picOf(it), def.col, def.code, 'ico')}${(it.count || 1) > 1 ? `<div class="n">${it.count}</div>` : ''}</div>`;
    }
    html += '</div>';
    html += `<div class="rps-row" style="border:none"><div class="rps-name">THEIR CASH</div><div class="rps-cash">$${theirCash | 0}</div></div>`;
    html += `<div class="rps-row" style="border:none"><div class="rps-name">THEY</div><div class="rps-meta">${theirOk ? 'CONFIRMED' : 'NOT YET'}</div></div>`;
    html += `<div class="rps-note">${S.msg || S.tradeDone || ''}</div></div>`;
    return html;
  }
  function render() {
    if (!root) return;
    let html = '';
    if (S.kind === 'shop') html = shopHtml();
    else if (S.kind === 'atm') html = atmHtml();
    else if (S.kind === 'board') html = boardHtml();
    else if (S.kind === 'market') html = marketHtml();
    else if (S.kind === 'trade') html = tradeHtml();
    root.innerHTML = html;
    wire();
  }
  function wire() {
    document.querySelectorAll('#rp-shop-root [data-act]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const act = b.getAttribute('data-act');
        if (act === 'close') { close(); return; }
        if (act === 'jobc') { jobCancel(); return; }
        if (act === 'tcancel') { sendTradeCancel(); close(); return; }
        if (act === 'taccept') {
          if (S.tradeReq && window.RPWorld && RPWorld.online) RPWorld.send('trade', { op: 'accept', id: S.tradeReq });
          return;
        }
        if (act === 'tdecline') {
          if (S.tradeReq && window.RPWorld && RPWorld.online) RPWorld.send('trade', { op: 'decline', id: S.tradeReq });
          S.tradeReq = ''; S.kind = ''; S.open = false; S.trade = null;
          if (root) { root.classList.remove('open'); root.innerHTML = ''; }
          return;
        }
        if (act === 'tconfirm') {
          if (S.trade && window.RPWorld && RPWorld.online) RPWorld.send('trade', { op: 'confirm', id: S.tradeId });
          return;
        }
      });
    });
    document.querySelectorAll('#rp-shop-root [data-tab]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        S.tab = b.getAttribute('data-tab'); render();
      });
    });
    document.querySelectorAll('#rp-shop-root [data-buy]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); buy(b.getAttribute('data-buy'), 1); });
    });
    document.querySelectorAll('#rp-shop-root [data-sell]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); sell(b.getAttribute('data-sell'), 999); });
    });
    document.querySelectorAll('#rp-shop-root [data-gun]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); S.gunUid = b.getAttribute('data-gun'); render(); });
    });
    document.querySelectorAll('#rp-shop-root [data-att]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const parts = String(b.getAttribute('data-att')).split(':');
        fitAttachment(parts[0], +parts[1], +parts[2] || 0);
      });
    });
    document.querySelectorAll('#rp-shop-root [data-dep]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); bankOp('deposit', +b.getAttribute('data-dep')); });
    });
    document.querySelectorAll('#rp-shop-root [data-wd]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); bankOp('withdraw', +b.getAttribute('data-wd')); });
    });
    document.querySelectorAll('#rp-shop-root [data-job]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); jobTake(b.getAttribute('data-job')); });
    });
    document.querySelectorAll('#rp-shop-root [data-mbuy]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); marketBuy(b.getAttribute('data-mbuy')); });
    });
    document.querySelectorAll('#rp-shop-root [data-mcancel]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); marketCancel(b.getAttribute('data-mcancel')); });
    });
    document.querySelectorAll('#rp-shop-root [data-msel]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const uid = b.getAttribute('data-msel');
        S.sel = S.sel === uid ? '' : uid;
        render();
      });
    });
    document.querySelectorAll('#rp-shop-root [data-mprice]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!S.sel) return;
        marketSell(S.sel, +b.getAttribute('data-mprice'));
      });
    });
    document.querySelectorAll('#rp-shop-root [data-unoffer]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!S.tradeId) return;
        RPWorld.send('trade', { op: 'unoffer', uid: b.getAttribute('data-unoffer') });
      });
    });
    document.querySelectorAll('#rp-shop-root [data-tcash]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!S.tradeId) return;
        RPWorld.send('trade', { op: 'cash', amount: +b.getAttribute('data-tcash') });
      });
    });
    // drag an inventory cell onto the offer box
    document.querySelectorAll('#rp-shop-root [data-offer-src]').forEach((cell) => {
      cell.addEventListener('pointerdown', (e) => {
        const uid = cell.getAttribute('data-offer-src');
        if (!uid || !S.tradeId) return;
        S.dragUid = uid;
        const R = window.RP_INV;
        const def = R.itemDef({ id: 'misc' });
        if (dragEl) {
          dragEl.textContent = '→'; dragEl.style.background = '#333';
          dragEl.style.left = (e.clientX - 17) + 'px'; dragEl.style.top = (e.clientY - 17) + 'px';
          dragEl.style.display = 'flex';
        }
        e.preventDefault();
      });
    });
  }
  window.addEventListener('pointermove', (e) => {
    if (!S.dragUid || !dragEl) return;
    dragEl.style.left = (e.clientX - 17) + 'px'; dragEl.style.top = (e.clientY - 17) + 'px';
  }, { passive: true });
  window.addEventListener('pointerup', (e) => {
    if (!S.dragUid) return;
    const uid = S.dragUid; S.dragUid = '';
    if (dragEl) dragEl.style.display = 'none';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const drop = el && el.closest ? el.closest('#rps-offer-drop') : null;
    if (drop && S.tradeId && window.RPWorld && RPWorld.online) {
      RPWorld.send('trade', { op: 'offer', uid: uid });
    }
  });

  // ---- server events ------------------------------------------------------------
  function bindServer() {
    if (typeof RPWorld === 'undefined' || RPWorld.__shopsBound) return;
    RPWorld.__shopsBound = true;
    RPWorld.on('shop', (d) => {
      if (S.kind !== 'shop') return;
      const items = Array.isArray(d.items) ? d.items : [];
      S.stock = items.map((r) => {
        if (r.id === 'weapon') return { key: 'gun:' + r.gun, id: 'weapon', gun: r.gun, count: r.count, price: r.price, kind: 'gun' };
        if (String(r.id).indexOf('wear_') === 0) {
          return {
            key: r.key || ('clothes:' + r.slot + (r.style !== undefined && r.style !== null ? ':' + r.style : '')),
            id: r.id, slot: r.slot, style: r.style, label: r.label,
            count: r.count, price: r.price, kind: 'wear'
          };
        }
        const kind = (r.id === 'ammo_pistol' || r.id === 'ammo_rifle') ? 'ammo' : 'item';
        return { key: r.id, id: r.id, count: r.count, price: r.price, kind: kind };
      });
      render();
    });
    RPWorld.on('bank', (d) => {
      if (d && typeof d.bank === 'number' && window.RPInv) {
        RPInv.state.bank = d.bank | 0;
        if (typeof d.money === 'number') RPInv.money(d.money | 0);
      }
      if (S.kind === 'atm') render();
    });
    RPWorld.on('jobs', (d) => {
      S.jobs = Array.isArray(d.list) ? d.list : [];
      S.activeJob = d.active || null;
      jobMarker();
      if (S.kind === 'board') render();
    });
    RPWorld.on('market', (d) => {
      const list = Array.isArray(d.list) ? d.list : [];
      const meKey = (window.RP_INV && RPWorld.state) ? '' : '';
      S.market = list;
      if (S.kind === 'market') render();
    });
    RPWorld.on('trade', onTrade);
  }
  function onTrade(d) {
    if (!d || typeof d !== 'object') return;
    const op = String(d.op || '');
    if (op === 'req') {
      // someone wants to trade with you: open the window with the request
      S.kind = 'trade'; S.tradeReq = d.id; S.tradeId = '';
      S.tradeOther = d.from || '';
      S.tradeWait = d.name || 'THEM';
      S.trade = null;
      if (!S.open) show(); else render();
      return;
    }
    if (op === 'wait') { S.tradeId = ''; S.tradeReq = d.id; if (S.kind === 'trade') render(); return; }
    if (op === 'state') {
      S.kind = 'trade';
      S.tradeId = d.id || S.tradeReq || '';
      if (!S.tradeId && d.id === S.tradeReq) S.tradeId = d.id;
      const meSid = (typeof SMNet !== 'undefined' && SMNet) ? SMNet.sessionId : '';
      S.trade = {
        id: d.id, a: d.aSid, b: d.bSid, me: meSid,
        aName: d.aName, bName: d.bName,
        offerA: d.offerA || [], offerB: d.offerB || [],
        cashA: d.cashA | 0, cashB: d.cashB | 0, okA: !!d.okA, okB: !!d.okB
      };
      S.tradeReq = '';
      if (!S.open) show(); else render();
      return;
    }
    if (op === 'done') {
      S.tradeDone = 'TRADE DONE · BOTH SIDES SWAPPED';
      toast('TRADE DONE');
      S.tradeId = ''; S.trade = null; S.tradeReq = '';
      render();
      setTimeout(() => { if (S.kind === 'trade') render(); }, 50);
      return;
    }
    if (op === 'closed') {
      S.tradeId = ''; S.trade = null; S.tradeReq = ''; S.tradeWait = '';
      if (S.kind === 'trade') { close(); toast('TRADE CANCELLED'); }
      return;
    }
  }

  // ---- the world: job board + ATM targets at the station ----------------------
  let stationMade = false;
  function addStationTargets(st) {
    if (stationMade || !st || typeof window.RPInv === 'undefined') return;
    stationMade = true;
    const yaw = st.yaw || 0;
    const ux = Math.sin(yaw), uz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const at = (acr, alo) => [st.x + rx * acr + ux * alo, st.z + rz * acr + uz * alo];
    const jb = at(2.5, -1.0), am = at(-2.5, -1.0);
    RPInv.addTarget(jb[0], jb[1], 'JOB BOARD', function () { openBoard(); });
    RPInv.addTarget(am[0], am[1], 'ATM', function () { openAtm(); });
    if (typeof THREE !== 'undefined' && typeof mapWorldGroup !== 'undefined' && mapWorldGroup) {
      try {
        const g = new THREE.Group();
        const gy = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.supportY) ? (NYCRolePlay.supportY(jb[0], jb[1]) || 0) : 0;
        const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.12), new THREE.MeshLambertMaterial({ color: 0x3f2f20 }));
        board.position.set(jb[0], gy + 1.5, jb[1]);
        board.rotation.y = yaw;
        g.add(board);
        const gy2 = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.supportY) ? (NYCRolePlay.supportY(am[0], am[1]) || 0) : 0;
        const atmM = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 0.5), new THREE.MeshLambertMaterial({ color: 0x2f5a40 }));
        atmM.position.set(am[0], gy2 + 0.75, am[1]);
        atmM.rotation.y = yaw;
        g.add(atmM);
        g.name = 'rp-station-board-atm';
        mapWorldGroup.add(g);
      } catch (_) {}
    }
  }

  // ---- frame: the job marker, distance check, trading range ------------------
  function frame(dt) {
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') return;
    bindServer();
    if (S.kind === 'trade') {
      // walking off cancels the trade (either side)
      if (typeof head !== 'undefined' && head && window.RPWorld && RPWorld.online) {
        const others = RPWorld.players();
        const tr = S.trade;
        const meSid = (typeof SMNet !== 'undefined' && SMNet) ? SMNet.sessionId : '';
        const sid = tr ? (tr.a === meSid ? tr.b : tr.a) : (S.tradeOther || '');
        let still = false;
        for (let i = 0; i < others.length; i++) {
          const p = others[i];
          if (sid && p.sid !== sid) continue;
          if (Math.hypot(p.x - head.position.x, p.z - head.position.z) < 16) { still = true; break; }
        }
        if (!still && (S.tradeId || S.tradeReq)) {
          S.msg = 'WALKED OFF · TRADE CANCELLED';
          sendTradeCancel();
          S.kind = ''; S.open = false; S.trade = null; S.tradeReq = ''; S.tradeId = '';
          if (root) { root.classList.remove('open'); root.innerHTML = ''; }
          toast('TRADE CANCELLED');
        }
      }
    }
    // the active job: stand in the ring and the pay lands
    if (S.activeJob && S.activeJob.to && typeof head !== 'undefined' && head) {
      jobMarker();
      const j = S.activeJob;
      if (Math.hypot(head.position.x - j.to.x, head.position.z - j.to.z) < 2.4) {
        if (window.RPWorld && RPWorld.online) RPWorld.send('job-done', { id: j.id });
        else { RPInv.earn(j.pay | 0); S.activeJob = null; toast('JOB PAID $' + j.pay); }
      }
    } else if (S.marker) S.marker.visible = false;
    if (S.kind === 'board' && RPWorld.online) {
      // live distance readout while the board is open
      S.boardAcc = (S.boardAcc || 0) + (dt || 0.016);
      if (S.boardAcc > 0.5) { S.boardAcc = 0; if (S.activeJob) render(); }
    }
  }

  // ---- boot -------------------------------------------------------------------
  window.RPShops = {
    openShop: openShop,
    openAtm: openAtm,
    openBoard: openBoard,
    openMarket: openMarket,
    openTrade: openTrade,
    close: close,
    // Role Play has ended: the shop / ATM / job board panel closes with the city
    onRolePlayEnd() {
      try { close(); } catch (_) {}
      if (S.marker) S.marker.visible = false;
    },
    addStationTargets: addStationTargets,
    frame: frame,
    state: S,
    onRolePlayStart(saved) {
      bindServer();
      if (saved && window.RPWorld && RPWorld.online) {
        RPWorld.send('job-list', {});
        RPWorld.send('market', {});
      }
    }
  };
})();
