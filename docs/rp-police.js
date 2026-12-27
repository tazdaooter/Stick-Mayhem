// ============================================================================
// ROLE PLAY — POLICE: the police station interior (two storeys, front desk,
// jail cells upstairs), the police / dispatch jobs at the front desk, the
// $6,000 per 5-minute shift pay, the police radio, dispatch shot alerts with
// the two-block red glow on the map, and the trap houses (3 houses marked on
// the map that sell Green Leaf and guns).
// ----------------------------------------------------------------------------
// The room is built in place behind one real building's door with the same
// interior kit, collision and streaming the halls and apartments use, from
// the same map materials — one merged mesh per material, so the GPU cost
// stays in the range of any other interior. Anything shared between players
// (radio calls, arrests, cells) goes over the existing RpWorld room channel;
// everything here also works offline on its own.
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const P = {
    picked: false, bld: null, traps: [], job: '', nextPay: 0,
    deskFor: null, panel: null, shotHook: false, lastShot: 0, lastRadio: 0,
    residueAt: 0, residueMap: {}, ownHook: false, botShotHook: false,
    hydRef: null, hydrants: null, dyn: null, dynAdded: false,
    cuffed: null, cuffedMap: {}, badge: 'POLICE'
  };
  window.RPPolice = P;

  function toast(t) { if (typeof window.showRpToast === 'function') window.showRpToast(String(t || '').slice(0, 46)); }
  // ---- small sounds on the game's own WebAudio context ------------------------
  function tone(freq, dur, type, gain, delay) {
    try {
      const ctx = (typeof ensureAudio === 'function') ? ensureAudio() : null;
      if (!ctx || !ctx.createOscillator) return;
      const t0 = ctx.currentTime + (delay || 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(gain || 0.06, t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (_) {}
  }
  function sJob() { tone(720, 0.08, 'triangle', 0.07); tone(1080, 0.1, 'triangle', 0.06, 0.08); }
  function sRadio() { tone(1480, 0.05, 'square', 0.035); tone(1180, 0.07, 'square', 0.03, 0.07); }
  function sPay() { tone(990, 0.08, 'triangle', 0.06); tone(1320, 0.12, 'triangle', 0.06, 0.09); }
  function sDeny() { tone(210, 0.16, 'sawtooth', 0.05); }

  // ---- the police station room: two storeys, front desk, cells upstairs ------
  // Same shell as makePlaceKit (in-place room behind the real door), but two
  // storeys tall: lobby + front desk on the ground floor, the stair flight up
  // the right wall and the cell block with three usable cells on the loft.
  function makeKit(bld, ctx) {
    const fit = ctx.fit, PAL = ctx.PAL, rgb = ctx.rgb, G = ctx.geos();
    const kit = ctx.newKit(), b = kit.b;
    const W = fit.W, D = fit.D, H = 2.66, HH = 5.06, T = 0.18, sh = fit.u || 0;
    kit.shift = sh;
    const wallC = rgb(0x93a1ad), trim = rgb(PAL.trim), tile = rgb(0x8c98a2), floorC = rgb(0x7a8792);
    const wood = rgb(PAL.woodMid), woodDark = rgb(PAL.woodDark), steel = rgb(PAL.steel), dark = rgb(PAL.dark);
    const white = rgb(PAL.white), navy = rgb(0x24406b), hl = rgb(0xf4e24e), paper = rgb(PAL.paper);
    const z0 = -0.12, z1 = D + T;
    // floor + ceiling slabs, textured floor and ceiling panel
    b.box(G.low, 0, -0.1, (z0 + z1) / 2, W + T * 2, 0.1, z1 - z0, 0, floorC);
    b.box(G.low, 0, HH, (z0 + z1) / 2, W + T * 2, 0.12, z1 - z0, 0, rgb(PAL.ceil));
    kit.tex.floor.uvFloor(-W / 2, z0, W / 2, D, 0.004, 1.6, [0.86, 0.9, 0.93]);
    kit.tex.ceil.uvFloor(-W / 2, z0, W / 2, z1, HH - 0.002, 2.0, [0.95, 0.95, 0.93], true);
    // the four outer walls, the street wall keeping the real 0.96 m doorway
    kit.wallSeg(-W / 2 + T / 2, 0, -W / 2 + T / 2, D, T, HH, wallC);
    kit.wallSeg(W / 2 - T / 2, 0, W / 2 - T / 2, D, T, HH, wallC);
    kit.wallSeg(-W / 2, D, W / 2, D, T, HH, wallC);
    kit.wallSeg(-W / 2, 0, W / 2, 0, T, HH, wallC, W / 2 + sh - 0.48, W / 2 + sh + 0.48, 2.2);
    for (const sd of [-1, 1]) b.box(G.low, sh + sd * 0.515, 0, 0, 0.07, 2.3, T + 0.06, 0, trim);
    b.box(G.low, sh, 2.2, 0, 1.16, 0.1, T + 0.06, 0, trim);
    kit.ceilings.push({ minX: -W / 2, maxX: W / 2, minZ: 0, maxZ: D, y: HH });
    kit.flats.push({ minX: -W / 2 + T, maxX: W / 2 - T, minZ: 0, maxZ: D - 4.6, y: 0 });
    kit.bounds = { minX: -W / 2 + T / 2, maxX: W / 2 - T / 2, minZ: -0.06, maxZ: D - T / 2 };
    kit.spawn = { x: 0.35, z: 1.5, yaw: Math.PI };
    const halfW = W / 2 - T;
    const ly = H, lz0 = D - 4.6;
    const sw = 1.4, sx0 = halfW - sw, sx1 = halfW;
    // ---- the loft: floor over the back of the room, stairs up the right wall
    b.box(G.low, 0, ly - 0.12, (lz0 + D - T) / 2, W - T * 2, 0.12, (D - T) - lz0, 0, floorC);
    kit.tex.floor.uvFloor(-halfW, lz0, halfW, D - T, ly + 0.004, 1.6, [0.9, 0.94, 0.97]);
    kit.flats.push({ minX: -halfW, maxX: halfW, minZ: lz0, maxZ: D - T, y: ly });
    kit.wallSeg(-halfW, lz0, sx0 - 0.05, lz0, 0.16, H, wallC);
    // railing across the open loft edge (the stair lane stays open)
    b.box(G.low, (-halfW + sx0) / 2, ly + 0.88, lz0, sx0 + halfW, 0.07, 0.07, 0, trim);
    for (let px = -halfW + 0.2; px < sx0; px += 0.7) b.box(G.pill, px, ly, lz0, 0.05, 0.9, 0.05, 0, trim);
    // stair flight
    const sz0 = lz0 - 2.5, sz1 = lz0, steps = 10;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const a0 = sz0 + (sz1 - sz0) * t0, a1 = sz0 + (sz1 - sz0) * t1;
      b.box(G.low, (sx0 + sx1) / 2, ly * t1 - 0.2, (a0 + a1) / 2, sw, 0.34, a1 - a0 + 0.05, 0, wood);
    }
    kit.ramps.push({ minX: sx0, maxX: sx1, minZ: sz0, maxZ: sz1, y0: 0, y1: ly });
    b.box(G.low, sx0 - 0.05, 0, (sz0 + sz1) / 2, 0.08, 1.0, sz1 - sz0, 0, trim);
    kit.colliders.push({ x: sx0 - 0.05, z: (sz0 + sz1) / 2, hw: 0.05, hd: (sz1 - sz0) / 2, yaw: 0 });
    // ---- ground floor: lobby, front desk with the highlighter marker --------
    const deskX = -halfW + 1.45, deskZ = Math.min(2.7, lz0 - 0.5);
    b.box(G.low, deskX, 0, deskZ, 2.5, 0.98, 0.66, 0, navy);
    b.box(G.low, deskX, 0.98, deskZ, 2.6, 0.08, 0.74, 0, woodDark);
    b.box(G.low, deskX, 0.3, deskZ + 0.34, 2.5, 0.5, 0.04, 0, rgb(0xb7c3cc));
    kit.colliders.push({ x: deskX, z: deskZ, hw: 1.3, hd: 0.38, yaw: 0 });
    kit.light(deskX, HH - 0.08, deskZ, 0.42);
    // the highlighter marker standing on the counter (bright yellow, glows)
    const hlX = deskX + 0.75, hlZ = deskZ - 0.05;
    b.box(G.low, hlX, 1.06, hlZ, 0.3, 0.12, 0.34, 0, hl);
    b.box(G.pill, hlX, 1.18, hlZ, 0.06, 0.16, 0.06, 0, hl);
    kit.light(hlX, 1.3, hlZ, 0.2);
    b.box(G.low, deskX - 0.1, 1.06, deskZ + 0.1, 0.62, 0.4, 0.06, 0, dark);
    b.box(G.low, deskX - 0.1, 1.12, deskZ + 0.07, 0.5, 0.24, 0.03, 0, rgb(0x9fd0ff));
    // a utility sink on the left wall by the door (wash gunshot residue off)
    b.box(G.low, -halfW + 0.28, 0, 1.35, 0.5, 0.86, 0.62, 0, steel);
    b.box(G.low, -halfW + 0.28, 0.86, 1.35, 0.55, 0.06, 0.68, 0, white);
    b.box(G.low, -halfW + 0.28, 0.92, 1.35, 0.4, 0.05, 0.5, 0, rgb(0x8e9aa2));
    b.box(G.pill, -halfW + 0.44, 0.92, 1.35, 0.045, 0.32, 0.045, 0, white);
    b.box(G.pill, -halfW + 0.33, 1.24, 1.35, 0.28, 0.045, 0.045, 0, white);
    kit.colliders.push({ x: -halfW + 0.28, z: 1.35, hw: 0.26, hd: 0.32, yaw: 0 });
    kit.wash = { x: -halfW + 1.0, z: 1.35 };
    // POLICE sign on the wall under the loft edge
    b.box(G.low, 0.4, 1.7, lz0 - 0.1, 2.2, 0.52, 0.06, 0, navy);
    b.box(G.low, 0.4, 1.86, lz0 - 0.14, 1.7, 0.2, 0.03, 0, white);
    // one bench on the right wall clear of the stairs, a bin by the desk
    {
      const bz = 1.15;
      b.box(G.box, halfW - 0.34, 0, bz, 0.56, 0.42, 0.9, 0, steel);
      b.box(G.low, halfW - 0.07, 0.42, bz, 0.08, 0.55, 0.9, 0, steel);
      kit.colliders.push({ x: halfW - 0.34, z: bz, hw: 0.3, hd: 0.47, yaw: 0 });
      b.box(G.pill, deskX + 1.55, 0, deskZ + 0.55, 0.36, 0.62, 0.36, 0, rgb(0x4a5560));
      kit.colliders.push({ x: deskX + 1.55, z: deskZ + 0.55, hw: 0.2, hd: 0.2, yaw: 0 });
    }
    kit.doors.push({ x: sh, z: 0, y: 0, yaw: 0, label: 'EXIT TO STREET', kind: 'exit' });
    // ---- upstairs: the cell block, three usable cells ------------------------
    const czFront = lz0 + 1.65, czBack = D - T - 0.04;
    const cw = (halfW * 2) / 3;
    const cellH = 2.3;
    for (let ci = 0; ci < 3; ci++) {
      const xL = -halfW + ci * cw, xR = xL + cw, cx = (xL + xR) / 2;
      // partition wall between the cells (both sides, 0.1 thick)
      if (ci > 0) {
        b.box(G.low, xL, ly, (czFront + czBack) / 2, 0.1, cellH, czBack - czFront, 0, wallC);
        kit.colliders.push({ x: xL, z: (czFront + czBack) / 2, hw: 0.05, hd: (czBack - czFront) / 2, yaw: 0 });
      }
      // back wall of the cells is the room's own back wall (already built)
      // cell front: two bar panels either side of a 1.3 m doorway, a steel
      // frame, the bars, and the open doorway you walk through to get in
      // the doorway sits against the right partition, lined up with the clear
      // walk strip beside the bunk (a centred door was blocked by the bunk
      // corner, which wedged her in the doorway on the way out)
      const gap0 = xR - 1.35, gap1 = xR - 0.05;
      for (const seg of [[xL, gap0], [gap1, xR]]) {
        const a = seg[0], bb = seg[1], w = bb - a;
        if (w < 0.08) continue;
        b.box(G.low, (a + bb) / 2, ly, czFront, w, 0.1, 0.08, 0, steel);
        b.box(G.low, (a + bb) / 2, ly + cellH - 0.1, czFront, w, 0.1, 0.08, 0, steel);
        for (let bx = a + 0.07; bx < bb - 0.03; bx += 0.16) {
          b.box(G.pill, bx, ly, czFront, 0.035, cellH, 0.035, 0, steel);
        }
        kit.colliders.push({ x: (a + bb) / 2, z: czFront, hw: w / 2, hd: 0.05, yaw: 0 });
      }
      // doorway frame posts
      b.box(G.pill, gap0, ly, czFront, 0.06, cellH, 0.06, 0, dark);
      b.box(G.pill, gap1, ly, czFront, 0.06, cellH, 0.06, 0, dark);
      b.box(G.low, (gap0 + gap1) / 2, ly + cellH - 0.06, czFront, 1.36, 0.1, 0.08, 0, dark);
      // inside: a bunk along the left wall and a toilet block at the back-left
      // corner, leaving a clear walk strip down the right of every cell
      const bunkLen = Math.max(1.2, Math.min(1.9, (czBack - czFront) - 0.9));
      const bzc = czFront + 0.55 + bunkLen / 2;
      b.box(G.low, xL + 0.4, ly, bzc, 0.8, 0.34, bunkLen, 0, woodDark);
      b.box(G.low, xL + 0.4, ly + 0.34, bzc, 0.74, 0.12, bunkLen - 0.06, 0, rgb(PAL.fabric[ci % PAL.fabric.length]));
      b.box(G.low, xL + 0.4, ly + 0.46, bzc - bunkLen / 2 + 0.25, 0.55, 0.1, 0.3, 0, paper);
      kit.colliders.push({ x: xL + 0.4, z: bzc, hw: 0.4, hd: bunkLen / 2, yaw: 0 });
      b.box(G.low, xL + 0.32, ly, czBack - 0.32, 0.42, 0.42, 0.46, 0, white);
      kit.colliders.push({ x: xL + 0.32, z: czBack - 0.32, hw: 0.21, hd: 0.23, yaw: 0 });
      b.box(G.low, cx, ly + 1.2, czBack - 0.03, 0.7, 0.5, 0.04, 0, rgb(0x28323c));
    }
    // the landing: a guard desk along the left and the lights
    b.box(G.low, -halfW + 0.55, ly, lz0 + 0.55, 0.9, 0.92, 0.55, 0, navy);
    b.box(G.low, -halfW + 0.55, ly + 0.92, lz0 + 0.55, 1.0, 0.07, 0.63, 0, woodDark);
    kit.colliders.push({ x: -halfW + 0.55, z: lz0 + 0.55, hw: 0.5, hd: 0.32, yaw: 0 });
    kit.light(0, HH - 0.07, lz0 + 2.6, 0.46);
    kit.light(0, HH - 0.07, lz0 + 0.9, 0.34);
    // keep the desk spot for the front-desk interaction target
    kit.deskX = deskX; kit.deskZ = deskZ;
    return kit;
  }

  // ---- the buildings wear their sign: a readable board over the door ---------
  function signTexture(text, bg, fg) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    const g = cv.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 256, 64);
    g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(4, 4, 248, 56);
    g.fillStyle = fg; g.font = 'bold 38px Arial, Helvetica, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 128, 34);
    const t = new THREE.CanvasTexture(cv);
    return t;
  }
  function addBuildingSign(bld, text, bg, fg) {
    if (!bld || !bld.door || bld.rpSign || typeof THREE === 'undefined') return;
    const parent = (typeof mapWorldGroup !== 'undefined' && mapWorldGroup) ? mapWorldGroup : (typeof scene !== 'undefined' ? scene : null);
    if (!parent) return;
    const d = bld.door;
    const g = new THREE.Group();
    const yaw = Math.atan2(d.nx, d.nz);
    const y = (typeof d.dg === 'number' ? d.dg : 0) + 2.85;
    const px = d.x + d.nx * 0.24, pz = d.z + d.nz * 0.24;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.68),
      new THREE.MeshBasicMaterial({ map: signTexture(text, bg, fg), side: THREE.DoubleSide }));
    board.position.set(px, y, pz);
    board.rotation.y = yaw;
    g.add(board);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.78, 0.08), new THREE.MeshLambertMaterial({ color: bg }));
    back.position.set(px - d.nx * 0.05, y, pz - d.nz * 0.05);
    back.rotation.y = yaw;
    g.add(back);
    // a coloured lamp bar over the board so it reads from down the block
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.2),
      new THREE.MeshBasicMaterial({ color: fg }));
    bar.position.set(px + d.nx * 0.06, y + 0.56, pz + d.nz * 0.06);
    bar.rotation.y = yaw;
    g.add(bar);
    g.name = 'rp-sign-' + text;
    parent.add(g);
    bld.rpSign = g;
  }

  // ---- pick the police station + the 3 trap houses once the map is built ----
  // A building whose nearest street is an overpass, a bridge ramp or a highway
  // exit is not a building anyone reads as a police station or a trap house:
  // only host them on a building that faces a real street
  const ODD_HOST = /PED\s*OPAS|PEDESTRIAN|OVERPASS|EXIT|RAMP|BRIDGE|TUNNEL|PLATFORM|SUBWAY|RAILROAD|RAIL\b|PARKING|GARAGE|SHED|TANK|PLAZA|EXPRESSWAY|HIGHWAY/i;
  function hostOk(b) {
    if (!b || !b.door || !b.door.gap || b.store >= 0 || b.noCollide || b.hiddenModel || b.modelBlock) return false;
    // a building a GLTF model covers has the model's own walls inside it (a
    // storefront row's bricks stand in the middle of the room): the station
    // and the trap houses need a clean prism building with a real interior
    if (b.modelHost || b.flatironHost || b.noVisual) return false;
    const nm = String(b.name || '').trim();
    if (!nm) return false;
    if (/HOSPITAL|MEDICAL/i.test(nm)) return false;
    return !ODD_HOST.test(nm);
  }
  function pick() {
    const R = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay) ? NYCRolePlay.state : null;
    if (!R || !R.ready || !R.buildings || !R.buildings.length) return;
    if (P.bld && R.policeStation === P.bld) return;
    const st = R.station || { x: 0, z: 0 };
    // the station is a proper mid-rise building (3 to 8 floors, 9 to 26 m) on a
    // real street, with a room big enough for the desk, cells and stairs
    function stationScore(b, minFl, maxH) {
      if (!hostOk(b)) return -1e9;
      const f = R.fitFor ? R.fitFor(b) : null;
      if (!f || f.W < 6.2 || f.D < 8.4) return -1e9;
      const fl = b.floors || 0, h = b.h || 0;
      if (fl < minFl || h > maxH) return -1e9;
      const d = Math.hypot(b.door.x - st.x, b.door.z - st.z);
      if (d > 280) return -1e9;
      return f.W * f.D * 10 - d * 0.2;
    }
    let best = null, bestScore = -1e9;
    let fallback = null, fallbackScore = -1e9;
    for (let i = 0; i < R.buildings.length; i++) {
      const b = R.buildings[i];
      const s0 = stationScore(b, 3, 26);
      if (s0 > bestScore) { bestScore = s0; best = b; }
      const s1 = stationScore(b, 2, 60);
      if (s1 > fallbackScore) { fallbackScore = s1; fallback = b; }
    }
    if (!best) best = fallback;
    if (!best) {
      for (let i = 0; i < R.buildings.length; i++) {
        const b = R.buildings[i];
        if (!hostOk(b)) continue;
        const f = R.fitFor ? R.fitFor(b) : null;
        if (!f || f.W < 6.2 || f.D < 8.4) continue;
        best = b; break;
      }
    }
    if (!best) return;
    P.bld = best; best.policeStation = true; R.policeStation = best;
    addBuildingSign(best, 'POLICE', '#1c46a8', '#ffffff');
    if (P.job) toast('POLICE STATION READY ON THE MAP');
    // trap houses: three real houses spread across the city; they carry the
    // gun shop stock (real gun prices) and a Green Leaf dealer at the door
    const anchors = [
      { x: st.x + 240, z: st.z - 200 },
      { x: st.x - 420, z: st.z + 260 },
      { x: st.x + 90, z: st.z + 480 }
    ];
    const traps = [];
    for (let a = 0; a < anchors.length; a++) {
      let tb = null, bd = 1e9, tbAny = null, bdAny = 1e9;
      for (let i = 0; i < R.buildings.length; i++) {
        const b = R.buildings[i];
        if (b === best || !hostOk(b)) continue;
        if (traps.indexOf(b) >= 0) continue;
        // the trap house needs a real room behind its door (it is a shop)
        if (R.fitFor && !R.fitFor(b)) continue;
        if (Math.hypot(b.door.x - best.door.x, b.door.z - best.door.z) < 110) continue;
        let far = true;
        for (let q = 0; q < traps.length; q++) if (Math.hypot(b.door.x - traps[q].door.x, b.door.z - traps[q].door.z) < 140) { far = false; break; }
        if (!far) continue;
        const d = Math.hypot(b.door.x - anchors[a].x, b.door.z - anchors[a].z);
        // a trap house is a low house, not a tower: prefer 1-3 floors up to 11 m
        if (d < bd && (b.floors || 9) <= 3 && (b.h || 99) <= 11) { bd = d; tb = b; }
        if (d < bdAny) { bdAny = d; tbAny = b; }
      }
      if (!tb) tb = tbAny;
      if (tb) {
        tb.store = 5;                 // gun shop kind: real guns at real prices
        tb.trapHouse = true;
        addBuildingSign(tb, 'TRAP HOUSE', '#1f5c33', '#f2f7e8');
        traps.push(tb);
      }
    }
    P.traps = traps; R.trapHouses = traps;
    for (let i = 0; i < traps.length; i++) {
      const d = traps[i].door;
      if (window.RPInv && RPInv.addTarget) {
        RPInv.addTarget(d.x + d.nx * 1.25, d.z + d.nz * 1.25, 'BUY GREEN LEAF · $60', buyLeaf);
        // the cups of lean sit on the wall a step along from the leaf dealer
        RPInv.addTarget(d.x + d.nx * 1.25 + d.nz * 1.15, d.z + d.nz * 1.25 - d.nx * 1.15, 'BUY CUP OF LEAN · $90', buyLean);
      }
    }
  }
  function buyLeaf() {
    if (!window.RPInv) return;
    if (RPInv.money() < 60) { toast('NOT ENOUGH CASH'); sDeny(); return; }
    const it = { uid: (RPInv.newUid ? RPInv.newUid('g') : ('g' + Date.now())), id: 'greenleaf', count: 1 };
    if (!RPInv.give(it)) { toast('NO ROOM IN THE BAG'); sDeny(); return; }
    RPInv.money(RPInv.money() - 60);
    toast('BOUGHT GREEN LEAF');
    if (typeof window.playPickupBlip === 'function') window.playPickupBlip(); else sPay();
  }
  function buyLean() {
    if (!window.RPInv) return;
    if (RPInv.money() < 90) { toast('NOT ENOUGH CASH'); sDeny(); return; }
    const it = { uid: (RPInv.newUid ? RPInv.newUid('l') : ('l' + Date.now())), id: 'lean', count: 1 };
    if (!RPInv.give(it)) { toast('NO ROOM IN THE BAG'); sDeny(); return; }
    RPInv.money(RPInv.money() - 90);
    toast('BOUGHT CUP OF LEAN');
    if (typeof window.playPickupBlip === 'function') window.playPickupBlip(); else sPay();
  }

  // ---- the front desk panel: start the police job or the dispatch job --------
  function ensurePanel() {
    if (P.panel) return P.panel;
    const css = document.createElement('style');
    css.id = 'rp-police-css';
    css.textContent = `
    #rp-police-panel { position: fixed; inset: 0; z-index: 272; display: none; align-items: center; justify-content: center;
      background: rgba(6, 7, 9, 0.6); font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    #rp-police-panel.open { display: flex; }
    #rp-police-panel .rpp-box { width: 260px; background: rgba(16, 17, 20, 0.97); border: 1px solid rgba(110, 160, 235, 0.4);
      border-radius: 10px; box-shadow: 0 18px 44px rgba(0, 0, 0, 0.6); padding: 12px; color: #ece6d8; }
    #rp-police-panel .rpp-title { font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: #8fb8f2; margin-bottom: 2px; }
    #rp-police-panel .rpp-sub { font-size: 9px; color: #9d9686; letter-spacing: 0.6px; margin-bottom: 10px; }
    #rp-police-panel .rpp-state { font-size: 10px; font-weight: 700; letter-spacing: 0.8px; color: #f6c95a; margin-bottom: 10px; }
    #rp-police-panel button { display: block; width: 100%; margin-bottom: 6px; border: 1px solid rgba(143, 184, 242, 0.4);
      background: rgba(30, 32, 38, 0.96); color: #dbe8fb; border-radius: 7px; font-size: 11px; font-weight: 800;
      letter-spacing: 0.8px; padding: 9px 8px; cursor: pointer; }
    #rp-police-panel button.sel { border-color: #9fe08a; color: #9fe08a; }
    #rp-police-panel button.x { border-color: rgba(255,255,255,0.16); color: #9d9686; margin-top: 4px; }`;
    document.head.appendChild(css);
    const el = document.createElement('div');
    el.id = 'rp-police-panel';
    el.innerHTML = `<div class="rpp-box" data-keep="1">
      <div class="rpp-title">NYPD FRONT DESK</div>
      <div class="rpp-sub">PICK YOUR SHIFT AT THE DESK</div>
      <div class="rpp-state" id="rpp-state"></div>
      <button data-act="police">POLICE · $6,000 / 5 MIN</button>
      <button data-act="dispatch">DISPATCH · CALL OUT SHOTS</button>
      <button data-act="off">OFF DUTY</button>
      <button data-act="close" class="x">CLOSE</button>
    </div>`;
    el.addEventListener('click', function (e) {
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!b && e.target !== el) return;
      const act = b ? b.getAttribute('data-act') : 'close';
      if (act === 'close') { el.classList.remove('open'); return; }
      startJob(act === 'off' ? '' : act);
    });
    document.body.appendChild(el);
    P.panel = el;
    return el;
  }
  function renderPanel() {
    const el = P.panel; if (!el) return;
    const st = $('rpp-state');
    if (st) st.textContent = P.job === 'police' ? 'ON SHIFT · POLICE · $6,000 EVERY 5 MIN'
      : P.job === 'dispatch' ? 'ON SHIFT · DISPATCH · SHOT ALERTS ON THE MAP' : 'OFF DUTY';
    const btns = el.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) {
      const a = btns[i].getAttribute('data-act');
      if (a === 'police' || a === 'dispatch') btns[i].classList.toggle('sel', P.job === a);
    }
  }
  function openDesk() {
    ensurePanel(); renderPanel();
    P.panel.classList.add('open');
    sJob();
  }
  function startJob(kind) {
    P.job = kind;
    P.nextPay = Date.now() + 300000;
    if (kind === 'police') toast('POLICE SHIFT STARTED · $6,000 / 5 MIN');
    else if (kind === 'dispatch') toast('DISPATCH SHIFT STARTED · WATCH THE MAP');
    else toast('OFF DUTY');
    if (kind === 'police' || kind === 'dispatch') { sJob(); sRadio(); } else sDeny();
    if (window.RPWorld && RPWorld.send) { try { RPWorld.send('police-job', { job: kind }); } catch (_) {} }
    renderPanel();
  }

  // ---- gunshots: dispatch sees a two-block red glow, police hear it on radio -
  // Every alert is drawn where the shot really happened: your own shot glows
  // where you stand, a bot's shot where the bot stands, and another player's
  // shot where their bullet came from (the room relays their police-shot
  // message with the shooter's position) — never at your own spot
  function shotAlert(x, z, nm) {
    if (!P.job) return;
    if (typeof x !== 'number' || typeof z !== 'number' || !isFinite(x) || !isFinite(z)) return;
    if (NYCRolePlay.dispatchGlow) NYCRolePlay.dispatchGlow(x, z, 10000);
    // the glow always moves to the newest shot; the toast and beep are kept
    // from machine-gunning the screen
    const now = Date.now();
    if (now - P.lastRadio < 700) return;
    P.lastRadio = now;
    toast((P.job === 'dispatch' ? 'SHOTS FIRED · ' : 'RADIO · SHOTS FIRED · ') + (nm || 'UNKNOWN STREET'));
    sRadio();
  }
  // a shot the local player fired: report it to the room with this player's
  // own position (every player does, on or off shift, so dispatch hears the
  // whole city) and alert yourself at your spot
  function ownShot() {
    const now = Date.now();
    if (now - P.lastShot < 350) return;
    P.lastShot = now;
    const hx = (typeof head !== 'undefined' && head) ? head.position.x : 0;
    const hz = (typeof head !== 'undefined' && head) ? head.position.z : 0;
    const nm = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.nearestStreetName) ? NYCRolePlay.nearestStreetName(hx, hz) : '';
    if (P.job) shotAlert(hx, hz, nm);
    if (window.RPWorld && RPWorld.send) { try { RPWorld.send('police-shot', { x: Math.round(hx), z: Math.round(hz), st: nm, t: now }); } catch (_) {} }
  }
  // another player's shot, relayed by the room with the shooter's position
  function heardShot(x, z, nm) {
    shotAlert(x, z, nm);
  }
  function hookShots() {
    if (P.shotHook || typeof window.playM4ShotSound !== 'function') return;
    P.shotHook = true;
    const orig = window.playM4ShotSound;
    window.playM4ShotSound = function (destIn) {
      // a placed output means someone else's shot (routed through their
      // position): the room's relay alerts it, never this receiver's spot
      if (!destIn) {
        try { P.residueAt = Date.now(); } catch (_) {}
        try { ownShot(); } catch (_) {}
      }
      return orig.apply(this, arguments);
    };
  }

  // ---- GSR: gunshot residue on her hands, GSR tests, washing it off ----------
  // Every shot you fire leaves residue on your hands for 8 real minutes. Water
  // washes it off: the kitchen sink in any apartment, the utility sink in the
  // police station lobby, or a fire hydrant on the street (NYC style). On
  // police shift, standing by another player and pressing ENTER runs a GSR
  // test on them: POSITIVE if they fired recently, NEGATIVE if not.
  const RESIDUE_MS = 480000;
  function residueOn(id) {
    if (!id) return Date.now() - P.residueAt < RESIDUE_MS;
    const t = P.residueMap[id] || 0;
    return Date.now() - t < RESIDUE_MS;
  }
  function hookOwnShots() {
    if (P.ownHook || typeof window.playBotShotSound !== 'function') return;
    P.ownHook = true;
    const ob = window.playBotShotSound;
    window.playBotShotSound = function (bot) {
      try {
        const id = bot && bot.userData && bot.userData.netId; if (id) P.residueMap[id] = Date.now();
        // a bot's shot is alerted where the bot stands, not where you stand
        if (bot && bot.position) {
          const bx = bot.position.x, bz = bot.position.z;
          const nm = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.nearestStreetName) ? NYCRolePlay.nearestStreetName(bx, bz) : '';
          shotAlert(bx, bz, nm);
        }
      } catch (_) {}
      return ob.apply(this, arguments);
    };
  }
  function splashSound() {
    try {
      const ctx = (typeof ensureAudio === 'function') ? ensureAudio() : null;
      if (!ctx || !ctx.createBufferSource) return;
      const len = Math.floor(ctx.sampleRate * 0.45);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.5;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.value = 0.09;
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      src.start();
    } catch (_) {}
  }
  function washHands() {
    const had = residueOn();
    P.residueAt = 0;
    for (const k in P.residueMap) delete P.residueMap[k];
    splashSound();
    toast(had ? 'RESIDUE WASHED OFF' : 'HANDS WASHED');
  }
  function gsrTest(ent) {
    let id = null, name = '';
    try {
      id = ent && ent.userData ? (ent.userData.netId || null) : null;
      name = (ent && ent.userData && ent.userData.name) ? String(ent.userData.name) : 'PLAYER';
    } catch (_) {}
    const pos = residueOn(id);
    toast('GSR TEST · ' + name + ' · ' + (pos ? 'POSITIVE' : 'NEGATIVE'));
    if (pos) { tone(1320, 0.09, 'square', 0.05); tone(880, 0.09, 'square', 0.045, 0.1); }
    else { tone(520, 0.12, 'triangle', 0.05); }
    if (window.RPWorld && RPWorld.send) { try { RPWorld.send('police-gsr', { id: id || '', pos: pos }); } catch (_) {} }
  }
  function otherEntities() {
    const out = [];
    try {
      if (typeof SMNet === 'undefined' || !SMNet || !SMNet.entities) return out;
      const ent = SMNet.entities;
      if (ent.forEach) ent.forEach(function (g) { if (g && g.position && !(g.userData && g.userData.isDead)) out.push(g); });
    } catch (_) {}
    return out;
  }
  function updateDynamicTarget() {
    if (!window.RPInv || !RPInv.targets) return;
    if (!P.dynAdded) {
      P.dynAdded = true;
      P.dyn = { x: 1e6, z: 1e6, label: '', open: null };
      RPInv.targets.push(P.dyn);
    }
    const dyn = P.dyn;
    dyn.x = 1e6; dyn.z = 1e6; dyn.label = ''; dyn.open = null;
    if (typeof head === 'undefined' || !head) return;
    const hx = head.position.x, hz = head.position.z;
    const R = NYCRolePlay.state;
    let bx = 0, bz = 0, best = -1, label = '', open = null;
    function consider(x, z, lim, lab, fn) {
      const d = Math.hypot(x - hx, z - hz);
      if (d < lim && (best < 0 || d < best)) { best = d; bx = x; bz = z; label = lab; open = fn; }
    }
    const I = R && R.interior;
    if (I && I.kit && I.kit.wash) {
      const lx = I.kit.wash.x, lz = I.kit.wash.z;
      const cs = I.cos || 1, sn = I.sin || 0;
      const wx = I.ox + lx * cs + lz * sn, wz = I.oz - lx * sn + lz * cs;
      consider(wx, wz, 2.2, 'WASH HANDS AT SINK', washHands);
    } else if (R && R.props) {
      if (P.hydRef !== R.props) {
        P.hydRef = R.props;
        P.hydrants = [];
        for (let i = 0; i < R.props.length; i++) {
          const p = R.props[i];
          if (p && p.r === 0.3) P.hydrants.push(p);
        }
      }
      const hy = P.hydrants || [];
      for (let i = 0; i < hy.length; i++) {
        const p = hy[i];
        if (Math.abs(p.x - hx) > 3 || Math.abs(p.z - hz) > 3) continue;
        consider(p.x, p.z, 2.0, 'WASH HANDS AT HYDRANT', washHands);
      }
    }
    if (P.job === 'police') {
      const ents = otherEntities();
      for (let i = 0; i < ents.length; i++) {
        const g = ents[i];
        const cuffedNow = isEntityCuffed(g);
        consider(g.position.x, g.position.z, 2.8, cuffedNow ? 'UNCUFF' : 'GSR TEST & CUFF', (function (ent) { return function () { arrestEntity(ent); }; })(g));
      }
    }
    // on police shift, cuffing takes the prompt over the GSR test on a suspect
    if (open) { dyn.x = bx; dyn.z = bz; dyn.label = label; dyn.open = open; }
  }

  // ---- arrest: handcuffs at any time for an on-shift officer -----------------
  // On police shift, standing by another player, ENTER cuffs them (a second
  // press uncuffs). The cuffed player is told over the room channel, sees a
  // CUFFED bar, cannot draw or fire a gun, and breaks free on their own after
  // 45 s if the officer walks off. Works on bots too.
  const CUFF_MS = 45000;
  function sessionIdNow() {
    try { return (typeof SMNet !== 'undefined' && SMNet && SMNet.sessionId) ? SMNet.sessionId : ''; } catch (_) { return ''; }
  }
  function cuffBar(on, text) {
    let el = document.getElementById('rp-cuffed-bar');
    if (!on) { if (el) el.style.display = 'none'; return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'rp-cuffed-bar';
      el.style.cssText = 'position:fixed;left:50%;top:calc(44px + env(safe-area-inset-top));transform:translateX(-50%);z-index:150;background:rgba(20,22,28,0.92);color:#f4e24e;border:1px solid rgba(244,226,78,0.5);border-radius:8px;padding:6px 12px;font:800 11px system-ui,sans-serif;letter-spacing:1px;pointer-events:none;';
      document.body.appendChild(el);
    }
    el.style.display = 'block';
    el.textContent = text || 'CUFFED · HANDS BEHIND YOUR BACK';
  }
  function cuffSound() { tone(2100, 0.035, 'square', 0.05); tone(1700, 0.05, 'square', 0.04, 0.06); }
  function refreshCuff() {
    if (P.cuffed && Date.now() > P.cuffed.until) {
      P.cuffed = null;
      cuffBar(false);
      toast('CUFFS OFF');
    }
  }
  function applyCuff(cuff, by, until) {
    if (cuff) {
      P.cuffed = { by: by || 'POLICE', until: until || (Date.now() + CUFF_MS) };
      cuffBar(true, 'CUFFED BY ' + P.cuffed.by + ' · HANDS BEHIND YOUR BACK');
      cuffSound();
    } else {
      P.cuffed = null;
      cuffBar(false);
      toast('CUFFS OFF');
      cuffSound();
    }
  }
  function isEntityCuffed(ent) {
    let id = '';
    try { id = ent && ent.userData ? (ent.userData.netId || '') : ''; } catch (_) {}
    if (!id) return false;
    const c = P.cuffedMap[id];
    if (!c) return false;
    if (Date.now() > c.until) { delete P.cuffedMap[id]; return false; }
    return true;
  }
  function arrestEntity(ent) {
    let id = '', name = 'PLAYER';
    try {
      id = ent && ent.userData ? (ent.userData.netId || '') : '';
      if (ent && ent.userData && ent.userData.name) name = String(ent.userData.name);
    } catch (_) {}
    if (!id) return;
    if (isEntityCuffed(ent)) {
      delete P.cuffedMap[id];
      toast('UNCUFFED · ' + name);
      cuffSound();
      if (window.RPWorld && RPWorld.send) { try { RPWorld.send('police-cuff', { id: id, cuff: false }); } catch (_) {} }
      return;
    }
    const pos = residueOn(id);
    const until = Date.now() + CUFF_MS;
    P.cuffedMap[id] = { until: until };
    toast('GSR ' + (pos ? 'POSITIVE' : 'NEGATIVE') + ' · CUFFED ' + name);
    if (pos) { tone(1320, 0.09, 'square', 0.05); tone(880, 0.09, 'square', 0.045, 0.1); }
    cuffSound();
    if (window.RPWorld && RPWorld.send) {
      try { RPWorld.send('police-cuff', { id: id, cuff: true, by: (P.badge || 'POLICE'), until: until }); } catch (_) {}
    }
  }
  function cuffEntity(ent) {
    let id = '', name = 'PLAYER';
    try {
      id = ent && ent.userData ? (ent.userData.netId || '') : '';
      if (ent && ent.userData && ent.userData.name) name = String(ent.userData.name);
    } catch (_) {}
    if (!id) return;
    if (isEntityCuffed(ent)) {
      delete P.cuffedMap[id];
      toast('UNCUFFED · ' + name);
      cuffSound();
      if (window.RPWorld && RPWorld.send) { try { RPWorld.send('police-cuff', { id: id, cuff: false }); } catch (_) {} }
      return;
    }
    const until = Date.now() + CUFF_MS;
    P.cuffedMap[id] = { until: until };
    toast('CUFFED & ARRESTED · ' + name);
    cuffSound();
    if (window.RPWorld && RPWorld.send) {
      try { RPWorld.send('police-cuff', { id: id, cuff: true, by: (P.badge || 'POLICE'), until: until }); } catch (_) {}
    }
  }

  // ---- the cuffed look: both hands held behind the back in steel cuffs ------
  // Called from inside the body driver (right after the arms are posed and
  // before the skinned body is synced), for her and for every online player.
  function isCuffedChar(d) {
    if (!d) return false;
    // cuffs only exist in Role Play: in any other mode nobody is cuffed
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') return false;
    const isMe = typeof playerCharacter !== 'undefined' && playerCharacter && d === playerCharacter.userData;
    if (isMe) return !!P.cuffed;
    const id = d && d.netId ? String(d.netId) : '';
    if (!id) return false;
    const c = P.cuffedMap[id];
    if (!c) return false;
    if (Date.now() > c.until) { delete P.cuffedMap[id]; return false; }
    return true;
  }
  function ensureCuffsMesh(d) {
    if (d.rpCuffs) return d.rpCuffs;
    if (typeof THREE === 'undefined') return null;
    const root = (d.bodyRig && d.bodyRig.parent) ? d.bodyRig.parent : null;
    if (!root) return null;
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: 0x9aa4ae });
    const dark = new THREE.MeshLambertMaterial({ color: 0x5a636c });
    const ringGeo = new THREE.TorusGeometry(0.062, 0.014, 6, 12);
    const r1 = new THREE.Mesh(ringGeo, mat), r2 = new THREE.Mesh(ringGeo, mat);
    r1.rotation.x = Math.PI / 2; r2.rotation.x = Math.PI / 2;
    r1.position.set(-0.07, 0, 0); r2.position.set(0.07, 0, 0);
    const link = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), dark);
    /* the short chain link between the two cuffs */
    g.add(r1); g.add(r2); g.add(link);
    g.position.set(0, 1.07, -0.175);
    g.visible = false;
    root.add(g);
    d.rpCuffs = g;
    return g;
  }
  function pose(d, dt) {
    if (!d || typeof THREE === 'undefined') return;
    // leaving Role Play clears the cuffs (bar hidden, arms return to normal)
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') {
      if (P.cuffed) { P.cuffed = null; try { cuffBar(false); } catch (_) {} }
    }
    if (!d.leftArm || !d.rightArm || !d.leftArm.rootPivot || !d.rightArm.rootPivot) return;
    const on = isCuffedChar(d);
    const rate = 1 - Math.exp(-12 * (dt || 0.016));
    d.rpCuffW = THREE.MathUtils.clamp((d.rpCuffW || 0) + (on ? 1 : -1) * rate, 0, 1);
    const w = d.rpCuffW;
    const cuffs = ensureCuffsMesh(d);
    if (cuffs) cuffs.visible = w > 0.3;
    if (w <= 0.002) return;
    // each arm: hangs down her side and turns in at the shoulder (the arm's own
    // long-axis twist), elbow folded so the forearms wrap behind her lower back
    // and the wrists meet at the cuffs — the back-view handcuff reference
    // (candidate K, tuned on her live: arms along the sides, hands at the small
    // of the back on the cuffs)
    const arms = [
      { a: d.rightArm, side: 1 },
      { a: d.leftArm, side: -1 }
    ];
    for (let i = 0; i < arms.length; i++) {
      const a = arms[i].a, side = arms[i].side;
      if (!a.rootPivot || !a.jointPivot) continue;
      a.rootPivot.rotation.x = THREE.MathUtils.lerp(a.rootPivot.rotation.x, 0.20, w);
      a.rootPivot.rotation.y = THREE.MathUtils.lerp(a.rootPivot.rotation.y, -1.20 * side, w);
      a.rootPivot.rotation.z = THREE.MathUtils.lerp(a.rootPivot.rotation.z, -0.10 * side, w);
      a.jointPivot.rotation.x = THREE.MathUtils.lerp(a.jointPivot.rotation.x, -0.55, w);
      a.jointPivot.rotation.y = THREE.MathUtils.lerp(a.jointPivot.rotation.y, 0, w);
      a.jointPivot.rotation.z = THREE.MathUtils.lerp(a.jointPivot.rotation.z, 0, w);
    }
  }

  // ---- saved state: the on-shift job comes back with the player on rejoin ---
  function onSaved(saved) {
    const j = (saved && typeof saved.job === 'string') ? saved.job : '';
    const job = (j === 'police' || j === 'dispatch') ? j : '';
    if (job === P.job) return;
    P.job = job;
    if (job) {
      P.nextPay = Date.now() + 300000;
      toast(job === 'police' ? 'BACK ON SHIFT · POLICE' : 'BACK ON SHIFT · DISPATCH');
    }
    if (P.panel) renderPanel();
  }

  // ---- frame: called every frame from animate() ------------------------------
  function frame() {
    if (typeof NYCRolePlay === 'undefined' || !NYCRolePlay.active()) return;
    hookShots();
    hookOwnShots();
    pick();
    refreshCuff();
    updateDynamicTarget();
    const R = NYCRolePlay.state;
    const I = R && R.interior;
    if (I && I.kind === 'police' && P.deskFor !== P.bld) {
      P.deskFor = P.bld;
      const kit = I.kit || {};
      const lx = (typeof kit.deskX === 'number') ? kit.deskX : 0;
      const lz = (typeof kit.deskZ === 'number') ? kit.deskZ : 2.4;
      const cs = I.cos || 1, sn = I.sin || 0;
      const wx = I.ox + lx * cs + lz * sn, wz = I.oz - lx * sn + lz * cs;
      if (window.RPInv && RPInv.addTarget) RPInv.addTarget(wx, wz, 'FRONT DESK', openDesk);
    }
    if (P.job === 'police') {
      const now = Date.now();
      if (now >= P.nextPay) {
        P.nextPay = now + 300000;
        if (window.RPInv && RPInv.earn) RPInv.earn(6000);
        toast('SHIFT PAY · +$6,000');
        sPay();
      }
    }
    // a cuffed player can't use anything: no firing, no inventory, no phone
    if (P.cuffed) {
      try { if (typeof state !== 'undefined' && state && state.isFiring && typeof stopFiringInput === 'function') stopFiringInput(); } catch (_) {}
      P.cuffTick = (P.cuffTick || 0) + 1;
      if (P.cuffTick % 8 === 1) {
        try { if (window.RP_PHONE && RP_PHONE.P && RP_PHONE.P.open) RP_PHONE.close(); } catch (_) {}
        try {
          var invEl = document.getElementById('rp-inv-root');
          if (invEl && invEl.style.display !== 'none' && invEl.style.visibility !== 'hidden' && invEl.classList.contains('open')) { RPInv.close(); }
        } catch (_) {}
        try {
          var shEl = document.getElementById('rp-shop-root');
          if (shEl && shEl.classList.contains('open') && window.RPShops && RPShops.close) RPShops.close();
        } catch (_) {}
      }
    }
    if (window.RPWorld && RPWorld.on) {
      if (!P.worldHooked) {
        P.worldHooked = true;
        try {
          RPWorld.on('police-shot', function (d) {
            if (!d || !P.job) return;
            // the shooter's own position, relayed by the room: the glow lands
            // on their street, not on the receiver's
            if (typeof d.x !== 'number' || typeof d.z !== 'number') return;
            heardShot(d.x, d.z, d.st);
          });
          RPWorld.on('police-cuff', function (d) {
            if (!d) return;
            if (d.id && d.id === sessionIdNow()) {
              applyCuff(!!d.cuff, d.by, d.until);
            } else if (d.id) {
              if (d.cuff) P.cuffedMap[d.id] = { until: d.until || (Date.now() + CUFF_MS) };
              else delete P.cuffedMap[d.id];
            }
          });
          RPWorld.on('rp-apply', function (d) { if (d && typeof d.job === 'string') onSaved({ job: d.job }); });
        } catch (_) {}
      }
    }
  }

  window.RPPolice = { makeKit: makeKit, frame: frame, P: P, openDesk: openDesk, startJob: startJob, onSaved: onSaved, pose: pose, heardShot: heardShot,
    // Role Play has ended: the police / dispatch desk panel closes with the city
    onRolePlayEnd() { if (P.panel) P.panel.classList.remove('open'); } };
})();
