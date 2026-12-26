/* Stick Mayhem — Role Play: the real New York City Subway in the clay city.
 *
 * REAL SOURCES (researched before building, nothing invented):
 *  - MTA Subway Stations and Complexes, NY Open Data 5f5g-n3cz:
 *    stations used here — 116 St (6) 40.798629,-73.941617;
 *    125 St (4,5,6) 40.804138,-73.937594; 3 Av-138 St (6) 40.810476,-73.926138.
 *  - MTA Subway Entrances and Exits 2024, NY Open Data i9wp-a4ja:
 *    every stair and elevator below is at its real street point (lat/lon in
 *    STATIONS[].entrances), projected with the same real map transform the
 *    city uses (1 unit = 1 m, NYCRolePlay.gx/gz).
 *  - MTA / Wikipedia station and line facts:
 *    116 St: underground, 2 tracks, 2 side platforms, 6 local; express tracks
 *      pass underneath; western corners = downtown, eastern corners = uptown;
 *      no crossover.
 *    125 St: underground BI-LEVEL, 4 tracks (2 a level), 2 island platforms
 *      (uppermost = uptown, lower = downtown), 4/5/6; northern turnstile bank
 *      to the north corners + elevator at the NE corner, southern bank to the
 *      south corners. Locals open right, expresses open left.
 *    3 Av-138 St: underground, 3 tracks (centre track = weekday peak express),
 *      2 island platforms, 6 local, paid crossover via the mezzanine.
 *    IRT Pelham Line is underground through 3 Av-138 St (elevated begins at
 *      Whitlock Av, beyond the playable map).
 *  - 6 line station order for the strip maps / announcements (real):
 *      uptown to Pelham Bay Park and downtown to Brooklyn Bridge-City Hall.
 *  - Grand Central-42 St / 125 St / 116 St etc. are not renamed: the full
 *    real 6 list is used in the car strip maps, with the three modeled
 *    stations marked.
 *
 * APPROXIMATIONS (identified, never claimed as measured facts):
 *  - Tunnels are simplified shells around the real station alignment; the
 *    curved underground junction under the Harlem River is approximated with
 *    3D waypoints so the 6 local line runs from 116 St to 125 St to 3 Av-138
 *    St in the real order and under the real river. Station depths (about
 *    9 m below the local street, 125 St lower level 5.2 m below the upper)
 *    and stair widths are gameplay-scale approximations, not engineering
 *    surveys.
 *  - Trains are 8-car 6 local trains (R62A-inspired stainless cars; all the
 *    modeled stops open on the right, as the 6 local platforms do). They run
 *    continuously to hidden staging tails past the modeled section, turn
 *    around there and come back; that is where the rest of the real line is
 *    compressed. A train that stays aboard past 3 Av-138 St goes into the
 *    tail and returns downtown; the announcements keep the real next stops.
 *  - Voice: the device's own speech synthesis voice (original, no recorded
 *    MTA audio), gated to the physical listener — only inside this train
 *    for its onboard announcements, only inside this station for its PA.
 *    Chimes, turnstile clicks, doors and running gear are synthesized with
 *    the Web Audio API and spatialized with panners.
 *  - No collider here ever blocks a train: trains move on their own path
 *    code, and every collision below is checked only against the player.
 */
