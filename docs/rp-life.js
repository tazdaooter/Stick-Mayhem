// ============================================================================
// ROLE PLAY — life: hunger and thirst, hospitals, safehouse, emotes, name tags,
// bounties and duels, the leaderboard, weather and proximity voice
// ----------------------------------------------------------------------------
// Health items feed and heal her, the meters on the HUD say how she is doing.
// Dying wakes her up at the door of the nearest hospital (the hospital
// interiors are real rooms in nyc-roleplay.js). Apartments have a bed (sleep
// the night off) and a stash. The emote wheel is a HUD button, the name tags
// and health bars sit over other players, bounties and duels run on the
// server, the leaderboard is the city's own. Weather changes over the day and
// the street hums; nearby players hear each other over WebRTC (same room,
// fading with distance).
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const VOICE_RANGE = 14;
  const VOICE_FULL = 3.5;
  const EMOTES = [
    { id: 'wave', label: 'WAVE', icon: '👋' },
    { id: 'sit', label: 'SIT', icon: '🪑' },
    { id: 'point', label: 'POINT', icon: '👉' },
    { id: 'salute', label: 'SALUTE', icon: '🫡' },
    { id: 'dance', label: 'DANCE', icon: '🕺' },
    { id: 'sit', label: 'SIT ON SOFA', icon: '🛋' }
  ];

  const L = {
    hunger: 100, thirst: 100, wasDead: false, deadAt: 0, hospitalCard: null,
    emoteOpen: false, emote: null, emoteT: 0, emoteEl: null,
    tagEls: new Map(), tagsAcc: 0,
    panel: null, panelKind: '', rows: [], duel: null, duelPrompt: null,
    voiceOn: false, micOpen: false, voiceStream: null, voicePeers: {}, voiceAcc: 0,
    weather: 'clear', weatherAt: 0, rainCanvas: null, rainCtx: null, rainDrops: [], rainOn: false,
    hum: null, humGain: null, sirenAt: 0, acc: 0, meterEl: null, cardEl: null,
    booted: false, ready: false, lifeT: 0
  };

  function toast(t) { if (typeof window.showRpToast === 'function') window.showRpToast(String(t || '').slice(0, 40)); }
  function online() { return typeof RPWorld !== 'undefined' && RPWorld.online; }
  function send(t, d) { return online() ? RPWorld.send(t, d) : false; }
  function mySid() { return (typeof SMNet !== 'undefined' && SMNet) ? SMNet.sessionId : ''; }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function money() { return (window.RPInv ? RPInv.money() : 0) | 0; }
  function inRp() { return typeof state !== 'undefined' && state && state.activeMode === 'role-play'; }

  // ---- CSS ------------------------------------------------------------------
  function injectCss() {
    if ($('rp-life-css')) return;
    const s = document.createElement('style');
    s.id = 'rp-life-css';
    s.textContent = `
    #rp-life-meters { position: fixed; right: 14px; top: 60px; z-index: 30; display: none; flex-direction: column; gap: 3px;
      width: 92px; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; pointer-events: none; }
    body.in-match.rp-map #rp-life-meters { display: flex; }
    .rl-meter { height: 5px; border-radius: 3px; background: rgba(10, 10, 12, 0.55); overflow: hidden; }
    .rl-meter i { display: block; height: 100%; width: 100%; }
    .rl-meter.h i { background: linear-gradient(90deg, #f06a6a, #f6c95a); }
    .rl-meter.f i { background: linear-gradient(90deg, #d8862a, #f6c95a); }
    .rl-meter.w i { background: linear-gradient(90deg, #3a8ad8, #7ad0e0); }
    #rp-life-card { position: fixed; left: 50%; top: 38%; transform: translate(-50%, -50%); z-index: 276; display: none;
      flex-direction: column; align-items: center; gap: 6px; padding: 14px 20px; border-radius: 12px;
      background: rgba(16, 17, 20, 0.95); border: 1px solid rgba(245, 190, 80, 0.4); color: #ece6d8;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; text-align: center; max-width: 82vw; }
    #rp-life-card.on { display: flex; }
    #rp-life-card .t { font-size: 12px; font-weight: 800; letter-spacing: 1.2px; color: #f6c95a; }
    #rp-life-card .s { font-size: 11px; letter-spacing: 0.6px; color: #b8b09f; }
    #rp-life-root { position: fixed; inset: 0; z-index: 274; display: none; align-items: center; justify-content: center;
      background: rgba(6, 7, 9, 0.6); font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    #rp-life-root.open { display: flex; }
    .rl-box { background: rgba(16, 17, 20, 0.96); border: 1px solid rgba(245, 190, 80, 0.28); border-radius: 10px;
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.6); padding: 10px; color: #ece6d8; max-width: 92vw; max-height: 84vh;
      overflow-y: auto; min-width: 260px; }
    .rl-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 8px; }
    .rl-title { font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: #f6c95a; }
    .rl-sub { font-size: 10px; color: #9d9686; letter-spacing: 0.6px; }
    .rl-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
    .rl-name { flex: 1; font-size: 11px; font-weight: 700; letter-spacing: 0.4px; }
    .rl-meta { font-size: 9px; color: #9d9686; }
    .rl-btn { border: 1px solid rgba(246, 201, 90, 0.4); background: rgba(30, 32, 38, 0.95); color: #f6c95a;
      border-radius: 6px; font-size: 10px; font-weight: 800; letter-spacing: 0.6px; padding: 5px 9px; cursor: pointer; flex: none; }
    .rl-btn.red { border-color: rgba(211, 58, 58, 0.6); color: #f08a8a; }
    #btn-emote { left: calc(96px + env(safe-area-inset-left, 0px)); top: calc(144px + env(safe-area-inset-top, 0px)); width: 52px; height: 52px;
      display: none; }
    body.rp-map.in-match #btn-emote { display: flex; }
    body.no-touch #btn-emote { display: none !important; }
    /* the interview mic: tap toggles, hold talks (push to talk) */
    #btn-voice { left: calc(96px + env(safe-area-inset-left, 0px)); top: calc(204px + env(safe-area-inset-top, 0px)); width: 52px; height: 52px;
      display: none; }
    body.rp-map.in-match #btn-voice { display: flex; }
    body.no-touch #btn-voice { display: none !important; }
    /* Role Play uses its own health / food / water meters, not the bottom bar */
    body.rp-map.in-match #bottom-stats { display: none !important; }
    #btn-voice.on { border-color: #9fe08a; color: #9fe08a; }
    #btn-voice.talking { background: #2f9a5a; border-color: #2f9a5a; color: #fff; }
    #rp-emote-wheel { position: fixed; inset: 0; z-index: 272; display: none; align-items: center; justify-content: center;
      background: rgba(6, 7, 9, 0.5); font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    #rp-emote-wheel.open { display: flex; }
    .re-ring { position: relative; width: 250px; height: 250px; }
    .re-btn { position: absolute; width: 76px; height: 76px; border-radius: 50%; border: 1px solid rgba(246, 201, 90, 0.4);
      background: rgba(22, 24, 30, 0.95); color: #ece6d8; display: flex; flex-direction: column; align-items: center;
      justify-content: center; gap: 2px; font-size: 8px; font-weight: 800; letter-spacing: 0.4px; cursor: pointer;
      text-align: center; padding: 4px; }
    .re-btn span { font-size: 18px; line-height: 1; }
    .re-btn:active { border-color: #f6c95a; color: #f6c95a; }
    .re-center { position: absolute; left: 50%; top: 50%; width: 62px; height: 62px; margin: -31px 0 0 -31px; border-radius: 50%;
      border: 1px solid rgba(255,255,255,0.2); background: rgba(16, 17, 20, 0.95); color: #9d9686; font-size: 9px; font-weight: 800;
      display: flex; align-items: center; justify-content: center; cursor: pointer; }
    .rl-tag { position: fixed; z-index: 22; transform: translate(-50%, -100%); display: flex; flex-direction: column;
      align-items: center; gap: 2px; pointer-events: none; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    .rl-tag .n { font-size: 9px; font-weight: 800; letter-spacing: 0.5px; color: #f7f4ee; text-shadow: 0 1px 2px #000; }
    .rl-tag .b { width: 44px; height: 4px; border-radius: 2px; background: rgba(0,0,0,0.55); overflow: hidden; }
    .rl-tag .b i { display: block; height: 100%; background: #9fe08a; }
    .rl-bubble { position: fixed; z-index: 23; transform: translate(-50%, -100%); padding: 4px 9px; border-radius: 12px;
      background: rgba(16, 17, 20, 0.9); border: 1px solid rgba(246, 201, 90, 0.4); color: #f6c95a; font-size: 10px;
      font-weight: 800; letter-spacing: 0.6px; pointer-events: none; display: none; font-family: system-ui, sans-serif; }
    #rl-rain { position: fixed; inset: 0; z-index: 3; pointer-events: none; display: none; }
    #rl-rain.on { display: block; }`;
    document.head.appendChild(s);
  }

  // ---- DOM ------------------------------------------------------------------
  function boot() {
    if (L.booted) return;
    L.booted = true;
    injectCss();
    const meters = document.createElement('div');
    meters.id = 'rp-life-meters';
    meters.innerHTML = `<div class="rl-meter h"><i></i></div><div class="rl-meter f"><i></i></div><div class="rl-meter w"><i></i></div>`;
    document.body.appendChild(meters);
    const card = document.createElement('div');
    card.id = 'rp-life-card';
    document.body.appendChild(card);
    const root = document.createElement('div');
    root.id = 'rp-life-root';
    root.addEventListener('click', (e) => { if (e.target === root) closePanel(); });
    document.body.appendChild(root);
    const wheel = document.createElement('div');
    wheel.id = 'rp-emote-wheel';
    document.body.appendChild(wheel);
    const bubble = document.createElement('div');
    bubble.className = 'rl-bubble';
    document.body.appendChild(bubble);
    L.bubbleEl = bubble;
    // the rain overlay
    const rc = document.createElement('canvas');
    rc.id = 'rl-rain';
    document.body.appendChild(rc);
    L.rainCanvas = rc;
    const eb = $('btn-emote');
    if (eb) {
      const go = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } openWheel(!L.emoteOpen); };
      eb.addEventListener('touchstart', go, { passive: false });
      eb.addEventListener('mousedown', go);
    }
    // the proxy chat button: a tap toggles the mic, holding it talks (push to talk)
    const vb = $('btn-voice');
    if (vb) {
      let downAt = 0, held = false, timer = 0;
      const start = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        downAt = performance.now();
        held = false;
        clearTimeout(timer);
        timer = setTimeout(() => {
          held = true;
          if (!L.voiceOn) voiceToggle(true);
          setMic(true);
        }, 300);
      };
      const end = () => {
        clearTimeout(timer);
        const dt = performance.now() - downAt;
        if (held || dt >= 300) { setMic(false); held = false; return; }
        // a quick tap: toggle voice on / the mic open or closed
        if (!L.voiceOn) { voiceToggle(true); setMic(true); }
        else setMic(!L.micOpen);
      };
      vb.addEventListener('pointerdown', start);
      vb.addEventListener('pointerup', end);
      vb.addEventListener('pointercancel', () => { clearTimeout(timer); if (held) setMic(false); held = false; });
    }
    renderVoiceBtn();
    bindServer();
    renderMeters(0);
  }
  function renderMeters() {
    const m = $('rp-life-meters');
    if (!m) return;
    const bars = m.querySelectorAll('.rl-meter i');
    if (bars.length < 3) return;
    const hp = (inRp() && state.maxHp) ? Math.max(0, Math.min(1, (state.hp || 0) / state.maxHp)) : 1;
    bars[0].style.width = Math.round(hp * 100) + '%';
    bars[1].style.width = Math.round(Math.max(0, Math.min(100, L.hunger)) * 100 / 100) + '%';
    bars[2].style.width = Math.round(Math.max(0, Math.min(100, L.thirst))) + '%';
    if (window.RPInv && window.RPInv.state) { RPInv.state.hunger = L.hunger; RPInv.state.thirst = L.thirst; }
  }
  function showCard(title, sub, ms) {
    const el = $('rp-life-card');
    if (!el) return;
    el.innerHTML = `<div class="t">${esc(title)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}`;
    el.classList.add('on');
    clearTimeout(L.cardTimer);
    L.cardTimer = setTimeout(() => el.classList.remove('on'), ms || 4200);
  }

  // ---- hunger + thirst --------------------------------------------------------
  function useItem(it, def) {
    if (!def) return false;
    if (def.kind !== 'food' && def.kind !== 'heal') return false;
    if (def.kind === 'food') {
      if (def.thirst) L.thirst = Math.min(100, L.thirst + def.thirst);
      if (def.hunger) L.hunger = Math.min(100, L.hunger + def.hunger);
      if (def.id === undefined && def.thirst && !def.hunger) L.thirst = Math.min(100, L.thirst + 40);
    }
    if (typeof state !== 'undefined' && state) {
      state.hp = Math.min(state.maxHp || 300, (state.hp || 0) + (def.heal || 0));
      try { updateHUD(); } catch (_) {}
    }
    renderMeters();
    return true;
  }

  // ---- hospital respawn --------------------------------------------------------
  function checkDeath(dt) {
    if (!inRp()) return;
    const dead = !!state.playerDead;
    if (dead && !L.wasDead) { L.wasDead = true; L.deadAt = performance.now(); }
    if (dead) return;
    if (!L.wasDead) return;
    L.wasDead = false;
    // she just woke up: at the nearest hospital's door
    let h = null;
    try { if (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.hospitalAt) h = NYCRolePlay.hospitalAt(head.position.x, head.position.z); } catch (_) {}
    if (h && typeof head !== 'undefined' && head) {
      head.position.set(h.x, (h.y || 0) + 1.65, h.z);
      state.yaw = h.yaw; state.bodyYaw = h.yaw;
      state.velX = 0; state.velY = 0; state.velZ = 0; state.grounded = true;
      showCard('YOU WOKE UP AT', String(h.name || 'THE HOSPITAL').toUpperCase().slice(0, 40), 5200);
      toast('WOKE UP AT ' + String(h.name || 'THE HOSPITAL').slice(0, 24));
    } else {
      showCard('YOU WOKE UP', 'AT THE HOSPITAL', 4000);
    }
    if (typeof RPInv !== 'undefined' && RPInv.toggle) { /* keep hands as they are */ }
  }

  // ---- the safehouse: a bed and a stash in every apartment --------------------
  let safeMade = '', stashIdx = -1, bedIdx = -1;
  function ensureSafehouse() {
    if (typeof NYCRolePlay === 'undefined' || typeof THREE === 'undefined' || !RPInv.addTarget) return;
    const I = NYCRolePlay.state && NYCRolePlay.state.interior;
    if (!I || I.kind !== 'apt') { safeMade = ''; return; }
    const key = I.ox + ':' + I.oz;
    if (key === safeMade) return;
    safeMade = key;
    // the stash stands in the bedroom corner and the bed target on the real
    // bed — never by the front door: the stash used to sit right on the door
    // and the spawn, so the ENTER button opened the stash and she could not
    // leave the apartment
    const sx = I.ox + 0.9, sz = I.oz + 9.7;
    RPInv.addTarget(sx, sz, 'STASH', function () {
      if (window.RPInv) RPInv.openStash();
    });
    const bx = I.ox + 5.7, bz = I.oz + 8.3;
    RPInv.addTarget(bx, bz, 'BED · SLEEP', function () { sleep(); });
  }
  function sleep() {
    if (!inRp()) return;
    state.hp = state.maxHp || 300;
    L.hunger = Math.min(100, L.hunger + 30);
    L.thirst = Math.min(100, L.thirst + 30);
    try {
      const st = NYCRolePlay.state;
      st.time = (st.time + 7) % 24;
    } catch (_) {}
    try { updateHUD(); } catch (_) {}
    renderMeters();
    showCard('SLEPT 7 HOURS', 'BACK ON YOUR FEET · ' + Math.round(L.hunger) + '% FED', 4200);
  }

  // ---- the emote wheel --------------------------------------------------------
  function openWheel(on) {
    L.emoteOpen = on === undefined ? !L.emoteOpen : !!on;
    const w = $('rp-emote-wheel');
    if (!w) return;
    w.classList.toggle('open', L.emoteOpen);
    if (!L.emoteOpen) return;
    let html = '<div class="re-ring">';
    const R = 108;
    for (let i = 0; i < EMOTES.length; i++) {
      const e = EMOTES[i];
      const a = (i / EMOTES.length) * Math.PI * 2 - Math.PI / 2;
      const x = 125 + Math.cos(a) * R - 38, y = 125 + Math.sin(a) * R - 38;
      html += `<div class="re-btn" data-emote="${e.id}" style="left:${x}px;top:${y}px"><span>${e.icon}</span>${e.label}</div>`;
    }
    html += '<div class="re-center" data-emote-close="1">CLOSE</div></div>';
    w.innerHTML = html;
    w.querySelectorAll('[data-emote]').forEach((b) => {
      const go = (ev) => { ev.preventDefault(); ev.stopPropagation(); doEmote(b.getAttribute('data-emote')); openWheel(false); };
      b.addEventListener('click', go);
      b.addEventListener('touchstart', go, { passive: false });
    });
    const c = w.querySelector('[data-emote-close]');
    if (c) c.addEventListener('click', (ev) => { ev.preventDefault(); openWheel(false); });
    w.addEventListener('click', (e) => { if (e.target === w) openWheel(false); });
  }
  function doEmote(id) {
    const e = EMOTES.find((x) => x.id === id) || EMOTES[0];
    L.emote = e; L.emoteT = 4.0;
    if (e.id === 'sit') {
      // she sits where she stands (a sofa, a bench, a stoop): crouched down low
      try { state.isCrouching = true; state.isSliding = false; } catch (_) {}
      toast('SITTING DOWN');
    } else toast(e.label);
  }

  // ---- name tags + health bars over other players ---------------------------
  function updateTags(dt) {
    L.tagsAcc += dt || 0;
    if (L.tagsAcc < 0.08) return;
    L.tagsAcc = 0;
    const host = (typeof camera !== 'undefined' && typeof renderer !== 'undefined' && camera && renderer) ? renderer.domElement : null;
    const seen = new Set();
    if (online() && typeof THREE !== 'undefined' && host) {
      const st = (typeof SMNet !== 'undefined' && SMNet) ? SMNet.roomState : null;
      const v = L.tv || (L.tv = new THREE.Vector3());
      const list = RPWorld.players();
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const pl = st && st.players ? (st.players.get ? st.players.get(p.sid) : st.players[p.sid]) : null;
        if (!pl) continue;
        v.set(pl.x, (pl.y || 0) + 2.15, pl.z);
        v.project(camera);
        if (v.z > 1 || v.z < -1) continue;
        const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
        if (sx < -60 || sx > window.innerWidth + 60 || sy < -20 || sy > window.innerHeight + 60) continue;
        let el = L.tagEls.get(p.sid);
        if (!el) {
          el = document.createElement('div');
          el.className = 'rl-tag';
          el.innerHTML = '<div class="n"></div><div class="b"><i></i></div>';
          document.body.appendChild(el);
          L.tagEls.set(p.sid, el);
        }
        seen.add(p.sid);
        const nameEl = el.querySelector('.n');
        const nm = String(p.name || 'PLAYER').slice(0, 14);
        if (nameEl.textContent !== nm) nameEl.textContent = nm;
        el.style.left = sx + 'px';
        el.style.top = sy + 'px';
        const hp = Math.max(0, Math.min(1, (pl.hp || 0) / (pl.maxHp || 300)));
        const bar = el.querySelector('.b i');
        bar.style.width = Math.round(hp * 100) + '%';
        bar.style.background = hp > 0.5 ? '#9fe08a' : (hp > 0.2 ? '#f6c95a' : '#f06a6a');
        // a bounty on them shows in the tag
        if (pl.bounty > 0) nameEl.textContent = nm + ' · $' + (pl.bounty | 0);
        el.style.display = '';
      }
    }
    L.tagEls.forEach((el, sid) => {
      if (seen.has(sid)) return;
      el.remove();
      L.tagEls.delete(sid);
    });
  }

  // ---- the life panel: leaderboard, contact sheet, duels -----------------------
  function openPanel(kind, data) {
    boot();
    L.panelKind = kind;
    L.panel = data || null;
    const root = $('rp-life-root');
    if (!root) return;
    root.classList.add('open');
    renderPanel();
  }
  function closePanel() {
    L.panelKind = ''; L.panel = null;
    const root = $('rp-life-root');
    if (root) { root.classList.remove('open'); root.innerHTML = ''; }
  }
  function renderPanel() {
    const root = $('rp-life-root');
    if (!root || !L.panelKind) return;
    let html = '';
    if (L.panelKind === 'contact' && L.panel) {
      const p = L.panel;
      html = `<div class="rl-box"><div class="rl-head"><div><div class="rl-title">${esc(p.name || 'NEW YORKER')}</div>
        <div class="rl-sub">${esc(p.handle || '')} · $${money()} ON YOU</div></div>
        <button class="rl-btn" data-life-close="1">CLOSE</button></div>
        <div class="rl-row"><span class="rl-name">BOUNTY $100</span><button class="rl-btn" data-bounty="100">POST</button></div>
        <div class="rl-row"><span class="rl-name">BOUNTY $500</span><button class="rl-btn" data-bounty="500">POST</button></div>
        <div class="rl-row"><span class="rl-name">DUEL · $100 STAKE</span><button class="rl-btn" data-duel="100">CHALLENGE</button></div>
        <div class="rl-sub">A BOUNTY IS PAID TO WHOEVER DROPS THEM · A DUEL IS THREE HITS</div></div>`;
    } else if (L.panelKind === 'lb') {
      const rows = L.rows || [];
      let body = '';
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        body += `<div class="rl-row"><span class="rl-name">${i + 1}. ${esc(r.name || 'NEW YORKER')}</span>
          <span class="rl-meta">$${r.cash | 0} · ${r.jobs | 0} JOBS · ${r.duels | 0} DUELS</span></div>`;
      }
      if (!body) body = '<div class="rl-sub">NOBODY ON THE BOARD YET</div>';
      html = `<div class="rl-box"><div class="rl-head"><div><div class="rl-title">LEADERBOARD</div>
        <div class="rl-sub">CASH · JOBS · DUELS · THE CITY'S OWN</div></div><button class="rl-btn" data-life-close="1">CLOSE</button></div>
        ${body}<div class="rl-row" style="border:none;padding-top:8px">
        <span class="rl-name">PROXIMITY VOICE ${L.voiceOn ? 'ON' : 'OFF'}</span>
        <button class="rl-btn ${L.voiceOn ? 'red' : ''}" data-voice="1">${L.voiceOn ? 'TURN OFF' : 'TURN ON'}</button></div></div>`;
    } else if (L.panelKind === 'duel-req' && L.duelPrompt) {
      const d = L.duelPrompt;
      html = `<div class="rl-box"><div class="rl-head"><div><div class="rl-title">DUEL REQUEST</div>
        <div class="rl-sub">${esc(d.name || 'NEW YORKER')} · $${d.stake | 0} STAKE</div></div></div>
        <div class="rl-row" style="border:none"><span class="rl-name">FIRST TO 3 HITS TAKES THE STAKE</span>
        <button class="rl-btn red" data-duel-decline="1">DECLINE</button><button class="rl-btn" data-duel-accept="1">ACCEPT</button></div></div>`;
    } else if (L.panelKind === 'duel' && L.duel) {
      const d = L.duel;
      html = `<div class="rl-box"><div class="rl-head"><div><div class="rl-title">DUEL · ${esc(d.name || 'NEW YORKER')}</div>
        <div class="rl-sub">$ ${d.stake | 0} EACH · FIRST TO 3 HITS</div></div></div>
        <div class="rl-row"><span class="rl-name">YOU ${d.hitsA | 0}</span><span class="rl-meta">THEM ${d.hitsB | 0}</span></div>
        <div class="rl-row" style="border:none"><span class="rl-name">HIT THEM TO SCORE</span>
        <button class="rl-btn red" data-duel-quit="1">WALK AWAY</button></div></div>`;
    }
    root.innerHTML = html;
    root.querySelectorAll('[data-life-close]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); closePanel(); }));
    root.querySelectorAll('[data-bounty]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault();
      const p = L.panel;
      if (!p) return;
      if (send('life', { op: 'bounty', target: p.key || '', amount: +b.getAttribute('data-bounty') })) {
        closePanel();
      } else { toast('BOUNTIES NEED THE ONLINE CITY'); }
    }));
    root.querySelectorAll('[data-duel]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault();
      const p = L.panel;
      if (!p) return;
      if (send('life', { op: 'duel', sub: 'req', to: p.sid, stake: +b.getAttribute('data-duel') })) {
        toast('DUEL REQUEST SENT');
        closePanel();
      } else toast('DUELS NEED THE ONLINE CITY');
    }));
    root.querySelectorAll('[data-voice]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault();
      voiceToggle(!L.voiceOn);
      renderPanel();
    }));
    root.querySelectorAll('[data-duel-accept]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault();
      const d = L.duelPrompt;
      L.duelPrompt = null;
      if (d && send('trade', { op: 'duel', sub: 'accept', id: d.id })) closePanel();
      else closePanel();
    }));
    root.querySelectorAll('[data-duel-decline]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault();
      const d = L.duelPrompt;
      L.duelPrompt = null;
      if (d) send('trade', { op: 'duel', sub: 'decline', id: d.id });
      closePanel();
    }));
    root.querySelectorAll('[data-duel-quit]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault();
      const d = L.duel;
      if (d) send('trade', { op: 'duel', sub: 'quit', id: d.id });
      L.duel = null;
      closePanel();
    }));
  }
  function openBoard() {
    if (send('life', { op: 'lb' })) { openPanel('lb'); return; }
    L.rows = [{ name: 'YOU', cash: money(), jobs: 0, duels: 0 }];
    L.voiceOn = L.voiceOn;
    openPanel('lb');
  }
  function contactSheet(p) {
    if (!p) return;
    openPanel('contact', p);
  }

  // ---- server messages --------------------------------------------------------
  function bindServer() {
    if (typeof RPWorld === 'undefined' || L.ready) return;
    L.ready = true;
    RPWorld.on('life', onLife);
    RPWorld.on('trade', onTradeLife);
    RPWorld.on('sig', onSigVoice);
  }
  function onLife(d) {
    if (!d || typeof d !== 'object') return;
    const op = String(d.op || '');
    if (op === 'lb') {
      L.rows = Array.isArray(d.rows) ? d.rows : [];
      if (L.panelKind === 'lb') renderPanel();
      return;
    }
    if (op === 'bounty') {
      const sid = d.targetSid || '';
      const pl = (sid && typeof SMNet !== 'undefined' && SMNet && SMNet.roomState) ? SMNet.roomState.players.get(sid) : null;
      const nm = (pl && pl.name) || 'SOMEONE';
      showCard('BOUNTY ON ' + String(nm).slice(0, 20).toUpperCase(), '$' + (d.amount | 0) + ' · POSTED BY ' + String(d.byName || '').slice(0, 16), 3800);
      return;
    }
    if (op === 'bounty-paid') {
      showCard('BOUNTY CLAIMED', '$' + (d.amount | 0) + ' PAID TO ' + String(d.byName || 'YOU').slice(0, 16), 4200);
      return;
    }
  }
  function onTradeLife(d) {
    if (!d || typeof d !== 'object') return;
    const op = String(d.op || '');
    if (op === 'duel-req') {
      L.duelPrompt = { id: d.id, name: d.name || 'NEW YORKER', stake: d.stake | 0, from: d.fromSid || '' };
      openPanel('duel-req');
      return;
    }
    if (op === 'duel-no') {
      L.duelPrompt = null;
      toast('DUEL DECLINED');
      if (L.panelKind === 'duel-req') closePanel();
      return;
    }
    if (op === 'duel-go') {
      const meA = d.aSid === mySid();
      L.duel = { id: d.id, aSid: d.aSid, bSid: d.bSid, meA: meA, name: meA ? d.bName : d.aName,
        stake: d.stake | 0, hitsA: 0, hitsB: 0, lastHp: null, time: 0 };
      L.duelPrompt = null;
      openPanel('duel');
      return;
    }
    if (op === 'duel-score') {
      if (!L.duel || L.duel.id !== d.id) return;
      const meA = L.duel.meA;
      L.duel.hitsA = meA ? (d.hitsA | 0) : (d.hitsB | 0);
      L.duel.hitsB = meA ? (d.hitsB | 0) : (d.hitsA | 0);
      if (L.panelKind === 'duel') renderPanel();
      return;
    }
    if (op === 'duel-end') {
      if (L.duel && L.duel.id !== d.id) return;
      const win = d.winner === mySid();
      showCard(win ? 'YOU WON THE DUEL' : 'DUEL LOST', '$' + (d.stake | 0) + ' STAKE' + (win ? ' · PAID' : ''), 4200);
      L.duel = null;
      if (L.panelKind === 'duel') closePanel();
      return;
    }
  }

  // ---- proximity voice (WebRTC audio, same room, fading with distance) ------
  let voiceBtnAt = 0;
  function renderVoiceBtn() {
    const b = $('btn-voice');
    if (!b) return;
    b.textContent = L.micOpen ? 'LIVE' : 'TALK';
    b.classList.toggle('talking', !!L.micOpen);
    b.classList.toggle('on', !!L.voiceOn && !L.micOpen);
  }
  function applyMic() {
    // mute / open the microphone on every track she is sending
    if (L.voiceStream) {
      L.voiceStream.getTracks().forEach((t) => { try { t.enabled = !!L.micOpen; } catch (_) {} });
    }
    Object.keys(L.voicePeers).forEach((sid) => {
      const peer = L.voicePeers[sid];
      if (!peer || !peer.sender) return;
      try { if (peer.sender.track) peer.sender.track.enabled = !!L.micOpen; } catch (_) {}
    });
    renderVoiceBtn();
  }
  function setMic(open) {
    L.micOpen = !!open;
    applyMic();
    toast(L.micOpen ? 'MIC OPEN · NEARBY PLAYERS HEAR YOU' : 'MIC MUTED');
  }
  function voiceToggle(on) {
    L.voiceOn = !!on;
    if (!L.voiceOn) {
      L.micOpen = false;
      Object.keys(L.voicePeers).forEach((sid) => dropPeer(sid));
      if (L.voiceStream) { L.voiceStream.getTracks().forEach((t) => t.stop()); L.voiceStream = null; }
      renderVoiceBtn();
      toast('VOICE OFF');
      return;
    }
    toast('VOICE ON · HOLD TALK TO SPEAK');
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then((st) => {
        if (!L.voiceOn) { st.getTracks().forEach((t) => t.stop()); return; }
        L.voiceStream = st;
        applyMic();
        // send the mic to the peers that are already connected
        Object.keys(L.voicePeers).forEach((sid) => {
          const peer = L.voicePeers[sid];
          if (!peer || !peer.pc || peer.sender) return;
          try { peer.sender = peer.pc.addTrack(st.getTracks()[0], st); } catch (_) {}
        });
        renderVoiceBtn();
      }).catch(() => { toast('NO MIC PERMISSION'); L.micOpen = false; renderVoiceBtn(); });
    }
    renderVoiceBtn();
  }
  function dropPeer(sid) {
    const p = L.voicePeers[sid];
    if (!p) return;
    try { if (p.pc) { p.pc.onicecandidate = null; p.pc.ontrack = null; p.pc.close(); } } catch (_) {}
    if (p.audio) { try { p.audio.pause(); } catch (_) {} if (p.audio.parentNode) p.audio.parentNode.removeChild(p.audio); }
    delete L.voicePeers[sid];
  }
  function makePeer(sid) {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const peer = { sid: sid, pc: pc, audio: null, stream: null, vol: 0 };
    L.voicePeers[sid] = peer;
    pc.onicecandidate = (e) => {
      if (e && e.candidate) send('sig', { to: sid, kind: 'voice', call: 'cand', cand: e.candidate });
    };
    pc.ontrack = (e) => {
      const st = (e.streams && e.streams[0]) ? e.streams[0] : null;
      if (!st) return;
      peer.stream = st;
      if (!peer.audio) {
        const a = document.createElement('audio');
        a.autoplay = true;
        a.style.display = 'none';
        document.body.appendChild(a);
        peer.audio = a;
        try { a.srcObject = st; const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (_) {}
      }
    };
    if (L.voiceStream) {
      L.voiceStream.getTracks().forEach((t) => {
        try { t.enabled = !!L.micOpen; peer.sender = pc.addTrack(t, L.voiceStream); } catch (_) {}
      });
    }
    return peer;
  }
  function onSigVoice(d) {
    if (!d || typeof d !== 'object') return;
    if (String(d.kind || '') !== 'voice') return;
    const from = String(d.from || '');
    const op = String(d.call || '');
    if (!from || !L.voiceOn) return;
    const peer = L.voicePeers[from] || makePeer(from);
    if (!peer || !peer.pc) return;
    if (op === 'offer') {
      peer.pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }).then(() => peer.pc.createAnswer()).then((a) => {
        return peer.pc.setLocalDescription(a).then(() => {
          send('sig', { to: from, kind: 'voice', call: 'answer', sdp: a.sdp });
        });
      }).catch(() => {});
      return;
    }
    if (op === 'answer') {
      peer.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }).catch(() => {});
      return;
    }
    if (op === 'cand') {
      if (peer.pc.remoteDescription) { try { peer.pc.addIceCandidate(d.cand); } catch (_) {} }
      return;
    }
  }
  function updateVoice(dt) {
    if (!L.voiceOn || !online() || typeof head === 'undefined' || !head) return;
    L.voiceAcc += dt || 0;
    if (L.voiceAcc < 1.2) return;
    L.voiceAcc = 0;
    const me = mySid();
    const list = RPWorld.players();
    const near = {};
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const d = Math.hypot(p.x - head.position.x, p.z - head.position.z);
      if (d > VOICE_RANGE) continue;
      // interiors are isolated: the same room only
      const insideMe = head.position.x > 2900 && head.position.z > 2900;
      const insideThem = p.x > 2900 && p.z > 2900;
      if (insideMe !== insideThem) continue;
      near[p.sid] = d;
      const peer = L.voicePeers[p.sid];
      if (me && me < p.sid && !peer) {
        const np = makePeer(p.sid);
        if (np) {
          np.pc.createOffer().then((o) => {
            if (!np.pc) return null;
            return np.pc.setLocalDescription(o).then(() => {
              send('sig', { to: p.sid, kind: 'voice', call: 'offer', sdp: o.sdp });
            });
          }).catch(() => {});
        }
      }
    }
    Object.keys(L.voicePeers).forEach((sid) => { if (near[sid] === undefined) dropPeer(sid); });
  }
  function updateVoiceVolume() {
    Object.keys(L.voicePeers).forEach((sid) => {
      const peer = L.voicePeers[sid];
      if (!peer || !peer.audio) return;
      const pl = (typeof SMNet !== 'undefined' && SMNet && SMNet.roomState) ? SMNet.roomState.players.get(sid) : null;
      const d = (pl && typeof head !== 'undefined') ? Math.hypot(pl.x - head.position.x, pl.z - head.position.z) : VOICE_RANGE;
      const v = Math.max(0, Math.min(1, (VOICE_RANGE - d) / (VOICE_RANGE - VOICE_FULL)));
      peer.audio.volume = v;
    });
  }

  // ---- weather + street ambience ---------------------------------------------
  function setWeather(w) {
    L.weather = w;
    const rc = L.rainCanvas;
    if (!rc) return;
    const on = w === 'rain' || w === 'drizzle';
    rc.classList.toggle('on', on && inRp());
    L.rainOn = on;
    if (on) {
      rc.width = Math.max(1, window.innerWidth);
      rc.height = Math.max(1, window.innerHeight);
      const ctx = rc.getContext('2d');
      if (!ctx) return;
      L.rainCtx = ctx;
      L.rainDrops.length = 0;
      const n = w === 'rain' ? 120 : 46;
      for (let i = 0; i < n; i++) {
        L.rainDrops.push({
          x: Math.random() * rc.width, y: Math.random() * rc.height,
          len: 8 + Math.random() * 18, sp: 520 + Math.random() * 520,
          a: 0.10 + Math.random() * 0.16
        });
      }
    }
  }
  function updateWeather(dt) {
    if (!inRp()) { if (L.rainCanvas) L.rainCanvas.classList.remove('on'); return; }
    L.weatherAt += dt || 0;
    if (L.weatherAt > 75) {
      L.weatherAt = 0;
      const order = ['clear', 'clear', 'drizzle', 'rain', 'clear', 'drizzle'];
      const i = order.indexOf(L.weather);
      setWeather(order[(i + 1) % order.length]);
    }
    if (!L.rainOn) {
      const rc = L.rainCanvas;
      if (rc && rc.classList.contains('on')) rc.classList.remove('on');
      return;
    }
    const rc = L.rainCanvas;
    if (!rc) return;
    if (!rc.classList.contains('on')) rc.classList.add('on');
    if (rc.width !== window.innerWidth || rc.height !== window.innerHeight) {
      rc.width = Math.max(1, window.innerWidth);
      rc.height = Math.max(1, window.innerHeight);
    }
    const ctx = L.rainCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, rc.width, rc.height);
    ctx.lineWidth = 1;
    for (let i = 0; i < L.rainDrops.length; i++) {
      const d = L.rainDrops[i];
      d.y += d.sp * (dt || 0.016);
      d.x -= d.sp * 0.12 * (dt || 0.016);
      if (d.y > rc.height) { d.y = -20; d.x = Math.random() * rc.width; }
      ctx.strokeStyle = 'rgba(200, 220, 240, ' + d.a.toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.len * 0.12, d.y + d.len);
      ctx.stroke();
    }
  }
  function ambienceStart() {
    if (L.hum) return;
    try {
      const ctx = (typeof ensureAudio === 'function') ? ensureAudio() : null;
      if (!ctx || !ctx.createBufferSource) return;
      // a low city hum: filtered noise looping quietly under the street
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        data[i] = last * 3.5;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0.035;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 380;
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      src.start();
      L.hum = src; L.humGain = g;
    } catch (_) {}
  }
  function ambienceFrame(dt) {
    if (!inRp()) { if (L.humGain) L.humGain.gain.value = 0; return; }
    ambienceStart();
    if (L.humGain) {
      try {
        const target = L.weather === 'rain' ? 0.055 : 0.03;
        L.humGain.gain.value += (target - L.humGain.gain.value) * Math.min(1, (dt || 0.016) * 2);
      } catch (_) {}
    }
    // a far-off siren now and then
    L.sirenAt -= dt || 0;
    if (L.sirenAt <= 0) {
      L.sirenAt = 40 + Math.random() * 60;
      if (Math.random() < 0.5) {
        try {
          const ctx = (typeof ensureAudio === 'function') ? ensureAudio() : null;
          if (ctx && ctx.createOscillator) {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.type = 'sine';
            const t = ctx.currentTime;
            o.frequency.setValueAtTime(700, t);
            o.frequency.linearRampToValueAtTime(980, t + 0.6);
            o.frequency.linearRampToValueAtTime(700, t + 1.2);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.012, t + 0.3);
            g.gain.linearRampToValueAtTime(0.0001, t + 1.9);
            o.connect(g); g.connect(ctx.destination);
            o.start(t); o.stop(t + 2.0);
          }
        } catch (_) {}
      }
    }
  }

  // ---- frame --------------------------------------------------------------------
  function frame(dt) {
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') {
      if (L.rainCanvas) L.rainCanvas.classList.remove('on');
      return;
    }
    if (!L.booted) boot();
    bindServer();
    const d = dt || 0.016;
    // hunger and thirst fall over a real while; an empty stomach wears her health
    L.hunger = Math.max(0, L.hunger - d / 48);
    L.thirst = Math.max(0, L.thirst - d / 36);
    L.lifeT += d;
    if (L.lifeT >= 1) {
      L.lifeT = 0;
      if ((L.hunger <= 0 || L.thirst <= 0) && state.hp > 1) {
        state.hp = Math.max(1, state.hp - 1);
        try { updateHUD(); } catch (_) {}
      }
      renderMeters();
    }
    checkDeath(d);
    ensureSafehouse();
    // the emote bubble over her head and the sitting pose
    if (L.emoteT > 0) {
      L.emoteT -= d;
      const el = L.bubbleEl;
      if (el && typeof camera !== 'undefined' && typeof THREE !== 'undefined' && typeof renderer !== 'undefined') {
        const v = L.ev || (L.ev = new THREE.Vector3());
        v.set(head.position.x, head.position.y + 0.85, head.position.z);
        v.project(camera);
        el.style.left = ((v.x * 0.5 + 0.5) * window.innerWidth) + 'px';
        el.style.top = ((-v.y * 0.5 + 0.5) * window.innerHeight) + 'px';
        el.textContent = L.emote ? (L.emote.icon + ' ' + L.emote.label) : '';
        el.style.display = (v.z > 1) ? 'none' : 'block';
      }
      if (L.emoteT <= 0) {
        if (L.bubbleEl) L.bubbleEl.style.display = 'none';
        if (L.emote && L.emote.id === 'sit') { try { state.isCrouching = false; } catch (_) {} }
        L.emote = null;
      }
    }
    // a duel: her hits are the hits that land on the other player
    if (L.duel && online()) {
      L.duel.time += d;
      const st = (typeof SMNet !== 'undefined' && SMNet) ? SMNet.roomState : null;
      const otherSid = L.duel.meA ? L.duel.bSid : L.duel.aSid;
      const pl = st && st.players ? (st.players.get ? st.players.get(otherSid) : st.players[otherSid]) : null;
      if (pl) {
        const hp = pl.hp | 0;
        if (L.duel.lastHp !== null && hp < L.duel.lastHp) {
          send('trade', { op: 'duel', sub: 'hit', id: L.duel.id });
        }
        L.duel.lastHp = hp;
      }
      if (L.duel.time > 130) {
        send('trade', { op: 'duel', sub: 'quit', id: L.duel.id });
        L.duel = null;
        if (L.panelKind === 'duel') closePanel();
      }
    }
    updateTags(d);
    updateVoice(d);
    updateVoiceVolume();
    voiceBtnAt += d;
    if (voiceBtnAt > 0.4) { voiceBtnAt = 0; renderVoiceBtn(); }
    updateWeather(d);
    ambienceFrame(d);
  }
  // she sits in a hospital bed / waiting room after waking? nothing extra here
  function postFrame() {}

  window.RP_LIFE = {
    frame: frame, postFrame: postFrame,
    useItem: useItem,
    state: L,
    openBoard: openBoard,
    contactSheet: contactSheet,
    sleep: sleep,
    emote: doEmote,
    voice: voiceToggle,
    onRolePlayStart(saved) {
      boot();
      if (saved && typeof saved.hunger === 'number') L.hunger = saved.hunger;
      if (saved && typeof saved.thirst === 'number') L.thirst = saved.thirst;
      L.wasDead = false;
      L.weatherAt = 0;
      setWeather('clear');
      renderMeters();
    }
  };
})();
