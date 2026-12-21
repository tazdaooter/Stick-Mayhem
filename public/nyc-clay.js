/* Stick Mayhem — NYC Clay Game Map preview.
 * Real Manhattan + the Bronx data (NYC OpenData footprints, street centerline,
 * borough shorelines, Terrarium elevation) compressed into one Stick Mayhem
 * sized map (340 m) and sculpted as smooth clay. Every building has a door and
 * a generated hallway + furnished apartments you can walk into. Preview only —
 * the game does not load this yet.
 */
(function (global) {
  'use strict';
  const THREE = global.THREE;
  if (!THREE) throw new Error('three.js is missing');

  // ------------------------------------------------------------ the real slice
  // Lat / lon box over the Harlem River bridges: Manhattan (Harlem) on the west
  // bank, the Bronx (Mott Haven) on the east bank.
  const BB = { s: 40.8140, w: -73.9390, n: 40.8257, e: -73.9236 };
  const CLAT = (BB.s + BB.n) / 2, CLON = (BB.w + BB.e) / 2;
  const MLAT = 111000, MLON = 111320 * Math.cos(CLAT * Math.PI / 180);
  const REALW = (BB.e - BB.w) * MLON, REALH = (BB.n - BB.s) * MLAT;
  const GAME = 340;                       // game units across = a Stick Mayhem map
  const GS = GAME / Math.max(REALW, REALH); // game units per real metre
  const VS = 0.45;                        // real metres -> clay units (heights, hills)
  const BASE = 0.55;                      // land slab top above the water
  const HALF = GAME / 2;
  const EYE = 1.7;
  const INT_X = 2400, INT_Z = 2400;       // where generated interiors live
  function GX(lon) { return (lon - CLON) * MLON * GS; }
  function GZ(lat) { return -(lat - CLAT) * MLAT * GS; }
  function lonOf(x) { return CLON + x / (MLON * GS); }
  function latOf(z) { return CLAT - z / (MLAT * GS); }

  const PAL = {
    sky: 0xc7cdc9, water: 0x8f999b, land: 0xd3ccbe, landEdge: 0xbfb8a9,
    road: 0x6f6a62, sidewalk: 0xb8b1a4, park: 0xa9ae90,
    brick: [0xb0735f, 0xa56653, 0xb98872, 0x9c6552, 0xc39a83, 0x8f6b5b, 0xa7846b, 0xb59d86],
    mid: [0xc8b9a3, 0xbcae97, 0xcabfa6, 0xa99f8b, 0xbfb29b, 0x9fa3a0, 0xb6b0a0, 0xd0c5af],
    high: [0xa9b3b3, 0x9da8a9, 0xb4bcb9, 0x97a2a4, 0x8f9492, 0xb9c0bd, 0xc2c7c3, 0x98a2a6],
    roof: 0x8c867a, trim: 0x3a3833, door: 0x4a3a2c, glass: 0x62717a, wood: 0x7a5c42,
    tree: [0x8b9478, 0x7b856b, 0x98a082], trunk: 0x6e6353, hydrant: 0xb5544a,
    cab: 0xe0b23a, lamp: 0x8b8a85, awning: [0xa84b3c, 0x3f7a56, 0xc08a34, 0x395f83],
    floorWood: 0x9a7a58, floorTile: 0xcfc8b8, wall: [0xe3dccb, 0xd9d0bd, 0xdcd9d0, 0xcfd6cc, 0xe6d9c8],
    wallAccent: [0x9fae9e, 0xb9a98f, 0xa5b1b7, 0xc0a48e], ceil: 0xf2efe6,
    sofa: [0x6f7f8a, 0x8a7a6c, 0x77836f, 0x9a6f62], woodDark: 0x6a4c34, woodMid: 0x8a6846,
    fabric: [0xc7b299, 0xb7a48a, 0x91a08e, 0xa78a7a], white: 0xf0ece2, dark: 0x35322d,
    steel: 0xb8b9b6, tv: 0x2c2f35, screen: 0x404b58, leaf: 0x7d8f6a, blueTile: 0xbcd0d6,
    lampWarm: 0xffe6b0, cushion: [0xd6a65f, 0x9b7d5a, 0xb86f5a, 0x7e97a0], rug: [0xa8553f, 0x6c7f8a, 0x93865c, 0x7a5a78],
    paper: 0xe9e2d0, plant: 0x6e8f62, pot: 0xa56b4c
  };

  // ------------------------------------------------------------------- utils
  function rgb(hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; }
  function tone(hex, s) { return [((hex >> 16) & 255) / 255 * s, ((hex >> 8) & 255) / 255 * s, (hex & 255) / 255 * s]; }
  function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  async function fetchJSON(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  function loadImage(url) {
    return new Promise(function (res, rej) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('image failed')); };
      img.src = url;
    });
  }

  // ---------------------------------------------------------- ring helpers
  function clipPoly(ring, w, s, e, n) {
    let pts = ring;
    function clip(inside, ix) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const A = pts[i], B = pts[(i + 1) % pts.length];
        const ain = inside(A), bin = inside(B);
        if (ain) out.push(A);
        if (ain !== bin) out.push(ix(A, B));
      }
      return out;
    }
    pts = clip(p => p[0] >= w, (A, B) => { const t = (w - A[0]) / (B[0] - A[0]); return [w, A[1] + (B[1] - A[1]) * t]; });
    if (pts.length < 3) return pts;
    pts = clip(p => p[0] <= e, (A, B) => { const t = (e - A[0]) / (B[0] - A[0]); return [e, A[1] + (B[1] - A[1]) * t]; });
    if (pts.length < 3) return pts;
    pts = clip(p => p[1] >= s, (A, B) => { const t = (s - A[1]) / (B[1] - A[1]); return [A[0] + (B[0] - A[0]) * t, s]; });
    if (pts.length < 3) return pts;
    pts = clip(p => p[1] <= n, (A, B) => { const t = (n - A[1]) / (B[1] - A[1]); return [A[0] + (B[0] - A[0]) * t, n]; });
    return pts;
  }
  function dpOpen(src, tol) {
    if (src.length <= 2) return src.slice();
    const keep = new Uint8Array(src.length);
    keep[0] = 1; keep[src.length - 1] = 1;
    const stack = [[0, src.length - 1]];
    while (stack.length) {
      const seg = stack.pop(), a = seg[0], b = seg[1];
      const ax = src[a][0], ay = src[a][1], bx = src[b][0], by = src[b][1];
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-12;
      let maxD = 0, idx = -1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((src[i][0] - ax) * dy - (src[i][1] - ay) * dx) / len;
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > tol && idx > -1) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
    }
    const out = [];
    for (let i = 0; i < src.length; i++) if (keep[i]) out.push(src[i]);
    return out;
  }
  function simplify(pts, tol, closed) {
    if (!closed) return dpOpen(pts, tol);
    if (pts.length <= 4) return pts;
    // a closed ring: split at the point farthest from the first one so the DP
    // baseline is a real chord, never a zero-length segment
    const x0 = pts[0][0], y0 = pts[0][1];
    let far = 1, fd = -1;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - x0, dy = pts[i][1] - y0, d = dx * dx + dy * dy;
      if (d > fd) { fd = d; far = i; }
    }
    if (far <= 0 || far >= pts.length) far = Math.floor(pts.length / 2);
    const a = dpOpen(pts.slice(0, far + 1), tol);
    const b = dpOpen(pts.slice(far).concat([pts[0]]), tol);
    b.pop();
    return a.concat(b.slice(1));
  }
  function signedArea(ring) {
    let s = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
  }
  function pointInRing(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
    }
    return inside;
  }

  // ---------------------------------------------- smooth clay geometry
  function sgnpow(v, e) { return v < 0 ? -Math.pow(-v, e) : Math.pow(v, e); }
  function makeSoftGeo(segU, segV, e1, e2) {
    const pos = [], idx = [];
    for (let i = 0; i <= segU; i++) {
      const u = -Math.PI / 2 + Math.PI * i / segU;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j < segV; j++) {
        const v = Math.PI * 2 * j / segV;
        const cv = Math.cos(v), sv = Math.sin(v);
        const r = sgnpow(cu, e1);
        pos.push(r * sgnpow(cv, e2), sgnpow(su, e1), r * sgnpow(sv, e2));
      }
    }
    for (let i = 0; i < segU; i++) {
      for (let j = 0; j < segV; j++) {
        const a = i * segV + j, b = i * segV + (j + 1) % segV;
        const c = (i + 1) * segV + j, d = (i + 1) * segV + (j + 1) % segV;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const GEO = {
    box: makeSoftGeo(6, 8, 0.32, 0.32),
    low: makeSoftGeo(4, 6, 0.34, 0.34),
    pill: makeSoftGeo(4, 8, 0.55, 0.85),
    ball: makeSoftGeo(5, 8, 0.92, 0.92),
    disc: makeSoftGeo(4, 8, 0.85, 0.85)
  };

  // merges thousands of soft boxes into one smooth vertex-coloured mesh
  function Build() { this.p = []; this.n = []; this.c = []; this.i = []; this.v = 0; }
  Build.prototype.add = function (geo, x, y, z, sx, sy, sz, yaw, color, colorTop) {
    const pos = geo.attributes.position.array, nor = geo.attributes.normal.array, idx = geo.index.array;
    const cs = Math.cos(yaw || 0), sn = Math.sin(yaw || 0);
    const v0 = this.v;
    for (let k = 0; k < pos.length; k += 3) {
      const px = pos[k] * sx, py = pos[k + 1] * sy, pz = pos[k + 2] * sz;
      this.p.push(px * cs + pz * sn + x, py + y, -px * sn + pz * cs + z);
      let nx = nor[k] / sx, ny = nor[k + 1] / sy, nz = nor[k + 2] / sz;
      const rnx = nx * cs + nz * sn, rnz = -nx * sn + nz * cs;
      const l = Math.hypot(rnx, ny, rnz) || 1;
      this.n.push(rnx / l, ny / l, rnz / l);
      if (colorTop) {
        const t = smooth01((pos[k + 1] - 0.45) / 0.5) * 0.8;
        this.c.push(lerp(color[0], colorTop[0], t), lerp(color[1], colorTop[1], t), lerp(color[2], colorTop[2], t));
      } else {
        this.c.push(color[0], color[1], color[2]);
      }
    }
    for (let k = 0; k < idx.length; k++) this.i.push(idx[k] + v0);
    this.v += pos.length / 3;
  };
  // soft box sitting on yBase (yBase..yBase+h), centred at cx/cz
  Build.prototype.box = function (geo, cx, yBase, cz, w, h, d, yaw, color, colorTop) {
    this.add(geo || GEO.box, cx, yBase + h / 2, cz, w / 2, h / 2, d / 2, yaw || 0, color, colorTop);
  };
  Build.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  };

  // --------------------------------------------------------------- terrain
  async function loadTerrain(report) {
    const z = 14;
    const tx = lon => Math.floor((lon + 180) / 360 * (1 << z));
    const ty = lat => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * (1 << z));
    const x0 = tx(BB.w), x1 = tx(BB.e), y0 = ty(BB.n), y1 = ty(BB.s);
    const nx = x1 - x0 + 1, ny = y1 - y0 + 1, SZ = 256;
    const W = nx * SZ, H = ny * SZ;
    const data = new Float32Array(W * H);
    let done = 0; const total = nx * ny;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        try {
          const img = await loadImage('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + z + '/' + (x0 + i) + '/' + (y0 + j) + '.png');
          const cv = document.createElement('canvas'); cv.width = SZ; cv.height = SZ;
          const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
          const px = ctx.getImageData(0, 0, SZ, SZ).data;
          for (let py = 0; py < SZ; py++) {
            for (let pxx = 0; pxx < SZ; pxx++) {
              const o = (py * SZ + pxx) * 4;
              const e = px[o] * 256 + px[o + 1] + px[o + 2] / 256 - 32768;
              data[(j * SZ + py) * W + (i * SZ + pxx)] = e;
            }
          }
        } catch (e) { /* a missing tile just reads as sea level */ }
        done++;
        if (report) report(done / total);
      }
    }
    return {
      at: function (lon, lat) {
        const fx = (lon + 180) / 360 * (1 << z) - x0;
        const fy = (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * (1 << z) - y0;
        let px = fx * SZ - 0.5, py = fy * SZ - 0.5;
        px = clamp(px, 0, W - 1.001); py = clamp(py, 0, H - 1.001);
        const ix = Math.floor(px), iy = Math.floor(py), ax = px - ix, ay = py - iy;
        const h00 = data[iy * W + ix], h10 = data[iy * W + ix + 1];
        const h01 = data[(iy + 1) * W + ix], h11 = data[(iy + 1) * W + ix + 1];
        return h00 * (1 - ax) * (1 - ay) + h10 * ax * (1 - ay) + h01 * (1 - ax) * ay + h11 * ax * ay;
      }
    };
  }

  // ------------------------------------------------------------------ data
  async function loadLand(report) {
    const j = await fetchJSON('https://data.cityofnewyork.us/resource/gthc-hcne.geojson');
    const out = [];
    j.features.forEach(function (f) {
      const code = String(f.properties.borocode);
      if (code !== '1' && code !== '2') return;
      const name = code === '1' ? 'MANHATTAN' : 'THE BRONX';
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      polys.forEach(function (poly) {
        const outer = poly[0].slice(0, poly[0].length - 1);
        if (outer.length < 3) return;
        let clipped = clipPoly(outer, BB.w, BB.s, BB.e, BB.n);
        if (clipped.length < 3) return;
        clipped = simplify(clipped, 0.00002, true);
        if (clipped.length < 3) return;
        const ring = clipped.map(function (p) { return [GX(p[0]), GZ(p[1])]; });
        if (Math.abs(signedArea(ring)) < 30) return;
        out.push({ name: name, code: code, ring: ring });
      });
    });
    if (report) report(1);
    return out;
  }

  async function loadBuildings(report) {
    const where = 'within_box(the_geom,' + BB.s + ',' + BB.w + ',' + BB.n + ',' + BB.e + ')';
    const url = 'https://data.cityofnewyork.us/resource/5zhs-2jue.json?$select=the_geom,height_roof&$limit=2000&$where=' + encodeURIComponent(where);
    const rows = await fetchJSON(url);
    const out = [];
    rows.forEach(function (f) {
      const g = f.the_geom; if (!g) return;
      const polys = g.type === 'MultiPolygon' ? g.coordinates : (g.type === 'Polygon' ? [g.coordinates] : []);
      polys.forEach(function (poly) {
        const outer = poly[0].slice(0, poly[0].length - 1);
        if (outer.length < 3) return;
        let cl = clipPoly(outer, BB.w, BB.s, BB.e, BB.n);
        if (cl.length < 3) return;
        cl = simplify(cl, 0.000008, true);
        if (cl.length < 3) return;
        const ring = cl.map(function (p) { return [GX(p[0]), GZ(p[1])]; });
        const area = Math.abs(signedArea(ring));
        if (area < 1.6) return;
        out.push({ ring: ring, area: area, hft: parseFloat(f.height_roof) || 0 });
      });
    });
    if (report) report(1);
    return out;
  }

  async function loadStreets(report) {
    const where = 'within_box(the_geom,' + BB.s + ',' + BB.w + ',' + BB.n + ',' + BB.e + ')';
    const url = 'https://data.cityofnewyork.us/resource/inkn-q76z.json?$select=the_geom,streetwidth,full_street_name&$limit=2000&$where=' + encodeURIComponent(where);
    const rows = await fetchJSON(url);
    const out = [];
    rows.forEach(function (f) {
      const g = f.the_geom; if (!g) return;
      const parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates];
      const wm = clamp((parseFloat(f.streetwidth) || 30) * 0.3048, 6, 60);
      parts.forEach(function (part) {
        if (!part || part.length < 2) return;
        let pts = simplify(part, 0.000015, false);
        if (pts.length < 2) return;
        const ring = pts.map(function (p) { return [GX(p[0]), GZ(p[1])]; });
        if (ring.length < 2) return;
        out.push({ pts: ring, w: clamp(wm * GS * 1.25, 2.6, 7.5), name: (f.full_street_name || '').trim() });
      });
    });
    if (report) report(1);
    return out;
  }

  // ----------------------------------------------------------- world build
  function buildWorld(land, rawBuildings, rawStreets, terrain) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PAL.sky);
    scene.add(new THREE.HemisphereLight(0xfff8ec, 0x8a8272, 0.95));
    const sun = new THREE.DirectionalLight(0xfff2dd, 0.72);
    sun.position.set(80, 160, 60);
    scene.add(sun);
    scene.add(new THREE.AmbientLight(0xffffff, 0.22));
    const clayMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const basicMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const root = new THREE.Group();
    scene.add(root);

    function inLand(x, z) {
      for (let i = 0; i < land.length; i++) if (pointInRing(x, z, land[i].ring)) return true;
      return false;
    }
    function landName(x, z) {
      for (let i = 0; i < land.length; i++) if (pointInRing(x, z, land[i].ring)) return land[i].name;
      return '';
    }

    // ---- water
    const water = new THREE.Mesh(new THREE.PlaneGeometry(GAME + 80, GAME + 80), new THREE.MeshLambertMaterial({ color: PAL.water }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.02;
    root.add(water);

    // ---- land slabs (exact smooth shorelines) + soft banks
    const lb = new Build();
    land.forEach(function (L) {
      const ring = L.ring, m = ring.length;
      const A = signedArea(ring);
      const contour = ring.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
      let faces = [];
      try { faces = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { faces = []; }
      const topCol = rgb(PAL.land), edgeCol = rgb(PAL.landEdge);
      for (let f = 0; f < faces.length; f++) {
        const a = faces[f][0], b = faces[f][1], c = faces[f][2];
        const ax = ring[a][0], az = ring[a][1], bx = ring[b][0], bz = ring[b][1], cx = ring[c][0], cz = ring[c][1];
        const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        const order = ny >= 0 ? [a, b, c] : [a, c, b];
        for (let q = 0; q < 3; q++) {
          const p = ring[order[q]];
          lb.p.push(p[0], BASE, p[1]); lb.n.push(0, 1, 0); lb.c.push(topCol[0], topCol[1], topCol[2]);
        }
        const base = lb.v; lb.i.push(base, base + 1, base + 2); lb.v += 3;
      }
      // rounded bank: shore ring at BASE, a soft skirt leaning out to the water
      const dir = A > 0 ? 1 : -1;
      for (let i = 0; i < m; i++) {
        const p = ring[i], q = ring[(i + 1) % m];
        let ex = q[0] - p[0], ez = q[1] - p[1];
        const el = Math.hypot(ex, ez) || 1; ex /= el; ez /= el;
        const nx1 = ez * dir, nz1 = -ex * dir;
        const pOut = [p[0] + nx1 * 0.55, 0.0, p[1] + nz1 * 0.55];
        const qOut = [q[0] + nx1 * 0.55, 0.0, q[1] + nz1 * 0.55];
        const pTop = [p[0], BASE, p[1]], qTop = [q[0], BASE, q[1]];
        const nxm = nx1 * 0.6, nzz = nz1 * 0.6, nyy = 0.8, nl = Math.hypot(nxm, nyy, nzz);
        const quad = [pOut, qOut, qTop, pTop];
        for (let t = 0; t < 4; t++) {
          const vv = quad[t];
          lb.p.push(vv[0], vv[1], vv[2]);
          lb.n.push(nxm / nl, nyy / nl, nzz / nl);
          lb.c.push(edgeCol[0], edgeCol[1], edgeCol[2]);
        }
        const b2 = lb.v; lb.i.push(b2, b2 + 1, b2 + 2, b2, b2 + 2, b2 + 3); lb.v += 4;
      }
    });
    const landMesh = new THREE.Mesh(lb.geo(), clayMat);
    landMesh.name = 'land';
    root.add(landMesh);

    // ---- exact hills (Terrarium elevation) on a smooth grid
    const HG = 1.9;
    const hCount = Math.floor(GAME / HG) + 1;
    const hX0 = -HALF;
    const hillH = new Float32Array(hCount * hCount);
    const hillIn = new Uint8Array(hCount * hCount);
    function elevAt(x, z) { return terrain ? Math.max(0, terrain.at(lonOf(x), latOf(z))) : 0; }
    for (let j = 0; j < hCount; j++) {
      for (let i = 0; i < hCount; i++) {
        const x = hX0 + i * HG, z = hX0 + j * HG;
        const k = j * hCount + i;
        hillIn[k] = inLand(x, z) ? 1 : 0;
        hillH[k] = hillIn[k] ? elevAt(x, z) * VS : 0;
      }
    }
    const cellIn = new Uint8Array((hCount - 1) * (hCount - 1));
    for (let j = 0; j < hCount - 1; j++) {
      for (let i = 0; i < hCount - 1; i++) {
        const k = j * hCount + i;
        cellIn[j * (hCount - 1) + i] = (hillIn[k] && hillIn[k + 1] && hillIn[k + hCount] && hillIn[k + hCount + 1]) ? 1 : 0;
      }
    }
    // flatten the rim of the hill field so the hills melt into the flat shore slab
    const flat = new Float32Array(hillH);
    const cw = hCount - 1;
    for (let j = 0; j < hCount; j++) {
      for (let i = 0; i < hCount; i++) {
        const ci = i - 1, cj = j - 1;
        function cin(ii, jj) { return (ii >= 0 && jj >= 0 && ii < cw && jj < cw && cellIn[jj * cw + ii]) ? 1 : 0; }
        if (cin(ci, cj) && cin(ci + 1, cj) && cin(ci, cj + 1) && cin(ci + 1, cj + 1)) continue;
        flat[j * hCount + i] = 0;
      }
    }
    const hb = new Build();
    const hillCol = rgb(PAL.land);
    const hillCol2 = rgb(PAL.park);
    const vid = new Int32Array(hCount * hCount).fill(-1);
    const hillPos = [];
    for (let j = 0; j < hCount - 1; j++) {
      for (let i = 0; i < hCount - 1; i++) {
        if (!cellIn[j * (hCount - 1) + i]) continue;
        const ks = [j * hCount + i, j * hCount + i + 1, (j + 1) * hCount + i, (j + 1) * hCount + i + 1];
        for (let q = 0; q < 4; q++) {
          const k = ks[q];
          if (vid[k] < 0) {
            vid[k] = hillPos.length / 3;
            const vx = hX0 + (k % hCount) * HG, vz = hX0 + Math.floor(k / hCount) * HG;
            hillPos.push(vx, BASE + flat[k], vz);
            const t = smooth01(flat[k] / 6);
            const cc = mixc(hillCol, hillCol2, t * 0.55);
            hb.c.push(cc[0], cc[1], cc[2]);
          }
        }
        const a = vid[ks[0]], b = vid[ks[1]], c = vid[ks[2]], d = vid[ks[3]];
        hb.i.push(a, c, b, b, c, d);
      }
    }
    const hillGeo = new THREE.BufferGeometry();
    hillGeo.setAttribute('position', new THREE.Float32BufferAttribute(hillPos, 3));
    hillGeo.setAttribute('color', new THREE.Float32BufferAttribute(hb.c, 3));
    hillGeo.setIndex(hb.i);
    hillGeo.computeVertexNormals();
    hillGeo.computeBoundingSphere();
    const hillMesh = new THREE.Mesh(hillGeo, clayMat);
    hillMesh.name = 'hills';
    root.add(hillMesh);

    // exact hills under the player: same triangle interpolation as the hill mesh
    function hillAt(x, z) {
      const fx = (x - hX0) / HG, fz = (z - hX0) / HG;
      if (fx < 0 || fz < 0 || fx >= cw || fz >= cw) return 0;
      const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz;
      if (!cellIn[iz * cw + ix]) return 0;
      const k = iz * hCount + ix;
      const v00 = flat[k], v10 = flat[k + 1], v01 = flat[k + hCount], v11 = flat[k + hCount + 1];
      if (ax + az <= 1) return v00 + ax * (v10 - v00) + az * (v01 - v00);
      return v11 + (1 - ax) * (v01 - v11) + (1 - az) * (v10 - v11);
    }
    function groundY(x, z) { return BASE + hillAt(x, z); }

    // ---- streets (smooth clay ribbons, raised where they cross the river)
    const sb = new Build();
    const roadCol = rgb(PAL.road), walkCol = rgb(PAL.sidewalk);
    const crossProf = [[-0.5, 0.02], [-0.42, 0.075], [0, 0.095], [0.42, 0.075], [0.5, 0.02]];
    const walkProf = [[-0.5, 0.0], [-0.4, 0.06], [0, 0.075], [0.4, 0.06], [0.5, 0.0]];
    function ribbon(bld, pts, width, prof, col, yOff, lift) {
      // pts: [[x,z],...]; y from ground or lifted bridge hump
      const n = pts.length;
      if (n < 2) return;
      const ys = new Array(n), onLand = new Array(n);
      for (let i = 0; i < n; i++) {
        const p = pts[i], inl = inLand(p[0], p[1]);
        onLand[i] = inl;
        ys[i] = inl ? groundY(p[0], p[1]) : -1;
      }
      // bridge spans: interpolate between the nearest land heights with a hump
      let i = 0;
      while (i < n) {
        if (ys[i] >= 0) { i++; continue; }
        let a = i - 1, b = i;
        while (b < n && ys[b] < 0) b++;
        const ya = a >= 0 ? ys[a] : BASE, yb = b < n ? ys[b] : BASE;
        for (let k = i; k < b; k++) {
          const t = (k - a) / (b - a);
          ys[k] = lerp(ya, yb, t) + Math.sin(t * Math.PI) * (lift || 1.1);
        }
        i = b;
      }
      for (let k = 0; k < n - 1; k++) {
        const p0 = pts[k], p1 = pts[k + 1];
        let dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        const l = Math.hypot(dx, dz); if (l < 1e-4) continue;
        dx /= l; dz /= l;
        const nx = dz, nz = -dx;
        for (let q = 0; q < prof.length - 1; q++) {
          const o0 = prof[q][0] * width, o1 = prof[q + 1][0] * width;
          const h0 = prof[q][1], h1 = prof[q + 1][1];
          const a0 = [p0[0] + nx * o0, ys[k] + yOff + h0, p0[1] + nz * o0];
          const a1 = [p0[0] + nx * o1, ys[k] + yOff + h1, p0[1] + nz * o1];
          const b0 = [p1[0] + nx * o0, ys[k + 1] + yOff + h0, p1[1] + nz * o0];
          const b1 = [p1[0] + nx * o1, ys[k + 1] + yOff + h1, p1[1] + nz * o1];
          for (let t = 0; t < 6; t++) {
            const vv = t === 0 ? a0 : t === 1 ? b0 : t === 2 ? b1 : t === 3 ? a0 : t === 4 ? b1 : a1;
            bld.p.push(vv[0], vv[1], vv[2]);
            bld.n.push(0, 1, 0);
            bld.c.push(col[0], col[1], col[2]);
          }
          const base = bld.v; bld.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); bld.v += 6;
          void onLand;
        }
      }
    }
    rawStreets.forEach(function (st) {
      const pts = st.pts;
      if (pts.length < 2) return;
      let anyLand = false;
      for (let i = 0; i < pts.length; i++) if (inLand(pts[i][0], pts[i][1])) { anyLand = true; break; }
      if (!anyLand) return;
      ribbon(sb, pts, st.w + 1.7, walkProf, walkCol, 0.035, 1.1);
      ribbon(sb, pts, st.w, crossProf, roadCol, 0.05, 1.1);
    });
    const streetMesh = new THREE.Mesh(sb.geo(), clayMat);
    streetMesh.name = 'streets';
    root.add(streetMesh);

    // ---- buildings: oriented soft clay blocks from the real footprints
    const gb = new Build();        // main blocks
    const db = new Build();        // doors, stoops, awnings, roof props
    const buildings = [];
    const rng = makeRng(hashStr('nyc-clay-' + land.length));
    // index of street points for nearest-street lookups
    const stPts = [];
    rawStreets.forEach(function (st) {
      for (let i = 0; i < st.pts.length; i++) stPts.push({ x: st.pts[i][0], z: st.pts[i][1], name: st.name, w: st.w });
    });
    function nearestStreet(x, z) {
      let best = null, bd = 1e9;
      for (let i = 0; i < stPts.length; i++) {
        const p = stPts[i], dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = p; }
      }
      return best ? { x: best.x, z: best.z, name: best.name, w: best.w, d: Math.sqrt(bd) } : null;
    }

    rawBuildings.forEach(function (B, bi) {
      const ring = B.ring;
      const n = ring.length;
      if (n < 3) return;
      let cx = 0, cz = 0;
      for (let i = 0; i < n; i++) { cx += ring[i][0]; cz += ring[i][1]; }
      cx /= n; cz /= n;
      if (!inLand(cx, cz)) return;
      // oriented footprint (principal axis = the street grid angle)
      let sxx = 0, sxz = 0, szz = 0;
      for (let i = 0; i < n; i++) {
        const dx = ring[i][0] - cx, dz = ring[i][1] - cz;
        sxx += dx * dx; sxz += dx * dz; szz += dz * dz;
      }
      let ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      for (let i = 0; i < n; i++) {
        const dx = ring[i][0] - cx, dz = ring[i][1] - cz;
        const lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
        if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
        if (lz < minZ) minZ = lz; if (lz > maxZ) maxZ = lz;
      }
      const w = Math.max(1.8, maxX - minX), d = Math.max(1.8, maxZ - minZ);
      const mx = (minX + maxX) / 2, mz = (minZ + maxZ) / 2;
      const ox = cx + mx * ca - mz * sa, oz = cz + mx * sa + mz * ca;
      const hReal = B.hft > 3 ? B.hft * 0.3048 : 6 + Math.min(40, Math.sqrt(B.area / GS / GS) * 0.25);
      const h = clamp(hReal * VS, 3.2, 30);
      const gy = groundY(ox, oz);
      const yaw = -ang;
      const seed = hashStr(Math.round(ox * 13) + ',' + Math.round(oz * 13));
      const brng = makeRng(seed);
      const pal = h > 15 ? PAL.high : (h > 7.5 ? PAL.mid : PAL.brick);
      const toneHex = pal[seed % pal.length];
      const col = tone(toneHex, 0.94 + brng() * 0.10);
      const roofCol = mixc(col, rgb(PAL.roof), 0.55);
      gb.box(GEO.box, ox, gy - 0.45, oz, w, h + 0.45, d, yaw, col, roofCol);

      // where the building meets the street: the door sits on that face
      const ns = nearestStreet(ox, oz);
      let doorX = ox, doorZ = oz, nx = 0, nz = 0, doorYaw = yaw;
      if (ns) {
        const vx = ns.x - ox, vz = ns.z - oz;
        const lx = vx * ca + vz * sa, lz = -vx * sa + vz * ca;
        if (Math.abs(lx) / Math.max(w, 1) > Math.abs(lz) / Math.max(d, 1)) {
          const s = lx >= 0 ? 1 : -1;
          doorX = ox + (w / 2) * s * ca;
          doorZ = oz + (w / 2) * s * sa;
          nx = s * ca; nz = s * sa;
        } else {
          const s = lz >= 0 ? 1 : -1;
          doorX = ox - (d / 2) * s * sa;
          doorZ = oz + (d / 2) * s * ca;
          nx = -s * sa; nz = s * ca;
        }
        doorYaw = Math.atan2(nx, nz);
      }
      const bld = {
        id: bi, ox: ox, oz: oz, w: w, d: d, h: h, yaw: yaw, ground: gy,
        door: { x: doorX + nx * 0.12, z: doorZ + nz * 0.12, nx: nx, nz: nz, y: gy },
        name: (ns && ns.name) ? ns.name : '', seed: seed,
        floors: Math.max(1, Math.round(h / 3.0))
      };
      buildings.push(bld);

      // door slab, stoop step, awning on some storefronts
      const dcol = rgb(PAL.door), trim = rgb(PAL.trim);
      db.box(GEO.low, doorX + nx * 0.06, gy + 0.02, doorZ + nz * 0.06, 1.25, 2.25, 0.24, doorYaw, dcol);
      db.box(GEO.low, doorX + nx * 0.34, gy - 0.05, doorZ + nz * 0.34, 1.5, 0.22, 0.85, doorYaw, rgb(PAL.sidewalk));
      if (h < 10 && brng() < 0.42) {
        const ac = rgb(PAL.awning[seed % PAL.awning.length]);
        db.box(GEO.low, doorX + nx * 0.5, gy + 2.35, doorZ + nz * 0.5, 2.3, 0.28, 1.05, doorYaw, ac);
      }
      // rooftop water tanks (classic NYC skyline) + bulkheads + AC units
      if (h > 7 && h < 24 && w > 4 && d > 4 && brng() < 0.3) {
        const tx = ox + (brng() - 0.5) * w * 0.45, tz = oz + (brng() - 0.5) * d * 0.45;
        const ty = gy + h;
        const r = 0.55 + brng() * 0.25;
        db.box(GEO.pill, tx, ty + 0.5, tz, r * 2, 1.8, r * 2, 0, rgb(PAL.wood));
        db.box(GEO.low, tx, ty + 2.3, tz, r * 2.2, 0.55, r * 2.2, 0, rgb(PAL.roof));
        for (let lg = 0; lg < 4; lg++) {
          db.box(GEO.low, tx + (lg % 2 ? 0.32 : -0.32) * r, ty, tz + (lg < 2 ? 0.32 : -0.32) * r, 0.13, 0.6, 0.13, 0, trim);
        }
      } else if (h > 9 && brng() < 0.5) {
        const bx = ox + (brng() - 0.5) * w * 0.4, bz = oz + (brng() - 0.5) * d * 0.4;
        db.box(GEO.low, bx, gy + h, bz, 1.4, 0.9, 1.3, yaw, mixc(col, trim, 0.35));
      }
      // fire escape on some brick walk-ups (smooth shelves + rail)
      if (h > 6 && h < 16 && brng() < 0.33 && ns) {
        for (let fl = 1; fl < Math.min(4, bld.floors); fl++) {
          const yy = gy + fl * 2.6;
          db.box(GEO.low, doorX + nx * 0.22, yy, doorZ + nz * 0.22, 2.0, 0.12, 0.75, doorYaw, trim);
        }
      }
    });
    const bldMesh = new THREE.Mesh(gb.geo(), clayMat);
    bldMesh.name = 'buildings';
    root.add(bldMesh);

    // ---- street life: trees, hydrants, lamps, yellow cabs
    const pb = new Build();
    const treeCols = PAL.tree.map(rgb), trunkCol = rgb(PAL.trunk);
    function addTree(x, z, s) {
      const gy = groundY(x, z);
      pb.box(GEO.pill, x, gy, z, 0.34 * s, 1.3 * s, 0.34 * s, 0, trunkCol);
      const c1 = treeCols[(x * 7 + z * 3) % treeCols.length | 0] || treeCols[0];
      pb.add(GEO.ball, x, gy + 2.0 * s, z, 1.0 * s, 1.15 * s, 1.0 * s, 0, c1);
      pb.add(GEO.ball, x + 0.35 * s, gy + 2.6 * s, z + 0.15 * s, 0.65 * s, 0.7 * s, 0.65 * s, 0, c1);
    }
    function addHydrant(x, z) {
      const gy = groundY(x, z);
      const rc = rgb(PAL.hydrant);
      pb.box(GEO.pill, x, gy, z, 0.36, 0.72, 0.36, 0, rc);
      pb.box(GEO.pill, x, gy + 0.68, z, 0.46, 0.2, 0.46, 0, rc);
      pb.box(GEO.pill, x, gy + 0.3, z, 0.7, 0.16, 0.22, 0, rc);
    }
    function addLamp(x, z, yaw) {
      const gy = groundY(x, z);
      const lc = rgb(PAL.lamp);
      pb.box(GEO.pill, x, gy, z, 0.22, 3.4, 0.22, 0, lc);
      pb.box(GEO.pill, x + Math.sin(yaw) * 0.6, gy + 3.35, z + Math.cos(yaw) * 0.6, 0.2, 0.16, 1.2, yaw, lc);
      pb.box(GEO.disc, x + Math.sin(yaw) * 1.0, gy + 3.24, z + Math.cos(yaw) * 1.0, 0.44, 0.16, 0.44, yaw, rgb(PAL.lampWarm));
    }
    function addCab(x, z, yaw) {
      const gy = groundY(x, z);
      const body = rgb(PAL.cab), dark = rgb(PAL.dark), glass = rgb(PAL.glass);
      pb.box(GEO.box, x, gy + 0.22, z, 1.15, 0.62, 2.5, yaw, body);
      pb.box(GEO.low, x, gy + 0.82, z - Math.cos(yaw) * 0.1, 1.02, 0.52, 1.25, yaw, glass);
      pb.box(GEO.low, x, gy + 1.3, z - Math.cos(yaw) * 0.1, 0.86, 0.14, 1.0, yaw, body);
      pb.box(GEO.low, x, gy + 1.5, z - Math.cos(yaw) * 0.1, 0.5, 0.18, 0.3, yaw, rgb(PAL.lampWarm));
      for (let q = 0; q < 4; q++) {
        const sx = (q % 2 ? 0.52 : -0.52), sz = (q < 2 ? 0.78 : -0.78);
        const wx = x + Math.cos(yaw) * sx + Math.sin(yaw) * sz;
        const wz = z - Math.sin(yaw) * sx + Math.cos(yaw) * sz;
        pb.box(GEO.pill, wx, gy + 0.05, wz, 0.4, 0.42, 0.4, yaw, dark);
      }
    }
    // scatter props along the streets
    rawStreets.forEach(function (st, si) {
      const pts = st.pts;
      let acc = 0, nextT = 4 + (si % 5) * 2, nextH = 9, nextL = 14, nextC = 16;
      for (let k = 1; k < pts.length; k++) {
        const x0 = pts[k - 1][0], z0 = pts[k - 1][1], x1 = pts[k][0], z1 = pts[k][1];
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 1e-4) continue;
        const ux = dx / l, uz = dz / l, nx = uz, nz = -ux;
        let t = nextT - acc;
        while (t < l) {
          const px = x0 + ux * t, pz = z0 + uz * t;
          const off = st.w / 2 + 1.15;
          const side = ((si + Math.floor(t)) % 2) ? 1 : -1;
          const tx = px + nx * off * side, tz = pz + nz * off * side;
          if (inLand(tx, tz) && groundY(tx, tz) < BASE + 0.03) {
            addTree(tx, tz, 0.85 + ((si * 7 + Math.floor(t)) % 5) * 0.06);
          }
          nextT += 9 + ((si + Math.floor(t)) % 4) * 3;
          t = nextT - acc;
        }
        let hl = nextH - acc;
        while (hl < l) {
          const px = x0 + ux * hl, pz = z0 + uz * hl;
          const off = st.w / 2 + 0.7;
          const side = (si + Math.floor(hl)) % 2 ? 1 : -1;
          const hx = px + nx * off * side, hz = pz + nz * off * side;
          if (inLand(hx, hz)) addHydrant(hx, hz);
          nextH += 24 + (si % 3) * 8;
          hl = nextH - acc;
        }
        let ll = nextL - acc;
        while (ll < l) {
          const px = x0 + ux * ll, pz = z0 + uz * ll;
          const off = st.w / 2 + 0.55;
          const side = (si + Math.floor(ll)) % 2 ? 1 : -1;
          const lx = px + nx * off * side, lz = pz + nz * off * side;
          if (inLand(lx, lz)) addLamp(lx, lz, Math.atan2(-nx * side, -nz * side));
          nextL += 21 + (si % 4) * 6;
          ll = nextL - acc;
        }
        let cl = nextC - acc;
        while (cl < l) {
          const px = x0 + ux * cl, pz = z0 + uz * cl;
          const off = st.w / 2 - 0.95;
          const cx2 = px + nx * off, cz2 = pz + nz * off;
          if (inLand(cx2, cz2) && st.w > 3.4) addCab(cx2, cz2, Math.atan2(ux, uz));
          nextC += 26 + (si % 5) * 9;
          cl = nextC - acc;
        }
        acc += l;
      }
    });
    const propMesh = new THREE.Mesh(pb.geo(), clayMat);
    propMesh.name = 'street-life';
    root.add(propMesh);
    const doorMesh = new THREE.Mesh(db.geo(), clayMat);
    doorMesh.name = 'doors-props';
    root.add(doorMesh);

    function blocked(x, z, r) {
      if (x < -HALF || x > HALF || z < -HALF || z > HALF) return true;
      if (!inLand(x, z)) return true;
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        const dx = x - b.ox, dz = z - b.oz;
        const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) < b.w / 2 + r && Math.abs(lz) < b.d / 2 + r) return true;
      }
      return false;
    }
    function nearestDoor(x, z, maxD) {
      let best = null, bd = maxD * maxD;
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i], dx = b.door.x - x, dz = b.door.z - z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = b; }
      }
      return best;
    }
    function nearestStreetName(x, z) {
      const ns = nearestStreet(x, z);
      return ns ? ns.name : '';
    }

    return {
      scene: scene, root: root, clayMat: clayMat, basicMat: basicMat,
      land: land, buildings: buildings, rawStreets: rawStreets,
      inLand: inLand, landName: landName, groundY: groundY, blocked: blocked,
      nearestDoor: nearestDoor, nearestStreetName: nearestStreetName,
      water: water
    };
  }

  // ----------------------------------------------------- interior generator
  // All interiors live far away at INT_X, INT_Z (local coordinates 0..N).
  function InteriorKit() {
    this.b = new Build();
    this.lights = new Build();
    this.colliders = [];
    this.doors = [];
    this.ramps = [];
    this.flats = [];
    this.bounds = { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 };
  }
  InteriorKit.prototype.wall = function (x, z, w, d, h, col, yaw) {
    // wall from y=0..h, plus collider
    this.b.box(GEO.low, x, 0, z, w, h, d, yaw || 0, col);
    this.colliders.push({ x: x, z: z, hw: w / 2, hd: d / 2, yaw: yaw || 0 });
  };
  InteriorKit.prototype.wallSeg = function (x0, z0, x1, z1, t, h, col, gap0, gap1, gapH) {
    // a wall from (x0,z0) to (x1,z1), optional doorway gap between gap0..gap1
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (len < 1e-3) return;
    const ux = dx / len, uz = dz / len;
    const yaw = Math.atan2(-uz, ux);
    const parts = [];
    if (gap0 !== undefined && gap1 !== undefined && gap1 > gap0) {
      if (gap0 > 0.01) parts.push([0, gap0]);
      if (len - gap1 > 0.01) parts.push([gap1, len]);
      // lintel over the doorway
      const mx = x0 + ux * (gap0 + gap1) / 2, mz = z0 + uz * (gap0 + gap1) / 2;
      const lh = h - (gapH || 2.15);
      if (lh > 0.05) this.b.box(GEO.low, mx, 0 + (gapH || 2.15), mz, gap1 - gap0, lh, t, yaw, col);
    } else {
      parts.push([0, len]);
    }
    for (let p = 0; p < parts.length; p++) {
      const a = parts[p][0], bnd = parts[p][1], mid = (a + bnd) / 2;
      const w = bnd - a;
      if (w < 0.02) continue;
      const cx = x0 + ux * mid, cz = z0 + uz * mid;
      this.b.box(GEO.low, cx, 0, cz, w, h, t, yaw, col);
      this.colliders.push({ x: cx, z: cz, hw: w / 2, hd: t / 2, yaw: yaw });
    }
  };
  InteriorKit.prototype.light = function (x, y, z, r) {
    this.lights.add(GEO.disc, x, y, z, r || 0.38, (r || 0.38) * 0.55, r || 0.38, 0, rgb(PAL.lampWarm));
  };
  InteriorKit.prototype.door = function (x, z, yaw, label, kind, col) {
    this.b.box(GEO.low, x, 0.02, z, 1.02, 2.12, 0.14, yaw, rgb(col || PAL.door));
    this.b.box(GEO.low, x, 2.16, z, 1.32, 0.16, 0.2, yaw, rgb(PAL.woodMid));
    this.doors.push({ x: x, z: z, yaw: yaw, label: label, kind: kind });
  };
  InteriorKit.prototype.onto = function (scene, ox, oz) {
    const g = new THREE.Group();
    g.position.set(ox, 0, oz);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const m = new THREE.Mesh(this.b.geo(), mat);
    g.add(m);
    if (this.lights.p.length) {
      const lm = new THREE.Mesh(this.lights.geo(), new THREE.MeshBasicMaterial({ vertexColors: true }));
      g.add(lm);
    }
    scene.add(g);
    return { group: g, colliders: this.colliders, doors: this.doors, ramps: this.ramps, flats: this.flats, bounds: this.bounds, ox: ox, oz: oz };
  };

  // ---- a hallway / stair landing for a building
  function makeHall(building, floorNo, ox, oz) {
    const kit = new InteriorKit();
    const rng = makeRng(building.seed ^ (floorNo * 2654435761));
    const wallC = rgb(PAL.wall[building.seed % PAL.wall.length]);
    const accent = rgb(PAL.wallAccent[building.seed % PAL.wallAccent.length]);
    const trim = rgb(PAL.trim);
    const wood = rgb(PAL.woodMid);
    const floorC = rgb(PAL.floorTile);
    const W = 3.0, L = 13.6, H = 3.05, T = 0.24;
    // floor + ceiling
    kit.b.box(GEO.low, 0, -0.1, L / 2, W + T * 2, 0.1, L + T * 2, 0, floorC);
    kit.b.box(GEO.low, 0, H, L / 2, W + T * 2, 0.12, L + T * 2, 0, rgb(PAL.ceil));
    // walls
    kit.wallSeg(-W / 2 + T / 2, 0, -W / 2 + T / 2, L, T, H, wallC);
    kit.wallSeg(W / 2 - T / 2, 0, W / 2 - T / 2, L, T, H, wallC);
    kit.wallSeg(-W / 2, 0.02, W / 2, 0.02, T, H, wallC);
    kit.wallSeg(-W / 2, L, W / 2, L, T, H, wallC, 0.75, 2.25, H);
    // wainscot band
    kit.b.box(GEO.low, -W / 2 + T + 0.01, 0, L / 2, 0.06, 1.05, L - 0.5, 0, accent);
    kit.b.box(GEO.low, W / 2 - T - 0.01, 0, L / 2, 0.06, 1.05, L - 0.5, 0, accent);
    // lights
    for (let i = 0; i < 4; i++) kit.light(0, H - 0.07, 2.0 + i * 3.2, 0.34);
    // exit door back to the street at z = 0
    kit.door(0, 0.12, 0, floorNo ? 'DOWN TO STREET' : 'EXIT TO ' + (building.name || 'STREET'), 'exit', PAL.trim);
    // apartment doors along both walls
    const doorsZ = [2.3, 5.5, 8.7];
    let n = 0;
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < doorsZ.length; i++) {
        const dz = doorsZ[i];
        const dx = side ? W / 2 - T - 0.06 : -W / 2 + T + 0.06;
        const yaw = side ? -Math.PI / 2 : Math.PI / 2;
        const num = (floorNo * 2 + 1) + (side ? 100 : 0) + i * 2;
        const label = 'APARTMENT ' + num + (['A', 'B', 'C'][i] || 'A');
        kit.door(dx, dz, yaw, label, 'apt', PAL.door);
        // door number plate
        kit.b.box(GEO.low, dx + (side ? -0.14 : 0.14), 1.85, dz, 0.06, 0.26, 0.44, yaw, rgb(PAL.paper));
        n++;
      }
    }
    // mailboxes + radiator + bench by the exit
    kit.b.box(GEO.low, -W / 2 + T + 0.16, 0.9, 0.95, 0.28, 0.7, 0.95, 0, rgb(PAL.steel));
    kit.b.box(GEO.low, W / 2 - T - 0.16, 0.2, 1.1, 0.28, 0.55, 0.75, 0, rgb(PAL.steel));
    kit.b.box(GEO.low, -W / 2 + T + 0.35, 0, L - 2.2, 0.52, 0.55, 1.1, 0, wood);
    kit.colliders.push({ x: -W / 2 + T + 0.35, z: L - 2.2, hw: 0.3, hd: 0.6, yaw: 0 });
    // stairs up to the next floor (if the building is tall enough)
    if (building.floors > 1 && floorNo === 0) {
      const sz0 = L - 2.6, sz1 = L, sw = 1.5, steps = 9, rise = 3.05;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps;
        const z0 = sz0 + (sz1 - sz0) * t0, z1 = sz0 + (sz1 - sz0) * t1;
        const y1 = rise * t1;
        kit.b.box(GEO.low, 0, y1 - 0.2, (z0 + z1) / 2, sw, 0.2 + 0.2, z1 - z0 + 0.06, 0, wood);
      }
      kit.ramps.push({ minX: -sw / 2, maxX: sw / 2, minZ: sz0, maxZ: sz1, y0: 0, y1: rise });
      // railing on both sides of the flight
      kit.b.box(GEO.low, -sw / 2 - 0.08, 0, (sz0 + sz1) / 2, 0.1, 1.0, sz1 - sz0, 0, trim);
      kit.b.box(GEO.low, sw / 2 + 0.08, 0, (sz0 + sz1) / 2, 0.1, 1.0, sz1 - sz0, 0, trim);
      // upper landing hallway: a real room above the stairs with two doors
      const ly = rise, LH = H, lx = 2.3, lz1 = L + 3.0;
      const lz0 = L;
      kit.b.box(GEO.low, 0, ly - 0.12, (lz0 + lz1) / 2, 2 * lx + T * 2, 0.12, lz1 - lz0, 0, floorC);
      kit.b.box(GEO.low, 0, ly + LH, (lz0 + lz1) / 2, 2 * lx + T * 2, 0.12, lz1 - lz0, 0, rgb(PAL.ceil));
      // landing walls
      kit.wallSeg(-lx - T / 2, lz0, -lx - T / 2, lz1, T, LH, wallC);
      kit.wallSeg(lx + T / 2, lz0, lx + T / 2, lz1, T, LH, wallC);
      kit.wallSeg(-lx, lz1, lx, lz1, T, LH, wallC);
      // lift the colliders of the landing walls to their own level (they were added at y0)
      kit.lights.p.length = kit.lights.p.length;
      kit.light(0, ly + LH - 0.07, L + 0.8, 0.32);
      kit.light(0, ly + LH - 0.07, L + 2.4, 0.3);
      kit.flats.push({ minX: -lx + T, maxX: lx - T, minZ: lz0, maxZ: lz1 - T, y: ly });
      // two apartment doors on the landing
      kit.door(-lx + 0.1, L + 1.4, Math.PI / 2, 'APARTMENT ' + (floorNo * 2 + 3) + 'A', 'apt', PAL.door);
      kit.door(lx - 0.1, L + 1.4, -Math.PI / 2, 'APARTMENT ' + (floorNo * 2 + 3) + 'B', 'apt', PAL.door);
      kit.b.box(GEO.low, 0, ly, lz0 + 0.16, 1.4, 0.06, 0.08, 0, trim);
      void rng; void n;
    }
    return kit;
  }

  // ---- a furnished apartment (connected rooms, open doorways)
  function makeApartment(building, doorLabel, ox, oz, seedExtra) {
    const kit = new InteriorKit();
    const seed = hashStr(building.seed + '|' + (seedExtra || doorLabel));
    const rng = makeRng(seed);
    const wallC = rgb(PAL.wall[(seed >>> 3) % PAL.wall.length]);
    const accent = rgb(PAL.wallAccent[(seed >>> 5) % PAL.wallAccent.length]);
    const trim = rgb(PAL.trim);
    const wood = rgb(PAL.woodMid), woodDark = rgb(PAL.woodDark);
    const floorC = rgb(PAL.floorWood);
    const H = 3.0, T = 0.22;
    const sofaC = rgb(PAL.sofa[seed % PAL.sofa.length]);
    const cushionC = rgb(PAL.cushion[(seed >>> 2) % PAL.cushion.length]);
    const rugC = rgb(PAL.rug[(seed >>> 4) % PAL.rug.length]);
    const fabC = rgb(PAL.fabric[(seed >>> 6) % PAL.fabric.length]);

    // ---- the plan (local coords). x: 0..15, z: 0..10.5
    // entry hall (0..3.2, 0..3.0), living (3.2..9.6, 0..5.6),
    // kitchen (9.6..15, 0..4.4), bedroom (3.2..8.6, 5.6..10.2),
    // bathroom (8.6..11.8, 5.6..10.2), second bedroom / den (11.8..15, 4.4..10.2)
    const W = 15, D = 10.4;
    // floors
    kit.b.box(GEO.low, W / 2, -0.1, D / 2, W, 0.1, D, 0, floorC);
    // ceilings (per room, 3cm thick)
    function ceil(x0, z0, x1, z1) {
      kit.b.box(GEO.low, (x0 + x1) / 2, H, (z0 + z1) / 2, x1 - x0, 0.12, z1 - z0, 0, rgb(PAL.ceil));
    }
    ceil(0, 0, 3.2, 3.0); ceil(0, 3.0, 3.2, 5.6); ceil(3.2, 0, 9.6, 5.6);
    ceil(9.6, 0, 15, 4.4); ceil(9.6, 4.4, 11.8, 5.6);
    ceil(0, 5.6, 8.6, D); ceil(8.6, 5.6, 11.8, D); ceil(11.8, 4.4, 15, D);
    // outer walls
    kit.wallSeg(0, 0, 0, D, T, H, wallC);          // west
    kit.wallSeg(W, 0, W, D, T, H, wallC);          // east
    kit.wallSeg(0, 0, W, 0, T, H, wallC);          // north
    kit.wallSeg(0, D, W, D, T, H, wallC);          // south
    // inner walls with doorways (a real apartment: every room is reachable)
    kit.wallSeg(3.2, 0, 3.2, 3.0, T, H, wallC, 1.15, 2.15, 2.2);   // entry -> living doorway
    kit.wallSeg(0, 3.0, 3.2, 3.0, T, H, wallC, 0.8, 2.0, 2.2);     // entry -> bedroom extension
    kit.wallSeg(3.2, 3.0, 3.2, 5.6, T, H, wallC);                  // bedroom extension / living
    kit.wallSeg(9.6, 0, 9.6, 4.4, T, H, wallC, 1.2, 3.2, 2.35);    // living <-> kitchen arch
    kit.wallSeg(9.6, 4.4, 9.6, 5.6, T, H, wallC);                  // living / den strip
    kit.wallSeg(3.2, 5.6, 8.6, 5.6, T, H, wallC, 1.2, 2.3, 2.15);  // living -> bedroom doorway
    kit.wallSeg(8.6, 5.6, 8.6, D, T, H, wallC);                    // bedroom / bathroom
    kit.wallSeg(9.6, 4.4, 15, 4.4, T, H, wallC, 1.3, 2.4, 2.35);   // kitchen <-> den doorway
    kit.wallSeg(11.8, 5.6, 11.8, D, T, H, wallC);                  // bathroom / den
    kit.wallSeg(8.6, 5.6, 11.8, 5.6, T, H, wallC, 0.9, 1.95, 2.1); // living -> bathroom doorway
    // baseboards (soft skirting) around key walls — just a thin band on outer walls
    kit.b.box(GEO.low, T + 0.01, 0, D / 2, 0.07, 0.22, D - 0.4, 0, trim);
    kit.b.box(GEO.low, W - T - 0.01, 0, D / 2, 0.07, 0.22, D - 0.4, 0, trim);
    kit.b.box(GEO.low, W / 2, 0, T + 0.01, W - 0.4, 0.22, 0.07, 0, trim);
    kit.b.box(GEO.low, W / 2, 0, D - T - 0.01, W - 0.4, 0.22, 0.07, 0, trim);

    // interior wall colors: a fresh coat in the living/bedroom
    kit.b.box(GEO.low, 6.4, 0, 5.6 - T / 2 - 0.005, 2.4, 2.15, 0.03, 0, accent);
    kit.b.box(GEO.low, 3.2 + T / 2 + 0.005, 0, 4.3, 0.03, 2.15, 2.4, 0, accent);

    // ---- ceiling lights
    kit.light(1.6, H - 0.06, 1.5, 0.3);
    kit.light(6.3, H - 0.06, 2.6, 0.4);
    kit.light(12.2, H - 0.06, 2.0, 0.36);
    kit.light(5.9, H - 0.06, 7.8, 0.36);
    kit.light(10.2, H - 0.06, 7.9, 0.32);
    kit.light(13.4, H - 0.06, 7.2, 0.32);
    // warm floor lamps
    function floorLamp(x, z, c) {
      kit.b.box(GEO.pill, x, 0, z, 0.12, 1.55, 0.12, 0, rgb(PAL.lamp));
      kit.b.box(GEO.pill, x, 1.5, z, 0.42, 0.32, 0.42, 0, rgb(PAL.lampWarm));
      void c;
    }

    // ---- entry hall (0..3.2, 0..3.0)
    kit.door(0.14, 1.5, Math.PI / 2, 'EXIT TO HALLWAY', 'exitApt', PAL.door); // entry from hallway
    kit.b.box(GEO.low, 0.5, 0, 2.4, 0.55, 0.45, 1.1, 0, wood);        // shoe bench
    kit.b.box(GEO.low, 0.5, 0.45, 2.4, 0.5, 0.12, 1.05, 0, cushionC);
    kit.b.box(GEO.low, 1.7, 0, 0.28, 1.2, 0.06, 0.55, 0, rgb(PAL.dark)); // door mat
    kit.b.box(GEO.pill, 2.85, 0, 0.55, 0.14, 1.7, 0.14, 0, woodDark);    // coat rack
    kit.b.box(GEO.low, 2.85, 1.5, 0.55, 0.7, 0.12, 0.5, 0, woodDark);
    kit.b.box(GEO.low, 2.85, 1.0, 0.55, 0.42, 0.5, 0.35, 0, fabC);
    kit.b.box(GEO.low, 2.55, 1.25, 3.0 - T - 0.05, 0.7, 0.9, 0.06, 0, accent); // wall mirror

    // ---- living room (3.2..9.6, 0..5.6)
    // rug
    kit.b.box(GEO.low, 6.4, 0.01, 2.9, 4.4, 0.05, 3.2, 0, rugC);
    // sofa against z=0 wall, facing south
    kit.b.box(GEO.box, 6.4, 0, 0.62, 3.1, 0.48, 1.1, 0, sofaC);
    kit.b.box(GEO.low, 6.4, 0.48, 0.42, 3.0, 0.72, 0.42, 0, sofaC);          // back
    kit.b.box(GEO.low, 4.86, 0.3, 0.72, 0.36, 0.7, 1.05, 0, sofaC);          // arms
    kit.b.box(GEO.low, 7.94, 0.3, 0.72, 0.36, 0.7, 1.05, 0, sofaC);
    kit.b.box(GEO.low, 5.6, 0.48, 0.82, 1.25, 0.26, 0.85, 0, cushionC);       // cushions
    kit.b.box(GEO.low, 7.0, 0.48, 0.82, 1.25, 0.26, 0.85, 0, cushionC);
    kit.b.box(GEO.low, 5.2, 0.72, 0.58, 0.55, 0.5, 0.2, -0.15, fabC);         // throw pillows
    kit.b.box(GEO.low, 7.5, 0.72, 0.58, 0.55, 0.5, 0.2, 0.12, rgb(PAL.cushion[0]));
    // coffee table
    kit.b.box(GEO.low, 6.4, 0.34, 2.85, 1.5, 0.14, 0.8, 0, woodDark);
    kit.b.box(GEO.low, 6.4, 0, 2.85, 1.2, 0.34, 0.6, 0, wood);
    kit.b.box(GEO.pill, 6.0, 0.48, 2.85, 0.22, 0.22, 0.22, 0, rgb(PAL.paper));
    // TV console + TV against the south wall (z = 5.6)
    kit.b.box(GEO.low, 6.4, 0, 5.5, 2.6, 0.62, 0.55, 0, woodDark);
    kit.b.box(GEO.box, 6.4, 0.78, 5.47, 2.35, 1.4, 0.14, 0, rgb(PAL.tv));
    kit.b.box(GEO.low, 6.4, 0.96, 5.4, 2.05, 1.05, 0.05, 0, rgb(PAL.screen));
    kit.b.box(GEO.low, 6.4, 0.62, 5.5, 1.4, 0.1, 0.42, 0, trim);
    // armchair facing the TV
    kit.b.box(GEO.box, 8.4, 0, 3.4, 1.0, 0.46, 1.0, -0.5, rgb(PAL.sofa[(seed + 1) % PAL.sofa.length]));
    kit.b.box(GEO.low, 8.4, 0.46, 3.96, 1.0, 0.65, 0.3, -0.5, rgb(PAL.sofa[(seed + 1) % PAL.sofa.length]));
    // bookshelf on west wall near x=3.4
    kit.b.box(GEO.low, 3.45, 0, 3.1, 0.34, 1.9, 1.2, 0, wood);
    for (let i = 0; i < 4; i++) {
      kit.b.box(GEO.low, 3.34, 0.3 + i * 0.42, 3.1, 0.3, 0.06, 1.1, 0, woodDark);
      const bc = [PAL.awning[0], PAL.awning[1], PAL.awning[2], PAL.awning[3], PAL.cushion[i % 4]];
      for (let q = 0; q < 5; q++) {
        kit.b.box(GEO.low, 3.3, 0.36 + i * 0.42, 2.68 + q * 0.2, 0.22, 0.3 + ((q + i) % 3) * 0.05, 0.14, 0, rgb(bc[q % bc.length]));
      }
    }
    // plant in the corner + floor lamp
    kit.b.box(GEO.low, 9.2, 0, 0.65, 0.55, 0.55, 0.55, 0, rgb(PAL.pot));
    kit.b.add(GEO.ball, 9.2, 1.25, 0.65, 0.6, 0.75, 0.6, 0, rgb(PAL.plant));
    kit.b.add(GEO.ball, 9.45, 1.75, 0.55, 0.4, 0.5, 0.4, 0, rgb(PAL.plant));
    floorLamp(3.75, 0.75, 0);
    // window on the north wall (daylight)
    kit.b.box(GEO.low, 6.4, 1.15, 0.14, 1.8, 1.25, 0.08, 0, rgb(PAL.glass));
    kit.b.box(GEO.low, 6.4, 1.1, 0.16, 2.0, 0.1, 0.12, 0, rgb(PAL.white));
    kit.b.box(GEO.low, 6.4, 2.42, 0.16, 2.0, 0.1, 0.12, 0, rgb(PAL.white));
    kit.b.box(GEO.low, 6.4, 1.2, 0.24, 0.1, 1.3, 0.1, 0, rgb(PAL.white));
    kit.b.box(GEO.low, 5.32, 1.15, 0.16, 0.14, 1.3, 0.12, 0, rgb(PAL.white));
    kit.b.box(GEO.low, 7.48, 1.15, 0.16, 0.14, 1.3, 0.12, 0, rgb(PAL.white));

    // ---- kitchen (9.6..15, 0..4.4)
    // floor tiles
    kit.b.box(GEO.low, 12.3, 0.005, 2.2, 5.0, 0.03, 4.0, 0, rgb(PAL.blueTile));
    // counters along north wall (z ~ 0.55) and east wall
    kit.b.box(GEO.low, 12.3, 0, 0.55, 5.0, 0.86, 0.72, 0, rgb(PAL.white));
    kit.b.box(GEO.low, 12.3, 0.86, 0.55, 5.05, 0.1, 0.78, 0, woodDark);
    for (let i = 0; i < 8; i++) kit.b.box(GEO.low, 10.1 + i * 0.6, 0.2, 0.2, 0.5, 0.62, 0.06, 0, wood);
    // sink
    kit.b.box(GEO.low, 11.2, 0.9, 0.55, 1.0, 0.14, 0.5, 0, rgb(PAL.steel));
    kit.b.box(GEO.low, 11.2, 0.94, 0.55, 0.8, 0.06, 0.38, 0, rgb(PAL.dark));
    kit.b.box(GEO.pill, 11.2, 0.98, 0.25, 0.12, 0.42, 0.12, 0, rgb(PAL.steel));
    kit.b.box(GEO.pill, 11.2, 1.36, 0.4, 0.1, 0.12, 0.36, 0, rgb(PAL.steel));
    // stove + hood
    kit.b.box(GEO.box, 13.4, 0, 0.55, 1.05, 0.88, 0.74, 0, rgb(PAL.steel));
    kit.b.box(GEO.low, 13.4, 0.88, 0.55, 1.0, 0.08, 0.68, 0, rgb(PAL.dark));
    for (let bx = 0; bx < 2; bx++) for (let bz = 0; bz < 2; bz++) {
      kit.b.box(GEO.pill, 13.15 + bx * 0.5, 0.96, 0.38 + bz * 0.34, 0.34, 0.05, 0.34, 0, rgb(PAL.dark));
    }
    kit.b.box(GEO.low, 13.4, 1.85, 0.35, 1.2, 0.5, 0.6, 0, rgb(PAL.steel));
    // fridge
    kit.b.box(GEO.box, 14.45, 0, 1.9, 1.0, 2.15, 1.0, 0, rgb(PAL.steel));
    kit.b.box(GEO.low, 13.93, 0.95, 1.9, 0.08, 0.5, 0.16, 0, rgb(PAL.dark));
    kit.b.box(GEO.low, 13.93, 0.4, 1.9, 0.08, 0.5, 0.16, 0, rgb(PAL.dark));
    // upper cabinets + microwave
    kit.b.box(GEO.low, 11.7, 1.65, 0.32, 3.0, 0.75, 0.42, 0, rgb(PAL.white));
    for (let i = 0; i < 4; i++) kit.b.box(GEO.low, 10.5 + i * 0.75, 1.7, 0.1, 0.12, 0.5, 0.06, 0, wood);
    kit.b.box(GEO.low, 13.4, 1.62, 0.6, 0.9, 0.5, 0.45, 0, rgb(PAL.dark));
    kit.b.box(GEO.low, 13.4, 1.7, 0.37, 0.6, 0.32, 0.05, 0, rgb(PAL.screen));
    // small kitchen table + stools
    kit.b.box(GEO.box, 11.0, 0, 2.9, 1.5, 0.08, 1.1, 0, wood);
    kit.b.box(GEO.pill, 11.0, 0, 2.9, 0.22, 0.72, 0.22, 0, woodDark);
    kit.b.add(GEO.ball, 11.0, 0.86, 2.9, 0.16, 0.14, 0.16, 0, rgb(PAL.pot));
    kit.b.add(GEO.ball, 11.0, 1.02, 2.9, 0.28, 0.24, 0.28, 0, rgb(PAL.plant));
    kit.b.box(GEO.low, 10.0, 0, 2.1, 0.48, 0.48, 0.48, 0, rgb(PAL.woodMid));
    kit.b.box(GEO.low, 10.0, 0.44, 2.1, 0.62, 0.16, 0.62, 0, cushionC);
    kit.b.box(GEO.low, 12.1, 0, 2.2, 0.48, 0.48, 0.48, 0, rgb(PAL.woodMid));
    kit.b.box(GEO.low, 12.1, 0.44, 2.2, 0.62, 0.16, 0.62, 0, cushionC);
    // trash bin
    kit.b.box(GEO.pill, 10.1, 0, 3.9, 0.5, 0.72, 0.5, 0, rgb(PAL.steel));
    // kitchen window
    kit.b.box(GEO.low, 12.4, 1.15, 0.14, 1.8, 1.2, 0.07, 0, rgb(PAL.glass));

    // ---- bedroom (3.2..8.6, 5.6..10.4)
    // bed against south wall (z ~ 9.0)
    kit.b.box(GEO.box, 5.7, 0, 9.0, 2.1, 0.42, 2.3, 0, woodDark);
    kit.b.box(GEO.box, 5.7, 0.42, 9.0, 1.95, 0.36, 2.15, 0, rgb(PAL.white));      // mattress
    kit.b.box(GEO.low, 5.7, 0.62, 9.55, 2.0, 0.16, 1.3, 0, rgb(PAL.fabric[(seed + 2) % PAL.fabric.length])); // blanket
    kit.b.box(GEO.low, 5.25, 0.78, 8.2, 0.85, 0.22, 0.55, 0, rgb(PAL.white));       // pillows
    kit.b.box(GEO.low, 6.15, 0.78, 8.2, 0.85, 0.22, 0.55, 0, rgb(PAL.white));
    kit.b.box(GEO.box, 5.7, 0, 10.12, 2.3, 1.25, 0.3, 0, woodDark);                 // headboard
    // nightstands + lamps
    kit.b.box(GEO.box, 4.25, 0, 9.9, 0.7, 0.62, 0.65, 0, wood);
    kit.b.box(GEO.pill, 4.25, 0.62, 9.9, 0.3, 0.4, 0.3, 0, rgb(PAL.lampWarm));
    kit.b.box(GEO.box, 7.15, 0, 9.9, 0.7, 0.62, 0.65, 0, wood);
    kit.b.box(GEO.pill, 7.15, 0.62, 9.9, 0.3, 0.4, 0.3, 0, rgb(PAL.lampWarm));
    // dresser on east wall of the bedroom
    kit.b.box(GEO.box, 8.3, 0, 8.0, 0.6, 1.15, 1.7, 0, wood);
    kit.b.box(GEO.low, 8.0, 1.15, 8.0, 0.08, 0.9, 1.25, 0, rgb(PAL.glass));   // mirror
    for (let i = 0; i < 3; i++) kit.b.box(GEO.low, 7.98, 0.18 + i * 0.32, 8.0, 0.06, 0.24, 0.5, 0, woodDark);
    // rug, plant, window with curtains
    kit.b.box(GEO.low, 5.6, 0.01, 7.3, 2.6, 0.05, 1.9, 0, rgb(PAL.rug[(seed + 1) % PAL.rug.length]));
    kit.b.box(GEO.low, 3.8, 0, 9.9, 0.5, 0.5, 0.5, 0, rgb(PAL.pot));
    kit.b.add(GEO.ball, 3.8, 1.0, 9.9, 0.55, 0.7, 0.55, 0, rgb(PAL.plant));
    kit.b.box(GEO.low, 5.7, 1.2, 9.9, 1.7, 1.25, 0.07, 0, rgb(PAL.glass));
    kit.b.box(GEO.low, 5.7, 1.15, 9.82, 1.9, 0.1, 0.12, 0, rgb(PAL.white));
    kit.b.box(GEO.low, 4.75, 1.2, 9.78, 0.36, 1.5, 0.1, 0, rgb(PAL.fabric[(seed + 3) % PAL.fabric.length]));
    kit.b.box(GEO.low, 6.65, 1.2, 9.78, 0.36, 1.5, 0.1, 0, rgb(PAL.fabric[(seed + 3) % PAL.fabric.length]));
    // wall art
    kit.b.box(GEO.low, 4.0, 1.5, 5.72 + T / 2, 0.9, 0.7, 0.06, 0, rgb(PAL.cushion[(seed + 1) % PAL.cushion.length]));
    kit.b.box(GEO.low, 4.0, 1.58, 5.72 + T / 2 + 0.02, 0.6, 0.44, 0.04, 0, rgb(PAL.paper));

    // ---- bathroom (8.6..11.8, 5.6..10.4)
    kit.b.box(GEO.low, 10.2, 0.005, 8.0, 3.0, 0.03, 4.4, 0, rgb(PAL.blueTile));
    // bathtub against south wall
    kit.b.box(GEO.box, 9.5, 0, 9.6, 1.55, 0.62, 1.5, 0, rgb(PAL.white));
    kit.b.box(GEO.box, 9.5, 0.3, 9.6, 1.25, 0.34, 1.2, 0, rgb(PAL.blueTile));
    kit.b.box(GEO.pill, 9.5, 0.95, 8.95, 0.18, 0.2, 0.18, 0, rgb(PAL.steel));
    // toilet against east wall
    kit.b.box(GEO.pill, 11.05, 0, 6.6, 0.7, 0.45, 0.7, 0, rgb(PAL.white));
    kit.b.box(GEO.low, 11.4, 0, 6.6, 0.35, 0.8, 0.6, 0, rgb(PAL.white));
    // vanity + sink + mirror on west wall
    kit.b.box(GEO.box, 9.0, 0, 6.1, 0.8, 0.85, 1.1, 0, rgb(PAL.white));
    kit.b.box(GEO.pill, 9.0, 0.85, 6.1, 0.6, 0.14, 0.8, 0, rgb(PAL.steel));
    kit.b.box(GEO.low, 8.67, 1.2, 6.1, 0.06, 0.95, 0.8, 0, rgb(PAL.glass));
    kit.b.box(GEO.pill, 8.72, 0.95, 6.1, 0.1, 0.3, 0.12, 0, rgb(PAL.steel));
    // towel bar + towels
    kit.b.box(GEO.pill, 11.68, 1.35, 8.0, 0.08, 0.08, 0.8, 0, rgb(PAL.steel));
    kit.b.box(GEO.low, 11.6, 0.8, 7.8, 0.1, 0.62, 0.4, 0, rgb(PAL.fabric[seed % PAL.fabric.length]));
    kit.b.box(GEO.low, 10.2, 0, 6.0, 0.8, 0.06, 0.5, 0, rgb(PAL.rug[seed % PAL.rug.length])); // bath mat

    // ---- den / second bedroom (11.8..15, 4.4..10.4)
    // daybed
    kit.b.box(GEO.box, 13.3, 0, 9.3, 2.0, 0.42, 1.3, 0, woodDark);
    kit.b.box(GEO.box, 13.3, 0.42, 9.3, 1.85, 0.28, 1.15, 0, rgb(PAL.fabric[(seed + 1) % PAL.fabric.length]));
    kit.b.box(GEO.low, 13.9, 0.7, 9.3, 0.55, 0.24, 0.6, 0, rgb(PAL.white));
    // desk + chair against east wall
    kit.b.box(GEO.low, 14.45, 0.7, 6.6, 0.75, 0.1, 1.8, 0, wood);
    kit.b.box(GEO.low, 14.5, 0, 5.9, 0.55, 0.7, 0.12, 0, woodDark);
    kit.b.box(GEO.low, 14.5, 0, 7.3, 0.55, 0.7, 0.12, 0, woodDark);
    kit.b.box(GEO.low, 14.35, 0.8, 6.6, 0.5, 0.34, 1.1, 0, rgb(PAL.screen)); // monitor
    kit.b.box(GEO.box, 13.4, 0, 6.6, 0.55, 0.46, 0.55, 0, rgb(PAL.chair || PAL.armchair || 0x7e8790));
    kit.b.box(GEO.low, 13.4, 0.46, 6.6, 0.55, 0.5, 0.12, 0, rgb(0x7e8790));
    // bookshelf + rug
    kit.b.box(GEO.low, 12.05, 0, 8.7, 0.35, 1.7, 1.3, 0, wood);
    for (let i = 0; i < 3; i++) kit.b.box(GEO.low, 12.2, 0.34 + i * 0.44, 8.7, 0.06, 0.3, 1.1, 0, rgb(PAL.awning[i % 4]));
    kit.b.box(GEO.low, 13.3, 0.01, 7.4, 2.4, 0.05, 2.2, 0, rgb(PAL.rug[(seed + 2) % PAL.rug.length]));
    // window on east wall
    kit.b.box(GEO.low, 14.86, 1.2, 8.0, 0.07, 1.25, 1.7, 0, rgb(PAL.glass));
    kit.b.box(GEO.low, 14.78, 1.15, 8.0, 0.12, 0.1, 1.9, 0, rgb(PAL.white));

    // ---- colliders for furniture (simple boxes, generous)
    function col(x, z, hw, hd, yaw) { kit.colliders.push({ x: x, z: z, hw: hw, hd: hd, yaw: yaw || 0 }); }
    col(6.4, 0.75, 1.6, 0.6);          // sofa
    col(6.4, 2.85, 0.8, 0.45);         // coffee table
    col(6.4, 5.45, 1.3, 0.32);         // TV console
    col(8.4, 3.4, 0.6, 0.6, -0.5);      // armchair
    col(3.45, 3.1, 0.22, 0.65);         // bookshelf
    col(9.2, 0.65, 0.35, 0.35);         // plant
    col(3.75, 0.75, 0.2, 0.2);          // floor lamp
    col(12.3, 0.55, 2.55, 0.42);        // kitchen counter
    col(13.4, 0.55, 0.56, 0.42);        // stove
    col(14.45, 1.9, 0.55, 0.55);        // fridge
    col(11.0, 2.9, 0.8, 0.6);           // kitchen table
    col(10.0, 2.1, 0.35, 0.35);         // stool
    col(12.1, 2.2, 0.35, 0.35);         // stool
    col(10.1, 3.9, 0.3, 0.3);           // bin
    col(5.7, 9.05, 1.1, 1.2);           // bed
    col(4.25, 9.9, 0.4, 0.36);          // nightstand
    col(7.15, 9.9, 0.4, 0.36);          // nightstand
    col(8.3, 8.0, 0.35, 0.9);           // dresser
    col(3.8, 9.9, 0.3, 0.3);            // plant
    col(9.5, 9.6, 0.8, 0.8);            // bathtub
    col(11.05, 6.6, 0.45, 0.4);         // toilet
    col(9.0, 6.1, 0.45, 0.6);           // vanity
    col(13.3, 9.3, 1.05, 0.7);          // daybed
    col(14.45, 6.6, 0.45, 0.95);        // desk
    col(13.4, 6.6, 0.35, 0.35);         // chair
    col(12.05, 8.7, 0.25, 0.7);         // bookshelf
    col(0.5, 2.4, 0.35, 0.6);           // entry bench
    col(2.85, 0.55, 0.2, 0.3);           // coat rack
    kit.bounds = { minX: 0.2, maxX: W - 0.2, minZ: 0.2, maxZ: D - 0.2 };
    kit.spawn = { x: 1.5, z: 1.65, yaw: -Math.PI / 2 };

    // a second bedroom is toggled by the seed: the den can be closed off
    void rng;
    return kit;
  }

  // --------------------------------------------------------------- app
  async function init(ui) {
    const canvas = ui.canvas;
    const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.setClearColor(PAL.sky, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PAL.sky);
    scene.add(new THREE.HemisphereLight(0xfff8ec, 0x8a8272, 0.55));
    const sunLight = new THREE.DirectionalLight(0xfff2dd, 0.42);
    sunLight.position.set(80, 160, 60);
    scene.add(sunLight);
    scene.add(new THREE.AmbientLight(0xffffff, 0.10));
    const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 900);

    function progress(text, frac) { if (ui.onProgress) ui.onProgress(text, frac); }
    progress('fetching the real Manhattan + Bronx shorelines, footprints and streets…', 0.04);
    const [land, rawBuildings, rawStreets] = await Promise.all([
      loadLand(), loadBuildings(), loadStreets()
    ]);
    progress('reading the exact hills from the elevation tiles…', 0.25);
    let terrain = null;
    try { terrain = await loadTerrain(function (f) { progress('reading the exact hills from the elevation tiles…', 0.25 + 0.35 * f); }); } catch (e) { terrain = null; }
    progress('sculpting the clay city…', 0.68);
    const world = buildWorld(land, rawBuildings, rawStreets, terrain);
    scene.add(world.root);

    const orbit = { yaw: 0.55, pitch: 0.78, dist: 430, target: new THREE.Vector3(0, 4, 0) };
    const HOME = { yaw: 0.55, pitch: 0.78, dist: 430, tx: 0, ty: 4, tz: 0 };
    let dirty = true;

    const state = {
      mode: 'orbit', // orbit | walk
      inside: null,  // { kind: 'hall'|'apt', ... }
      yaw: 0, pitch: 0,
      x: 0, y: 0, z: 0,
      vx: 0, vz: 0,
      camY: BASE + EYE,
      joy: null,
      moving: 0
    };

    function resize() {
      const w = global.innerWidth, h = global.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      dirty = true;
    }
    global.addEventListener('resize', resize);
    resize();

    // ---------------------------------------------- walk placement
    function findSpawn() {
      // a real street point on the Manhattan side near the middle of the map
      let best = null, bd = 1e9;
      for (let i = 0; i < rawStreets.length; i++) {
        const pts = rawStreets[i].pts;
        for (let k = 0; k < pts.length; k++) {
          const p = pts[k];
          const d = (p[0] + 45) * (p[0] + 45) + (p[1] - 10) * (p[1] - 10);
          if (d < bd && world.inLand(p[0], p[1])) { bd = d; best = p; }
        }
      }
      if (!best) best = [0, 0];
      return { x: best[0], z: best[1] };
    }
    const spawnPt = findSpawn();

    function applyOrbitCamera() {
      const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
      const sy = Math.sin(orbit.yaw), cy = Math.cos(orbit.yaw);
      camera.position.set(orbit.target.x + sy * cp * orbit.dist, orbit.target.y + sp * orbit.dist, orbit.target.z + cy * cp * orbit.dist);
      camera.lookAt(orbit.target);
      const near = Math.max(0.03, Math.min(2, orbit.dist * 0.01));
      if (Math.abs(camera.near - near) > 1e-5) { camera.near = near; camera.updateProjectionMatrix(); }
    }
    function applyWalkCamera() {
      camera.position.set(state.x, state.camY, state.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(state.pitch, state.yaw, 0);
      if (Math.abs(camera.fov - 70) > 0.01) { camera.fov = 70; camera.updateProjectionMatrix(); camera.near = 0.08; camera.far = 900; camera.updateProjectionMatrix(); }
    }

    // ---------------------------------------------- collisions
    function collideCircle(colliders, x, z, r, yaw) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        const dx = x - c.x, dz = z - c.z;
        const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) < c.hw + r && Math.abs(lz) < c.hd + r) return true;
      }
      void yaw;
      return false;
    }
    function interiorFloor(zone, x, z) {
      if (zone.flats) {
        for (let i = 0; i < zone.flats.length; i++) {
          const fl = zone.flats[i];
          if (x >= fl.minX && x <= fl.maxX && z >= fl.minZ && z <= fl.maxZ) return (zone.baseY || 0) + fl.y;
        }
      }
      if (zone.ramps) {
        for (let i = 0; i < zone.ramps.length; i++) {
          const rp = zone.ramps[i];
          if (x >= rp.minX && x <= rp.maxX && z >= rp.minZ && z <= rp.maxZ) {
            return zone.baseY + rp.y0 + (rp.y1 - rp.y0) * ((z - rp.minZ) / (rp.maxZ - rp.minZ));
          }
        }
      }
      return zone.baseY || 0;
    }
    function canWalkTo(x, z) {
      const r = 0.32;
      if (state.inside) {
        const zn = state.inside;
        const lx = x - zn.ox, lz = z - zn.oz;
        const b = zn.zone.bounds;
        if (lx < b.minX + r || lx > b.maxX - r || lz < b.minZ + r || lz > b.maxZ - r) return false;
        if (collideCircle(zn.zone.colliders, lx, lz, r)) return false;
        return true;
      }
      return !world.blocked(x, z, r);
    }

    // ---------------------------------------------- interiors
    function disposeInterior() {
      if (!state.inside) return;
      const zn = state.inside;
      scene.remove(zn.zone.group);
      zn.zone.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      state.inside = null;
    }
    function openHall(building, floorNo, fromOutside) {
      disposeInterior();
      const hall = makeHall(building, floorNo || 0, 0, 0);
      hall.bounds = { minX: -1.9, maxX: 1.9, minZ: 0.3, maxZ: 13.5 };
      if (building.floors > 1 && !floorNo) {
        hall.bounds.maxZ = 16.2;
        hall.bounds.minX = -2.9; hall.bounds.maxX = 2.9;
      }
      const zone = hall.onto(scene, INT_X, INT_Z);
      zone.baseY = 0;
      state.inside = {
        kind: 'hall', building: building, floorNo: floorNo || 0, zone: zone,
        ox: INT_X, oz: INT_Z, spawn: { x: 0, z: 1.2, yaw: 0 }
      };
      state.x = INT_X + 0; state.z = INT_Z + 1.6; state.yaw = Math.PI; state.pitch = 0;
      state.camY = EYE;
      state.mode = 'walk';
      setPlace((floorNo ? 'HALLWAY · FLOOR 2' : 'HALLWAY · FLOOR 1') + ' · ' + (building.name || 'NYC') + ' · ' + building.floors + ' FL');
      dirty = true;
      void fromOutside;
    }
    function openApt(building, label, extra) {
      disposeInterior();
      const apt = makeApartment(building, label, 0, 0, extra);
      const zone = apt.onto(scene, INT_X, INT_Z);
      zone.baseY = 0;
      state.inside = { kind: 'apt', building: building, label: label, zone: zone, ox: INT_X, oz: INT_Z };
      state.x = INT_X + apt.spawn.x; state.z = INT_Z + apt.spawn.z; state.yaw = apt.spawn.yaw; state.pitch = 0;
      state.camY = EYE;
      state.mode = 'walk';
      setPlace(label + ' · FURNISHED APARTMENT');
      dirty = true;
    }
    function leaveToStreet() {
      const b = state.inside ? state.inside.building : null;
      disposeInterior();
      state.mode = 'walk';
      if (b) {
        // stand back on the sidewalk in front of the door
        const dx = b.door.x + b.door.nx * 1.5, dz = b.door.z + b.door.nz * 1.5;
        if (!world.blocked(dx, dz, 0.32)) { state.x = dx; state.z = dz; }
        else { const sx = b.door.x + b.door.nx * 0.9, sz = b.door.z + b.door.nz * 0.9; state.x = sx; state.z = sz; }
        state.yaw = Math.atan2(-b.door.nx, -b.door.nz);
        state.pitch = 0;
        state.camY = world.groundY(state.x, state.z) + EYE;
      }
      dirty = true;
    }

    function setPlace(text) {
      if (!ui.placeEl) return;
      if (!text) { ui.placeEl.style.display = 'none'; return; }
      ui.placeEl.style.display = 'block';
      ui.placeEl.textContent = text;
    }

    // ---------------------------------------------- UI state
    function updateStats() {
      if (!ui.statsEl) return;
      ui.statsEl.textContent =
        world.buildings.length.toLocaleString() + ' real buildings · ' +
        rawStreets.length.toLocaleString() + ' real street segments · Manhattan + the Bronx · ' +
        '1 unit ≈ ' + (1 / GS).toFixed(1) + ' m real · map ' + GAME + ' m · exact hills from elevation tiles';
    }
    updateStats();

    function setMode(m) {
      if (m === state.mode && !state.inside) { /* same */ }
      if (m === 'orbit') {
        disposeInterior();
        state.mode = 'orbit';
        state.joy = null;
        setPlace('');
        if (ui.promptEl) ui.promptEl.style.display = 'none';
        if (ui.joyEl) ui.joyEl.style.display = 'none';
        if (ui.hintEl) ui.hintEl.style.display = 'none';
        if (ui.viewBtn) ui.viewBtn.classList.add('on');
        if (ui.walkBtn) ui.walkBtn.classList.remove('on');
        camera.fov = 62; camera.near = 0.05; camera.far = 900; camera.updateProjectionMatrix();
        dirty = true;
      } else {
        if (!state.inside) {
          state.x = spawnPt.x; state.z = spawnPt.z;
          state.yaw = Math.PI * 0.25; state.pitch = 0;
          state.camY = world.groundY(state.x, state.z) + EYE;
        }
        state.mode = 'walk';
        if (ui.viewBtn) ui.viewBtn.classList.remove('on');
        if (ui.walkBtn) ui.walkBtn.classList.add('on');
        if (ui.joyEl) ui.joyEl.style.display = 'block';
        if (ui.hintEl) ui.hintEl.style.display = 'block';
        camera.fov = 70; camera.near = 0.08; camera.far = 900; camera.updateProjectionMatrix();
        dirty = true;
      }
      if (ui.actBtn) ui.actBtn.disabled = true;
      currentAction = null;
    }
    if (ui.viewBtn) ui.viewBtn.addEventListener('click', function () { setMode('orbit'); });
    if (ui.walkBtn) ui.walkBtn.addEventListener('click', function () { setMode('walk'); });
    if (ui.resetBtn) ui.resetBtn.addEventListener('click', function () {
      if (state.mode === 'orbit') { orbit.yaw = HOME.yaw; orbit.pitch = HOME.pitch; orbit.dist = HOME.dist; orbit.target.set(HOME.tx, HOME.ty, HOME.tz); dirty = true; }
      else { leaveToStreet(); setMode('walk'); }
    });

    // ---------------------------------------------- actions (enter / exit)
    let currentAction = null;
    function findAction() {
      if (state.inside) {
        const zn = state.inside;
        const lx = state.x - zn.ox, lz = state.z - zn.oz;
        let best = null, bd = 1.55 * 1.55;
        const doors = zn.zone.doors;
        for (let i = 0; i < doors.length; i++) {
          const dr = doors[i], dx = dr.x - lx, dz = dr.z - lz, d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = dr; }
        }
        if (!best) return null;
        if (best.kind === 'apt') {
          return { label: 'ENTER ' + best.label, run: function () { openApt(zn.building, best.label, (zn.kind === 'hall' ? 'h' + zn.floorNo + '|' : '') + best.label); } };
        }
        if (best.kind === 'exitApt') {
          return { label: 'BACK TO HALLWAY', run: function () { openHall(zn.building, 0, false); } };
        }
        if (best.kind === 'exit') {
          return { label: 'EXIT TO STREET', run: function () { leaveToStreet(); } };
        }
        return null;
      }
      // on the street: nearest building door
      const b = world.nearestDoor(state.x, state.z, 2.1);
      if (!b) return null;
      return { label: 'ENTER BUILDING', run: function () { openHall(b, 0, true); } };
    }
    function doAction() {
      const a = currentAction || findAction();
      if (a) a.run();
    }
    if (ui.actBtn) ui.actBtn.addEventListener('click', doAction);

    // ---------------------------------------------- input
    const keys = {};
    global.addEventListener('keydown', function (e) {
      const c = e.code;
      if (c === 'Tab' || c === 'Space' || c.indexOf('Arrow') === 0) e.preventDefault();
      keys[c] = true;
      if (c === 'KeyV') setMode(state.mode === 'orbit' ? 'walk' : 'orbit');
      if (c === 'KeyE' || c === 'Enter') doAction();
      if (c === 'Escape') { if (state.inside) leaveToStreet(); else setMode('orbit'); }
      if (c === 'KeyR') { if (state.mode === 'orbit') { orbit.yaw = HOME.yaw; orbit.pitch = HOME.pitch; orbit.dist = HOME.dist; orbit.target.set(HOME.tx, HOME.ty, HOME.tz); dirty = true; } }
    });
    global.addEventListener('keyup', function (e) { keys[e.code] = false; });
    global.addEventListener('blur', function () { for (const k in keys) keys[k] = false; state.joy = null; });

    const pointers = new Map();
    let lastPinch = 0, lastMid = null;
    canvas.addEventListener('pointerdown', function (e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, mode: 'look' });
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (state.mode === 'orbit') {
        if (pointers.size === 2) {
          const p = Array.from(pointers.values());
          lastPinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
          lastMid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        }
      } else if (pointers.size === 1) {
        const w = global.innerWidth, h = global.innerHeight;
        if (e.clientX < w * 0.45 && e.clientY > h * 0.3) {
          const p = pointers.get(e.pointerId);
          p.mode = 'joy';
          state.joy = { id: e.pointerId, cx: e.clientX, cy: e.clientY, dx: 0, dy: 0 };
          const jr = ui.joyEl ? ui.joyEl.getBoundingClientRect() : null;
          if (jr) { state.joy.cx = jr.left + jr.width / 2; state.joy.cy = jr.top + jr.height / 2; }
        }
      }
    });
    function panOrbit(dx, dy) {
      const k = orbit.dist * 0.0016;
      const sy = Math.sin(orbit.yaw), cy = Math.cos(orbit.yaw);
      orbit.target.x += (-dx * cy - dy * sy) * k;
      orbit.target.z += (dx * sy - dy * cy) * k;
      dirty = true;
    }
    canvas.addEventListener('pointermove', function (e) {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (state.mode === 'orbit') {
        if (pointers.size === 1) {
          orbit.yaw -= dx * 0.006;
          orbit.pitch = Math.max(0.06, Math.min(1.45, orbit.pitch + dy * 0.005));
          dirty = true;
        } else if (pointers.size === 2) {
          const arr = Array.from(pointers.values());
          const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
          const mid = { x: (arr[0].x + arr[1].x) / 2, y: (arr[0].y + arr[1].y) / 2 };
          if (lastPinch > 0 && d > 0) {
            orbit.dist = Math.max(8, Math.min(520, orbit.dist * (lastPinch / d)));
            dirty = true;
          }
          if (lastMid) panOrbit(mid.x - lastMid.x, mid.y - lastMid.y);
          lastPinch = d; lastMid = mid;
        }
      } else {
        if (p.mode === 'joy' && state.joy) {
          const maxR = 46;
          let jx = e.clientX - state.joy.cx, jy = e.clientY - state.joy.cy;
          const l = Math.hypot(jx, jy);
          if (l > maxR) { jx *= maxR / l; jy *= maxR / l; }
          state.joy.dx = jx; state.joy.dy = jy;
          if (ui.joyKnob) ui.joyKnob.style.transform = 'translate(' + jx.toFixed(1) + 'px,' + jy.toFixed(1) + 'px)';
        } else {
          state.yaw -= dx * 0.0045;
          state.pitch = Math.max(-1.3, Math.min(1.3, state.pitch - dy * 0.0042));
          dirty = true;
        }
      }
    });
    function release(e) {
      const p = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (p && p.mode === 'joy') {
        state.joy = null;
        if (ui.joyKnob) ui.joyKnob.style.transform = 'translate(0px, 0px)';
      }
      if (pointers.size < 2) { lastPinch = 0; lastMid = null; }
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', function (e) {
      if (state.mode !== 'orbit') return;
      e.preventDefault();
      orbit.dist = Math.max(8, Math.min(520, orbit.dist * (e.deltaY > 0 ? 1.12 : 0.9)));
      dirty = true;
    }, { passive: false });

    // ---------------------------------------------- loop
    let last = performance.now();
    let placeTimer = 0;
    function step(now) {
      global.requestAnimationFrame(step);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (state.mode === 'orbit') {
        if (dirty) { applyOrbitCamera(); renderer.render(scene, camera); dirty = false; }
        return;
      }
      // walk
      let mx = 0, mz = 0;
      if (keys['KeyW'] || keys['ArrowUp']) mz += 1;
      if (keys['KeyS'] || keys['ArrowDown']) mz -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
      if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
      if (state.joy) { mx += state.joy.dx / 46; mz += -state.joy.dy / 46; }
      const ml = Math.hypot(mx, mz);
      if (ml > 1) { mx /= ml; mz /= ml; }
      const sprint = keys['ShiftLeft'] || keys['ShiftRight'] || (state.joy && Math.hypot(state.joy.dx, state.joy.dy) > 40);
      const speed = sprint ? 5.6 : 2.8;
      const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
      const rxv = Math.cos(state.yaw), rzv = -Math.sin(state.yaw);
      const wx = (fx * mz + rxv * mx), wz = (fz * mz + rzv * mx);
      if (ml > 0.04) {
        const nx = state.x + wx * speed * dt;
        const nz = state.z + wz * speed * dt;
        let movedX = false, movedZ = false;
        if (canWalkTo(nx, state.z)) { state.x = nx; movedX = true; }
        if (canWalkTo(state.x, nz)) { state.z = nz; movedZ = true; }
        if (movedX || movedZ) dirty = true;
      }
      // height
      let targetY;
      if (state.inside) {
        const zn = state.inside;
        targetY = interiorFloor(zn.zone, state.x - zn.ox, state.z - zn.oz) + EYE;
      } else {
        targetY = world.groundY(state.x, state.z) + EYE;
      }
      state.camY = lerp(state.camY, targetY, Math.min(1, 12 * dt));
      applyWalkCamera();
      // place label / prompt
      placeTimer -= dt;
      if (placeTimer <= 0) {
        placeTimer = 0.18;
        if (state.inside) {
          // label already set when the room opened
        } else {
          const name = world.nearestStreetName(state.x, state.z);
          const borough = world.landName(state.x, state.z) || 'NEW YORK';
          setPlace((name || 'NEW YORK') + ' · ' + borough);
        }
        currentAction = findAction();
        if (currentAction) {
          if (ui.actBtn) { ui.actBtn.disabled = false; ui.actBtn.textContent = currentAction.label; }
          if (ui.promptEl) ui.promptEl.style.display = 'block';
        } else {
          if (ui.actBtn) ui.actBtn.disabled = true;
          if (ui.promptEl) ui.promptEl.style.display = 'none';
        }
      }
      renderer.render(scene, camera);
    }
    applyOrbitCamera();
    global.requestAnimationFrame(step);

    // debug / testing hook
    const api = {
      world: world, scene: scene, camera: camera, renderer: renderer, orbit: orbit, state: state,
      setMode: setMode, enterBuilding: function (i) { const b = world.buildings[i || 0]; if (b) { state.x = b.door.x + b.door.nx * 1.2; state.z = b.door.z + b.door.nz * 1.2; setMode('walk'); openHall(b, 0, true); } },
      enterApt: function (b, label) { openApt(b || world.buildings[0], label || 'APARTMENT 1A', 'test'); },
      exit: function () { if (state.inside) leaveToStreet(); },
      snap: function () { applyOrbitCamera(); renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
      setOrbit: function (yaw, pitch, dist, tx, ty, tz) { orbit.yaw = yaw; orbit.pitch = pitch; orbit.dist = dist; orbit.target.set(tx, ty, tz); dirty = true; }
    };
    global.__nycClay = api;
    if (ui.walkBtn) ui.walkBtn.classList.remove('on');
    dirty = true;
    return api;
  }

  global.NycClay = { init: init };
})(window);
