/* CLOTHES WORKBENCH — the live fitting bench for the clothing catalogs.
   Open index.html#clothes. It builds the game's own skinned character on a clean
   stage, browses every piece in the CUSTOMIZE catalogs, switches FRONT / SIDE /
   BACK, and tunes the scale, thickness and lift of the pieces live, so a new
   drop is fitted on the rig before it ships.
   The #clothes hash (not a query) survives the build-stamp refresh. */
(function () {
  'use strict';
  if (location.hash.replace(/^#/, '').toLowerCase() !== 'clothes') return;
  if (typeof THREE === 'undefined') return;
  if (typeof buildCharacterRig !== 'function' || typeof dressCharacter !== 'function') return;
  if (typeof CLOTHES_SLOTS === 'undefined' || typeof CLOTHES_LABELS === 'undefined') return;
  if (document.getElementById('wb-overlay')) return;

  const SLOTS = ['shirt', 'pants', 'shoes', 'hat', 'back', 'face'];
  const SLOT_NAMES = { shirt: 'TOP', pants: 'BOTTOMS', shoes: 'SHOES', hat: 'HEAD', back: 'BACK', face: 'FACE' };
  // the live knobs: scale of every piece, thickness of the shells and the
  // height of the pieces on the body (all of the pieces at once)
  const WB = { scale: 1, thick: 0, lift: 0 };
  let slot = 'shirt';

  const look = normalizeLook({
    shirt: CLOTHES_DEFAULT_VARIANT.shirt, pants: CLOTHES_DEFAULT_VARIANT.pants,
    shoes: CLOTHES_DEFAULT_VARIANT.shoes, hat: CLOTHES_DEFAULT_VARIANT.hat,
    back: CLOTHES_DEFAULT_VARIANT.back, face: CLOTHES_DEFAULT_VARIANT.face
  });

  // ---- the page pieces -----------------------------------------------------
  const css = document.createElement('style');
  css.id = 'wb-css';
  css.textContent = [
    '#wb-overlay { position: fixed; inset: 0; z-index: 99990; background: #101216; display: flex; flex-direction: column;',
    "  font-family: 'Courier New', Courier, monospace; color: #eceff4; -webkit-user-select: none; user-select: none; }",
    '#wb-canvas { flex: 1 1 auto; width: 100%; min-height: 0; display: block; touch-action: none; }',
    '#wb-panel { flex: 0 0 auto; background: #161a20; border-top: 2px solid #2a3040; padding: 8px 10px 12px; display: flex;',
    '  flex-direction: column; gap: 7px; max-height: 46%; overflow-y: auto; }',
    '#wb-head { display: flex; align-items: center; gap: 8px; }',
    '#wb-name { font-size: 12px; font-weight: bold; letter-spacing: 0.8px; flex: 1 1 auto; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.wb-btn { flex: 0 0 auto; font-family: inherit; font-size: 11px; font-weight: bold; padding: 7px 9px; border: 2px solid #2a3040;',
    '  background: #1c2129; color: #aab3c2; cursor: pointer; }',
    '.wb-btn.on { background: #3c8c5a; border-color: #3c8c5a; color: #101216; }',
    '#wb-tabs, #wb-chips, #wb-views { display: flex; gap: 5px; overflow-x: auto; padding-bottom: 2px; }',
    '.wb-knob { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #aab3c2; }',
    '.wb-knob span { width: 52px; }',
    '.wb-knob input { flex: 1 1 auto; min-width: 0; accent-color: #3c8c5a; }',
    '.wb-knob b { width: 58px; text-align: right; color: #eceff4; font-weight: bold; }'
  ].join('\n');
  document.head.appendChild(css);

  const overlay = document.createElement('div');
  overlay.id = 'wb-overlay';
  overlay.innerHTML = [
    '<canvas id="wb-canvas"></canvas>',
    '<div id="wb-panel">',
    '  <div id="wb-head">',
    '    <div id="wb-name">CLOTHES WORKBENCH</div>',
    '    <button id="wb-reset" class="wb-btn" type="button">RESET</button>',
    '  </div>',
    '  <div id="wb-tabs"></div>',
    '  <div id="wb-chips"></div>',
    '  <div id="wb-views">',
    '    <button class="wb-btn on" type="button" data-view="front">FRONT</button>',
    '    <button class="wb-btn" type="button" data-view="side">SIDE</button>',
    '    <button class="wb-btn" type="button" data-view="back">BACK</button>',
    '    <button class="wb-btn on" type="button" data-view="turn">TURN</button>',
    '  </div>',
    '  <label class="wb-knob"><span>SCALE</span><input id="wb-scale" type="range" min="0.86" max="1.14" step="0.002" value="1"><b id="wb-scale-v">1.000</b></label>',
    '  <label class="wb-knob"><span>THICK</span><input id="wb-thick" type="range" min="-0.06" max="0.10" step="0.002" value="0"><b id="wb-thick-v">0.000</b></label>',
    '  <label class="wb-knob"><span>LIFT</span><input id="wb-lift" type="range" min="-0.05" max="0.05" step="0.002" value="0"><b id="wb-lift-v">0.000</b></label>',
    '</div>'
  ].join('\n');
  document.body.appendChild(overlay);

  const canvasEl = overlay.querySelector('#wb-canvas');
  const nameEl = overlay.querySelector('#wb-name');
  const tabsEl = overlay.querySelector('#wb-tabs');
  const chipsEl = overlay.querySelector('#wb-chips');
  const viewsEl = overlay.querySelector('#wb-views');
  const resetBtn = overlay.querySelector('#wb-reset');
  const scaleIn = overlay.querySelector('#wb-scale');
  const thickIn = overlay.querySelector('#wb-thick');
  const liftIn = overlay.querySelector('#wb-lift');
  const scaleV = overlay.querySelector('#wb-scale-v');
  const thickV = overlay.querySelector('#wb-thick-v');
  const liftV = overlay.querySelector('#wb-lift-v');

  // ---- the stage: the same framing and lights as the CUSTOMIZE preview -------
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding || renderer.outputEncoding;

  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.05));
  const key = new THREE.DirectionalLight(0xfff8f0, 0.7);
  key.position.set(2.5, 5, 3.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xd0d8e8, 0.4);
  fill.position.set(-3, 2.5, -1.5);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.25);
  rim.position.set(0, 3, -4);
  scene.add(rim);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1.1, 32),
    new THREE.MeshBasicMaterial({ color: 0x1c232c })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.142;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(26, 0.7, 0.05, 30);
  const orbit = { yaw: 0, pitch: 0.04, dist: 3.55, ty: 0.86 };
  const VIEW_YAW = { front: 0, side: Math.PI / 2, back: Math.PI };
  function placeCamera() {
    const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
    camera.position.set(Math.sin(orbit.yaw) * cp * orbit.dist, orbit.ty + sp * orbit.dist, Math.cos(orbit.yaw) * cp * orbit.dist);
    camera.lookAt(0, orbit.ty, 0);
  }

  // the character: the game's own rig behind the skinned body, dressed on the
  // bench exactly the way the CUSTOMIZE preview dresses it
  const built = buildCharacterRig({ skin: CHARACTER_SKINS.default, hittable: false, botGroup: null });
  const model = new THREE.Group();
  model.add(built.bodyRig);
  model.position.set(0, 0.14, 0);
  model.scale.setScalar(0.68);
  model.rotation.y = 0; // the rig faces +Z, so at 0 it faces the FRONT camera
  model.userData = {
    ...built,
    torsoMesh: built.torso, headMesh: built.headPart, pelvisMesh: built.pelvis,
    gunHolder: null, gunMesh: null, knifeMesh: null,
    isPvP: false, isDead: false, animPhase: 0,
    velX: 0, velY: 0, velZ: 0, grounded: true,
    aiSlideTimer: 0, aiIsCrouching: false, aiTacSprintTimer: 0, aiIsADS: false,
    aiUsingKnife: false, aiSlashAnim: 0, aiStrafeDir: 1, fireKick: 0, extras: []
  };
  model.traverse((o) => {
    if (o.layers) o.layers.set(0);
    if (o.isMesh) {
      o.visible = !(o.userData && o.userData.isJointNode);
      o.frustumCulled = false;
    }
  });
  scene.add(model);

  // ---- the live knobs: every piece goes through d.extras ---------------------
  function tweak() {
    const ex = model.userData.extras || [];
    const k = WB.scale * (1 + WB.thick);
    for (let i = 0; i < ex.length; i++) {
      const m = ex[i];
      let b = m.userData.wbBase;
      if (!b) {
        b = m.userData.wbBase = {
          sx: m.scale.x, sy: m.scale.y, sz: m.scale.z,
          x: m.position.x, y: m.position.y, z: m.position.z
        };
      }
      m.scale.set(b.sx * k, b.sy * WB.scale, b.sz * k);
      m.position.set(b.x, b.y + WB.lift, b.z);
    }
  }

  function syncKnobs() {
    scaleV.textContent = WB.scale.toFixed(3);
    thickV.textContent = WB.thick.toFixed(3);
    liftV.textContent = WB.lift.toFixed(3);
  }

  function wear() {
    try { dressCharacter(model, look); } catch (e) { console.warn('wb dress', e); }
    tweak();
    const worn = look[slot];
    const label = worn ? (CLOTHES_LABELS[worn] || worn) : 'NONE';
    nameEl.textContent = SLOT_NAMES[slot] + ' · ' + label +
      ' · ' + ((model.userData.extras || []).length) + ' PCS';
  }

  function buildTabs() {
    tabsEl.innerHTML = '';
    SLOTS.forEach((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wb-btn' + (s === slot ? ' on' : '');
      b.textContent = SLOT_NAMES[s];
      b.addEventListener('click', () => { slot = s; buildTabs(); buildChips(); wear(); });
      tabsEl.appendChild(b);
    });
  }

  function buildChips() {
    chipsEl.innerHTML = '';
    const chip = (v, text) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wb-btn' + (look[slot] === v ? ' on' : '');
      b.textContent = text;
      b.addEventListener('click', () => { look[slot] = v; buildChips(); wear(); });
      chipsEl.appendChild(b);
    };
    chip(null, 'NONE');
    (CLOTHES_SLOTS[slot] || []).forEach((v) => chip(v, CLOTHES_LABELS[v] || v));
  }

  // TURN slowly rotates the whole model; FRONT / SIDE / BACK put the camera
  // square on the piece
  let turn = true;
  viewsEl.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('button[data-view]') : null;
    if (!b) return;
    const view = b.dataset.view;
    if (view === 'turn') {
      turn = !turn;
      b.classList.toggle('on', turn);
      return;
    }
    orbit.yaw = VIEW_YAW[view] || 0;
    orbit.pitch = 0.04;
    turn = false;
    Array.from(viewsEl.children).forEach((c) => {
      c.classList.toggle('on', c === b || (c.dataset.view === 'turn' && turn));
    });
  });

  // drag to orbit, wheel to zoom
  let dragId = null, lastX = 0, lastY = 0;
  canvasEl.addEventListener('pointerdown', (e) => {
    dragId = e.pointerId;
    lastX = e.clientX; lastY = e.clientY;
    try { canvasEl.setPointerCapture(e.pointerId); } catch (_) {}
  });
  canvasEl.addEventListener('pointermove', (e) => {
    if (dragId !== e.pointerId) return;
    orbit.yaw += (e.clientX - lastX) * 0.008;
    orbit.pitch = Math.max(-0.35, Math.min(0.9, orbit.pitch + (e.clientY - lastY) * 0.006));
    lastX = e.clientX; lastY = e.clientY;
  });
  const endDrag = (e) => { if (dragId === e.pointerId) dragId = null; };
  canvasEl.addEventListener('pointerup', endDrag);
  canvasEl.addEventListener('pointercancel', endDrag);
  canvasEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.dist = Math.max(1.8, Math.min(6, orbit.dist + (e.deltaY > 0 ? 0.2 : -0.2)));
  }, { passive: false });

  scaleIn.addEventListener('input', () => { WB.scale = parseFloat(scaleIn.value); syncKnobs(); tweak(); });
  thickIn.addEventListener('input', () => { WB.thick = parseFloat(thickIn.value); syncKnobs(); tweak(); });
  liftIn.addEventListener('input', () => { WB.lift = parseFloat(liftIn.value); syncKnobs(); tweak(); });

  resetBtn.addEventListener('click', () => {
    WB.scale = 1; WB.thick = 0; WB.lift = 0;
    scaleIn.value = '1'; thickIn.value = '0'; liftIn.value = '0';
    orbit.yaw = 0; orbit.pitch = 0.04; orbit.dist = 3.55;
    // put every piece back on its own numbers, then let the tweak take the
    // clean scale as its base again (deleting the base first would keep the
    // tweaked scale as the new base)
    (model.userData.extras || []).forEach((m) => {
      const b = m.userData.wbBase;
      if (!b) return;
      m.scale.set(b.sx, b.sy, b.sz);
      m.position.set(b.x, b.y, b.z);
      delete m.userData.wbBase;
    });
    syncKnobs();
    tweak();
  });

  function resize() {
    const w = Math.max(160, canvasEl.clientWidth || window.innerWidth);
    const h = Math.max(160, canvasEl.clientHeight || Math.round(window.innerHeight * 0.6));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  let prev = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
    prev = now;
    try { animateBotArticulation(model, dt); } catch (_) {}
    if (turn) orbit.yaw += dt * 0.3;
    tweak();
    placeCamera();
    renderer.render(scene, camera);
  }

  syncKnobs();
  buildTabs();
  buildChips();
  resize();
  wear();
  window.__clothes_wb = { model, look, WB, orbit, tweak };
  requestAnimationFrame(frame);
})();
