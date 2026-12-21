/* Stick City — New York City clay diorama.
 * Built live from the City of New York's public OpenData (borough shorelines,
 * street centerline and building footprints) with OpenStreetMap for Yonkers.
 * Matches the Stick Mayhem character viewer clay look: warm grey clay, charcoal ink.
 *
 * 1 unit = 1 km, origin at City Hall (40.7128, -73.97), north is -z.
 * Everything is merged into a handful of vertex-coloured meshes (baked sun shading).
 */
(function (global) {
  'use strict';

  const THREE = global.THREE;
  if (!THREE) throw new Error('three.js is missing');

  // ------------------------------------------------------------- projection
  const LAT0 = 40.7128, LON0 = -73.97;
  const KMLAT = 110.574, KMLON = 111.320 * Math.cos(LAT0 * Math.PI / 180);
  function X(lon) { return (lon - LON0) * KMLON; }
  function Z(lat) { return -(lat - LAT0) * KMLAT; }
  function P(lat, lon) { return [X(lon), Z(lat)]; }

  // ------------------------------------------------------------- clay palette
  const C = {
    land: 0xd3ccbe, landEdge: 0x9b9487,
    water: 0x8f999b,
    road: 0x8a8479, line: 0x625d55,
    park: 0xa9ae90, parkEdge: 0x8f9579,
    sidewalk: 0xb3ac9f, door: 0x3a3833, stoop: 0xbfb8aa,
    hydrant: 0xc7c0b3, hydrantCap: 0xa39b8d,
    tank: 0x8f8577, tankRoof: 0x6f675c,
    treeTrunk: 0x6e6353, treeLeaf: 0x8b9478, treeLeaf2: 0x7b856b,
    bridgeStone: 0x9c9588, bridgeSteel: 0x8f938f, bridgeDeck: 0x7f7a70,
    floor: 0x807a6e, core: 0x928c80, furniture: 0x716b5f, furniture2: 0x8a8272,
    lawn: 0xa9ae90, track: 0x8b7f74
  };
  const WALL_TONES = [0xd0c9bc, 0xc7c0b3, 0xbdb5a7, 0xb2aa9b, 0xa69e8f, 0xc8b7a4, 0xd6cfc2, 0x9d9689, 0xc1b8a7, 0xb6ac9c,
    0xb3907b, 0xa67f6d, 0x9ea7a6, 0x8f9492, 0xc9bfa9, 0x8f8b82];
  const GLASS_TONES = [0xa9b3b3, 0x9da8a9, 0xb4bcb9, 0x97a2a4];

  function rgb(hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; }
  function mul(c, s) { return [c[0] * s, c[1] * s, c[2] * s]; }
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

  // ------------------------------------------------------------- sun baking
  const SUN = { x: 0.42, y: 0.78, z: 0.46 };
  (function () { const l = Math.sqrt(SUN.x * SUN.x + SUN.y * SUN.y + SUN.z * SUN.z); SUN.x /= l; SUN.y /= l; SUN.z /= l; })();
  function shadeOf(nx, ny, nz) {
    let d = nx * SUN.x + ny * SUN.y + nz * SUN.z;
    if (d < 0) d = 0;
    return 0.50 + 0.50 * d;
  }

  // ------------------------------------------------------------- batch
  // Vertex coloured, sun-baked flat-shaded geometry (no lights needed).
  // Colours are 8-bit and UVs 16-bit right away, so a million-triangle build stays light in memory.
  function Batch(uvOn) {
    this.uvOn = !!uvOn;
    this.cap = 1 << 15;
    this.pos = new Float32Array(this.cap * 3);
    this.col = new Uint8Array(this.cap * 3);
    this.uv = this.uvOn ? new Uint16Array(this.cap * 2) : null;
    this.n = 0;
  }
  Batch.prototype.room = function (v) {
    if (this.n + v <= this.cap) return;
    let cap = Math.floor(this.cap * 1.35) + 1024;
    if (cap < this.n + v) cap = this.n + v + 1024;
    const p = new Float32Array(cap * 3); p.set(this.pos.subarray(0, this.n * 3)); this.pos = p;
    const c = new Uint8Array(cap * 3); c.set(this.col.subarray(0, this.n * 3)); this.col = c;
    if (this.uvOn) { const u = new Uint16Array(cap * 2); u.set(this.uv.subarray(0, this.n * 2)); this.uv = u; }
    this.cap = cap;
  };
  Batch.prototype.vert = function (x, y, z, r, g, b, u, v) {
    const i = this.n++;
    const p = this.pos, c = this.col;
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    let rv = r * 255, gv = g * 255, bv = b * 255;
    c[i * 3] = rv < 0 ? 0 : (rv > 255 ? 255 : rv);
    c[i * 3 + 1] = gv < 0 ? 0 : (gv > 255 ? 255 : gv);
    c[i * 3 + 2] = bv < 0 ? 0 : (bv > 255 ? 255 : bv);
    if (this.uvOn) {
      const uv = this.uv;
      uv[i * 2] = u < 0 ? 0 : (u > 65535 ? 65535 : Math.round(u));
      uv[i * 2 + 1] = v < 0 ? 0 : (v > 65535 ? 65535 : Math.round(v));
    }
  };
  // triangle with baked light. If ref (rx,ry,rz) is given the winding is flipped so the face points at ref.
  Batch.prototype.tri = function (ax, ay, az, bx, by, bz, cx, cy, cz, color, refx, refy, refz, uvs, shadeMul) {
    let ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-13) return;
    nx /= len; ny /= len; nz /= len;
    if (refx !== undefined && (nx * refx + ny * refy + nz * refz) < 0) {
      let t = bx; bx = cx; cx = t;
      t = by; by = cy; cy = t;
      t = bz; bz = cz; cz = t;
      nx = -nx; ny = -ny; nz = -nz;
      if (uvs) { const tu = uvs[2], tv = uvs[3]; uvs[2] = uvs[4]; uvs[3] = uvs[5]; uvs[4] = tu; uvs[5] = tv; }
    }
    let s = shadeOf(nx, ny, nz) * (shadeMul === undefined ? 1 : shadeMul);
    if (s > 1) s = 1;
    const r = color[0] * s, g = color[1] * s, b = color[2] * s;
    this.room(3);
    this.vert(ax, ay, az, r, g, b, uvs ? uvs[0] : 0, uvs ? uvs[1] : 0);
    this.vert(bx, by, bz, r, g, b, uvs ? uvs[2] : 0, uvs ? uvs[3] : 0);
    this.vert(cx, cy, cz, r, g, b, uvs ? uvs[4] : 0, uvs ? uvs[5] : 0);
  };
  Batch.prototype.quad = function (a, b, c, d, color, refx, refy, refz, uvs, shadeMul) {
    this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], color, refx, refy, refz,
      uvs ? [uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5]] : undefined, shadeMul);
    this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], color, refx, refy, refz,
      uvs ? [uvs[0], uvs[1], uvs[4], uvs[5], uvs[6], uvs[7]] : undefined, shadeMul);
  };
  Batch.prototype.geometry = function () {
    const n = this.n;
    const pos = new Float32Array(n * 3); pos.set(this.pos.subarray(0, n * 3));
    this.pos = null;
    const col = new Uint8Array(n * 3); col.set(this.col.subarray(0, n * 3));
    this.col = null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    if (this.uvOn) {
      const uv = new Uint16Array(n * 2); uv.set(this.uv.subarray(0, n * 2));
      this.uv = null;
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    geo.computeBoundingSphere();
    return geo;
  };

  // ------------------------------------------------------------- geometry helpers
  // a box with no bottom face (walls + top), rotated around Y by yaw (radians)
  function box(batch, cx, y0, cz, w, h, d, yaw, color, topColor) {
    if (w <= 0 || d <= 0 || h <= 0) return;
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    function pt(lx, y, lz) { return [cx + lx * c - lz * s, y, cz + lx * s + lz * c]; }
    const hw = w / 2, hd = d / 2, y1 = y0 + h;
    const p = [
      pt(-hw, y0, -hd), pt(hw, y0, -hd), pt(hw, y0, hd), pt(-hw, y0, hd),
      pt(-hw, y1, -hd), pt(hw, y1, -hd), pt(hw, y1, hd), pt(-hw, y1, hd)
    ];
    const n = [
      [0, -1], [1, 0], [0, 1], [-1, 0]
    ];
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4], cTop = p[4 + (i + 1) % 4], dTop = p[4 + i];
      const nx = n[i][0] * c - n[i][1] * s, nz = n[i][0] * s + n[i][1] * c;
      batch.quad(a, b, cTop, dTop, color, nx, 0, nz);
    }
    batch.quad(p[4], p[5], p[6], p[7], topColor || color, 0, 1, 0);
  }

  // a vertical prism / cone / cylinder (sides only + optional top cap)
  function revolve(batch, cx, y0, cz, r0, r1, h, sides, color, capColor) {
    if (h <= 0 || sides < 3) return;
    const y1 = y0 + h;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * r0, z0 = cz + Math.sin(a0) * r0;
      const x1 = cx + Math.cos(a1) * r0, z1 = cz + Math.sin(a1) * r0;
      const ux0 = cx + Math.cos(a0) * r1, uz0 = cz + Math.sin(a0) * r1;
      const ux1 = cx + Math.cos(a1) * r1, uz1 = cz + Math.sin(a1) * r1;
      const am = (a0 + a1) / 2;
      // wall quad (r1 may be 0 → a cone triangle)
      if (r1 < 1e-7) {
        batch.tri(x0, y0, z0, x1, y0, z1, cx, y1, cz, color, Math.cos(am), 0, Math.sin(am));
      } else {
        batch.quad([x0, y0, z0], [x1, y0, z1], [ux1, y1, uz1], [ux0, y1, uz0],
          color, Math.cos(am), 0, Math.sin(am));
        if (capColor && i >= 0) {
          // top cap wedge
          batch.tri(cx, y1, cz, ux0, y1, uz0, ux1, y1, uz1, capColor, 0, 1, 0);
        }
      }
      if (r1 < 1e-7) {
        // cone: no separate cap
      }
    }
  }

  // a dome / sphere (low-poly octahedron-ish) for water tanks? Not needed: icosphere helper
  function lowSphere(batch, cx, cy, cz, r, color, latSeg, lonSeg) {
    latSeg = latSeg || 4; lonSeg = lonSeg || 6;
    const grid = [];
    for (let i = 0; i <= latSeg; i++) {
      const phi = (i / latSeg) * Math.PI;
      const row = [];
      for (let j = 0; j <= lonSeg; j++) {
        const th = (j / lonSeg) * Math.PI * 2;
        row.push([cx + r * Math.sin(phi) * Math.cos(th), cy + r * Math.cos(phi), cz + r * Math.sin(phi) * Math.sin(th)]);
      }
      grid.push(row);
    }
    for (let i = 0; i < latSeg; i++) {
      for (let j = 0; j < lonSeg; j++) {
        const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
        const mx = (a[0] + c[0]) / 2 - cx, my = (a[1] + c[1]) / 2 - cy, mz = (a[2] + c[2]) / 2 - cz;
        batch.quad(a, b, c, d, color, mx, my, mz);
      }
    }
  }

  // ring helpers ---------------------------------------------------------
  function signedArea(ring) { // ring of [x,z]
    let s = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
  }
  function ringCentroid(ring) {
    let x = 0, z = 0;
    for (let i = 0; i < ring.length; i++) { x += ring[i][0]; z += ring[i][1]; }
    return [x / ring.length, z / ring.length];
  }
  function pointInRing(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
    }
    return inside;
  }
  function ringToShape(ring) {
    const contour = ring.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    return THREE.ShapeUtils.triangulateShape(contour, []);
  }

  // land polygon from lon/lat ring: top face + cliff sides down to seabed
  function addLandRing(plain, ringLL, yTop, yBottom, topColor, sideColor) {
    const ring = ringLL.map(function (p) { return [X(p[0]), Z(p[1])]; });
    const faces = ringToShape(ring);
    for (let i = 0; i < faces.length; i++) {
      const a = ring[faces[i][0]], b = ring[faces[i][1]], c = ring[faces[i][2]];
      plain.tri(a[0], yTop, a[1], b[0], yTop, b[1], c[0], yTop, c[1], topColor, 0, 1, 0);
    }
    const cc = ringCentroid(ring);
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
      plain.quad([p[0], yTop, p[1]], [q[0], yTop, q[1]], [q[0], yBottom, q[1]], [p[0], yBottom, p[1]],
        sideColor, mx - cc[0], 0, mz - cc[1]);
    }
  }

  // ----------------------------------------------------------------- simplify (RDP, lon/lat)
  function simplifyLine(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const k = 0.758;
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [0, pts.length - 1];
    const tol2 = tol * tol;
    while (stack.length) {
      const b = stack.pop(), a = stack.pop();
      const ax = pts[a][0] * k, ay = pts[a][1];
      const dx = pts[b][0] * k - ax, dy = pts[b][1] - ay;
      const l2 = dx * dx + dy * dy || 1e-20;
      let maxD = -1, idx = -1;
      for (let i = a + 1; i < b; i++) {
        const px = pts[i][0] * k - ax, py = pts[i][1] - ay;
        let t = (px * dx + py * dy) / l2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const ex = px - t * dx, ey = py - t * dy;
        const d = ex * ex + ey * ey;
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > tol2 && idx > 0) {
        keep[idx] = 1;
        stack.push(a, idx, idx, b);
      }
    }
    const out = [];
    for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
    return out;
  }
  function simplifyRing(ring, tol) {
    if (ring.length < 5) return ring.slice();
    let ia = 0, best = -1;
    for (let i = 1; i < ring.length; i++) {
      const dx = (ring[i][0] - ring[0][0]) * 0.758, dy = ring[i][1] - ring[0][1];
      const d = dx * dx + dy * dy;
      if (d > best) { best = d; ia = i; }
    }
    const chainA = simplifyLine(ring.slice(0, ia + 1), tol);
    const chainB = simplifyLine(ring.slice(ia).concat([ring[0]]), tol);
    chainA.pop(); chainB.pop();
    return chainA.concat(chainB);
  }
  function ringAreaM2(ringLL) {
    let s = 0;
    const kx = KMLON * 1000, kz = KMLAT * 1000;
    for (let i = 0; i < ringLL.length; i++) {
      const a = ringLL[i], b = ringLL[(i + 1) % ringLL.length];
      s += (a[0] - LON0) * kx * ((b[1] - LAT0) * kz) - (b[0] - LON0) * kx * ((a[1] - LAT0) * kz);
    }
    return Math.abs(s) / 2;
  }

  // ----------------------------------------------------------------- data sources
  const SRC = {
    boroughs: 'https://data.cityofnewyork.us/resource/gthc-hcne.geojson',
    yonkers: 'https://nominatim.openstreetmap.org/search?q=Yonkers%2C%20New%20York&format=json&polygon_geojson=1&limit=1',
    yonkersStreets: 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/',
    streets: 'https://data.cityofnewyork.us/resource/inkn-q76z.json?$select=the_geom,streetwidth,boroughcode,full_street_name',
    buildings: 'https://data.cityofnewyork.us/resource/5zhs-2jue.json?$select=the_geom,height_roof',
    footprintCount: 'https://data.cityofnewyork.us/resource/5zhs-2jue.json?$select=count(*)'
  };

  function getJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  // ----------------------------------------------------------------- loaders
  async function loadLand() {
    const j = await getJSON(SRC.boroughs);
    const out = [];
    j.features.forEach(function (f) {
      const code = String(f.properties.borocode);
      if (code === '5') return; // Staten Island is left out
      const name = f.properties.boroname;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      polys.forEach(function (poly) {
        const outer = poly[0].slice(0, poly[0].length - 1);
        if (outer.length < 3) return;
        if (code === '4') {
          // leave the Rockaway peninsula (Far Rockaway) off the map
          let minLat = 1e9, maxLon = -1e9;
          outer.forEach(function (p) {
            if (p[1] < minLat) minLat = p[1];
            if (p[0] > maxLon) maxLon = p[0];
          });
          if (maxLon > -73.76 && minLat < 40.60) return;
        }
        const area = ringAreaM2(outer);
        if (area < 2500) return;
        const ring = simplifyRing(outer, 0.00010);
        if (ring.length < 3) return;
        out.push({ name: name, code: code, ring: ring, area: area });
      });
    });
    // Yonkers
    try {
      const y = await getJSON(SRC.yonkers);
      if (y && y[0] && y[0].geojson) {
        const g = y[0].geojson;
        const polys = g.type === 'Polygon' ? [g.coordinates] : (g.type === 'MultiPolygon' ? g.coordinates : []);
        polys.forEach(function (poly) {
          const outer = poly[0].slice(0, poly[0].length - 1);
          if (outer.length < 3) return;
          const area = ringAreaM2(outer);
          if (area < 2500) return;
          const ring = simplifyRing(outer, 0.00010);
          out.push({ name: 'Yonkers', code: 'Y', ring: ring, area: area });
        });
      }
    } catch (e) { /* Yonkers outline optional */ }
    return out;
  }

  async function loadStreets(report) {
    const lines = [];
    const PAGE = 20000;
    let offset = 0, total = 122368;
    const pages = [];
    const CONC = 3;
    async function worker() {
      while (offset < total) {
        const my = offset;
        offset += PAGE;
        const u = SRC.streets + '&$limit=' + PAGE + '&$offset=' + my;
        try {
          const j = await getJSON(u);
          if (j && j.length) pages.push(j);
        } catch (e) { /* skip failed page */ }
        if (report) report('streets', Math.min(1, offset / total));
      }
    }
    const ws = [];
    for (let i = 0; i < CONC; i++) ws.push(worker());
    await Promise.all(ws);
    pages.forEach(function (j) {
      j.forEach(function (f) {
        const g = f.the_geom;
        if (!g) return;
        if (String(f.boroughcode) === '5') return; // no Staten Island
        const w = Math.max(3, Math.min(45, (parseFloat(f.streetwidth) || 30) * 0.3048)) * 0.001;
        const parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates];
        parts.forEach(function (part) {
          if (!part || part.length < 2) return;
          const mid = part[Math.floor(part.length / 2)];
          if (mid[1] < 40.612 && mid[0] > -73.945) return; // no Rockaways
          const pts = simplifyLine(part, 0.000012);
          if (pts.length < 2) return;
          lines.push({ pts: pts, w: w, name: f.full_street_name || '' });
        });
      });
    });
    return lines;
  }

  // Yonkers streets come from the Census TIGERweb roads (fast, CORS friendly)
  async function loadYonkersStreets() {
    const out = [];
    const bbox = '-73.945,40.885,-73.855,40.995';
    const layers = [[8, 8], [6, 12], [2, 18]];
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li][0], width = layers[li][1];
      const base = SRC.yonkersStreets + layer + '/query';
      let offset = 0;
      for (;;) {
        const u = base + '?where=1%3D1&geometry=' + bbox + '&geometryType=esriGeometryEnvelope&inSR=4326&outSR=4326' +
          '&outFields=MTFCC&returnGeometry=true&f=geojson&resultRecordCount=2000&resultOffset=' + offset;
        let j = null;
        for (let attempt = 0; attempt < 2 && !j; attempt++) {
          try { j = await getJSON(u); } catch (e) { if (attempt === 0) await new Promise(function (r) { setTimeout(r, 500); }); }
        }
        if (!j) break;
        const feats = j.features || [];
        feats.forEach(function (f) {
          const g = f.geometry; if (!g) return;
          const parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates];
          const mtfcc = f.properties && f.properties.MTFCC;
          let wM = width;
          if (mtfcc === 'S1100') wM = 18; else if (mtfcc === 'S1200') wM = 12;
          parts.forEach(function (part) {
            if (!part || part.length < 2) return;
            const pts = simplifyLine(part, 0.000012);
            if (pts.length < 2) return;
            out.push({ pts: pts, w: wM * 0.001 });
          });
        });
        offset += 2000;
        if (feats.length < 2000) break;
      }
    }
    return out;
  }

  async function loadBuildings(report) {
    let total = 1080000;
    try {
      const c = await getJSON(SRC.footprintCount);
      if (c && c[0] && c[0].count) total = parseInt(c[0].count, 10) || total;
    } catch (e) { /* use the estimate */ }

    // a dense pass over Manhattan and the harbour islands, plus a spread sample of the whole city
    const denseBox = 'within_box(the_geom,40.695,-74.03,40.885,-73.90)';
    const queries = [];
    const denseCount = 120117;
    // every big building in the Manhattan box (all > 100 ft, ~7,700 of them)
    for (let i = 0; i < 4; i++) {
      queries.push({ box: denseBox + ' AND height_roof > 100', offset: i * 2000, limit: 2000, name: 'manhattan-tall' });
    }
    // plus a spread sample of the low-rise blocks
    for (let i = 0; i < 48; i++) {
      queries.push({ box: denseBox, offset: Math.floor(i * denseCount / 48), limit: 2000, name: 'manhattan' });
    }
    // downtown Brooklyn, Long Island City, downtown Bronx, Jamaica
    const spots = [
      'within_box(the_geom,40.680,-73.995,40.705,-73.965)',   // downtown Brooklyn
      'within_box(the_geom,40.730,-73.960,40.755,-73.930)',   // LIC / Astoria
      'within_box(the_geom,40.820,-73.935,40.845,-73.905)',   // south Bronx
      'within_box(the_geom,40.695,-73.815,40.725,-73.785)',   // Jamaica
      'within_box(the_geom,40.670,-73.955,40.700,-73.920)',   // Bed-Stuy / Crown Heights
      'within_box(the_geom,40.745,-73.930,40.780,-73.870)',   // Jackson Heights / Corona
      'within_box(the_geom,40.840,-73.880,40.880,-73.820)',   // Pelham / Co-op City
      'within_box(the_geom,40.740,-73.845,40.785,-73.790)',   // Flushing
      'within_box(the_geom,40.690,-73.935,40.725,-73.880)',   // Bushwick / Ridgewood
      'within_box(the_geom,40.875,-73.880,40.915,-73.835)'    // Wakefield / Woodlawn
    ];
    spots.forEach(function (b) {
      queries.push({ box: b, offset: 0, limit: 2000, name: 'spot' });
      queries.push({ box: b, offset: 2000, limit: 2000, name: 'spot' });
    });
    // spread through the whole footprint dataset for the rest of the city
    for (let i = 0; i < 36; i++) {
      queries.push({ box: null, offset: Math.floor(i * total / 36), limit: 2000, name: 'sample' });
    }

    const results = [];
    const failures = [];
    let done = 0;
    const CONC = 4;
    let qi = 0;
    async function worker() {
      while (qi < queries.length) {
        const q = queries[qi++];
        let url = SRC.buildings + '&$limit=' + q.limit + '&$offset=' + q.offset;
        if (q.box) url += '&$where=' + encodeURIComponent(q.box);
        if (q.name === 'manhattan-tall') url += '&$order=' + encodeURIComponent('height_roof DESC');
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok; attempt++) {
          try {
            const j = await getJSON(url);
            if (j && j.length) { results.push(j); ok = true; }
          } catch (e) {
            if (attempt === 0) await new Promise(function (res) { setTimeout(res, 700); });
          }
        }
        if (!ok) failures.push(q.box ? 'box' : 'sample');
        done++;
        if (report) report('buildings', done / queries.length);
      }
    }
    const workers = [];
    for (let i = 0; i < CONC; i++) workers.push(worker());
    await Promise.all(workers);
    results.failures = failures;
    results.requested = queries.length;
    return results;
  }

  // ----------------------------------------------------------------- line buffer
  function LineBuf() {
    this.cap = 1 << 16;
    this.a = new Float32Array(this.cap);
    this.n = 0;
  }
  LineBuf.prototype.seg = function (x1, y1, z1, x2, y2, z2) {
    if (this.n + 6 > this.cap) {
      let cap = this.cap * 2;
      while (cap < this.n + 6) cap *= 2;
      const b = new Float32Array(cap); b.set(this.a.subarray(0, this.n)); this.a = b; this.cap = cap;
    }
    const a = this.a, n = this.n;
    a[n] = x1; a[n + 1] = y1; a[n + 2] = z1;
    a[n + 3] = x2; a[n + 4] = y2; a[n + 5] = z2;
    this.n = n + 6;
  };
  LineBuf.prototype.geometry = function () {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.n); pos.set(this.a.subarray(0, this.n));
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeBoundingSphere();
    return geo;
  };

  // ----------------------------------------------------------------- textures
  function makeFacadeTexture() {
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#ece8de'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#d2cdc1'; g.fillRect(0, 116, 128, 12);
    g.fillStyle = '#b6b1a5'; g.fillRect(22, 20, 84, 78);
    g.fillStyle = '#2f343a'; g.fillRect(28, 26, 72, 66);
    g.fillStyle = '#4a525a'; g.fillRect(28, 26, 72, 18);
    g.fillStyle = '#d8d3c7';
    g.fillRect(61, 26, 6, 66);
    g.fillRect(28, 57, 72, 4);
    g.fillStyle = '#f1ede3'; g.fillRect(20, 98, 88, 6);
    // pure white corners: untextured geometry (uv 0,0) samples here and keeps its own colour
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 10, 10); g.fillRect(118, 0, 10, 10);
    g.fillRect(0, 118, 10, 10); g.fillRect(118, 118, 10, 10);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }
  function makeGlassTexture() {
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#f0eee7'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#5b646b'; g.fillRect(4, 6, 120, 92);
    g.fillStyle = '#76828a'; g.fillRect(4, 6, 120, 26);
    g.fillStyle = '#e6e2d8';
    g.fillRect(60, 6, 6, 96);
    g.fillRect(4, 52, 120, 4);
    g.fillStyle = '#cfc9bc'; g.fillRect(0, 102, 128, 26);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }

  // ----------------------------------------------------------------- walls / towers
  function addWall(wall, x1, z1, x2, z2, y0, y1, nx, nz, color, bay, floorH) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 1e-5 || y1 - y0 < 1e-5) return;
    const bays = Math.max(1, Math.round(len / bay));
    const floors = Math.max(1, Math.round((y1 - y0) / floorH));
    wall.quad([x1, y0, z1], [x2, y0, z2], [x2, y1, z2], [x1, y1, z1], color, nx, 0, nz,
      [0, 0, bays, 0, bays, floors, 0, floors]);
  }
  function addTower(world, x, z, w, d, y0, h, yaw, colorHex, opts) {
    opts = opts || {};
    const batch = world.plain;
    const color = Array.isArray(colorHex) ? colorHex : rgb(colorHex);
    const bay = opts.bay || 0.0031, floorH = opts.floorH || 0.0034;
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    const hw = w / 2, hd = d / 2;
    function pt(lx, lz) { return [x + lx * c - lz * s, z + lx * s + lz * c]; }
    const p = [pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)];
    const nrm = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(function (n) {
      return [n[0] * c - n[1] * s, n[0] * s + n[1] * c];
    });
    for (let i = 0; i < 4; i++) {
      addWall(batch, p[i][0], p[i][1], p[(i + 1) % 4][0], p[(i + 1) % 4][1], y0, y0 + h, nrm[i][0], nrm[i][1], color, bay, floorH);
    }
    const roofBatch = opts.noRoof ? null : (opts.roofBatch || world.plain);
    const rc = opts.roofColor ? rgb(opts.roofColor) : mul(color, 0.74);
    if (roofBatch) {
      const y1 = y0 + h;
      roofBatch.quad([p[0][0], y1, p[0][1]], [p[1][0], y1, p[1][1]], [p[2][0], y1, p[2][1]], [p[3][0], y1, p[3][1]], rc, 0, 1, 0);
      if (opts.pyramid) {
        for (let i = 0; i < 4; i++) {
          const a = p[i], b = p[(i + 1) % 4];
          const mx = (a[0] + b[0]) / 2 - x, mz = (a[1] + b[1]) / 2 - z;
          roofBatch.tri(a[0], y1, a[1], b[0], y1, b[1], x, y1 + opts.pyramid, z, rc, mx, 0.2, mz);
        }
      }
    }
  }
  function addRoundTower(world, x, z, y0, r0, r1, h, sides, colorHex, opts) {
    opts = opts || {};
    const batch = world.plain;
    const color = Array.isArray(colorHex) ? colorHex : rgb(colorHex);
    const bay = opts.bay || 0.0031, floorH = opts.floorH || 0.0034;
    const floors = Math.max(1, Math.round(h / floorH));
    const y1 = y0 + h;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2, am = (a0 + a1) / 2;
      const ax = x + Math.cos(a0) * r0, az = z + Math.sin(a0) * r0;
      const bx = x + Math.cos(a1) * r0, bz = z + Math.sin(a1) * r0;
      const cx1 = x + Math.cos(a0) * r1, cz1 = z + Math.sin(a0) * r1;
      const dx1 = x + Math.cos(a1) * r1, dz1 = z + Math.sin(a1) * r1;
      const len = Math.hypot(bx - ax, bz - az);
      const bays = Math.max(1, Math.round(len / bay));
      batch.quad([ax, y0, az], [bx, y0, bz], [dx1, y1, dz1], [cx1, y1, cz1], color, Math.cos(am), 0, Math.sin(am),
        [0, 0, bays, 0, bays, floors, 0, floors]);
    }
    if (!opts.noRoof) {
      const rc = opts.roofColor ? rgb(opts.roofColor) : mul(color, 0.74);
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
        world.plain.tri(x, y1, z, x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1,
          x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1, rc, 0, 1, 0);
      }
    }
  }
  function addPrism(world, ring, y0, y1, colorHex, opts) {
    opts = opts || {};
    const batch = world.plain;
    const color = Array.isArray(colorHex) ? colorHex : rgb(colorHex);
    const bay = opts.bay || 0.0031, floorH = opts.floorH || 0.0034;
    const A = signedArea(ring);
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const dx = q[0] - p[0], dz = q[1] - p[1];
      const l = Math.hypot(dx, dz); if (l < 1e-7) continue;
      let nx = dz / l, nz = -dx / l;
      if (A < 0) { nx = -nx; nz = -nz; }
      addWall(batch, p[0], p[1], q[0], q[1], y0, y1, nx, nz, color, bay, floorH);
    }
    const faces = ringToShape(ring);
    const rc = opts.roofColor ? rgb(opts.roofColor) : mul(color, 0.74);
    for (let i = 0; i < faces.length; i++) {
      const a = ring[faces[i][0]], b = ring[faces[i][1]], c = ring[faces[i][2]];
      world.plain.tri(a[0], y1, a[1], b[0], y1, b[1], c[0], y1, c[1], rc, 0, 1, 0);
    }
  }

  function addStadium(world, x, z, rx, rz, yaw, bowlH, colorHex, fieldHex) {
    const plain = world.plain;
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    function T(lx, lz) { return [x + lx * c - lz * s, z + lx * s + lz * c]; }
    const seat = rgb(colorHex), seatDark = mul(seat, 0.72), seatLight = mul(seat, 1.12);
    const field = rgb(fieldHex);
    const seg = 30;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const p0 = T(Math.cos(a0) * rx * 0.66, Math.sin(a0) * rz * 0.66);
      const p1 = T(Math.cos(a1) * rx * 0.66, Math.sin(a1) * rz * 0.66);
      plain.tri(x, 0.0019, z, p0[0], 0.0019, p0[1], p1[0], 0.0019, p1[1], field, 0, 1, 0);
    }
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const I0 = T(Math.cos(a0) * rx * 0.66, Math.sin(a0) * rz * 0.66);
      const I1 = T(Math.cos(a1) * rx * 0.66, Math.sin(a1) * rz * 0.66);
      const O0 = T(Math.cos(a0) * rx, Math.sin(a0) * rz);
      const O1 = T(Math.cos(a1) * rx, Math.sin(a1) * rz);
      const M0 = T(Math.cos(a0) * rx * 0.86, Math.sin(a0) * rz * 0.86);
      const M1 = T(Math.cos(a1) * rx * 0.86, Math.sin(a1) * rz * 0.86);
      const h = bowlH, hm = bowlH * 0.55;
      plain.quad([I0[0], 0.0019, I0[1]], [I1[0], 0.0019, I1[1]], [M1[0], hm, M1[1]], [M0[0], hm, M0[1]],
        seat, x - (I0[0] + I1[0]) / 2, 0, z - (I0[1] + I1[1]) / 2);
      plain.quad([M0[0], hm, M0[1]], [M1[0], hm, M1[1]], [O1[0], h, O1[1]], [O0[0], h, O0[1]], seatLight, 0, 1, 0);
      plain.quad([O0[0], 0, O0[1]], [O1[0], 0, O1[1]], [O1[0], h, O1[1]], [O0[0], h, O0[1]],
        seatDark, O0[0] + O1[0] - 2 * x, 0, O0[1] + O1[1] - 2 * z);
    }
  }

  function addBridge(world, a, b, widthM, deckY, towerHM, style, name) {
    const A = P(a[0], a[1]), B = P(b[0], b[1]);
    const dx = B[0] - A[0], dz = B[1] - A[1];
    const len = Math.hypot(dx, dz); if (len < 0.05) return;
    const ux = dx / len, uz = dz / len;
    const px = -uz, pz = ux;
    const w = widthM * 0.001;
    const deckColor = rgb(C.bridgeDeck), towerCol = rgb(style === 'stone' ? C.bridgeStone : C.bridgeSteel);
    const nSeg = Math.max(8, Math.round(len / 0.03));
    function elev(t) { return deckY + Math.sin(t * Math.PI) * 0.003; }
    const yaw = Math.atan2(pz, px);
    for (let i = 0; i < nSeg; i++) {
      const t0 = i / nSeg, t1 = (i + 1) / nSeg;
      const x0 = A[0] + dx * t0, z0 = A[1] + dz * t0, y0 = elev(t0);
      const x1 = A[0] + dx * t1, z1 = A[1] + dz * t1, y1 = elev(t1);
      // deck
      world.plain.quad([x0 + px * w / 2, y0, z0 + pz * w / 2], [x0 - px * w / 2, y0, z0 - pz * w / 2],
        [x1 - px * w / 2, y1, z1 - pz * w / 2], [x1 + px * w / 2, y1, z1 + pz * w / 2], deckColor, 0, 1, 0);
      world.plain.quad([x0 + px * w / 2, y0 - 0.004, z0 + pz * w / 2], [x1 + px * w / 2, y1 - 0.004, z1 + pz * w / 2],
        [x1 + px * w / 2, y1, z1 + pz * w / 2], [x0 + px * w / 2, y0, z0 + pz * w / 2], deckColor, px, 0, pz);
      world.plain.quad([x0 - px * w / 2, y0 - 0.004, z0 - pz * w / 2], [x1 - px * w / 2, y1 - 0.004, z1 - pz * w / 2],
        [x1 - px * w / 2, y1, z1 - pz * w / 2], [x0 - px * w / 2, y0, z0 - pz * w / 2], deckColor, -px, 0, -pz);
    }
    const towerTs = style === 'stone' ? [0.18, 0.78] : [0.16, 0.82];
    const towerH = towerHM * 0.001;
    towerTs.forEach(function (t) {
      const tx = A[0] + dx * t, tz = A[1] + dz * t;
      const baseY = elev(t) - 0.02;
      const topY = elev(t) + towerH;
      const legW = w * 0.24, legD = w * 0.2;
      const off = w * 0.55;
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        const lx = tx + px * off * sgn, lz = tz + pz * off * sgn;
        box(world.plain, lx, baseY, lz, legW, topY - baseY, legD, yaw, towerCol);
        if (style === 'stone') box(world.plain, lx, topY, lz, legW * 0.68, 0.007, legD * 0.68, yaw, towerCol);
      }
      box(world.plain, tx, elev(t) - 0.006, tz, w * 1.45, 0.007, legD * 0.6, yaw, towerCol);
      box(world.plain, tx, topY - 0.009, tz, w * 1.45, 0.009, legD * 0.6, yaw, towerCol);
    });
    // cables and suspenders
    const cableY = deckY + towerH * 0.84;
    const tT = towerTs[0], tT2 = towerTs[1];
    const N = 44;
    function cableYAt(t) {
      if (t < tT) {
        const u = t / tT;
        return deckY + 0.006 + (cableY - deckY - 0.006) * Math.pow(1 - u, 2);
      }
      if (t > tT2) {
        const u = (t - tT2) / (1 - tT2);
        return deckY + 0.006 + (cableY - deckY - 0.006) * Math.pow(u, 2);
      }
      const u = (t - tT) / (tT2 - tT);
      const sag = (cableY - deckY - 0.01) * 0.86;
      return cableY - Math.sin(u * Math.PI) * sag;
    }
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      const off = w * 0.5 * sgn;
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const cur = [A[0] + dx * t + px * off, cableYAt(t) + 0.003, A[1] + dz * t + pz * off];
        if (prev) world.line.seg(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
        prev = cur;
      }
      for (let i = 0; i <= 14; i++) {
        const t = tT + (tT2 - tT) * i / 14;
        const cx = A[0] + dx * t + px * off, cz = A[1] + dz * t + pz * off;
        world.line.seg(cx, cableYAt(t), cz, cx, elev(t) + 0.002, cz);
      }
    }
    if (name) world.hotspots.push({ name: name, lat: (a[0] + b[0]) / 2, lon: (a[1] + b[1]) / 2, dist: 1.1 });
  }

  // ----------------------------------------------------------------- parks & trees
  const PARKS = [
    { name: 'Central Park', ring: [[40.7644, -73.9730], [40.7968, -73.9494], [40.7974, -73.9582], [40.7680, -73.9819]], trees: 1250 },
    { name: 'Prospect Park', ring: [[40.6740, -73.9730], [40.6735, -73.9625], [40.6545, -73.9610], [40.6535, -73.9725]], trees: 480 },
    { name: 'Bronx Park', ring: [[40.8450, -73.8850], [40.8720, -73.8800], [40.8720, -73.8680], [40.8450, -73.8700]], trees: 420 },
    { name: 'Van Cortlandt Park', ring: [[40.8880, -73.8960], [40.9030, -73.8900], [40.9030, -73.8800], [40.8880, -73.8820]], trees: 300 },
    { name: 'Pelham Bay Park', ring: [[40.8450, -73.8180], [40.8700, -73.8120], [40.8700, -73.7930], [40.8450, -73.7980]], trees: 380 },
    { name: 'Flushing Meadows Corona Park', ring: [[40.7380, -73.8520], [40.7520, -73.8400], [40.7470, -73.8280], [40.7360, -73.8400]], trees: 200 },
    { name: 'Forest Park', ring: [[40.6900, -73.8700], [40.7040, -73.8600], [40.7000, -73.8500], [40.6860, -73.8600]], trees: 280 },
    { name: 'Inwood Hill Park', ring: [[40.8680, -73.9260], [40.8780, -73.9220], [40.8780, -73.9120], [40.8680, -73.9150]], trees: 200 },
    { name: 'Battery Park', ring: [[40.7030, -74.0180], [40.7040, -74.0140], [40.6995, -74.0120], [40.6985, -74.0160]], trees: 50 },
    { name: 'Green-Wood Cemetery', ring: [[40.6580, -74.0030], [40.6600, -73.9860], [40.6500, -73.9840], [40.6480, -74.0010]], trees: 240 },
    { name: 'City Hall Park', ring: [[40.7135, -74.0080], [40.7140, -74.0048], [40.7118, -74.0042], [40.7116, -74.0075]], trees: 36 },
    { name: 'McCarren Park', ring: [[40.7205, -73.9560], [40.7235, -73.9540], [40.7215, -73.9500], [40.7185, -73.9520]], trees: 24 }
  ];
  const WATER_PATCHES = [
    { name: 'Reservoir', lat: 40.7887, lon: -73.9608, rx: 0.26, rz: 0.46 },
    { name: 'The Lake', lat: 40.7792, lon: -73.9648, rx: 0.20, rz: 0.24 },
    { name: 'Prospect Park Lake', lat: 40.6610, lon: -73.9687, rx: 0.20, rz: 0.28 },
    { name: 'Turtle Pond', lat: 40.7886, lon: -73.9647, rx: 0.12, rz: 0.10 }
  ];

  function addParks(world) {
    PARKS.forEach(function (pk) {
      const ring = pk.ring.map(function (p) { return [X(p[1]), Z(p[0])]; });
      const faces = ringToShape(ring);
      for (let i = 0; i < faces.length; i++) {
        const a = ring[faces[i][0]], b = ring[faces[i][1]], c = ring[faces[i][2]];
        world.plain.tri(a[0], 0.0008, a[1], b[0], 0.0008, b[1], c[0], 0.0008, c[1], rgb(C.park), 0, 1, 0);
      }
      let pa = 1e9, pc = -1e9, pb = 1e9, pd = -1e9;
      ring.forEach(function (p) { if (p[0] < pa) pa = p[0]; if (p[0] > pc) pc = p[0]; if (p[1] < pb) pb = p[1]; if (p[1] > pd) pd = p[1]; });
      world.parkRings.push({ ring: ring, trees: pk.trees, name: pk.name, bb: [pa, pb, pc, pd] });
    });
    WATER_PATCHES.forEach(function (wp) {
      const cx = X(wp.lon), cz = Z(wp.lat);
      const seg = 22;
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        world.plain.tri(cx, 0.0012, cz,
          cx + Math.cos(a0) * wp.rx, 0.0012, cz + Math.sin(a0) * wp.rz,
          cx + Math.cos(a1) * wp.rx, 0.0012, cz + Math.sin(a1) * wp.rz, rgb(C.water), 0, 1, 0);
      }
    });
  }

  function treeAt(world, x, z, rng) {
    const h0 = world.hAt(x, z);
    const r = 0.0032 + rng() * 0.0024;
    const th = 0.004 + rng() * 0.002;
    const trunk = rgb(C.treeTrunk);
    const leaf = rgb(rng() < 0.5 ? C.treeLeaf : C.treeLeaf2);
    // trunk: 4-sided prism
    for (let i = 0; i < 4; i++) {
      const a0 = i / 4 * Math.PI * 2, a1 = (i + 1) / 4 * Math.PI * 2;
      world.detail.quad(
        [x + Math.cos(a0) * 0.0004, h0, z + Math.sin(a0) * 0.0004],
        [x + Math.cos(a1) * 0.0004, h0, z + Math.sin(a1) * 0.0004],
        [x + Math.cos(a1) * 0.0003, h0 + th, z + Math.sin(a1) * 0.0003],
        [x + Math.cos(a0) * 0.0003, h0 + th, z + Math.sin(a0) * 0.0003],
        trunk, Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)
      );
    }
    lowSphere(world.detail, x, h0 + th + r * 0.75, z, r, leaf, 2, 5);
  }

  function addTrees(world) {
    let count = 0;
    world.parkRings.forEach(function (pk) {
      const ring = pk.ring;
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      ring.forEach(function (p) {
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1];
      });
      let placed = 0, tries = 0;
      const treeGoal = Math.max(6, Math.round(pk.trees * 0.5));
      while (placed < treeGoal && tries < treeGoal * 30) {
        tries++;
        const x = minX + world.rng() * (maxX - minX), z = minZ + world.rng() * (maxZ - minZ);
        if (!pointInRing(x, z, ring)) continue;
        if (world.keepOut.some(function (k) { const dx = x - k.x, dz = z - k.z; return dx * dx + dz * dz < k.r * k.r; })) continue;
        treeAt(world, x, z, world.rng);
        placed++; count++;
      }
    });
    return count;
  }

  // ----------------------------------------------------------------- streets + hydrants
  function addStreets(world, streets) {
    const road = rgb(C.road);
    const sidewalk = rgb(C.sidewalk);
    const list = [];
    let totalLen = 0;
    for (let i = 0; i < streets.length; i++) {
      const s = streets[i];
      const pts = s.pts;
      const xs = new Float32Array(pts.length * 2);
      let len = 0;
      for (let k = 0; k < pts.length; k++) {
        const x = X(pts[k][0]), z = Z(pts[k][1]);
        xs[k * 2] = x; xs[k * 2 + 1] = z;
        if (k > 0) len += Math.hypot(x - xs[(k - 1) * 2], z - xs[(k - 1) * 2 + 1]);
      }
      if (len < 1e-4) continue;
      list.push({ pts: xs, w: s.w, len: len });
      totalLen += len;
      for (let k = 1; k < pts.length; k++) {
        world.line.seg(xs[(k - 1) * 2], world.hAt(xs[(k - 1) * 2], xs[(k - 1) * 2 + 1]) + 0.0022, xs[(k - 1) * 2 + 1],
          xs[k * 2], world.hAt(xs[k * 2], xs[k * 2 + 1]) + 0.0022, xs[k * 2 + 1]);
      }
      if (s.w >= 0.007) {
        const hw = s.w / 2;
        for (let k = 1; k < pts.length; k++) {
          const x0 = xs[(k - 1) * 2], z0 = xs[(k - 1) * 2 + 1];
          const x1 = xs[k * 2], z1 = xs[k * 2 + 1];
          const dx = x1 - x0, dz = z1 - z0;
          const l = Math.hypot(dx, dz) || 1;
          const ux = dx / l, uz = dz / l, px = -uz * hw, pz = ux * hw;
          const ax = x0 - ux * hw, az = z0 - uz * hw, bx = x1 + ux * hw, bz = z1 + uz * hw;
          const ya = world.hAt(ax, az) + 0.0014, yb = world.hAt(bx, bz) + 0.0014;
          // the sidewalk strips either side of every paved street
          const swA = ya - 0.0003, swB = yb - 0.0003;
          const spx = -uz * (hw + 0.0015), spz = ux * (hw + 0.0015);
          world.plain.quad(
            [ax + spx, swA, az + spz], [ax - spx, swA, az - spz],
            [bx - spx, swB, bz - spz], [bx + spx, swB, bz + spz],
            sidewalk, 0, 1, 0);
          world.plain.quad(
            [ax + px, ya, az + pz], [ax - px, ya, az - pz],
            [bx - px, yb, bz - pz], [bx + px, yb, bz + pz],
            road, 0, 1, 0, undefined, 0.96);
        }
      }
    }
    // hydrants spread evenly across every street (target 6,000)
    const HYDRANTS = 6000;
    const spacing = totalLen / HYDRANTS;
    let acc = 0, next = spacing * 0.5, placed = 0;
    const bodyCol = rgb(C.hydrant), capCol = rgb(C.hydrantCap);
    for (let i = 0; i < list.length; i++) {
      const st = list[i];
      const xs = st.pts;
      for (let k = 1; k < xs.length / 2; k++) {
        const x0 = xs[(k - 1) * 2], z0 = xs[(k - 1) * 2 + 1];
        const x1 = xs[k * 2], z1 = xs[k * 2 + 1];
        const dx = x1 - x0, dz = z1 - z0;
        const l = Math.hypot(dx, dz); if (l < 1e-6) continue;
        while (next <= acc + l) {
          const t = (next - acc) / l;
          const ux = dx / l, uz = dz / l;
          const side = world.rng() < 0.5 ? 1 : -1;
          const off = (st.w / 2 + 0.0006) * side;
          const hx = x0 + dx * t - uz * off, hz = z0 + dz * t + ux * off;
          const hy = world.hAt(hx, hz);
          revolve(world.detail, hx, hy, hz, 0.00026, 0.00023, 0.0006, 4, bodyCol);
          revolve(world.detail, hx, hy + 0.0006, hz, 0.0003, 0.00011, 0.00022, 4, capCol);
          placed++;
          next += spacing;
        }
        acc += l;
      }
    }
    return { length: totalLen, hydrants: placed, segments: list.length };
  }

  // ----------------------------------------------------------------- buildings
  function addInterior(world, b, rng) {
    const ring = b.ring, h = b.h;
    const floors = Math.max(1, Math.round(h / 0.0034));
    const fh = h / floors;
    const cx = b.cx, cz = b.cz;
    const h0 = world.hAt(cx, cz);
    const inset = 0.0007;
    const inner = ring.map(function (p) {
      const dx = p[0] - cx, dz = p[1] - cz, l = Math.hypot(dx, dz) || 1;
      return [p[0] - dx / l * inset, p[1] - dz / l * inset];
    });
    const faces = ringToShape(inner);
    const floorCol = rgb(C.floor), core = rgb(C.core);
    const f1 = rgb(C.furniture), f2 = rgb(C.furniture2);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    ring.forEach(function (p) {
      if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1];
    });
    const cw = Math.max(0.0018, Math.min(0.005, (maxX - minX) * 0.22));
    const cd = Math.max(0.0018, Math.min(0.005, (maxZ - minZ) * 0.22));
    // the lift / stair core
    box(world.detail, cx + 0.0003, h0, cz + 0.0003, cw, h - 0.0004, cd, 0, core);
    for (let k = 1; k < floors; k++) {
      const y = h0 + k * fh;
      for (let i = 0; i < faces.length; i++) {
        const a = inner[faces[i][0]], bb = inner[faces[i][1]], c = inner[faces[i][2]];
        world.detail.tri(a[0], y, a[1], bb[0], y, bb[1], c[0], y, c[1], floorCol, 0, 1, 0);
      }
      const pieces = 1 + (rng() < 0.4 ? 1 : 0);
      for (let j = 0; j < pieces; j++) {
        let fx = cx, fz = cz, ok = false;
        for (let tries = 0; tries < 6 && !ok; tries++) {
          fx = cx + (rng() - 0.5) * (maxX - minX) * 0.72;
          fz = cz + (rng() - 0.5) * (maxZ - minZ) * 0.72;
          if (pointInRing(fx, fz, inner) && Math.hypot(fx - cx, fz - cz) > Math.max(cw, cd) * 0.85) ok = true;
        }
        if (!ok) continue;
        box(world.detail, fx, y, fz, 0.0012 + rng() * 0.0012, 0.0006 + rng() * 0.0004, 0.0007 + rng() * 0.0008, rng() * Math.PI, rng() < 0.5 ? f1 : f2);
      }
      if (rng() < 0.35) {
        const px = cx + (rng() - 0.5) * (maxX - minX) * 0.5, pz = cz + (rng() - 0.5) * (maxZ - minZ) * 0.5;
        if (pointInRing(px, pz, inner)) box(world.detail, px, y, pz, 0.0005, fh - 0.0002, 0.0005, 0, core);
      }
    }
    // lobby columns
    for (let i = 0; i < 4; i++) {
      const px = cx + (i % 2 === 0 ? -1 : 1) * Math.max(0.0011, (maxX - minX) * 0.17);
      const pz = cz + (i < 2 ? -1 : 1) * Math.max(0.0011, (maxZ - minZ) * 0.17);
      if (pointInRing(px, pz, inner)) box(world.detail, px, h0 + 0.0002, pz, 0.0006, Math.min(fh, 0.0028), 0.0006, 0, core);
    }
  }

  function buildOneBuilding(world, b, hollow) {
    const ring = b.ring, h = b.h;
    if (ring.length < 3 || h <= 0) return;
    const seed = hashStr(Math.round(b.cx * 10000) + ',' + Math.round(b.cz * 10000));
    const rng = makeRng(seed);
    const A = signedArea(ring);
    const baseTone = WALL_TONES[seed % WALL_TONES.length];
    const color = mul(rgb(baseTone), 0.93 + rng() * 0.14);
    const roofColor = mul(color, 0.72);
    const bay = 0.0030 + rng() * 0.0012;
    const floorH = 0.0034;
    const h0 = world.hAt(b.cx, b.cz);
    const yb = Math.max(0, h0 - 0.0025);
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const dx = q[0] - p[0], dz = q[1] - p[1];
      const l = Math.hypot(dx, dz); if (l < 1e-6) continue;
      let nx = dz / l, nz = -dx / l;
      if (A < 0) { nx = -nx; nz = -nz; }
      addWall(world.plain, p[0], p[1], q[0], q[1], yb, h0 + h, nx, nz, color, bay, floorH);
    }
    const faces = ringToShape(ring);
    const roofBatch = hollow ? world.roof : world.plain;
    if (b.house && !hollow) {
      // hipped / pitched roof on the small houses (matches the real roofs in the satellite view)
      const apexY = h0 + h + Math.min(0.0045, Math.sqrt(b.area) * 0.0028);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], bb = ring[(i + 1) % ring.length];
        const mx = (a[0] + bb[0]) / 2 - b.cx, mz = (a[1] + bb[1]) / 2 - b.cz;
        roofBatch.tri(a[0], h0 + h, a[1], bb[0], h0 + h, bb[1], b.cx, apexY, b.cz, roofColor, mx, 0.35, mz);
      }
    } else {
      for (let i = 0; i < faces.length; i++) {
        const a = ring[faces[i][0]], bb = ring[faces[i][1]], c = ring[faces[i][2]];
        roofBatch.tri(a[0], h0 + h, a[1], bb[0], h0 + h, bb[1], c[0], h0 + h, c[1], roofColor, 0, 1, 0);
      }
    }
    // the longest edge → front door & stoop
    let bestI = -1, bestL = 0;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > bestL) { bestL = l; bestI = i; }
    }
    const p = ring[bestI], q = ring[(bestI + 1) % ring.length];
    const edx = q[0] - p[0], edz = q[1] - p[1], el = Math.hypot(edx, edz) || 1;
    let nx = edz / el, nz = -edx / el;
    if (A < 0) { nx = -nx; nz = -nz; }
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    const ux = edx / el, uz = edz / el;
    const yawEdge = Math.atan2(uz, ux);

    if (hollow || (b.area > 110 && rng() < 0.5 && bestL > 0.008)) {
      const dw = 0.0011, dh = Math.min(0.0022, h * 0.85), o = 0.00035;
      world.detail.quad(
        [mx - ux * dw / 2 + nx * o, h0 + 0.0002, mz - uz * dw / 2 + nz * o],
        [mx + ux * dw / 2 + nx * o, h0 + 0.0002, mz + uz * dw / 2 + nz * o],
        [mx + ux * dw / 2 + nx * o, h0 + dh, mz + uz * dw / 2 + nz * o],
        [mx - ux * dw / 2 + nx * o, h0 + dh, mz - uz * dw / 2 + nz * o],
        rgb(C.door), nx, 0, nz
      );
      // a compact stoop: one step (top, front and two sides) = 6 triangles
      const ow2 = dw / 2 + 0.0003, stepH = 0.00045, stepD = 0.0008;
      const sp = function (s, oo, y) { return [mx + ux * s + nx * (0.0001 + oo), y, mz + uz * s + nz * (0.0001 + oo)]; };
      const stopCol = rgb(C.stoop);
      world.detail.quad(sp(-ow2, 0, h0 + stepH), sp(ow2, 0, h0 + stepH), sp(ow2, stepD, h0 + stepH), sp(-ow2, stepD, h0 + stepH), stopCol, 0, 1, 0);
      world.detail.quad(sp(-ow2, stepD, h0), sp(ow2, stepD, h0), sp(ow2, stepD, h0 + stepH), sp(-ow2, stepD, h0 + stepH), stopCol, nx, 0, nz);
      const l0 = sp(-ow2, 0, h0), l1 = sp(-ow2, stepD, h0), l2 = sp(-ow2, stepD, h0 + stepH), l3 = sp(-ow2, 0, h0 + stepH);
      world.detail.tri(l0[0], l0[1], l0[2], l1[0], l1[1], l1[2], l2[0], l2[1], l2[2], stopCol, -ux, 0, -uz);
      world.detail.tri(l0[0], l0[1], l0[2], l2[0], l2[1], l2[2], l3[0], l3[1], l3[2], stopCol, -ux, 0, -uz);
      const r0 = sp(ow2, 0, h0), r1 = sp(ow2, stepD, h0), r2 = sp(ow2, stepD, h0 + stepH), r3 = sp(ow2, 0, h0 + stepH);
      world.detail.tri(r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], r2[0], r2[1], r2[2], stopCol, ux, 0, uz);
      world.detail.tri(r0[0], r0[1], r0[2], r2[0], r2[1], r2[2], r3[0], r3[1], r3[2], stopCol, ux, 0, uz);
    }
    if (hollow) addInterior(world, b, rng);
    // rooftop water tank on some roofs (the classic NYC silhouette)
    if (h > 0.014 && h < 0.11 && b.area > 150 && rng() < 0.09) {
      let tx = b.cx, tz = b.cz;
      for (let tries = 0; tries < 4; tries++) {
        const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * Math.sqrt(b.area) * 0.0003;
        const px2 = b.cx + Math.cos(a) * rr, pz2 = b.cz + Math.sin(a) * rr;
        if (pointInRing(px2, pz2, ring)) { tx = px2; tz = pz2; break; }
      }
      const r = 0.0018 + rng() * 0.0008;
      revolve(world.detail, tx, h0 + h + 0.0006, tz, r, r * 0.92, 0.0034, 6, rgb(C.tank));
      revolve(world.detail, tx, h0 + h + 0.004, tz, r * 1.1, 0, 0.0016, 6, rgb(C.tankRoof));
    }
    // parapet edge around the roof of the cutaway buildings
    if (hollow) {
      const edgeCol = mul(color, 0.8);
      for (let i = 0; i < ring.length; i++) {
        const p1 = ring[i], q1 = ring[(i + 1) % ring.length];
        const dx = q1[0] - p1[0], dz = q1[1] - p1[1], l = Math.hypot(dx, dz);
        if (l < 1e-5) continue;
        box(world.roof, (p1[0] + q1[0]) / 2, h0 + h, (p1[1] + q1[1]) / 2, l, 0.0009, 0.0006, Math.atan2(dz, dx), edgeCol);
      }
    }
  }

  function addBuildings(world, pages) {
    const raw = [];
    const seen = new Set();
    pages.forEach(function (j) {
      j.forEach(function (f) {
        const g = f.the_geom; if (!g) return;
        const polys = g.type === 'MultiPolygon' ? g.coordinates : (g.type === 'Polygon' ? [g.coordinates] : []);
        for (let pi = 0; pi < polys.length; pi++) {
          const outer = polys[pi][0];
          if (!outer || outer.length < 4) continue;
          let ringLL = outer;
          const f0 = ringLL[0], fl = ringLL[ringLL.length - 1];
          if (f0[0] === fl[0] && f0[1] === fl[1]) ringLL = ringLL.slice(0, ringLL.length - 1);
          const simp = simplifyRing(ringLL, 0.000012);
          if (simp.length < 3) continue;
          const area = ringAreaM2(simp);
          if (area < 30) continue;
          let clon = 0, clat = 0;
          for (let si = 0; si < simp.length; si++) { clon += simp[si][0]; clat += simp[si][1]; }
          clon /= simp.length; clat /= simp.length;
          if (clat < 40.612 && clon > -73.945) continue; // no Rockaways
          if (clon < -74.04 && clat < 40.65) continue;   // no Staten Island
          let hm = (parseFloat(f.height_roof) || 0) * 0.3048;
          if (!hm || hm < 3) hm = 6 + Math.min(40, Math.sqrt(area) * 0.25);
          hm = Math.min(hm, 300);
          const ring = simp.map(function (p) { return [X(p[0]), Z(p[1])]; });
          let cx = 0, cz = 0;
          ring.forEach(function (p) { cx += p[0]; cz += p[1]; });
          cx /= ring.length; cz /= ring.length;
          const key = Math.round(cx * 1200) + '_' + Math.round(cz * 1200);
          if (seen.has(key)) continue;
          let skip = false;
          for (let k = 0; k < world.keepOut.length; k++) {
            const ko = world.keepOut[k]; const dx = cx - ko.x, dz = cz - ko.z;
            if (dx * dx + dz * dz < ko.r * ko.r) { skip = true; break; }
          }
          if (skip) continue;
          seen.add(key);
          raw.push({ ring: ring, area: area, h: hm * 0.001, cx: cx, cz: cz });
        }
      });
    });
    // pick the hollow (interior) buildings: the tallest roomy ones, spread around
    const order = raw.slice().sort(function (a, b) {
      return b.h * Math.sqrt(b.area) - a.h * Math.sqrt(a.area);
    });
    const hollowSet = new Set();
    const chosen = [];
    for (let i = 0; i < order.length && chosen.length < 110; i++) {
      const b = order[i];
      if (b.h < 0.026 || b.area < 300) continue;
      let ok = true;
      for (let k = 0; k < chosen.length; k++) {
        const dx = b.cx - chosen[k].cx, dz = b.cz - chosen[k].cz;
        if (dx * dx + dz * dz < 0.0009) { ok = false; break; }
      }
      if (!ok) continue;
      chosen.push(b);
      hollowSet.add(b);
    }
    raw.sort(function (a, b) { return b.h - a.h; });
    let hollowBuilt = 0;
    for (let i = 0; i < raw.length; i++) {
      const hollow = hollowSet.has(raw[i]);
      try {
        buildOneBuilding(world, raw[i], hollow);
      } catch (e) {
        if (!world.bErr) {
          world.bErr = (e && e.stack ? e.stack : String(e));
          world.error = (world.error ? world.error + ' · ' : '') + 'building: ' + (e && e.message ? e.message : e);
        }
        continue;
      }
      if (hollow) hollowBuilt++;
    }
    world.staticKeys = seen;
    return { built: raw.length, hollow: hollowBuilt };
  }

  // Yonkers houses: the TIGER road tiles carry no footprints, so low clay houses line the streets
  function addYonkersHouses(world, streets) {
    if (!streets.length || !world.yonkersRings || !world.yonkersRings.length) return 0;
    const ring = world.yonkersRings[0];
    const list = [];
    let total = 0;
    for (let i = 0; i < streets.length; i++) {
      const s = streets[i];
      const xs = new Float32Array(s.pts.length * 2);
      let len = 0;
      for (let k = 0; k < s.pts.length; k++) {
        const x = X(s.pts[k][0]), z = Z(s.pts[k][1]);
        xs[k * 2] = x; xs[k * 2 + 1] = z;
        if (k > 0) len += Math.hypot(x - xs[(k - 1) * 2], z - xs[(k - 1) * 2 + 1]);
      }
      if (len > 0.004) { list.push({ xs: xs, w: s.w, len: len }); total += len; }
    }
    const target = 2600;
    const spacing = Math.max(0.02, total / target);
    let acc = 0, next = spacing * 0.5, placed = 0;
    const rng = world.rng;
    for (let i = 0; i < list.length; i++) {
      const st = list[i], xs = st.xs;
      for (let k = 1; k < xs.length / 2; k++) {
        const x0 = xs[(k - 1) * 2], z0 = xs[(k - 1) * 2 + 1];
        const x1 = xs[k * 2], z1 = xs[k * 2 + 1];
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 1e-6) continue;
        while (next <= acc + l) {
          const t = (next - acc) / l;
          const ux = dx / l, uz = dz / l;
          const side = rng() < 0.5 ? 1 : -1;
          const off = st.w / 2 + 0.008 + rng() * 0.004;
          const hx = x0 + dx * t - uz * off * side, hz = z0 + dz * t + ux * off * side;
          if (pointInRing(hx, hz, ring)) {
            const hlon = LON0 + hx / KMLON, hlat = LAT0 - hz / KMLAT;
            let inReal = false;
            for (let bi = 0; bi < YONKERS_OSM_BOXES.length; bi++) {
              const bb = YONKERS_OSM_BOXES[bi].split(',').map(Number);
              if (hlat >= bb[0] && hlat <= bb[2] && hlon >= bb[1] && hlon <= bb[3]) { inReal = true; break; }
            }
            if (!inReal) {
              const w = 0.012 + rng() * 0.010, d = 0.009 + rng() * 0.006;
              const h = rng() < 0.10 ? 0.013 + rng() * 0.008 : 0.005 + rng() * 0.004;
              const tone = mul(rgb(WALL_TONES[Math.floor(rng() * WALL_TONES.length)]), 0.92 + rng() * 0.12);
              addTower(world, hx, hz, w, d, world.hAt(hx, hz), h, Math.atan2(uz, ux), tone);
              placed++;
            }
          }
          next += spacing;
        }
        acc += l;
      }
    }
    return placed;
  }

  // ----------------------------------------------------------------- landmarks
  function landmark(world, name, lat, lon, rM, dist, fn) {
    const x = X(lon), z = Z(lat);
    world.keepOut.push({ x: x, z: z, r: rM * 0.001 });
    if (name) world.hotspots.push({ name: name, lat: lat, lon: lon, dist: dist || 0.8 });
    if (fn) fn(x, z, world);
  }
  function strip(world, a, b, wM, colorHex, y) {
    const A = P(a[0], a[1]), B = P(b[0], b[1]);
    const dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz); if (l < 1e-5) return;
    const ux = dx / l, uz = dz / l, hw = (wM * 0.001) / 2;
    world.plain.quad(
      [A[0] - uz * hw, y, A[1] + ux * hw], [A[0] + uz * hw, y, A[1] - ux * hw],
      [B[0] + uz * hw, y, B[1] - ux * hw], [B[0] - uz * hw, y, B[1] + ux * hw],
      rgb(colorHex), 0, 1, 0
    );
  }

  function addLandmarks(world) {
    const G = -0.506; // the Manhattan avenue / street grid is rotated ~29 degrees
    const cream = 0xd8d2c4, stone = 0xcbc4b6, paleStone = 0xdcd6c9, brick = 0xbb9f8c;
    const steel = 0xbcbfbc, darkSteel = 0x8e928f, copper = 0x8fa392, verdigris = 0x9db2a3;
    const glassT = rgb(GLASS_TONES[1]);
    const tan = 0xc7b8a3;

    // borough jump points
    world.hotspots.push({ name: 'Manhattan', lat: 40.758, lon: -73.978, dist: 5.5 });
    world.hotspots.push({ name: 'Bronx', lat: 40.845, lon: -73.87, dist: 5.0 });
    world.hotspots.push({ name: 'Brooklyn', lat: 40.66, lon: -73.95, dist: 5.0 });
    world.hotspots.push({ name: 'Queens', lat: 40.73, lon: -73.83, dist: 6.0 });
    world.hotspots.push({ name: 'Yonkers', lat: 40.935, lon: -73.89, dist: 4.0 });
    world.hotspots.push({ name: 'Beech Street, Yonkers (bottom of the hill)', lat: 40.9289, lon: -73.88983, dist: 0.14 });

    // ---- Empire State Building (40.74844, -73.98566) 443 m
    landmark(world, 'Empire State Building', 40.74844, -73.98566, 75, 0.75, function (x, z) {
      addTower(world, x, z, 0.130, 0.057, 0, 0.026, G, stone);
      addTower(world, x, z, 0.098, 0.050, 0.026, 0.062, G, stone);
      addTower(world, x, z, 0.070, 0.044, 0.088, 0.126, G, stone);
      addTower(world, x, z, 0.046, 0.034, 0.214, 0.140, G, stone);
      addTower(world, x, z, 0.032, 0.026, 0.354, 0.034, G, steel);
      addTower(world, x, z, 0.022, 0.018, 0.388, 0.016, G, steel);
      revolve(world.plain, x, 0.404, z, 0.008, 0.004, 0.028, 8, rgb(steel));
      revolve(world.plain, x, 0.432, z, 0.002, 0, 0.011, 6, rgb(steel));
    });

    // ---- Chrysler Building (40.75162, -73.97551) 319 m
    landmark(world, 'Chrysler Building', 40.75162, -73.97551, 45, 0.55, function (x, z) {
      addTower(world, x, z, 0.062, 0.062, 0, 0.045, G, stone);
      addTower(world, x, z, 0.050, 0.050, 0.045, 0.165, G, paleStone);
      addTower(world, x, z, 0.056, 0.056, 0.210, 0.014, G, steel);
      addTower(world, x, z, 0.046, 0.046, 0.224, 0.010, G, steel);
      addTower(world, x, z, 0.036, 0.036, 0.234, 0.008, G, steel);
      addTower(world, x, z, 0.026, 0.026, 0.242, 0.007, G, steel);
      addTower(world, x, z, 0.018, 0.018, 0.249, 0.006, G, steel);
      revolve(world.plain, x, 0.255, z, 0.0105, 0.003, 0.022, 8, rgb(steel));
      revolve(world.plain, x, 0.277, z, 0.003, 0, 0.042, 6, rgb(steel));
    });

    // ---- One World Trade Center (40.71274, -74.01338) 541 m
    landmark(world, 'One World Trade Center', 40.71274, -74.01338, 42, 0.55, function (x, z) {
      addTower(world, x, z, 0.061, 0.061, 0, 0.057, G, glassT, { glass: true, bay: 0.0040, floorH: 0.0042 });
      const y0 = 0.057, y1 = 0.417;
      const a = 0.061, b = 0.061 / Math.SQRT2;
      const cc = Math.cos(G), ss = Math.sin(G);
      function TP(lx, lz) { return [x + lx * cc - lz * ss, z + lx * ss + lz * cc]; }
      const B = [TP(-a / 2, -a / 2), TP(a / 2, -a / 2), TP(a / 2, a / 2), TP(-a / 2, a / 2)];
      const T = [TP(0, -b / 2), TP(b / 2, 0), TP(0, b / 2), TP(-b / 2, 0)];
      const floors = Math.round((y1 - y0) / 0.0042);
      function face(p1, p2, apex) {
        const midx = (p1[0] + p2[0]) / 2 - x, midz = (p1[1] + p2[1]) / 2 - z;
        const bays = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.004));
        world.plain.tri(p1[0], y0, p1[1], p2[0], y0, p2[1], apex[0], y1, apex[1], glassT,
          midx, 0, midz, [0, 0, bays, 0, Math.round(bays / 2), floors]);
      }
      for (let i = 0; i < 4; i++) {
        face(B[i], B[(i + 1) % 4], T[i]);
        face(B[i], T[i], T[(i + 3) % 4]);
      }
      // top parapet & spire onto 541 m
      world.plain.quad([T[0][0], y1, T[0][1]], [T[1][0], y1, T[1][1]], [T[2][0], y1, T[2][1]], [T[3][0], y1, T[3][1]], mul(glassT, 0.8), 0, 1, 0);
      revolve(world.plain, x, 0.417, z, 0.004, 0.0016, 0.055, 8, rgb(darkSteel));
      revolve(world.plain, x, 0.472, z, 0.0011, 0.0007, 0.056, 6, rgb(darkSteel));
      revolve(world.plain, x, 0.528, z, 0.0007, 0, 0.013, 6, rgb(darkSteel));
    });

    // ---- the supertall slender towers on "Billionaires' Row"
    landmark(world, '432 Park Avenue', 40.76170, -73.97193, 30, 0.5, function (x, z) {
      addTower(world, x, z, 0.029, 0.029, 0, 0.426, G, paleStone, { bay: 0.0036, floorH: 0.0046 });
      addTower(world, x, z, 0.022, 0.022, 0.426, 0.010, G, paleStone);
    });
    landmark(world, 'Central Park Tower', 40.76631, -73.98097, 34, 0.5, function (x, z) {
      addTower(world, x, z, 0.042, 0.032, 0, 0.430, G, glassT, { glass: true, bay: 0.0036, floorH: 0.0040 });
      addTower(world, x, z, 0.030, 0.024, 0.430, 0.042, G, glassT, { glass: true, bay: 0.0036, floorH: 0.0040 });
    });
    landmark(world, '111 West 57th Street', 40.76467, -73.97774, 24, 0.45, function (x, z) {
      addTower(world, x, z, 0.027, 0.019, 0, 0.330, G, paleStone, { bay: 0.0030, floorH: 0.0038 });
      addTower(world, x, z, 0.021, 0.015, 0.330, 0.105, G, paleStone, { bay: 0.0030, floorH: 0.0038 });
    });
    landmark(world, 'One Vanderbilt', 40.75302, -73.97868, 40, 0.5, function (x, z) {
      addTower(world, x, z, 0.045, 0.038, 0, 0.330, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      addTower(world, x, z, 0.036, 0.030, 0.330, 0.045, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      addTower(world, x, z, 0.026, 0.022, 0.375, 0.030, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      addTower(world, x, z, 0.016, 0.014, 0.405, 0.022, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
    });
    landmark(world, 'Bank of America Tower', 40.75565, -73.98479, 40, 0.5, function (x, z) {
      addTower(world, x, z, 0.052, 0.052, 0, 0.060, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      addTower(world, x, z, 0.045, 0.045, 0.060, 0.240, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      addTower(world, x, z, 0.032, 0.030, 0.300, 0.040, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      revolve(world.plain, x, 0.340, z, 0.0025, 0.0008, 0.026, 6, rgb(darkSteel));
    });
    landmark(world, '30 Rockefeller Plaza', 40.75918, -73.97945, 55, 0.6, function (x, z) {
      addTower(world, x, z, 0.060, 0.098, 0, 0.030, G, stone);
      addTower(world, x, z, 0.046, 0.086, 0.030, 0.229, G, stone);
      addTower(world, x, z, 0.030, 0.060, 0.259, 0.020, G, stone);
    });

    // ---- Hudson Yards
    landmark(world, '30 Hudson Yards', 40.75388, -74.00137, 45, 0.55, function (x, z) {
      addTower(world, x, z, 0.046, 0.046, 0, 0.330, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      addTower(world, x, z, 0.038, 0.038, 0.330, 0.040, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      addTower(world, x, z, 0.026, 0.026, 0.370, 0.017, G, glassT, { glass: true, bay: 0.0038, floorH: 0.0040 });
      // the Edge sky deck: a triangular glass balcony hanging off the corner
      const ex = x + 0.032, ez = z + 0.012, ey = 0.333;
      const edgeCol = rgb(GLASS_TONES[2]);
      world.plain.tri(ex, ey, ez, ex + 0.020, ey, ez - 0.016, ex + 0.008, ey, ez - 0.030, edgeCol, 0, 1, 0);
      world.plain.tri(ex, ey - 0.0006, ez, ex + 0.020, ey - 0.0006, ez - 0.016, ex + 0.008, ey - 0.0006, ez - 0.030, mul(edgeCol, 0.7), 0, -1, 0);
    });
    landmark(world, '10 Hudson Yards', 40.75271, -74.00163, 40, 0.5, function (x, z) {
      addTower(world, x, z, 0.045, 0.040, 0, 0.268, G, glassT, { glass: true });
      addTower(world, x, z, 0.032, 0.028, 0.268, 0.020, G, glassT, { glass: true });
    });

    // ---- the rest of the downtown / midtown skyline
    landmark(world, '3 World Trade Center', 40.71063, -74.01177, 42, 0.55, function (x, z) {
      addTower(world, x, z, 0.052, 0.052, 0, 0.230, G, glassT, { glass: true });
      addTower(world, x, z, 0.044, 0.044, 0.230, 0.060, G, glassT, { glass: true });
      addTower(world, x, z, 0.034, 0.034, 0.290, 0.039, G, glassT, { glass: true });
    });
    landmark(world, '4 World Trade Center', 40.70995, -74.01203, 42, 0.55, function (x, z) {
      addTower(world, x, z, 0.052, 0.052, 0, 0.270, G, glassT, { glass: true });
      addTower(world, x, z, 0.040, 0.040, 0.270, 0.028, G, glassT, { glass: true });
    });
    landmark(world, '7 World Trade Center', 40.71332, -74.01217, 40, 0.5, function (x, z) {
      addTower(world, x, z, 0.048, 0.044, 0, 0.200, G, glassT, { glass: true });
      addTower(world, x, z, 0.036, 0.032, 0.200, 0.026, G, glassT, { glass: true });
    });
    landmark(world, 'Woolworth Building', 40.71239, -74.00640, 42, 0.5, function (x, z) {
      addTower(world, x, z, 0.062, 0.062, 0, 0.030, G, paleStone);
      addTower(world, x, z, 0.042, 0.042, 0.030, 0.120, G, paleStone);
      addTower(world, x, z, 0.030, 0.030, 0.150, 0.060, G, paleStone);
      addTower(world, x, z, 0.022, 0.022, 0.210, 0.018, G, copper);
      revolve(world.plain, x, 0.228, z, 0.006, 0, 0.013, 6, rgb(copper));
    });
    landmark(world, '70 Pine Street', 40.70629, -74.00624, 34, 0.5, function (x, z) {
      addTower(world, x, z, 0.050, 0.050, 0, 0.040, G, stone);
      addTower(world, x, z, 0.040, 0.040, 0.040, 0.160, G, stone);
      addTower(world, x, z, 0.030, 0.030, 0.200, 0.050, G, stone);
      addTower(world, x, z, 0.020, 0.020, 0.250, 0.020, G, stone);
      revolve(world.plain, x, 0.270, z, 0.005, 0, 0.022, 6, rgb(steel));
    });
    landmark(world, '40 Wall Street', 40.70732, -74.01027, 40, 0.5, function (x, z) {
      addTower(world, x, z, 0.052, 0.052, 0, 0.036, G, stone);
      addTower(world, x, z, 0.038, 0.038, 0.036, 0.150, G, stone);
      addTower(world, x, z, 0.030, 0.030, 0.186, 0.035, G, stone);
      addTower(world, x, z, 0.024, 0.024, 0.221, 0.025, G, stone);
      addTower(world, x, z, 0.020, 0.020, 0.246, 0.037, G, copper, { pyramid: 0.030 });
    });
    landmark(world, 'Citigroup Center', 40.75852, -73.97237, 42, 0.5, function (x, z) {
      addTower(world, x, z, 0.042, 0.042, 0, 0.249, G, paleStone);
      // its famous 45-degree slanted roof
      const cc = Math.cos(G), ss = Math.sin(G), hw = 0.021;
      function TP(lx, lz) { return [x + lx * cc - lz * ss, z + lx * ss + lz * cc]; }
      const b0 = TP(-hw, -hw), b1 = TP(hw, -hw), b2 = TP(hw, hw), b3 = TP(-hw, hw);
      const yb = 0.249, yt = 0.279;
      world.plain.tri(b0[0], yb, b0[1], b1[0], yb, b1[1], b1[0], yt, b1[1], rgb(paleStone), 0, 1, 0);
      world.plain.tri(b0[0], yb, b0[1], b1[0], yt, b1[1], b0[0], yt, b0[1], rgb(paleStone), 0, 1, 0);
      world.plain.tri(b2[0], yb, b2[1], b3[0], yb, b3[1], b3[0], yt, b3[1], mul(rgb(paleStone), 0.8), 0, 1, 0);
    });
    landmark(world, '8 Spruce Street', 40.71129, -74.00642, 34, 0.5, function (x, z) {
      for (let i = 0; i < 8; i++) {
        const y0 = i * 0.0331;
        const w = 0.040 - i * 0.0018, d = 0.030 - i * 0.0012;
        addTower(world, x + (i % 2 ? 0.001 : -0.001), z, w, d, y0, 0.0331, G + (i % 2 ? 0.05 : -0.05), rgb(glassT), { glass: true, bay: 0.0034, floorH: 0.0034 });
      }
    });
    landmark(world, 'One Times Square', 40.75805, -73.98524, 22, 0.35, function (x, z) {
      addTower(world, x, z, 0.022, 0.022, 0, 0.100, G, stone);
      // the billboards: stacked panels on the south and north faces
      const cols = [0xb0a394, 0xa98f7d, 0x8f9a9a, 0xbcb6a8];
      for (let i = 0; i < 4; i++) {
        const yy = i * 0.020;
        world.plain.quad([x - 0.010, yy + 0.002, z + 0.0115], [x + 0.010, yy + 0.002, z + 0.0115],
          [x + 0.010, yy + 0.018, z + 0.0115], [x - 0.010, yy + 0.018, z + 0.0115], rgb(cols[i]), 0, 0, 1);
        world.plain.quad([x - 0.010, yy + 0.002, z - 0.0115], [x + 0.010, yy + 0.002, z - 0.0115],
          [x + 0.010, yy + 0.018, z - 0.0115], [x - 0.010, yy + 0.018, z - 0.0115], rgb(cols[3 - i]), 0, 0, -1);
      }
    });
    world.hotspots.push({ name: 'Times Square', lat: 40.7580, lon: -73.9855, dist: 0.4 });

    // ---- Flatiron Building (triangular, 87 m)
    landmark(world, 'Flatiron Building', 40.74108, -73.98964, 40, 0.35, function (x, z) {
      const ring = [[40.74060, -73.98830], [40.74085, -73.99010], [40.74135, -73.98935]].map(function (p) { return [X(p[1]), Z(p[0])]; });
      addPrism(world, ring, 0, 0.087, paleStone);
      box(world.plain, x, 0.087, z, 0.020, 0.0012, 0.010, G, rgb(mul(rgb(paleStone), 0.76)));
    });

    // ---- Grand Central Terminal + MetLife Building
    landmark(world, 'Grand Central Terminal', 40.75273, -73.97721, 85, 0.4, function (x, z) {
      addTower(world, x, z, 0.140, 0.080, 0, 0.034, G, stone);
      addTower(world, x, z, 0.050, 0.050, 0.034, 0.014, G, paleStone);
      // the big arched window and the three columns on the 42nd St front
      const cc = Math.cos(G), ss = Math.sin(G);
      function TP(lx, lz) { return [x + lx * cc - lz * ss, z + lx * ss + lz * cc]; }
      const fz = 0.041, fw = 0.018;
      const w0 = TP(-fw, fz), w1 = TP(fw, fz), w2 = TP(fw * 0.5, fz), w3 = TP(-fw * 0.5, fz);
      world.plain.quad([w0[0], 0.008, w0[1]], [w1[0], 0.008, w1[1]], [w1[0], 0.026, w1[1]], [w0[0], 0.026, w0[1]], rgb(0x3b3d3c), 0, 0, 1);
      world.plain.tri(w0[0], 0.026, w0[1], w1[0], 0.026, w1[1], w2[0], 0.034, w2[1], rgb(0x3b3d3c), 0, 0, 1);
      for (let i = -2; i <= 2; i++) {
        const p = TP(i * 0.010, fz + 0.004);
        revolve(world.plain, p[0], 0, p[1], 0.0014, 0.0014, 0.030, 6, rgb(paleStone));
      }
      // the MetLife building rising behind the terminal
      const mx = x + cc * (-0.020) - ss * 0.0, mz = z + ss * (-0.020);
      addTower(world, mx + 0.006, mz - 0.018, 0.055, 0.028, 0, 0.246, G, rgb(GLASS_TONES[3]), { glass: true });
      addTower(world, mx + 0.006, mz - 0.018, 0.040, 0.024, 0.246, 0.030, G, stone);
    });

    // ---- New York Public Library (main branch) & Bryant Park
    landmark(world, 'New York Public Library', 40.75318, -73.98225, 70, 0.4, function (x, z) {
      addTower(world, x, z, 0.110, 0.055, 0, 0.026, G, paleStone);
      addTower(world, x, z, 0.020, 0.060, 0.026, 0.004, G, paleStone);
      const cc = Math.cos(G), ss = Math.sin(G);
      for (let i = -3; i <= 3; i++) {
        const lx = i * 0.014, lz = 0.029;
        const px = x + lx * cc - lz * ss, pz = z + lx * ss + lz * cc;
        revolve(world.plain, px, 0.002, pz, 0.0013, 0.0013, 0.024, 6, rgb(paleStone));
      }
    });

    // ---- St. Patrick's Cathedral
    landmark(world, "St. Patrick's Cathedral", 40.75848, -73.97576, 45, 0.4, function (x, z) {
      const cc = Math.cos(G), ss = Math.sin(G);
      function TP(lx, lz) { return [x + lx * cc - lz * ss, z + lx * ss + lz * cc]; }
      addTower(world, x, z, 0.076, 0.040, 0, 0.030, G, paleStone);
      addTower(world, x, z, 0.044, 0.030, 0.030, 0.014, G, paleStone);
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        const t = TP(sgn * 0.026, 0.020);
        addTower(world, t[0], t[1], 0.012, 0.012, 0, 0.046, G, paleStone);
        revolve(world.plain, t[0], 0.046, t[1], 0.0075, 0, 0.058, 6, rgb(paleStone));
      }
      revolve(world.plain, x, 0.060, z, 0.010, 0, 0.010, 6, rgb(paleStone));
    });

    // ---- United Nations headquarters
    landmark(world, 'United Nations Headquarters', 40.74895, -73.96802, 55, 0.45, function (x, z) {
      addTower(world, x, z, 0.088, 0.022, 0, 0.154, G, glassT, { glass: true, bay: 0.0034, floorH: 0.0038 });
      addTower(world, x, z, 0.060, 0.040, 0, 0.016, G + 0.3, stone);
      addRoundTower(world, x + 0.010, z - 0.032, 0.016, 0.020, 0.016, 0.012, 14, stone);
      addRoundTower(world, x + 0.010, z - 0.032, 0.028, 0.012, 0.001, 0.012, 12, stone);
    });

    // ---- The Plaza Hotel
    landmark(world, 'The Plaza Hotel', 40.76454, -73.97450, 40, 0.45, function (x, z) {
      addTower(world, x, z, 0.060, 0.042, 0, 0.056, G, cream);
      addTower(world, x, z, 0.050, 0.032, 0.056, 0.012, G, cream, { pyramid: 0.010 });
      addTower(world, x, z, 0.020, 0.020, 0.056, 0.020, G, copper, { pyramid: 0.014 });
    });

    // ---- Metropolitan Museum of Art & American Museum of Natural History
    landmark(world, 'Metropolitan Museum of Art', 40.77944, -73.96324, 120, 0.45, function (x, z) {
      const cc = Math.cos(G), ss = Math.sin(G);
      // the Met's long axis runs along 5th Avenue (local z)
      addTower(world, x, z, 0.070, 0.220, 0, 0.024, G, paleStone);
      addTower(world, x, z, 0.040, 0.050, 0.006, 0.010, G, paleStone);
      // the wide front steps on the park side (west)
      const lx = -0.036;
      world.plain.quad(
        [x + lx * cc - (-0.09) * ss, 0.003, z + lx * ss + (-0.09) * cc],
        [x + lx * cc - 0.09 * ss, 0.003, z + lx * ss + 0.09 * cc],
        [x + (lx - 0.014) * cc - 0.09 * ss, 0.0008, z + (lx - 0.014) * ss + 0.09 * cc],
        [x + (lx - 0.014) * cc - (-0.09) * ss, 0.0008, z + (lx - 0.014) * ss + (-0.09) * cc],
        rgb(C.stoop), 0, 1, 0);
    });
    landmark(world, 'American Museum of Natural History', 40.7813, -73.9739, 115, 0.45, function (x, z) {
      addTower(world, x, z, 0.070, 0.190, 0, 0.026, G, stone);
      addRoundTower(world, x + 0.010, z - 0.020, 0.026, 0.016, 0.012, 0.012, 14, stone);
      addTower(world, x - 0.030, z, 0.030, 0.060, 0.026, 0.010, G, stone);
    });

    // ---- Solomon R. Guggenheim Museum (the spiral)
    landmark(world, 'Guggenheim Museum', 40.78297, -73.95899, 30, 0.4, function (x, z) {
      for (let i = 0; i < 5; i++) {
        const r = 0.024 - i * 0.003;
        revolve(world.plain, x + i * 0.0004, i * 0.005, z, r, r, 0.006, 18, rgb(cream));
      }
      revolve(world.plain, x, 0.030, z, 0.011, 0.004, 0.006, 12, rgb(cream));
    });

    // ---- Madison Square Garden, One Penn Plaza
    landmark(world, 'Madison Square Garden', 40.75047, -73.99339, 90, 0.5, function (x, z) {
      addRoundTower(world, x, z, 0, 0.062, 0.062, 0.044, 24, cream);
      revolve(world.plain, x, 0.044, z, 0.062, 0.030, 0.012, 24, rgb(0x8d877c));
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        revolve(world.plain, x + Math.cos(a) * 0.060, 0, z + Math.sin(a) * 0.060, 0.002, 0.002, 0.046, 6, rgb(stone));
      }
    });
    landmark(world, 'One Penn Plaza', 40.75093, -73.99264, 38, 0.45, function (x, z) {
      addTower(world, x, z, 0.042, 0.042, 0, 0.229, G, stone);
    });

    // ---- Brookfield Place (the World Financial Center) on the Hudson
    landmark(world, null, 40.7130, -74.0152, 0, 0, function (x, z) {
      const specs = [
        [40.7142, -74.0157, 0.176], [40.7131, -74.0156, 0.197],
        [40.7121, -74.0148, 0.226], [40.7112, -74.0149, 0.176]
      ];
      specs.forEach(function (s, i) {
        const px = X(s[1]), pz = Z(s[0]);
        addTower(world, px, pz, 0.034, 0.034, 0, s[2], 0.35, rgb(GLASS_TONES[0]), { glass: true });
        if (i % 2 === 0) addTower(world, px, pz, 0.024, 0.024, s[2], 0.010, 0.35, stone, { pyramid: 0.014 });
      });
    });

    // ---- 9/11 Memorial pools
    landmark(world, '9/11 Memorial', 40.71155, -74.01340, 0, 0.4, function (x, z) {
      const stoneCol = rgb(0xb3ac9f);
      box(world.plain, x, 0.0004, z, 0.090, 0.0009, 0.090, 0, stoneCol);
      const pools = [
        [40.71167, -74.01390], [40.71146, -74.01301], [40.71170, -74.01285]
      ];
      pools.forEach(function (pl) {
        const px = X(pl[1]), pz = Z(pl[0]);
        box(world.plain, px, 0.0012, pz, 0.013, 0.0008, 0.013, 0, rgb(0x38393a), rgb(0x5b6266));
      });
    });

    // ---- City Hall
    landmark(world, 'City Hall', 40.71279, -74.00618, 45, 0.35, function (x, z) {
      addTower(world, x, z, 0.060, 0.030, 0, 0.015, G, paleStone);
      addTower(world, x, z, 0.026, 0.026, 0.015, 0.014, G, paleStone);
      addRoundTower(world, x, z, 0.029, 0.006, 0.004, 0.016, 8, paleStone);
      revolve(world.plain, x, 0.045, z, 0.002, 0, 0.010, 6, rgb(paleStone));
    });

    // ---- Statue of Liberty (on Liberty Island)
    landmark(world, 'Statue of Liberty', 40.68925, -74.04450, 40, 0.35, function (x, z) {
      // the star fort / pedestal
      addRoundTower(world, x, z, 0, 0.012, 0.011, 0.004, 10, stone);
      addTower(world, x, z, 0.008, 0.008, 0.004, 0.014, 0.78, stone);
      addTower(world, x, z, 0.006, 0.006, 0.018, 0.012, 0.78, paleStone);
      addTower(world, x, z, 0.010, 0.010, 0.030, 0.003, 0.78, paleStone);
      // the statue: robe, torso, head, crown, raised arm and torch, tablet
      addRoundTower(world, x, z, 0.033, 0.0042, 0.0028, 0.019, 8, verdigris);
      addRoundTower(world, x, z, 0.052, 0.0028, 0.0022, 0.008, 8, verdigris);
      lowSphere(world.plain, x, 0.063, z, 0.0023, rgb(verdigris), 3, 6);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        world.plain.tri(x + Math.cos(a) * 0.0022, 0.0645, z + Math.sin(a) * 0.0022,
          x + Math.cos(a + 0.5) * 0.0022, 0.0645, z + Math.sin(a + 0.5) * 0.0022,
          x + Math.cos(a + 0.25) * 0.005, 0.069, z + Math.sin(a + 0.25) * 0.005, rgb(verdigris), Math.cos(a), 0.4, Math.sin(a));
      }
      // raised right arm & torch
      box(world.plain, x + 0.0035, 0.056, z, 0.0012, 0.010, 0.0012, 0, verdigris);
      revolve(world.plain, x + 0.0035, 0.066, z, 0.0010, 0.0016, 0.0022, 6, rgb(verdigris));
      revolve(world.plain, x + 0.0035, 0.0685, z, 0.0010, 0, 0.0026, 6, rgb(0xc9c1b0));
      // tablet in the left arm
      box(world.plain, x - 0.0035, 0.040, z, 0.0010, 0.006, 0.0026, 0.3, verdigris);
    });

    // ---- Ellis Island & Governors Island
    landmark(world, 'Ellis Island', 40.69945, -74.03955, 40, 0.35, function (x, z) {
      addTower(world, x, z, 0.058, 0.040, 0, 0.012, 0.2, brick);
      addRoundTower(world, x, z, 0.012, 0.009, 0.006, 0.010, 10, brick);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + 0.4;
        addTower(world, x + Math.cos(a) * 0.026, z + Math.sin(a) * 0.026, 0.018, 0.012, 0, 0.008, a, brick);
      }
    });
    landmark(world, 'Governors Island', 40.68975, -74.01675, 0, 0, function (x, z) {
      addRoundTower(world, x, z, 0, 0.011, 0.010, 0.005, 12, stone);
      addTower(world, x + 0.018, z + 0.012, 0.010, 0.014, 0, 0.007, 0.3, brick);
    });

    // ---- Yankee Stadium (Bronx)
    landmark(world, 'Yankee Stadium', 40.82965, -73.92618, 0, 0.9, function (x, z) {
      addStadium(world, x, z, 0.105, 0.115, 0.5, 0.030, 0xcbc4b6, 0x9aa68a);
      // the facade and lights
      box(world.plain, x, 0.030, z, 0.020, 0.020, 0.070, 0.5, rgb(0xb9b3a6));
      for (let i = -1; i <= 1; i += 2) {
        box(world.plain, x + i * 0.050, 0.040, z - 0.045, 0.002, 0.030, 0.002, 0, rgb(darkSteel));
        box(world.plain, x + i * 0.050, 0.070, z - 0.045, 0.008, 0.006, 0.003, 0.5, rgb(0xdcd6c9));
      }
    });

    // ---- Citi Field (Queens)
    landmark(world, 'Citi Field', 40.75709, -73.84566, 0, 0.9, function (x, z) {
      addStadium(world, x, z, 0.110, 0.100, -0.35, 0.030, 0xb9a898, 0x9aa68a);
      box(world.plain, x - 0.02, 0, z + 0.05, 0.070, 0.028, 0.030, -0.35, rgb(brick));
      // scoreboard
      box(world.plain, x + 0.025, 0.030, z - 0.035, 0.018, 0.020, 0.004, -0.35, rgb(0x4a4d4c));
    });

    // ---- Barclays Center (Brooklyn)
    landmark(world, 'Barclays Center', 40.68265, -73.97534, 0, 0.55, function (x, z) {
      addRoundTower(world, x, z, 0, 0.060, 0.058, 0.026, 24, brick);
      revolve(world.plain, x, 0.026, z, 0.058, 0.050, 0.004, 24, rgb(0x7c756a));
      // the oculus ring over the plaza
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        const px = x + Math.cos(a) * 0.070, pz = z + Math.sin(a) * 0.070;
        box(world.plain, px, 0, pz, 0.004, 0.004, 0.010, a, rgb(darkSteel));
      }
      box(world.plain, x, 0.026, z, 0.030, 0.004, 0.030, 0, rgb(0x9a9488));
    });

    // ---- Unisphere (Flushing Meadows)
    landmark(world, 'Unisphere', 40.7460, -73.8446, 60, 0.4, function (x, z) {
      lowSphere(world.plain, x, 0.026, z, 0.014, rgb(steel), 5, 9);
      revolve(world.plain, x, 0, z, 0.004, 0.003, 0.012, 8, rgb(stone));
      // the reflecting pool
      for (let i = 0; i < 20; i++) {
        const a0 = i / 20 * Math.PI * 2, a1 = (i + 1) / 20 * Math.PI * 2;
        world.plain.tri(x, 0.0013, z, x + Math.cos(a0) * 0.050, 0.0013, z + Math.sin(a0) * 0.035,
          x + Math.cos(a1) * 0.050, 0.0013, z + Math.sin(a1) * 0.035, rgb(C.water), 0, 1, 0);
      }
    });

    // ---- JFK & LaGuardia airports
    landmark(world, 'JFK Airport', 40.6413, -73.7781, 0, 2.6, function (x, z) {
      const rwy = [
        [[40.6300, -73.7950], [40.6630, -73.7600]],
        [[40.6340, -73.7880], [40.6640, -73.7570]],
        [[40.6280, -73.7770], [40.6570, -73.7420]],
        [[40.6220, -73.7850], [40.6540, -73.7500]]
      ];
      rwy.forEach(function (r) { strip(world, r[0], r[1], 45, 0x7d786d, 0.0016); });
      // terminals
      for (let i = 0; i < 5; i++) {
        box(world.plain, x - 0.012 + i * 0.006, 0, z - 0.004 + (i % 2) * 0.002, 0.005, 0.010, 0.020, 0.2, i % 2 ? rgb(paleStone) : rgb(glassT));
      }
      // control tower
      revolve(world.plain, x + 0.006, 0, z + 0.006, 0.0012, 0.0012, 0.030, 6, rgb(cream));
      revolve(world.plain, x + 0.006, 0.030, z + 0.006, 0.003, 0.003, 0.004, 8, rgb(darkSteel));
    });
    landmark(world, 'LaGuardia Airport', 40.7769, -73.8740, 0, 1.2, function (x, z) {
      strip(world, [40.7680, -73.8850], [40.7860, -73.8620], 45, 0x7d786d, 0.0016);
      strip(world, [40.7820, -73.8860], [40.7710, -73.8610], 45, 0x7d786d, 0.0016);
      box(world.plain, x - 0.012, 0, z - 0.002, 0.020, 0.010, 0.010, 0.4, rgb(paleStone));
      revolve(world.plain, x + 0.004, 0, z + 0.004, 0.0012, 0.0012, 0.028, 6, rgb(cream));
    });

    // ---- the Intrepid, moored in the Hudson
    landmark(world, 'USS Intrepid', 40.7645, -74.0030, 0, 0.45, function (x, z) {
      const hull = rgb(0x8f938f);
      box(world.plain, x, 0.001, z, 0.046, 0.010, 0.230, G, hull);
      box(world.plain, x, 0.011, z, 0.056, 0.0015, 0.240, G, rgb(0x7a766e));
      box(world.plain, x + 0.012, 0.012, z - 0.050, 0.010, 0.018, 0.020, G, hull);
    });

    // ---- bridges (deckY, tower height m)
    addBridge(world, [40.7124, -74.0012], [40.6994, -73.9891], 26, 0.020, 84, 'stone', 'Brooklyn Bridge');
    addBridge(world, [40.7138, -73.9975], [40.6998, -73.9869], 36, 0.022, 102, 'steel', 'Manhattan Bridge');
    addBridge(world, [40.7176, -73.9857], [40.7069, -73.9575], 36, 0.022, 102, 'steel', 'Williamsburg Bridge');
    addBridge(world, [40.7615, -73.9640], [40.7445, -73.9440], 34, 0.022, 107, 'steel', 'Queensboro Bridge');
    addBridge(world, [40.8020, -73.9355], [40.7990, -73.9240], 26, 0.022, 60, 'steel', 'Robert F. Kennedy Bridge');
    addBridge(world, [40.8465, -73.9460], [40.8525, -73.9700], 36, 0.065, 184, 'steel', 'George Washington Bridge');
  }

  // ----------------------------------------------------------------- tiling for frustum culling
  // The city is one static build, cut into fixed 6 km tiles only so three.js can skip the
  // tiles that are off screen (and the phone draws a handful instead of the whole map at once).
  const TILE = 6, TILE_X0 = -14, TILE_Z0 = -40, TILE_NX = 9, TILE_NZ = 11;
  function makeTileMeshes(batch, material, name) {
    const tris = Math.round(batch.n / 3);
    const nx = TILE_NX, nz = TILE_NZ;
    const counts = new Int32Array(nx * nz);
    const tileOf = new Uint16Array(tris);
    const pos = batch.pos, uvOn = !!batch.uv;
    for (let t = 0; t < tris; t++) {
      const i = t * 9;
      const cx = (pos[i] + pos[i + 3] + pos[i + 6]) / 3;
      const cz = (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3;
      let ix = Math.floor((cx - TILE_X0) / TILE);
      let iz = Math.floor((cz - TILE_Z0) / TILE);
      if (ix < 0) ix = 0; else if (ix >= nx) ix = nx - 1;
      if (iz < 0) iz = 0; else if (iz >= nz) iz = nz - 1;
      const k = iz * nx + ix;
      tileOf[t] = k;
      counts[k]++;
    }
    const meshes = [];
    const indexOfTile = new Int32Array(nx * nz).fill(-1);
    for (let k = 0; k < nx * nz; k++) {
      const c = counts[k];
      if (!c) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c * 9), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(c * 9), 3, true));
      if (uvOn) geo.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(c * 6), 2));
      indexOfTile[k] = meshes.length;
      const mesh = new THREE.Mesh(geo, material);
      mesh.matrixAutoUpdate = false;
      mesh.name = name + '-' + k;
      meshes.push(mesh);
    }
    const cursors = new Int32Array(nx * nz);
    const col = batch.col, uv = batch.uv;
    for (let t = 0; t < tris; t++) {
      const k = tileOf[t];
      const mesh = meshes[indexOfTile[k]];
      const g = mesh.geometry;
      const cur = cursors[k]++;
      const src = t * 9, dst = cur * 9;
      const tp = g.attributes.position.array, tc = g.attributes.color.array;
      for (let j = 0; j < 9; j++) { tp[dst + j] = pos[src + j]; tc[dst + j] = col[src + j]; }
      if (uvOn) {
        const tu = g.attributes.uv.array, s6 = t * 6, d6 = cur * 6;
        for (let j = 0; j < 6; j++) tu[d6 + j] = uv[s6 + j];
      }
    }
    for (let i = 0; i < meshes.length; i++) meshes[i].geometry.computeBoundingSphere();
    return meshes;
  }

  // ------------------------------------------- on-demand footprints (the other 94% of NYC)
  // A footprint cell is 1.5 km x 1.5 km. Each cell is fetched from the city's OpenData
  // (5zhs-2jue) with a within_box query only when the view needs it, kept in IndexedDB so a
  // revisit is instant, and built into clay meshes only while it is near the camera (roof
  // silhouettes when far, real walls up close). The 66k boot-time footprints stay as the
  // instant placeholder, so the map is never blank while a cell loads.
  const FP_CELL = 1.5;                          // km
  const FP_X0 = TILE_X0, FP_Z0 = TILE_Z0;       // same origin as the 6 km tiles
  const FP_NX = Math.round(TILE_NX * TILE / FP_CELL);
  const FP_NZ = Math.round(TILE_NZ * TILE / FP_CELL);
  const FP_PAGE = 2000, FP_MAX_PAGES = 4, FP_MAX_CELLS = 16, FP_STORE_MAX = 200;
  let fpDBP = null, fpPuts = 0;
  function fpOpen() {
    if (fpDBP) return fpDBP;
    fpDBP = new Promise(function (resolve) {
      try {
        if (!global.indexedDB) { resolve(null); return; }
        const q = global.indexedDB.open('stickcity-fp', 1);
        q.onupgradeneeded = function () {
          const db = q.result;
          if (!db.objectStoreNames.contains('cells')) db.createObjectStore('cells');
        };
        q.onsuccess = function () { resolve(q.result); };
        q.onerror = function () { resolve(null); };
        q.onblocked = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return fpDBP;
  }
  function fpGet(key) {
    return fpOpen().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          const q = db.transaction('cells', 'readonly').objectStore('cells').get(key);
          q.onsuccess = function () {
            const v = q.result;
            resolve(v && v.f ? v.f : null);
          };
          q.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }
  function fpPrune(db) {
    try {
      const tx = db.transaction('cells', 'readwrite');
      const st = tx.objectStore('cells');
      const all = [];
      const cur = st.openCursor();
      cur.onsuccess = function () {
        const c = cur.result;
        if (c) { all.push({ k: c.key, t: (c.value && c.value.t) || 0 }); c.continue(); return; }
        if (all.length <= FP_STORE_MAX) return;
        all.sort(function (a, b) { return a.t - b.t; });
        for (let i = 0; i < all.length - FP_STORE_MAX; i++) st.delete(all[i].k);
      };
    } catch (e) { /* pruning is optional */ }
  }
  function fpPut(key, val) {
    return fpOpen().then(function (db) {
      if (!db) return;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction('cells', 'readwrite');
          tx.objectStore('cells').put({ t: Date.now(), f: val }, key);
          tx.oncomplete = function () {
            if ((++fpPuts % 30) === 0) fpPrune(db);
            resolve();
          };
          tx.onerror = function () { resolve(); };
        } catch (e) { resolve(); }
      });
    });
  }
  function fpCellBox(ix, iz) {
    const x0 = FP_X0 + ix * FP_CELL, z0 = FP_Z0 + iz * FP_CELL;
    return {
      w: LON0 + x0 / KMLON, e: LON0 + (x0 + FP_CELL) / KMLON,
      n: LAT0 - z0 / KMLAT, s: LAT0 - (z0 + FP_CELL) / KMLAT
    };
  }
  // slim a footprint page down to [height_ft, simplified ring] pairs for the IndexedDB cache
  function fpCompact(features) {
    const out = [];
    for (let i = 0; i < features.length; i++) {
      const f = features[i], g = f && f.the_geom; if (!g) continue;
      const polys = g.type === 'MultiPolygon' ? g.coordinates : (g.type === 'Polygon' ? [g.coordinates] : []);
      const h = parseFloat(f.height_roof) || 0;
      for (let pi = 0; pi < polys.length; pi++) {
        const outer = polys[pi] && polys[pi][0];
        if (!outer || outer.length < 4) continue;
        let ringLL = outer;
        const f0 = ringLL[0], fl = ringLL[ringLL.length - 1];
        if (f0[0] === fl[0] && f0[1] === fl[1]) ringLL = ringLL.slice(0, ringLL.length - 1);
        if (ringLL.length < 3) continue;
        const simp = simplifyRing(ringLL, 0.000012);
        if (simp.length < 3) continue;
        out.push([h, simp]);
      }
    }
    return out;
  }
  async function fpFetchCell(ix, iz) {
    const b = fpCellBox(ix, iz);
    const where = 'within_box(the_geom,' + b.s.toFixed(5) + ',' + b.w.toFixed(5) + ',' + b.n.toFixed(5) + ',' + b.e.toFixed(5) + ')';
    const base = SRC.buildings + '&$where=' + encodeURIComponent(where) +
      '&$order=' + encodeURIComponent('height_roof DESC') + '&$limit=' + FP_PAGE;
    const feats = [];
    for (let p = 0; p < FP_MAX_PAGES; p++) {
      const j = await getJSON(base + '&$offset=' + (p * FP_PAGE));
      if (!j || !j.length) break;
      for (let k = 0; k < j.length; k++) feats.push(j[k]);
      if (j.length < FP_PAGE) break;
    }
    return fpCompact(feats);
  }

  // ------------------------------------------------- terrain: Terrarium PNG tiles (global elevation)
  function lonToTileX(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
  function latToTileY(lat, z) {
    const r = lat * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z));
  }
  async function loadTerrain(minLon, minLat, maxLon, maxLat) {
    const Z = 11;
    const x0 = lonToTileX(minLon, Z), x1 = lonToTileX(maxLon, Z);
    const y0 = latToTileY(maxLat, Z), y1 = latToTileY(minLat, Z);
    const cols = x1 - x0 + 1, rows = y1 - y0 + 1;
    const grid = new Float32Array(cols * rows * 65536);
    const jobs = [];
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        jobs.push((function (tx, ty) {
          return fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + Z + '/' + (x0 + tx) + '/' + (y0 + ty) + '.png')
            .then(function (r) { return r.ok ? r.blob() : null; })
            .then(function (blob) {
              if (!blob) return;
              return new Promise(function (resolve) {
                const img = new Image();
                const url = URL.createObjectURL(blob);
                img.onload = function () {
                  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
                  const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
                  const d = g.getImageData(0, 0, 256, 256).data;
                  const base = (ty * cols + tx) * 65536;
                  for (let i = 0, p = 0; i < 65536; i++, p += 4) {
                    grid[base + i] = d[p] * 256 + d[p + 1] + d[p + 2] / 256 - 32768;
                  }
                  URL.revokeObjectURL(url);
                  resolve();
                };
                img.onerror = function () { URL.revokeObjectURL(url); resolve(); };
                img.src = url;
              });
            })
            .catch(function () {});
        })(tx, ty));
      }
    }
    await Promise.all(jobs);
    return {
      z: Z, x0: x0, y0: y0, cols: cols, rows: rows, grid: grid,
      at: function (lon, lat) {
        const fx = (lon + 180) / 360 * Math.pow(2, Z) - x0;
        const rr = lat * Math.PI / 180;
        const fy = (1 - Math.log(Math.tan(rr) + 1 / Math.cos(rr)) / Math.PI) / 2 * Math.pow(2, Z) - y0;
        if (fx < 0 || fy < 0 || fx >= cols || fy >= rows) return 0;
        const ix = Math.floor(fx), iy = Math.floor(fy);
        const tx = Math.min(cols - 1, ix), ty = Math.min(rows - 1, iy);
        const px = Math.min(255, Math.floor((fx - ix) * 256)), py = Math.min(255, Math.floor((fy - iy) * 256));
        const v = grid[(ty * cols + tx) * 65536 + py * 256 + px];
        return isFinite(v) ? v : 0;
      }
    };
  }

  // real hills: a height-celled clay mesh over the flat land slab where the ground rises
  function addHills(world) {
    if (!world.terrain) return 0;
    const step = 0.25; // km (~250 m cells: 1 unit = 1 km)
    const x0 = X(-74.27), x1 = X(-73.69), z0 = Z(40.99), z1 = Z(40.49);
    const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
    const H = new Float32Array((nx + 1) * (nz + 1));
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) H[j * (nx + 1) + i] = world.hAt(x0 + i * step, z0 + j * step);
    }
    const rings = world.landRings || [];
    function onLand(x, z) {
      for (let k = 0; k < rings.length; k++) {
        const b = rings[k].bb;
        if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
        if (pointInRing(x, z, rings[k].ring)) return true;
      }
      return false;
    }
    function parkAt(x, z) {
      for (let k = 0; k < world.parkRings.length; k++) {
        const pk = world.parkRings[k];
        if (pk.bb && (x < pk.bb[0] || x > pk.bb[2] || z < pk.bb[1] || z > pk.bb[3])) continue;
        if (pointInRing(x, z, pk.ring)) return true;
      }
      return false;
    }
    const drawn = new Uint8Array(nx * nz);
    let cells = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const h00 = H[j * (nx + 1) + i], h10 = H[j * (nx + 1) + i + 1];
        const h01 = H[(j + 1) * (nx + 1) + i], h11 = H[(j + 1) * (nx + 1) + i + 1];
        if (Math.max(h00, h10, h01, h11) < 0.004) continue;
        const cx = x0 + (i + 0.5) * step, cz = z0 + (j + 0.5) * step;
        if (!onLand(cx, cz)) continue;
        drawn[j * nx + i] = 1;
        cells++;
      }
    }
    const landCol = rgb(C.land), parkCol = rgb(C.park), edge = rgb(C.landEdge);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        if (!drawn[j * nx + i]) continue;
        const ax = x0 + i * step, az = z0 + j * step, bx = ax + step, bz = az + step;
        const h00 = H[j * (nx + 1) + i], h10 = H[j * (nx + 1) + i + 1];
        const h01 = H[(j + 1) * (nx + 1) + i], h11 = H[(j + 1) * (nx + 1) + i + 1];
        const col = parkAt(ax + step / 2, az + step / 2) ? parkCol : landCol;
        world.plain.tri(ax, h00, az, ax, h01, bz, bx, h11, bz, col, 0, 1, 0);
        world.plain.tri(ax, h00, az, bx, h11, bz, bx, h10, az, col, 0, 1, 0);
        // skirts where the hill drops to the flat city / water
        if (j === 0 || !drawn[(j - 1) * nx + i]) world.plain.quad([ax, h00, az], [bx, h10, az], [bx, -0.001, az], [ax, -0.001, az], edge, 0, 0, -1);
        if (j === nz - 1 || !drawn[(j + 1) * nx + i]) world.plain.quad([ax, h01, bz], [bx, h11, bz], [bx, -0.001, bz], [ax, -0.001, bz], edge, 0, 0, 1);
        if (i === 0 || !drawn[j * nx + i - 1]) world.plain.quad([ax, h00, az], [ax, h01, bz], [ax, -0.001, bz], [ax, -0.001, az], edge, -1, 0, 0);
        if (i === nx - 1 || !drawn[j * nx + i + 1]) world.plain.quad([bx, h10, az], [bx, h11, bz], [bx, -0.001, bz], [bx, -0.001, az], edge, 1, 0, 0);
      }
    }
    return cells;
  }

  // Yonkers real footprints from OpenStreetMap (Overpass, dresel North America mirror)
  const YONKERS_OSM_BOXES = [
    '40.885,-73.945,40.922,-73.915', '40.885,-73.915,40.922,-73.885', '40.885,-73.885,40.922,-73.855',
    '40.922,-73.945,40.960,-73.915', '40.922,-73.915,40.960,-73.885', '40.922,-73.885,40.960,-73.855',
    '40.960,-73.945,40.995,-73.915', '40.960,-73.915,40.995,-73.885', '40.960,-73.885,40.995,-73.855'
  ];
  async function loadYonkersBuildings(report) {
    const boxes = YONKERS_OSM_BOXES;
    const out = [];
    let done = 0;
    const CONC = 4;
    let qi = 0;
    async function worker() {
      while (qi < boxes.length) {
        const box = boxes[qi++];
        const q = '[out:json][timeout:18];way["building"](' + box + ');out geom;';
        let j = null;
        for (let attempt = 0; attempt < 2 && !j; attempt++) {
          try {
            const r = await fetch('https://ovp.dresel.systems/api-na/interpreter?data=' + encodeURIComponent(q));
            if (r.ok) j = await r.json();
          } catch (e) { /* retry once */ }
          if (!j) await new Promise(function (res) { setTimeout(res, 900); });
        }
        if (j && j.elements) {
          j.elements.forEach(function (e) {
            if (!e.geometry || e.geometry.length < 4) return;
            out.push(e);
          });
        }
        done++;
        if (report) report('yonkers', done / boxes.length);
      }
    }
    const ws = [];
    for (let i = 0; i < CONC; i++) ws.push(worker());
    await Promise.all(ws);
    return out;
  }
  function addOsmBuildings(world, elements) {
    if (!elements || !elements.length) return 0;
    let built = 0;
    const seen = new Set();
    const yRings = world.yonkersRings || [];
    elements.forEach(function (e) {
      const pts = e.geometry.map(function (p) { return [p.lon, p.lat]; });
      if (pts.length < 4) return;
      const f0 = pts[0], fl = pts[pts.length - 1];
      if (f0[0] === fl[0] && f0[1] === fl[1]) pts.pop();
      if (pts.length < 3) return;
      const simp = simplifyRing(pts, 0.0000065);
      if (simp.length < 3) return;
      const area = ringAreaM2(simp);
      if (area < 28) return;
      const ring = simp.map(function (p) { return [X(p[0]), Z(p[1])]; });
      let cx = 0, cz = 0;
      ring.forEach(function (p) { cx += p[0]; cz += p[1]; });
      cx /= ring.length; cz /= ring.length;
      let inY = yRings.length === 0;
      for (let k = 0; k < yRings.length && !inY; k++) if (pointInRing(cx, cz, yRings[k])) inY = true;
      if (!inY) return;
      const key = Math.round(cx * 1200) + '_' + Math.round(cz * 1200);
      if (seen.has(key)) return;
      seen.add(key);
      const tg = e.tags || {};
      let hm = 0;
      if (tg.height) hm = parseFloat(tg.height) || 0;
      else if (tg['building:levels']) hm = (parseFloat(tg['building:levels']) || 0) * 3.2;
      if (!hm || hm < 2.5) hm = 5.5 + Math.min(14, Math.sqrt(area) * 0.12);
      if (hm > 120) hm = 120;
      const b = { ring: ring, area: area, h: hm * 0.001, cx: cx, cz: cz, house: area < 420 && hm < 16 };
      try {
        if (b.house) {
          // the green yard around every real house (grass, like the satellite view)
          const gr = Math.sqrt(area) * 0.00115, gy = world.hAt(cx, cz) + 0.0006;
          world.plain.quad([cx - gr, gy, cz - gr], [cx - gr, gy, cz + gr], [cx + gr, gy, cz + gr], [cx + gr, gy, cz - gr], rgb(C.park), 0, 1, 0);
          // street-level dressing from the Street View reference
          const rg = world.rng, ang0 = rg() * Math.PI * 2, dxx = Math.cos(ang0), dzz = Math.sin(ang0);
          if (rg() < 0.55) box(world.detail, cx + (rg() - 0.5) * gr, gy + b.h, cz + (rg() - 0.5) * gr, 0.00045, 0.0011, 0.00045, 0, rgb(0xa67f6d)); // chimney
          box(world.detail, cx + dxx * gr * 0.78, gy, cz + dzz * gr * 0.78, 0.0022, 0.0008, 0.0012, ang0, rgb(0x9d9689)); // porch step
          box(world.detail, cx - dxx * gr * 0.95, gy, cz - dzz * gr * 0.95, 0.0012, 0.0010, Math.max(0.004, gr * 1.3), ang0, rgb(C.treeLeaf)); // hedge
          if (rg() < 0.5) box(world.detail, cx + Math.cos(ang0 + 1.57) * gr, gy, cz + Math.sin(ang0 + 1.57) * gr, gr * 1.8, 0.0009, 0.00018, ang0 + 1.57, rgb(0xd8d2c4)); // picket fence
          if (rg() < 0.4) box(world.detail, cx + dxx * gr * 1.1, gy, cz + dzz * gr * 1.1, 0.0018, 0.00035, gr * 1.1, ang0, rgb(0xb9b3a6)); // driveway
          if (rg() < 0.55) box(world.detail, cx + dxx * gr * 0.24, gy + b.h * 0.62, cz + dzz * gr * 0.24, 0.0006, 0.0004, 0.0005, ang0, rgb(0xd8d2c4)); // window AC unit
          if (rg() < 0.4) {
            const wx = cx - dxx * gr * 1.2, wz = cz - dzz * gr * 1.2, wy = gy + 0.0007;
            box(world.detail, wx, gy, wz, gr * 1.8, 0.0007, 0.00028, ang0 + 1.57, rgb(0x9b9487)); // stone retaining wall
            for (let si = -1; si <= 1; si += 2) world.plain.quad([wx + dxx * si * gr * 0.9 - dxx * 0.0003, wy, wz + dzz * si * gr * 0.9 - dzz * 0.0003], [wx + dxx * si * gr * 0.9 + dxx * 0.0003, wy, wz + dzz * si * gr * 0.9 + dzz * 0.0003], [wx + dxx * si * gr * 0.9 + dxx * 0.0003, wy, wz + dzz * si * gr * 0.9 - dzz * 0.0003], [wx + dxx * si * gr * 0.9 - dxx * 0.0003, wy, wz + dzz * si * gr * 0.9 + dzz * 0.0003], rgb(0x9b9487), 0, 1, 0);
          }
        }
        buildOneBuilding(world, b, false);
        built++;
        if (b.house && world.rng() < 0.5) {
          const ang = world.rng() * Math.PI * 2, dd = 0.010 + world.rng() * 0.012;
          treeAt(world, cx + Math.cos(ang) * dd, cz + Math.sin(ang) * dd, world.rng);
        }
      } catch (err) { /* skip a bad footprint */ }
    });
    return built;
  }

  // fill the gaps: rows of clay houses along the outer-borough streets where the real footprint data is thin
  function addStreetFill(world, streets) {
    const rng = world.rng;
    const list = [];
    let total = 0;
    for (let i = 0; i < streets.length; i++) {
      const s = streets[i];
      if (s.w > 0.02) continue;
      const xs = new Float32Array(s.pts.length * 2);
      let len = 0;
      for (let k = 0; k < s.pts.length; k++) {
        const x = X(s.pts[k][0]), z = Z(s.pts[k][1]);
        xs[k * 2] = x; xs[k * 2 + 1] = z;
        if (k > 0) len += Math.hypot(x - xs[(k - 1) * 2], z - xs[(k - 1) * 2 + 1]);
      }
      if (len < 0.012) continue;
      list.push({ xs: xs, w: s.w, len: len });
      total += len;
    }
    const TARGET = 42000;
    const spacing = Math.max(0.02, total / TARGET);
    let acc = 0, next = spacing * 0.5, placed = 0;
    const boxes = YONKERS_OSM_BOXES.map(function (b) { return b.split(',').map(Number); });
    for (let i = 0; i < list.length; i++) {
      const st = list[i], xs = st.xs;
      for (let k = 1; k < xs.length / 2; k++) {
        const x0 = xs[(k - 1) * 2], z0 = xs[(k - 1) * 2 + 1];
        const x1 = xs[k * 2], z1 = xs[k * 2 + 1];
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 1e-6) continue;
        while (next <= acc + l) {
          const t = (next - acc) / l;
          const ux = dx / l, uz = dz / l;
          const side = rng() < 0.5 ? 1 : -1;
          const off = st.w / 2 + 0.007 + rng() * 0.004;
          const hx = x0 + dx * t - uz * off * side, hz = z0 + dz * t + ux * off * side;
          const hlon = LON0 + hx / KMLON, hlat = LAT0 - hz / KMLAT;
          const inManh = hlon > -74.03 && hlon < -73.90 && hlat > 40.695 && hlat < 40.885;
          let skip = inManh;
          if (!skip) {
            for (let bi = 0; bi < boxes.length; bi++) {
              const bb = boxes[bi];
              if (hlat >= bb[0] && hlat <= bb[2] && hlon >= bb[1] && hlon <= bb[3]) { skip = true; break; }
            }
          }
          if (!skip) {
            for (let ci = 0; ci < world.keepOut.length; ci++) {
              const ko = world.keepOut[ci], ddx = hx - ko.x, ddz = hz - ko.z;
              if (ddx * ddx + ddz * ddz < ko.r * ko.r) { skip = true; break; }
            }
          }
          if (!skip) {
            const w = 0.008 + rng() * 0.007, d = 0.007 + rng() * 0.005;
            const h = rng() < 0.12 ? 0.010 + rng() * 0.008 : 0.005 + rng() * 0.004;
            const tone = mul(rgb(WALL_TONES[Math.floor(rng() * WALL_TONES.length)]), 0.92 + rng() * 0.12);
            const hy0 = world.hAt(hx, hz);
            addTower(world, hx, hz, w, d, hy0, h, Math.atan2(uz, ux), tone);
            if (rng() < 0.5) {
              const gy = hy0 + 0.0004;
              world.plain.quad([hx - 0.010, gy, hz - 0.010], [hx - 0.010, gy, hz + 0.010], [hx + 0.010, gy, hz + 0.010], [hx + 0.010, gy, hz - 0.010], rgb(C.park), 0, 1, 0);
              box(world.detail, hx - ux * 0.014, hy0, hz - uz * 0.014, 0.004, 0.001, 0.011, Math.atan2(uz, ux), rgb(C.treeLeaf));
            }
            placed++;
          }
          next += spacing;
        }
        acc += l;
      }
    }
    return placed;
  }

  // street life from the Street View reference: parked cars, utility poles and overhead wires
  function addStreetLife(world, streets) {
    const rng = world.rng;
    const carCols = [0x6c7075, 0x8d99a6, 0x7c5f52, 0x9aa0a0, 0x4f5458, 0xb9b3a6];
    const poleCol = rgb(0x6f6355);
    let cars = 0, poles = 0;
    for (let i = 0; i < streets.length; i++) {
      const s = streets[i];
      if (s.w > 0.016 || s.pts.length < 2) continue;
      for (let k = 1; k < s.pts.length; k++) {
        const a = s.pts[k - 1], b = s.pts[k];
        const x0 = X(a[0]), z0 = Z(a[1]), x1 = X(b[0]), z1 = Z(b[1]);
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 0.02) continue;
        const ux = dx / l, uz = dz / l;
        const yaw = Math.atan2(ux, uz);
        if (rng() < l / 0.045 * 0.9) {
          const t = 0.15 + rng() * 0.7;
          const side = rng() < 0.5 ? 1 : -1;
          const off = s.w / 2 - 0.0012;
          const cx = x0 + dx * t - uz * off * side, cz = z0 + dz * t + ux * off * side;
          const cy = world.hAt(cx, cz) + 0.0001;
          const col = rgb(carCols[Math.floor(rng() * carCols.length)]);
          box(world.detail, cx, cy, cz, 0.0018, 0.0012, 0.0044, yaw, col, col);
          box(world.detail, cx, cy + 0.0012, cz, 0.0016, 0.0006, 0.0023, yaw, mul(col, 0.8), mul(col, 0.92));
          cars++;
        }
        if (rng() < l / 0.22) {
          // the yellow school bus parked up the hill (Street View reference)
          const t = 0.2 + rng() * 0.6, side = rng() < 0.5 ? 1 : -1;
          const off = s.w / 2 - 0.0014;
          const bx = x0 + dx * t - uz * off * side, bz = z0 + dz * t + ux * off * side;
          const by = world.hAt(bx, bz) + 0.0001;
          const yel = rgb(0xd9b24a), dk = rgb(0x3a3833);
          box(world.detail, bx, by, bz, 0.0024, 0.0020, 0.0085, yaw, yel, yel);
          box(world.detail, bx, by + 0.0009, bz, 0.00252, 0.0003, 0.0083, yaw, dk, yel);
        }
        if (rng() < l / 0.035) {
          const t = 0.3 + rng() * 0.4;
          const side = rng() < 0.5 ? 1 : -1;
          const off = s.w / 2 + 0.0018;
          const px = x0 + dx * t - uz * off * side, pz = z0 + dz * t + ux * off * side;
          const py = world.hAt(px, pz);
          box(world.detail, px, py, pz, 0.00022, 0.0075, 0.00022, 0, poleCol);
          box(world.detail, px, py + 0.0068, pz, 0.0012, 0.00014, 0.00014, yaw + 0.6, poleCol);
          box(world.detail, px, py + 0.0052, pz, 0.00045, 0.0006, 0.00035, yaw, rgb(0x8f938f)); // transformer drum
          box(world.detail, px + ux * 0.0006, py + 0.0062, pz + uz * 0.0006, 0.0007, 0.00007, 0.00007, yaw, rgb(0x8f938f)); // streetlight arm
          box(world.detail, px + ux * 0.0012, py + 0.0059, pz + uz * 0.0012, 0.0003, 0.00012, 0.00016, yaw, rgb(0xd9d4c4)); // lamp head
          world.line.seg(px, py + 0.0072, pz, px + ux * 0.035, py + 0.0060, pz + uz * 0.035);
          world.line.seg(px, py + 0.0066, pz, px + ux * 0.035, py + 0.0054, pz + uz * 0.035);
          const off2 = s.w + 0.004;
          const qx = px - uz * off2 * side, qz = pz + ux * off2 * side;
          world.line.seg(px, py + 0.0064, pz, qx, world.hAt(qx, qz) + 0.0064, qz);
          poles++;
        }
      }
    }
    return { cars: cars, poles: poles };
  }

  // ----------------------------------------------------------------- build everything
  async function buildCity(opts) {
    opts = opts || {};
    const report = opts.onProgress || function () {};
    const world = {
      plain: new Batch(true), detail: new Batch(true), roof: new Batch(true),
      line: new LineBuf(), hotspots: [], keepOut: [], parkRings: [], rng: makeRng(0x5eed1234)
    };
    report('shorelines', 0.05);
    const land = await loadLand();
    // the harbour water
    world.plain.quad([-260, -0.018, 260], [260, -0.018, 260], [260, -0.018, -260], [-260, -0.018, -260], rgb(C.water), 0, 1, 0);
    const yonkersRings = [];
    world.landRings = [];
    land.forEach(function (l) {
      addLandRing(world.plain, l.ring, 0, -0.018, rgb(C.land), rgb(C.landEdge));
      const ring = l.ring.map(function (p) { return [X(p[0]), Z(p[1])]; });
      if (l.name === 'Yonkers') yonkersRings.push(ring);
      let a = 1e9, c = -1e9, b = 1e9, d = -1e9;
      ring.forEach(function (p) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; });
      world.landRings.push({ ring: ring, bb: [a, b, c, d] });
    });
    world.yonkersRings = yonkersRings;
    report('shorelines', 1);
    // real terrain: Terrarium elevation tiles, heights in km
    let terrain = null;
    try { terrain = await loadTerrain(-74.27, 40.49, -73.69, 40.99); } catch (e) { terrain = null; }
    world.terrain = terrain;
    world.hAt = function (x, z) {
      if (!terrain) return 0;
      const e = terrain.at(LON0 + x / KMLON, LAT0 - z / KMLAT);
      if (!(e > 1.5)) return 0;
      let h = e * 0.001;
      if (h > 0.12) h = 0.12;
      return h;
    };
    addParks(world);
    const hillCells = addHills(world);
    addLandmarks(world);
    report('parks', 1);
    const trees = addTrees(world);
    report('trees', 1);
    // streets, Yonkers and the building footprints all load together
    let sFrac = 0, bFrac = 0;
    function sub(k, f) {
      if (k === 'streets') sFrac = f;
      else if (k === 'buildings') bFrac = f;
      report('loading', (sFrac + bFrac) / 2);
    }
    const streetsP = loadStreets(sub).catch(function (e) { world.error = 'streets: ' + (e && e.message ? e.message : e); return []; });
    const yonkersP = loadYonkersStreets().catch(function () { return []; });
    const pagesP = loadBuildings(sub).catch(function (e) {
      world.error = (world.error ? world.error + ' · ' : '') + 'buildings: ' + (e && e.message ? e.message : e);
      return [];
    });
    const yOsmP = loadYonkersBuildings().catch(function () { return []; });
    const loaded = await Promise.all([streetsP, yonkersP, pagesP, yOsmP]);
    const streets = loaded[0], pages = loaded[2];
    let yStreets = loaded[1];
    const yOsm = loaded[3] || [];
    // keep only the TIGER streets that actually run through Yonkers (the bbox spills into its neighbours)
    if (yonkersRings.length && yStreets.length) {
      yStreets = yStreets.filter(function (s) {
        const mid = s.pts[Math.floor(s.pts.length / 2)];
        const x = X(mid[0]), z = Z(mid[1]);
        for (let k = 0; k < yonkersRings.length; k++) if (pointInRing(x, z, yonkersRings[k])) return true;
        return false;
      });
    }
    const st = addStreets(world, streets.concat(yStreets));
    let yHouses = 0, yReal = 0;
    try { yReal = addOsmBuildings(world, yOsm); } catch (e) { yReal = 0; }
    if (yReal < 200) yHouses = addYonkersHouses(world, yStreets);
    else yHouses = addYonkersHouses(world, yStreets);
    let streetFill = 0;
    try { streetFill = addStreetFill(world, streets); } catch (e) { streetFill = 0; }
    try { addStreetLife(world, streets.concat(yStreets)); } catch (e) { /* street life optional */ }
    report('hydrants', 1);
    let bInfo = { built: 0, hollow: 0 };
    try {
      bInfo = addBuildings(world, pages);
      if (pages.failures && pages.failures.length) world.error = (world.error ? world.error + ' · ' : '') + 'building pages failed: ' + pages.failures.length + '/' + pages.requested;
    } catch (e) {
      world.error = (world.error ? world.error + ' · ' : '') + 'buildings: ' + (e && e.message ? e.message : e);
    }
    report('meshes', 0.2);
    const cityTex = makeFacadeTexture();
    const cityMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: cityTex });
    const lineMat = new THREE.LineBasicMaterial({ color: C.line });
    const root = new THREE.Group();
    root.name = 'New York City';
    root.matrixAutoUpdate = false;
    // one static city split into fixed 6 km tiles so three.js culls off-screen ones
    const tiles = makeTileMeshes(world.plain, cityMat, 'city');
    world.plain.pos = null; world.plain.col = null; world.plain.uv = null;
    // doors, stoops, hydrants, trees, water tanks and interiors: only drawn up close
    const detail = makeTileMeshes(world.detail, cityMat, 'detail');
    world.detail.pos = null; world.detail.col = null; world.detail.uv = null;
    const roofs = new THREE.Mesh(world.roof.geometry(), cityMat); roofs.frustumCulled = false; roofs.name = 'cutaway-roofs';
    const lines = new THREE.LineSegments(world.line.geometry(), lineMat); lines.frustumCulled = false; lines.name = 'streets';
    roofs.matrixAutoUpdate = false; lines.matrixAutoUpdate = false;
    tiles.forEach(function (m) { root.add(m); });
    detail.forEach(function (m) { root.add(m); });
    root.add(roofs, lines);
    // ------------------------------------------- stream the rest of the footprints on demand
    const streamGroup = new THREE.Group();
    streamGroup.name = 'streamed-footprints';
    root.add(streamGroup);
    const cells = new Map();
    const wanted = new Set();
    const queued = new Set();
    const failedAt = new Map();
    const jobs = [];
    let jobsBusy = 0, cutawayNow = false, streamLast = '';
    let streamCenter = { x: 0, z: 0, r: 0, nearR: 0 };

    function cellDist(ix, iz, x, z) {
      const ax = FP_X0 + ix * FP_CELL, az = FP_Z0 + iz * FP_CELL;
      const dx = Math.max(ax - x, 0, x - (ax + FP_CELL));
      const dz = Math.max(az - z, 0, z - (az + FP_CELL));
      return Math.hypot(dx, dz);
    }
    function cellMesh(batch, name) {
      if (!batch.n) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(batch.pos.slice(0, batch.n * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(batch.col.slice(0, batch.n * 3), 3, true));
      if (batch.uvOn) g.setAttribute('uv', new THREE.BufferAttribute(batch.uv.slice(0, batch.n * 2), 2));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, cityMat);
      m.matrixAutoUpdate = false;
      m.name = name;
      return m;
    }
    function buildCell(ix, iz, items, near) {
      const w2 = {
        plain: new Batch(true), detail: new Batch(true), roof: new Batch(true),
        hAt: world.hAt, keepOut: world.keepOut, rng: makeRng(hashStr('cell:' + ix + '_' + iz))
      };
      const raw = [];
      const seen = new Set();
      const staticKeys = world.staticKeys || new Set();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const simp = it && it[1];
        if (!simp || simp.length < 3) continue;
        const area = ringAreaM2(simp);
        if (area < 30) continue;
        let clon = 0, clat = 0;
        for (let si = 0; si < simp.length; si++) { clon += simp[si][0]; clat += simp[si][1]; }
        clon /= simp.length; clat /= simp.length;
        if (clat < 40.612 && clon > -73.945) continue; // no Rockaways
        if (clon < -74.04 && clat < 40.65) continue;   // no Staten Island
        const ring = simp.map(function (p) { return [X(p[0]), Z(p[1])]; });
        let bx = 0, bz = 0;
        ring.forEach(function (p) { bx += p[0]; bz += p[1]; });
        bx /= ring.length; bz /= ring.length;
        // every footprint belongs to the cell its centre falls in, so tiles never double-build
        const oix = Math.floor((bx - FP_X0) / FP_CELL), oiz = Math.floor((bz - FP_Z0) / FP_CELL);
        if (oix !== ix || oiz !== iz) continue;
        const key = Math.round(bx * 1200) + '_' + Math.round(bz * 1200);
        if (seen.has(key) || staticKeys.has(key)) continue; // already in the boot-time mesh
        let skip = false;
        for (let k = 0; k < world.keepOut.length; k++) {
          const ko = world.keepOut[k]; const dx = bx - ko.x, dz = bz - ko.z;
          if (dx * dx + dz * dz < ko.r * ko.r) { skip = true; break; }
        }
        if (skip) continue;
        seen.add(key);
        let hm = (it[0] || 0) * 0.3048;
        if (!hm || hm < 3) hm = 6 + Math.min(40, Math.sqrt(area) * 0.25);
        hm = Math.min(hm, 300);
        raw.push({ ring: ring, area: area, h: hm * 0.001, cx: bx, cz: bz });
      }
      const hollowSet = new Set();
      if (near) {
        const order = raw.slice().sort(function (a, b) {
          return b.h * Math.sqrt(b.area) - a.h * Math.sqrt(a.area);
        });
        const chosen = [];
        for (let i = 0; i < order.length && chosen.length < 8; i++) {
          const b = order[i];
          if (b.h < 0.026 || b.area < 300) continue;
          let ok = true;
          for (let k = 0; k < chosen.length; k++) {
            const dx = b.cx - chosen[k].cx, dz = b.cz - chosen[k].cz;
            if (dx * dx + dz * dz < 0.0009) { ok = false; break; }
          }
          if (!ok) continue;
          chosen.push(b);
          hollowSet.add(b);
        }
      }
      let hollowBuilt = 0;
      for (let i = 0; i < raw.length; i++) {
        const b = raw[i];
        try {
          if (!near) {
            // far tiles: roof silhouettes only, cheap on the phone
            const seed = hashStr(Math.round(b.cx * 10000) + ',' + Math.round(b.cz * 10000));
            const rng = makeRng(seed);
            const color = mul(rgb(WALL_TONES[seed % WALL_TONES.length]), 0.93 + rng() * 0.14);
            const roofColor = mul(color, 0.72);
            const h0 = world.hAt(b.cx, b.cz);
            const faces = ringToShape(b.ring);
            for (let f = 0; f < faces.length; f++) {
              const a = b.ring[faces[f][0]], bb = b.ring[faces[f][1]], c = b.ring[faces[f][2]];
              w2.plain.tri(a[0], h0 + b.h, a[1], bb[0], h0 + b.h, bb[1], c[0], h0 + b.h, c[1], roofColor, 0, 1, 0);
            }
          } else {
            const hollow = hollowSet.has(b);
            buildOneBuilding(w2, b, hollow);
            if (hollow) hollowBuilt++;
          }
        } catch (e) { /* one bad footprint must not stop the tile */ }
      }
      const main = cellMesh(w2.plain, 'fp-' + ix + '-' + iz);
      const det = near ? cellMesh(w2.detail, 'fp-detail-' + ix + '-' + iz) : null;
      const rf = near ? cellMesh(w2.roof, 'fp-roof-' + ix + '-' + iz) : null;
      if (det) det.visible = false;
      if (rf) rf.visible = !cutawayNow;
      const group = new THREE.Group();
      group.name = 'fp-cell-' + ix + '-' + iz;
      if (main) group.add(main);
      if (det) group.add(det);
      if (rf) group.add(rf);
      const tris = Math.round((w2.plain.n + w2.detail.n + w2.roof.n) / 3);
      [w2.plain, w2.detail, w2.roof].forEach(function (b) { b.pos = null; b.col = null; b.uv = null; });
      return {
        group: group, tris: tris, buildings: raw.length, hollow: hollowBuilt,
        detail: det ? [det] : [], roof: rf,
        meshes: (main ? [main] : []).concat(det ? [det] : [], rf ? [rf] : [])
      };
    }
    function disposeCell(c) {
      if (!c) return;
      if (c.group && c.group.parent) c.group.parent.remove(c.group);
      c.meshes.forEach(function (m) { if (m.geometry) m.geometry.dispose(); });
    }
    function streamInfo() {
      let built = 0, loaded = 0, tris = 0;
      cells.forEach(function (c) {
        if (c.meshes.length) { loaded++; built += c.buildings || 0; tris += c.tris || 0; }
      });
      return { cells: loaded, buildings: built, queued: jobs.length + jobsBusy, tris: tris };
    }
    function emitStream() { if (opts.onStream) opts.onStream(streamInfo()); }
    function queueCell(ix, iz, key) {
      if (!key) return;
      if (queued.has(key)) return;
      const c = cells.get(key);
      const f = failedAt.get(key);
      if (f && Date.now() - f < 15000) return;
      queued.add(key);
      jobs.push({ ix: ix, iz: iz, key: key, had: !!c });
      pumpJobs();
    }
    function pumpJobs() {
      while (jobsBusy < 2 && jobs.length) {
        const job = jobs.shift();
        if (!wanted.has(job.key)) { queued.delete(job.key); continue; }
        jobsBusy++;
        (function (j) {
          function fin() { jobsBusy--; queued.delete(j.key); pumpJobs(); }
          loadCell(j).then(fin, fin);
        })(job);
      }
    }
    async function loadCell(job) {
      const key = job.key;
      let items = null;
      try { items = await fpGet(key); } catch (e) { items = null; }
      if (!items) {
        try {
          items = await fpFetchCell(job.ix, job.iz);
          failedAt.delete(key);
        } catch (e) {
          failedAt.set(key, Date.now());
          setTimeout(function () {
            failedAt.delete(key);
            if (wanted.has(key) && !cells.has(key)) queueCell(job.ix, job.iz, key);
          }, 16000);
          return;
        }
        await fpPut(key, items);
      }
      if (!wanted.has(key)) return;
      const near = streamCenter.nearR > 0 && cellDist(job.ix, job.iz, streamCenter.x, streamCenter.z) <= streamCenter.nearR;
      const old = cells.get(key);
      if (old && old.near === near) return;
      if (old) disposeCell(old);
      const built = buildCell(job.ix, job.iz, items, near);
      const rec = {
        ix: job.ix, iz: job.iz, near: near, group: built.group,
        meshes: built.meshes, detail: built.detail, roof: built.roof,
        tris: built.tris, buildings: built.buildings
      };
      cells.set(key, rec);
      if (built.meshes.length) streamGroup.add(built.group);
      emitStream();
    }
    function scheduleStream(x, z, dist) {
      if (typeof x !== 'number' || typeof z !== 'number') return false;
      if (typeof dist !== 'number' || !(dist > 0.01)) dist = 1;
      const r = Math.max(0.8, Math.min(9, dist * 1.2));
      const nearR = dist < 8 ? Math.max(1.2, Math.min(2.5, dist * 0.8)) : 0;
      const sig = Math.round(x * 2) + ',' + Math.round(z * 2) + ',' + Math.round(r * 2) + ',' + Math.round(nearR * 2);
      if (sig === streamLast) return false;
      streamLast = sig;
      streamCenter = { x: x, z: z, r: r, nearR: nearR };
      const list = [];
      const ix0 = Math.max(0, Math.floor((x - r - FP_X0) / FP_CELL));
      const ix1 = Math.min(FP_NX - 1, Math.floor((x + r - FP_X0) / FP_CELL));
      const iz0 = Math.max(0, Math.floor((z - r - FP_Z0) / FP_CELL));
      const iz1 = Math.min(FP_NZ - 1, Math.floor((z + r - FP_Z0) / FP_CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const d = cellDist(ix, iz, x, z);
          if (d > r) continue;
          list.push({ ix: ix, iz: iz, d: d });
        }
      }
      list.sort(function (a, b) { return a.d - b.d; });
      if (list.length > FP_MAX_CELLS) list.length = FP_MAX_CELLS;
      wanted.clear();
      for (let i = 0; i < list.length; i++) {
        const key = list[i].ix + '_' + list[i].iz;
        wanted.add(key);
        const near = nearR > 0 && list[i].d <= nearR;
        const c = cells.get(key);
        if (!c || c.near !== near) queueCell(list[i].ix, list[i].iz, key);
      }
      // drop cells that left the view: keeps the phone's memory flat
      let dropped = false;
      cells.forEach(function (c, k) {
        if (!wanted.has(k)) { disposeCell(c); cells.delete(k); dropped = true; }
      });
      if (dropped) emitStream();
      return true;
    }
    const tris = Math.round((world.plain.n + world.detail.n + world.roof.n) / 3);
    const stats = {
      tris: tris, buildings: bInfo.built, hollow: bInfo.hollow, trees: trees,
      hydrants: st.hydrants, streets: streets.length + yStreets.length,
      roadKm: Math.round(st.length), hotspots: world.hotspots.length, land: land.length,
      yonkersHouses: yHouses, tiles: tiles.length, detailTiles: detail.length,
      error: world.error || ''
    };
    report('meshes', 1);
    return {
      root: root, meshes: { city: tiles, detail: detail, roofs: roofs, lines: lines },
      materials: { city: cityMat, line: lineMat },
      textures: [cityTex], hotspots: world.hotspots, stats: stats,
      heightAt: function (x, z) { return world.hAt ? world.hAt(x, z) : 0; },
      bErr: world.bErr || '',
      setCutaway: function (on) {
        cutawayNow = !!on;
        roofs.visible = !cutawayNow;
        cells.forEach(function (c) { if (c.roof) c.roof.visible = !cutawayNow; });
      },
      // stream the real footprints for the area around (x, z); dist is the orbit distance in km
      streamAt: function (x, z, dist) { return scheduleStream(x, z, dist); },
      streamInfo: streamInfo,
      // export the district around (x, z) as an OBJ (metres, vertex colours) for SculptGL / Mixos
      exportOBJ: function (x, z, r) {
        const out = ['o clay_city'];
        let base = 1;
        const all = tiles.concat(detail, [roofs]);
        cells.forEach(function (c) { for (let i = 0; i < c.meshes.length; i++) all.push(c.meshes[i]); });
        for (let ti = 0; ti < all.length; ti++) {
          const g = all[ti].geometry, pa = g.attributes.position && g.attributes.position.array, ca = g.attributes.color && g.attributes.color.array;
          if (!pa || !ca) continue;
          const bs = g.boundingSphere;
          if (bs && Math.hypot(bs.center.x - x, bs.center.z - z) > r + bs.radius) continue;
          for (let i = 0; i < pa.length; i += 9) {
            const mx = (pa[i] + pa[i + 3] + pa[i + 6]) / 3, mz = (pa[i + 2] + pa[i + 5] + pa[i + 8]) / 3;
            if (Math.hypot(mx - x, mz - z) > r) continue;
            for (let v = 0; v < 3; v++) {
              const o = i + v * 3;
              out.push('v ' + (pa[o] * 1000).toFixed(2) + ' ' + (pa[o + 1] * 1000).toFixed(2) + ' ' + (pa[o + 2] * 1000).toFixed(2) +
                ' ' + (ca[o] / 255).toFixed(3) + ' ' + (ca[o + 1] / 255).toFixed(3) + ' ' + (ca[o + 2] / 255).toFixed(3));
            }
            out.push('f ' + base + ' ' + (base + 1) + ' ' + (base + 2));
            base += 3;
          }
        }
        return out.join('\n');
      },
      setDetail: function (on) {
        detail.forEach(function (m) { m.visible = !!on; });
        cells.forEach(function (c) { c.detail.forEach(function (m) { m.visible = !!on; }); });
      },
      // after the first render the GPU owns the buffers: drop the CPU copies to halve memory
      freeCpu: function () {
        tiles.concat(detail).concat([roofs, lines]).forEach(function (m) {
          const g = m.geometry;
          if (!g || !g.attributes) return;
          Object.keys(g.attributes).forEach(function (k) { g.attributes[k].array = null; });
        });
        cells.forEach(function (c) {
          c.meshes.forEach(function (m) {
            const g = m.geometry;
            if (!g || !g.attributes) return;
            Object.keys(g.attributes).forEach(function (k) { g.attributes[k].array = null; });
          });
        });
      },
      dispose: function () {
        tiles.concat(detail).concat([roofs, lines]).forEach(function (m) { if (m.geometry) m.geometry.dispose(); });
        cells.forEach(function (c) { disposeCell(c); });
        cells.clear();
        [cityMat, lineMat].forEach(function (m) { m.dispose(); });
        cityTex.dispose();
      }
    };
  }

  global.StickCity = { buildCity: buildCity };
  global.StickCityDebug = { addBuildings: addBuildings, buildOneBuilding: buildOneBuilding };
  global.StickCityData = {
    SRC: SRC, loadLand: loadLand, loadStreets: loadStreets,
    loadYonkersStreets: loadYonkersStreets, loadBuildings: loadBuildings,
    Batch: Batch, LineBuf: LineBuf, box: box, revolve: revolve, lowSphere: lowSphere,
    X: X, Z: Z, P: P, C: C, rgb: rgb, mul: mul, makeRng: makeRng, hashStr: hashStr,
    WALL_TONES: WALL_TONES, GLASS_TONES: GLASS_TONES
  };
})(typeof window !== 'undefined' ? window : this);
