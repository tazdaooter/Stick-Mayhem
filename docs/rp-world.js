// ============================================================================
// ROLE PLAY WORLD — the online link between the RP modules and the server
// ----------------------------------------------------------------------------
// One message channel ("rpw" {t, d}) to the room's RpWorld module. Every RP
// module (inventory / shops / phone / cars / life) sends and listens through
// here, so index.html only needs one tiny hook when a room connects.
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const W = {
    room: null,
    live: null,
    online: false,
    listeners: {},
    queue: [],
    lastBox: {},
    lastDrops: [],
    lastTrades: null,
    lastDuel: null,
    money: 0, bank: 0,
    people: []
  };

  // register a listener for a server message type
  function on(t, fn) {
    (W.listeners[t] = W.listeners[t] || []).push(fn);
  }
  function emit(t, d) {
    const list = W.listeners[t];
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      try { list[i](d || {}); } catch (e) { }
    }
    const all = W.listeners['*'];
    if (all) for (let i = 0; i < all.length; i++) { try { all[i](t, d || {}); } catch (e) { } }
  }
  function isOnline() {
    return !!(W.room && W.online && (!W.live || W.live()));
  }
  function send(t, d) {
    if (!isOnline()) return false;
    try { W.room.send('rpw', { t: t, d: d || {} }); return true; }
    catch (e) { return false; }
  }

  // room hook — called once when the Role Play room connects
  function attach(room, live) {
    W.room = room;
    W.live = live || (() => true);
    W.online = true;
    room.onMessage('rpw', (msg) => {
      if (!W.live || !W.live() || !msg || typeof msg !== 'object') return;
      handle(msg.t, msg.d || {});
    });
    // ask for the live world as soon as the city loads (after match-start)
    W.connectedAt = Date.now();
  }
  function detach() { W.online = false; W.queue.length = 0; }

  function handle(t, d) {
    if (t === 'note') {
      if (typeof window.showRpToast === 'function') window.showRpToast(String(d.text || '').slice(0, 40));
      return;
    }
    if (t === 'rp-apply') {
      if (window.RPInv && window.RPInv.applyServer) window.RPInv.applyServer(d);
      if (typeof d.money === 'number') W.money = d.money;
      if (typeof d.bank === 'number') W.bank = d.bank;
    }
    if (t === 'box') W.lastBox[d.id] = d;
    if (t === 'drops') W.lastDrops = Array.isArray(d.list) ? d.list : [];
    if (t === 'trade') {
      if (d.op === 'state' || d.op === 'req' || d.op === 'wait') W.lastTrades = d;
    }
    if (t === 'sig') return emit('sig', d);
    emit(t, d);
  }

  // ---- helpers over the online players --------------------------------------
  function me() {
    if (typeof SMNet === 'undefined' || !SMNet) return null;
    return SMNet.sessionId || null;
  }
  function players() {
    const out = [];
    if (typeof SMNet === 'undefined' || !SMNet || !SMNet.roomState || !SMNet.roomState.players) return out;
    const sid = SMNet.sessionId;
    try {
      SMNet.roomState.players.forEach((p, id) => {
        if (id === sid) return;
        // Role Play has no death: its room state never marks players alive,
        // so only a real match's dead player is left out
        if (!p.alive && !(typeof state !== 'undefined' && state && state.activeMode === 'role-play')) return;
        out.push({ sid: id, name: p.name || 'PLAYER', x: p.x || 0, y: p.y || 0, z: p.z || 0 });
      });
    } catch (e) { }
    return out;
  }
  // nearest other player to a point, in metres
  function nearestPlayer(x, z, maxDist) {
    const list = players();
    let best = null, bd = (maxDist || 3.2) * (maxDist || 3.2);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // other players in the same interior as me (same interior origin)
  function sameRoom(p) {
    if (typeof NYCRolePlay === 'undefined' || !NYCRolePlay) return true;
    const I = NYCRolePlay.state && NYCRolePlay.state.interior;
    if (!I) return true;
    return p && p.x > 2900 && p.z > 2900;
  }

  const API = {
    on: on, emit: emit, send: send, attach: attach, detach: detach,
    isOnline: isOnline, me: me, players: players, nearestPlayer: nearestPlayer,
    sameRoom: sameRoom, state: W
  };
  // RPWorld.online is a plain true/false the RP modules check every frame
  Object.defineProperty(API, 'online', { get: function () { return isOnline(); }, enumerable: true });
  window.RPWorld = API;
})();
