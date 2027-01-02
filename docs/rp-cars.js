// ============================================================================
// ROLE PLAY — cars: real 3D car models (Kenney Car Kit, CC0 — kenney.nl),
// arcade GTA-style driving
// ----------------------------------------------------------------------------
// Every car on the street is a real downloaded GLB model from the Kenney Car
// Kit (https://kenney.nl/assets/car-kit, CC0 / public domain; the GLB files
// live in models/cars/): sedan, sedan-sports, hatchback-sports, race, suv,
// suv-luxury, police, taxi, van and delivery. They load with three.js r128
// GLTFLoader, are scaled to the car's real width, sit on their own wheels
// (separate wheel meshes spin and the front pair steers) and the body is
// painted in the catalogue colour by recolouring the model's own colormap
// texture. The in-code sculpt is only the placeholder while a model streams in.
// Handling is GTA V arcade: per-class acceleration and braking, realistic top
// speeds (mph), grip and handbrake slides, wheel spin and squeal, body roll and
// pitch, suspension bounce, crash damage, horn, headlights at night, engine
// and tyre sound. Parked cars sit on the street parking lanes (deterministic,
// like the dumpsters); online the server keeps every car's pose and the client
// that sits in it (the host) sends transforms over the room's "car" messages.
// Enter/exit with the ENTER HUD button, hotwire, fuel, repair, trunk and
// glovebox containers from the inventory, the radio (the phone's songs), a
// speedometer HUD and a subway ride at the station.
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const MPH = 0.44704;
  const PARKED_MAX = 26;
  const ENTER_DIST = 2.6;

  // ---- the catalogue ------------------------------------------------------------
  // WIPED: no Role Play cars for now — the parked props are gone off the streets
  // and nothing spawns from this list until the new vehicle system replaces it.
  // Every car path below tolerates the empty catalogue (no model, no car).
  // the player car list: the Blender-processed Durango SRT and widebody Charger
  // SRT models (models/cars/durango-srt.glb, charger-srt.glb) — the detail pass
  // before the side stickers
  const CARS = [
    {
      id: 'durango', name: 'DURANGO SRT', style: 'suv', cls: 'suv',
      colors: ['#d62828', '#f2f2f2', '#2a6fdb', '#e0a800', '#7d8590', '#1d2026'], wid: 1.94, len: 5.10, hgt: 1.83, wheelR: 0.40,
      top: 112, accel: 4.6, brake: 8.5, grip: 5.8
    },
    {
      id: 'charger', name: 'CHARGER SRT', style: 'muscle', cls: 'muscle',
      colors: ['#e2241c', '#f5f5f5', '#2fbf71', '#f08c00', '#8a4be2', '#1d2026'], wid: 2.02, len: 5.04, hgt: 1.47, wheelR: 0.37,
      top: 135, accel: 6.5, brake: 9.5, grip: 6.5
    }
  ];
  const CAR_BY_ID = {};
  CARS.forEach((c) => { CAR_BY_ID[c.id] = c; });
  const CLASS_NAMES = { muscle: 'MUSCLE', sports: 'SPORTS', sedan: 'SEDAN', suv: 'SUV', city: 'CITY', van: 'VAN', truck: 'TRUCK' };

  // ---- the real downloaded 3D car models -------------------------------------
  // Kenney Car Kit (CC0, kenney.nl): real low-poly GLB models with their own
  // body and wheel meshes. Every car on the street is one of these models,
  // sized to the catalogue car's real width and painted in the chosen colour;
  // the in-code sculpt is only the placeholder while the model streams in.
  const CAR_MODELS = {
    hellcat: 'hatchback-sports.glb', challenger: 'sedan-sports.glb', charger: 'charger-srt.glb',
    '300': 'sedan.glb', impala: 'sedan.glb', camaro: 'hatchback-sports.glb',
    mustang: 'hatchback-sports.glb', corvette: 'race.glb', crownvic: 'police.glb',
    tahoe: 'suv.glb', escalade: 'suv-luxury.glb', durango: 'durango-srt.glb', jeep: 'suv.glb',
    altima: 'sedan.glb', civic: 'sedan.glb', infiniti: 'sedan.glb', bmw: 'sedan.glb',
    benz: 'sedan.glb', taxi: 'taxi.glb', van: 'van.glb', boxtruck: 'delivery.glb'
  };
  const MODEL_CACHE = {};
  function loadCarModel(file) {
    if (MODEL_CACHE[file]) return MODEL_CACHE[file];
    MODEL_CACHE[file] = new Promise(function (res, rej) {
      if (typeof THREE === 'undefined' || !THREE.GLTFLoader) { rej(new Error('no gltf loader')); return; }
      new THREE.GLTFLoader().load('models/cars/' + file, res, undefined, function (e) { rej(e || new Error('no model')); });
    });
    return MODEL_CACHE[file];
  }
  // the colour the model's own colormap texture paints its body (in linear
  // light), so the catalogue paint can replace it while the glass, lights and
  // trim of the real model keep their look
  function modelBodyTint(mesh, colorHex) {
    try {
      const map = mesh.material && mesh.material.map;
      const img = map && map.image;
      const uv = mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.uv;
      if (!img || !uv) return null;
      const S = 64, cv = document.createElement('canvas');
      cv.width = S; cv.height = S;
      const ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, S, S);
      const d = ctx.getImageData(0, 0, S, S).data;
      // the dominant bright palette colour the model paints its body with
      // (the Kenney colormap is a palette of flat colours; windows, grilles
      // and tyres are the dark ones)
      const buckets = {};
      const step = Math.max(1, Math.floor(uv.count / 512));
      for (let i = 0; i < uv.count; i += step) {
        const u = uv.getX(i), v = uv.getY(i);
        const px = Math.min(S - 1, Math.max(0, Math.floor(u * S)));
        const py = Math.min(S - 1, Math.max(0, Math.floor((1 - v) * S)));
        const o = (py * S + px) * 4;
        const rr = d[o] / 255, gg = d[o + 1] / 255, bb = d[o + 2] / 255;
        if ((rr + gg + bb) / 3 < 0.16) continue;
        const key = (Math.floor(rr * 8) << 6) | (Math.floor(gg * 8) << 3) | Math.floor(bb * 8);
        const bk = buckets[key] || (buckets[key] = { n: 0, r: 0, g: 0, b: 0 });
        bk.n++; bk.r += Math.pow(rr, 2.2); bk.g += Math.pow(gg, 2.2); bk.b += Math.pow(bb, 2.2);
      }
      let best = null;
      for (const k in buckets) if (!best || buckets[k].n > best.n) best = buckets[k];
      if (!best) return null;
      const r = best.r / best.n, g = best.g / best.n, b = best.b / best.n;
      const tc = new THREE.Color(colorHex);
      return new THREE.Color(
        Math.min(12, tc.r / Math.max(0.015, r)),
        Math.min(12, tc.g / Math.max(0.015, g)),
        Math.min(12, tc.b / Math.max(0.015, b))
      );
    } catch (_) { return null; }
  }
  function fitCarModel(gltf, g, def, colorHex) {
    const src = gltf.scene || (gltf.scenes && gltf.scenes[0]);
    if (!src) return false;
    const root = src.clone(true);
    const bb = new THREE.Box3().setFromObject(root);
    if (!isFinite(bb.min.x) || !isFinite(bb.max.x) || bb.max.x - bb.min.x < 0.05) return false;
    const cx = (bb.min.x + bb.max.x) * 0.5, cz = (bb.min.z + bb.max.z) * 0.5;
    const s = def.wid / Math.max(0.2, bb.max.x - bb.min.x);
    const wrap = new THREE.Group();
    wrap.name = 'car-model';
    wrap.scale.setScalar(s);
    root.position.set(-cx, -bb.min.y, -cz);
    wrap.add(root);
    const wheels = [];
    let bodyMesh = null;
    root.traverse(function (o) {
      if (!o.isMesh) return;
      const nm = String(o.name || '').toLowerCase();
      const pnm = o.parent ? String(o.parent.name || '').toLowerCase() : '';
      const isWheel = nm.indexOf('wheel') === 0 || pnm.indexOf('wheel') === 0;
      if (isWheel) {
        o.rotation.order = 'YXZ';
        o.userData.front = nm.indexOf('front') >= 0 || pnm.indexOf('front') >= 0;
        wheels.push(o);
      } else if (!bodyMesh && nm.indexOf('body') === 0) bodyMesh = o;
      o.frustumCulled = true;
    });
    // every wheel gets its own axle pivot, placed at the centre of its own tyre
    // (least-squares circle fit of the wheel's vertices in its rolling plane):
    // the mesh hangs under the pivot and the game spins and steers the pivot,
    // so the wheel turns about its real centre from every angle — no wobble
    for (let i = 0; i < wheels.length; i++) {
      const m = wheels[i], g = m.geometry, pos = g && g.attributes && g.attributes.position;
      if (!pos || pos.count < 8) continue;
      // a front wheel that came posed steered has its disc tilted off the car's
      // axle: find the wheel's thin axis in the x-z plane and straighten it
      // about the vertical (the game steers the pivot again), so the spin below
      // turns on the true axle instead of wobbling like a bent coin
      {
        let cxx = 0, cxz = 0, czz = 0;
        for (let k = 0; k < pos.count; k++) {
          const x = pos.getX(k), z = pos.getZ(k);
          cxx += x * x; cxz += x * z; czz += z * z;
        }
        const phi = 0.5 * Math.atan2(2 * cxz, cxx - czz);
        let beta = phi + Math.PI / 2;
        while (beta > Math.PI / 2) beta -= Math.PI;
        while (beta < -Math.PI / 2) beta += Math.PI;
        if (Math.abs(beta) > 0.02 && Math.abs(beta) < 0.6) g.rotateY(beta);
      }
      const d3 = function (m11, m12, m13, m21, m22, m23, m31, m32, m33) {
        return m11 * (m22 * m33 - m23 * m32) - m12 * (m21 * m33 - m23 * m31) + m13 * (m21 * m32 - m22 * m31);
      };
      const cnt = pos.count;
      let keep = null, cx = 0, cy = 0, cz = 0, got = false;
      // three passes: fit the tyre circle, drop the outliers (the brake piece and
      // any other non-round bit), fit again — the centre settles on the tyre's
      // own centre, so the spin turns dead true
      for (let pass = 0; pass < 3; pass++) {
        let a11 = 0, a12 = 0, a13 = 0, a22 = 0, a23 = 0, a33 = 0, b1 = 0, b2 = 0, b3 = 0, sx = 0, nc = 0;
        for (let k = 0; k < cnt; k++) {
          if (keep && !keep[k]) continue;
          const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k), r2 = y * y + z * z;
          a11 += y * y; a12 += y * z; a13 += y; a22 += z * z; a23 += z; a33 += 1;
          b1 -= y * r2; b2 -= z * r2; b3 -= r2; sx += x; nc++;
        }
        const det = d3(a11, a12, a13, a12, a22, a23, a13, a23, a33);
        if (nc < 8 || Math.abs(det) < 1e-9) break;
        const D = d3(b1, a12, a13, b2, a22, a23, b3, a23, a33) / det;
        const E = d3(a11, b1, a13, a12, b2, a23, a13, b3, a33) / det;
        cx = sx / nc; cy = -D / 2; cz = -E / 2;
        if (!isFinite(cy) || !isFinite(cz) || Math.abs(cy) > 0.5 || Math.abs(cz) > 0.5) { got = false; break; }
        got = true;
        // keep only the vertices sitting on the fitted circle (the tyre ring)
        const rad = [];
        for (let k = 0; k < cnt; k++) rad.push(Math.hypot(pos.getY(k) - cy, pos.getZ(k) - cz));
        const sorted = rad.slice().sort(function (a, b) { return a - b; });
        const med = sorted[Math.floor(sorted.length * 0.75)];
        const nk = new Uint8Array(cnt);
        let kept = 0;
        for (let k = 0; k < cnt; k++) if (Math.abs(rad[k] - med) < med * 0.12) { nk[k] = 1; kept++; }
        if (kept < 8) break;
        keep = nk;
      }
      if (!got) continue;
      const piv = new THREE.Group();
      piv.name = m.name + '_pivot';
      piv.position.set(m.position.x + cx, m.position.y + cy, m.position.z + cz);
      piv.rotation.order = 'YXZ';
      piv.userData.front = !!m.userData.front;
      const par = m.parent;
      par.add(piv);
      m.position.set(-cx, -cy, -cz);
      piv.add(m);
      wheels[i] = piv;
    }
    // the yellow cab and the police interceptor keep their real livery
    const keepPaint = def.id === 'taxi' || def.id === 'crownvic';
    const tint = (bodyMesh && !keepPaint) ? modelBodyTint(bodyMesh, colorHex || def.colors[0]) : null;
    root.traverse(function (o) {
      if (!o.isMesh) return;
      const old = o.material;
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      if (old && old.map) mat.map = old.map;
      const nm = String(o.name || '').toLowerCase();
      const pnm = o.parent ? String(o.parent.name || '').toLowerCase() : '';
      const isWheel = nm.indexOf('wheel') === 0 || pnm.indexOf('wheel') === 0;
      if (!isWheel && o === bodyMesh && tint) mat.color.copy(tint);
      o.material = mat;
    });
    g.userData.modelWrap = wrap;
    g.userData.hasModel = true;
    g.userData.wheels = wheels;
    g.userData.tireR = 0.3 * s;
    g.add(wrap);
    return true;
  }

  const C = {
    ready: false, cars: {}, order: [], inCar: null, targetOf: {}, pw: 0,
    speedMph: 0, rpm: 0, audio: null, engine: null, engineGain: null, tyreGain: null, tyreOn: false,
    horn: null, lastPose: 0, hotwireT: 0, hotwireCar: null, seat: null, exitTarget: null,
    radioOpen: false, radioIdx: 0, radioAudio: null, radioOn: false, subwayT: 0,
    trunkInv: {}, hudShown: false, parkCars: [], spawnAcc: 0, engines: {}, sigT: 0, lastY: 0
  };

  function toast(t) { if (typeof window.showRpToast === 'function') window.showRpToast(String(t || '').slice(0, 40)); }
  function online() { return typeof RPWorld !== 'undefined' && RPWorld.online; }
  function send(t, d) { return online() ? RPWorld.send(t, d) : false; }
  function myName() { try { return (typeof smPlayerName === 'function') ? smPlayerName() : 'YOU'; } catch (_) { return 'YOU'; } }
  function nightTime() {
    const t = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.state) ? NYCRolePlay.state.time : 12;
    return t >= 19.2 || t < 6.4;
  }
  function hashStr(s) {
    let h = 2166136261;
    s = String(s || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h | 0;
  }

  // ---- a sculpted car, drawn in code -----------------------------------------
  function buildCarMesh(def, colorHex) {
    const g = new THREE.Group();
    const paint = new THREE.MeshLambertMaterial({ color: colorHex });
    const dark = new THREE.MeshLambertMaterial({ color: 0x16181c });
    const chrome = new THREE.MeshLambertMaterial({ color: 0xc8ccd2 });
    const glass = new THREE.MeshLambertMaterial({ color: 0x0e1822 });
    const glassTint = new THREE.MeshLambertMaterial({ color: 0x060a10 });
    const headM = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
    const tailM = new THREE.MeshBasicMaterial({ color: 0xa81a1a });
    const amberM = new THREE.MeshBasicMaterial({ color: 0xd88a1a });
    const L = def.len, W = def.wid, H = def.hgt, R = def.wheelR;
    const st = def.style;
    // draw-call pass: every box that shares a material is merged into one mesh
    const boxMeshes = [];
    const box = (mat, w, h, l, x, y, z, ry, rz, rx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
      m.position.set(x || 0, y || 0, z || 0);
      if (rx) m.rotation.x = rx;
      if (ry) m.rotation.y = ry;
      if (rz) m.rotation.z = rz;
      g.add(m);
      boxMeshes.push(m);
      return m;
    };
    const wheelbase = L * (st === 'truck' ? 0.62 : 0.60);
    const track = W * 0.86;
    const floor = R * 0.86;             // body sits on the wheels
    const bodyLow = H * (st === 'suv' ? 0.34 : (st === 'van' ? 0.30 : 0.32));
    const bodyMid = H * 0.30;
    const cabinH = H - bodyLow - bodyMid - 0.06;
    const frontZ = L * 0.5, rearZ = -L * 0.5;

    // main body tub: lower sill, belt line and shoulder
    const sill = box(dark, W * 0.98, bodyLow * 0.5, L * 0.98, 0, floor + bodyLow * 0.25, 0);
    box(paint, W, bodyMid, L * 0.98, 0, floor + bodyLow * 0.6 + bodyMid * 0.5, 0);
    // fenders: the arches bulge out around every wheel, the hood and trunk
    // taper in from the belt line (the sculpted look of the hood cars)
    const wheelZs = [wheelbase * 0.5, -wheelbase * 0.5];
    for (let i = 0; i < 2; i++) {
      const wz = wheelZs[i];
      for (let s = -1; s <= 1; s += 2) {
        const fl = box(paint, W * 0.10, bodyMid * 1.05, R * 2.5, s * (W * 0.50), floor + bodyLow * 0.6 + bodyMid * 0.5, wz);
        fl.scale.set(1, 1, 1);
        box(dark, W * 0.045, R * 1.5, R * 2.1, s * (W * 0.50), floor + R * 0.82, wz); // arch shadow
      }
    }
    // hood: long for muscle and coupe, with a bulge and a scoop
    const hoodL = L * (st === 'muscle' ? 0.34 : (st === 'coupe' ? 0.32 : 0.24));
    const cowlZ = st === 'truck' ? frontZ - 0.2 : frontZ - hoodL;
    if (st !== 'truck') {
      box(paint, W * 0.80, bodyMid * 0.28, hoodL * 0.94, 0, floor + bodyLow * 0.6 + bodyMid * 1.02, frontZ - hoodL * 0.5 + 0.02);
      if (st === 'muscle' || st === 'coupe') {
        box(paint, W * 0.34, bodyMid * 0.16, hoodL * 0.6, 0, floor + bodyLow * 0.6 + bodyMid * 1.16, frontZ - hoodL * 0.45);
        box(dark, W * 0.26, bodyMid * 0.12, 0.30, 0, floor + bodyLow * 0.6 + bodyMid * 1.20, frontZ - hoodL * 0.22);
      }
    }
    // grille, bumper and splitter
    box(dark, W * 0.62, bodyMid * 0.62, 0.10, 0, floor + bodyLow * 0.6 + bodyMid * 0.55, frontZ);
    box(chrome, W * 0.70, 0.05, 0.08, 0, floor + bodyLow * 0.6 + bodyMid * 0.90, frontZ + 0.02);
    box(dark, W * 0.94, bodyMid * 0.32, 0.22, 0, floor + bodyLow * 0.22, frontZ - 0.04);
    // headlights in the front corners, amber markers on the fenders
    for (let s = -1; s <= 1; s += 2) {
      box(headM, W * 0.20, bodyMid * 0.34, 0.08, s * W * 0.33, floor + bodyLow * 0.6 + bodyMid * 0.80, frontZ + 0.01);
      box(amberM, W * 0.07, bodyMid * 0.18, 0.08, s * W * 0.46, floor + bodyLow * 0.6 + bodyMid * 0.80, frontZ - 0.06);
      // tail lamps
      box(tailM, W * 0.22, bodyMid * 0.30, 0.07, s * W * 0.32, floor + bodyLow * 0.6 + bodyMid * 0.86, rearZ - 0.01);
      // exhaust tips
      if (st === 'muscle' || st === 'coupe' || st === 'sports') {
        box(chrome, 0.09, 0.09, 0.16, s * W * 0.26, floor - 0.02, rearZ - 0.04);
      }
      // mirrors
      box(paint, 0.12, 0.07, 0.16, s * (W * 0.5 + 0.05), floor + bodyLow * 0.6 + bodyMid * 1.02, cowlZ + 0.35);
    }
    box(chrome, W * 0.94, 0.05, 0.10, 0, floor + bodyLow * 0.7, rearZ - 0.01); // rear bumper bar
    // the reference details of each model, from the real side profiles:
    // wide quad exhausts on the Hellcat, a push bar on the Crown Vic, hood
    // vents on the coupes, a lip spoiler on the Charger, a roof spoiler on the
    // SUVs — so a car reads as the car it is named after
    if (def.id === 'hellcat') {
      for (let s = -1; s <= 1; s += 2) for (let q = -1; q <= 1; q += 2) {
        box(chrome, 0.09, 0.09, 0.2, s * W * 0.2 + q * 0.1, floor - 0.02, rearZ - 0.05);
      }
    } else if (def.id === 'crownvic') {
      box(dark, W * 0.56, 0.12, 0.1, 0, floor + bodyLow * 0.6 + bodyMid * 0.3, frontZ + 0.14);
      for (let s = -1; s <= 1; s += 2) {
        box(dark, 0.08, bodyMid * 0.9, 0.08, s * W * 0.24, floor + bodyLow * 0.6 + bodyMid * 0.48, frontZ + 0.1);
      }
    } else if (def.id === 'camaro' || def.id === 'mustang' || def.id === 'corvette') {
      for (let s = -1; s <= 1; s += 2) {
        box(dark, W * 0.12, 0.04, hoodL * 0.35, s * W * 0.22, floor + bodyLow * 0.6 + bodyMid * 1.22, frontZ - hoodL * 0.5);
      }
    } else if (def.id === 'charger') {
      box(dark, W * 0.7, 0.05, 0.18, 0, floor + bodyLow * 0.6 + bodyMid * 1.16, rearZ + 0.16);
    } else if (st === 'suv') {
      box(dark, W * 0.7, 0.06, 0.2, 0, floor + bodyLow * 0.6 + bodyMid + cabinH + 0.1, rearZ + 0.42);
    }
    // the cabin: glasshouse, roof and pillars
    if (st === 'truck') {
      // cab up front, cargo box behind it
      box(paint, W, H * 0.62, L * 0.36, 0, floor + bodyLow + (H * 0.62) / 2, frontZ - L * 0.18);
      box(glass, W * 0.92, H * 0.26, 0.08, 0, floor + bodyLow + H * 0.44, frontZ - 0.02);
      box(glass, W * 0.96, H * 0.22, L * 0.20, 0, floor + bodyLow + H * 0.42, frontZ - L * 0.2);
      box(new THREE.MeshLambertMaterial({ color: 0xe4e4e8 }), W * 0.98, H * 0.72, L * 0.62, 0, floor + H * 0.40, rearZ + L * 0.31);
      box(dark, W * 0.99, 0.10, L * 0.63, 0, floor + H * 0.04, rearZ + L * 0.31);
    } else if (st === 'van') {
      const cabZ = frontZ - L * 0.20;
      box(paint, W * 0.96, cabinH * 1.5, L * 0.60, 0, floor + bodyLow + bodyMid + cabinH * 0.75, rearZ + L * 0.32);
      box(paint, W * 0.94, cabinH * 0.86, L * 0.34, 0, floor + bodyLow + bodyMid + cabinH * 0.5, cabZ + L * 0.02);
      box(glass, W * 0.86, cabinH * 0.62, 0.07, 0, floor + bodyLow + bodyMid + cabinH * 0.52, cabZ + L * 0.19);
      box(glass, W * 0.94, cabinH * 0.5, L * 0.16, 0, floor + bodyLow + bodyMid + cabinH * 0.5, cabZ - L * 0.01);
      box(dark, W * 0.98, 0.12, 0.16, 0, floor + 0.05, rearZ - 0.04); // rear bumper step
    } else {
      const roofL = L * (st === 'suv' ? 0.62 : (st === 'sedan' ? 0.46 : 0.40));
      const roofZ = st === 'suv' ? rearZ + roofL * 0.62 : (st === 'sedan' ? -L * 0.02 : -L * 0.06);
      const topY = floor + bodyLow * 0.6 + bodyMid + cabinH;
      // glasshouse (slightly narrower than the body)
      box(glassTint, W * 0.84, cabinH * 0.86, roofL * 0.94, 0, floor + bodyLow * 0.6 + bodyMid + cabinH * 0.48, roofZ);
      // roof cap, pillars and the A/C pillars
      box(paint, W * 0.82, 0.07, roofL * 0.92, 0, topY + 0.035, roofZ);
      for (let s = -1; s <= 1; s += 2) {
        box(paint, 0.075, cabinH * 0.96, 0.10, s * W * 0.41, floor + bodyLow * 0.6 + bodyMid + cabinH * 0.48, cowlZ + 0.06);
        box(paint, 0.075, cabinH * 0.96, 0.10, s * W * 0.41, floor + bodyLow * 0.6 + bodyMid + cabinH * 0.48, roofZ - roofL * 0.44);
        box(paint, 0.075, cabinH * 0.96, 0.09, s * W * 0.41, floor + bodyLow * 0.6 + bodyMid + cabinH * 0.48, roofZ + roofL * 0.44);
        if (st === 'suv') box(dark, 0.05, 0.05, roofL * 0.86, s * W * 0.36, topY + 0.12, roofZ); // roof rails
      }
      // windshield and rear glass rake
      if (st === 'muscle' || st === 'coupe') {
        box(paint, W * 0.80, 0.08, 0.22, 0, floor + bodyLow * 0.6 + bodyMid * 1.01, rearZ + 0.28); // trunk lid
        if (st === 'coupe' || def.id === 'hellcat' || def.id === 'challenger') {
          box(dark, W * 0.74, 0.045, 0.24, 0, floor + bodyLow * 0.6 + bodyMid * 1.16, rearZ + 0.10); // spoiler
          for (let s = -1; s <= 1; s += 2) {
            box(dark, 0.05, 0.09, 0.10, s * W * 0.32, floor + bodyLow * 0.6 + bodyMid * 1.10, rearZ + 0.12);
          }
        }
      } else if (st === 'suv') {
        box(paint, W * 0.90, 0.08, L * 0.10, 0, floor + bodyLow * 0.6 + bodyMid * 1.01, frontZ - L * 0.16); // hood
      } else {
        box(paint, W * 0.86, 0.08, L * 0.12, 0, floor + bodyLow * 0.6 + bodyMid * 1.00, rearZ + L * 0.08); // trunk lid
      }
    }
    if (st === 'cab') {
      // the yellow cab's roof sign and its medallion number
      box(new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }), 0.72, 0.22, 0.16, 0, floor + bodyLow * 0.6 + bodyMid + cabinH + 0.18, -L * 0.02);
      box(dark, W * 0.90, 0.28, 0.05, 0, floor + bodyLow * 0.6 + bodyMid * 0.55, -L * 0.02);
    }
    // plate, dark tint windows, and the wheels
    box(new THREE.MeshLambertMaterial({ color: 0xe8e8c8 }), 0.42, 0.14, 0.03, 0, floor + bodyLow * 0.42, rearZ - 0.06);
    const wheels = [];
    const tyreG = new THREE.CylinderGeometry(R, R, 0.25, 16);
    const rimG = new THREE.CylinderGeometry(R * 0.62, R * 0.62, 0.27, 12);
    for (let i = 0; i < 2; i++) {
      for (let s = -1; s <= 1; s += 2) {
        const wm = new THREE.Mesh(tyreG, dark);
        wm.rotation.z = Math.PI / 2;
        wm.position.set(s * (track * 0.5), R, wheelZs[i]);
        g.add(wm);
        const rm = new THREE.Mesh(rimG, chrome);
        rm.rotation.z = Math.PI / 2;
        wm.add(rm);
        wheels.push(wm);
      }
    }
    // the code-built parts are only the placeholder: the real downloaded
    // GLB model replaces them the moment it arrives
    // draw-call pass: the body boxes merge into one mesh per material
    if (boxMeshes.length > 1 && typeof mergeStaticMeshes === 'function') {
      mergeStaticMeshes(boxMeshes);
    }
    const placeholder = g.children.slice();
    const headGlow = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.28, depthWrite: false });
    // the cone's point sits at the lamp and its wide end opens out 6.5 m in
    // front of the car: the tip must face back toward the grille, not out down
    // the road (a cone rotated +90° put its apex 6.5 m ahead and its wide base
    // at the headlight, so the beams read as facing backwards)
    const beamL = new THREE.Mesh(new THREE.ConeGeometry(1.1, 6.5, 12, 1, true), headGlow);
    beamL.rotation.x = -Math.PI / 2;
    beamL.position.set(-W * 0.33, floor + bodyLow * 0.6 + bodyMid * 0.80, frontZ + 3.2);
    beamL.visible = false;
    g.add(beamL);
    const beamR = beamL.clone();
    beamR.material = headGlow;
    beamR.position.x = W * 0.33;
    beamR.visible = false;
    g.add(beamR);
    g.traverse((o) => { if (o.isMesh) o.frustumCulled = true; });
    g.userData = {
      wheels: wheels, beams: [beamL, beamR], headMat: headM,
      visual: new THREE.Group(), model: def.id, tireR: R
    };
    // swap the in-code sculpt for the real downloaded 3D model
    const file = CAR_MODELS[def.id];
    if (file) {
      loadCarModel(file).then(function (gltf) {
        if (g.userData.hasModel) return;
        if (!fitCarModel(gltf, g, def, colorHex)) return;
        for (let i = 0; i < placeholder.length; i++) g.remove(placeholder[i]);
      }).catch(function () {});
    }
    return g;
  }

  // ---- world cars ---------------------------------------------------------------
  function carY(x, z) {
    try { if (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.supportY) { const y = NYCRolePlay.supportY(x, z); if (y !== null && y !== undefined) return y; } } catch (_) {}
    return 0;
  }
  function makeCarRecord(o) {
    const def = CAR_BY_ID[o.model] || CARS[0];
    if (!def) return null;
    return {
      id: o.id, model: def.id, x: o.x, y: o.y, z: o.z, yaw: o.yaw || 0,
      color: o.color || def.colors[0], fuel: o.fuel === undefined ? 1 : o.fuel, dmg: o.dmg || 0,
      host: o.host || '', owner: o.owner || '', driver: o.driver || '', plate: o.plate || '', vx: 0, vz: 0, speed: 0,
      trunk: o.trunk || new Array(12).fill(null), glove: o.glove || new Array(6).fill(null),
      locked: o.locked === undefined ? true : !!o.locked
    };
  }
  function addCarMesh(car) {
    if (typeof THREE === 'undefined' || typeof mapWorldGroup === 'undefined' || !mapWorldGroup) return null;
    const def = CAR_BY_ID[car.model] || CARS[0];
    if (!def) return null;
    const col = parseInt(String(car.color || def.colors[0]).replace('#', ''), 16) || 0x1a1a1e;
    const mesh = buildCarMesh(def, col);
    mesh.position.set(car.x, car.y, car.z);
    mesh.rotation.y = car.yaw;
    mapWorldGroup.add(mesh);
    car.mesh = mesh;
    car.def = def;
    // ENTER target at the driver's door
    if (typeof RPInv !== 'undefined' && RPInv.addTarget) {
      const idx = RPInv.targets.length;
      RPInv.addTarget(car.x, car.z, 'ENTER ' + def.name, function () { toggleCar(car); });
      car.targetIdx = idx;
      const t = RPInv.targets[idx];
      if (t) { t.carId = car.id; car.target = t; }
    }
    syncCarVisual(car, 0);
    return mesh;
  }
  function syncCarVisual(car, dt) {
    const m = car.mesh;
    if (!m) return;
    m.position.set(car.x, car.y, car.z);
    m.rotation.y = car.yaw;
    const d = m.userData;
    if (d.wheels) {
      const spin = (car.speed || 0) * dt / (d.tireR || 0.34);
      for (let i = 0; i < d.wheels.length; i++) {
        const w = d.wheels[i];
        w.rotation.x -= spin;
        // the front pair steers (real model wheels keep their own front flag)
        const front = w.userData.front !== undefined ? w.userData.front : (i < 2);
        w.rotation.y = front ? (car.steer || 0) * 0.5 : 0;
      }
    }
    // body roll (lateral g), pitch (accel), small suspension bounce
    const roll = THREE.MathUtils.clamp((car.latAcc || 0) * 0.012, -0.10, 0.10);
    const pitch = THREE.MathUtils.clamp(-(car.accelNow || 0) * 0.010, -0.07, 0.07);
    const bounce = Math.sin((car.bounceT || 0) * 12) * 0.008 * Math.min(1, (car.speed || 0) / 8);
    m.rotation.z = roll;
    m.rotation.x = pitch + bounce;
    m.position.y = car.y + bounce;
    const night = nightTime();
    if (d.beams) {
      for (let i = 0; i < d.beams.length; i++) d.beams[i].visible = night && !car.dmgOff;
    }
    if (d.headMat) d.headMat.color.setHex(night ? 0xfff6d0 : 0xfff0c0);
    if (car.engineOn !== undefined && d.beams) {
      for (let i = 0; i < d.beams.length; i++) d.beams[i].visible = night && !!car.engineOn;
    }
  }
  // parked cars on the street parking lanes: the same cars, in the same spots,
  // on every client (placed from the street list, like the dumpsters)
  function buildParked() {
    if (typeof NYCRolePlay === 'undefined' || !NYCRolePlay.active() || typeof THREE === 'undefined') return;
    const st = NYCRolePlay.state;
    if (!st || !st.streets || !st.streets.length || typeof mapWorldGroup === 'undefined' || !mapWorldGroup) return;
    if (C.parkCars.length) return;
    if (!CARS.length) return;   // the car catalogue is wiped: no parked props on the streets
    let placed = 0;
    const skip = CARS.filter((c) => ['tahoe', 'escalade', 'jeep', 'boxtruck', 'corvette', 'camaro', 'mustang', 'hellcat', 'durango'].indexOf(c.id) >= 0);
    for (let i = 0; i < st.streets.length && placed < PARKED_MAX; i++) {
      const s = st.streets[i];
      const pts = s.pts || [];
      if (pts.length < 2 || (s.w || 8) < 8.5) continue;
      if (i % 2 === 1) continue;
      const k = Math.max(1, Math.floor(pts.length * 0.5));
      const a = pts[k - 1], b = pts[k];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const side = (i % 4 === 0) ? 1 : -1;
      const off = ((s.w || 8) / 2) - 1.15;
      const x = a[0] + nx * off * side, z = a[1] + nz * off * side;
      try {
        if (typeof NYCRolePlay.blocksAt === 'function' && NYCRolePlay.blocksAt(x, z, 0, 0.6)) continue;
        // no parked cars on a bridge deck or over the water
        if (typeof NYCRolePlay.onBridge === 'function' && NYCRolePlay.onBridge(x, z, 2.2)) continue;
        if (typeof NYCRolePlay.inLand === 'function' && !NYCRolePlay.inLand(x, z)) continue;
      } catch (_) { continue; }
      const seed = hashStr('car|' + i + '|' + Math.round(x) + '|' + Math.round(z));
      const pool = (Math.abs(seed) % 3 === 0) ? skip : CARS;
      const def = pool[Math.abs(seed >> 3) % pool.length];
      if (def.id === 'boxtruck' || def.id === 'van') continue;
      const yaw = Math.atan2(dx, dz) + (Math.abs(seed >> 7) % 2 ? 0.02 : -0.02);
      const color = def.colors[Math.abs(seed >> 11) % def.colors.length];
      const car = makeCarRecord({
        id: 'p' + i, model: def.id, x: x, y: carY(x, z) + 0.02, z: z, yaw: yaw,
        color: color, locked: true, owner: ''
      });
      if (addCarMesh(car)) { C.parkCars.push(car); C.order.push(car.id); C.cars[car.id] = car; placed++; }
    }
  }
  function carAt(x, z, maxD) {
    let best = null, bd = (maxD || ENTER_DIST) * (maxD || ENTER_DIST);
    const list = C.order;
    for (let i = 0; i < list.length; i++) {
      const car = C.cars[list[i]];
      if (!car) continue;
      const dx = car.x - x, dz = car.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = car; }
    }
    return best;
  }
  function nearestEnterable() {
    if (typeof head === 'undefined' || !head) return null;
    const car = carAt(head.position.x, head.position.z, ENTER_DIST + 0.4);
    if (car) return { car: car, label: C.inCar && C.inCar.id === car.id ? 'EXIT CAR' : 'ENTER ' + car.def.name };
    return null;
  }

  // ---- audio: engine, tyre squeal, horn -------------------------------------
  function audioCtx() {
    try { return (typeof ensureAudio === 'function') ? ensureAudio() : null; } catch (_) { return null; }
  }
  function engineStart(car) {
    try {
      const ctx = audioCtx();
      if (!ctx || !ctx.createOscillator) return;
      if (C.engine) engineStop();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 60;
      g.gain.value = 0.0;
      o.connect(g); g.connect(ctx.destination);
      o.start();
      C.engine = o; C.engineGain = g;
    } catch (_) {}
  }
  function engineStop() {
    try { if (C.engine) C.engine.stop(); } catch (_) {}
    C.engine = null; C.engineGain = null;
  }
  function engineSound(car, dt) {
    if (!C.engine || !C.engineGain) return;
    const ctx = audioCtx();
    if (!ctx) return;
    const sp = Math.abs(car.speed || 0);
    // fake gears: the pitch climbs and drops a little between 5 gears
    const gearSpan = (car.def ? car.def.top * MPH : 40) / 5;
    const gear = Math.min(4, Math.floor(sp / Math.max(1, gearSpan)));
    const inGear = (sp - gear * gearSpan) / Math.max(1, gearSpan);
    const rpm = 0.18 + inGear * 0.82;
    const freq = 45 + rpm * 150;
    try {
      C.engine.frequency.setTargetAtTime(freq, ctx.currentTime, 0.05);
      C.engineGain.gain.setTargetAtTime(car.engineOn ? 0.022 + rpm * 0.02 : 0, ctx.currentTime, 0.08);
    } catch (_) {}
  }
  function tyreSound(on) {
    if (on === C.tyreOn) return;
    C.tyreOn = on;
    try {
      const ctx = audioCtx();
      if (!ctx || !ctx.createOscillator) return;
      if (on) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = 1400;
        g.gain.value = 0.015;
        o.connect(g); g.connect(ctx.destination);
        o.start();
        C.tyre = o; C.tyreGain = g;
      } else {
        try { C.tyre.stop(); } catch (_) {}
        C.tyre = null; C.tyreGain = null;
      }
    } catch (_) {}
  }
  function beep(freq, dur, gain) {
    try {
      const ctx = audioCtx();
      if (!ctx || !ctx.createOscillator) return;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.05, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (dur || 0.25));
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + (dur || 0.3));
    } catch (_) {}
  }
  function horn() { beep(440, 0.32, 0.06); beep(554, 0.32, 0.05); }

  // ---- the radio (the phone's songs) ------------------------------------------
  function radioTracks() {
    try {
      if (typeof menuMusicTracks === 'function') {
        const l = menuMusicTracks();
        if (Array.isArray(l)) return l;
      }
    } catch (_) {}
    return [];
  }
  function radioPlay(i) {
    const list = radioTracks();
    if (!list.length) { toast('NO SONGS ON THE RADIO'); return; }
    if (i !== undefined) C.radioIdx = (i + list.length) % list.length;
    const t = list[C.radioIdx];
    const url = (typeof t === 'string') ? t : (t.url || '');
    if (!url) return;
    try {
      if (!C.radioAudio) {
        C.radioAudio = new Audio();
        C.radioAudio.addEventListener('ended', () => { radioPlay(C.radioIdx + 1); });
      }
      if (C.radioAudio.src !== url) C.radioAudio.src = url;
      const p = C.radioAudio.play();
      if (p && p.catch) p.catch(() => {});
      C.radioOn = true;
    } catch (_) { C.radioOn = false; }
    renderHud();
  }
  function radioToggle() {
    if (!C.radioAudio) { radioPlay(); return; }
    if (C.radioOn) { try { C.radioAudio.pause(); } catch (_) {} C.radioOn = false; }
    else { try { C.radioAudio.play(); C.radioOn = true; } catch (_) {} }
    renderHud();
  }
  function radioNext() { radioPlay(C.radioIdx + 1); }

  // ---- entering, hotwiring, leaving -------------------------------------------
  function toggleCar(car) {
    if (C.inCar === car) { exitCar(); return; }
    enterCar(car);
  }
  function enterCar(car) {
    if (!car) return;
    if (C.inCar) exitCar();
    if (typeof state === 'undefined' || !state) return;
    C.orbitYaw = 0; C.lastSetYaw = undefined;
    // somebody else is at the wheel: climb in as a passenger and ride along
    if (online() && car.driver && car.driver !== myKey()) {
      C.inCar = car; C.passenger = true;
      state.bodyYaw = car.yaw + Math.PI; state.yaw = car.yaw + Math.PI;
      state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
      state.isADS = false;
      send('car', { op: 'ride', id: car.id });
      toast('RIDING THE ' + car.def.name);
      renderHud();
      return;
    }
    C.passenger = false;
    C.inCar = car;
    car.hotwire = car.engineOn ? 0 : (car.owner && car.owner === myKey() ? 0 : 2.0);
    if (!online()) car.hotwire = 0;
    C.hotwireT = car.hotwire || 0;
    C.hotwireCar = car.hotwire > 0 ? car : null;
    // her eyes look along the car's nose (the player's forward is -sin/-cos
    // of her yaw), so the third-person camera sits BEHIND the car
    state.bodyYaw = car.yaw + Math.PI; state.yaw = car.yaw + Math.PI;
    state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
    state.isADS = false;
    if (car.hotwire <= 0) { car.engineOn = true; engineStart(car); } else engineStart(car);
    car.engineOn = car.hotwire <= 0;
    if (online()) send('car', { op: 'claim', id: car.id });
    toast(car.hotwire > 0 ? 'HOTWIRING…' : 'IN THE ' + car.def.name);
    renderHud();
  }
  function myKey() {
    try { return (typeof smDeviceId === 'function') ? smDeviceId() : ''; } catch (_) { return ''; }
  }
  function exitCar() {
    const car = C.inCar;
    if (!car) return;
    C.orbitYaw = 0; C.lastSetYaw = undefined;
    if (C.passenger) {
      C.passenger = false;
      C.inCar = null;
      if (online()) send('car', { op: 'unride', id: car.id });
      const px = car.x + Math.cos(car.yaw) * 0.95, pz = car.z - Math.sin(car.yaw) * 0.95;
      if (typeof head !== 'undefined' && head) {
        const py = carY(px, pz);
        head.position.set(px, py + 1.65, pz);
      }
      state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
      state.yaw = car.yaw + Math.PI; state.bodyYaw = car.yaw + Math.PI;
      toast('OUT OF THE ' + car.def.name);
      renderHud();
      return;
    }
    C.inCar = null;
    car.vx = 0; car.vz = 0; car.speed = 0; car.steer = 0; car.latAcc = 0; car.accelNow = 0;
    engineStop(); tyreSound(false);
    if (online()) send('car', { op: 'park', id: car.id, x: car.x, y: car.y, z: car.z, yaw: car.yaw, fuel: car.fuel, dmg: car.dmg });
    // step out on the driver's side (left of the car)
    const lx = car.x + Math.cos(car.yaw) * 0.95, lz = car.z - Math.sin(car.yaw) * 0.95;
    if (typeof head !== 'undefined' && head) {
      const y = carY(lx, lz);
      head.position.set(lx, y + 1.65, lz);
    }
    state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
    state.yaw = car.yaw + Math.PI; state.bodyYaw = car.yaw + Math.PI;
    if (C.radioOn) { try { C.radioAudio.pause(); } catch (_) {} C.radioOn = false; }
    toast('OUT OF THE ' + car.def.name);
    renderHud();
  }
  function useKit(kind, it, slots, slot) {
    const car = C.inCar;
    if (!car) return false;
    if (kind === 'fuel') {
      if (car.fuel >= 0.99) { toast('THE TANK IS FULL'); return true; }
      car.fuel = Math.min(1, car.fuel + 0.55);
      if (slots && slot !== undefined) {
        if (typeof RPInv !== 'undefined' && RPInv.findSlot) {
          const at = RPInv.findSlot(slots, it.uid);
          if (at >= 0) { if ((it.count || 1) > 1) it.count--; else slots[at] = null; }
        }
      }
      toast('FUELLED UP · ' + Math.round(car.fuel * 100) + '%');
      renderHud();
      return true;
    }
    if (kind === 'repair') {
      if (car.dmg <= 0.01) { toast('NOTHING TO FIX'); return true; }
      car.dmg = Math.max(0, car.dmg - 0.6);
      if (car.dmg <= 0.05) { car.dmg = 0; car.dmgOff = false; }
      if (car.engineDead && car.dmg < 0.6) car.engineDead = false;
      if (typeof RPInv !== 'undefined' && RPInv.findSlot) {
        const at = RPInv.findSlot(slots, it.uid);
        if (at >= 0) { if ((it.count || 1) > 1) it.count--; else slots[at] = null; }
      }
      toast('REPAIRED · ' + Math.round((1 - car.dmg) * 100) + '%');
      renderHud();
      return true;
    }
    return false;
  }

  // ---- the drive: GTA V arcade handling ---------------------------------------
  function readInput() {
    try {
      const v = (typeof getCurrentInputVec === 'function') ? getCurrentInputVec() : null;
      if (v) return v;
    } catch (_) {}
    return { x: 0, y: 0 };
  }
  function driveCar(car, dt) {
    const def = car.def || CAR_BY_ID[car.model] || CARS[0];
    if (!def) return;
    const iv = readInput();
    const handbrake = !!((typeof state !== 'undefined' && state && (state.isCrouching || state.isSliding)) || (typeof keys !== 'undefined' && keys && keys['Space']));
    // hotwire: a moment at the wires before the engine turns over
    if (C.hotwireCar === car && C.hotwireT > 0) {
      C.hotwireT -= dt;
      if (C.hotwireT <= 0) {
        C.hotwireCar = null;
        car.engineOn = true; car.hotwire = 0;
        beep(180, 0.2, 0.05); beep(320, 0.3, 0.05);
        toast('HOTWIRED · THE ' + def.name + ' IS YOURS');
      }
    }
    if (car.engineOn && !car.engineDead && car.fuel <= 0) { car.engineOn = false; car.engineDead = true; toast('OUT OF FUEL'); }
    const throttle = car.engineOn && !car.engineDead ? Math.max(0, -iv.y) : 0;
    const reverse = car.engineOn && !car.engineDead ? Math.max(0, iv.y) : 0;
    const steer = THREE.MathUtils.clamp(iv.x, -1, 1);
    const top = def.top * MPH;
    // the forward speed along her nose and the sideways slide
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    let fwd = car.vx * fx + car.vz * fz;
    let lat = car.vx * -fz + car.vz * fx;
    const before = fwd;
    // throttle and brake / reverse
    if (throttle > 0.05) {
      const a = def.accel * throttle * Math.max(0.25, 1 - Math.abs(fwd) / (top * 1.02));
      fwd += a * dt;
      if (fwd > top) fwd = top;
    }
    if (reverse > 0.05) {
      if (fwd > 0.4) fwd -= def.brake * reverse * dt;
      else { fwd -= def.accel * 0.55 * reverse * dt; if (fwd < -top * 0.35) fwd = -top * 0.35; }
    }
    if (handbrake) {
      fwd = Math.sign(fwd) * Math.max(0, Math.abs(fwd) - def.brake * 0.75 * dt);
    }
    // rolling drag and a little engine braking
    const drag = 0.55 + Math.abs(fwd) * 0.045;
    fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), drag * dt);
    // steering: faster lock at low speed, slower and wider at speed
    const speedK = Math.min(1, Math.abs(fwd) / 6);
    const steerMax = 0.62 * (1 - Math.min(0.7, Math.abs(fwd) / top) * 0.75);
    const yawRate = steer * steerMax * speedK * 3.4 * Math.sign(fwd >= -0.05 ? 1 : -1);
    car.yaw -= yawRate * dt * 1.0;
    // grip: the sideways slide dies on the tyres (a handbrake slide holds it)
    const gripK = handbrake ? def.grip * 0.22 : def.grip;
    lat *= Math.exp(-gripK * dt);
    if (handbrake && Math.abs(lat) < 0.3) {
      // the rear steps out: add a little slide as the wheel is locked
      lat += steer * Math.abs(fwd) * 0.9 * dt;
    }
    // the ground under the wheels
    const nfx = Math.sin(car.yaw), nfz = Math.cos(car.yaw);
    let nx = car.x + (nfx * fwd - nfz * lat) * dt;
    let nz = car.z + (nfz * fwd + nfx * lat) * dt;
    // buildings, props and the map edge stop it; the crash costs damage
    let hit = false;
    try {
      if (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.blocksAt) {
        if (NYCRolePlay.blocksAt(nx, nz, car.y, 1.55) || NYCRolePlay.blocksAt(nx + nfx * 1.6, nz + nfz * 1.6, car.y, 1.2)) hit = true;
      }
    } catch (_) {}
    // other cars
    if (!hit) {
      for (let i = 0; i < C.order.length; i++) {
        const o = C.cars[C.order[i]];
        if (!o || o === car) continue;
        const dx = o.x - nx, dz = o.z - nz;
        if (dx * dx + dz * dz < 2.2 * 2.2) { hit = true; break; }
      }
    }
    if (hit) {
      const impact = Math.abs(fwd);
      if (impact > 3.5) {
        car.dmg = Math.min(1, car.dmg + impact * 0.022);
        beep(90, 0.25, 0.07);
        if (car.dmg >= 0.92) { car.engineDead = true; car.engineOn = false; toast('THE ' + def.name + ' IS DONE · USE A REPAIR KIT'); }
      }
      fwd = -fwd * 0.22;
      lat *= -0.2;
      nx = car.x + (nfx * fwd) * dt * 0.5;
      nz = car.z + (nfz * fwd) * dt * 0.5;
    }
    car.x = nx; car.z = nz;
    car.y = carY(nx, nz) + 0.02;
    car.speed = fwd;
    car.vx = nfx * fwd - nfz * lat;
    car.vz = nfz * fwd + nfx * lat;
    car.steer = steer;
    car.latAcc = lat * (1 / Math.max(0.016, dt)) * 0.02 + Math.abs(yawRate) * Math.abs(fwd) * 0.12;
    car.accelNow = (fwd - before) / Math.max(0.016, dt);
    car.bounceT = (car.bounceT || 0) + dt;
    // fuel burns with the throttle; damage creeps as it is driven hard
    if (car.engineOn && throttle > 0.05) car.fuel = Math.max(0, car.fuel - (throttle * 0.0014 + Math.abs(fwd) * 0.0003) * dt);
    // the tyres squeal while the car slides
    const sliding = Math.abs(lat) > 2.2 && Math.abs(fwd) > 4;
    tyreSound(sliding);
    if (sliding && Math.random() < dt * 3) beep(1500, 0.12, 0.02);
    engineSound(car, dt);
    C.speedMph = Math.abs(fwd) / MPH;
    C.rpm = Math.min(1, Math.abs(fwd) / Math.max(1, top));
  }

  // ---- the HUD: speedometer, fuel, damage, radio ------------------------------
  function ensureHud() {
    if (C.hud) return;
    const el = document.createElement('div');
    el.id = 'rp-car-hud';
    el.innerHTML = `<div class="rc-speed"><b>0</b><span>MPH</span></div>
      <div class="rc-row"><span class="rc-name">—</span><span class="rc-radio">RADIO OFF</span></div>
      <div class="rc-bar"><i></i></div>
      <div class="rc-row"><span class="rc-fuel">FUEL —</span><span class="rc-keys">DUCK = HANDBRAKE</span></div>`;
    document.body.appendChild(el);
    const s = document.createElement('style');
    s.id = 'rp-car-css';
    s.textContent = `
    #rp-car-hud { position: fixed; right: calc(168px + env(safe-area-inset-right, 0px)); bottom: calc(84px + env(safe-area-inset-bottom, 0px));
      z-index: 24; display: none; flex-direction: column; gap: 3px; min-width: 172px; padding: 8px 10px; border-radius: 10px;
      background: rgba(16, 17, 20, 0.86); border: 1px solid rgba(245, 190, 80, 0.34); color: #ece6d8;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; pointer-events: none; }
    #rp-car-hud.on { display: flex; }
    .rc-speed { display: flex; align-items: baseline; gap: 5px; }
    .rc-speed b { font-size: 26px; font-weight: 800; letter-spacing: 0.5px; color: #f6c95a; line-height: 1; }
    .rc-speed span { font-size: 9px; letter-spacing: 1px; color: #9d9686; }
    .rc-row { display: flex; justify-content: space-between; gap: 8px; font-size: 9px; letter-spacing: 0.5px; color: #9d9686; }
    .rc-name { color: #ece6d8; font-weight: 800; }
    .rc-bar { height: 5px; border-radius: 3px; background: rgba(255,255,255,0.1); overflow: hidden; }
    .rc-bar i { display: block; height: 100%; width: 100%; background: linear-gradient(90deg, #9fe08a, #f6c95a); }
    .rc-bar.low i { background: #d33a3a; }
    #rp-car-hud .rc-radio { color: #9d9686; }`;
    document.head.appendChild(s);
    C.hud = el;
  }
  function renderHud() {
    ensureHud();
    const el = C.hud;
    if (!el) return;
    const car = C.inCar;
    el.classList.toggle('on', !!car);
    if (!car) return;
    const def = car.def || CAR_BY_ID[car.model] || CARS[0];
    if (!def) return;
    el.querySelector('.rc-speed b').textContent = Math.round(C.speedMph || 0);
    el.querySelector('.rc-name').textContent = (car.hotwire > 0 && C.hotwireCar === car) ? 'HOTWIRING…' : def.name;
    const fuel = Math.max(0, Math.min(1, car.fuel));
    const bar = el.querySelector('.rc-bar');
    bar.classList.toggle('low', fuel < 0.2 || car.dmg > 0.6);
    bar.querySelector('i').style.width = Math.round((car.engineDead ? 0 : fuel) * 100) + '%';
    el.querySelector('.rc-fuel').textContent = (car.engineDead ? 'ENGINE DEAD · REPAIR KIT' : ('FUEL ' + Math.round(fuel * 100) + '%' + (car.dmg > 0.25 ? ' · DMG ' + Math.round(car.dmg * 100) + '%' : '')));
    const list = radioTracks();
    const t = list[C.radioIdx];
    const title = t ? String((typeof t === 'string') ? t : (t.title || t.url || '')).replace(/^.*\//, '').replace(/\.(mp3|m4a|ogg)$/i, '') : '';
    el.querySelector('.rc-radio').textContent = C.radioOn ? ('♫ ' + title.slice(0, 16)) : (title ? 'RADIO OFF (R)' : 'NO RADIO');
    el.querySelector('.rc-keys').textContent = car.engineOn ? 'DUCK = HANDBRAKE' : (car.engineDead ? 'REPAIR KIT' : 'HOTWIRE');
  }

  // ---- the world: parked cars, containers, targets, server sync ----------------
  let worldMade = false, exitTargetIdx = -1, trunkIdx = -1, gloveIdx = -1, enterIdx = -1;
  function worldFrame() {
    if (typeof NYCRolePlay === 'undefined' || !NYCRolePlay.active() || typeof THREE === 'undefined') return;
    if (typeof mapWorldGroup === 'undefined' || !mapWorldGroup) return;
    if (!worldMade) {
      worldMade = true;
      buildParked();
      // the subway entrance at the train station: a ride to another stop
      const st = NYCRolePlay.state;
      if (st && st.station && typeof RPInv !== 'undefined' && RPInv.addTarget) {
        const yaw = st.station.yaw || 0;
        const ux = Math.sin(yaw), uz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
        const sx = st.station.x + rx * -1.7 + ux * 2.6, sz = st.station.z + rz * -1.7 + uz * 2.6;
        RPInv.addTarget(sx, sz, 'SUBWAY', function () { openSubway(); });
      }
    }
    // keep the ENTER labels/windows alive while she rides
    const car = C.inCar;
    if (car) {
      if (car.target) { car.target.x = car.x; car.target.z = car.z; car.target.label = 'EXIT ' + car.def.name; }
    }
  }
  function openSubway() {
    // subway fast travel: the station's stops along the city streets
    const st = (typeof NYCRolePlay !== 'undefined') ? NYCRolePlay.state : null;
    if (!st || !st.streets.length) return;
    const stops = [];
    for (let i = 0; i < st.streets.length && stops.length < 8; i++) {
      const s = st.streets[i];
      const pts = s.pts || [];
      if (pts.length < 2) continue;
      if (s.w < 7) continue;
      if (stops.length && Math.abs((i * 7) % 13) > 2) continue;
      const k = Math.floor(pts.length * 0.5);
      const x = pts[k][0], z = pts[k][1];
      if (typeof NYCRolePlay.blocksAt === 'function' && NYCRolePlay.blocksAt(x, z, 0, 2.0)) continue;
      const nm = (typeof NYCRolePlay.nearestStreetName === 'function') ? NYCRolePlay.nearestStreetName(x, z) : '';
      stops.push({ x: x, z: z, name: nm || ('STOP ' + (stops.length + 1)) });
    }
    if (!stops.length) { toast('THE SUBWAY IS CLOSED'); return; }
    const i = (C.subwayIdx = ((C.subwayIdx || 0) + 1) % stops.length);
    const dest = stops[i];
    toast('SUBWAY · ' + dest.name + ' · RIDING…');
    C.subwayT = 1.6;
    try {
      const g = (typeof mapWorldGroup !== 'undefined' && mapWorldGroup) ? mapWorldGroup : null;
      if (g && typeof head !== 'undefined' && head) { head.position.set(dest.x, carY(dest.x, dest.z) + 1.65, dest.z); }
      state.velX = 0; state.velY = 0; state.velZ = 0; state.grounded = true;
    } catch (_) {}
  }
  function bindServer() {
    if (typeof RPWorld === 'undefined' || C.ready) return;
    C.ready = true;
    RPWorld.on('car', onServerCar);
  }
  function onServerCar(d) {
    if (!d || typeof d !== 'object') return;
    const op = String(d.op || '');
    if (op === 'list') {
      const list = Array.isArray(d.cars) ? d.cars : [];
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (!s || !s.id || C.cars[s.id]) continue;
        const car = makeCarRecord(s);
        if (!car) continue;
        car.host = s.host || ''; car.owner = s.owner || '';
        if (addCarMesh(car)) { C.order.push(car.id); C.cars[car.id] = car; }
      }
      return;
    }
    if (op === 'spawn') {
      const s = d.car;
      if (!s || !s.id || C.cars[s.id]) return;
      const car = makeCarRecord(s);
      if (!car) return;
      car.host = s.host || ''; car.owner = s.owner || '';
      if (addCarMesh(car)) { C.order.push(car.id); C.cars[car.id] = car; }
      return;
    }
    if (op === 'gone') {
      const car = C.cars[String(d.id || '')];
      if (!car) return;
      if (C.inCar === car) exitCar();
      if (car.mesh && car.mesh.parent) car.mesh.parent.remove(car.mesh);
      if (car.target) { const t = RPInv.targets; const i = t.indexOf(car.target); if (i >= 0) t.splice(i, 1); }
      delete C.cars[car.id];
      const oi = C.order.indexOf(car.id);
      if (oi >= 0) C.order.splice(oi, 1);
      return;
    }
    if (op === 'pose') {
      const car = C.cars[String(d.id || '')];
      if (!car) return;
      if (d.locked !== undefined) car.locked = !!d.locked;
      if (typeof d.plate === 'string' && d.plate) car.plate = d.plate;
      if (C.inCar === car && !C.passenger) return; // I am the host of this one
      // ease other hosts' cars in to the new pose
      car.tx = +d.x || 0; car.ty = +d.y || 0; car.tz = +d.z || 0; car.tyaw = +d.yaw || 0;
      if (typeof d.fuel === 'number') car.fuel = d.fuel;
      if (typeof d.dmg === 'number') car.dmg = d.dmg;
      car.host = d.host || '';
      if (d.driver !== undefined) car.driver = d.driver || '';
      if (C.passenger && C.inCar === car && !d.driver) { exitCar(); return; }
      if (car.mesh) {
        const k = 0.35;
        car.x = THREE.MathUtils.lerp(car.x, car.tx, k);
        car.z = THREE.MathUtils.lerp(car.z, car.tz, k);
        car.y = THREE.MathUtils.lerp(car.y, car.ty, k);
        car.yaw = car.yaw + Math.atan2(Math.sin(car.tyaw - car.yaw), Math.cos(car.tyaw - car.yaw)) * k;
        syncCarVisual(car, 0.016);
      }
      return;
    }
  }

  // ---- frame hooks --------------------------------------------------------------
  function frame(dt) {
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') {
      if (C.hud && C.hud.classList.contains('on')) { C.hud.classList.remove('on'); }
      return;
    }
    bindServer();
    // the three gas stations: stand at the pump and pay $200 to fill the tank
    if (!C.gasInit && window.NYCRolePlay && NYCRolePlay.state && NYCRolePlay.state.gasStations) {
      const gs = NYCRolePlay.state.gasStations;
      if (gs && gs.length) {
        C.gasInit = true;
        for (let gi = 0; gi < gs.length; gi++) {
          const gb = gs[gi];
          if (!gb || !gb.door) continue;
          RPInv.addTarget(gb.door.x, gb.door.z, 'GAS · $200', function () {
            const car = C.inCar;
            if (!car) { toast('GET IN A CAR TO REFUEL'); return; }
            if (car.fuel >= 0.995) { toast('THE TANK IS FULL'); return; }
            if (RPInv.money() < 200) { toast('GAS COSTS $200'); return; }
            RPInv.spend(200);
            car.fuel = 1;
            toast('TANK FILLED · -$200');
            renderHud();
          });
        }
      }
    }
    worldFrame();
    const car = C.inCar;
    if (car) {
      if (!C.passenger) driveCar(car, dt);
      syncCarVisual(car, dt);
      // she rides in it: the camera sits at the cabin, the body follows the car
      if (typeof head !== 'undefined' && head) {
        const seatX = car.x - Math.sin(car.yaw) * 0.25, seatZ = car.z - Math.cos(car.yaw) * 0.25;
        head.position.set(seatX, car.y + (car.def && car.def.style === 'truck' ? 2.1 : 1.35), seatZ);
      }
      // the normal look controls turn her yaw: while driving those turns are
      // kept as an orbit offset around the car, so the camera can swing all the
      // way around to the nose, the sides and the tail (to check the wheels)
      // and still follows the car when it drives on
      if (C.lastSetYaw === undefined) C.lastSetYaw = state.yaw;
      let dyaw = state.yaw - C.lastSetYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      C.orbitYaw = (C.orbitYaw || 0) + dyaw;
      while (C.orbitYaw > Math.PI) C.orbitYaw -= Math.PI * 2;
      while (C.orbitYaw < -Math.PI) C.orbitYaw += Math.PI * 2;
      state.yaw = car.yaw + Math.PI + C.orbitYaw;
      state.bodyYaw = car.yaw + Math.PI;
      C.lastSetYaw = state.yaw;
      state.velX = 0; state.velY = 0; state.velZ = 0;
      state.grounded = true;
      state.isSliding = false;
      // the host sends the pose to everybody else at ~12 Hz
      C.lastPose += dt || 0;
      if (!C.passenger && online() && C.lastPose > 0.08) {
        C.lastPose = 0;
        send('car', { op: 'pose', id: car.id, x: car.x, y: car.y, z: car.z, yaw: car.yaw, fuel: car.fuel, dmg: car.dmg });
        car.host = (typeof SMNet !== 'undefined' && SMNet) ? SMNet.sessionId : '';
      }
      C.hudAcc = (C.hudAcc || 0) + (dt || 0.016);
      if (C.hudAcc > 0.12) { C.hudAcc = 0; renderHud(); }
      // riding the subway: the lights of the tunnel for a moment
      if (C.subwayT > 0) C.subwayT -= dt || 0.016;
      return;
    }
    // not driving: other hosts' cars drop in to their poses
    for (let i = 0; i < C.order.length; i++) {
      const c = C.cars[C.order[i]];
      if (!c || !c.mesh) continue;
      if (c.tx !== undefined) {
        const k = 1 - Math.exp(-9 * (dt || 0.016));
        c.x = THREE.MathUtils.lerp(c.x, c.tx, k);
        c.z = THREE.MathUtils.lerp(c.z, c.tz, k);
        c.y = THREE.MathUtils.lerp(c.y, c.ty, k);
        c.yaw += Math.atan2(Math.sin(c.tyaw - c.yaw), Math.cos(c.tyaw - c.yaw)) * k;
        const wm = c.mesh.userData.wheels;
        if (wm) for (let w = 0; w < wm.length; w++) wm[w].rotation.x -= 0.2;
        syncCarVisual(c, dt || 0.016);
      }
    }
    // ENTER target labels while she stands next to a car
    const near = nearestEnterable();
    if (near && near.car && near.car.target) {
      near.car.target.label = near.label;
    }
  }
  // runs after her own body is posed: she is inside the car, never standing in it
  function postFrame() {
    if (typeof playerCharacter === 'undefined' || !playerCharacter) return;
    // the car belongs to Role Play: in any other game mode she is on her own
    // feet, never left hidden inside a car that is no longer in the world
    const inRp = typeof state !== 'undefined' && state && state.activeMode === 'role-play';
    if (C.inCar && inRp) playerCharacter.visible = false;
  }

  // ---- keys ---------------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    const code = e.code || '';
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play' || !C.inCar) return;
    if (code === 'KeyR') { radioNext(); e.preventDefault(); }
    else if (code === 'KeyH') { horn(); e.preventDefault(); }
    else if (code === 'KeyE') { exitCar(); e.preventDefault(); }
  });

  // ---- boot ----------------------------------------------------------------------
  function boot() {
    if (typeof NYCRolePlay === 'undefined' || !NYCRolePlay.active()) return;
    bindServer();
  }
  // ---- the player's own cars (the phone's CARS app) ------------------------------
  function frontSpot(dist) {
    const hx = (typeof head !== 'undefined' && head) ? head.position.x : 0;
    const hz = (typeof head !== 'undefined' && head) ? head.position.z : 0;
    const yaw = (typeof state !== 'undefined' && state) ? (state.bodyYaw || state.yaw || 0) : 0;
    const d = dist || 3.4;
    const x = hx - Math.sin(yaw) * d, z = hz - Math.cos(yaw) * d;
    return { x: x, z: z, yaw: yaw + Math.PI };
  }
  // spawn any car model from the app: it is yours (owner), right in front of you
  function spawnOwnCar(modelId, colorHex) {
    const def = CAR_BY_ID[modelId] || CARS[0];
    if (!def) { toast('THE CARS ARE BEING REPLACED · NONE YET'); return null; }
    const p = frontSpot(3.6);
    const y = carY(p.x, p.z) + 0.02;
    const color = colorHex || def.colors[0];
    const plate = 'NY ' + (1000 + (Math.abs(hashStr(modelId + def.id + myKey())) % 9000));
    if (online()) {
      if (!send('car', { op: 'spawn', model: def.id, color: color, plate: plate, x: p.x, y: y, z: p.z, yaw: p.yaw })) {
        toast('CARS NEED THE ONLINE CITY');
        return null;
      }
      return { pending: true, model: def.id };
    }
    const id = 'm' + Date.now().toString(36) + (C.order.length + 1);
    const car = makeCarRecord({ id: id, model: def.id, x: p.x, y: y, z: p.z, yaw: p.yaw, color: color, plate: plate, owner: offlineKey(), locked: true });
    if (!addCarMesh(car)) return null;
    C.order.push(car.id);
    C.cars[car.id] = car;
    toast('YOUR ' + def.name + ' IS OUTSIDE');
    return car;
  }
  function offlineKey() { return 'local'; }
  function lockCar(car, locked) {
    if (!car) return;
    car.locked = locked;
    if (online()) send('car', { op: 'lock', id: car.id, locked: locked ? 1 : 0 });
    toast(locked ? 'LOCKED · ' + car.def.name : 'UNLOCKED · ' + car.def.name);
    beep(locked ? 620 : 480, 0.09, 0.05);
  }
  function callCar(car) {
    if (!car) return false;
    if (car.host && car.host !== ((typeof SMNet !== 'undefined' && SMNet) ? SMNet.sessionId : '')) { toast('SOMEONE IS DRIVING IT'); return false; }
    const p = frontSpot(4.2);
    const y = carY(p.x, p.z) + 0.02;
    car.x = p.x; car.y = y; car.z = p.z; car.yaw = p.yaw;
    if (car.mesh) syncCarVisual(car, 0.016);
    if (online()) send('car', { op: 'call', id: car.id, x: p.x, y: y, z: p.z, yaw: p.yaw });
    else send('car', { op: 'park', id: car.id, x: p.x, y: y, z: p.z, yaw: p.yaw, fuel: car.fuel, dmg: car.dmg });
    toast('YOUR ' + car.def.name + ' IS HERE');
    beep(520, 0.1, 0.05); setTimeout(() => beep(700, 0.12, 0.05), 120);
    return true;
  }
  function myCars() {
    const key = online() ? myKey() : offlineKey();
    const out = [];
    for (let i = 0; i < C.order.length; i++) {
      const c = C.cars[C.order[i]];
      if (c && c.owner === key && c.owner) out.push(c);
    }
    return out;
  }
  window.RPCars = {
    frame: frame, postFrame: postFrame,
    useKit: useKit,
    enter: enterCar, exit: exitCar, nearest: nearestEnterable,
    radio: radioToggle, horn: horn,
    models: CARS, classes: CLASS_NAMES,
    spawn: spawnOwnCar, lock: lockCar, call: callCar, mine: myCars,
    remove(car) { if (car && online()) send('car', { op: 'remove', id: car.id }); },
    state: C,
    onRolePlayStart(saved) {
      bindServer();
      if (online()) send('car', { op: 'list' });
      renderHud();
    },
    // Role Play has ended: step out of the car, silence its engine and radio and
    // show her body again (a car left "driven" would keep her hidden and mute
    // the next mode's own controls)
    onRolePlayEnd() {
      const car = C.inCar;
      if (car) {
        C.inCar = null;
        car.vx = 0; car.vz = 0; car.speed = 0; car.steer = 0; car.latAcc = 0; car.accelNow = 0;
        try { engineStop(); } catch (_) {}
        try { tyreSound(false); } catch (_) {}
      }
      if (C.radioOn) { try { C.radioAudio.pause(); } catch (_) {} C.radioOn = false; }
      if (C.hud) C.hud.classList.remove('on');
      if (typeof playerCharacter !== 'undefined' && playerCharacter) playerCharacter.visible = true;
    }
  };
})();
