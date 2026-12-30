// ============================================================================
// STICK MAYHEM — the character as a real rigged model
// ----------------------------------------------------------------------------
// Looks exactly like the in-game figure: capsule limbs whose spherical ends
// share the joints, the one sculpted torso shell, the ball head, the hands, the
// feet and her wrist watch. The difference is that every vertex is skinned to a
// bone skeleton (hips, three spine bones, neck, head, shoulders, elbows, wrists,
// hips, knees, ankles), so any animation clip, IK solver or exporter can drive
// it — one skinned mesh, one draw call.
//
//   const c = StickCharacter.build({ color: 0x3a3a3a });
//   scene.add(c.root);
//   c.pose({ armL: [-0.4, 0, 0.2], thighL: [0.6, 0, 0] });   // radians, XYZ
//   c.preset('run', t);                                     // t in seconds
// ============================================================================
(function (global) {
  'use strict';
  const THREE = global.THREE;
  if (!THREE) throw new Error('three is not loaded');

  const SPEC = {
    torsoRadius: 0.138, torsoLength: 0.50,
    headRadius: 0.205,
    armRadius: 0.072, armUpper: 0.28, armLower: 0.27,
    legRadius: 0.082, legUpper: 0.48, legLower: 0.46
  };

  // The bind pose: where every joint sits in the character's own space
  // (feet on the floor). These are the in-game numbers: the body rig stands at
  // 0.90, the torso at +0.34, the shoulders at +0.14 from the torso, and the
  // head at 0.82.
  const RIG_Y = 0.90;
  const TORSO_Y = RIG_Y + 0.34;
  const BIND = [
    // name        parent      x      y               z
    ['hips',      null,       0,     RIG_Y,          0],
    ['spine1',    'hips',     0,     RIG_Y + 0.15,   0],
    ['spine2',    'spine1',   0,     RIG_Y + 0.32,   0],
    ['chest',     'spine2',   0,     RIG_Y + 0.48,   0],
    ['neck',      'chest',    0,     RIG_Y + 0.66,   0],
    ['head',      'neck',     0,     RIG_Y + 0.82,   0],
    ['armL',      'chest',  -0.24,   RIG_Y + 0.48,   0],
    ['foreL',     'armL',   -0.24,   RIG_Y + 0.48 - SPEC.armUpper, 0],
    ['handL',     'foreL',  -0.24,   RIG_Y + 0.48 - SPEC.armUpper - SPEC.armLower, 0],
    // mitten hand: the curl bone inside the mitten and the thumb beside it
    ['mittL',     'handL',  -0.24,   RIG_Y + 0.48 - SPEC.armUpper - SPEC.armLower - 0.03, 0.008],
    ['thumbL',    'handL',  -0.20,   RIG_Y + 0.48 - SPEC.armUpper - SPEC.armLower, 0.035],
    ['armR',      'chest',   0.24,   RIG_Y + 0.48,   0],
    ['foreR',     'armR',    0.24,   RIG_Y + 0.48 - SPEC.armUpper, 0],
    ['handR',     'foreR',   0.24,   RIG_Y + 0.48 - SPEC.armUpper - SPEC.armLower, 0],
    ['mittR',     'handR',   0.24,   RIG_Y + 0.48 - SPEC.armUpper - SPEC.armLower - 0.03, 0.008],
    ['thumbR',    'handR',   0.20,   RIG_Y + 0.48 - SPEC.armUpper - SPEC.armLower, 0.035],
    ['thighL',    'hips',   -0.11,   RIG_Y + 0.02,   0],
    ['calfL',     'thighL', -0.11,   RIG_Y + 0.02 - SPEC.legUpper, 0],
    ['footL',     'calfL',  -0.11,   RIG_Y + 0.02 - SPEC.legUpper - SPEC.legLower, 0],
    // stump foot: the toe bone inside the front of the stump
    ['toeL',      'footL',  -0.11,   RIG_Y + 0.02 - SPEC.legUpper - SPEC.legLower, 0.10],
    ['thighR',    'hips',    0.11,   RIG_Y + 0.02,   0],
    ['calfR',     'thighR',  0.11,   RIG_Y + 0.02 - SPEC.legUpper, 0],
    ['footR',     'calfR',   0.11,   RIG_Y + 0.02 - SPEC.legUpper - SPEC.legLower, 0],
    ['toeR',      'footR',   0.11,   RIG_Y + 0.02 - SPEC.legUpper - SPEC.legLower, 0.10]
  ];

  // --------------------------------------------------------------- the parts
  // A capsule exactly like the game's segment: a cylinder with a sphere on
  // each end (so joints read as one continuous sculpted surface).
  function capsuleGeometry(radius, length, scale) {
    const parts = [];
    const len = Math.max(0.01, length);
    parts.push({ geo: new THREE.CylinderGeometry(radius, radius, len, 20, 1), y: 0 });
    parts.push({ geo: new THREE.SphereGeometry(radius, 20, 14), y: len * 0.5 });
    parts.push({ geo: new THREE.SphereGeometry(radius, 20, 14), y: -len * 0.5 });
    if (!scale) return parts;
    return parts.map((p) => p);
  }
  function sphereGeometry(radius, sx, sy, sz, seg) {
    return {
      geo: new THREE.SphereGeometry(radius, seg || 20, Math.max(8, Math.round((seg || 20) * 0.7))),
      scale: [sx || 1, sy || 1, sz || 1]
    };
  }

  // Intersect one geometry with a matrix and copy it into the skin buffers,
  // weighting every vertex to the bones `weights(worldPos)` returns.
  function collect(pile, geo, matrix, weights) {
    geo = geo.clone();
    geo.applyMatrix4(matrix);
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const idx = geo.index;
    const base = pile.positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      pile.positions.push(x, y, z);
      const nx = nrm ? nrm.getX(i) : 0, ny = nrm ? nrm.getY(i) : 1, nz = nrm ? nrm.getZ(i) : 0;
      pile.normals.push(nx, ny, nz);
      const w = weights ? weights(x, y, z) : [0, 0, 0, 0];
      let si = [0, 0, 0, 0], sw = [1, 0, 0, 0];
      if (Array.isArray(w[0])) {
        const sorted = w.slice().sort((a, b) => b[1] - a[1]).slice(0, 4);
        si = [sorted[0] ? sorted[0][0] : 0, sorted[1] ? sorted[1][0] : 0,
              sorted[2] ? sorted[2][0] : 0, sorted[3] ? sorted[3][0] : 0];
        sw = [sorted[0] ? sorted[0][1] : 1, sorted[1] ? sorted[1][1] : 0,
              sorted[2] ? sorted[2][1] : 0, sorted[3] ? sorted[3][1] : 0];
        const total = sw[0] + sw[1] + sw[2] + sw[3] || 1;
        sw = sw.map((v) => v / total);
      }
      pile.skinIndex.push(si[0], si[1], si[2], si[3]);
      pile.skinWeight.push(sw[0], sw[1], sw[2], sw[3]);
    }
    if (idx) {
      for (let i = 0; i < idx.count; i++) pile.indices.push(base + idx.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) pile.indices.push(base + i);
    }
    geo.dispose();
  }

  const m4 = (x, y, z, sx, sy, sz) => {
    const m = new THREE.Matrix4();
    m.makeScale(sx || 1, sy || 1, sz || 1);
    m.setPosition(x, y, z);
    return m;
  };

  // The sculpted torso shell from the game, sampled the same way (Catmull-Rom
  // profile, 64 rings, 32 sides).
  const TORSO_CONTROLS = [
    { y: -0.375, rx: 0.002, rz: 0.002 },
    { y: -0.340, rx: 0.075, rz: 0.070 },
    { y: -0.290, rx: 0.115, rz: 0.105 },
    { y: -0.220, rx: 0.132, rz: 0.120 },
    { y: -0.100, rx: 0.130, rz: 0.118 },
    { y:  0.020, rx: 0.129, rz: 0.118 },
    { y:  0.080, rx: 0.145, rz: 0.125 },
    { y:  0.115, rx: 0.215, rz: 0.145 },
    { y:  0.140, rx: 0.315, rz: 0.155 },
    { y:  0.170, rx: 0.305, rz: 0.153 },
    { y:  0.200, rx: 0.282, rz: 0.148 },
    { y:  0.225, rx: 0.230, rz: 0.135 },
    { y:  0.250, rx: 0.155, rz: 0.112 },
    { y:  0.275, rx: 0.108, rz: 0.098 },
    { y:  0.305, rx: 0.098, rz: 0.092 },
    { y:  0.335, rx: 0.078, rz: 0.076 },
    { y:  0.355, rx: 0.002, rz: 0.002 }
  ];
  function catmull(p0, p1, p2, p3, t) {
    return 0.5 * ((2 * p1) + (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  }
  function torsoShellGeometry() {
    const sampleCount = 72, radialSegments = 48;
    const minY = TORSO_CONTROLS[0].y;
    const maxY = TORSO_CONTROLS[TORSO_CONTROLS.length - 1].y;
    const positions = [], indices = [];
    for (let i = 0; i <= sampleCount; i++) {
      const y = minY + (maxY - minY) * (i / sampleCount);
      let j = 0;
      while (j < TORSO_CONTROLS.length - 2 && y > TORSO_CONTROLS[j + 1].y) j++;
      const c0 = TORSO_CONTROLS[Math.max(0, j - 1)];
      const c1 = TORSO_CONTROLS[j];
      const c2 = TORSO_CONTROLS[j + 1];
      const c3 = TORSO_CONTROLS[Math.min(TORSO_CONTROLS.length - 1, j + 2)];
      const t = (y - c1.y) / (c2.y - c1.y);
      const rx = Math.max(0.0015, catmull(c0.rx, c1.rx, c2.rx, c3.rx, t));
      const rz = Math.max(0.0015, catmull(c0.rz, c1.rz, c2.rz, c3.rz, t));
      for (let s = 0; s < radialSegments; s++) {
        const a = (s / radialSegments) * Math.PI * 2;
        positions.push(Math.cos(a) * rx, y + TORSO_Y, Math.sin(a) * rz);
      }
    }
    for (let k = 0; k < sampleCount; k++) {
      for (let s = 0; s < radialSegments; s++) {
        const s2 = (s + 1) % radialSegments;
        const a = k * radialSegments + s, b = k * radialSegments + s2;
        const c = (k + 1) * radialSegments + s, d = (k + 1) * radialSegments + s2;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // The woman curves: two smooth swells sculpted into the torso shell itself,
  // one on the chest (bust) and one on the back of the hips (seat). Each is a
  // pair of soft lobes either side of the centre line, so the surface stays one
  // continuous body instead of balls stuck on a cylinder.
  const CURVE = {
    bust: { y: TORSO_Y + 0.072, sigmaY: 0.078, theta: 0.50, sigmaA: 0.36, max: 0.095 },
    butt: { y: RIG_Y + 0.050, sigmaY: 0.080, theta: 0.50, sigmaA: 0.42, max: 0.088 }
  };
  // The displacement the curves give a point in character space (feet on the
  // floor, front +Z). The body sculpt and the clothes both use this same field,
  // so whatever she wears moves with her curves instead of clipping them.
  function curveOffset(x, y, z, curves, out) {
    out = out || [0, 0, 0];
    out[0] = 0; out[1] = 0; out[2] = 0;
    const clamp = (v) => (typeof v === 'number' && isFinite(v)) ? Math.max(0, Math.min(1, v)) : 0;
    const bust = curves ? clamp(curves.bust) : 0;
    const butt = curves ? clamp(curves.butt) : 0;
    if (!bust && !butt) return out;
    const r = Math.hypot(x, z);
    if (r < 1e-5) return out;
    // fade the push out on the pinched bottom/top poles of the shell
    const mask = Math.max(0, Math.min(1, (r - 0.02) / 0.04));
    if (mask <= 0) return out;
    const th = Math.abs(Math.atan2(x, z)); // 0 = front (+Z), PI = back
    const gauss = (t) => Math.exp(-t * t);
    let dr = 0, dy = 0;
    if (bust > 0) {
      const C = CURVE.bust;
      const gy = (y - C.y) / C.sigmaY;
      if (Math.abs(gy) < 3.2) {
        const lobe = gauss((th - C.theta) / C.sigmaA) + gauss((th + C.theta) / C.sigmaA);
        // the swell lifts a little as it grows, like a real chest
        const w = C.max * bust * lobe * gauss(gy);
        dr += w; dy += w * 0.14;
      }
    }
    if (butt > 0) {
      const C = CURVE.butt;
      const gy = (y - C.y) / C.sigmaY;
      if (Math.abs(gy) < 3.2) {
        const phi = Math.PI - th; // 0 = back (-Z)
        const lobe = gauss((phi - C.theta) / C.sigmaA) + gauss((phi + C.theta) / C.sigmaA);
        const w = C.max * butt * lobe * gauss(gy);
        dr += w; dy += w * 0.10;
      }
    }
    if (dr !== 0) {
      const d = dr * mask;
      out[0] = (x / r) * d;
      out[1] = dy * mask;
      out[2] = (z / r) * d;
    }
    return out;
  }

  // ------------------------------------------------------------------ builder
  function build(options) {
    const opts = options || {};
    const color = opts.color === undefined ? 0x3a3a3a : opts.color;

    // the bones, in the bind pose
    const bones = {};
    const list = [];
    const byName = {};
    BIND.forEach((entry, index) => {
      const [name, parent, x, y, z] = entry;
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(x, y, z);
      byName[name] = index;
      if (parent) {
        const p = BIND.find((b) => b[0] === parent);
        bone.position.x -= p[2];
        bone.position.y -= p[3];
        bone.position.z -= p[4];
        bones[parent].add(bone);
      }
      bones[name] = bone;
      list.push(bone);
    });
    // the bind pose world matrices, before anything moves a bone
    bones.hips.updateMatrixWorld(true);

    const pile = { positions: [], normals: [], indices: [], skinIndex: [], skinWeight: [] };
    const wTo = (boneName) => {
      const i = byName[boneName];
      return () => i;
    };
    const wIndex = (boneName) => {
      const i = byName[boneName];
      return () => [[i, 1]];
    };
    const rigid = (boneName) => {
      const i = byName[boneName];
      return () => i;
    };

    // pelvis: the slim horizontal capsule under the torso
    // (the pelvis and the torso shell below are one sculptable range: the
    // curves reshape both — the bust on the chest and the seat on the hips)
    const sculptStart = pile.positions.length / 3;
    collect(pile, new THREE.CylinderGeometry(0.09, 0.09, 0.12, 20, 1), m4(0, RIG_Y + 0.05, 0), rigid('hips'));
    collect(pile, new THREE.SphereGeometry(0.09, 20, 14), m4(-0.06, RIG_Y + 0.05, 0), rigid('hips'));
    collect(pile, new THREE.SphereGeometry(0.09, 20, 14), m4(0.06, RIG_Y + 0.05, 0), rigid('hips'));

    // torso shell: weighted across hips → spine1 → spine2 → chest by height
    const torsoWeights = (x, y) => {
      const iHips = byName.hips, iS1 = byName.spine1, iS2 = byName.spine2, iChest = byName.chest;
      const stops = [
        [RIG_Y, iHips],
        [RIG_Y + 0.15, iS1],
        [RIG_Y + 0.32, iS2],
        [RIG_Y + 0.48, iChest]
      ];
      if (y <= stops[0][0]) return [[stops[0][1], 1]];
      for (let k = 0; k < stops.length - 1; k++) {
        const a = stops[k], b = stops[k + 1];
        if (y <= b[0]) {
          const t = (y - a[0]) / (b[0] - a[0]);
          return [[a[1], 1 - t], [b[1], t]];
        }
      }
      return [[stops[stops.length - 1][1], 1]];
    };
    collect(pile, torsoShellGeometry(), new THREE.Matrix4(), torsoWeights);
    const sculptEnd = pile.positions.length / 3;

    // neck sleeve and head
    collect(pile, new THREE.CylinderGeometry(0.065, 0.065, 0.12, 20, 1), m4(0, RIG_Y + 0.61, 0), wIndex('neck'));
    collect(pile, new THREE.SphereGeometry(0.065, 20, 14), m4(0, RIG_Y + 0.61 + 0.06, 0), wIndex('neck'));
    collect(pile, new THREE.SphereGeometry(0.065, 20, 14), m4(0, RIG_Y + 0.61 - 0.06, 0), wIndex('neck'));
    collect(pile, new THREE.SphereGeometry(SPEC.headRadius, 28, 22), m4(0, RIG_Y + 0.82, 0), wIndex('head'));

    // arms: upper capsule, forearm capsule, hand (each one its own bone)
    [-1, 1].forEach((side) => {
      const suffix = side < 0 ? 'L' : 'R';
      const x = side * 0.24;
      const shoulderY = RIG_Y + 0.48;
      const elbowY = shoulderY - SPEC.armUpper;
      const wristY = elbowY - SPEC.armLower;
      const upper = capsuleGeometry(SPEC.armRadius, SPEC.armUpper);
      collect(pile, upper[0].geo, m4(x, shoulderY - SPEC.armUpper * 0.5, 0), wIndex('arm' + suffix));
      collect(pile, upper[1].geo, m4(x, shoulderY, 0), wIndex('arm' + suffix));
      collect(pile, upper[2].geo, m4(x, elbowY, 0), wIndex('arm' + suffix));
      const lower = capsuleGeometry(SPEC.armRadius, SPEC.armLower);
      collect(pile, lower[0].geo, m4(x, elbowY - SPEC.armLower * 0.5, 0), wIndex('fore' + suffix));
      collect(pile, lower[1].geo, m4(x, elbowY, 0), wIndex('fore' + suffix));
      collect(pile, lower[2].geo, m4(x, wristY, 0), wIndex('fore' + suffix));
      const hand = sphereGeometry(SPEC.armRadius, 0.98, 0.84, 1.12, 16);
      const wristY2 = wristY;
      // the mitten: its palm side stays on the wrist, its finger side follows
      // the curl bone, so the same mitten shape can close into a fist
      const mittWeights = (vx, vy) => {
        const iHand = byName['hand' + suffix];
        const iMitt = byName['mitt' + suffix];
        const t = Math.max(0, Math.min(1, (wristY2 - 0.02 - vy) / 0.07));
        return [[iHand, 1 - t], [iMitt, t]];
      };
      collect(pile, hand.geo, m4(x, wristY - SPEC.armRadius * 0.02, 0.008, hand.scale[0], hand.scale[1], hand.scale[2]), mittWeights);
      // the mitten's thumb: a small rounded nub on the inside of the hand
      const thumbGeo = new THREE.SphereGeometry(0.03, 14, 10);
      collect(pile, thumbGeo, m4(x - side * 0.045, wristY + 0.005, 0.045, 0.85, 1.1, 0.95), wIndex('thumb' + suffix));
    });

    // legs: thigh capsule, calf capsule, foot
    [-1, 1].forEach((side) => {
      const suffix = side < 0 ? 'L' : 'R';
      const x = side * 0.11;
      const hipY = RIG_Y + 0.02;
      const kneeY = hipY - SPEC.legUpper;
      const ankleY = kneeY - SPEC.legLower;
      const thigh = capsuleGeometry(SPEC.legRadius, SPEC.legUpper);
      collect(pile, thigh[0].geo, m4(x, hipY - SPEC.legUpper * 0.5, 0), wIndex('thigh' + suffix));
      collect(pile, thigh[1].geo, m4(x, hipY, 0), wIndex('thigh' + suffix));
      collect(pile, thigh[2].geo, m4(x, kneeY, 0), wIndex('thigh' + suffix));
      const calf = capsuleGeometry(SPEC.legRadius, SPEC.legLower);
      collect(pile, calf[0].geo, m4(x, kneeY - SPEC.legLower * 0.5, 0), wIndex('calf' + suffix));
      collect(pile, calf[1].geo, m4(x, kneeY, 0), wIndex('calf' + suffix));
      collect(pile, calf[2].geo, m4(x, ankleY, 0), wIndex('calf' + suffix));
      const foot = sphereGeometry(SPEC.legRadius * 1.03, 1.0, 0.72, 1.36, 16);
      // the stump: its heel side stays on the ankle, the front of the stump
      // follows the toe bone, so the foot rolls heel-to-toe when it lands
      const footWeights = (vx, vy, vz) => {
        const iFoot = byName['foot' + suffix];
        const iToe = byName['toe' + suffix];
        const t = Math.max(0, Math.min(1, (vz - 0.05) / 0.10));
        return [[iFoot, 1 - t], [iToe, t]];
      };
      collect(pile, foot.geo, m4(x, ankleY - SPEC.legRadius * 0.03, 0.06, foot.scale[0], foot.scale[1], foot.scale[2]), footWeights);
    });

    // ------------------------------------------------------- optional curves
    // The woman curves reshape the torso itself: the shell and the pelvis are
    // swelled outward by a smooth pair of lobes on the chest (bust) and on the
    // back of the hips (seat), so the figure stays one continuous sculpted
    // surface. Curves at 0 leave the body exactly as it was; setCurves()
    // reshapes it live.
    const basePositions = new Float32Array(pile.positions);
    let curveAmount = { bust: 0, butt: 0 };
    let curveWasActive = false;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pile.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pile.normals, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(pile.skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(pile.skinWeight, 4));
    geo.setIndex(pile.indices);
    geo.computeBoundingSphere();

    function setCurves(curves) {
      const c = curves || {};
      const clamp = (v) => Math.max(0, Math.min(1, (typeof v === 'number' && isFinite(v)) ? v : 0));
      curveAmount = { bust: clamp(c.bust), butt: clamp(c.butt) };
      const active = curveAmount.bust > 0 || curveAmount.butt > 0;
      const pos = geo.attributes.position.array;
      const off = [0, 0, 0];
      for (let v = sculptStart; v < sculptEnd; v++) {
        const i = v * 3;
        const bx = basePositions[i], by = basePositions[i + 1], bz = basePositions[i + 2];
        if (active) curveOffset(bx, by, bz, curveAmount, off);
        else { off[0] = 0; off[1] = 0; off[2] = 0; }
        pos[i] = bx + off[0];
        pos[i + 1] = by + off[1];
        pos[i + 2] = bz + off[2];
      }
      geo.attributes.position.needsUpdate = true;
      if (active || curveWasActive) {
        geo.computeVertexNormals();
        geo.attributes.normal.needsUpdate = true;
      }
      curveWasActive = active;
      geo.computeBoundingSphere();
    }
    setCurves(opts.curves);

    const material = new THREE.MeshLambertMaterial({ color });
    // three.js r128 only skins a mesh when the material asks for it
    material.skinning = true;
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = 'stick-body';
    mesh.frustumCulled = false;

    const root = new THREE.Group();
    root.name = 'stick-character';
    root.add(mesh);
    mesh.add(bones.hips);

    // the skeleton, with the bind matrices taken from the pose above
    const skeleton = new THREE.Skeleton(list);
    mesh.bind(skeleton);

    // her wrist watch on the left forearm (moves with the bone)
    const watch = new THREE.Group();
    watch.name = 'wrist-watch';
    const dark = new THREE.MeshLambertMaterial({ color: 0x11161c });
    const steel = new THREE.MeshLambertMaterial({ color: 0xb8c4d0 });
    const dial = new THREE.MeshLambertMaterial({ color: 0x0c1218 });
    const blue = new THREE.MeshLambertMaterial({ color: 0x2f8fd8 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.03, 20, 1, true), dark);
    band.material.side = THREE.DoubleSide;
    watch.add(band);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.012, 20), steel);
    face.rotation.z = Math.PI / 2;
    face.position.set(-0.088, 0, 0);
    watch.add(face);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.014, 20), dial);
    glass.rotation.z = Math.PI / 2;
    glass.position.set(-0.09, 0, 0);
    watch.add(glass);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 10), blue);
    crown.position.set(0, 0.02, 0.088);
    watch.add(crown);
    watch.position.set(0, -(SPEC.armLower - 0.02), 0);
    bones.foreL.add(watch);

    // ------------------------------------------------------------------ face
    // A simple cartoon face on the ball head (eyes, pupils, brows, mouth),
    // built as small meshes on the head bone so it turns with the head.
    const faceGroup = new THREE.Group();
    faceGroup.name = 'face';
    const faceWhite = new THREE.MeshBasicMaterial({ color: 0xf2ede2 });
    const faceDark = new THREE.MeshBasicMaterial({ color: 0x141414 });
    // the lips: the mouth wears the lip colour when one is given (a boy keeps
    // the plain dark line, a girl wears rose lips) — same rig, just the colour
    const lipsMat = new THREE.MeshBasicMaterial({
      color: opts.lips === undefined ? 0x141414 : opts.lips
    });
    const eyes = [];
    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.046, 16, 12), faceWhite);
      eye.position.set(side * 0.078, 0.045, 0.165);
      eye.scale.set(0.86, 1.05, 0.6);
      faceGroup.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), faceDark);
      pupil.position.set(side * 0.078, 0.042, 0.20);
      pupil.scale.set(1, 1.1, 0.5);
      faceGroup.add(pupil);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.014, 0.02), faceDark);
      brow.position.set(side * 0.08, 0.105, 0.178);
      brow.rotation.z = side * 0.18;
      faceGroup.add(brow);
      eyes.push(eye);
      eyes.push(pupil);
    });
    // the mouth: a dark slit that stretches open into a jaw drop,
    // with a tongue that shows once it opens (jaw(0..1))
    const mouthGroup = new THREE.Group();
    mouthGroup.name = 'mouth';
    mouthGroup.position.set(0, -0.062, 0.185);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, 0.02), lipsMat);
    mouthGroup.add(mouth);
    const tongueMat = new THREE.MeshBasicMaterial({ color: 0xc4565a });
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.03, 0.016), tongueMat);
    tongue.position.set(0, -0.012, -0.004);
    tongue.visible = false;
    mouthGroup.add(tongue);
    faceGroup.add(mouthGroup);
    bones.head.add(faceGroup);
    if (opts.face === false) faceGroup.visible = false;

    let blinkTimer = 2.5 + Math.random() * 2.5;
    let blinkLeft = 0;
    function setBlink(v) {
      const sy = Math.max(0.08, 1 - v * 0.92);
      eyes.forEach((e) => { e.scale.y = (e.geometry.parameters.radius > 0.03 ? 1.05 : 1.1) * sy; });
    }
    function blink() { blinkLeft = 0.11; }
    function jaw(amount) {
      const a = Math.max(0, Math.min(1, amount || 0));
      mouth.scale.set(1 + a * 0.1, 1 + a * 2.6, 1);
      mouth.position.y = -a * 0.02;
      tongue.visible = a > 0.15;
      if (a > 0.15) {
        tongue.scale.y = Math.min(1, (a - 0.15) / 0.5);
        tongue.position.y = -0.02 - a * 0.014;
      }
    }

    // ------------------------------------------------------------- the poses
    // Every bone is a plain quaternion; a pose is an XY Z (radians) per bone.
    const restQuats = new Map();
    list.forEach((b) => { restQuats.set(b, b.quaternion.clone()); });
    const euler = new THREE.Euler();
    const q = new THREE.Quaternion();

    function pose(angles) {
      list.forEach((b) => b.quaternion.copy(restQuats.get(b)));
      if (!angles) return;
      Object.keys(angles).forEach((name) => {
        const bone = bones[name];
        const a = angles[name];
        if (!bone || !a) return;
        euler.set(a[0] || 0, a[1] || 0, a[2] || 0, 'XYZ');
        q.setFromEuler(euler);
        bone.quaternion.copy(restQuats.get(bone)).multiply(q);
      });
    }

    // A few ready-made poses so it can be seen moving. `t` is seconds.
    const PRESETS = {
      idle(t) {
        const s = Math.sin(t * 1.7);
        pose({
          spine2: [0.02 + s * 0.012, 0, 0],
          chest: [0.02 + s * 0.01, 0, 0],
          head: [-0.04 - s * 0.01, 0, 0],
          armL: [0.05, 0, 0.12 + s * 0.02],
          armR: [0.05, 0, -0.12 - s * 0.02],
          foreL: [-0.14, 0, 0],
          foreR: [-0.14, 0, 0]
        });
        grip(0.15);
      },
      run(t) {
        const p = t * 11.0;
        const s = Math.sin(p), c = Math.cos(p);
        const lag = Math.sin(p - 0.9);
        pose({
          hips: [0.05, 0, 0],
          spine1: [0.06, 0, -s * 0.05],
          spine2: [0.06, 0, 0],
          chest: [0.05, s * 0.08, 0],
          head: [-0.12, -s * 0.05, 0],
          thighL: [s * 0.8, 0, 0],
          calfL: [Math.max(0.1, -lag * 0.95 + 0.5), 0, 0],
          thighR: [-s * 0.8, 0, 0],
          calfR: [Math.max(0.1, lag * 0.95 + 0.5), 0, 0],
          armL: [-s * 0.75, 0, 0.08],
          foreL: [1.1 + s * 0.2, 0, 0],
          armR: [s * 0.75, 0, -0.08],
          foreR: [1.1 - s * 0.2, 0, 0]
        });
        grip(0.55);
        // the stump rolls off the toes as the foot leaves the floor
        toeRoll('L', Math.max(0, -s) * 0.55);
        toeRoll('R', Math.max(0, s) * 0.55);
      },
      jump(t) {
        pose({
          hips: [0.12, 0, 0],
          spine1: [0.08, 0, 0],
          chest: [0.06, 0, 0],
          head: [-0.1, 0, 0],
          thighL: [-0.55, 0, 0],
          calfL: [1.15, 0, 0],
          thighR: [-0.9, 0, 0],
          calfR: [1.35, 0, 0],
          armL: [-1.15, 0, 0.3],
          foreL: [0.9, 0, 0],
          armR: [-0.95, 0, -0.3],
          foreR: [0.8, 0, 0]
        });
        grip(0.4);
        toeRoll(null, 0.3);
      },
      slide(t) {
        pose({
          hips: [0.1, 0, 0],
          spine1: [0.22, 0, 0],
          spine2: [0.12, 0, 0],
          chest: [0.08, 0, 0],
          head: [-0.3, 0, 0],
          thighL: [-1.0, 0, 0],
          calfL: [1.6, 0, 0],
          thighR: [-0.45, 0, 0.25],
          calfR: [1.9, 0, 0],
          armL: [-0.5, 0, 0.45],
          foreL: [0.7, 0, 0],
          armR: [-0.35, 0, -0.35],
          foreR: [0.55, 0, 0]
        });
        grip(0.3);
        toeRoll(null, -0.18);
      },
      aim(t) {
        pose({
          spine1: [0.04, 0, 0],
          chest: [0.03, 0, 0],
          head: [-0.04, 0, 0],
          armR: [-1.35, 0, -0.25],
          foreR: [0.35, 0, 0],
          armL: [-1.25, 0, 0.35],
          foreL: [1.2, 0, 0]
        });
        grip(1.0, 'R');
        grip(0.85, 'L');
      }
    };
    // The mitten closes: the curl bone folds the finger half of the mitten in
    // and the thumb comes across. The shape is still one mitten.
    function grip(amount, side) {
      const a = Math.max(0, Math.min(1, amount === undefined ? 1 : amount));
      const sides = side ? [side] : ['L', 'R'];
      sides.forEach((sfx) => {
        const mitt = bones['mitt' + sfx];
        const thumb = bones['thumb' + sfx];
        if (mitt) {
          euler.set(-a * 1.15, 0, 0, 'XYZ');
          mitt.quaternion.copy(restQuats.get(mitt)).multiply(q.setFromEuler(euler));
        }
        if (thumb) {
          euler.set(-a * 0.3, 0, (sfx === 'L' ? 1 : -1) * a * 0.75, 'XYZ');
          thumb.quaternion.copy(restQuats.get(thumb)).multiply(q.setFromEuler(euler));
        }
      });
    }
    // The stump foot rolls: the toe bone bends the front of the stump.
    function toeRoll(side, amount) {
      const a = amount || 0;
      ['L', 'R'].forEach((sfx) => {
        if (side && side !== sfx) return;
        const toe = bones['toe' + sfx];
        if (!toe) return;
        euler.set(a, 0, 0, 'XYZ');
        toe.quaternion.copy(restQuats.get(toe)).multiply(q.setFromEuler(euler));
      });
    }

    let presetName = 'idle';
    let presetTime = 0;
    function preset(name, t) {
      if (PRESETS[name]) {
        presetName = name;
        presetTime = t || 0;
        PRESETS[name](presetTime);
      }
    }
    function update(dt) {
      presetTime += dt;
      if (PRESETS[presetName]) PRESETS[presetName](presetTime);
      // a blink every few seconds, so the face is alive
      blinkTimer -= dt;
      if (blinkTimer <= 0) { blinkTimer = 2.5 + Math.random() * 2.8; blink(); }
      if (blinkLeft > 0) {
        blinkLeft = Math.max(0, blinkLeft - dt);
        setBlink(Math.sin((1 - blinkLeft / 0.11) * Math.PI));
      } else if (eyes.length) {
        setBlink(0);
      }
    }

    preset('idle', 0);

    return {
      root, mesh, skeleton, bones, list, material, watch, face: faceGroup, eyes,
      lipsMat, mouth,
      pose, preset, update, presets: Object.keys(PRESETS), grip, toeRoll, blink, jaw,
      setCurves, SPEC, BIND
    };
  }

  global.StickCharacter = { build, SPEC, BIND, curveOffset };
})(window);