(function (global) {
  'use strict';
  const THREE = global.THREE;
  if (!THREE) return;
  const V3 = THREE.Vector3;

  // ---- real station + entrance data (MTA Open Data, see header) ----------
  const STATIONS = [
    {
      id: '116', name: '116 St', sign: '116 ST', bullets: ['6'],
      lat: 40.798629, lon: -73.941617, kind: 'side', borough: 'MANHATTAN',
      avenue: 'Lexington Av', street: 'E 116 St',
      entrances: [
        { lat: 40.7984748, lon: -73.9418872, type: 'Stair', side: 'south' },
        { lat: 40.798417, lon: -73.9416508, type: 'Stair', side: 'south' },
        { lat: 40.7988534, lon: -73.9416082, type: 'Stair', side: 'north' },
        { lat: 40.7987512, lon: -73.9414039, type: 'Stair', side: 'north' }
      ]
    },
    {
      id: '125', name: '125 St', sign: '125 ST', bullets: ['4', '5', '6'],
      lat: 40.804138, lon: -73.937594, kind: 'bilevel', borough: 'MANHATTAN',
      avenue: 'Lexington Av', street: 'E 125 St',
      entrances: [
        { lat: 40.8042618, lon: -73.9376559, type: 'Stair', side: 'south' },
        { lat: 40.8041772, lon: -73.9374408, type: 'Stair', side: 'south' },
        { lat: 40.8046136, lon: -73.9374016, type: 'Stair', side: 'north' },
        { lat: 40.8045377, lon: -73.9371809, type: 'Stair', side: 'north' },
        { lat: 40.8044243, lon: -73.9372301, type: 'Elevator', side: 'north' }
      ]
    },
    {
      id: '3av138', name: '3 Av-138 St', sign: '3 AV-138 ST', bullets: ['6'],
      lat: 40.810476, lon: -73.926138, kind: 'island3', borough: 'THE BRONX',
      avenue: 'Third Av', street: 'E 138 St',
      entrances: [
        { lat: 40.810712, lon: -73.92705, type: 'Stair', side: 'a' },
        { lat: 40.810638, lon: -73.926883, type: 'Stair', side: 'a' },
        { lat: 40.810837, lon: -73.9266204, type: 'Stair', side: 'b' },
        { lat: 40.810102, lon: -73.925641, type: 'Stair', side: 'a' },
        { lat: 40.81035, lon: -73.9254715, type: 'Stair', side: 'b' },
        { lat: 40.810019, lon: -73.925438, type: 'Stair', side: 'a' },
        { lat: 40.8102718, lon: -73.9252869, type: 'Stair', side: 'b' }
      ]
    }
  ];

  // the real 6 local list, downtown from 125 St to Brooklyn Bridge-City Hall
  const SIX_DOWN = ['125 St', '116 St', '110 St', '103 St', '96 St', '86 St', '77 St',
    '68 St-Hunter College', '59 St', '51 St', 'Grand Central-42 St', '33 St', '28 St',
    '23 St-Baruch College', '18 St', '14 St-Union Square', 'Astor Pl', 'Bleecker St',
    'Spring St', 'Canal St', 'Worth St', 'Brooklyn Bridge-City Hall'];
  // uptown from 116 St to Pelham Bay Park
  const SIX_UP = ['116 St', '125 St', '3 Av-138 St', 'Brook Av', 'Cypress Av',
    'E 143 St-St Mary\'s St', 'E 149 St', 'Longwood Av', 'Hunts Point Av', 'Whitlock Av',
    'Elder Av', 'Morrison Av-Soundview', 'St. Lawrence Av', 'Parkchester', 'Castle Hill Av',
    'Zerega Av', 'Westchester Sq-E Tremont Av', 'Middletown Rd', 'Buhre Av', 'Pelham Bay Park'];

  // audio / sign colours (MTA service colours: 6 local = Pelham green, 4/5/6 green)
  const GREEN = '#00933c';
  const S = {
    built: false, root: null, R: null, NY: null,
    stations: [], route: null, trains: [], chunks: [], groups: [],
    holes: [], floors: [], ramps: [], ceils: [], cols: [], entranceCols: [], corridors: [], corridorRoutes: [],
    signs: [], boards: [], stripMaps: [], entSigns: [],
    riding: null, playerInSub: false, time: 0, tick: 0, lastBoard: -1,
    hud: null, speech: { busy: false, scope: '', text: '', at: 0, cool: {} },
    audio: null, startS: 0, el: null, prompt: null, builtAt: 0,
    elevator: null, debug: { holes: 0, stations: 0, trains: 0, chunks: 0 }
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hexRgb(hex) {
    if (typeof hex === 'string') hex = parseInt(hex.replace('#', ''), 16);
    return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  }
  function P(lat, lon) {
    const ny = S.NY || global.NYCRolePlay;
    return { x: ny.gx(lon), z: ny.gz(lat) };
  }
  function norm2(x, z) { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; }
  function pthP(lat, lon) { return P(lat, lon); }

  // ---- 2D path with real station waypoints + smoothed corners ------------
  // Each waypoint: {x,z, yNB, latNB, ySB, latSB, halfW}
  function makeRoute(wps) {
    const dense = [];
    function pushP(x, z, a, b) {
      const n = norm2(b.x - a.x, b.z - a.z);
      const right = { x: -n.z, z: n.x };
      dense.push({
        x: x, z: z, tx: n.x, tz: n.z, rx: right.x, rz: right.z,
        yNB: a.tNB + (b.tNB - a.tNB) * a.k, latNB: a.lNB + (b.lNB - a.lNB) * a.k,
        ySB: a.tSB + (b.tSB - a.tSB) * a.k, latSB: a.lSB + (b.lSB - a.lSB) * a.k,
        halfW: a.hW + (b.hW - a.hW) * a.k
      });
    }
    function pack(p, k) {
      return { x: p.x, z: p.z, tNB: p.yNB, lNB: p.latNB, tSB: p.ySB, lSB: p.latSB, hW: p.halfW, k: k || 0 };
    }
    for (let i = 0; i < wps.length; i++) {
      const A = wps[i];
      const prev = wps[i - 1], next = wps[i + 1];
      if (!prev || !next) { dense.push(pack(A, 0)); continue; }
      // straight if collinear (station stretches stay straight for the platforms)
      const d0 = norm2(A.x - prev.x, A.z - prev.z), d1 = norm2(next.x - A.x, next.z - A.z);
      if (d0.x * d1.x + d0.z * d1.z > 0.9995) { dense.push(pack(A, 0)); continue; }
      const l0 = Math.hypot(A.x - prev.x, A.z - prev.z), l1 = Math.hypot(next.x - A.x, next.z - A.z);
      const r = Math.min(24, l0 * 0.3, l1 * 0.3);
      const m1 = { x: A.x - d0.x * r, z: A.z - d0.z * r };
      const m2 = { x: A.x + d1.x * r, z: A.z + d1.z * r };
      const pp = pack(prev, 0), pa = pack(A, 0), pn = pack(next, 0);
      // trim the previous straight at m1 (properties lerped toward A)
      const km = 1 - r / l0;
      dense.push({ x: m1.x, z: m1.z, tNB: lerp(pp.tNB, pa.tNB, km), lNB: lerp(pp.lNB, pa.lNB, km),
        tSB: lerp(pp.tSB, pa.tSB, km), lSB: lerp(pp.lSB, pa.lSB, km), hW: lerp(pp.hW, pa.hW, km) });
      const steps = 8;
      for (let s = 1; s < steps; s++) {
        const t = s / steps, mt = 1 - t;
        const x = mt * mt * m1.x + 2 * mt * t * A.x + t * t * m2.x;
        const z = mt * mt * m1.z + 2 * mt * t * A.z + t * t * m2.z;
        const k = t < 0.5 ? t * 2 * (1 - r / l0) : (1 - r / l1) + (t - 0.5) * 2 * (r / l1);
        dense.push({ x: x, z: z, tNB: lerp(pp.tNB, pa.tNB, k), lNB: lerp(pp.lNB, pa.lNB, k),
          tSB: lerp(pp.tSB, pa.tSB, k), lSB: lerp(pp.lSB, pa.lSB, k), hW: lerp(pp.hW, pa.hW, k) });
      }
      const km2 = r / l1;
      dense.push({ x: m2.x, z: m2.z, tNB: lerp(pa.tNB, pn.tNB, km2), lNB: lerp(pa.lNB, pn.lNB, km2),
        tSB: lerp(pa.tSB, pn.tSB, km2), lSB: lerp(pa.lSB, pn.lSB, km2), hW: lerp(pa.hW, pn.hW, km2) });
    }
    // resample at ~1 m, carrying the waypoint properties along
    const out = [];
    let sAcc = 0;
    for (let i = 0; i < dense.length - 1; i++) {
      const a = dense[i], b = dense[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      const n = Math.max(1, Math.round(l / 1.0));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const x = a.x + dx * t, z = a.z + dz * t;
        out.push({
          s: sAcc + l * t, x: x, z: z, tx: dx / l, tz: dz / l,
          rx: -dz / l, rz: dx / l,
          yNB: lerp(a.tNB, b.tNB, t), latNB: lerp(a.lNB, b.lNB, t),
          ySB: lerp(a.tSB, b.tSB, t), latSB: lerp(a.lSB, b.lSB, t),
          halfW: lerp(a.hW, b.hW, t)
        });
      }
      sAcc += l;
    }
    const last = dense[dense.length - 1];
    out.push({ s: sAcc, x: last.x, z: last.z, tx: out.length ? out[out.length - 1].tx : 0,
      tz: out.length ? out[out.length - 1].tz : 1, rx: out.length ? out[out.length - 1].rx : 1,
      rz: out.length ? out[out.length - 1].rz : 0, yNB: last.tNB, latNB: last.lNB,
      ySB: last.tSB, latSB: last.lSB, halfW: last.hW });
    out.total = sAcc;
    out.at = function (s) {
      if (s <= 0) return out[0];
      if (s >= sAcc) return out[out.length - 1];
      let lo = 0, hi = out.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (out[mid].s <= s) lo = mid; else hi = mid;
      }
      const a = out[lo], b = out[hi], t = (s - a.s) / ((b.s - a.s) || 1);
      return {
        s: s, x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t),
        tx: lerp(a.tx, b.tx, t), tz: lerp(a.tz, b.tz, t),
        rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t),
        yNB: lerp(a.yNB, b.yNB, t), latNB: lerp(a.latNB, b.latNB, t),
        ySB: lerp(a.ySB, b.ySB, t), latSB: lerp(a.latSB, b.latSB, t),
        halfW: lerp(a.halfW, b.halfW, t)
      };
    };
    return out;
  }

  // world transform of a point on a track (direction 'nb' or 'sb')
  function trackAt(route, s, dir) {
    const p = route.at(s);
    if (dir === 'sb') {
      // the southbound train runs in -s; its right side is -NB right
      return {
        x: p.x + p.rx * p.latSB, y: p.ySB, z: p.z + p.rz * p.latSB,
        fx: -p.tx, fz: -p.tz, yaw: Math.atan2(-p.tx, -p.tz), s: s, p: p
      };
    }
    return {
      x: p.x + p.rx * p.latNB, y: p.yNB, z: p.z + p.rz * p.latNB,
      fx: p.tx, fz: p.tz, yaw: Math.atan2(p.tx, p.tz), s: s, p: p
    };
  }

  // ---- canvas helpers ----------------------------------------------------
  function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    if (draw) draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return { cv: cv, ctx: ctx, tex: tex };
  }
  function bullet(ctx, x, y, r, letter, col) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = col || GREEN; ctx.fill();
    ctx.fillStyle = '#ffffff';
    let fs = Math.round(r * 1.32);
    if (letter.length > 1) fs = Math.round(r * 1.0);
    ctx.font = 'bold ' + fs + 'px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, x, y + (letter.length > 1 ? r * 0.05 : r * 0.07));
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function drawnSign(ctx, w, h, station, dir, sub) {
    // black enamel NYC subway sign: route bullet(s), direction text
    ctx.fillStyle = '#0b0d0e'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e8ebe6'; ctx.lineWidth = Math.max(3, w * 0.008);
    roundRect(ctx, w * 0.02, h * 0.04, w * 0.96, h * 0.92, h * 0.1); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const r = h * 0.145;
    let tx = w * 0.06;
    for (let i = 0; i < station.bullets.length; i++) {
      const bx = w * 0.06 + r + i * r * 2.25;
      bullet(ctx, bx, h * 0.34, r, station.bullets[i], GREEN);
      tx = bx + r + 10;
    }
    ctx.fillStyle = '#f4f6f2';
    let fs = Math.round(h * 0.24);
    ctx.font = 'bold ' + fs + 'px Arial, Helvetica, sans-serif';
    while (fs > 12 && ctx.measureText(station.sign).width > w - tx - 14) {
      fs -= 2; ctx.font = 'bold ' + fs + 'px Arial, Helvetica, sans-serif';
    }
    ctx.fillText(station.sign, tx, h * 0.34);
    ctx.font = 'bold ' + Math.round(h * 0.12) + 'px Arial, Helvetica, sans-serif';
    ctx.fillStyle = dir === 'up' ? '#8fd6a4' : '#9ec5e8';
    ctx.fillText(dir === 'up' ? 'Uptown & The Bronx' : 'Downtown & Brooklyn', w * 0.06, h * 0.62);
    if (sub) {
      ctx.fillStyle = '#c8ccc6';
      ctx.font = 'bold ' + Math.round(h * 0.095) + 'px Arial, Helvetica, sans-serif';
      ctx.fillText(sub, w * 0.06, h * 0.81);
    }
  }
  function entranceTex(st) {
    return canvasTex(512, 224, function (ctx, w, h) {
      ctx.fillStyle = '#0c0e0e'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dfe4dd'; ctx.lineWidth = 5;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      // station name in two lines if needed like the real street entrance boards
      ctx.fillStyle = '#f4f6f1'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      let fs = 54;
      const nm = st.sign + ' Station';
      ctx.font = 'bold ' + fs + 'px Arial, Helvetica, sans-serif';
      while (fs > 24 && ctx.measureText(nm).width > w - 210) {
        fs -= 2; ctx.font = 'bold ' + fs + 'px Arial, Helvetica, sans-serif';
      }
      ctx.fillText(nm, 26, 52);
      let bx = 260;
      if (st.bullets.length > 2) bx = 300;
      for (let i = 0; i < st.bullets.length; i++) {
        bullet(ctx, bx + i * 56, 52, 25, st.bullets[i], GREEN);
      }
      ctx.font = 'bold 24px Arial, Helvetica, sans-serif';
      ctx.fillStyle = '#cfd4cd';
      ctx.fillText(st.avenue + ' & ' + st.street, 26, 108);
      ctx.fillStyle = '#e7eb3e';
      ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
      ctx.fillText('Subway', 26, 154);
      ctx.fillStyle = '#c7ccc4';
      ctx.font = 'bold 19px Arial, Helvetica, sans-serif';
      if (st.id === '125') {
        ctx.fillText('Elevator at NE corner · 4 5 6 trains', 26, 192);
      } else if (st.id === '116') {
        ctx.fillText('Uptown: east side · Downtown: west side', 26, 192);
      } else {
        ctx.fillText('6 train · Third Av & E 138 St', 26, 192);
      }
    });
  }

  // ---- built static sign atlas (name mosaics, exits, directions) ----------
  let ATLAS = null;
  function signAtlas() {
    if (ATLAS) return ATLAS;
    const CW = 512, CH = 128, COLS = 2, ROWS = 8;
    const t = canvasTex(CW * COLS, CH * ROWS, function (ctx) {
      ctx.fillStyle = '#141414'; ctx.fillRect(0, 0, CW * COLS, CH * ROWS);
      function cell(i) {
        const c = i % COLS, r = Math.floor(i / COLS);
        return { x: c * CW, y: r * CH, w: CW, h: CH };
      }
      // 0..2: station name mosaics in IRT style (white tile, green trim, dark letters)
      for (let k = 0; k < 3; k++) {
        const st = STATIONS[k], a = cell(k);
        ctx.save();
        ctx.beginPath(); ctx.rect(a.x, a.y, a.w, a.h); ctx.clip();
        ctx.fillStyle = '#e8e6dc'; ctx.fillRect(a.x, a.y, a.w, a.h);
        for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 32; tx++) {
          ctx.fillStyle = ((tx + ty) % 2) ? '#efede4' : '#e2e0d4';
          ctx.fillRect(a.x + tx * 16 + 1, a.y + ty * 16 + 1, 14, 14);
        }
        ctx.strokeStyle = '#1f6a4a'; ctx.lineWidth = 8;
        ctx.strokeRect(a.x + 8, a.y + 8, a.w - 16, a.h - 16);
        ctx.fillStyle = '#1d3b32'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 46px Arial, Helvetica, sans-serif';
        ctx.fillText(st.id === '125' ? '125 Street' : (st.id === '3av138' ? '3 Av-138 St' : '116 Street'),
          a.x + a.w / 2, a.y + a.h * 0.46);
        let bx = a.x + a.w / 2 - (st.bullets.length - 1) * 22;
        for (let i = 0; i < st.bullets.length; i++) {
          bullet(ctx, bx + i * 44, a.y + a.h * 0.80, 17, st.bullets[i], GREEN);
        }
        ctx.restore();
      }
      // 3: EXIT red sign
      {
        const a = cell(3);
        ctx.fillStyle = '#b7262c'; ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.strokeRect(a.x + 7, a.y + 7, a.w - 14, a.h - 14);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 58px Arial, Helvetica, sans-serif';
        ctx.fillText('Exit', a.x + 34, a.y + a.h * 0.44);
        ctx.font = 'bold 36px Arial, Helvetica, sans-serif';
        ctx.fillText('EXIT', a.x + 230, a.y + a.h * 0.44);
        // arrow
        ctx.beginPath();
        ctx.moveTo(a.x + 390, a.y + 30); ctx.lineTo(a.x + 450, a.y + 64); ctx.lineTo(a.x + 390, a.y + 98);
        ctx.lineTo(a.x + 390, a.y + 78); ctx.lineTo(a.x + 340, a.y + 78); ctx.lineTo(a.x + 340, a.y + 50);
        ctx.lineTo(a.x + 390, a.y + 50); ctx.closePath(); ctx.fill();
      }
      // 4: uptown 6
      drawnSign(ctx, CW, CH, { bullets: ['6'], sign: 'Uptown & The Bronx' }, 'up', null);
      ctx.save(); ctx.translate(cell(4).x, cell(4).y); ctx.restore();
      // 5: downtown 6
      drawnSign(ctx, CW, CH, { bullets: ['6'], sign: 'Downtown & Brooklyn' }, 'down', null);
      // 6: uptown 4 5 6
      drawnSign(ctx, CW, CH, { bullets: ['4', '5', '6'], sign: 'Uptown & The Bronx' }, 'up', 'Lexington Av Express · Local');
      // 7: downtown 4 5 6
      drawnSign(ctx, CW, CH, { bullets: ['4', '5', '6'], sign: 'Downtown & Brooklyn' }, 'down', 'Lexington Av Express · Local');
      // 8: Pelham local
      {
        const a = cell(8);
        ctx.fillStyle = '#0b0d0e'; ctx.fillRect(a.x, a.y, a.w, a.h);
        bullet(ctx, a.x + 62, a.y + 64, 38, '6', GREEN);
        ctx.fillStyle = '#f4f6f2'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 40px Arial, Helvetica, sans-serif';
        ctx.fillText('Pelham Local', a.x + 120, a.y + 46);
        ctx.font = 'bold 22px Arial, Helvetica, sans-serif'; ctx.fillStyle = '#aeb6ae';
        ctx.fillText('6 train · all times', a.x + 122, a.y + 86);
      }
      // 9: Lexington Av Express
      {
        const a = cell(9);
        ctx.fillStyle = '#0b0d0e'; ctx.fillRect(a.x, a.y, a.w, a.h);
        let bx = a.x + 54;
        for (const b of ['4', '5']) { bullet(ctx, bx, a.y + 64, 36, b, GREEN); bx += 78; }
        ctx.fillStyle = '#f4f6f2'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 34px Arial, Helvetica, sans-serif';
        ctx.fillText('Lexington Av Express', a.x + 186, a.y + 46);
        ctx.font = 'bold 22px Arial, Helvetica, sans-serif'; ctx.fillStyle = '#aeb6ae';
        ctx.fillText('4 5 trains · rush hours', a.x + 188, a.y + 86);
      }
      // 10: Elevator / accessible
      {
        const a = cell(10);
        ctx.fillStyle = '#154a8a'; ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.fillStyle = '#fff'; ctx.fillRect(a.x + 28, a.y + 24, 80, 80);
        ctx.fillStyle = '#154a8a'; ctx.beginPath(); ctx.arc(a.x + 68, a.y + 48, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(a.x + 59, a.y + 62, 18, 26); ctx.fillRect(a.x + 40, a.y + 52, 14, 8);
        ctx.fillRect(a.x + 82, a.y + 52, 14, 8);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 40px Arial, Helvetica, sans-serif';
        ctx.fillText('Elevator', a.x + 132, a.y + 46);
        ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
        ctx.fillText('ADA accessible route', a.x + 134, a.y + 86);
      }
      // 11: Help Point
      {
        const a = cell(11);
        ctx.fillStyle = '#144f8c'; ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 38px Arial, Helvetica, sans-serif';
        ctx.fillText('NYC SUBWAY', a.x + a.w / 2, a.y + 40);
        ctx.font = 'bold 44px Arial, Helvetica, sans-serif';
        ctx.fillText('Help Point', a.x + a.w / 2, a.y + 90);
      }
      // 12: stand clear of closing doors
      {
        const a = cell(12);
        ctx.fillStyle = '#0b0d0e'; ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.fillStyle = '#f4d23c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 32px Arial, Helvetica, sans-serif';
        ctx.fillText('STAND CLEAR OF', a.x + a.w / 2, a.y + 44);
        ctx.fillText('THE CLOSING DOORS', a.x + a.w / 2, a.y + 84);
      }
      // 13: EXIT TO STREET with arrow
      {
        const a = cell(13);
        ctx.fillStyle = '#0b0d0e'; ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.fillStyle = '#f4f6f2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 40px Arial, Helvetica, sans-serif';
        ctx.fillText('To Street', a.x + a.w / 2, a.y + 48);
        ctx.fillStyle = '#f4d23c';
        ctx.beginPath();
        ctx.moveTo(a.x + 256 - 20, a.y + 92); ctx.lineTo(a.x + 256 - 20, a.y + 66);
        ctx.lineTo(a.x + 256 + 20, a.y + 66); ctx.lineTo(a.x + 256 + 20, a.y + 92);
        ctx.lineWidth = 8; ctx.strokeStyle = '#f4d23c'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(256 + a.x, a.y + 44); ctx.lineTo(256 + a.x + 24, a.y + 70);
        ctx.lineTo(256 + a.x - 24, a.y + 70); ctx.closePath(); ctx.fill();
      }
      // 14: Transfer
      {
        const a = cell(14);
        ctx.fillStyle = '#0b0d0e'; ctx.fillRect(a.x, a.y, a.w, a.h);
        let bx = a.x + 52;
        for (const b of ['4', '5']) { bullet(ctx, bx, a.y + 64, 34, b, GREEN); bx += 74; }
        ctx.fillStyle = '#f4f6f2'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 38px Arial, Helvetica, sans-serif';
        ctx.fillText('Transfer', a.x + 180, a.y + 46);
        ctx.font = 'bold 22px Arial, Helvetica, sans-serif'; ctx.fillStyle = '#aeb6ae';
        ctx.fillText('at 125 St to 4 5 trains', a.x + 182, a.y + 86);
      }
      // 15: No smoking / subway rules
      {
        const a = cell(15);
        ctx.fillStyle = '#e9ece7'; ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.strokeStyle = '#b7262c'; ctx.lineWidth = 10;
        ctx.beginPath(); ctx.arc(a.x + 72, a.y + 64, 34, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(a.x + 48, a.y + 40); ctx.lineTo(a.x + 96, a.y + 88); ctx.stroke();
        ctx.fillStyle = '#1c1e1d'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 38px Arial, Helvetica, sans-serif';
        ctx.fillText('No Smoking', a.x + 128, a.y + 48);
        ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
        ctx.fillText('NYC Subway rules apply', a.x + 130, a.y + 86);
      }
    });
    const mat = new THREE.MeshBasicMaterial({ map: t.tex, side: THREE.DoubleSide });
    ATLAS = { tex: t.tex, mat: mat, COLS: COLS, ROWS: ROWS };
    return ATLAS;
  }
  function atlasUV(i) {
    const a = signAtlas();
    const c = i % a.COLS, r = Math.floor(i / a.COLS);
    return [c / a.COLS, 1 - (r + 1) / a.ROWS, (c + 1) / a.COLS, 1 - r / a.ROWS];
  }

  // ---- builders (kit per station / tunnel chunk) --------------------------
  let K = null, G2 = null, NY = null;
  let B = null, T = null, UVB = null, GL = null;
  const HB = function () { return new S.NY.Build(); };
  function newKit() {
    return { B: HB(), T: HB(), F: HB(), G: HB(), SG: HB(), ES: HB() };
  }
  function useKit(k) { K = k; G2 = S.NY.geos(); }
  function col(hex) { return hexRgb(hex); }
  // Build.add scales the unit cube's ±0.5 vertices by (w,h,d), so add() with
  // real metre sizes gives an exact w×h×d box standing on yBase
  function Bx(w, h, d, x, yBase, z, yaw, c, b) {
    const B0 = (b || K.B);
    B0.add(G2.plain, x, yBase + h / 2, z, w, h, d, yaw || 0, c);
  }
  function plainBoxIn(b, w, h, d, x, yBase, z, yaw, c) {
    b.add(G2.plain, x, yBase + h / 2, z, w, h, d, yaw || 0, c);
  }
  function Bxl(w, h, d, x, yBase, z, yaw, c) {
    K.B.box(G2.low, x, yBase, z, w, h, d, yaw || 0, c);
  }
  // horizontal textured/coloured quad (uv in world metres / us)
  function hQuad(b, pts, c, us, uvs) {
    const S1 = us || 1.6;
    const ord = [0, 1, 2, 0, 2, 3];
    for (let k = 0; k < 6; k++) {
      const q = pts[ord[k]];
      b.p.push(q[0], q[1], q[2]);
      b.n.push(0, 1, 0);
      b.c.push(c[0], c[1], c[2]);
      if (uvs) b.u.push(uvs[ord[k]][0], uvs[ord[k]][1]);
      else b.u.push(q[0] / S1, q[2] / S1);
    }
    const base = b.v; b.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); b.v += 6;
  }
  function tQuadV(b, pts, n, c) {
    // vertical quad with explicit normal, colour, no uv
    const ord = [0, 1, 2, 0, 2, 3];
    for (let k = 0; k < 6; k++) {
      const q = pts[ord[k]];
      b.p.push(q[0], q[1], q[2]);
      b.n.push(n[0], n[1], n[2]);
      b.c.push(c[0], c[1], c[2]);
    }
    const base = b.v; b.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); b.v += 6;
  }
  function signQuad(b, cx, yBase, cz, w, h, yaw, cellIndex) {
    const uv = atlasUV(cellIndex);
    b.uvQuad(cx, yBase, cz, w, h, yaw, [1, 1, 1], uv[0], uv[1], uv[2], uv[3]);
  }
  function addBoxCol(x, z, fx, fz, hw, hl, y0, y1, tag) {
    S.cols.push({ x: x, z: z, fx: fx, fz: fz, rx: -fz, rz: fx, hw: hw, hl: hl, y0: y0, y1: y1, tag: tag || '' });
  }
  function addFloor(x, z, fx, fz, hw, hl, y, tag) {
    S.floors.push({ x: x, z: z, fx: fx, fz: fz, rx: -fz, rz: fx, hw: hw, hl: hl, y: y, tag: tag || '' });
  }
  function addRamp(x, z, fx, fz, hw, hl, yTop, yBot, tag) {
    S.ramps.push({ x: x, z: z, fx: fx, fz: fz, rx: -fz, rz: fx, hw: hw, hl: hl, yTop: yTop, yBot: yBot, tag: tag || '' });
  }
  function addCeil(x, z, fx, fz, hw, hl, y, tag) {
    S.ceils.push({ x: x, z: z, fx: fx, fz: fz, rx: -fz, rz: fx, hw: hw, hl: hl, y: y, tag: tag || '' });
  }
  function localIn(c, x, z) {
    const dx = x - c.x, dz = z - c.z;
    return { u: dx * c.fx + dz * c.fz, v: dx * c.rx + dz * c.rz };
  }
  function W(st, lat, along) {
    return { x: st.x + st.rx * lat + st.fx * along, z: st.z + st.rz * lat + st.fz * along };
  }

  // ---- sidewalk / land cutting (real entrance holes) ---------------------
  function inHole(x, z, padAlong, padAcross) {
    const pa = padAlong || 0, pv = (padAcross === undefined ? pa : padAcross);
    for (let i = 0; i < S.holes.length; i++) {
      const h = S.holes[i];
      if (x < h.ax0 - pv - pa || x > h.ax1 + pv + pa || z < h.az0 - pv - pa || z > h.az1 + pv + pa) continue;
      const dx = x - h.mx, dz = z - h.mz;
      const u = dx * h.dx + dz * h.dz;
      const v = dx * (-h.dz) + dz * h.dx;
      if (u >= h.u0 - pa && u <= h.u1 + pa && Math.abs(v) <= h.hw + pv) return true;
    }
    return false;
  }
  function skipHillCell(x, z) {
    for (let i = 0; i < S.holes.length; i++) {
      const h = S.holes[i];
      const dx = x - h.mx, dz = z - h.mz;
      const u = dx * h.dx + dz * h.dz;
      const v = dx * (-h.dz) + dz * h.dx;
      if (u >= h.u0 - 3.0 && u <= h.u1 + 3.0 && Math.abs(v) <= h.hw + 2.6) return true;
    }
    return false;
  }
  // the ground sheet (nyc-hills) drops whole 6 m cells around a stair mouth;
  // the concrete apron has to reach over every one of those cells in the hole's
  // own frame, or the bare base sheet shows through the sidewalk beside the stair
  function apronBounds(h) {
    let uMin = h.u0, uMax = h.u1, vMin = -h.hw, vMax = h.hw;
    const R = S.R, HG = (R && R.HG) || 6.0, x0 = (R && R.hX0) || 0;
    const cnt = (R && R.hCount) || 0, cw = cnt - 1, cellIn = R && R.cellIn;
    if (!cellIn || cnt < 2 || !(HG > 0)) return { uMin: uMin, uMax: uMax, vMin: vMin, vMax: vMax };
    const half = HG * 0.5;
    const i0 = Math.max(0, Math.floor((h.ax0 - 3.0 - half - x0) / HG));
    const i1 = Math.min(cw - 1, Math.ceil((h.ax1 + 3.0 + half - x0) / HG));
    const j0 = Math.max(0, Math.floor((h.az0 - 3.0 - half - x0) / HG));
    const j1 = Math.min(cw - 1, Math.ceil((h.az1 + 3.0 + half - x0) / HG));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (!cellIn[j * cw + i]) continue;
        const cx = x0 + (i + 0.5) * HG, cz = x0 + (j + 0.5) * HG;
        const dx = cx - h.mx, dz = cz - h.mz;
        const u = dx * h.dx + dz * h.dz;
        const v = dx * (-h.dz) + dz * h.dx;
        if (u < h.u0 - 3.0 || u > h.u1 + 3.0 || Math.abs(v) > h.hw + 2.6) continue;
        for (let c = 0; c < 4; c++) {
          const px = cx + ((c & 1) ? half : -half), pz = cz + ((c & 2) ? half : -half);
          const ex = px - h.mx, ez = pz - h.mz;
          const uu = ex * h.dx + ez * h.dz, vv = ex * (-h.dz) + ez * h.dx;
          if (uu < uMin) uMin = uu; if (uu > uMax) uMax = uu;
          if (vv < vMin) vMin = vv; if (vv > vMax) vMax = vv;
        }
      }
    }
    return { uMin: uMin - 0.12, uMax: uMax + 0.12, vMin: vMin - 0.12, vMax: vMax + 0.12 };
  }
  function landHoles() {
    const out = [];
    for (let i = 0; i < S.holes.length; i++) {
      const h = S.holes[i];
      const rx = -h.dz, rz = h.dx;
      const pts = [[h.u0, -h.hw], [h.u1, -h.hw], [h.u1, h.hw], [h.u0, h.hw]].map(function (q) {
        return [h.mx + h.dx * q[0] + rx * q[1], h.mz + h.dz * q[0] + rz * q[1]];
      });
      out.push(pts);
    }
    return out;
  }
  // keep a real street entrance point inside the sidewalk band of its street
  // (the hole is 2.9 m wide, the NYC sidewalk is 4.2 m wide)
  function clampEntranceToSidewalk(px, pz) {
    const R = S.R, streets = (R && R.streets) || [];
    let best = null, bd = 1e18;
    for (let si = 0; si < streets.length; si++) {
      const st = streets[si], pts = st.pts;
      for (let k = 1; k < pts.length; k++) {
        const ax = pts[k - 1][0], az = pts[k - 1][1], bx = pts[k][0], bz = pts[k][1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
        const qx = ax + dx * t, qz = az + dz * t;
        const d2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
        if (d2 < bd) {
          bd = d2;
          const l = Math.sqrt(l2);
          best = { qx: qx, qz: qz, ux: dx / l, uz: dz / l, w: st.w };
        }
      }
    }
    if (!best || bd > 25 * 25) return { x: px, z: pz };
    const nx = best.uz, nz = -best.ux;
    const d = (px - best.qx) * nx + (pz - best.qz) * nz;
    const side = d >= 0 ? 1 : -1, ad = Math.abs(d);
    const lo = best.w / 2 + 1.55, hi = best.w / 2 + 4.2 - 1.55;
    const nd = clamp(ad, lo, hi);
    if (Math.abs(nd - ad) < 0.02) return { x: px, z: pz };
    return { x: best.qx + nx * side * nd, z: best.qz + nz * side * nd };
  }
  // cut a ribbon quad exactly around the stair openings: the quad is split
  // along the opening's own edges (u = u0/u1, v = ±hw) and the piece inside is
  // dropped. A sample grid missed a 2.9 m opening inside a wide, long road quad
  // and left the asphalt lying over the stairs.
  function clipHolePoly(poly, h, nu, nv, lim) {
    const n = poly.length, out = [];
    if (!n) return out;
    function sd(p) {
      const dx = p[0] - h.mx, dz = p[2] - h.mz;
      return nu * (dx * h.dx + dz * h.dz) + nv * (dx * (-h.dz) + dz * h.dx) - lim;
    }
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      const dp = sd(p), dq = sd(q);
      if (dp >= 0) out.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
      }
    }
    return out;
  }
  function polyArea2(poly) {
    let a = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      a += poly[j][0] * poly[i][2] - poly[i][0] * poly[j][2];
    }
    return a;
  }
  function polyOverHole(poly, h) {
    let q = clipHolePoly(poly, h, 1, 0, h.u0);
    if (q.length < 3) return false;
    q = clipHolePoly(q, h, -1, 0, -h.u1);
    if (q.length < 3) return false;
    q = clipHolePoly(q, h, 0, 1, -h.hw);
    if (q.length < 3) return false;
    q = clipHolePoly(q, h, 0, -1, -h.hw);
    return q.length >= 3 && Math.abs(polyArea2(q)) > 1e-6;
  }
  function cutByHole(poly, h) {
    const res = [];
    const near = clipHolePoly(poly, h, -1, 0, -h.u0);      // u <= u0
    if (Math.abs(polyArea2(near)) > 1e-6) res.push(near);
    const right = clipHolePoly(poly, h, 1, 0, h.u0);       // u >= u0
    const mid = clipHolePoly(right, h, -1, 0, -h.u1);      // u0 <= u <= u1
    const far = clipHolePoly(right, h, 1, 0, h.u1);        // u >= u1
    if (Math.abs(polyArea2(far)) > 1e-6) res.push(far);
    if (mid.length >= 3) {
      const below = clipHolePoly(mid, h, 0, -1, h.hw);     // v <= -hw
      if (Math.abs(polyArea2(below)) > 1e-6) res.push(below);
      const inner = clipHolePoly(mid, h, 0, 1, -h.hw);     // v >= -hw
      const above = clipHolePoly(inner, h, 0, 1, h.hw);    // v >= hw
      if (Math.abs(polyArea2(above)) > 1e-6) res.push(above);
    }
    return res;
  }
  function cutQuadByHoles(a0, a1, b0, b1) {
    if (!S.holes.length) return null;
    let polys = [[a0, b0, b1, a1]];
    let touched = false;
    const x0 = Math.min(a0[0], a1[0], b0[0], b1[0]), x1 = Math.max(a0[0], a1[0], b0[0], b1[0]);
    const z0 = Math.min(a0[2], a1[2], b0[2], b1[2]), z1 = Math.max(a0[2], a1[2], b0[2], b1[2]);
    for (let hi = 0; hi < S.holes.length; hi++) {
      const h = S.holes[hi];
      if (x1 < h.ax0 || x0 > h.ax1 || z1 < h.az0 || z0 > h.az1) continue;
      let hit = false;
      const next = [];
      for (let k = 0; k < polys.length; k++) {
        const poly = polys[k];
        if (poly.length < 3 || !polyOverHole(poly, h)) { next.push(poly); continue; }
        hit = true;
        const parts = cutByHole(poly, h);
        for (let c = 0; c < parts.length; c++) next.push(parts[c]);
      }
      if (hit) { touched = true; polys = next; }
    }
    return touched ? polys : null;
  }
  function quadHitsHole(a0, a1, b0, b1) {
    if (!S.holes.length) return false;
    let x0 = Math.min(a0[0], a1[0], b0[0], b1[0]), x1 = Math.max(a0[0], a1[0], b0[0], b1[0]);
    let z0 = Math.min(a0[2], a1[2], b0[2], b1[2]), z1 = Math.max(a0[2], a1[2], b0[2], b1[2]);
    for (let i = 0; i < S.holes.length; i++) {
      const h = S.holes[i];
      if (x1 < h.ax0 - 0.1 || x0 > h.ax1 + 0.1 || z1 < h.az0 - 0.1 || z0 > h.az1 + 0.1) continue;
      // 5x5 samples across the quad: if any lies in the stair opening, cut it
      for (let s = 0; s <= 4; s++) {
        const u = s / 4;
        const ax = lerp(a0[0], a1[0], u), az = lerp(a0[2], a1[2], u);
        const bx = lerp(b0[0], b1[0], u), bz = lerp(b0[2], b1[2], u);
        for (let t = 0; t <= 4; t++) {
          const v = t / 4;
          const px = lerp(ax, bx, v), pz = lerp(az, bz, v);
          const dx = px - h.mx, dz = pz - h.mz;
          const lu = dx * h.dx + dz * h.dz, lv = dx * (-h.dz) + dz * h.dx;
          if (lu >= h.u0 && lu <= h.u1 && Math.abs(lv) <= h.hw) return true;
        }
      }
    }
    return false;
  }
  function subdivideForHoles(pts, holes) {
    if (!holes || !holes.length || !pts || pts.length < 2) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const ts = [];
      for (let hi = 0; hi < holes.length; hi++) {
        const h = holes[hi];
        // slab clip against the hole's AABB widened by the sidewalk reach, so
        // a centreline that only runs beside the opening is split too
        let t0 = 0, t1 = 1;
        const x0 = h.ax0 - 5.4, x1 = h.ax1 + 5.4, z0 = h.az0 - 5.4, z1 = h.az1 + 5.4;
        function cp(p0, q0) {
          if (Math.abs(p0) < 1e-9) return q0 >= 0;
          const r = q0 / p0;
          if (p0 < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
          else { if (r < t0) return false; if (r < t1) t1 = r; }
          return true;
        }
        if (!cp(-dx, a[0] - x0) || !cp(dx, x1 - a[0]) || !cp(-dz, a[1] - z0) || !cp(dz, z1 - a[1])) continue;
        if (t1 <= 0 || t0 >= 1 || t1 - t0 < 1e-4) continue;
        t0 = Math.max(0, t0); t1 = Math.min(1, t1);
        ts.push(t0, t1);
        const steps = Math.ceil((t1 - t0) * len / 1.0);
        for (let k = 1; k < steps; k++) ts.push(t0 + (t1 - t0) * k / steps);
      }
      if (!ts.length) { out.push(b); continue; }
      ts.sort(function (p, q) { return p - q; });
      let last = 0;
      for (let k = 0; k < ts.length; k++) {
        if (ts[k] > last + 1e-4) { out.push([a[0] + dx * ts[k], a[1] + dz * ts[k]]); last = ts[k]; }
      }
      out.push(b);
    }
    return out;
  }

  // real station frames + entrance plan directions, computed before the city
  function computeStationFrames() {
    const p116 = P(STATIONS[0].lat, STATIONS[0].lon);
    const p125 = P(STATIONS[1].lat, STATIONS[1].lon);
    const p138 = P(STATIONS[2].lat, STATIONS[2].lon);
    const dirAv = norm2(p125.x - p116.x, p125.z - p116.z);
    // south of 3 Av-138 the line approaches along E 138 St from the west
    const dir138 = norm2(0.982, -0.189);
    const frames = [
      { x: p116.x, z: p116.z, fx: dirAv.x, fz: dirAv.z },
      { x: p125.x, z: p125.z, fx: dirAv.x, fz: dirAv.z },
      { x: p138.x, z: p138.z, fx: dir138.x, fz: dir138.z }
    ];
    frames.forEach(function (f) { f.rx = -f.fz; f.rz = f.fx; });
    return frames;
  }
  function startBuild(R) {
    S.R = R; S.NY = global.NYCRolePlay; NY = S.NY;
    S.holes = []; S.stations = []; S.floors = []; S.ramps = []; S.ceils = []; S.cols = []; S.entranceCols = []; S.corridors = []; S.corridorRoutes = [];
    S.built = false;
    const frames = computeStationFrames();
    // store the station local frames for the city press and for the holes
    S.frames = frames;
    for (let si = 0; si < STATIONS.length; si++) {
      const st = STATIONS[si], fr = frames[si];
      const ent = [];
      let run = 0, drop = 9.0, n = 0;
      if (st.kind === 'side') { drop = 9.0; n = Math.ceil(drop / 0.185); run = n * 0.29; }
      else { drop = 4.2; n = Math.ceil(drop / 0.185); run = n * 0.29; }
      const planLen = 1.0 + run;
      // hall along estimate for bilevel/138
      let mouthAlongSum = 0, mCount = 0;
      const pre = st.entrances.map(function (e) {
        const p0 = P(e.lat, e.lon);
        const p = clampEntranceToSidewalk(p0.x, p0.z);
        const dx = p.x - fr.x, dz = p.z - fr.z;
        const along = dx * fr.fx + dz * fr.fz;
        const lat = dx * fr.rx + dz * fr.rz;
        if (e.type === 'Stair') { mouthAlongSum += along; mCount++; }
        return { e: e, x: p.x, z: p.z, along: along, lat: lat };
      });
      if (mCount) run = run;
      const hallAlong = mCount ? mouthAlongSum / mCount : 0;
      // target lateral/along for each stair
      for (let ei = 0; ei < pre.length; ei++) {
        const q = pre[ei];
        if (q.e.type !== 'Stair') {
          ent.push({ x: q.x, z: q.z, along: q.along, lat: q.lat, type: q.e.type, hole: -1 });
          continue;
        }
        let targetLat, targetAlong, signAlong;
        if (st.kind === 'side') {
          targetLat = q.lat >= 0 ? 5.05 : -5.05;
          signAlong = q.along >= 0 ? 1 : -1;
          const dLat = targetLat - q.lat;
          const alongComp = Math.sqrt(Math.max(1, planLen * planLen - dLat * dLat));
          targetAlong = q.along + signAlong * alongComp;
        } else {
          targetLat = (q.lat >= 0 ? 1 : -1) * 5.6;
          const dLat = targetLat - q.lat;
          const alongComp = Math.sqrt(Math.max(1, planLen * planLen - dLat * dLat));
          const toward = (hallAlong - q.along);
          targetAlong = q.along + (toward >= 0 ? 1 : -1) * Math.min(Math.abs(toward), alongComp);
          if (Math.abs(targetAlong - q.along) < alongComp * 0.4) {
            targetAlong = q.along + (toward >= 0 ? 1 : -1) * alongComp * 0.6;
          }
        }
        const tx = fr.x + fr.rx * targetLat + fr.fx * targetAlong;
        const tz = fr.z + fr.rz * targetLat + fr.fz * targetAlong;
        const pd = norm2(tx - q.x, tz - q.z);
        // the hole in the sidewalk: the stair opening from the mouth onward
        const h = {
          stId: st.id, idx: ei, mx: q.x, mz: q.z, dx: pd.x, dz: pd.z,
          u0: -0.25, u1: 5.25, hw: 1.45,
          tx: tx, tz: tz, topY: 0, botY: 0, stairN: n, stairRun: run, planLen: planLen
        };
        // AABB for the ribbon/hill lookups
        const rx = -pd.z, rz = pd.x;
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const u of [h.u0, h.u1]) for (const v of [-h.hw, h.hw]) {
          const cx = h.mx + pd.x * u + rx * v, cz = h.mz + pd.z * u + rz * v;
          if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
          if (cz < z0) z0 = cz; if (cz > z1) z1 = cz;
        }
        h.ax0 = x0; h.ax1 = x1; h.az0 = z0; h.az1 = z1;
        // avoid putting an entrance somewhere it is not on land / is water
        if (NY.inLand && !NY.inLand(q.x, q.z)) continue;
        ent.push({
          x: q.x, z: q.z, along: q.along, lat: q.lat, type: 'Stair',
          dx: pd.x, dz: pd.z, tx: tx, tz: tz, hole: S.holes.length, planLen: planLen
        });
        S.holes.push(h);
      }
      S.stations.push({
        data: st, id: st.id, x: fr.x, z: fr.z, fx: fr.fx, fz: fr.fz, rx: fr.rx, rz: fr.rz,
        entrances: ent, hallAlong: hallAlong, platLen: 150, boxLen: 160
      });
    }
    S.debug.holes = S.holes.length;
  }

  // ---- walkable surfaces / collision -------------------------------------
  function feetCandidate(x, z, feetY, strict) {
    const known = strict || (typeof feetY === 'number' && isFinite(feetY) && feetY < 500);
    let best = null;
    function consider(y) {
      if (best === null || y > best) best = y;
    }
    const surface = (NY && NY.surfaceY) ? NY.surfaceY(x, z) : 0.45;
    // the game's support probe passes currentFeetY (feet, or eye height when
    // outside, or feet+0.36 under a ceiling): only surfaces at or just above
    // that height can be stood on, and nothing far below it while on the
    // street (so walking over a station never snaps her underground).
    // 0.05-style placement probes count as a street probe too.
    const streetProbe = !strict && (!known || feetY === 0.05 || feetY === 0.8);
    const lo = streetProbe ? surface - 0.25 : feetY - (strict ? 1.5 : 4.5);
    const hi = streetProbe ? surface + 0.45 : feetY + (strict ? 1.1 : 0.45);
    for (let i = 0; i < S.floors.length; i++) {
      const f = S.floors[i];
      const dx = x - f.x, dz = z - f.z;
      const u = dx * f.fx + dz * f.fz, v = dx * f.rx + dz * f.rz;
      if (Math.abs(u) > f.hl || Math.abs(v) > f.hw) continue;
      if (f.y >= lo && f.y <= hi) consider(f.y);
    }
    // concourse floors: exact support over the whole hall except the stair wells
    for (let i = 0; i < S.halls.length; i++) {
      const h = S.halls[i];
      const dx = x - h.x, dz = z - h.z;
      const u = dx * h.fx + dz * h.fz, v = dx * h.rx + dz * h.rz;
      if (Math.abs(u) > h.hl || Math.abs(v) > h.hw) continue;
      if (h.y < lo || h.y > hi) continue;
      let inHole = false;
      for (let k = 0; k < h.holes.length; k++) {
        const hr = h.holes[k];
        const hx = x - hr.x, hz = z - hr.z;
        const hu = hx * hr.fx + hz * hr.fz, hv = hx * hr.rx + hz * hr.rz;
        if (Math.abs(hu) <= hr.hl && Math.abs(hv) <= hr.hw) { inHole = true; break; }
      }
      if (!inHole) consider(h.y);
    }
    for (let i = 0; i < S.ramps.length; i++) {
      const r = S.ramps[i];
      const dx = x - r.x, dz = z - r.z;
      const u = dx * r.fx + dz * r.fz, v = dx * r.rx + dz * r.rz;
      if (Math.abs(u) > r.hl || Math.abs(v) > r.hw) continue;
      const t = clamp((u + r.hl) / (2 * r.hl || 1), 0, 1);
      const y = r.yTop + (r.yBot - r.yTop) * t;
      if (y >= lo && y <= hi) consider(y);
    }
    // the moving train floors: only when she is inside a car (or in its open door)
    for (let ti = 0; ti < S.trains.length; ti++) {
      const tr = S.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        const dx = x - c.x, dz = z - c.z;
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        const lx = dx * cs - dz * sn;      // lateral (right positive in car)
        const lz = dx * sn + dz * cs;      // forward
        // a doorway slot (z = ±3.85, half 0.66) still has the car's threshold
        // under her while the doors shut and the train pulls out, so standing
        // in the open door never drops her support to the street far above
        const adx = Math.abs(lx), adz = Math.abs(lz);
        const inDoorway = Math.abs(adz - 3.85) < 0.72;
        if (adz > 7.7 || adx > (inDoorway ? 1.76 : 1.62)) continue;
        if (adx > 1.3 && !(tr.doorsOpen > 0.55 && adx < 1.9) && !inDoorway) continue;
        const y = c.floorY;
        if (y >= lo && y <= hi) consider(y);
      }
    }
    return best;
  }
  function subwaySupportY(x, z, feetY) {
    if (!S.built) return null;
    return feetCandidate(x, z, feetY);
  }
  function inSubwaySpace(x, z, feetY) {
    if (!S.built) return false;
    if (S.riding) return true;
    const y = feetCandidate(x, z, feetY, true);
    if (y === null) return false;
    const surface = (NY && NY.surfaceY) ? NY.surfaceY(x, z) : 0.45;
    if (typeof feetY === 'number' && feetY < 500) {
      if (Math.abs(y - feetY) < 1.2 && y < surface - 0.7) return true;
      if (inHole(x, z, 1.6, 2.2)) return true;
      if (S.floors.some(function (f) {
        const dx = x - f.x, dz = z - f.z;
        return Math.abs(dx * f.fx + dz * f.fz) <= f.hl && Math.abs(dx * f.rx + dz * f.rz) <= f.hw && Math.abs(f.y - feetY) < 1.2 && f.tag;
      })) return true;
    }
    return false;
  }
  function subwayBlocksAt(x, z, feetY, radius) {
    if (!S.built) return false;
    const r = (radius || 0.42) * 0.55;
    const fy = typeof feetY === 'number' ? feetY : 0;
    // dynamic moving train walls: only around cars near the player
    if (trainBlocks(x, z, fy, r)) return true;
    // platform edge safety (no falling onto the track); opens alongside an
    // open train so she can really walk through the doors
    for (let i = 0; i < S.edges.length; i++) {
      const e = S.edges[i];
      const dx = x - e.x, dz = z - e.z;
      const u = dx * e.fx + dz * e.fz, v = dx * e.rx + dz * e.rz;
      if (Math.abs(u) > e.hl + 0.1 || Math.abs(v) > 0.28 + r) continue;
      if (fy < e.y - 0.5 || fy > e.y + 2.6) continue;
      // is an open train alongside this stretch?
      let open = false;
      for (let ti = 0; ti < S.trains.length && !open; ti++) {
        const tr = S.trains[ti];
        // the kerb guard opens the moment the car doors do (the same 0.55 the
        // train's own doorway opens at), so a doorway is never blocked by the
        // platform edge while the doors are already rolling open
        if (tr.doorsOpen < 0.55 || Math.abs(tr.v) > 0.25) continue;
        if (!tr.stopStation || tr.stopStation.id !== e.stId) continue;
        if (tr.dir !== e.dir) continue;
        // along coordinate of the player on this edge
        for (let ci = 0; ci < tr.cars.length; ci++) {
          const c = tr.cars[ci];
          const cx = x - c.x, cz = z - c.z;
          const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
          const lz = cx * sn + cz * cs;
          // the whole car length, so the kerb guard never stays shut in the
          // joint between two cars of a stopped train
          if (Math.abs(lz) < 7.74) { open = true; break; }
        }
      }
      if (!open) return true;
    }
    // static station / stair / mezzanine boxes
    for (let i = 0; i < S.cols.length; i++) {
      const c = S.cols[i];
      if (fy + 1.72 < c.y0 || fy + 0.2 > c.y1) continue;
      const dx = x - c.x, dz = z - c.z;
      const u = dx * c.fx + dz * c.fz, v = dx * c.rx + dz * c.rz;
      if (Math.abs(u) < c.hl + r && Math.abs(v) < c.hw + r) return true;
    }
    // above-ground entrance railings / posts (only at street level)
    const surface = (NY && NY.surfaceY) ? NY.surfaceY(x, z) : 0.45;
    if (fy > surface - 1.2) {
      for (let i = 0; i < S.entranceCols.length; i++) {
        const c = S.entranceCols[i];
        if (fy + 1.72 < c.y0 || fy > c.y1) continue;
        const dx = x - c.x, dz = z - c.z;
        const u = dx * c.fx + dz * c.fz, v = dx * c.rx + dz * c.rz;
        if (Math.abs(u) < c.hl + r && Math.abs(v) < c.hw + r) return true;
      }
    }
    return false;
  }
  function subwayCeilingY(x, z, feetY) {
    if (!S.built) return null;
    const fy = typeof feetY === 'number' ? feetY : 0;
    let best = null;
    // train ceilings
    for (let ti = 0; ti < S.trains.length; ti++) {
      const tr = S.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        const dx = x - c.x, dz = z - c.z;
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) <= 1.35 && Math.abs(lz) <= 7.6) {
          const cy = c.floorY + 2.38;
          if (cy > fy + 1.2 && (best === null || cy < best)) best = cy;
        }
      }
    }
    for (let i = 0; i < S.ceils.length; i++) {
      const c = S.ceils[i];
      const dx = x - c.x, dz = z - c.z;
      const u = dx * c.fx + dz * c.fz, v = dx * c.rx + dz * c.rz;
      if (Math.abs(u) > c.hl || Math.abs(v) > c.hw) continue;
      if (c.y > fy + 1.2 && c.y < fy + 14 && (best === null || c.y < best)) best = c.y;
    }
    return best;
  }
  // third-person camera seat height underground: the seat never rides the city
  // ground (street) while she is in a station, stair or tunnel; it stays inside
  // the car while riding, and inside the covered underground space everywhere
  function cameraSeatY(px, pz, headY, eyeH, camX, camZ, baseY) {
    if (!S.built) return null;
    const feetY = headY - eyeH;
    const surfP = NY.surfaceY ? NY.surfaceY(px, pz) : 0.45;
    const surfC = NY.surfaceY ? NY.surfaceY(camX, camZ) : 0.45;
    if (S.riding) {
      const tr = S.riding;
      let floor = feetY;
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        const dx = px - c.x, dz = pz - c.z;
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) <= 1.62 && Math.abs(lz) <= 7.7) { floor = c.floorY; break; }
      }
      let y = Math.max(baseY, floor + 0.42);
      const ceil = floor + 2.38;
      if (y > ceil - 0.2) y = ceil - 0.2;
      return y;
    }
    const underground = feetY < surfP - 0.9 || (inHole(px, pz, 1.8, 2.4) && feetY < surfP - 0.35);
    if (!underground) return null;
    // floor under the camera seat: the subway floor/ramp below her, else her own
    // floor when the seat hangs past a wall — never the street far above
    let floor = feetCandidate(camX, camZ, feetY, false);
    if (floor === null || floor > feetY + 0.55 || floor < feetY - 4.6) floor = null;
    const camFloor = floor;
    if (floor === null) floor = feetY;
    let y = Math.max(baseY, floor + 0.42);
    const ceil = subwayCeilingY(camX, camZ, feetY);
    const inWell = inHole(camX, camZ, 1.9, 2.5);
    // inside a station / mezzanine / stair shell: even when the seat hangs out
    // over the track (no floor under it) or under a ceiling opening, the player
    // or the seat being in a station volume keeps the camera underground
    const pCtx = stationOfPoint(px, pz, feetY);
    const cCtx = stationOfPoint(camX, camZ, feetY);
    const enclosed = camFloor !== null || ceil !== null || pCtx !== null || cCtx !== null;
    if (enclosed) {
      if (ceil !== null) {
        if (y > ceil - 0.3) y = ceil - 0.3;
      }
      // the open stairwell cut (inside its mouth hole, no ceiling over it) is
      // the one place the camera may rise to the street sky; everything else
      // stays below the street above her and the seat
      if (ceil !== null || !inWell) {
        const topLimit = Math.min(surfP, surfC) - 0.45;
        if (y > topLimit) y = topLimit;
      }
      if (y < feetY + 0.35) y = feetY + 0.35;
      return y;
    }
    if (inWell) {
      if (y < feetY + 0.35) y = feetY + 0.35;
      return y;
    }
    // the seat hangs out over the open street/sidewalk beside the subway:
    // stay above the ground, never beneath the pavement mesh (the ground is
    // only drawn from above)
    y = Math.max(y, surfC + 0.4, feetY + 0.35);
    return y;
  }
  // would a third-person camera body at (x, y, z) sit inside subway geometry?
  // walls, columns, stair walls, platform guard rails, railings and posts
  function cameraBlocked(x, z, y) {
    if (!S.built || S.riding) return false;
    const r = 0.36;
    const y0 = y - 0.55, y1 = y + 0.3;
    // trains are solid for the camera too (never let it sink into a car)
    for (let ti = 0; ti < S.trains.length; ti++) {
      const tr = S.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        if (y < c.floorY - 0.1 || y > c.floorY + 2.5) continue;
        const dx = x - c.x, dz = z - c.z;
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) <= 1.74 && Math.abs(lz) <= 7.78) return true;
      }
    }
    for (let i = 0; i < S.cols.length; i++) {
      const c = S.cols[i];
      if (y1 < c.y0 || y0 > c.y1) continue;
      const dx = x - c.x, dz = z - c.z;
      const u = dx * c.fx + dz * c.fz, v = dx * c.rx + dz * c.rz;
      if (Math.abs(u) < c.hl + r && Math.abs(v) < c.hw + r) return true;
    }
    const surf = NY && NY.surfaceY ? NY.surfaceY(x, z) : 0.45;
    if (y < surf - 0.25) {
      // beneath the street the camera must be inside real subway air: the
      // open entrance stair cut, a ceiling above it, or a subway floor below
      // it — never in the soil or void beside a station or stair works
      let open = inHole(x, z, 1.9, 2.5);
      if (!open) {
        const ceil = subwayCeilingY(x, z, y - 1.4);
        if (ceil !== null && y <= ceil + 0.2) open = true;
      }
      if (!open && feetCandidate(x, z, y - 0.2, false) !== null) open = true;
      if (!open) return true;
    }
    if (y > surf - 1.2) {
      for (let i = 0; i < S.entranceCols.length; i++) {
        const c = S.entranceCols[i];
        if (y1 < c.y0 || y0 > c.y1) continue;
        const dx = x - c.x, dz = z - c.z;
        const u = dx * c.fx + dz * c.fz, v = dx * c.rx + dz * c.rz;
        if (Math.abs(u) < c.hl + r && Math.abs(v) < c.hw + r) return true;
      }
    }
    return false;
  }
  function subwayPrompt() { return S.prompt; }

  // ---- textures / materials ----------------------------------------------
  function tileTexture() {
    return canvasTex(256, 256, function (ctx, w, h) {
      ctx.fillStyle = '#d7d4ca'; ctx.fillRect(0, 0, w, h);
      const n = 4, s = w / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const gg = 232 + ((x * 7 + y * 3) % 5) * 3;
        ctx.fillStyle = 'rgb(' + gg + ',' + (gg - 2) + ',' + (gg - 8) + ')';
        ctx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x * s + 3, y * s + 3, s - 6, 3);
        ctx.fillStyle = 'rgba(40,40,35,0.12)';
        ctx.fillRect(x * s + 3, y * s + s - 6, s - 6, 3);
      }
      ctx.strokeStyle = 'rgba(80,76,66,0.55)'; ctx.lineWidth = 2;
      for (let k = 0; k <= n; k++) {
        ctx.beginPath(); ctx.moveTo(k * s, 0); ctx.lineTo(k * s, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, k * s); ctx.lineTo(w, k * s); ctx.stroke();
      }
      // a little grime in the corners
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(0,0,0,0.10)'); g.addColorStop(0.3, 'rgba(0,0,0,0)');
      g.addColorStop(0.8, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
  }
  function makeMats(R) {
    const tt = tileTexture();
    tt.tex.wrapS = tt.tex.wrapT = THREE.RepeatWrapping;
    const tileMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: tt.tex, roughness: 0.72, metalness: 0.0, side: THREE.DoubleSide
    });
    // own clay material for the subway: double sided (tunnel ceilings, stair
    // walls and the shells are lit from both sides) with a faint emissive so
    // the underground is readable at night, when the sun is down
    const clayMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x1b1b18 });
    const floorMat = R.walkMat || R.floorMat || clayMat;
    const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const atlasMat = signAtlas().mat;
    S.mats = { tileMat: tileMat, clayMat: clayMat, floorMat: floorMat, glowMat: glowMat, atlasMat: atlasMat, tileTex: tt.tex };
    return S.mats;
  }
  function finishKit(kit, group, name, entMat) {
    const mats = S.mats;
    const list = [
      ['B', mats.clayMat], ['T', mats.tileMat], ['F', mats.floorMat],
      ['SG', mats.atlasMat], ['G', mats.glowMat]
    ];
    for (let i = 0; i < list.length; i++) {
      const b = kit[list[i][0]];
      if (!b || !b.v) continue;
      const m = new THREE.Mesh(b.geo(), list[i][1]);
      m.name = name + '-' + list[i][0];
      m.frustumCulled = true;
      group.add(m);
      S.meshes.push(m);
    }
    if (kit.ES && kit.ES.v && entMat) {
      const m = new THREE.Mesh(kit.ES.geo(), entMat);
      m.name = name + '-ES';
      group.add(m);
      S.meshes.push(m);
    }
  }

  // ---- small geometry helpers -------------------------------------------
  function railSeg(ax, az, bx, bz, baseY, height, c, postEvery) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.05) return;
    const nx = dx / l, nz = dz / l;
    const yaw = Math.atan2(nx, nz);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    Bx(0.07, 0.07, l, mx, baseY + height - 0.07, mz, yaw, c);
    Bx(0.05, 0.05, l, mx, baseY + height * 0.55, mz, yaw, c);
    Bx(0.05, 0.05, l, mx, baseY + height * 0.18, mz, yaw, c);
    const n = Math.max(2, Math.round(l / (postEvery || 0.9)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      Bx(0.075, height, 0.075, ax + dx * t, baseY, az + dz * t, yaw, c);
    }
  }
  function orientedBox(cx, cz, yaw, w, h, d, yBase, c, b) {
    Bx(w, h, d, cx, yBase, cz, yaw, c, b);
  }
  // a stair from a street mouth down to a floor (top landing + real steps +
  // walls + ramp support + railings + apron + hole rim)
  function buildStair(st, ent, topY, bottomY, width, opts) {
    opts = opts || {};
    const mx = ent.x, mz = ent.z, dx = ent.dx, dz = ent.dz;
    const rx = -dz, rz = dx;
    const drop = Math.max(0.4, topY - bottomY);
    const n = Math.max(2, Math.ceil(drop / 0.185));
    const rise = drop / n, stepRun = 0.29;
    const runTot = n * stepRun;
    const planLen = 1.0 + runTot;
    const yaw = Math.atan2(dx, dz);
    const halfW = width / 2;
    const conc = col(0x8a8780), dark = col(0x4a4945), tileC = [1, 1, 1];
    const yellow = col(0xd6a62a);
    function lp(u, v) { return [mx + dx * u + rx * v, mz + dz * u + rz * v]; }
    // floor slabs / ramp data
    const tc = lp(0.5, 0);
    addFloor(tc[0], tc[1], dx, dz, halfW - 0.04, 0.5, topY, 'stair');
    const rc = lp(1.0 + runTot / 2, 0);
    addRamp(rc[0], rc[1], dx, dz, halfW - 0.04, runTot / 2, topY, bottomY, 'stair');
    const bc = lp(planLen + 0.55, 0);
    addFloor(bc[0], bc[1], dx, dz, halfW + 0.14, 0.55, bottomY, 'stair');
    // top landing slab
    const t0 = lp(0.5, 0);
    Bx(width + 0.34, 0.22, 1.12, t0[0], topY - 0.22, t0[1], yaw, conc);
    // step flight
    for (let i = 0; i < n; i++) {
      const u0 = 1.0 + i * stepRun, u1 = u0 + stepRun;
      const yT = topY - (i + 1) * rise;
      const c = lp((u0 + u1) / 2, 0);
      Bx(width + 0.04, 0.2, stepRun + 0.02, c[0], yT - 0.2, c[1], yaw, conc);
      const ns = lp(u0 + 0.035, 0);
      Bx(width + 0.02, 0.012, 0.07, ns[0], yT + 0.002, ns[1], yaw, yellow);
      // a small wall light every few stairs so the flight always reads, day or night
      if (i % 7 === 0) {
        const side = (i / 7) % 2 ? 1 : -1;
        const lpz = lp(u0 + 0.16, side * (halfW + 0.02));
        Bx(0.05, 0.1, 0.42, lpz[0], yT + 1.45, lpz[1], yaw, [1, 0.95, 0.82], K.G);
      }
    }
    // bottom landing slab
    Bx(width + 0.28, 0.18, 1.1, bc[0], bottomY - 0.18, bc[1], yaw, conc);
    // side walls (full length) + tiled inner faces
    const u0w = -0.25, u1w = planLen + 1.0;
    // a side platform's stair lands straight on the platform, and a full-length
    // wall on the platform side would fence the platform in two: that wall
    // stops where the flight is still clear above head height, so the bottom
    // of the stairs opens onto the platform
    let openSide = 0, openU = 1e9;
    if (st.data && st.data.kind === 'side') {
      const botU = planLen + 0.55;
      const botLat = (mx + dx * botU - st.x) * st.rx + (mz + dz * botU - st.z) * st.rz;
      const perpLat = rx * st.rx + rz * st.rz;
      openSide = (perpLat * botLat >= 0) ? -1 : 1;
      openU = planLen - 4.2;
    }
    for (const side of [-1, 1]) {
      const wallU1 = side === openSide ? Math.min(u1w, openU) : u1w;
      const wallLen = wallU1 - u0w;
      const c = lp((u0w + wallU1) / 2, side * (halfW + 0.14));
      Bx(0.28, topY - bottomY + 0.5, wallLen, c[0], bottomY - 0.35, c[1], yaw, conc);
      // tiled inner wall, 2 cm proud of the wall box so the two never z-fight
      const inv = side * (halfW - 0.02);
      const a = lp(u0w, inv), b = lp(wallU1, inv);
      K.T.uvWall(a[0], a[1], b[0], b[1], bottomY - 0.05, topY + 0.02, 2.0, -rx * side, -rz * side, tileC);
      // colliders: the open hole part reaches the railings, the buried part
      // stops below the sidewalk so walking on the street above is free
      const holdLen = 5.55, holdMid = (u0w + 5.3) / 2;
      const ch = lp(holdMid, side * (halfW + 0.14));
      addBoxCol(ch[0], ch[1], dx, dz, 0.15, holdLen / 2, bottomY - 0.3, topY + 1.2, 'stairwall');
      if (wallU1 > 5.5) {
        const umid = (5.3 + wallU1) / 2, ulen = wallU1 - 5.3;
        const cu = lp(umid, side * (halfW + 0.14));
        addBoxCol(cu[0], cu[1], dx, dz, 0.15, ulen / 2, bottomY - 0.3, topY - 0.32, 'stairwall');
      }
    }
    // enclosed ceiling from the hole end to the bottom
    const cu0 = 5.25, cu1 = planLen + 1.0;
    if (cu1 > cu0 + 0.2) {
      const c = lp((cu0 + cu1) / 2, 0);
      Bx(width + 0.62, 0.2, cu1 - cu0, c[0], topY - 0.2, c[1], yaw, conc);
      addCeil(c[0], c[1], dx, dz, halfW + 0.26, (cu1 - cu0) / 2, topY - 0.2, 'stair');
    }
    // apron around the hole (the city's pavement material), reaching over the
    // whole patch the ground sheet removed round the mouth and cut into small
    // quads so it follows the kerb and the crown of the road
    const hu0 = -0.25, hu1 = 5.25, hv = 1.45;
    const pad = 3.3;
    const hrec = (ent.hole >= 0 && S.holes[ent.hole]) ? S.holes[ent.hole] : null;
    const hb = hrec ? apronBounds(hrec) : null;
    const au0 = hb ? Math.min(hu0 - pad, hb.uMin) : hu0 - pad;
    const au1 = hb ? Math.max(hu1 + pad, hb.uMax) : hu1 + pad;
    const av0 = hb ? Math.min(-hv - pad, hb.vMin) : -hv - pad;
    const av1 = hb ? Math.max(hv + pad, hb.vMax) : hv + pad;
    function surfY(u, v) {
      const p = lp(u, v);
      return (NY.surfaceY ? NY.surfaceY(p[0], p[1]) : topY) + 0.016;
    }
    // the apron is the sidewalk's own concrete: same colour and tile scale as
    // the sidewalk ribbon, and never laid over the carriageway (the asphalt
    // already covers the ground there, a pale patch on the road is just litter)
    const acol = (S.R && S.R.walkCol) ? S.R.walkCol : [0.97, 0.95, 0.93];
    const nearRoad = [];
    {
      const streets = (S.R && S.R.streets) || [];
      const cx = mx + dx * 2.5, cz = mz + dz * 2.5;
      for (let si = 0; si < streets.length; si++) {
        const st2 = streets[si];
        if (!st2 || !st2.pts || st2.pts.length < 2) continue;
        const hw2 = (st2.w || 0) / 2 - 0.15;
        if (hw2 < 0.6) continue;
        for (let k = 1; k < st2.pts.length; k++) {
          const a2 = st2.pts[k - 1], b2 = st2.pts[k];
          if (cx < Math.min(a2[0], b2[0]) - 18 || cx > Math.max(a2[0], b2[0]) + 18) continue;
          if (cz < Math.min(a2[1], b2[1]) - 18 || cz > Math.max(a2[1], b2[1]) + 18) continue;
          const sdx = b2[0] - a2[0], sdz = b2[1] - a2[1];
          nearRoad.push({ ax: a2[0], az: a2[1], dx: sdx, dz: sdz, l2: sdx * sdx + sdz * sdz, hw: hw2 });
        }
      }
    }
    function overRoad(x, z) {
      for (let si = 0; si < nearRoad.length; si++) {
        const g2 = nearRoad[si];
        if (g2.l2 < 1e-6) continue;
        const t2 = clamp(((x - g2.ax) * g2.dx + (z - g2.az) * g2.dz) / g2.l2, 0, 1);
        const qx = g2.ax + g2.dx * t2, qz = g2.az + g2.dz * t2;
        if (Math.hypot(x - qx, z - qz) < g2.hw) return true;
      }
      return false;
    }
    function apRect(r0, r1, s0, s1) {
      if (r1 - r0 < 1e-3 || s1 - s0 < 1e-3) return;
      const nu = Math.max(1, Math.ceil((r1 - r0) / 1.5));
      const nv = Math.max(1, Math.ceil((s1 - s0) / 1.5));
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const ua = r0 + (r1 - r0) * i / nu, ub = r0 + (r1 - r0) * (i + 1) / nu;
          const va = s0 + (s1 - s0) * j / nv, vb = s0 + (s1 - s0) * (j + 1) / nv;
          const pm = lp((ua + ub) / 2, (va + vb) / 2);
          if (overRoad(pm[0], pm[1])) continue;
          const p0 = lp(ua, va), p1 = lp(ua, vb), p2 = lp(ub, vb), p3 = lp(ub, va);
          hQuad(K.F, [
            [p0[0], surfY(ua, va), p0[1]], [p1[0], surfY(ua, vb), p1[1]],
            [p2[0], surfY(ub, vb), p2[1]], [p3[0], surfY(ub, va), p3[1]]
          ], acol, 3.0);
        }
      }
    }
    apRect(au0, hu0, av0, av1);
    apRect(hu1, au1, av0, av1);
    apRect(hu0, hu1, av0, -hv);
    apRect(hu0, hu1, hv, av1);
    // hole rim
    const rimC = col(0x9c9990);
    const r0 = lp((hu0 + hu1) / 2, -hv - 0.1), r1 = lp((hu0 + hu1) / 2, hv + 0.1);
    Bx(0.2, 0.16, hu1 - hu0 + 0.4, lp((hu0 + hu1) / 2, -hv - 0.1)[0], topY - 0.13,
      lp((hu0 + hu1) / 2, -hv - 0.1)[1], yaw, rimC);
    Bx(0.2, 0.16, hu1 - hu0 + 0.4, lp((hu0 + hu1) / 2, hv + 0.1)[0], topY - 0.13,
      lp((hu0 + hu1) / 2, hv + 0.1)[1], yaw, rimC);
    Bx(1.7, 0.16, 0.2, lp(hu0 - 0.1, 0)[0], topY - 0.13, lp(hu0 - 0.1, 0)[1], yaw, rimC);
    Bx(1.7, 0.16, 0.2, lp(hu1 + 0.1, 0)[0], topY - 0.13, lp(hu1 + 0.1, 0)[1], yaw, rimC);
    // green street railings around the open hole (mouth at u = -0.25 open)
    const greenR = col(0x2f6b4b);
    const ra = lp(hu0, -hv), rb = lp(hu1, -hv);
    const rc2 = lp(hu1, hv), rd = lp(hu0, hv);
    railSeg(ra[0], ra[1], rb[0], rb[1], topY, 1.02, greenR, 0.95);
    railSeg(rd[0], rd[1], rc2[0], rc2[1], topY, 1.02, greenR, 0.95);
    railSeg(rb[0], rb[1], rc2[0], rc2[1], topY, 1.02, greenR, 0.95);
    // colliders for the three sides (mouth stays open)
    addBoxCol((ra[0] + rb[0]) / 2, (ra[1] + rb[1]) / 2, dx, dz, 0.09, (hu1 - hu0) / 2, topY, topY + 1.15, 'rail');
    addBoxCol((rd[0] + rc2[0]) / 2, (rd[1] + rc2[1]) / 2, dx, dz, 0.09, (hu1 - hu0) / 2, topY, topY + 1.15, 'rail');
    const bh = lp(hu1, 0);
    addBoxCol(bh[0], bh[1], rx, rz, 0.09, hv, topY, topY + 1.15, 'rail');
    // the two green entrance posts + globes + sign
    const postC = col(0x2f6b4b), globeC = col(0xe6ecd8);
    const pl = lp(-0.18, -hv - 0.12), pr = lp(-0.18, hv + 0.12);
    for (const p of [pl, pr]) {
      Bx(0.14, 3.05, 0.14, p[0], topY, p[1], yaw, postC);
      K.B.add(G2.ball, p[0], topY + 3.2, p[1], 0.34, 0.34, 0.34, 0, globeC);
      K.B.add(G2.puff, p[0], topY + 3.02, p[1], 0.2, 0.14, 0.2, 0, postC);
      addBoxCol(p[0], p[1], dx, dz, 0.1, 0.1, topY, topY + 3.0, 'post');
    }
    // the black sign board on the posts, facing back toward the street mouth
    const sc = lp(-0.13, 0);
    Bx(2.66, 1.2, 0.1, sc[0], topY + 2.02, sc[1], yaw, col(0x141616));
    const qc = lp(-0.195, 0);
    // the sign quad faces -descend direction (toward the street / mouth)
    if (K.ES) {
      K.ES.uvQuad(qc[0], topY + 2.06, qc[1], 2.5, 1.12, Math.atan2(-dx, -dz), [1, 1, 1], 0, 0, 1, 1);
    }
    return { planLen: planLen, n: n };
  }

  // a horizontal corridor/room slab with tile floor, slab sides and ceiling
  function roomSlab(cx, cz, fx, fz, hw, hl, floorY, height, floorC, wallC, ceilC, tag, opts) {
    opts = opts || {};
    const rx = -fz, rz = fx;
    const yaw = Math.atan2(fx, fz);
    const thick = 0.28;
    // floor slab (clay sides) + tiled top
    Bx(hw * 2 + 0.2, thick, hl * 2 + 0.2, cx, floorY - thick, cz, yaw, col(0x8a8780));
    const a = [cx - fx * hl - rx * hw, floorY + 0.006, cz - fz * hl - rz * hw];
    const b = [cx + fx * hl - rx * hw, floorY + 0.006, cz + fz * hl - rz * hw];
    const c = [cx + fx * hl + rx * hw, floorY + 0.006, cz + fz * hl + rz * hw];
    const d = [cx - fx * hl + rx * hw, floorY + 0.006, cz - fz * hl + rz * hw];
    hQuad(K.T, [a, b, c, d], floorC || [1, 1, 1], 1.8);
    addFloor(cx, cz, fx, fz, hw, hl, floorY, tag || 'floor');
    // ceiling
    if (!opts.noCeil) {
      const cy = floorY + height;
      Bx(hw * 2 + 0.2, 0.2, hl * 2 + 0.2, cx, cy, cz, yaw, ceilC || col(0xcac6ba));
      addCeil(cx, cz, fx, fz, hw, hl, cy, tag || 'floor');
    }
    // perimeter walls (outer concrete + inner tile faces)
    const wc = wallC || col(0x8d8a82);
    const tileC = opts.tile || [1, 1, 1];
    for (const side of [-1, 1]) {
      const wx = cx + rx * side * (hw + 0.12), wz = cz + rz * side * (hw + 0.12);
      Bx(0.24, height + 0.2, hl * 2 + 0.3, wx, floorY - 0.1, wz, yaw, wc);
      const a2 = [cx - fx * hl + rx * side * hw, floorY, cz - fz * hl + rz * side * hw];
      const b2 = [cx + fx * hl + rx * side * hw, floorY, cz + fz * hl + rz * side * hw];
      K.T.uvWall(a2[0], a2[2], b2[0], b2[2], floorY, floorY + height, 2.0, -rx * side, -rz * side, tileC);
      addBoxCol(wx, wz, fx, fz, 0.14, hl + 0.15, floorY - 0.1, floorY + height + 1.2, 'wall');
    }
    for (const end of [-1, 1]) {
      const ex = cx + fx * end * (hl + 0.12), ez = cz + fz * end * (hl + 0.12);
      Bx(hw * 2 + 0.5, height + 0.2, 0.24, ex, floorY - 0.1, ez, yaw, wc);
      addBoxCol(ex, ez, rx, rz, 0.14, hw + 0.25, floorY - 0.1, floorY + height + 1.2, 'wall');
    }
  }

  // ---- the built subway ---------------------------------------------------
  function buildSubway(root, R) {
    S.R = R; S.NY = global.NYCRolePlay; NY = S.NY;
    S.root = root; S.trains = []; S.chunks = []; S.groups = []; S.boards = [];
    S.edges = []; S.meshes = []; S.stripMaps = []; S.entMats = []; S.carMeshes = [];
    S.currentGroup = null; S.halls = [];
    S.riding = null; S.prompt = null; S.time = 0; S.tick = 0;
    S.speech = { queue: [], saying: null, curScope: '', busy: false, cool: {} };
    if (S.audio && S.audio.stopAll) { try { S.audio.stopAll(); } catch (_) {} }
    S.audio = null;
    if (!NY || !NY.Build) return;
    const mats = makeMats(R);
    const stations = S.stations;
    if (!stations.length) return;
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const sy = NY.surfaceY ? NY.surfaceY(st.x, st.z) : (NY.groundY ? NY.groundY(st.x, st.z) : 0.45);
      st.streetY = sy;
      const d = st.data;
      if (d.kind === 'side') {
        st.platY = sy - 9.0; st.railY = st.platY - 1.05; st.floorY = st.railY - 0.55; st.ceilY = st.platY + 3.4;
        st.halfW = 7.4; st.mezzY = sy - 4.2;
      } else if (d.kind === 'bilevel') {
        st.platU = sy - 9.8; st.platL = st.platU - 5.8;
        st.railU = st.platU - 1.05; st.railL = st.platL - 1.05;
        st.ceilU = st.platU + 3.4; st.floorY = st.railL - 0.55;
        st.halfW = 5.4; st.mezzY = sy - 4.2; st.platY = st.platU;
      } else {
        st.platY = sy - 9.0; st.railY = st.platY - 1.05; st.floorY = st.railY - 0.55; st.ceilY = st.platY + 3.4;
        st.halfW = 7.6; st.mezzY = sy - 4.2;
      }
      st.platLen = 150; st.boxLen = 160;
    }
    // construction orders: entrance stations are already in real game coords
    const [st116, st125, st138] = stations;
    const dirAv = norm2(st125.x - st116.x, st125.z - st116.z);
    const dir138 = { x: st138.fx, z: st138.fz };
    const tailLen = 120;
    const pA = { x: st125.x + dirAv.x * 130, z: st125.z + dirAv.z * 130 };
    const pB = { x: pA.x + 250, z: pA.z - 165 };
    const pC = { x: st138.x - 130, z: st138.z + 25 };
    const tailS = { x: st116.x - dirAv.x * tailLen, z: st116.z - dirAv.z * tailLen };
    const tailN = { x: st138.x + dir138.x * tailLen, z: st138.z + dir138.z * tailLen };
    const wps = [
      { x: tailS.x, z: tailS.z, yNB: st116.railY, latNB: 2.6, ySB: st116.railY, latSB: -2.6, halfW: 7.4 },
      { x: st116.x, z: st116.z, yNB: st116.railY, latNB: 2.6, ySB: st116.railY, latSB: -2.6, halfW: 7.4 },
      { x: st125.x, z: st125.z, yNB: st125.railU, latNB: -3.3, ySB: st125.railL, latSB: 3.3, halfW: 5.4 },
      { x: pA.x, z: pA.z, yNB: st125.railU, latNB: -3.3, ySB: st125.railL, latSB: 3.3, halfW: 5.4 },
      { x: pB.x, z: pB.z, yNB: lerp(st125.railU, st138.railY, 0.45), latNB: -4.6,
        ySB: lerp(st125.railL, st138.railY, 0.55), latSB: 4.6, halfW: 6.6 },
      { x: pC.x, z: pC.z, yNB: st138.railY, latNB: -5.75, ySB: st138.railY, latSB: 5.75, halfW: 7.4 },
      { x: st138.x, z: st138.z, yNB: st138.railY, latNB: -5.75, ySB: st138.railY, latSB: 5.75, halfW: 7.6 },
      { x: tailN.x, z: tailN.z, yNB: st138.railY, latNB: -5.75, ySB: st138.railY, latSB: 5.75, halfW: 7.6 }
    ];
    const route = makeRoute(wps);
    S.route = route;
    // station route distances
    stations.forEach(function (st) {
      let bestS = 0, bd = 1e18;
      for (let i = 0; i < route.length; i++) {
        const p = route[i];
        if (p.s < 1) continue;
        const dx = p.x - st.x, dz = p.z - st.z, dd = dx * dx + dz * dz;
        if (dd < bd) { bd = dd; bestS = p.s; }
      }
      st.stopS = bestS;
      const rp = route.at(bestS);
      st.fx = rp.tx; st.fz = rp.tz; st.rx = rp.rx; st.rz = rp.rz;
    });
    // the concourse sits over the real entrance cluster; the stair core down
    // to the platforms sits at the north end of it (hole cut in the station
    // ceiling so the stairs pass through)
    stations.forEach(function (st) {
      let alongC = 0, k = 0;
      for (let i = 0; i < st.entrances.length; i++) {
        const ent = st.entrances[i];
        if (ent.type !== 'Stair') continue;
        const dx = ent.x - st.x, dz = ent.z - st.z;
        alongC += dx * st.fx + dz * st.fz; k++;
      }
      alongC = k ? alongC / k : 0;
      if (st.id === '125') alongC = clamp(alongC, 14, 34);
      else if (st.id === '3av138') alongC = clamp(alongC, -12, 12);
      st.hallAlong = alongC;
      if (st.id === '125') { st.coreTopA = alongC + 16.4; st.coreDnA = alongC - 6.0; }
      else if (st.id === '3av138') { st.coreTopA = alongC + 11.2; }
      else st.coreTopA = alongC;
    });
    S.tailLen = tailLen;
    // station groups + geometry
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const group = new THREE.Group();
      group.name = 'nyc-subway-' + st.id;
      root.add(group);
      S.currentGroup = group;
      const et = entranceTex(st.data);
      const entMat = new THREE.MeshBasicMaterial({ map: et.tex, side: THREE.FrontSide });
      S.entMats.push(entMat);
      useKit(newKit());
      if (st.id === '116') buildSideStation(st);
      else if (st.id === '125') buildBiLevelStation(st);
      else buildIsland3Station(st);
      // real entrance stairs + the street structures for each stair entrance
      for (let ei = 0; ei < st.entrances.length; ei++) {
        const ent = st.entrances[ei];
        if (ent.type !== 'Stair') continue;
        const topY = NY.surfaceY ? NY.surfaceY(ent.x, ent.z) : st.streetY;
        const botY = st.id === '116' ? st.platY : st.mezzY;
        buildStair(st, ent, topY, botY, 2.24, { entMat: true });
      }
      // the real elevator entrance at 125 St: glass/steel kiosk + sign
      for (let ei = 0; ei < st.entrances.length; ei++) {
        const ent = st.entrances[ei];
        if (ent.type === 'Elevator') buildElevatorKiosk(st, ent);
      }
      // mezzanine concourse + platform stairs for the two deep stations
      if (st.id !== '116') buildMezzanine(st);
      finishKit(K, group, 'nyc-subway-' + st.id, entMat);
      S.currentGroup = null;
      S.groups.push({ st: st, group: group, cx: st.x, cz: st.z });
    }
    // tunnel shells + track between / beyond the stations, in 100 m chunks
    buildTunnels(root, route, stations);
    // trains
    buildTrains(root);
    // dynamic platform-countdown boards are created by the station builders;
    // make their canvases draw once right away
    S.built = true;
    S.builtAt = Date.now();
    S.debug.stations = stations.length;
    S.debug.chunks = S.chunks.length;
    S.debug.trains = S.trains.length;
    if (S.boards.length) refreshBoards(true);
  }

  // a straight track (two rails, ties, third rail) inside a station or tunnel
  function trackStraight(st, lat, railY, along0, along1, thirdLat) {
    const yaw = Math.atan2(st.fx, st.fz);
    const len = along1 - along0;
    const mid = (along0 + along1) / 2;
    const steel = col(0x8c9094), tieC = col(0x3a342c), dark = col(0x24262a);
    const cW = W(st, lat, mid);
    Bx(2.7, 0.16, len, cW.x, railY - 0.32, cW.z, yaw, dark);
    for (const sgn of [-1, 1]) {
      const rp = W(st, lat + sgn * 0.7175, mid);
      Bx(0.11, 0.14, len, rp.x, railY - 0.14, rp.z, yaw, steel);
    }
    const n = Math.max(2, Math.floor(len / 1.5));
    for (let i = 0; i < n; i++) {
      const a = lerp(along0, along1, (i + 0.5) / n);
      const tp = W(st, lat, a);
      Bx(2.3, 0.1, 0.24, tp.x, railY - 0.26, tp.z, yaw, tieC);
    }
    if (thirdLat !== undefined && thirdLat !== null) {
      const tp = W(st, thirdLat, mid);
      Bx(0.16, 0.16, len, tp.x, railY - 0.02, tp.z, yaw, col(0x5e5a4a));
      Bx(0.34, 0.05, len, tp.x, railY + 0.16, tp.z, yaw, col(0x7a6a4b));
    }
  }
  function platformSlab(st, latC, width, platY, alongLen, tileColor, edgeLats, edgeDirs) {
    const yaw = Math.atan2(st.fx, st.fz);
    const c = W(st, latC, 0);
    addFloor(c.x, c.z, st.fx, st.fz, width / 2 - 0.04, alongLen / 2 - 0.1, platY, 'platform');
    Bx(width, 0.36, alongLen, c.x, platY - 0.36, c.z, yaw, col(0x77736b));
    // tiled deck
    const p1 = W(st, latC - width / 2, -alongLen / 2), p2 = W(st, latC + width / 2, -alongLen / 2);
    const p3 = W(st, latC + width / 2, alongLen / 2), p4 = W(st, latC - width / 2, alongLen / 2);
    hQuad(K.T, [
      [p1.x, platY + 0.02, p1.z], [p2.x, platY + 0.02, p2.z],
      [p3.x, platY + 0.02, p3.z], [p4.x, platY + 0.02, p4.z]
    ], tileColor || [1, 1, 1], 1.5);
    // safety yellow tactile edge strips and edge safety data
    for (let i = 0; i < edgeLats.length; i++) {
      const el = edgeLats[i];
      const inward = el.lat - latC >= 0 ? -1 : 1;
      const ep = W(st, el.lat + inward * 0.24, 0);
      Bx(0.46, 0.03, alongLen - 0.4, ep.x, platY + 0.02, ep.z, yaw, col(0xd9aa2c));
      {
        // the edge safety line sits a little past the kerb of the deck, so the
        // whole platform is free to walk on and only stepping off it is stopped
        const ec = W(st, el.lat - inward * 0.35, 0);
        S.edges.push({
          x: ec.x, z: ec.z, fx: st.fx, fz: st.fz, rx: -st.fz, rz: st.fx,
          hl: alongLen / 2 - 0.3, y: platY, stId: st.id, dir: el.openDir || 'none', lat: el.lat
        });
      }
    }
  }
  function stationWallSegments(st, side, lat, gaps, y0, y1, halfLen, tileTopY) {
    // gaps: sorted [a,b] along intervals with openings (stairs)
    const yaw = Math.atan2(st.fx, st.fz);
    let cur = -halfLen;
    const list = gaps.slice().sort(function (a, b) { return a[0] - b[0]; });
    const runs = [];
    for (let i = 0; i < list.length; i++) {
      const g0 = Math.max(-halfLen, list[i][0]), g1 = Math.min(halfLen, list[i][1]);
      if (g0 > cur + 0.15) runs.push([cur, g0]);
      cur = Math.max(cur, g1);
    }
    if (cur < halfLen - 0.15) runs.push([cur, halfLen]);
    for (let i = 0; i < runs.length; i++) {
      const a = runs[i][0], b = runs[i][1], mid = (a + b) / 2, len = b - a;
      const c = W(st, side * (lat + 0.16), mid);
      Bx(0.32, y1 - y0, len, c.x, y0, c.z, yaw, col(0x7d7a73));
      // tiled inner face, 2 cm proud of the wall so the two never z-fight
      const a1 = W(st, side * (lat - 0.02), a), b1 = W(st, side * (lat - 0.02), b);
      K.T.uvWall(a1.x, a1.z, b1.x, b1.z, y0 + 0.25, tileTopY, 2.0,
        -st.rx * side, -st.rz * side, [1, 1, 1]);
      addBoxCol(c.x, c.z, st.fx, st.fz, 0.16, len / 2, y0 - 0.2, y1 + 1.2, 'stwall');
    }
  }
  function stationNames(st, cellIdx, sides, platY, tileTop, alongList) {
    for (let si = 0; si < sides.length; si++) {
      const side = sides[si];
      const lat = side * (st.halfW - 0.34);
      const nx = -st.rx * side, nz = -st.rz * side;
      const yaw = Math.atan2(nx, nz);
      for (let ai = 0; ai < alongList.length; ai++) {
        const p = W(st, lat, alongList[ai]);
        signQuad(K.SG, p.x, platY + 1.85, p.z, 2.3, 0.58, yaw, cellIdx);
      }
    }
  }
  function hangingSigns(st, dir, cellIdx, lat, platY, alongList) {
    const p0 = W(st, lat, 0);
    for (let i = 0; i < alongList.length; i++) {
      const p = W(st, lat, alongList[i]);
      const y = platY + 2.82;
      const yaw = Math.atan2(st.fx, st.fz);
      signQuad(K.SG, p.x, y, p.z, 2.25, 0.54, yaw, cellIdx);
      signQuad(K.SG, p.x, y, p.z, 2.25, 0.54, yaw + Math.PI, cellIdx);
      // two hanger rods
      Bx(0.05, 0.5, 0.05, p.x, y + 0.54, p.z, yaw, col(0x50524f));
    }
  }
  function benchAt(st, lat, along, platY, yawAdd) {
    const yaw = Math.atan2(st.fx, st.fz) + (yawAdd || 0);
    const p = W(st, lat, along);
    const wood = col(0x7a5a3c), iron = col(0x2e3134);
    Bx(0.5, 0.09, 2.3, p.x, platY + 0.42, p.z, yaw, wood);
    Bx(0.5, 0.09, 2.3, p.x, platY + 0.72, p.z - 0.0, yaw, wood);
    for (const zz of [-0.85, 0, 0.85]) {
      const q = W(st, lat, along + zz);
      Bx(0.56, 0.42, 0.08, q.x, platY, q.z, yaw, iron);
    }
    // backrest against the wall side
    const bk = W(st, lat + (lat >= 0 ? 0.22 : -0.22), along);
    Bx(0.09, 0.62, 2.3, bk.x, platY + 0.42, bk.z, yaw, wood);
    addBoxCol(p.x, p.z, st.fx, st.fz, (yawAdd ? 1.2 : 0.3), (yawAdd ? 0.3 : 1.2),
      platY, platY + 1.05, 'bench');
  }
  function columnAt(st, lat, along, platY, ceilY) {
    const p = W(st, lat, along);
    const yaw = Math.atan2(st.fx, st.fz);
    const green = col(0x2e5b43), dark = col(0x24332c);
    Bx(0.36, 0.16, 0.36, p.x, platY, p.z, yaw, dark);
    Bx(0.26, ceilY - platY - 0.16, 0.26, p.x, platY + 0.16, p.z, yaw, green);
    Bx(0.34, 0.14, 0.34, p.x, ceilY - 0.2, p.z, yaw, dark);
    addBoxCol(p.x, p.z, st.fx, st.fz, 0.15, 0.15, platY, platY + 2.6, 'col');
  }
  function lightsAlong(st, latList, y, alongEvery, color) {
    const yaw = Math.atan2(st.fx, st.fz);
    const c = color || [1, 0.96, 0.84];
    for (let i = 0; i < latList.length; i++) {
      for (let a = -st.platLen / 2 + 8; a <= st.platLen / 2 - 8; a += alongEvery) {
        const p = W(st, latList[i], a);
        Bx(0.2, 0.06, 1.7, p.x, y - 0.06, p.z, yaw, c, K.G);
      }
    }
  }
  function stationCeilingWithHoles(st, y, halfW, alongLen, holes) {
    const yaw = Math.atan2(st.fx, st.fz);
    const colC = col(0x5e5d58);
    const cell = 2.6;
    const nx = Math.ceil(alongLen / cell), nv = Math.ceil(halfW * 2 / cell);
    for (let ix = 0; ix < nx; ix++) {
      for (let iv = 0; iv < nv; iv++) {
        const u = -alongLen / 2 + (ix + 0.5) * cell;
        const v = -halfW + (iv + 0.5) * cell;
        let skip = false;
        for (let h = 0; h < holes.length; h++) {
          const hh = holes[h];
          if (u >= hh.u0 && u <= hh.u1 && v >= hh.v0 && v <= hh.v1) { skip = true; break; }
        }
        if (skip) continue;
        const p = W(st, v, u);
        Bx(Math.min(cell, halfW * 2 - (iv * cell)), 0.28, Math.min(cell, alongLen - ix * cell), p.x, y, p.z, yaw, colC);
      }
    }
    const c = W(st, 0, 0);
    addCeilWithHoles(c.x, c.z, st.fx, st.fz, halfW, alongLen / 2, y, holes, 'station');
  }
  // analytic ceiling split around rectangular openings (station stair shafts)
  function addCeilWithHoles(cx, cz, fx, fz, halfW, halfAlong, y, holes, tag) {
    const cutsU = [-halfAlong, halfAlong], cutsV = [-halfW, halfW];
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i];
      cutsU.push(clamp(h.u0, -halfAlong, halfAlong), clamp(h.u1, -halfAlong, halfAlong));
      cutsV.push(clamp(h.v0, -halfW, halfW), clamp(h.v1, -halfW, halfW));
    }
    function uniq(a) {
      a.sort(function (p, q) { return p - q; });
      const o = [];
      for (let i = 0; i < a.length; i++) if (!o.length || a[i] - o[o.length - 1] > 0.05) o.push(a[i]);
      return o;
    }
    const us = uniq(cutsU), vs = uniq(cutsV);
    const rx = -fz, rz = fx;
    for (let i = 0; i < us.length - 1; i++) {
      for (let j = 0; j < vs.length - 1; j++) {
        const u0 = us[i], u1 = us[i + 1], v0 = vs[j], v1 = vs[j + 1];
        const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
        let cut = false;
        for (let k = 0; k < holes.length; k++) {
          const h = holes[k];
          if (uc > h.u0 && uc < h.u1 && vc > h.v0 && vc < h.v1) { cut = true; break; }
        }
        if (cut) continue;
        const px = cx + fx * uc + rx * vc, pz = cz + fz * uc + rz * vc;
        addCeil(px, pz, fx, fz, (v1 - v0) / 2, (u1 - u0) / 2, y, tag);
      }
    }
  }
  function stationCeiling(st, y, halfW, alongLen, color) {
    const yaw = Math.atan2(st.fx, st.fz);
    const c = W(st, 0, 0);
    Bx(halfW * 2, 0.28, alongLen, c.x, y, c.z, yaw, color || col(0x5e5d58));
    addCeil(c.x, c.z, st.fx, st.fz, halfW, alongLen / 2, y, 'station');
  }
  // --- 116 St: underground, 2 local tracks, 2 side platforms, no crossover
  function buildSideStation(st) {
    const yaw = Math.atan2(st.fx, st.fz), alongLen = st.boxLen;
    const halfW = st.halfW, platY = st.platY, railY = st.railY, floorY = st.floorY, ceilY = st.ceilY;
    // floor slab (dark track bed)
    const c0 = W(st, 0, 0);
    Bx(halfW * 2, 0.3, alongLen, c0.x, floorY - 0.3, c0.z, yaw, col(0x2c2e30));
    // platform edge holes for the entrance stairs coming through the walls
    const gapsPos = [], gapsNeg = [];
    const stairs = [];
    for (let i = 0; i < st.entrances.length; i++) {
      const ent = st.entrances[i];
      if (ent.type !== 'Stair') continue;
      const topY = NY.surfaceY ? NY.surfaceY(ent.x, ent.z) : st.streetY;
      const drop = Math.max(0.5, topY - platY);
      const n = Math.ceil(drop / 0.185), run = n * 0.29, planLen = 1.0 + run;
      const ex = ent.x + ent.dx * planLen, ez = ent.z + ent.dz * planLen;
      const dx = ex - st.x, dz = ez - st.z;
      const alongEnd = dx * st.fx + dz * st.fz;
      const latEnd = dx * st.rx + dz * st.rz;
      const side = latEnd >= 0 ? 1 : -1;
      // find along where this stair crosses the station wall latitude; the
      // opening must span both edges of the whole stair strip, so a shallow
      // crossing (the stair nearly parallel to the wall) opens a long stretch
      // instead of nicking the stairway with wall segments
      const latWall = side * (halfW - 0.3);
      // the whole stair tube, outer wall faces included (half width 1.12 +
      // 0.28 of side wall), so the station wall hugs the stairway and leaves
      // no slot beside it for a player to walk into and get wedged
      const stripHalf = 1.40;
      const perpX = -ent.dz, perpZ = ent.dx;
      const perpLat = perpX * st.rx + perpZ * st.rz;
      const perpAlong = perpX * st.fx + perpZ * st.fz;
      const mdx = ent.x - st.x, mdz = ent.z - st.z;
      const latM = mdx * st.rx + mdz * st.rz;
      const latT = latEnd;
      const alongM = mdx * st.fx + mdz * st.fz;
      const dLat = (latT - latM) / Math.max(0.01, planLen);
      const dAlong = ((ex - ent.x) * st.fx + (ez - ent.z) * st.fz) / Math.max(0.01, planLen);
      let tWall = 1;
      if (Math.abs(latT - latM) > 0.01) tWall = (latWall - latM) / (latT - latM);
      tWall = clamp(tWall, 0, 1);
      const alongWall = alongM + tWall * ((ex - ent.x) * st.fx + (ez - ent.z) * st.fz);
      let g0 = 1e9, g1 = -1e9;
      for (const sg of [-1, 1]) {
        let ux;
        if (Math.abs(dLat) > 0.02) ux = (latWall - latM - sg * stripHalf * perpLat) / dLat;
        else ux = Math.abs(latM + sg * stripHalf * perpLat - latWall) < 2.9 ? 0 : NaN;
        if (!isFinite(ux)) continue;
        ux = clamp(ux, 0, planLen);
        const al = alongM + ux * dAlong + sg * stripHalf * perpAlong;
        if (al < g0) g0 = al;
        if (al > g1) g1 = al;
      }
      const gap = g0 > g1 ? [alongWall - 1.6, alongWall + 1.6] : [g0 - 0.08, g1 + 0.08];
      if (side > 0) gapsPos.push(gap); else gapsNeg.push(gap);
      stairs.push({ ent: ent, topY: topY, planLen: planLen, side: side });
    }
    // outer walls with the stair openings
    stationWallSegments(st, 1, halfW - 0.3, gapsPos, floorY - 0.1, ceilY + 0.3, alongLen / 2, platY + 2.45);
    stationWallSegments(st, -1, halfW - 0.3, gapsNeg, floorY - 0.1, ceilY + 0.3, alongLen / 2, platY + 2.45);
    // side platforms
    platformSlab(st, 5.375, 2.85, platY, st.platLen, [1, 1, 1],
      [{ lat: 3.95, openDir: 'nb' }, { lat: 6.8, openDir: null }]);
    platformSlab(st, -5.375, 2.85, platY, st.platLen, [1, 1, 1],
      [{ lat: -3.95, openDir: 'sb' }, { lat: -6.8, openDir: null }]);
    // only the track-side edge opens; remove the outer-wall edge entries
    S.edges = S.edges.filter(function (e) { return !(e.stId === st.id && Math.abs(Math.abs(e.lat) - 6.8) < 0.05); });
    // tracks: northbound east (+2.6), southbound west (-2.6)
    trackStraight(st, 2.6, railY, -alongLen / 2, alongLen / 2, 1.15);
    trackStraight(st, -2.6, railY, -alongLen / 2, alongLen / 2, -1.15);
    // ceiling + beams + lights (openings cut where the entrance stairs pass
    // through the station ceiling down to the platforms)
    const ceilHoles = [];
    for (let i = 0; i < stairs.length; i++) {
      const q = stairs[i];
      const drop = Math.max(0.5, q.topY - platY);
      const n = Math.ceil(drop / 0.185), runTot = n * 0.29;
      const t = clamp((q.topY - ceilY) / drop, 0, 1);
      const uc = 1.0 + t * runTot;
      let au0 = 1e9, au1 = -1e9, av0 = 1e9, av1 = -1e9;
      for (const du of [-3.4, 3.4]) for (const dv of [-2.8, 2.8]) {
        const px = q.ent.x + q.ent.dx * (uc + du) + (-q.ent.dz) * dv;
        const pz = q.ent.z + q.ent.dz * (uc + du) + q.ent.dx * dv;
        const au = (px - st.x) * st.fx + (pz - st.z) * st.fz;
        const av = (px - st.x) * st.rx + (pz - st.z) * st.rz;
        if (au < au0) au0 = au; if (au > au1) au1 = au;
        if (av < av0) av0 = av; if (av > av1) av1 = av;
      }
      ceilHoles.push({ u0: au0, u1: au1, v0: av0, v1: av1 });
    }
    stationCeilingWithHoles(st, ceilY, halfW, alongLen, ceilHoles);
    for (let a = -70; a <= 70; a += 8) {
      const p = W(st, 0, a);
      Bx(halfW * 2 - 1.0, 0.22, 0.3, p.x, ceilY - 0.22, p.z, yaw, col(0x4c4b47));
    }
    lightsAlong(st, [5.3, -5.3], ceilY - 0.18, 9, [1, 0.96, 0.84]);
    // columns along the outer walls + benches + help point + signs, kept clear
    // of every entrance stair corridor so nothing stands in the stairway
    function inStairCorridor(x, z) {
      for (let i = 0; i < stairs.length; i++) {
        const q = stairs[i];
        const dx = x - q.ent.x, dz = z - q.ent.z;
        const u = dx * q.ent.dx + dz * q.ent.dz;
        const v = dx * (-q.ent.dz) + dz * q.ent.dx;
        if (u > -0.5 && u < q.planLen + 1.9 && Math.abs(v) < 1.66) return true;
      }
      return false;
    }
    for (const side of [-1, 1]) {
      for (let a = -66; a <= 66; a += 11) {
        const cp = W(st, side * 6.35, a);
        if (!inStairCorridor(cp.x, cp.z)) columnAt(st, side * 6.35, a, platY, ceilY);
      }
      for (const ba of [-22, 24]) {
        const bp = W(st, side * 6.4, ba);
        if (!inStairCorridor(bp.x, bp.z)) benchAt(st, side * 6.4, ba, platY, 0);
      }
      const hp = W(st, side * 6.55, 2);
      if (!inStairCorridor(hp.x, hp.z)) {
        Bx(0.24, 1.75, 0.2, hp.x, platY, hp.z, yaw, col(0x1d4f8a));
        signQuad(K.SG, hp.x - st.rx * side * 0.11, platY + 1.1, hp.z - st.rz * side * 0.11, 0.5, 0.44,
          Math.atan2(-st.rx * side, -st.rz * side), 11);
      }
    }
    stationNames(st, 0, [1, -1], platY, platY + 2.45, [-58, -34, -10, 14, 38, 62]);
    hangingSigns(st, 'nb', 4, 5.3, platY, [-44, 0, 44]);
    hangingSigns(st, 'sb', 5, -5.3, platY, [-44, 0, 44]);
    // exit signs to the street at the stair bottoms
    // fare control at platform level (116 St has no crossover): a two-gate
    // turnstile row at the foot of every entrance stair
    for (let i = 0; i < stairs.length; i++) {
      const q = stairs[i];
      const bx = q.ent.x + q.ent.dx * (q.planLen + 0.8);
      const bz = q.ent.z + q.ent.dz * (q.planLen + 0.8);
      const rx = -q.ent.dz, rz = q.ent.dx;
      const yw = Math.atan2(q.ent.dx, q.ent.dz);
      for (const side of [-1, 1]) {
        const cx2 = bx + rx * side * 0.92, cz2 = bz + rz * side * 0.92;
        Bx(0.32, 1.05, 0.86, cx2, platY, cz2, yw, col(0x9a9d9f));
        Bx(0.28, 0.1, 0.78, cx2, platY + 1.05, cz2, yw, col(0x2f6b4b));
        Bx(0.08, 0.08, 0.08, cx2, platY + 1.15, cz2, 0, [0.3, 0.95, 0.5]);
        addBoxCol(cx2, cz2, q.ent.dx, q.ent.dz, 0.18, 0.48, platY, platY + 1.2, 'turnstile');
      }
      Bx(0.05, 0.9, 0.9, bx + rx * 0.35, platY + 0.1, bz + rz * 0.35, yw + 1.1, col(0x8c9094));
    }
    addBoard(st, K, 'nb', '116-nb', 5.3, 0, platY + 2.55, 1.65, 0.78);
    addBoard(st, K, 'sb', '116-sb', -5.3, 0, platY + 2.55, 1.65, 0.78);
    // exit signs near the entrance bottom landings
    for (let i = 0; i < stairs.length; i++) {
      const q = stairs[i];
      const p = W(st, q.side * 5.3, 0);
      const yb = platY + 2.82;
      const ep = W(st, q.side * 5.3, (q.ent.along / Math.abs(q.ent.along || 1)) * 20);
      signQuad(K.SG, ep.x, yb, ep.z, 1.5, 0.42, Math.atan2(st.fx, st.fz), 3);
      signQuad(K.SG, ep.x, yb, ep.z, 1.5, 0.42, Math.atan2(-st.fx, -st.fz), 13);
    }
  }
  // --- 125 St: underground BI-LEVEL, 2 island platforms, 4 tracks, 4/5/6
  function buildBiLevelStation(st) {
    const yaw = Math.atan2(st.fx, st.fz), alongLen = st.boxLen;
    const halfW = st.halfW, platU = st.platU, platL = st.platL;
    const railU = st.railU, railL = st.railL, floorY = st.floorY, ceilU = st.ceilU;
    const ceilL = platU - 1.55;      // underside of the upper-level track slab
    const c0 = W(st, 0, 0);
    // full-height outer walls (both levels, tiled)
    stationWallSegments(st, 1, halfW - 0.3, [], floorY - 0.1, ceilU + 0.3, alongLen / 2, ceilU);
    stationWallSegments(st, -1, halfW - 0.3, [], floorY - 0.1, ceilU + 0.3, alongLen / 2, ceilU);
    // lower level floor (track bed shell)
    Bx(halfW * 2, 0.3, alongLen, c0.x, floorY - 0.3, c0.z, yaw, col(0x2a2c2e));
    // island platforms: upper level has the stairwell opening for the lower
    // core stair, so the two levels stay stacked and both stairs really work
    const lowerDrop = st.mezzY - platL;
    const lowerPlan = 1.0 + Math.max(2, Math.ceil(lowerDrop / 0.185)) * 0.29;
    const hu0 = st.coreDnA - lowerPlan - 0.35, hu1 = st.coreDnA + 0.15;
    const hv0 = 0.01, hv1 = 1.64;
    // upper-level track slab (also the lower-level ceiling): built around the
    // stairwell opening of the lower core stair so the slab never cuts it
    const slabHalfW = halfW - 0.2, slabEnd = alongLen / 2;
    const sh0 = Math.max(-slabEnd, hu0), sh1 = Math.min(slabEnd, hu1);
    const shv0 = hv0 - 0.16, shv1 = hv1 + 0.2;
    function slabPiece(l0, l1, v0, v1) {
      if (l1 - l0 < 0.2 || v1 - v0 < 0.2) return;
      const pc = W(st, (v0 + v1) / 2, (l0 + l1) / 2);
      Bx(v1 - v0, 0.32, l1 - l0, pc.x, ceilL, pc.z, yaw, col(0x55534d));
      addCeil(pc.x, pc.z, st.fx, st.fz, (v1 - v0) / 2, (l1 - l0) / 2, ceilL, 'station-lower');
    }
    slabPiece(-slabEnd, sh0, -slabHalfW, slabHalfW);
    slabPiece(sh1, slabEnd, -slabHalfW, slabHalfW);
    slabPiece(sh0, sh1, -slabHalfW, shv0);
    slabPiece(sh0, sh1, shv1, slabHalfW);
    function upPiece(u0, u1, v0, v1, edge0, edge1) {
      const len = u1 - u0, wid = v1 - v0;
      if (len < 0.15 || wid < 0.15) return;
      const latC = (v0 + v1) / 2, uC = (u0 + u1) / 2;
      const c = W(st, latC, uC);
      addFloor(c.x, c.z, st.fx, st.fz, wid / 2 - 0.02, len / 2 - 0.02, platU, 'platform');
      Bx(wid, 0.36, len, c.x, platU - 0.36, c.z, yaw, col(0x77736b));
      const p1 = W(st, v0, u0), p2 = W(st, v1, u0), p3 = W(st, v1, u1), p4 = W(st, v0, u1);
      hQuad(K.T, [[p1.x, platU + 0.02, p1.z], [p2.x, platU + 0.02, p2.z],
        [p3.x, platU + 0.02, p3.z], [p4.x, platU + 0.02, p4.z]], [1, 1, 1], 1.5);
      if (edge0) {
        const ep = W(st, -1.8 + 0.24, uC);
        Bx(0.46, 0.03, len - 0.1, ep.x, platU + 0.02, ep.z, yaw, col(0xd9aa2c));
      }
      if (edge1) {
        const ep = W(st, 1.8 - 0.24, uC);
        Bx(0.46, 0.03, len - 0.1, ep.x, platU + 0.02, ep.z, yaw, col(0xd9aa2c));
      }
    }
    upPiece(-st.platLen / 2, hu0, -1.8, 1.8, true, true);
    upPiece(hu1, st.platLen / 2, -1.8, 1.8, true, true);
    upPiece(hu0, hu1, -1.8, hv0, true, false);
    upPiece(hu0, hu1, hv1, 1.8, false, false);
    // railings across both ends of the stair well opening in the upper platform
    for (const hu of [hu0, hu1]) {
      const a = W(st, hv0, hu), b = W(st, hv1, hu);
      railSeg(a.x, a.z, b.x, b.z, platU, 1.02, col(0x2f6b4b), 0.9);
      const q = W(st, (hv0 + hv1) / 2, hu);
      addBoxCol(q.x, q.z, st.rx, st.rz, 0.09, (hv1 - hv0) / 2, platU, platU + 1.1, 'stairhole');
    }
    {
      // both kerbs of the upper island platform: safety line 0.35 m off the deck
      const e0 = W(st, -2.15, 0), e1 = W(st, 2.15, 0);
      S.edges.push({ x: e0.x, z: e0.z, fx: st.fx, fz: st.fz, rx: -st.fz, rz: st.fx,
        hl: st.platLen / 2 - 0.3, y: platU, stId: st.id, dir: 'nb', lat: -1.8 });
      S.edges.push({ x: e1.x, z: e1.z, fx: st.fx, fz: st.fz, rx: -st.fz, rz: st.fx,
        hl: st.platLen / 2 - 0.3, y: platU, stId: st.id, dir: 'none', lat: 1.8 });
    }
    platformSlab(st, 0, 3.6, platL, st.platLen, [1, 1, 1],
      [{ lat: 1.8, openDir: 'sb' }, { lat: -1.8, openDir: null }]);
    // four tracks: upper local -3.3 (nb), upper express +3.3; lower local +3.3 (sb), lower express -3.3
    trackStraight(st, -3.3, railU, -alongLen / 2, alongLen / 2, -4.55);
    trackStraight(st, 3.3, railU, -alongLen / 2, alongLen / 2, 4.55);
    trackStraight(st, 3.3, railL, -alongLen / 2, alongLen / 2, 4.55);
    trackStraight(st, -3.3, railL, -alongLen / 2, alongLen / 2, -4.55);
    // upper ceiling (with openings where the stair cores pass through it)
    stationCeilingWithHoles(st, ceilU, halfW, alongLen, [
      { u0: st.coreTopA - 8.0, u1: st.coreTopA - 1.0, v0: -2.15, v1: 0.45 },
      { u0: st.coreDnA - 8.0, u1: st.coreDnA - 1.0, v0: -0.35, v1: 2.25 }
    ]);
    lightsAlong(st, [0], ceilU - 0.18, 8, [1, 0.97, 0.86]);
    // lower level lights hanging from the upper slab
    for (let a = -70; a <= 70; a += 9) {
      const p = W(st, 0, a);
      Bx(0.26, 0.07, 1.8, p.x, ceilL - 0.08, p.z, yaw, [1, 0.95, 0.8], K.G);
    }
    // station name mosaics and direction signs
    stationNames(st, 1, [1, -1], platU, ceilU, [-60, -36, -12, 12, 36, 60]);
    stationNames(st, 1, [1, -1], platL, ceilL, [-60, -36, -12, 12, 36, 60]);
    hangingSigns(st, 'nb', 6, 0, platU, [-48, -10, 58]);
    hangingSigns(st, 'sb', 7, 0, platL, [-48, -10, 58]);
    // columns along both platforms, clear of the stairwell openings
    function inCoreZone(a, lat, level) {
      if (level === 0) {
        if (a > st.coreTopA - 11.5 && a < st.coreTopA + 0.3 && lat > -1.9 && lat < 0.05) return true;
        if (a > hu0 - 0.2 && a < hu1 + 0.2 && lat > 0.0 && lat < 1.85) return true;
      } else {
        if (a > hu0 - 2.0 && a < hu1 + 0.8 && lat > -0.05 && lat < 1.85) return true;
      }
      return false;
    }
    for (let a = -66; a <= 66; a += 12) {
      if (!inCoreZone(a, -1.1, 0)) columnAt(st, -1.1, a, platU, ceilU);
      if (!inCoreZone(a, 1.1, 0)) columnAt(st, 1.1, a, platU, ceilU);
      if (!inCoreZone(a, -1.1, 1)) columnAt(st, -1.1, a, platL, ceilL);
      if (!inCoreZone(a, 1.1, 1)) columnAt(st, 1.1, a, platL, ceilL);
    }
    benchAt(st, -1.2, -30, platU, 0);
    benchAt(st, 1.2, -12, platU, 0);
    benchAt(st, -1.2, -18, platL, 0);
    benchAt(st, 1.2, -42, platL, 0);
    // help point kiosks
    for (const lv of [[platU, -1.3], [platL, 1.3]]) {
      const hp = W(st, lv[1], -2);
      Bx(0.24, 1.75, 0.2, hp.x, lv[0], hp.z, yaw, col(0x1d4f8a));
      signQuad(K.SG, hp.x - st.rx * Math.sign(lv[1]) * 0.11, lv[0] + 1.1, hp.z - st.rz * Math.sign(lv[1]) * 0.11,
        0.5, 0.44, Math.atan2(-st.rx * Math.sign(lv[1]), -st.rz * Math.sign(lv[1])), 11);
    }
    // dynamic countdown boards (upper = uptown, lower = downtown)
    addBoard(st, K, 'nb', '125-nb', 0, 0, platU + 2.55, 1.85, 0.86);
    addBoard(st, K, 'sb', '125-sb', 0, 0, platL + 2.55, 1.85, 0.86);
    // signs for the other platforms: transfer to 4 5, exit to street, elevator
    for (const yy of [platU, platL]) {
      const p = W(st, 0, -34);
      signQuad(K.SG, p.x, yy + 2.72, p.z, 1.7, 0.46, Math.atan2(st.fx, st.fz), 14);
      signQuad(K.SG, p.x, yy + 2.72, p.z, 1.7, 0.46, Math.atan2(-st.fx, -st.fz), 10);
    }
    st._innerSlice = { platU: platU, platL: platL, ceilL: ceilL };
  }
  // --- 3 Av-138 St: underground, 3 tracks (centre express dead-ends), 2 islands
  function buildIsland3Station(st) {
    const yaw = Math.atan2(st.fx, st.fz), alongLen = st.boxLen;
    const halfW = st.halfW, platY = st.platY, railY = st.railY, floorY = st.floorY, ceilY = st.ceilY;
    const c0 = W(st, 0, 0);
    stationWallSegments(st, 1, halfW - 0.3, [], floorY - 0.1, ceilY + 0.3, alongLen / 2, platY + 2.45);
    stationWallSegments(st, -1, halfW - 0.3, [], floorY - 0.1, ceilY + 0.3, alongLen / 2, platY + 2.45);
    Bx(halfW * 2, 0.3, alongLen, c0.x, floorY - 0.3, c0.z, yaw, col(0x2a2c2e));
    // island platforms: north (nb) at -2.85, south (sb) at +2.85
    platformSlab(st, -2.85, 2.6, platY, st.platLen, [1, 1, 1],
      [{ lat: -4.15, openDir: 'nb' }, { lat: -1.55, openDir: null }]);
    platformSlab(st, 2.85, 2.6, platY, st.platLen, [1, 1, 1],
      [{ lat: 4.15, openDir: 'sb' }, { lat: 1.55, openDir: null }]);
    // local tracks at -5.75 / +5.75, centre express track dead-ends at the station
    trackStraight(st, -5.75, railY, -alongLen / 2, alongLen / 2, -6.85);
    trackStraight(st, 5.75, railY, -alongLen / 2, alongLen / 2, 6.85);
    trackStraight(st, 0, railY, -22, alongLen / 2, -1.15);
    // buffer stop at the end of the centre express track
    const buf = W(st, 0, -20.6);
    Bx(2.0, 1.1, 0.4, buf.x, railY - 0.1, buf.z, yaw, col(0x2c2e30));
    Bx(2.2, 0.2, 0.2, buf.x, railY + 0.8, buf.z, yaw, col(0xd8b43c));
    // ceiling (with openings where the stair cores pass through it), beams, lights
    stationCeilingWithHoles(st, ceilY, halfW, alongLen, [
      { u0: st.coreTopA - 7.5, u1: st.coreTopA - 0.5, v0: -4.0, v1: 4.0 }
    ]);
    for (let a = -70; a <= 70; a += 8) {
      const p = W(st, 0, a);
      Bx(halfW * 2 - 1.0, 0.22, 0.3, p.x, ceilY - 0.22, p.z, yaw, col(0x4c4b47));
    }
    lightsAlong(st, [-2.85, 2.85], ceilY - 0.18, 9, [1, 0.96, 0.84]);
    // columns on both islands
    for (const lat of [-2.85, 2.85]) {
      for (let a = -62; a <= 62; a += 12) {
        if (a > 8 && a < 26) continue; // stair core
        columnAt(st, lat, a, platY, ceilY);
      }
      benchAt(st, lat, -26, platY, 0);
      benchAt(st, lat, 42, platY, 0);
      const hp = W(st, lat, 2);
      Bx(0.22, 1.75, 0.2, hp.x, platY, hp.z, yaw, col(0x1d4f8a));
      signQuad(K.SG, hp.x + st.rx * 0.11, platY + 1.1, hp.z + st.rz * 0.11, 0.5, 0.44,
        Math.atan2(st.rx, st.rz), 11);
    }
    stationNames(st, 2, [1, -1], platY, platY + 2.45, [-58, -34, -10, 14, 38, 62]);
    hangingSigns(st, 'nb', 4, -2.85, platY, [-42, 0, 42]);
    hangingSigns(st, 'sb', 5, 2.85, platY, [-42, 0, 42]);
    addBoard(st, K, 'nb', '138-nb', -2.85, 0, platY + 2.55, 1.65, 0.78);
    addBoard(st, K, 'sb', '138-sb', 2.85, 0, platY + 2.55, 1.65, 0.78);
    // exit / transfer signs
    for (const yy of [platY]) {
      const p = W(st, -2.85, -32);
      signQuad(K.SG, p.x, yy + 2.72, p.z, 1.5, 0.42, Math.atan2(st.fx, st.fz), 5);
      const q = W(st, 2.85, 32);
      signQuad(K.SG, q.x, yy + 2.72, q.z, 1.5, 0.42, Math.atan2(-st.fx, -st.fz), 13);
    }
  }
  // mezzanine concourse (in the soil above the station box) with turnstiles,
  // entrance stair landings and stairs/escalator down to the platforms
  function buildMezzanine(st) {
    const mezzY = st.mezzY, mh = 3.3;
    // hall footprint: along the entrance cluster, wider than the platforms
    let alongC = 0, k = 0;
    for (let i = 0; i < st.entrances.length; i++) {
      const ent = st.entrances[i];
      if (ent.type !== 'Stair') continue;
      const dx = ent.x - st.x, dz = ent.z - st.z;
      alongC += dx * st.fx + dz * st.fz; k++;
    }
    alongC = k ? alongC / k : 0;
    if (st.id === '125') alongC = clamp(alongC, 14, 34);
    else alongC = clamp(alongC, -12, 12);
    if (typeof st.hallAlong === 'number') alongC = st.hallAlong;
    const coreTopA = typeof st.coreTopA === 'number' ? st.coreTopA : (st.id === '125' ? alongC + 16.4 : alongC + 11.2);
    const hallLen = st.id === '125' ? 52 : 58;
    const halfL = hallLen / 2, halfW = 8.6;
    const hc = W(st, 0, alongC);
    const yaw = Math.atan2(st.fx, st.fz);
    const ceilY = mezzY + mh;
    // floor + ceiling grids with holes for the stair shafts
    const floorHoles = [];
    function addFloorHole(topA, drop, latC, halfWid) {
      const n = Math.max(2, Math.ceil(drop / 0.185));
      const plan = 1.0 + n * 0.29;
      const u0 = topA - plan - 0.3, u1 = topA + 0.15;
      const cAlong = (u0 + u1) / 2, hLen = (u1 - u0) / 2;
      const p = W(st, latC, cAlong);
      floorHoles.push({ x: p.x, z: p.z, fx: st.fx, fz: st.fz, rx: st.rx, rz: st.rz, hl: hLen, hw: halfWid });
      // guard colliders round the opening, the top mouth stays open
      for (const side of [-1, 1]) {
        const q = W(st, latC + side * halfWid, cAlong);
        addBoxCol(q.x, q.z, st.fx, st.fz, 0.1, hLen + 0.1, mezzY, mezzY + 1.05, 'stairhole');
      }
      const back = W(st, latC, topA - plan - 0.15);
      addBoxCol(back.x, back.z, st.rx, st.rz, 0.12, halfWid, mezzY, mezzY + 1.05, 'stairhole');
    }
    if (st.id === '125') {
      addFloorHole(st.coreTopA, mezzY - st.platU, -0.88, 1.05);
      addFloorHole(st.coreDnA, mezzY - st.platL, 0.88, 1.05);
    } else {
      addFloorHole(st.coreTopA, mezzY - st.platY, -2.85, 0.9);
      addFloorHole(st.coreTopA, mezzY - st.platY, 2.85, 0.9);
    }
    // entrance stair shaft holes in the mezz ceiling around each mouth
    function holeInRect(x, z, r) {
      const dx = x - r.x, dz = z - r.z;
      const u = dx * r.fx + dz * r.fz, v = dx * r.rx + dz * r.rz;
      return Math.abs(u) <= r.hl && Math.abs(v) <= r.hw;
    }
    const ceilingHoles = [], mezzCeilHoles = [];
    for (let i = 0; i < st.entrances.length; i++) {
      const ent = st.entrances[i];
      if (ent.type !== 'Stair') continue;
      // the stair's footprint at the mezz ceiling is near its mouth (hole)
      const tx = ent.x + ent.dx * 2.4, tz = ent.z + ent.dz * 2.4;
      ceilingHoles.push({ x: tx, z: tz, fx: ent.dx, fz: ent.dz, rx: -ent.dz, rz: ent.dx, hl: 4.4, hw: 2.3 });
      // the same opening in the hall's own frame for the analytic ceiling
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (const du of [-4.4, 4.4]) for (const dv of [-2.3, 2.3]) {
        const qx = tx + ent.dx * du + (-ent.dz) * dv, qz = tz + ent.dz * du + ent.dx * dv;
        const qu = (qx - hc.x) * st.fx + (qz - hc.z) * st.fz;
        const qv = (qx - hc.x) * st.rx + (qz - hc.z) * st.rz;
        if (qu < a0) a0 = qu; if (qu > a1) a1 = qu;
        if (qv < b0) b0 = qv; if (qv > b1) b1 = qv;
      }
      mezzCeilHoles.push({ u0: a0, u1: a1, v0: b0, v1: b1 });
      // record stair bottom for the turnstile row (computed for real drop)
      const topY = NY.surfaceY ? NY.surfaceY(ent.x, ent.z) : st.streetY;
      const drop = Math.max(0.5, topY - mezzY);
      const n = Math.ceil(drop / 0.185), planLen = 1.0 + n * 0.29;
      ent._bottom = { x: ent.x + ent.dx * planLen, z: ent.z + ent.dz * planLen, dx: ent.dx, dz: ent.dz };
    }
    // entrance stairs that land outside the hall (3 Av-138 St's real exits sit
    // far out along the streets) get an enclosed corridor each, routed around
    // the other stair tubes to the mezzanine; floor, walls, ceiling, lights.
    // Corridors that cross or meet share an open junction: their side walls are
    // cut away wherever another corridor piece passes through.
    const hallOpenings = { sideP: [], sideN: [], endP: [], endN: [] };
    const connectors = [];
    const pieces = [];
    function localOf(pt) {
      return { u: (pt.x - hc.x) * st.fx + (pt.z - hc.z) * st.fz, v: (pt.x - hc.x) * st.rx + (pt.z - hc.z) * st.rz };
    }
    function worldOf(u, v) { return { x: hc.x + st.fx * u + st.rx * v, z: hc.z + st.fz * u + st.rz * v }; }
    const entStairs = [];
    for (let i = 0; i < st.entrances.length; i++) {
      const ent = st.entrances[i];
      if (ent.type !== 'Stair' || !ent._bottom) continue;
      const topY = NY.surfaceY ? NY.surfaceY(ent.x, ent.z) : st.streetY;
      const drop = Math.max(0.5, topY - mezzY);
      const n = Math.ceil(drop / 0.185), planLen = 1.0 + n * 0.29;
      const b = ent._bottom;
      const P0 = { x: b.x + b.dx * 0.62, z: b.z + b.dz * 0.62 };
      const l0 = localOf(P0);
      const lM = localOf({ x: ent.x, z: ent.z });
      const lE = localOf({ x: ent.x + ent.dx * (planLen + 1.1), z: ent.z + ent.dz * (planLen + 1.1) });
      entStairs.push({
        ent: ent, P0: P0, l0: l0,
        stairDir: { x: ent.dx, z: ent.dz },
        box: {
          u0: Math.min(lM.u, lE.u) - 3.0, u1: Math.max(lM.u, lE.u) + 3.0,
          v0: Math.min(lM.v, lE.v) - 1.9, v1: Math.max(lM.v, lE.v) + 1.9
        }
      });
    }
    function segClearLocal(a, b, ownIdx, finalSeg) {
      const du = b.u - a.u, dv = b.v - a.v;
      const len = Math.hypot(du, dv);
      const nS = Math.max(2, Math.ceil(len / 0.35));
      let entered = false;
      for (let s = 1; s < nS; s++) {
        const t = s / nS;
        const u = a.u + du * t, v = a.v + dv * t;
        for (let k = 0; k < entStairs.length; k++) {
          if (k === ownIdx) continue;
          const bx = entStairs[k].box;
          if (u > bx.u0 && u < bx.u1 && v > bx.v0 && v < bx.v1) return false;
        }
        const inHall = Math.abs(u) <= halfL - 0.05 && Math.abs(v) <= halfW - 0.05;
        if (finalSeg) { if (entered && !inHall) return false; if (inHall) entered = true; }
        else if (inHall) return false;
      }
      return true;
    }
    function routeToHall(idx) {
      const es = entStairs[idx];
      const Lw = { x: es.P0.x + es.stairDir.x * 2.0, z: es.P0.z + es.stairDir.z * 2.0 };
      const lL = localOf(Lw);
      const lG = { u: clamp(es.l0.u, -(halfL - 1.4), halfL - 1.4), v: clamp(es.l0.v, -(halfW - 1.4), halfW - 1.4) };
      let minU = Math.min(lL.u, lG.u) - 6, maxU = Math.max(lL.u, lG.u) + 6;
      let minV = Math.min(lL.v, lG.v) - 6, maxV = Math.max(lL.v, lG.v) + 6;
      for (let k = 0; k < entStairs.length; k++) {
        const bx = entStairs[k].box;
        minU = Math.min(minU, bx.u0 - 2); maxU = Math.max(maxU, bx.u1 + 2);
        minV = Math.min(minV, bx.v0 - 2); maxV = Math.max(maxV, bx.v1 + 2);
      }
      const cell = 1.2;
      const nu = Math.ceil((maxU - minU) / cell) + 1, nv = Math.ceil((maxV - minV) / cell) + 1;
      const N = nu * nv;
      const cIdx = function (ii, jj) { return jj * nu + ii; };
      const cellOf = function (l) {
        return {
          i: clamp(Math.round((l.u - minU) / cell), 0, nu - 1),
          j: clamp(Math.round((l.v - minV) / cell), 0, nv - 1)
        };
      };
      const centerOf = function (ii, jj) { return { u: minU + ii * cell, v: minV + jj * cell }; };
      const sC = cellOf(lL), gC = cellOf(lG);
      const sI = cIdx(sC.i, sC.j), gI = cIdx(gC.i, gC.j);
      const blockedArr = new Uint8Array(N);
      for (let jj = 0; jj < nv; jj++) {
        for (let ii = 0; ii < nu; ii++) {
          const c = centerOf(ii, jj);
          let bl = false;
          for (let k = 0; k < entStairs.length && !bl; k++) {
            if (k === idx) continue;
            const bx = entStairs[k].box;
            if (c.u > bx.u0 && c.u < bx.u1 && c.v > bx.v0 && c.v < bx.v1) bl = true;
          }
          blockedArr[cIdx(ii, jj)] = bl ? 1 : 0;
        }
      }
      blockedArr[sI] = 0; blockedArr[gI] = 0;
      const dist = new Float32Array(N); dist.fill(Infinity);
      const prev = new Int32Array(N); prev.fill(-1);
      const heapI = [], heapD = [];
      function hPush(node, d) {
        heapI.push(node); heapD.push(d);
        let k = heapI.length - 1;
        while (k > 0) {
          const p = (k - 1) >> 1;
          if (heapD[p] <= heapD[k]) break;
          const ti = heapI[p]; heapI[p] = heapI[k]; heapI[k] = ti;
          const td = heapD[p]; heapD[p] = heapD[k]; heapD[k] = td;
          k = p;
        }
      }
      function hPop() {
        const top = heapI[0];
        const lastI = heapI.pop(), lastD = heapD.pop();
        if (heapI.length) {
          heapI[0] = lastI; heapD[0] = lastD;
          let k = 0;
          for (;;) {
            const l = k * 2 + 1, r = l + 1;
            let m = k;
            if (l < heapI.length && heapD[l] < heapD[m]) m = l;
            if (r < heapI.length && heapD[r] < heapD[m]) m = r;
            if (m === k) break;
            const ti = heapI[m]; heapI[m] = heapI[k]; heapI[k] = ti;
            const td = heapD[m]; heapD[m] = heapD[k]; heapD[k] = td;
            k = m;
          }
        }
        return top;
      }
      dist[sI] = 0; hPush(sI, 0);
      const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
      let found = false;
      while (heapI.length) {
        const cur = hPop();
        if (cur === gI) { found = true; break; }
        const ci = cur % nu, cj = (cur - ci) / nu;
        const cd = dist[cur];
        for (let q = 0; q < 8; q++) {
          const ni = ci + nb[q][0], nj = cj + nb[q][1];
          if (ni < 0 || nj < 0 || ni >= nu || nj >= nv) continue;
          const nI = cIdx(ni, nj);
          if (blockedArr[nI] && nI !== gI) continue;
          if (q >= 4 && (blockedArr[cIdx(ci + nb[q][0], cj)] || blockedArr[cIdx(ci, cj + nb[q][1])])) continue;
          const nd = cd + nb[q][2] * cell;
          if (nd < dist[nI] - 1e-4) { dist[nI] = nd; prev[nI] = cur; hPush(nI, nd); }
        }
      }
      const raw = [lL];
      if (found) {
        const cells = [];
        let cur = gI;
        while (cur !== -1 && cur !== sI) { cells.push(cur); cur = prev[cur]; }
        cells.reverse();
        for (let i = 0; i < cells.length; i++) {
          const ci = cells[i] % nu, cj = (cells[i] - ci) / nu;
          const c = centerOf(ci, cj);
          const last = raw[raw.length - 1];
          if (Math.abs(c.u - last.u) + Math.abs(c.v - last.v) > 0.1) raw.push(c);
        }
      }
      raw.push(lG);
      const simp = [raw[0]];
      let ci2 = 0;
      while (ci2 < raw.length - 1) {
        let best = ci2 + 1;
        for (let j = raw.length - 1; j > ci2 + 1; j--) {
          if (segClearLocal(raw[ci2], raw[j], idx, j === raw.length - 1)) { best = j; break; }
        }
        simp.push(raw[best]);
        ci2 = best;
      }
      const wpts = [es.P0, Lw];
      for (let i = 0; i < simp.length; i++) {
        const wp = worldOf(simp[i].u, simp[i].v);
        const last = wpts[wpts.length - 1];
        if (Math.hypot(wp.x - last.x, wp.z - last.z) > 0.1) wpts.push(wp);
      }
      return wpts;
    }
    for (let i = 0; i < entStairs.length; i++) {
      const es = entStairs[i];
      if (Math.abs(es.l0.u) <= halfL - 0.6 && Math.abs(es.l0.v) <= halfW - 0.6) continue;
      const wpts = routeToHall(i);
      es.ent._corr = { P0: es.P0, dir: es.stairDir };
      connectors.push({ ent: es.ent, wpts: wpts });
      S.corridorRoutes.push({ st: st, pts: wpts });
    }
    // corridor pieces (floors, ceilings, lights) first, walls after so every
    // piece can cut the walls of every other at junctions
    let pieceNo = 0;
    for (let ci = 0; ci < connectors.length; ci++) {
      const wpts = connectors[ci].wpts;
      for (let pi = 0; pi < wpts.length - 1; pi++) {
        const A = wpts[pi], B = wpts[pi + 1];
        const dx = B.x - A.x, dz = B.z - A.z, flen = Math.hypot(dx, dz);
        if (flen < 0.2) continue;
        const pdir = { x: dx / flen, z: dz / flen };
        const isFirst = pi === 0, isLast = pi === wpts.length - 2;
        const extA = isFirst ? 0.35 : 1.31;
        let endS = flen + 1.31;
        if (isLast) {
          const lA = localOf(A), lB = localOf(B);
          const du = lB.u - lA.u, dv = lB.v - lA.v;
          let tEnt = 0, face = null, faceCoord = 0;
          if (lA.u > halfL && du < -1e-6) { const t = (halfL - lA.u) / du; if (t > tEnt) { tEnt = t; face = 'endP'; faceCoord = halfL; } }
          else if (lA.u < -halfL && du > 1e-6) { const t = (-halfL - lA.u) / du; if (t > tEnt) { tEnt = t; face = 'endN'; faceCoord = -halfL; } }
          if (lA.v > halfW && dv < -1e-6) { const t = (halfW - lA.v) / dv; if (t > tEnt) { tEnt = t; face = 'sideP'; faceCoord = halfW; } }
          else if (lA.v < -halfW && dv > 1e-6) { const t = (-halfW - lA.v) / dv; if (t > tEnt) { tEnt = t; face = 'sideN'; faceCoord = -halfW; } }
          if (face) {
            endS = flen * tEnt + 0.75;
            const wallHalf = (face === 'sideP' || face === 'sideN') ? halfL + 0.3 : halfW + 0.3;
            const crx = -pdir.z, crz = pdir.x;
            let a0 = 1e9, a1 = -1e9;
            for (const sg of [-1, 1]) {
              const el = localOf({ x: A.x + crx * sg * 1.3, z: A.z + crz * sg * 1.3 });
              let along;
              if (face === 'sideP' || face === 'sideN') {
                if (Math.abs(dv) < 1e-4) along = el.u;
                else along = el.u + ((faceCoord - el.v) / dv) * du;
              } else {
                if (Math.abs(du) < 1e-4) along = el.v;
                else along = el.v + ((faceCoord - el.u) / du) * dv;
              }
              if (along < a0) a0 = along;
              if (along > a1) a1 = along;
            }
            hallOpenings[face].push([clamp(Math.min(a0, a1) - 0.28, -wallHalf, wallHalf), clamp(Math.max(a0, a1) + 0.28, -wallHalf, wallHalf)]);
          }
        }
        const yOff = (pieceNo++) * 0.0009;
        const S0 = { x: A.x - pdir.x * extA, z: A.z - pdir.z * extA };
        const span = endS + extA;
        const mid = { x: S0.x + pdir.x * span / 2, z: S0.z + pdir.z * span / 2 };
        const yawC = Math.atan2(pdir.x, pdir.z);
        const crx = -pdir.z, crz = pdir.x;
        const cwHalf = 1.3, cwW = cwHalf * 2;
        const E0 = { x: S0.x + pdir.x * span, z: S0.z + pdir.z * span };
        // keep the corridor roof under the street above it: the terrain slopes,
        // so each piece's ceiling follows the lowest street over its footprint
        let minSurf = 999;
        for (let ss = 0; ss <= span + 0.1; ss += 1.4) {
          for (const lv of [-1.75, 0, 1.75]) {
            const qx = S0.x + pdir.x * ss + crx * lv, qz = S0.z + pdir.z * ss + crz * lv;
            const sy = NY.surfaceY ? NY.surfaceY(qx, qz) : st.streetY;
            if (sy < minSurf) minSurf = sy;
          }
        }
        const cY = Math.max(mezzY + 2.15, Math.min(ceilY, minSurf - 0.34));
        Bx(cwW + 0.5, 0.3, span + 0.06, mid.x, mezzY - 0.3, mid.z, yawC, col(0x77736b));
        const f1 = { x: S0.x + crx * -cwHalf, z: S0.z + crz * -cwHalf };
        const f2 = { x: S0.x + crx * cwHalf, z: S0.z + crz * cwHalf };
        const f3 = { x: E0.x + crx * cwHalf, z: E0.z + crz * cwHalf };
        const f4 = { x: E0.x + crx * -cwHalf, z: E0.z + crz * -cwHalf };
        hQuad(K.T, [
          [f1.x, mezzY + 0.012 + yOff, f1.z], [f2.x, mezzY + 0.012 + yOff, f2.z],
          [f3.x, mezzY + 0.012 + yOff, f3.z], [f4.x, mezzY + 0.012 + yOff, f4.z]
        ], [1, 1, 1], 1.6);
        addFloor(mid.x, mid.z, pdir.x, pdir.z, cwHalf - 0.04, span / 2, mezzY + yOff, 'corridor');
        Bx(cwW + 0.5, 0.16, span + 0.06, mid.x, cY, mid.z, yawC, col(0xbdb8aa));
        addCeil(mid.x, mid.z, pdir.x, pdir.z, cwHalf, span / 2, cY, 'corridor');
        for (let s = 1.5; s < span - 1; s += 6) {
          const lp = { x: S0.x + pdir.x * s, z: S0.z + pdir.z * s };
          Bx(0.2, 0.05, 1.4, lp.x, cY - 0.05, lp.z, yawC, [1, 0.97, 0.86], K.G);
        }
        pieces.push({ S: S0, E: E0, dir: pdir, perp: { x: crx, z: crz }, len: span, yaw: yawC, cY: cY });
        S.corridors.push({ st: st, x: mid.x, z: mid.z, fx: pdir.x, fz: pdir.z, rx: crx, rz: crz, hw: cwHalf, hl: span / 2, y: mezzY });
      }
    }
    for (let pi = 0; pi < pieces.length; pi++) {
      const pc = pieces[pi];
      for (const side of [-1, 1]) {
        const lat = side * (1.3 + 0.12);
        const step = 0.25;
        let runA = null;
        const flush = function (a, b) {
          if (b - a < 0.18) return;
          const am = (a + b) / 2;
          const wc = { x: pc.S.x + pc.dir.x * am + pc.perp.x * lat, z: pc.S.z + pc.dir.z * am + pc.perp.z * lat };
          Bx(0.22, (pc.cY - mezzY) + 0.4, b - a, wc.x, mezzY - 0.2, wc.z, pc.yaw, col(0x8d8a82));
          addBoxCol(wc.x, wc.z, pc.dir.x, pc.dir.z, 0.12, (b - a) / 2, mezzY - 0.2, pc.cY + 0.12, 'corridorwall');
          const i0 = { x: pc.S.x + pc.dir.x * a + pc.perp.x * side * 1.27, z: pc.S.z + pc.dir.z * a + pc.perp.z * side * 1.27 };
          const i1 = { x: pc.S.x + pc.dir.x * b + pc.perp.x * side * 1.27, z: pc.S.z + pc.dir.z * b + pc.perp.z * side * 1.27 };
          K.T.uvWall(i0.x, i0.z, i1.x, i1.z, mezzY, pc.cY, 2.0, -pc.perp.x * side, -pc.perp.z * side, [1, 1, 1]);
        };
        for (let s = 0; s < pc.len - 0.01; s += step) {
          const sm = s + Math.min(step, pc.len - s) / 2;
          const pt = { x: pc.S.x + pc.dir.x * sm + pc.perp.x * lat, z: pc.S.z + pc.dir.z * sm + pc.perp.z * lat };
          let cut = false;
          for (let oi = 0; oi < pieces.length && !cut; oi++) {
            if (oi === pi) continue;
            const o = pieces[oi];
            const ox = pt.x - o.S.x, oz = pt.z - o.S.z;
            const ou = ox * o.dir.x + oz * o.dir.z;
            const ov = ox * o.perp.x + oz * o.perp.z;
            if (ou > -0.5 && ou < o.len + 0.5 && Math.abs(ov) < 1.3 + 0.32) cut = true;
          }
          if (!cut) {
            const hl0 = localOf(pt);
            if (Math.abs(hl0.u) < halfL - 0.02 && Math.abs(hl0.v) < halfW - 0.02) cut = true;
          }
          if (!cut) {
            if (runA === null) runA = s;
          } else if (runA !== null) {
            flush(runA, s);
            runA = null;
          }
        }
        if (runA !== null) flush(runA, pc.len);
      }
    }
    // grid floor (tile) + solid slabs, skipping the stairwell openings
    const cell = 1.6;
    const nx = Math.ceil(hallLen / cell), nz = Math.ceil(hallLen / cell);
    const colW = Math.ceil(halfW * 2 / cell);
    const x0 = -halfL, z0 = -halfW;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < colW; iz++) {
        const lu = x0 + (ix + 0.5) * cell, lv = z0 + (iz + 0.5) * cell;
        const px = hc.x + st.fx * lu + st.rx * lv, pz = hc.z + st.fz * lu + st.rz * lv;
        let skipF = false, skipC = false;
        for (let h = 0; h < floorHoles.length; h++) if (holeInRect(px, pz, floorHoles[h])) skipF = true;
        for (let h = 0; h < ceilingHoles.length; h++) if (holeInRect(px, pz, ceilingHoles[h])) skipC = true;
        if (!skipF) {
          const cw = Math.min(cell, halfW - (iz + 0.5) * cell + cell / 2);
          Bx(cell, 0.3, cell, px, mezzY - 0.3, pz, yaw, col(0x77736b));
          // tiled floor cell
          const p1 = { x: px - st.fx * cell / 2 - st.rx * cell / 2, z: pz - st.fz * cell / 2 - st.rz * cell / 2 };
          const p2 = { x: px - st.fx * cell / 2 + st.rx * cell / 2, z: pz - st.fz * cell / 2 + st.rz * cell / 2 };
          const p3 = { x: px + st.fx * cell / 2 + st.rx * cell / 2, z: pz + st.fz * cell / 2 + st.rz * cell / 2 };
          const p4 = { x: px + st.fx * cell / 2 - st.rx * cell / 2, z: pz + st.fz * cell / 2 - st.rz * cell / 2 };
          hQuad(K.T, [[p1.x, mezzY + 0.02, p1.z], [p2.x, mezzY + 0.02, p2.z],
            [p3.x, mezzY + 0.02, p3.z], [p4.x, mezzY + 0.02, p4.z]], [1, 1, 1], 1.5);
        }
        if (!skipC) {
          Bx(cell, 0.16, cell, px, ceilY, pz, yaw, col(0xbdb8aa));
          if ((ix + iz) % 4 === 0) Bx(0.2, 0.05, 1.4, px, ceilY - 0.05, pz, yaw, [1, 0.97, 0.86], K.G);
        }
      }
    }
    addCeilWithHoles(hc.x, hc.z, st.fx, st.fz, halfW, halfL, ceilY, mezzCeilHoles, 'mezz');
    S.halls.push({ x: hc.x, z: hc.z, fx: st.fx, fz: st.fz, rx: st.rx, rz: st.rz,
      hw: halfW, hl: halfL, y: mezzY, holes: floorHoles });
    // hall perimeter with tile inner faces, opened where corridors join
    function wallSegments(list, fullHalf) {
      const sorted = list.map(function (a) {
        const lo = Math.min(a[0], a[1]), hi = Math.max(a[0], a[1]);
        return [Math.max(-fullHalf, lo), Math.min(fullHalf, hi)];
      }).filter(function (a) { return a[1] > a[0] + 0.02; }).sort(function (a, b) { return a[0] - b[0]; });
      const runs = [];
      let cur = -fullHalf;
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i][0] > cur + 0.05) runs.push([cur, sorted[i][0]]);
        cur = Math.max(cur, sorted[i][1]);
      }
      if (cur < fullHalf - 0.05) runs.push([cur, fullHalf]);
      return runs;
    }
    for (const side of [-1, 1]) {
      const gaps = side > 0 ? hallOpenings.sideP : hallOpenings.sideN;
      const runs = wallSegments(gaps, halfL + 0.3);
      for (const run of runs) {
        const a = run[0], b = run[1], mid = (a + b) / 2, wlen = b - a;
        if (wlen < 0.08) continue;
        const wx = hc.x + st.fx * mid + st.rx * side * (halfW + 0.15);
        const wz = hc.z + st.fz * mid + st.rz * side * (halfW + 0.15);
        Bx(0.3, mh + 0.3, wlen, wx, mezzY - 0.3, wz, yaw, col(0x77736b));
        // tile face 2 cm proud of the wall box so the two never z-fight
        const pa = { x: hc.x + st.fx * a + st.rx * side * (halfW - 0.02), z: hc.z + st.fz * a + st.rz * side * (halfW - 0.02) };
        const pb = { x: hc.x + st.fx * b + st.rx * side * (halfW - 0.02), z: hc.z + st.fz * b + st.rz * side * (halfW - 0.02) };
        K.T.uvWall(pa.x, pa.z, pb.x, pb.z, mezzY, ceilY, 2.0, -st.rx * side, -st.rz * side, [1, 1, 1]);
        addBoxCol(wx, wz, st.fx, st.fz, 0.15, wlen / 2, mezzY - 0.2, ceilY + 0.12, 'mezzwall');
      }
    }
    for (const end of [-1, 1]) {
      const gaps = end > 0 ? hallOpenings.endP : hallOpenings.endN;
      const runs = wallSegments(gaps, halfW + 0.3);
      for (const run of runs) {
        const a = run[0], b = run[1], mid = (a + b) / 2, wlen = b - a;
        if (wlen < 0.08) continue;
        const ex = hc.x + st.fx * end * (halfL + 0.15) + st.rx * mid;
        const ez = hc.z + st.fz * end * (halfL + 0.15) + st.rz * mid;
        Bx(wlen, mh + 0.3, 0.3, ex, mezzY - 0.3, ez, yaw, col(0x77736b));
        addBoxCol(ex, ez, st.rx, st.rz, 0.15, wlen / 2, mezzY - 0.2, ceilY + 0.12, 'mezzwall');
      }
    }
    // station name mosaics on the mezzanine walls (skipping corridor openings)
    for (const side of [-1, 1]) {
      const gaps = side > 0 ? hallOpenings.sideP : hallOpenings.sideN;
      for (const a of [-16, 0, 16]) {
        let cut = false;
        for (let gi = 0; gi < gaps.length; gi++) if (a + 1.25 > gaps[gi][0] && a - 1.25 < gaps[gi][1]) cut = true;
        if (cut) continue;
        const p = { x: hc.x + st.fx * a + st.rx * side * (halfW - 0.06),
          z: hc.z + st.fz * a + st.rz * side * (halfW - 0.06) };
        signQuad(K.SG, p.x, mezzY + 2.05, p.z, 2.2, 0.55, Math.atan2(-st.rx * side, -st.rz * side),
          st.id === '125' ? 1 : 2);
      }
    }
    // turnstile rows at each entrance stair bottom (in the corridor's own frame
    // where the stair joins a corridor, so the row never blocks the turning)
    for (let i = 0; i < st.entrances.length; i++) {
      const ent = st.entrances[i];
      if (!ent._bottom) continue;
      if (ent._corr) continue; // far corridor stairs stay open (no gate pinch)
      const b = ent._bottom;
      const cr = ent._corr;
      const rdx = cr ? cr.dir.x : b.dx, rdz = cr ? cr.dir.z : b.dz;
      const bx = cr ? cr.P0.x + rdx * 1.15 : b.x + b.dx * 0.8;
      const bz = cr ? cr.P0.z + rdz * 1.15 : b.z + b.dz * 0.8;
      const rx = -rdz, rz = rdx;
      for (const side of [-1, 1]) {
        const cx2 = bx + rx * side * 0.92, cz2 = bz + rz * side * 0.92;
        Bx(0.32, 1.05, 0.86, cx2, mezzY, cz2, Math.atan2(rdx, rdz), col(0x9a9d9f));
        Bx(0.28, 0.1, 0.78, cx2, mezzY + 1.05, cz2, Math.atan2(rdx, rdz), col(0x2f6b4b));
        addBoxCol(cx2, cz2, rdx, rdz, 0.18, 0.48, mezzY, mezzY + 1.2, 'turnstile');
        // little green gate lamp
        Bx(0.08, 0.08, 0.08, cx2, mezzY + 1.15, cz2, 0, [0.3, 0.95, 0.5]);
      }
      // an open gate bar (swung back) across the gap
      Bx(0.05, 0.9, 0.9, bx + rx * 0.35, mezzY + 0.1, bz + rz * 0.35, Math.atan2(rdx, rdz) + 1.1, col(0x8c9094));
    }
    // stairs down to the platforms (and the 125 St escalator core)
    if (st.id === '125') {
      const upA = st.coreTopA, dnA = st.coreDnA;
      const upperDrop = mezzY - st.platU, lowerDrop = mezzY - st.platL;
      buildCoreStair(st, -0.88, upA, upperDrop, st.platU, 1.5, -1);
      buildCoreStair(st, 0.88, dnA, lowerDrop, st.platL, 1.5, -1);
      // signs over the stair core mouths (facing the concourse)
      const su = W(st, -0.88, upA + 0.45), sd = W(st, 0.88, dnA + 0.45);
      signQuad(K.SG, su.x, mezzY + 2.35, su.z, 1.35, 0.4, Math.atan2(st.fx, st.fz), 6);
      signQuad(K.SG, sd.x, mezzY + 2.35, sd.z, 1.35, 0.4, Math.atan2(st.fx, st.fz), 7);
      // transfer + exit + elevator signs on the hall
      const p1 = W(st, 0, alongC + 20);
      signQuad(K.SG, p1.x, mezzY + 2.65, p1.z, 1.8, 0.46, Math.atan2(st.fx, st.fz), 6);
      signQuad(K.SG, p1.x, mezzY + 2.65, p1.z, 1.8, 0.46, Math.atan2(-st.fx, -st.fz), 7);
      const p2 = W(st, -2.5, alongC - 8);
      signQuad(K.SG, p2.x, mezzY + 2.3, p2.z, 1.6, 0.44, Math.atan2(st.fx, st.fz), 14);
      const p3 = W(st, 2.5, alongC - 8);
      signQuad(K.SG, p3.x, mezzY + 2.3, p3.z, 1.6, 0.44, Math.atan2(st.fx, st.fz), 10);
    } else {
      const topA = coreTopA;
      const drop = mezzY - st.platY;
      buildCoreStair(st, -2.85, topA, drop, st.platY, 1.1, -1);
      buildCoreStair(st, 2.85, topA, drop, st.platY, 1.1, -1);
      const su = W(st, -2.85, topA + 0.45), sd = W(st, 2.85, topA + 0.45);
      signQuad(K.SG, su.x, mezzY + 2.35, su.z, 1.35, 0.4, Math.atan2(st.fx, st.fz), 4);
      signQuad(K.SG, sd.x, mezzY + 2.35, sd.z, 1.35, 0.4, Math.atan2(st.fx, st.fz), 5);
      const p1 = W(st, -2.85, alongC + 6);
      signQuad(K.SG, p1.x, mezzY + 2.65, p1.z, 1.7, 0.46, Math.atan2(st.fx, st.fz), 5);
      const p2 = W(st, 2.85, alongC + 6);
      signQuad(K.SG, p2.x, mezzY + 2.65, p2.z, 1.7, 0.46, Math.atan2(-st.fx, -st.fz), 4);
    }
    // hall Help Point
    const hp = W(st, halfW - 1.2, alongC - 6);
    Bx(0.26, 1.8, 0.22, hp.x, mezzY, hp.z, yaw, col(0x1d4f8a));
    signQuad(K.SG, hp.x - st.rx * 0.12, mezzY + 1.1, hp.z - st.rz * 0.12, 0.55, 0.48,
      Math.atan2(-st.rx, -st.rz), 11);
  }
  // a stair from the mezzanine (top) down to a platform (no street apron)
  function buildCoreStair(st, lat, topAlong, drop, botY, width, dirSign) {
    const fx = st.fx * dirSign, fz = st.fz * dirSign;
    const rx = -fz, rz = fx;
    const top = W(st, lat, topAlong);
    const topY = st.mezzY;
    const dx = fx, dz = fz;
    const n = Math.max(2, Math.ceil(drop / 0.185));
    const rise = drop / n, stepRun = 0.29, runTot = n * stepRun, planLen = 1.0 + runTot;
    const yaw = Math.atan2(dx, dz);
    const halfW = width / 2;
    const conc = col(0x8a8780), yellow = col(0xd6a62a);
    function lp(u, v) { return [top.x + dx * u + rx * v, top.z + dz * u + rz * v]; }
    // top landing + bottom landing data (landing reaches a little into the hall
    // so the hall floor and the first steps meet with no gap)
    const tl = lp(0.3, 0);
    addFloor(tl[0], tl[1], dx, dz, halfW - 0.03, 0.7, topY, 'corestair');
    const rc = lp(1.0 + runTot / 2, 0);
    addRamp(rc[0], rc[1], dx, dz, halfW - 0.03, runTot / 2, topY, botY, 'corestair');
    const bl = lp(planLen + 0.55, 0);
    addFloor(bl[0], bl[1], dx, dz, halfW + 0.14, 0.55, botY, 'corestair');
    // slabs and steps
    Bx(width + 0.24, 0.2, 1.5, tl[0], topY - 0.2, tl[1], yaw, conc);
    for (let i = 0; i < n; i++) {
      const u0 = 1.0 + i * stepRun, u1 = u0 + stepRun, yT = topY - (i + 1) * rise;
      const c = lp((u0 + u1) / 2, 0);
      Bx(width + 0.02, 0.2, stepRun + 0.02, c[0], yT - 0.2, c[1], yaw, conc);
      const ns = lp(u0 + 0.035, 0);
      Bx(width, 0.012, 0.07, ns[0], yT + 0.002, ns[1], yaw, yellow);
      if (i % 7 === 0) {
        const side = (i / 7) % 2 ? 1 : -1;
        const lpz = lp(u0 + 0.16, side * (halfW + 0.02));
        Bx(0.05, 0.1, 0.42, lpz[0], yT + 1.45, lpz[1], yaw, [1, 0.95, 0.82], K.G);
      }
    }
    Bx(width + 0.24, 0.16, 1.1, bl[0], botY - 0.16, bl[1], yaw, conc);
    // side walls + tile faces + colliders
    const u0w = -0.2, u1w = planLen + 0.9, wl = u1w - u0w;
    for (const side of [-1, 1]) {
      const c = lp((u0w + u1w) / 2, side * (halfW + 0.11));
      Bx(0.22, topY - botY + 0.5, wl, c[0], botY - 0.3, c[1], yaw, conc);
      // tile face 2 cm proud of the wall box so the two never z-fight
      const inv = side * (halfW - 0.02);
      const a = lp(u0w, inv), b = lp(u1w, inv);
      K.T.uvWall(a[0], a[1], b[0], b[1], botY - 0.05, topY + 0.02, 2.0, -rx * side, -rz * side, [1, 1, 1]);
      addBoxCol(c[0], c[1], dx, dz, 0.12, wl / 2, botY - 0.2, topY + 1.1, 'core');
    }
  }

  // ---- tunnels (real alignment under the river, rails, lights, signals) ----
  function inStationSpan(route, s) {
    for (let i = 0; i < S.stations.length; i++) {
      const st = S.stations[i];
      if (Math.abs(s - st.stopS) < st.boxLen / 2 + 0.5) return true;
    }
    return false;
  }
  function buildTunnels(root, route, stations) {
    const CHUNK = 110;
    const total = route.total;
    const nChunks = Math.ceil(total / CHUNK);
    const chunkMap = new Map();
    const tileC = [1, 1, 1], wallC = col(0x62615b), darkC = col(0x232527), ceilC = col(0x54534e);
    const steel = col(0x8c9094), tieC = col(0x3a342c), railC = col(0x9a9ea1);
    const glowC = [1, 0.94, 0.78];
    const step = 2.4;
    for (let s = 0; s < total - 0.5; s += step) {
      const s1 = Math.min(total, s + step);
      if (inStationSpan(route, (s + s1) / 2)) continue;
      const ci = Math.floor(s / CHUNK);
      let ch = chunkMap.get(ci);
      if (!ch) {
        const group = new THREE.Group();
        group.name = 'nyc-subway-tunnel-' + ci;
        root.add(group);
        useKit(newKit());
        ch = { group: group, kit: K, ci: ci, s0: ci * CHUNK, s1: Math.min(total, (ci + 1) * CHUNK), cx: 0, cz: 0, n: 0 };
        chunkMap.set(ci, ch);
      }
      useKit(ch.kit);
      const a = route.at(s), b = route.at(s1);
      const am = route.at(s), bm = route.at(s1);
      const yA0 = Math.min(a.yNB, a.ySB) - 0.55, yA1 = Math.max(a.yNB, a.ySB) + 4.45;
      const yB0 = Math.min(b.yNB, b.ySB) - 0.55, yB1 = Math.max(b.yNB, b.ySB) + 4.45;
      function edge(p, y, side) {
        return [p.x + p.rx * p.halfW * side, y, p.z + p.rz * p.halfW * side];
      }
      // walls (both sides), floor, ceiling — tiled lower band + concrete
      for (const side of [-1, 1]) {
        const a0 = edge(a, yA0, side), a1 = edge(a, yA1, side);
        const b0 = edge(b, yB0, side), b1 = edge(b, yB1, side);
        const nx = -a.rx * side, nz = -a.rz * side;
        tQuadV(K.B, [a0, b0, b1, a1], [nx, 0, nz], wallC);
        // tiled dado along the lower 1.7 m, 3 cm proud of the wall face
        const dY0 = yA0 + 0.55, dY1 = yA0 + 2.1;
        const edgeIn = function (p, y, sd) {
          const wd = p.halfW - 0.03;
          return [p.x + p.rx * wd * sd, y, p.z + p.rz * wd * sd];
        };
        const e0 = edgeIn(a, dY0, side), e1 = edgeIn(a, dY1, side);
        const f0 = edgeIn(b, dY0, side), f1 = edgeIn(b, dY1, side);
        K.T.uvWall(e0[0], e0[2], f0[0], f0[2], dY0, dY1, 2.0, nx, nz, [0.86, 0.86, 0.82]);
        K.T.uvWall(f0[0], f0[2], e0[0], e0[2], dY1, Math.max(dY1 + 0.1, dY0 + 2.1), 2.0, nx, nz, [0.86, 0.86, 0.82]);
      }
      const fa = [a.x - a.rx * a.halfW, yA0, a.z - a.rz * a.halfW], fb = [a.x + a.rx * a.halfW, yA0, a.z + a.rz * a.halfW];
      const fc = [b.x + b.rx * b.halfW, yB0, b.z + b.rz * b.halfW], fd = [b.x - b.rx * b.halfW, yB0, b.z - b.rz * b.halfW];
      hQuad(K.B, [fa, fb, fc, fd], darkC, 4, null);
      const ca = [a.x - a.rx * a.halfW, yA1, a.z - a.rz * a.halfW], cb = [a.x + a.rx * a.halfW, yA1, a.z + a.rz * a.halfW];
      const cc = [b.x + b.rx * b.halfW, yB1, b.z + b.rz * b.halfW], cd = [b.x - b.rx * b.halfW, yB1, b.z - b.rz * b.halfW];
      tQuadV(K.B, [ca, cb, cc, cd], [0, -1, 0], ceilC);
      // structural rings every 8 m
      if (Math.floor(s / 8) !== Math.floor((s + step) / 8)) {
        for (const side of [-1, 1]) {
          const p0 = edge(a, yA0, side), p1 = edge(a, yA1, side);
          const mx = (p0[0] + p1[0]) / 2, mz = (p0[2] + p1[2]) / 2;
          Bx(0.34, yA1 - yA0, 0.36, mx, yA0, mz, Math.atan2(a.tx, a.tz), col(0x44433e));
        }
        // a ceiling rib crossing the tunnel
        Bx(a.halfW * 2, 0.28, 0.4, a.x, yA1 - 0.28, a.z, Math.atan2(a.tx, a.tz), col(0x44433e));
      }
      // tunnel lights every ~14 m, alternating sides
      if (Math.floor(s / 14) !== Math.floor((s + step) / 14)) {
        const side = Math.floor(s / 14) % 2 ? 1 : -1;
        const lx = a.x + a.rx * a.halfW * side * 0.68, lz = a.z + a.rz * a.halfW * side * 0.68;
        Bx(0.2, 0.07, 1.2, lx, yA1 - 0.2, lz, Math.atan2(a.tx, a.tz), glowC, K.G);
      }
      // both local tracks (rails, ties, third rail) through the tunnel
      for (const dir of ['nb', 'sb']) {
        const ta = trackAt(route, s, dir), tb = trackAt(route, s1, dir);
        const rightX = dir === 'nb' ? a.rx : -a.rx, rightZ = dir === 'nb' ? a.rz : -a.rz;
        const col2 = dir === 'nb' ? a : a;
        // track bed under this track (both stacked levels between 125 and 138
        // have their own bed, so a floating pair of rails never hangs in air)
        {
          const bA = [ta.x - rightX * 1.45, ta.y - 0.4, ta.z - rightZ * 1.45];
          const bB = [ta.x + rightX * 1.45, ta.y - 0.4, ta.z + rightZ * 1.45];
          const bC = [tb.x + rightX * 1.45, tb.y - 0.4, tb.z + rightZ * 1.45];
          const bD = [tb.x - rightX * 1.45, tb.y - 0.4, tb.z - rightZ * 1.45];
          hQuad(K.B, [bA, bB, bC, bD], col(0x292b2c), 2, null);
        }
        const tieEvery = Math.floor(s / 1.4) !== Math.floor((s + step) / 1.4);
        if (tieEvery) {
          // tie quad across the track
          const hw = 1.15;
          const p0 = [ta.x - rightX * hw, ta.y - 0.24, ta.z - rightZ * hw];
          const p1 = [ta.x + rightX * hw, ta.y - 0.24, ta.z + rightZ * hw];
          const p2 = [tb.x + rightX * hw, tb.y - 0.24, tb.z + rightZ * hw];
          const p3 = [tb.x - rightX * hw, tb.y - 0.24, tb.z - rightZ * hw];
          hQuad(K.B, [p0, p1, p2, p3], tieC, 2, null);
        }
        for (const gs of [-0.7175, 0.7175]) {
          const rA = [ta.x + rightX * gs, ta.y - 0.04, ta.z + rightZ * gs];
          const rB = [tb.x + rightX * gs, tb.y - 0.04, tb.z + rightZ * gs];
          const rC = [tb.x + rightX * (gs + 0.05), tb.y - 0.04, tb.z + rightZ * (gs + 0.05)];
          const rD = [ta.x + rightX * (gs + 0.05), ta.y - 0.04, ta.z + rightZ * (gs + 0.05)];
          hQuad(K.B, [rA, rD, rC, rB], railC, 2, null);
        }
        // third rail on the outer side of the track + cover board
        const g3 = dir === 'nb' ? 1.32 : 1.32;
        const pA = [ta.x + rightX * g3, ta.y + 0.1, ta.z + rightZ * g3];
        const pB = [tb.x + rightX * g3, tb.y + 0.1, tb.z + rightZ * g3];
        const pC = [tb.x + rightX * (g3 + 0.18), tb.y + 0.1, tb.z + rightZ * (g3 + 0.18)];
        const pD = [ta.x + rightX * (g3 + 0.18), ta.y + 0.1, ta.z + rightZ * (g3 + 0.18)];
        hQuad(K.B, [pA, pD, pC, pB], col(0x6b6554), 2, null);
        const qA = [ta.x + rightX * g3, ta.y + 0.26, ta.z + rightZ * g3];
        const qB = [tb.x + rightX * g3, tb.y + 0.26, tb.z + rightZ * g3];
        const qC = [tb.x + rightX * (g3 + 0.32), tb.y + 0.26, tb.z + rightZ * (g3 + 0.32)];
        const qD = [ta.x + rightX * (g3 + 0.32), ta.y + 0.26, ta.z + rightZ * (g3 + 0.32)];
        hQuad(K.B, [qA, qD, qC, qB], col(0x6f5a3f), 2, null);
      }
      // block signals every ~90 m: a red or green lamp on the wall
      if (Math.floor(s / 90) !== Math.floor((s + step) / 90)) {
        const side = Math.floor(s / 90) % 2 ? 1 : -1;
        const sx = a.x + a.rx * a.halfW * side * 0.86, sz = a.z + a.rz * a.halfW * side * 0.86;
        Bx(0.36, 0.86, 0.26, sx, yA0 + 2.0, sz, Math.atan2(a.tx, a.tz), col(0x1d1f20));
        const green = (Math.floor(s / 90) % 2) === 0;
        Bx(0.14, 0.14, 0.14, sx - a.rx * side * 0.17, yA0 + 2.55, sz - a.rz * side * 0.17, 0,
          green ? [0.25, 0.95, 0.45] : [0.95, 0.25, 0.18]);
        Bx(0.1, 0.1, 0.1, sx - a.rx * side * 0.17, yA0 + 2.2, sz - a.rz * side * 0.17, 0, col(0x353331));
      }
      ch.n++;
      ch.cx += (a.x + b.x) / 2; ch.cz += (a.z + b.z) / 2; ch.cy = (yA0 + yA1) / 2;
    }
    chunkMap.forEach(function (ch) {
      if (!ch.n) { ch.group.parent.remove(ch.group); return; }
      ch.cx /= ch.n; ch.cz /= ch.n;
      finishKit(ch.kit, ch.group, 'nyc-subway-tunnel-' + ch.ci, null);
      // bounding radius for the visibility pass
      ch.r = Math.max(40, (ch.s1 - ch.s0) / 2 + 18);
      S.chunks.push(ch);
      ch.group.visible = false;
    });
  }
  // ---- platform countdown boards -----------------------------------------
  function addBoard(st, kit, dir, id, lat, along, y, w, h) {
    const group = S.currentGroup;
    if (!group) return;
    const cv = document.createElement('canvas'); cv.width = 384; cv.height = 176;
    const ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
    const geo = new THREE.PlaneGeometry(w, h);
    const p = W(st, lat, along);
    const yaw = Math.atan2(st.fx, st.fz);
    const m1 = new THREE.Mesh(geo, mat);
    m1.position.set(p.x, y + h / 2, p.z); m1.rotation.y = yaw;
    const m2 = new THREE.Mesh(geo, mat);
    m2.position.set(p.x, y + h / 2, p.z); m2.rotation.y = yaw + Math.PI;
    m1.name = 'nyc-subway-board-' + id; m2.name = 'nyc-subway-board-' + id;
    group.add(m1); group.add(m2);
    S.boards.push({
      id: id, st: st, dir: dir, lat: lat, along: along, y: y, w: w, h: h,
      cv: cv, ctx: ctx, tex: tex, mat: mat, meshes: [m1, m2], lastKey: ''
    });
  }
  function drawBoardText(b) {
    const ctx = b.ctx, w = 384, h = 176, st = b.st;
    ctx.fillStyle = '#07100d'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2a3a33'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, w - 8, h - 8);
    // header: bullets + station name + direction
    let bx = 34;
    for (let i = 0; i < st.data.bullets.length; i++) {
      bullet(ctx, bx, 26, 13, st.data.bullets[i], GREEN);
      bx += 31;
    }
    ctx.fillStyle = '#f0f4ef'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 18px Arial, Helvetica, sans-serif';
    ctx.fillText(st.data.sign + (b.dir === 'nb' ? ' · Uptown' : ' · Downtown'), Math.max(bx, 86), 26);
    ctx.strokeStyle = '#30443b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(12, 44); ctx.lineTo(w - 12, 44); ctx.stroke();
    // the two next trains from the real train state
    const rows = boardRows(st, b.dir);
    for (let i = 0; i < 2; i++) {
      const y = 68 + i * 48;
      const r = rows[i];
      ctx.fillStyle = i === 0 ? '#102019' : '#0b1512';
      ctx.fillRect(12, y - 20, w - 24, 42);
      ctx.fillStyle = '#9eb1a6'; ctx.font = 'bold 13px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'left'; ctx.fillText(String(i + 1), 20, y + 1);
      bullet(ctx, 54, y + 1, 15, '6', GREEN);
      if (r) {
        ctx.fillStyle = '#f4f7f2'; ctx.font = 'bold 17px Arial, Helvetica, sans-serif';
        ctx.fillText(r.station, 82, y - 6);
        ctx.fillStyle = '#aab8ae'; ctx.font = 'bold 12px Arial, Helvetica, sans-serif';
        ctx.fillText(r.dest, 82, y + 12);
        ctx.textAlign = 'right';
        ctx.fillStyle = r.min <= 0 ? '#ffd24a' : '#ffffff';
        ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
        ctx.fillText(r.min <= 0 ? 'DUE' : (r.min + ' MIN'), w - 22, y + 1);
      } else {
        ctx.fillStyle = '#8fa397'; ctx.font = 'bold 15px Arial, Helvetica, sans-serif';
        ctx.fillText('No train due', 84, y + 1);
      }
    }
  }
  function refreshBoards(force) {
    for (let i = 0; i < S.boards.length; i++) {
      const b = S.boards[i];
      const rows = boardRows(b.st, b.dir);
      const key = rows.map(function (r) { return r ? r.station + '|' + r.min : '-'; }).join(';');
      if (!force && key === b.lastKey) continue;
      b.lastKey = key;
      drawBoardText(b);
      b.tex.needsUpdate = true;
    }
  }

  // ---- trains -------------------------------------------------------------
  const CAR_LEN = 15.4, CAR_HALF = 7.7, CAR_FLOOR_RAIL = 1.05, CAR_COUNT = 8;
  const NB_LIST = SIX_UP.slice();
  const SB_LIST = ['3 Av-138 St'].concat(SIX_DOWN);

  function makeCarTemplate() {
    const b = new S.NY.Build();
    const P = function (w, h, d, x, yBase, z, c) {
      b.add(G2.plain, x, yBase + h / 2, z, w, h, d, 0, c);
    };
    const steel = [0.66, 0.69, 0.72], steelD = [0.46, 0.49, 0.52], roofC = [0.58, 0.61, 0.64];
    const cream = [0.86, 0.86, 0.80], orange = [0.82, 0.45, 0.16], floorC = [0.20, 0.22, 0.24];
    const glassC = [0.16, 0.20, 0.25], redC = [0.95, 0.16, 0.12], whiteC = [1, 0.97, 0.86];
    // floor slab (top at y = 0 = the car floor)
    P(2.72, 0.16, 15.4, 0, -0.16, 0, floorC);
    // underframe / bogies
    P(2.2, 0.34, 2.6, 0, -0.55, -5.0, steelD);
    P(2.2, 0.34, 2.6, 0, -0.55, 5.0, steelD);
    // right (+x) wall with two door openings at z = ±3.85
    const doorZ = [-3.85, 3.85], doorHalf = 0.66, doorH = 1.98;
    const solidR = [[-7.7, -4.51], [-3.19, 3.19], [4.51, 7.7]];
    const solidL = [[-7.7, 7.7]];
    for (const seg of solidR) {
      const len = seg[1] - seg[0], mid = (seg[0] + seg[1]) / 2;
      P(0.12, 0.95, len, 1.30, 0, mid, steel);
      // interior liner on the solid lower band
      P(0.03, 0.90, len - 0.06, 1.232, 0.01, mid, cream);
    }
    for (const seg of solidL) {
      const len = seg[1] - seg[0], mid = (seg[0] + seg[1]) / 2;
      P(0.12, 0.95, len, -1.30, 0, mid, steel);
      P(0.03, 0.90, len - 0.06, -1.232, 0.01, mid, cream);
    }
    // upper wall band both sides (above the windows)
    P(0.12, 1.0, 15.4, 1.30, 2.0, 0, steel);
    P(0.12, 1.0, 15.4, -1.30, 2.0, 0, steel);
    P(0.03, 0.34, 15.3, 1.232, 2.0, 0, cream);
    P(0.03, 0.34, 15.3, -1.232, 2.0, 0, cream);
    // vertical posts between the windows + at solid edges
    function postsFor(list, side, x) {
      for (const seg of list) {
        const n = Math.max(1, Math.round((seg[1] - seg[0]) / 1.7));
        for (let i = 0; i <= n; i++) {
          const z = lerp(seg[0] + 0.09, seg[1] - 0.09, i / n);
          P(0.14, 1.05, 0.16, x, 0.95, z, steel);
        }
      }
    }
    postsFor(solidR, 1, 1.31);
    postsFor(solidL, -1, -1.31);
    // closed left-side door panels (slightly proud, with a small window)
    for (const zc of doorZ) {
      P(0.05, doorH, 0.66, -1.36, 0, zc - 0.33, steelD);
      P(0.05, doorH, 0.66, -1.36, 0, zc + 0.33, steelD);
      P(0.04, 0.62, 0.46, -1.385, 1.10, zc - 0.33, glassC);
      P(0.04, 0.62, 0.46, -1.385, 1.10, zc + 0.33, glassC);
    }
    // door sill / floor edge at the right doorways
    for (const zc of doorZ) P(0.16, 0.04, 1.34, 1.31, -0.01, zc, steelD);
    // end walls (solid, with a centre door panel and window) at z = ±7.64
    for (const e of [-1, 1]) {
      P(2.72, 3.0, 0.12, 0, 0, e * 7.64, steel);
      P(2.44, 2.15, 0.03, 0, 0.02, e * 7.56, cream);
      P(0.92, 1.96, 0.06, 0, 0.04, e * 7.535, steelD);
      P(0.52, 0.7, 0.045, 0, 1.15, e * 7.525, glassC);
      // cab end cap: windshield + lights (middle cars have this hidden inside
      // the touching neighbour; the lead and tail cars show it)
      P(1.9, 0.72, 0.05, 0, 1.28, e * 7.72, glassC);
      P(0.26, 0.18, 0.04, -0.86, 0.42, e * 7.72, e > 0 ? whiteC : redC);
      P(0.26, 0.18, 0.04, 0.86, 0.42, e * 7.72, e > 0 ? whiteC : redC);
      P(0.3, 0.16, 0.03, 0, 1.02, e * 7.735, [0.85, 0.88, 0.85]);
    }
    // roof + roof equipment
    P(2.72, 0.24, 15.4, 0, 3.0, 0, roofC);
    P(0.34, 0.16, 15.4, 1.19, 3.0, 0, steel);
    P(0.34, 0.16, 15.4, -1.19, 3.0, 0, steel);
    P(1.45, 0.32, 2.5, 0, 3.24, -4.2, steelD);
    P(1.45, 0.32, 2.5, 0, 3.24, 4.2, steelD);
    P(0.7, 0.12, 0.7, 0, 3.56, -4.2, steel);
    P(0.7, 0.12, 0.7, 0, 3.56, 4.2, steel);
    // interior ceiling + light strips
    P(2.5, 0.08, 15.2, 0, 2.32, 0, cream);
    for (const z of [-5.6, -2.8, 0, 2.8, 5.6]) P(0.46, 0.04, 2.6, 0, 2.285, z, [1, 1, 0.96]);
    // longitudinal seats along both walls between the doors (orange R62A-like)
    const seatRanges = [[-7.1, -4.65], [-3.05, -0.85], [0.85, 3.05], [4.65, 7.1]];
    for (const side of [-1, 1]) {
      for (const r of seatRanges) {
        const len = r[1] - r[0], mid = (r[0] + r[1]) / 2;
        P(0.36, 0.42, len, side * 1.06, 0, mid, steelD);
        P(0.42, 0.10, len - 0.06, side * 1.02, 0.42, mid, orange);
        P(0.07, 0.56, len - 0.06, side * 1.21, 0.42, mid, orange);
      }
      // yellow/orange end grab rails
      for (const z of [-4.55, -3.15, 3.15, 4.55]) P(0.05, 2.32, 0.05, side * 0.62, 0, z, [0.92, 0.72, 0.24]);
      // overhead handrail
      P(0.045, 0.045, 14.6, side * 0.6, 2.12, 0, [0.62, 0.65, 0.67]);
    }
    // the four sliding door panels (two per doorway on the +x side), recorded
    // so the train update can slide their vertices into the wall pockets
    const panels = [];
    for (let di = 0; di < doorZ.length; di++) {
      const zc = doorZ[di];
      for (const sd of [-1, 1]) {
        const v0 = b.v;
        const pz = zc + sd * 0.33;
        P(0.05, doorH, 0.66, 1.34, 0, pz, steel);
        // a narrow window in the panel (same vertices range, another box)
        const v1 = b.v;
        P(0.035, 0.60, 0.44, 1.37, 1.10, pz, glassC);
        panels.push({ v0: v0, count: 24, v1: v1, count1: 24, sd: sd });
      }
    }
    const pos = b.p.take(), nor = b.n.take(), colr = b.c.take(), idx = b.i.take();
    // mirror the car in local x so its doors sit on the train's RIGHT side
    // (local +z is the direction of travel, and in three.js that puts local
    // +x on the left; the platform side at every modeled stop is the right)
    for (let k = 0; k < pos.length; k += 3) { pos[k] = -pos[k]; nor[k] = -nor[k]; }
    for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    // capture the base z of every panel vertex
    for (let i = 0; i < panels.length; i++) {
      const pn = panels[i];
      pn.base = new Float32Array(pn.count + pn.count1);
      for (let k = 0; k < pn.count; k++) pn.base[k] = pos[(pn.v0 + k) * 3 + 2];
      for (let k = 0; k < pn.count1; k++) pn.base[pn.count + k] = pos[(pn.v1 + k) * 3 + 2];
    }
    return { pos: pos, nor: nor, col: colr, idx: idx, panels: panels, doorZ: doorZ, doorH: doorH };
  }
  function makeCarMesh(tpl, mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tpl.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(tpl.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tpl.col), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(tpl.idx), 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = 'nyc-subway-car';
    m.frustumCulled = true;
    return m;
  }
  function applyCarDoorVertices(car, amt) {
    const g = car.mesh.geometry, pos = g.attributes.position.array;
    const panels = car.tpl.panels;
    for (let i = 0; i < panels.length; i++) {
      const pn = panels[i];
      const shift = pn.sd * 0.62 * amt;
      for (let k = 0; k < pn.count; k++) pos[(pn.v0 + k) * 3 + 2] = pn.base[k] + shift;
      for (let k = 0; k < pn.count1; k++) pos[(pn.v1 + k) * 3 + 2] = pn.base[pn.count + k] + shift;
    }
    g.attributes.position.needsUpdate = true;
  }
  function buildTrains(root) {
    const tpl = makeCarTemplate();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4 });
    S.trainMat = mat;
    const route = S.route;
    const total = route.total;
    const halfConsist = (CAR_COUNT - 1) / 2 * CAR_LEN;
    S.halfConsist = halfConsist;
    S.trainMinS = halfConsist + 1.5;
    S.trainMaxS = total - halfConsist - 1.5;
    const defs = [
      { dir: 'nb', s: clamp(S.stations[0].stopS, S.trainMinS, S.trainMaxS), mode: 'stop', stopStation: S.stations[0], dwell: 10.0, doors: 1 },
      { dir: 'nb', s: clamp(S.stations[2].stopS - 140, S.trainMinS, S.trainMaxS), mode: 'run' },
      { dir: 'sb', s: clamp(S.stations[2].stopS, S.trainMinS, S.trainMaxS), mode: 'stop', stopStation: S.stations[2], dwell: 10.0, doors: 1 },
      { dir: 'sb', s: clamp(S.stations[0].stopS + 150, S.trainMinS, S.trainMaxS), mode: 'run' }
    ];
    for (let ti = 0; ti < defs.length; ti++) {
      const d = defs[ti];
      const tr = {
        id: ti, service: '6', dir: d.dir, s: d.s, v: 0, mode: d.mode || 'run',
        stopStation: d.stopStation || null, dwell: d.dwell || 0, doorsOpen: d.doors || 0, doorTarget: d.doors || 0,
        cars: [], lastIdx: -1, nextIdx: 0, annNext: '', annArrive: '', annClose: '',
        dest: d.dir === 'nb' ? 'Pelham Bay Park' : 'Brooklyn Bridge-City Hall',
        dirText: d.dir === 'nb' ? 'Uptown & The Bronx' : 'Downtown & Brooklyn',
        lastStation: d.stopStation ? d.stopStation.id : '', servedId: '',
        needArrive: !!d.stopStation, stripCv: null, stripCtx: null, stripTex: null,
        destCv: null, destCtx: null, destTex: null, stripMesh: null, destMesh: null,
        stripQuads: [], destQuads: [], dispText: '', lastDoorAmt: d.doors || 0, tailWait: 0
      };
      for (let ci = 0; ci < CAR_COUNT; ci++) {
        const mesh = makeCarMesh(tpl, mat);
        root.add(mesh);
        const car = { mesh: mesh, tpl: tpl, x: 0, y: 0, z: 0, yaw: 0, floorY: 0, oldX: 0, oldZ: 0, oldY: 0 };
        tr.cars.push(car);
        S.carMeshes.push(mesh);
      }
      makeTrainDisplays(tr, root);
      S.trains.push(tr);
    }
    // put the cars at their first positions
    for (let ti = 0; ti < S.trains.length; ti++) updateTrainCars(S.trains[ti], route, 0);
    S.trains.forEach(function (tr) { updateTrainDisplays(tr); setTrainDoors(tr); });
    alignTrainsToClock();
  }
  // ---- shared timetable -------------------------------------------------------
  // Every phone runs the subway simulation itself. A train used to be wherever
  // the phone that joined first had driven it by then, so a player riding a car
  // showed up on everybody else's screen in an empty tunnel. The timetable is
  // now started from the wall clock (top of the hour, in half-second steps) and
  // fast-forwarded at load: two players in the room have their trains in the
  // same place, so a rider is seen inside the car she is riding.
  const TRAIN_CLOCK_PERIOD = 3600000;
  function alignTrainsToClock() {
    if (!S.trains.length || !S.route) return;
    S.wallAt = Date.now();
    const step = 0.5;
    const steps = Math.floor(((Date.now() % TRAIN_CLOCK_PERIOD) / 1000) / step);
    if (steps < 2) return;
    S.warming = true;
    try {
      for (let k = 0; k < steps; k++) {
        for (let i = 0; i < S.trains.length; i++) updateTrain(S.trains[i], step, S.route);
      }
    } finally { S.warming = false; }
    for (let i = 0; i < S.trains.length; i++) {
      const tr = S.trains[i];
      updateTrainCars(tr, S.route, 0);
      tr.lastDoorAmt = tr.doorsOpen;
      setTrainDoors(tr);
      updateTrainDisplays(tr);
    }
  }
  function makeTrainDisplays(tr, root) {
    // interior strip map (2 per car) and exterior destination boards (2 per car)
    tr.stripCv = document.createElement('canvas'); tr.stripCv.width = 1024; tr.stripCv.height = 176;
    tr.stripCtx = tr.stripCv.getContext('2d');
    tr.stripTex = new THREE.CanvasTexture(tr.stripCv);
    tr.stripTex.anisotropy = 2;
    if (THREE.sRGBEncoding !== undefined) tr.stripTex.encoding = THREE.sRGBEncoding;
    tr.destCv = document.createElement('canvas'); tr.destCv.width = 512; tr.destCv.height = 80;
    tr.destCtx = tr.destCv.getContext('2d');
    tr.destTex = new THREE.CanvasTexture(tr.destCv);
    tr.destTex.anisotropy = 2;
    if (THREE.sRGBEncoding !== undefined) tr.destTex.encoding = THREE.sRGBEncoding;
    const stripMat = new THREE.MeshBasicMaterial({ map: tr.stripTex, side: THREE.DoubleSide });
    const destMat = new THREE.MeshBasicMaterial({ map: tr.destTex, side: THREE.DoubleSide });
    tr.stripQuads = []; tr.destQuads = [];
    for (let ci = 0; ci < tr.cars.length; ci++) {
      // inside: right wall strip (x=+1.22) and left wall strip (x=-1.22), y 2.0..2.3, z -1.7..1.7
      const y0 = 2.0, y1 = 2.3, z0 = -1.7, z1 = 1.7;
      tr.stripQuads.push({ car: ci, p: [
        [1.215, y0, z1, 0, 0], [1.215, y0, z0, 1, 0], [1.215, y1, z0, 1, 1], [1.215, y1, z1, 0, 1]
      ] });
      tr.stripQuads.push({ car: ci, p: [
        [-1.215, y0, z0, 0, 0], [-1.215, y0, z1, 1, 0], [-1.215, y1, z1, 1, 1], [-1.215, y1, z0, 0, 1]
      ] });
      // exterior side destination boards near the roof line
      const ey0 = 2.40, ey1 = 2.82, ez0 = -1.15, ez1 = 1.15;
      tr.destQuads.push({ car: ci, p: [
        [1.372, ey0, ez0, 0, 0], [1.372, ey0, ez1, 1, 0], [1.372, ey1, ez1, 1, 1], [1.372, ey1, ez0, 0, 1]
      ] });
      tr.destQuads.push({ car: ci, p: [
        [-1.372, ey0, ez1, 0, 0], [-1.372, ey0, ez0, 1, 0], [-1.372, ey1, ez0, 1, 1], [-1.372, ey1, ez1, 0, 1]
      ] });
    }
    tr.stripMesh = makeDynamicQuads(tr.stripQuads, stripMat);
    tr.destMesh = makeDynamicQuads(tr.destQuads, destMat);
    tr.stripMesh.frustumCulled = false; tr.destMesh.frustumCulled = false;
    root.add(tr.stripMesh); root.add(tr.destMesh);
    S.stripMaps.push(tr.stripMesh, tr.destMesh);
  }
  function makeDynamicQuads(defs, mat) {
    const n = defs.length;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 4 * 3);
    const uv = new Float32Array(n * 4 * 2);
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const q = defs[i].p;
      for (let k = 0; k < 4; k++) {
        uv[(i * 4 + k) * 2] = q[k][3];
        uv[(i * 4 + k) * 2 + 1] = q[k][4];
      }
      const b = i * 4;
      idx[i * 6] = b; idx[i * 6 + 1] = b + 1; idx[i * 6 + 2] = b + 2;
      idx[i * 6 + 3] = b; idx[i * 6 + 4] = b + 2; idx[i * 6 + 5] = b + 3;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(geo, mat);
    m.name = 'nyc-subway-display';
    return m;
  }
  function updateDynamicQuads(mesh, defs, tr) {
    const pos = mesh.geometry.attributes.position.array;
    for (let i = 0; i < defs.length; i++) {
      const q = defs[i].p, c = tr.cars[defs[i].car];
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      for (let k = 0; k < 4; k++) {
        const lx = q[k][0], ly = q[k][1], lz = q[k][2];
        const o = (i * 4 + k) * 3;
        pos[o] = c.x + lx * cs + lz * sn;
        pos[o + 1] = c.floorY + ly;
        pos[o + 2] = c.z - lx * sn + lz * cs;
      }
    }
    mesh.geometry.attributes.position.needsUpdate = true;
  }
  function updateTrainDisplays(tr) {
    if (tr.stripMesh) updateDynamicQuads(tr.stripMesh, tr.stripQuads, tr);
    if (tr.destMesh) updateDynamicQuads(tr.destMesh, tr.destQuads, tr);
  }
  function drawStripMap(tr) {
    const ctx = tr.stripCtx, w = 1024, h = 176;
    ctx.fillStyle = '#050a08'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#26362e'; ctx.lineWidth = 3; ctx.strokeRect(3, 3, w - 6, h - 6);
    // left: route bullet, service, direction, destination
    bullet(ctx, 44, 46, 27, '6', GREEN);
    ctx.fillStyle = '#eef4ee'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 25px Arial, Helvetica, sans-serif';
    ctx.fillText('6 Pelham Local', 82, 34);
    ctx.font = 'bold 17px Arial, Helvetica, sans-serif';
    ctx.fillStyle = tr.dir === 'nb' ? '#8fd6a4' : '#9ec5e8';
    ctx.fillText(tr.dirText, 82, 60);
    ctx.fillStyle = '#c3cdc5'; ctx.font = 'bold 15px Arial, Helvetica, sans-serif';
    ctx.fillText('to ' + tr.dest, 82, 82);
    // centre: NEXT STOP (or THIS IS when stopped at a station)
    const info = trainInfo(tr);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#a9b8af'; ctx.font = 'bold 15px Arial, Helvetica, sans-serif';
    ctx.fillText(info.now ? 'THIS IS' : 'NEXT STOP', w - 34, 34);
    ctx.fillStyle = info.now ? '#ffd24a' : '#8fd6a4';
    ctx.font = 'bold 34px Arial, Helvetica, sans-serif';
    ctx.fillText(info.now || info.next, w - 34, 64);
    if (info.transfer) {
      ctx.fillStyle = '#9ec5e8'; ctx.font = 'bold 15px Arial, Helvetica, sans-serif';
      ctx.fillText(info.transfer, w - 34, 88);
    }
    // bottom: the real upcoming stops in order from the shared route DB
    const list = tr.dir === 'nb' ? NB_LIST : SB_LIST;
    const from = Math.max(0, info.nextIdx);
    const count = Math.min(7, list.length - from);
    const x0 = 30, x1 = w - 30, seg = (x1 - x0) / Math.max(1, count);
    ctx.strokeStyle = '#2f7a4f'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0 + 10, 142); ctx.lineTo(x1 - 10, 142); ctx.stroke();
    for (let i = 0; i < count; i++) {
      const sx = x0 + seg * (i + 0.5);
      const isNext = i === 0 && !info.now;
      ctx.beginPath(); ctx.arc(sx, 142, isNext ? 9 : 6, 0, Math.PI * 2);
      ctx.fillStyle = isNext ? '#ffffff' : '#9cc7a8'; ctx.fill();
      ctx.strokeStyle = '#050a08'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = isNext ? '#ffffff' : '#b8c9bd';
      ctx.font = 'bold 12px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      let nm = list[from + i].replace('-', '-');
      if (ctx.measureText(nm).width > seg - 2) {
        while (nm.length > 3 && ctx.measureText(nm + '…').width > seg - 2) nm = nm.slice(0, -1);
        nm += '…';
      }
      ctx.save();
      ctx.translate(sx, 160); ctx.rotate(-0.28);
      ctx.fillText(nm, 0, 0);
      ctx.restore();
    }
    tr.stripTex.needsUpdate = true;
  }
  function drawDestSign(tr) {
    const ctx = tr.destCtx, w = 512, h = 80;
    ctx.fillStyle = '#050807'; ctx.fillRect(0, 0, w, h);
    bullet(ctx, 40, 40, 24, '6', GREEN);
    ctx.fillStyle = '#f3f6f1'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 27px Arial, Helvetica, sans-serif';
    ctx.fillText(tr.dest, 76, 42);
    tr.destTex.needsUpdate = true;
  }
  function setTrainDoors(tr) {
    for (let i = 0; i < tr.cars.length; i++) {
      if (tr.cars[i]._doorAmt !== tr.doorsOpen) {
        tr.cars[i]._doorAmt = tr.doorsOpen;
        applyCarDoorVertices(tr.cars[i], tr.doorsOpen);
      }
    }
  }
  function setCarDoorsOne(car, amt) { applyCarDoorVertices(car, amt); }
  function updateTrainCars(tr, route, dt) {
    const half = S.halfConsist;
    const ds = tr.dir === 'nb' ? 1 : -1;
    for (let i = 0; i < tr.cars.length; i++) {
      const c = tr.cars[i];
      c.oldX = c.x; c.oldZ = c.z; c.oldY = c.floorY;
      const carS = clamp(tr.s + ds * (i - (CAR_COUNT - 1) / 2) * CAR_LEN, 0.05, route.total - 0.05);
      const p = trackAt(route, carS, tr.dir);
      c.x = p.x; c.z = p.z; c.yaw = p.yaw;
      c.floorY = p.y + CAR_FLOOR_RAIL;
      c.mesh.position.set(c.x, c.floorY, c.z);
      c.mesh.rotation.y = c.yaw;
    }
  }
  function trainInfo(tr) {
    const list = tr.dir === 'nb' ? NB_LIST : SB_LIST;
    let nextName, nextIdx, nowName = '';
    if (tr.stopStation) {
      nowName = tr.stopStation.data.name;
      const curIdx = list.indexOf(nowName);
      nextIdx = curIdx >= 0 ? curIdx + 1 : 0;
      if (nextIdx >= list.length) nextIdx = list.length - 1;
      nextName = list[nextIdx];
    } else {
      nextIdx = tr.nextIdx;
      nextName = list[nextIdx] || tr.dest;
    }
    const now = tr.stopStation ? tr.stopStation.data.name : '';
    return {
      now: now, next: nextName, nextIdx: nextIdx,
      transfer: nextName === '125 St' || now === '125 St' ? 'Transfer to 4 · 5' : ''
    };
  }
  function trainStationAhead(tr) {
    const ds = tr.dir === 'nb' ? 1 : -1;
    let best = null, bd = 1e18;
    for (let i = 0; i < S.stations.length; i++) {
      const st = S.stations[i];
      const d = (st.stopS - tr.s) * ds;
      // a station stays ahead until the train is well past it, so the last
      // half metre of the approach can never lose the stop; the stop the
      // train has just left is skipped until it is clear of it
      if (d < -0.5 || d >= bd) continue;
      if (tr.servedId && tr.servedId === st.id && d < 1.2) continue;
      bd = d; best = st;
    }
    return best ? { st: best, d: bd } : null;
  }
  function updateTrain(tr, dt, route) {
    const ds = tr.dir === 'nb' ? 1 : -1;
    const maxV = 17.0, acc = 1.7, dec = 2.1;
    // find the next station ahead, or the tail end of the route
    const ahead = trainStationAhead(tr);
    let targetS, targetSt = null;
    if (ahead) { targetS = ahead.st.stopS; targetSt = ahead.st; }
    else targetS = tr.dir === 'nb' ? S.trainMaxS : S.trainMinS;
    const dist = (targetS - tr.s) * ds;
    if (tr.mode === 'stop') {
      // doors and dwell (no doors open out in the tail staging)
      if (tr.dwell > 0) {
        tr.dwell -= dt;
        tr.doorTarget = (tr.stopStation && tr.dwell > 1.8) ? 1 : 0;
        if (tr.doorTarget === 0 && !tr.annClose) {
          tr.annClose = '1';
          if (tr.stopStation && !S.warming) {
            announceTrain(tr, 'Stand clear of the closing doors, please.', 'close:' + tr.stopStation.id, 1600);
            stationDoorChime(tr.stopStation, tr);
          }
        }
      } else if (tr.stopStation) {
        // dwell done, wait for the doors to close
        tr.doorTarget = 0;
        if (tr.doorsOpen < 0.02) {
          const dep = tr.stopStation;
          tr.lastIdx = (tr.dir === 'nb' ? NB_LIST : SB_LIST).indexOf(dep.data.name);
          tr.mode = 'run'; tr.stopStation = null; tr.v = 0.2; tr.servedId = dep.id;
          tr.annNext = ''; tr.annArrive = ''; tr.annClose = '';
          tr.lastStation = dep.id;
          // next display index
          const list = tr.dir === 'nb' ? NB_LIST : SB_LIST;
          let ni = list.indexOf(dep.data.name) + 1;
          if (ni >= list.length) ni = list.length - 1;
          tr.nextIdx = ni;
          updateTrainCars(tr, route, dt);
        }
      } else {
        // stopped out in the tail staging: turn around
        if (tr.dwell > 0) tr.dwell -= dt;
        if (tr.dwell <= 0) {
          tr.dir = tr.dir === 'nb' ? 'sb' : 'nb';
          tr.dest = tr.dir === 'nb' ? 'Pelham Bay Park' : 'Brooklyn Bridge-City Hall';
          tr.dirText = tr.dir === 'nb' ? 'Uptown & The Bronx' : 'Downtown & Brooklyn';
          tr.lastIdx = -1;
          tr.nextIdx = tr.dir === 'nb' ? 0 : 0;
          tr.mode = 'run'; tr.v = 0.2; tr.stopStation = null; tr.dwell = 0; tr.servedId = '';
          tr.annNext = ''; tr.annArrive = ''; tr.annClose = ''; tr.needArrive = false;
        }
      }
      // doors animate toward target
      const rate = tr.doorTarget > tr.doorsOpen ? 1.0 : 1.2;
      tr.doorsOpen = clamp(tr.doorsOpen + (tr.doorTarget > tr.doorsOpen ? 1 : -1) * rate * dt, 0, 1);
    } else {
      // running: accelerate / brake toward the next stop or tail end
      if (dist <= 0.4) {
        // reached the target
        tr.s = targetS; tr.v = 0;
        if (targetSt) {
          tr.mode = 'stop'; tr.stopStation = targetSt; tr.dwell = 10.0; tr.doorTarget = 1;
          tr.needArrive = true; tr.lastStation = targetSt.id; tr.servedId = '';
          tr.annNext = ''; tr.annClose = '';
          tr.lastIdx = (tr.dir === 'nb' ? NB_LIST : SB_LIST).indexOf(targetSt.data.name);
        } else {
          tr.mode = 'stop'; tr.stopStation = null; tr.dwell = 2.4; tr.doorTarget = 0;
          tr.servedId = '';
          tr.annNext = '';
        }
      } else {
        // brake for the stop ahead: once braking starts it never accelerates
        // again on the way in (an old order that re-accelerated every frame made
        // the train roll through the last metres of the platform)
        const stopDist = tr.v * tr.v / (2 * dec) + 0.35;
        if (dist <= stopDist) tr.v = Math.max(0.35, tr.v - dec * dt);
        else if (tr.v < maxV) tr.v = Math.min(maxV, tr.v + acc * dt);
        const stepS = tr.v * dt;
        if (stepS >= dist - 0.02 || dist <= 0.35) { tr.s = targetS; tr.v = 0; }
        else tr.s += ds * stepS;
        // approaching announcement + station PA
        if (targetSt && dist < 150 && !tr.annNext) {
          tr.annNext = targetSt.id;
          if (!S.warming) {
            let txt = 'Next stop, ' + targetSt.data.name + '.';
            if (targetSt.id === '125') txt += ' Transfer here for the 4 and 5 trains.';
            announceTrain(tr, txt, 'next:' + targetSt.id, 6000);
            stationApproach(tr, targetSt);
          }
        }
        // keep the display next index up to date
        const list = tr.dir === 'nb' ? NB_LIST : SB_LIST;
        if (targetSt) tr.nextIdx = Math.max(0, list.indexOf(targetSt.data.name));
        else tr.nextIdx = tr.dir === 'nb' ? Math.min(list.length - 1, 3) : 0;
      }
    }
    // arrival announcement (when the doors open at a station)
    if (tr.mode === 'stop' && tr.stopStation && tr.needArrive) {
      tr.needArrive = false;
      const st = tr.stopStation;
      if (!S.warming) {
        let txt = 'This is ' + st.data.name + '.';
        if (st.id === '125') txt += ' Transfer here for the 4 and 5 trains.';
        txt += ' This is the 6 local train to ' + tr.dest + '.';
        announceTrain(tr, txt, 'arrive:' + st.id, 9000);
        doorChime(st, tr);
      }
    }
    // car transforms
    updateTrainCars(tr, route, dt);
    // doors mesh vertices
    if (Math.abs(tr.doorsOpen - tr.lastDoorAmt) > 0.001) {
      tr.lastDoorAmt = tr.doorsOpen;
      setTrainDoors(tr);
    }
    // dynamic displays (skipped while the timetable is fast-forwarded to the
    // shared clock at load: the boards are drawn once when that is done)
    if (!S.warming) {
      const info = trainInfo(tr);
      const sig = tr.dir + '|' + info.now + '|' + info.next + '|' + tr.dest + '|' + tr.dirText;
      if (sig !== tr.dispText) {
        tr.dispText = sig;
        drawStripMap(tr);
        if (tr._destSig !== tr.dir + tr.dest) { tr._destSig = tr.dir + tr.dest; drawDestSign(tr); }
      }
      updateTrainDisplays(tr);
    }
  }
  function trainBlocks(x, z, feetY, r) {
    for (let ti = 0; ti < S.trains.length; ti++) {
      const tr = S.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        if (Math.abs(feetY - c.floorY) > 3.2) continue;
        const dx = x - c.x, dz = z - c.z;
        if (dx * dx + dz * dz > 9 * 9) continue;
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) > 1.9 || Math.abs(lz) > 8.05) continue;
        const inBody = Math.abs(lx) < 1.3 && Math.abs(lz) < 7.56;
        // side walls: the sliding doors are the two doorways on each side, and
        // at a stop the doors on the platform's side are the way in and out —
        // whichever side that is (the station layouts put the platform on the
        // right of one track and the other of the next), so an open doorway is
        // open on both sides of the car
        if (Math.abs(lz) < 7.64) {
          let door = false;
          if (tr.doorsOpen > 0.55) {
            for (let di = 0; di < 2; di++) if (Math.abs(lz - (di ? 3.85 : -3.85)) < 0.64) door = true;
          }
          if (!door) {
            if (lx <= -1.22 + r && lx >= -1.44 - r) return true;
            if (lx >= 1.22 - r && lx <= 1.44 + r) return true;
          }
        }
        // end walls
        if (Math.abs(lx) <= 1.44 && Math.abs(Math.abs(lz) - 7.66) <= 0.16 + r) return true;
        // longitudinal seats inside (ranges kept clear of the doorways at ±3.85,
        // including the first one on the negative side — a mis-paired range
        // there closed the seat collider across that doorway and blocked boarding)
        if (inBody && Math.abs(lx) > 0.82 - r && Math.abs(lx) < 1.24) {
          for (let si = 0; si < 4; si++) {
            const z0 = si < 2 ? [-7.1, -3.05][si] : [0.85, 4.65][si - 2];
            const z1 = si < 2 ? [-4.65, -0.85][si] : [3.05, 7.1][si - 2];
            if (lz > z0 - 0.1 && lz < z1 + 0.1 && feetY - c.floorY < 0.95) return true;
          }
        }
      }
    }
    return false;
  }
  // ---- audio: synthesized sounds + gated device voice --------------------
  function getCtx() {
    if (!S.audio) {
      let ctx = null;
      try {
        if (typeof window.ensureAudio === 'function') ctx = window.ensureAudio();
      } catch (_) {}
      if (!ctx) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) ctx = new AC();
        } catch (_) { ctx = null; }
      }
      if (!ctx) return null;
      S.audio = { ctx: ctx, master: null, noises: {}, rumble: null };
    }
    if (S.audio.ctx.state === 'suspended') { try { S.audio.ctx.resume(); } catch (_) {} }
    return S.audio.ctx;
  }
  function tone(freq, dur, type, vol, delay) {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + (delay || 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (_) {}
  }
  function doorChime(st, tr) {
    if (S.riding !== tr && S.playerStation !== st) return;
    tone(659.25, 0.28, 'sine', 0.12, 0);
    tone(523.25, 0.4, 'sine', 0.12, 0.24);
  }
  function stationDoorChime(st, tr) {
    if (S.playerStation === st && !S.riding) { tone(880, 0.12, 'square', 0.05, 0); }
  }
  function paChime() { tone(523.25, 0.18, 'sine', 0.1, 0); tone(392, 0.3, 'sine', 0.1, 0.16); }
  function voiceAllowed(scope) {
    if (!scope) return false;
    if (scope.kind === 'train') return S.riding === scope.train;
    if (scope.kind === 'station') return !S.riding && S.playerStation === scope.st;
    return false;
  }
  function announceTrain(tr, text, key, minGap) {
    const scope = { kind: 'train', train: tr, key: 't' + tr.id };
    if (!voiceAllowed(scope)) return;
    const id = 't' + tr.id + ':' + key;
    const now = Date.now();
    if (S.speech.cool[id] && now < S.speech.cool[id]) return;
    S.speech.cool[id] = now + (minGap || 4000);
    S.speech.queue.push({ scope: scope, text: text, key: id });
    if (S.speech.queue.length > 3) S.speech.queue.splice(0, S.speech.queue.length - 3);
  }
  function stationApproach(tr, st) {
    const scope = { kind: 'station', st: st, key: 's' + st.id };
    if (!voiceAllowed(scope)) return;
    if (Date.now() < (S.speech.cool['pa:' + tr.dir + ':' + st.id] || 0)) return;
    S.speech.cool['pa:' + tr.dir + ':' + st.id] = Date.now() + 24000;
    const txt = 'The next ' + (tr.dir === 'nb' ? 'uptown' : 'downtown') + ' 6 train is now arriving.';
    S.speech.queue.push({ scope: scope, text: txt, key: 'pa:' + tr.dir + ':' + st.id });
    if (S.speech.queue.length > 3) S.speech.queue.shift();
  }
  function updateSpeech(dt) {
    const syn = window.speechSynthesis || null;
    if (!syn || typeof SpeechSynthesisUtterance === 'undefined') return;
    const sp = S.speech;
    // if the current announcement's listener has left the train/station, stop it
    if (sp.busy && sp.curScope && !voiceAllowed(sp.curScope)) {
      try { syn.cancel(); } catch (_) {}
      sp.busy = false; sp.curScope = null;
    }
    if (sp.busy) return;
    while (sp.queue.length) {
      const item = sp.queue.shift();
      if (!voiceAllowed(item.scope)) continue;
      try {
        const u = new SpeechSynthesisUtterance(item.text);
        u.lang = 'en-US'; u.rate = 0.93; u.pitch = 0.86;
        u.volume = item.scope.kind === 'train' ? 0.95 : 0.82;
        const voices = syn.getVoices ? syn.getVoices() : [];
        for (let i = 0; i < voices.length; i++) {
          if (/en-US|en_US|English/i.test(voices[i].lang || voices[i].name || '')) { u.voice = voices[i]; break; }
        }
        sp.busy = true; sp.curScope = item.scope; sp.current = item.text;
        paChime();
        u.onend = function () { if (sp.curScope && sp.curScope.key === item.scope.key) { sp.busy = false; sp.curScope = null; } };
        u.onerror = function () { sp.busy = false; sp.curScope = null; };
        syn.speak(u);
      } catch (_) { sp.busy = false; sp.curScope = null; }
      break;
    }
  }
  function updateRumble(dt) {
    // a soft low rumble only while riding a moving train (never on the street)
    const tr = S.riding;
    const ctx = getCtx();
    if (!ctx) return;
    if (!S.audio.rumble && tr && Math.abs(tr.v) > 1) {
      try {
        const len = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          last = last * 0.94 + white * 0.06;
          d[i] = last;
        }
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 220;
        const g = ctx.createGain(); g.gain.value = 0.0;
        src.connect(flt); flt.connect(g); g.connect(ctx.destination); src.start();
        S.audio.rumble = { src: src, gain: g, flt: flt };
      } catch (_) { S.audio.rumble = null; }
    }
    if (S.audio.rumble) {
      const on = tr && tr.doorsOpen < 0.5 ? clamp(tr.v / 17, 0, 1) : 0;
      try {
        S.audio.rumble.gain.gain.setTargetAtTime(on * 0.16, ctx.currentTime, 0.25);
        S.audio.rumble.flt.frequency.setTargetAtTime(160 + on * 160, ctx.currentTime, 0.25);
      } catch (_) {}
    }
  }

  // ---- station / player context ------------------------------------------
  function stationOfPoint(x, z, feetY) {
    if (!S.stations.length) return null;
    for (let i = 0; i < S.stations.length; i++) {
      const st = S.stations[i];
      const dx = x - st.x, dz = z - st.z;
      const u = dx * st.fx + dz * st.fz, v = dx * st.rx + dz * st.rz;
      if (Math.abs(u) > 92 || Math.abs(v) > 16) continue;
      const surface = NY.surfaceY ? NY.surfaceY(x, z) : st.streetY;
      if (feetY > surface - 1.1) {
        // on the street: only inside the stair holes/landings counts as inside
        if (inHole(x, z, 1.4, 2.0)) return { st: st, how: 'entrance' };
        continue;
      }
      if (feetY < (st.floorY || st.platL || st.platY) - 2.5) continue;
      const platY = st.platY;
      let how = 'mezz';
      if (Math.abs(feetY - platY) < 1.6 || (st.platU && (Math.abs(feetY - st.platU) < 1.6 || Math.abs(feetY - st.platL) < 1.6))) how = 'platform';
      else if (inHole(x, z, 3.0, 2.4)) how = 'stair';
      return { st: st, how: how };
    }
    // outlying mezzanine corridors between the concourse and far street stairs
    for (let i = 0; i < S.corridors.length; i++) {
      const c = S.corridors[i];
      const dx = x - c.x, dz = z - c.z;
      const u = dx * c.fx + dz * c.fz, v = dx * c.rx + dz * c.rz;
      if (Math.abs(u) <= c.hl && Math.abs(v) <= c.hw + 0.45 && Math.abs(feetY - c.y) < 2.8) {
        return { st: c.st, how: 'mezz' };
      }
    }
    return null;
  }
  function playerCar(tr, x, z, feetY) {
    for (let ci = 0; ci < tr.cars.length; ci++) {
      const c = tr.cars[ci];
      if (Math.abs(feetY - c.floorY) > 3.0) continue;
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz > 8.5 * 8.5) continue;
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      if (Math.abs(lx) <= 1.72 && Math.abs(lz) <= 7.72) return c;
    }
    return null;
  }
  function drawMapBase(ctx, X, Z) {
    if (!S.route || !S.stations.length) return;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // the 6 local alignment through the modeled section
    ctx.strokeStyle = 'rgba(0,147,60,0.85)'; ctx.lineWidth = 3.2;
    ctx.beginPath();
    let first = true;
    for (let i = 0; i < S.route.length; i += 4) {
      const p = S.route[i];
      if (first) { ctx.moveTo(X(p.x), Z(p.z)); first = false; }
      else ctx.lineTo(X(p.x), Z(p.z));
    }
    ctx.stroke();
    // stations: green discs with white rims and short names
    for (let i = 0; i < S.stations.length; i++) {
      const st = S.stations[i];
      const sx = X(st.x), sz = Z(st.z);
      ctx.beginPath(); ctx.arc(sx, sz, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#0b7a3e'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#f4f6f2'; ctx.stroke();
      ctx.fillStyle = '#eef4ec'; ctx.font = 'bold 11px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(st.data.sign, sx + 9, sz - 7);
      ctx.fillStyle = '#9fb3a4'; ctx.font = 'bold 8px Arial, Helvetica, sans-serif';
      ctx.fillText(['4', '5', '6'].filter(function (b) { return st.data.bullets.indexOf(b) >= 0; }).join(' '), sx + 9, sz + 5);
    }
    // real street entrances
    for (let i = 0; i < S.holes.length; i++) {
      const h = S.holes[i];
      ctx.fillStyle = '#d8b23a';
      ctx.fillRect(X(h.mx) - 1.6, Z(h.mz) - 1.6, 3.2, 3.2);
    }
    ctx.restore();
  }

  function boardRows(st, dir) {
    const out = [];
    const ds = dir === 'nb' ? 1 : -1;
    for (let i = 0; i < S.trains.length; i++) {
      const tr = S.trains[i];
      if (tr.dir !== dir) continue;
      let eta = 1e9, due = false;
      if (tr.mode === 'stop' && tr.stopStation === st) { due = true; eta = 0; }
      else {
        const ahead = (st.stopS - tr.s) * ds;
        if (ahead < -0.5) continue;
        let stops = 0;
        for (let k = 0; k < S.stations.length; k++) {
          const s2 = S.stations[k];
          const d2 = (s2.stopS - tr.s) * ds;
          if (d2 > 1 && d2 < ahead - 1) stops++;
        }
        eta = ahead / 15 + stops * 10 + (tr.mode === 'stop' ? tr.dwell + 1.5 : 0);
        if (ahead < 30) due = true;
      }
      out.push({
        eta: due ? 0 : eta, due: due, station: tr.dest,
        dest: (dir === 'nb' ? 'Uptown' : 'Downtown') + ' 6 local',
        min: due ? 0 : Math.max(1, Math.ceil(eta / 60))
      });
    }
    out.sort(function (a, b) { return a.eta - b.eta; });
    return out.slice(0, 2);
  }
  function buildElevatorKiosk(st, ent) {
    const topY = NY.surfaceY ? NY.surfaceY(ent.x, ent.z) : st.streetY;
    const yaw = Math.atan2(st.fx, st.fz);
    const cx = ent.x, cz = ent.z;
    const green = col(0x2f6b4b), steel = col(0x8a8f92), glass = col(0x7891a0), dark = col(0x1c2225);
    const w = 2.35, d = 2.35, h = 3.25;
    // stone base on the sidewalk
    Bx(w + 0.3, 0.12, d + 0.3, cx, topY - 0.06, cz, yaw, col(0xa5a198));
    // corner posts + top frame
    for (const lx of [-w / 2, w / 2]) for (const lz of [-d / 2, d / 2]) {
      const px = cx + st.rx * lx + st.fx * lz, pz = cz + st.rz * lx + st.fz * lz;
      Bx(0.16, h, 0.16, px, topY, pz, yaw, green);
    }
    // glass walls on the back and two sides, doors on the front (+z)
    const backs = [[0, -d / 2, 0], [-w / 2, 0, 1], [w / 2, 0, 1]];
    for (const b of backs) {
      const px = cx + st.rx * b[0] + st.fx * b[1], pz = cz + st.rz * b[0] + st.fz * b[1];
      Bx(b[2] ? 0.06 : w, h - 1.0, b[2] ? d : 0.06, px, topY + 0.85, pz, yaw, glass);
      Bx(b[2] ? 0.1 : w + 0.1, 0.9, b[2] ? d + 0.1 : 0.1, px, topY, pz, yaw, steel);
    }
    // elevator double doors (closed, brushed steel) on the front
    const fx = cx + st.fx * (d / 2), fz = cz + st.fz * (d / 2);
    Bx(1.16, 2.18, 0.08, fx, topY + 0.06, fz, yaw, steel);
    Bx(0.06, 2.1, 0.1, fx, topY + 0.1, fz, yaw, dark);
    Bx(w + 0.1, 0.22, d + 0.1, cx, topY + h - 0.22, cz, yaw, green);
    Bx(w - 0.3, 0.14, d - 0.3, cx, topY + h, cz, yaw, steel);
    // "Elevator" sign on the front face + a soft globe on top
    signQuad(K.SG, fx + st.fx * 0.08, topY + 2.45, fz + st.fz * 0.08, 1.45, 0.44,
      Math.atan2(st.fx, st.fz), 10);
    K.B.add(G2.ball, cx, topY + h + 0.28, cz, 0.24, 0.24, 0.24, 0, col(0xe6ecd8));
    addBoxCol(cx, cz, st.fx, st.fz, 1.22, 1.22, topY - 0.1, topY + h + 0.4, 'elevator');
    addFloor(cx, cz, st.fx, st.fz, 1.15, 1.15, topY + 0.03, 'elevator');
  }

  // ---- per-frame update ---------------------------------------------------
  const HUD = { el: null, last: '' };
  function setHud(html) {
    if (!HUD.el) HUD.el = document.getElementById('nyc-subway-hud');
    if (!HUD.el) return;
    if (html === HUD.last) return;
    HUD.last = html;
    if (!html) { HUD.el.style.display = 'none'; return; }
    HUD.el.innerHTML = html;
    HUD.el.style.display = 'block';
  }
  function bulletHtml(b) {
    return '<span class="sub-bullet">' + b + '</span>';
  }
  function updateHud(tr, ctxSt, how) {
    let html = '';
    if (tr) {
      const info = trainInfo(tr);
      const bullets = ['6'].map(bulletHtml).join('');
      html = '<div class="sub-line">' + bullets + ' <b>' + tr.dest + '</b></div>' +
        '<div class="sub-line sub-small">' + tr.dirText + ' · Pelham Local</div>' +
        '<div class="sub-line sub-next">' + (info.now ? 'THIS IS ' : 'NEXT STOP ') +
        '<b>' + (info.now || info.next) + '</b></div>' +
        (info.transfer ? '<div class="sub-line sub-small">' + info.transfer + '</div>' : '') +
        (tr.stopStation && tr.doorsOpen > 0.5 ? '<div class="sub-line sub-small">Doors open</div>' : '');
    } else if (ctxSt) {
      const st = ctxSt.st;
      const bullets = st.data.bullets.map(bulletHtml).join('');
      let where = 'STATION';
      if (how === 'platform') {
        const dx = headRef ? (headRef.position.x - st.x) : 0, dz = headRef ? (headRef.position.z - st.z) : 0;
        const v = dx * st.rx + dz * st.rz;
        let dirNm = 'UPTRAIN';
        if (st.id === '125') dirNm = Math.abs(feetRef - st.platL) < Math.abs(feetRef - st.platU) ? 'DOWNTOWN 6 · LOWER LEVEL' : 'UPTOWN 6 · UPPER LEVEL';
        else if (st.id === '116') dirNm = v >= 0 ? 'UPTOWN 6' : 'DOWNTOWN 6';
        else dirNm = v <= 0 ? 'UPTOWN · PELHAM 6' : 'DOWNTOWN 6';
        where = 'PLATFORM · ' + dirNm;
      } else if (how === 'mezz') where = 'MEZZANINE' + (st.id === '125' ? ' · 4 5 6' : ' · 6');
      else where = 'STATION ENTRANCE';
      html = '<div class="sub-line">' + bullets + ' <b>' + st.data.name + '</b></div>' +
        '<div class="sub-line sub-small">' + where + '</div>' +
        '<div class="sub-line sub-small">' + st.data.avenue + ' & ' + st.data.street + '</div>' +
        (st.id === '125' ? '<div class="sub-line sub-small">Transfer: 4 · 5</div>' : '');
    }
    setHud(html);
  }
  let headRef = null, feetRef = 0;
  function updateSubway(dt, head, state) {
    if (!S.built || !S.root) return;
    if (state && state.activeMode !== 'role-play') { setHud(''); return; }
    dt = Math.min(0.05, dt || 0.016);
    const route = S.route;
    const hx = head.position.x, hy = head.position.y, hz = head.position.z;
    // the player's feet height for the ground the game is standing on
    let feetY = hy - 1.65;
    try {
      if (typeof getSupportHeightAtPoint === 'function') {
        const fy = getSupportHeightAtPoint(hx, hz, feetY + 0.35);
        if (typeof fy === 'number' && isFinite(fy)) feetY = fy;
      }
    } catch (_) {}
    feetRef = feetY; headRef = head;

    // 1. remember where every car was, then advance the trains
    for (let ti = 0; ti < S.trains.length; ti++) {
      const tr = S.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        c.oldX = c.x; c.oldZ = c.z; c.oldY = c.floorY;
        // where the car stood when this frame began: the timetable catch-up
        // below re-runs updateTrainCars (which rewrites oldX on every step),
        // so the rider's "was she aboard" test has to use this snapshot or a
        // hitch of a second or two leaves her behind in the tunnel
        c.frameX = c.x; c.frameZ = c.z; c.frameY = c.floorY;
      }
    }
    // the timetable runs on the shared wall clock: a phone that sat in the
    // background (or stalled a frame) has fallen behind the room, so its trains
    // — and the riders it reports — drift away from everybody else's. Catch the
    // trains up to the clock when the gap is real (a normal frame is a few
    // milliseconds, never this much).
    const nowWall = Date.now();
    if (S.wallAt && nowWall - S.wallAt > 1500) {
      let left = Math.min(60, (nowWall - S.wallAt) / 1000);
      S.warming = true;
      try {
        while (left > 0.001) {
          const g = Math.min(0.5, left);
          for (let ti = 0; ti < S.trains.length; ti++) updateTrain(S.trains[ti], g, route);
          left -= g;
        }
      } finally { S.warming = false; }
    }
    S.wallAt = nowWall;
    for (let ti = 0; ti < S.trains.length; ti++) updateTrain(S.trains[ti], dt, route);

    // 2. carry the player along with the car she stands in (never on the street)
    let riding = null;
    for (let ti = 0; ti < S.trains.length; ti++) {
      const tr = S.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        // old footprint (where she was at the start of this frame)
        const dx0 = hx - c.frameX, dz0 = hz - c.frameZ;
        if (Math.abs(feetY - c.frameY) > 2.9) continue;
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        // old yaw isn't stored, use current yaw (cars turn slowly)
        const lx = dx0 * cs - dz0 * sn, lz = dx0 * sn + dz0 * cs;
        const insideOld = Math.abs(lx) <= 1.76 && Math.abs(lz) <= 7.74;
        // new footprint
        const dx1 = hx - c.x, dz1 = hz - c.z;
        const lx1 = dx1 * cs - dz1 * sn, lz1 = dx1 * sn + dz1 * cs;
        const insideNew = Math.abs(lx1) <= 1.76 && Math.abs(lz1) <= 7.74;
        if (insideOld || insideNew) {
          if (insideOld) {
            const ddx = c.x - c.frameX, ddz = c.z - c.frameZ, ddy = c.floorY - c.frameY;
            head.position.x += ddx; head.position.z += ddz; head.position.y += ddy;
          }
          riding = tr;
          break;
        }
      }
      if (riding) break;
    }
    S.riding = riding;

    // 3. station context for audio isolation and the HUD
    const sctx = riding ? null : stationOfPoint(head.position.x, head.position.z, feetY);
    S.playerStation = sctx ? sctx.st : null;

    // 4. announcements (queued, sequential, scoped to the physical listener)
    updateSpeech(dt);

    // 5. countdown boards (shared train state, only near the player)
    S.tick += dt;
    if (S.tick - S.lastBoard > 0.6) {
      S.lastBoard = S.tick;
      let anyNear = false;
      for (let i = 0; i < S.boards.length; i++) {
        const b = S.boards[i];
        const dx = head.position.x - b.st.x, dz = head.position.z - b.st.z;
        if (dx * dx + dz * dz < 220 * 220 || (sctx && sctx.st === b.st.st)) { anyNear = true; break; }
      }
      if (anyNear) refreshBoards(false);
    }

    // 6. visibility: stations near / underground, tunnels only underground, trains near
    const surfaceHere = NY.surfaceY ? NY.surfaceY(head.position.x, head.position.z) : 0.45;
    const underground = feetY < surfaceHere - 1.0 || !!riding || (sctx && (sctx.how === 'platform' || sctx.how === 'mezz' || sctx.how === 'stair'));
    // the city's sea-level water plane and its flat base land sheet cross the
    // underground levels (the 116 St and 3 Av-138 St boxes span y ≈ -3.5..2.3
    // while the base sheet sits at y ≈ 0.25): hide both while she is in the
    // subway so no water or white land sheet ever shows through a station, stair
    // or train window
    if (S.R && S.R.waterMesh) S.R.waterMesh.visible = !underground;
    if (S.R) S.R.hideLand = underground;
    for (let i = 0; i < S.groups.length; i++) {
      const g = S.groups[i];
      const dx = head.position.x - g.cx, dz = head.position.z - g.cz;
      const vis = g.group.visible !== false;
      const want = underground || dx * dx + dz * dz < 260 * 260;
      if (g.group.visible !== want) g.group.visible = want;
    }
    for (let i = 0; i < S.chunks.length; i++) {
      const ch = S.chunks[i];
      const dx = head.position.x - ch.cx, dz = head.position.z - ch.cz;
      const want = underground && dx * dx + dz * dz < 240 * 240;
      if (ch.group.visible !== want) ch.group.visible = want;
    }
    for (let ti = 0; ti < S.trains.length; ti++) {
      const tr = S.trains[ti];
      const showAll = riding === tr;
      let any = showAll;
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        let vis = showAll;
        if (!vis && underground) {
          const dx = head.position.x - c.x, dz = head.position.z - c.z;
          if (dx * dx + dz * dz < 190 * 190) vis = true;
        }
        if (c.mesh.visible !== vis) c.mesh.visible = vis;
        if (vis) any = true;
      }
      if (tr.stripMesh) tr.stripMesh.visible = any && underground;
      if (tr.destMesh) tr.destMesh.visible = any && underground;
    }

    // 7. title HUD (exact location inside the subway system)
    updateHud(riding, sctx, sctx ? sctx.how : '');
    updateRumble(dt);
  }
  function resetSubway() {
    // the station / train plate belongs to the subway: it is cleared with it
    try { setHud(''); } catch (_) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (_) {}
    if (S.audio && S.audio.rumble) { try { S.audio.rumble.src.stop(); } catch (_) {} }
    S.audio = null;
    for (let i = 0; i < S.groups.length; i++) {
      const g = S.groups[i].group;
      if (g.parent) g.parent.remove(g);
      g.traverse(function (o) { if (o.geometry) { try { o.geometry.dispose(); } catch (_) {} } });
    }
    for (let i = 0; i < S.chunks.length; i++) {
      const g = S.chunks[i].group;
      if (g.parent) g.parent.remove(g);
      g.traverse(function (o) { if (o.geometry) { try { o.geometry.dispose(); } catch (_) {} } });
    }
    for (let i = 0; i < S.trains.length; i++) {
      const tr = S.trains[i];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const c = tr.cars[ci];
        if (c.mesh.parent) c.mesh.parent.remove(c.mesh);
        if (c.mesh.geometry) { try { c.mesh.geometry.dispose(); } catch (_) {} }
      }
      for (const m of [tr.stripMesh, tr.destMesh]) {
        if (m && m.parent) m.parent.remove(m);
        if (m && m.geometry) { try { m.geometry.dispose(); } catch (_) {} }
        if (m && m.material) { try { m.material.dispose(); } catch (_) {} }
      }
      if (tr.stripTex) { try { tr.stripTex.dispose(); } catch (_) {} }
      if (tr.destTex) { try { tr.destTex.dispose(); } catch (_) {} }
    }
    for (let i = 0; i < S.boards.length; i++) {
      const b = S.boards[i];
      if (b.tex) { try { b.tex.dispose(); } catch (_) {} }
      if (b.mat) { try { b.mat.dispose(); } catch (_) {} }
    }
    for (let i = 0; i < S.entMats.length; i++) {
      const m = S.entMats[i];
      if (m.map) { try { m.map.dispose(); } catch (_) {} }
      try { m.dispose(); } catch (_) {}
    }
    if (S.mats) {
      for (const k of ['clayMat', 'tileMat', 'glowMat']) {
        const m = S.mats[k];
        if (m) { try { if (m.map) m.map.dispose(); m.dispose(); } catch (_) {} }
      }
    }
    if (S.trainMat) { try { S.trainMat.dispose(); } catch (_) {} }
    S.built = false; S.root = null;
    S.trains = []; S.chunks = []; S.groups = []; S.boards = []; S.edges = [];
    S.floors = []; S.ramps = []; S.ceils = []; S.cols = []; S.entranceCols = []; S.corridors = []; S.corridorRoutes = [];
    S.carMeshes = []; S.stripMaps = []; S.entMats = []; S.holes = []; S.halls = [];
    S.riding = null; S.playerStation = null; S.prompt = null;
    S.speech = { queue: [], saying: null, curScope: '', busy: false, cool: {} };
    S.currentGroup = null; S.route = null;
    setHud('');
  }

  global.RPSubway = {
    startBuild: function (R) { startBuild(R); },
    build: function (root, R) { buildSubway(root, R); },
    reset: function () { resetSubway(); },
    update: function (dt, head, state) { updateSubway(dt, head, state); },
    supportY: function (x, z, feetY) { return subwaySupportY(x, z, feetY); },
    blocksAt: function (x, z, feetY, radius) { return subwayBlocksAt(x, z, feetY, radius); },
    ceilingAbove: function (x, z, feetY) { return subwayCeilingY(x, z, feetY); },
    prompt: function () { return subwayPrompt(); },
    cameraSeatY: function (px, pz, headY, eyeH, camX, camZ, baseY) {
      return cameraSeatY(px, pz, headY, eyeH, camX, camZ, baseY);
    },
    cameraBlocked: function (x, z, y) { return cameraBlocked(x, z, y); },
    inSubway: function (x, z, feetY) { return inSubwaySpace(x, z, feetY); },
    landHoles: function () { return landHoles(); },
    sidewalkHoles: function () { return S.holes; },
    inSidewalkHole: function (x, z) { return inHole(x, z, 0); },
    quadHitsHole: function (a0, a1, b0, b1) { return quadHitsHole(a0, a1, b0, b1); },
    cutQuadByHoles: function (a0, a1, b0, b1) { return cutQuadByHoles(a0, a1, b0, b1); },
    inEntranceArea: function (x, z, pad) { return inHole(x, z, pad || 0, (pad || 0) + 1.0); },
    subdivideForHoles: function (pts, holes) { return subdivideForHoles(pts, holes); },
    skipHillCell: function (x, z) { return skipHillCell(x, z); },
    drawMapBase: function (ctx, X, Z) { drawMapBase(ctx, X, Z); },
    state: S
  };
  void Bxl; void tQuadV; void hQuad; void signQuad; void localIn; void B; void T; void UVB; void GL;
})(window);
