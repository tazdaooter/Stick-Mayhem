/* Stick Mayhem — Role Play map: Clay New York (real Manhattan + Bronx data).
 * Every shape comes from a real source, not drawn by hand:
 *  - Planimetric Hydrography, NYC Open Data (pjs3-c3z5): the real Harlem
 *    River, Bronx Kill and waterbodies, cut out of the land floor so the
 *    shoreline matches the real place
 *  - Building Footprints, NYC Open Data (5zhs-2jue): every real building
 *    footprint with its roof height and construction year
 *  - Street Centerline, NYC Open Data (inkn-q76z): every real street, its
 *    real width and name (the 3rd Ave / Willis Ave / RFK bridge spans come
 *    from the same street data)
 *  - Borough Boundaries, NYC Open Data (gthc-hcne): the Manhattan / Bronx
 *    names
 *  - Terrarium elevation tiles (AWS elevation-tiles-prod): the real hills
 * Shrunk to a Stick Mayhem sized map, sculpted smooth as clay. Every building
 * has a door: step into a generated hallway and a furnished apartment.
 * Loaded by index.html as window.NYCRolePlay.
 * Surfaces use the repo's CC0 Poly Haven PBR sets (diffuse + normal + roughness),
 * every building has a real doorway with an animated door and a room in place
 * behind it, and street furniture uses the repo's Poly Haven models.
 */
(function (global) {
  'use strict';
  const THREE = global.THREE;
  // A real slice of New York (East Harlem + the Bronx over the Harlem River,
  // 260 m more on every side so the streets run on past the old edge toward
  // 161st St instead of ending into the water) at true human scale: 1 unit =
  // 1 m, so walking across the whole map takes over two minutes at a real
  // walking pace.
  const BB = { s: 40.7980, w: -73.9400, n: 40.8093, e: -73.9250 };
  const CLAT = (BB.s + BB.n) / 2, CLON = (BB.w + BB.e) / 2;
  const MLAT = 111000, MLON = 111320 * Math.cos(CLAT * Math.PI / 180);
  const REALW = (BB.e - BB.w) * MLON, REALH = (BB.n - BB.s) * MLAT;
  const GS = 1.0;
  const GAME = Math.max(REALW, REALH);
  const VS = 1.0;               // vertical scale: real building + hill heights
  const BASE = 0.25;
  const BRIDGE_LIFT = 0;     // the bridge deck stays at street level (no hump in the air)
  const BRIDGE_TOP = 0.08;   // the top of the asphalt slab laid over the deck
  const HALF = GAME / 2;
  // the city does not stop at the 1.25 km slice: the real streets, buildings,
  // water and hills are fetched 260 m further past it on every side, so the
  // north edge of the old slice keeps going toward 161st St instead of
  // ending straight into the water plane. The walk edge is EDGE.
  const EXT = 260;
  const EDGE = HALF + EXT;
  const EYE = 1.65;
  const SW = 4.2;             // real sidewalk width each side of the street
  const HG = 4.0;               // hill grid step (m)
  const INT_X = 3000, INT_Z = 3000;
  function GX(lon) { return (lon - CLON) * MLON * GS; }
  function GZ(lat) { return -(lat - CLAT) * MLAT * GS; }
  function lonOf(x) { return CLON + x / (MLON * GS); }
  function latOf(z) { return CLAT - z / (MLAT * GS); }

  const PAL = {
    sky: 0xc7cdc9, water: 0x8f999b, land: 0xd3ccbe, landEdge: 0xbfb8a9,
    road: 0x6f6a62, sidewalk: 0xb8b1a4,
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
    paper: 0xe9e2d0, plant: 0x6e8f62, pot: 0xa56b4c, station: 0x3f7a56, stationTrim: 0x2f5a40
  };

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

  // a downloaded CC0 photo texture kept in its real colours, tiled by the
  // mesh UVs (the vertex colour only carries a slight per-building tone)
  function skinTexture(url, joints) {
    return loadImage(url).then(function (img) {
      const S = 512;
      const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
      const ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, S, S);
      if (joints) {
        // drawn paving joints on the concrete slab texture
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = 'rgb(168,168,168)';
        ctx.fillRect(0, 0, S, 4); ctx.fillRect(0, 0, 4, S);
        ctx.fillRect(0, S / 2 - 2, S, 4); ctx.fillRect(S / 2 - 2, 0, 4, S);
        ctx.globalCompositeOperation = 'source-over';
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.LinearEncoding;
      return tex;
    }).catch(function () { return null; });
  }

  // a PBR map (diffuse, OpenGL normal or roughness) from the CC0 Poly Haven
  // 1K set already in the repo, tiled by the mesh UVs: the diffuse is sRGB,
  // the normal and roughness maps are linear data. They are drawn down to
  // 512 px so the phone keeps 4x less texture memory per map (same as the
  // other Role Play surface maps).
  function texLoad(url, srgb) {
    return loadImage(url).then(function (img) {
      const S = 512;
      const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
      cv.getContext('2d').drawImage(img, 0, 0, S, S);
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 2;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
      if (THREE.sRGBEncoding !== undefined) tex.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
      return tex;
    }).catch(function () { return null; });
  }
  // a loaded model's 1K map drawn down to `size` px (512 unless asked): the
  // street furniture is small on the screen, the full 1K maps are wasted phone
  // memory, while the tall building models keep 1024 so their walls stay sharp
  function smallMap(tex, size) {
    const S = size || 512;
    if (!tex || !tex.image || typeof tex.image.width !== 'number' || tex.image.width <= S) return tex;
    try {
      const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
      cv.getContext('2d').drawImage(tex.image, 0, 0, S, S);
      const out = new THREE.CanvasTexture(cv);
      out.wrapS = tex.wrapS; out.wrapT = tex.wrapT;
      out.encoding = tex.encoding;
      out.flipY = tex.flipY;
      out.anisotropy = 2;
      out.needsUpdate = true;
      return out;
    } catch (e) { return tex; }
  }
  function freeModelSource(obj) {
    // after merging, the parsed GLB's own geometry is released so nothing
    // keeps a second copy of the model's vertex memory beside the merged mesh
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      if (o.geometry && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
    });
  }
  function smallModelMaps(obj, size) {
    const seen = new Set();
    obj.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m || seen.has(m.uuid)) continue;
        seen.add(m.uuid);
        const keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'];
        for (let k = 0; k < keys.length; k++) {
          if (!m[keys[k]]) continue;
          // the colour map keeps the model's full size; the data maps (normal,
          // roughness, metalness) are kept at 512 at most — half the pixels on
          // a data map shades the same on the screen, a third of the memory
          const sz = keys[k] === 'map' ? size : Math.min(size, 512);
          m[keys[k]] = smallMap(m[keys[k]], sz);
        }
      }
    });
  }
  // how big a model's own maps should stay: the street rows carry dozens of
  // materials (45 maps on the avenue row alone), and 45 full-size maps are 45 MB
  // of the phone's texture memory — those come down to 256 px, the ordinary
  // building models keep 512
  function modelMapSize(obj) {
    const mats = new Set();
    obj.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < list.length; i++) if (list[i]) mats.add(list[i].uuid);
    });
    return mats.size >= 20 ? 256 : 1024;
  }

  // drawn glass curtain wall for the modern towers: one tile is 4 floors of 4
  // blue-grey panes with concrete mullions, a few windows lit
  function glassCurtainTexture() {
    const S = 256, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#c2bcae'; ctx.fillRect(0, 0, S, S);
    for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
      const x = fx * S / 4, y = fy * S / 4, w = S / 4, h = S / 4;
      ctx.fillStyle = '#b0a99b';
      ctx.fillRect(x, y, w, h * 0.09);
      ctx.fillRect(x, y, w * 0.07, h);
      const b = 92 + ((fx * 5 + fy * 3) % 4) * 10;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgb(' + (b + 26) + ',' + (b + 44) + ',' + (b + 60) + ')');
      g.addColorStop(0.55, 'rgb(' + b + ',' + (b + 18) + ',' + (b + 30) + ')');
      g.addColorStop(1, 'rgb(' + (b - 20) + ',' + (b - 4) + ',' + (b + 10) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(x + w * 0.07, y + h * 0.09, w * 0.86, h * 0.77);
      if ((fx * 7 + fy * 5) % 5 === 0) {
        ctx.fillStyle = 'rgba(255, 226, 166, 0.32)';
        ctx.fillRect(x + w * 0.07, y + h * 0.09, w * 0.86, h * 0.77);
      }
      ctx.fillStyle = '#8b8779';
      ctx.fillRect(x + w * 0.485, y + h * 0.09, w * 0.03, h * 0.77);
    }
    ctx.fillStyle = '#a8a294'; ctx.fillRect(0, 0, S, 3); ctx.fillRect(0, 0, 3, S);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.LinearEncoding;
    return tex;
  }

  // ---- storefront signs: invented New York shop names (no trademarks), drawn
  // on a sign atlas in the real colour habits of 125th St and East Harlem
  const SHOP_NAMES = [
    { name: 'CASA LUZ DELI GROCERY', bg: '#1f6b45', fg: '#f4f1e4', style: 'awning' },
    { name: 'EL BARRIO MINI MARKET', bg: '#b2232a', fg: '#fff3d6', style: 'board' },
    { name: '125 ST DISCOUNT & LOTTO', bg: '#e2b93a', fg: '#1c1b18', style: 'board' },
    { name: 'BODEGA LA ESTRELLA', bg: '#2a4a7a', fg: '#f4f1e4', style: 'board' },
    { name: 'A & J GROCERY DELI', bg: '#ece7d8', fg: '#a3262c', style: 'awning' },
    { name: 'CASA DELI & GRILL', bg: '#1d5a8a', fg: '#f6e9c6', style: 'board' },
    { name: 'LUCKY 7 GROCERY', bg: '#c9342c', fg: '#fdf6e2', style: 'board' },
    { name: 'LA ESQUINA GROCERY & DELI', bg: '#8f1f1f', fg: '#f3d16a', style: 'awning' },
    { name: 'DELI & GROCERY LA 121', bg: '#2a2a2e', fg: '#ead9a6', style: 'board' },
    { name: 'BETANIA GROCERY', bg: '#0f6b5c', fg: '#f2f6f0', style: 'awning' },
    { name: 'BODEGA EL PROGRESO', bg: '#d9a520', fg: '#1f1b14', style: 'awning' },
    { name: 'SUPERMERCADO 125', bg: '#1b3f8a', fg: '#f4f4f8', style: 'board' },
    { name: 'CANDY & GROCERY 3 AVE', bg: '#f2efe4', fg: '#1f3f8a', style: 'board' },
    { name: 'NEIGHBORHOOD DELI', bg: '#3a2a20', fg: '#f2e4c8', style: 'awning' },
    { name: 'LA NUEVA BODEGA', bg: '#20242a', fg: '#e8c23a', style: 'board' },
    { name: 'GROCERY & LOTTO 2 AVE', bg: '#2f7a4a', fg: '#f4f1e0', style: 'awning' }
  ];
  function signCellUV(i) {
    const COLS = 2, ROWS = 8;
    const idx = ((i % SHOP_NAMES.length) + SHOP_NAMES.length) % SHOP_NAMES.length;
    const c = idx % COLS, r = Math.floor(idx / COLS);
    return [c / COLS, 1 - (r + 1) / ROWS, (c + 1) / COLS, 1 - r / ROWS];
  }
  let SIGN_ATLAS = null;
  function signAtlasTexture() {
    if (SIGN_ATLAS) return SIGN_ATLAS;
    const CW = 512, CH = 128, COLS = 2, ROWS = 8;
    const cv = document.createElement('canvas');
    cv.width = CW * COLS; cv.height = CH * ROWS;
    const ctx = cv.getContext('2d');
    function tint(hex, f) {
      const n = parseInt(hex.slice(1), 16);
      let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
      r = Math.max(0, Math.min(255, Math.round(r + (f > 0 ? 255 - r : r) * f)));
      g = Math.max(0, Math.min(255, Math.round(g + (f > 0 ? 255 - g : g) * f)));
      b = Math.max(0, Math.min(255, Math.round(b + (f > 0 ? 255 - b : b) * f)));
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    }
    SHOP_NAMES.forEach(function (s, i) {
      const col = i % COLS, row = Math.floor(i / COLS);
      const x = col * CW, y = row * CH;
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, CW, CH); ctx.clip();
      ctx.fillStyle = s.bg; ctx.fillRect(x, y, CW, CH);
      if (s.style === 'awning') {
        ctx.fillStyle = tint(s.bg, 0.32);
        for (let k = 0; k < CW; k += 44) ctx.fillRect(x + k, y, 22, CH);
      }
      // a little street wear: vertical grime streaks, deterministic
      let hsh = (2166136261 ^ (i + 1) * 2654435761) >>> 0;
      function rnd() { hsh ^= hsh << 13; hsh ^= hsh >>> 17; hsh ^= hsh << 5; hsh >>>= 0; return (hsh % 1000) / 1000; }
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = 'rgba(0,0,0,' + (0.03 + rnd() * 0.05).toFixed(3) + ')';
        ctx.fillRect(x + rnd() * CW, y, 2 + rnd() * 7, CH * (0.3 + rnd() * 0.7));
      }
      ctx.strokeStyle = s.fg; ctx.lineWidth = 6;
      ctx.strokeRect(x + 7, y + 7, CW - 14, CH - 14);
      // lettering, fitted to the board (two lines if the name is long)
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      function wid(t, sz) { ctx.font = 'bold ' + sz + 'px Arial, Helvetica, sans-serif'; return ctx.measureText(t).width; }
      const parts = s.name.split(' ');
      let lines = [s.name], size = 66;
      if (wid(s.name, size) > CW * 0.86) {
        const mid = Math.floor(parts.length / 2);
        const l1 = parts.slice(0, mid).join(' '), l2 = parts.slice(mid).join(' ');
        if (l1 && l2 && wid(l1, 52) < CW * 0.86 && wid(l2, 52) < CW * 0.86) { lines = [l1, l2]; size = 52; }
        else { while (size > 26 && wid(s.name, size) > CW * 0.86) size -= 4; }
      }
      ctx.font = 'bold ' + size + 'px Arial, Helvetica, sans-serif';
      ctx.fillStyle = s.fg;
      if (lines.length === 2) {
        ctx.fillText(lines[0], x + CW / 2, y + CH * 0.34);
        ctx.fillText(lines[1], x + CW / 2, y + CH * 0.70);
      } else {
        ctx.fillText(lines[0], x + CW / 2, y + CH * 0.52);
      }
      ctx.restore();
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.LinearEncoding;
    SIGN_ATLAS = tex;
    return tex;
  }

  // the street-sign atlas on the signal poles: the pedestrian DON'T WALK
  // countdown (orange numerals on black), the WALK figure (white on black) and
  // a ONE WAY plate (a black arrow and lettering on white). 2x2 cells of 256x128
  let SIG_ATLAS = null;
  function sigCellUV(i) {
    const c = i % 2, r = Math.floor(i / 2);
    return [c / 2, 1 - (r + 1) / 2, (c + 1) / 2, 1 - r / 2];
  }
  function streetSignAtlas() {
    if (SIG_ATLAS) return SIG_ATLAS;
    const CW = 256, CH = 128, cv = document.createElement('canvas');
    cv.width = CW * 2; cv.height = CH * 2;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0c0c0d'; ctx.fillRect(0, 0, CW * 2, CH * 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // cell 0: the countdown numerals
    ctx.fillStyle = '#ff7a1e';
    ctx.font = 'bold 84px Arial, Helvetica, sans-serif';
    ctx.fillText('12', CW * 0.5, CH * 0.54);
    // cell 1: the WALK figure
    ctx.strokeStyle = '#eef2ec'; ctx.fillStyle = '#eef2ec'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    const ox = CW * 1.5, oy = CH * 0.5;
    ctx.beginPath(); ctx.arc(ox + 2, oy - 38, 11, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(ox + 2, oy - 22); ctx.lineTo(ox + 4, oy + 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox + 4, oy + 8); ctx.lineTo(ox - 16, oy + 40); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox + 4, oy + 8); ctx.lineTo(ox + 24, oy + 40); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox + 2, oy - 14); ctx.lineTo(ox - 18, oy + 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox + 2, oy - 14); ctx.lineTo(ox + 22, oy + 2); ctx.stroke();
    // cell 2: the ONE WAY plate
    ctx.fillStyle = '#f1f3ee'; ctx.fillRect(6, CH + 6, CW - 12, CH - 12);
    ctx.fillStyle = '#121213';
    // the arrow shaft and head pointing along the plate
    ctx.fillRect(34, CH + CH * 0.5 - 13, CW - 120, 26);
    ctx.beginPath();
    ctx.moveTo(CW - 86, CH + CH * 0.5 - 34); ctx.lineTo(CW - 30, CH + CH * 0.5); ctx.lineTo(CW - 86, CH + CH * 0.5 + 34);
    ctx.closePath(); ctx.fill();
    ctx.font = 'bold 34px Arial, Helvetica, sans-serif';
    ctx.fillText('ONE WAY', CW * 0.5, CH + CH * 0.24);
    // cell 3: the spare plate (kept black)
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.LinearEncoding;
    SIG_ATLAS = tex;
    return tex;
  }

  // plain drawn ground grain (no download needed): soft mottling + speckle
  function groundDetailTexture() {
    const S = 256, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
    const ctx = cv.getContext('2d');
    const im = ctx.createImageData(S, S), d = im.data;
    let seed = 20240917;
    function rnd() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    const N = 16, grid = [];
    for (let i = 0; i < N * N; i++) grid.push(rnd());
    function at(ix, iy) { return grid[(iy & (N - 1)) * N + (ix & (N - 1))]; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const fx = x / S * N, fy = y / S * N;
      const ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy;
      const sx = ax * ax * (3 - 2 * ax), sy = ay * ay * (3 - 2 * ay);
      const v00 = at(ix, iy), v10 = at(ix + 1, iy), v01 = at(ix, iy + 1), v11 = at(ix + 1, iy + 1);
      let v = (v00 + (v10 - v00) * sx) * (1 - sy) + (v01 + (v11 - v01) * sx) * sy;
      v = 0.88 + (v - 0.5) * 0.22 + (rnd() - 0.5) * 0.13;
      v = Math.max(0.6, Math.min(1.25, v));
      const g = Math.round(v * 255), i = (y * S + x) * 4;
      d[i] = g; d[i + 1] = g; d[i + 2] = g; d[i + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  // ---- rings & clipping (shared with the preview page)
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
  // whether a point is inside a ring, and how far it is from the ring's walls
  function ringInfo(x, z, ring) {
    let inside = false, best = 1e18;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
      const ex = xi - xj, ez = zi - zj, l2 = ex * ex + ez * ez;
      const t = l2 > 1e-9 ? clamp(((x - xj) * ex + (z - zj) * ez) / l2, 0, 1) : 0;
      const px = xj + ex * t, pz = zj + ez * t;
      const d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) best = d;
    }
    return { inside: inside, d: Math.sqrt(best) };
  }

  // ---- smooth clay geometry (superellipsoid soft blocks)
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
  let GEO = null;
  function geos() {
    if (GEO) return GEO;
    GEO = {
      box: makeSoftGeo(6, 8, 0.32, 0.32),
      low: makeSoftGeo(4, 6, 0.34, 0.34),
      pill: makeSoftGeo(4, 8, 0.55, 0.85),
      ball: makeSoftGeo(5, 8, 0.92, 0.92),
      disc: makeSoftGeo(4, 8, 0.85, 0.85),
      plain: new THREE.BoxGeometry(1, 1, 1),
      // cheap street-furniture shapes: the same clay silhouette at a third of
      // the triangles (a street tree was 224 tris, now 102; a cab 432, now 190)
      slim: makeSoftGeo(2, 6, 0.55, 0.85),
      trunk: makeSoftGeo(3, 6, 0.6, 0.85),
      round: makeSoftGeo(4, 6, 0.92, 0.92),
      puff: makeSoftGeo(3, 5, 0.92, 0.92),
      cup: makeSoftGeo(4, 6, 0.45, 0.45)
    };
    return GEO;
  }
  // growable typed number buffers: the city is built straight into Float32Array /
  // Uint32Array memory instead of JS number arrays (8-byte doubles plus growth
  // slack). A layer never exists twice while it is built: the old copy from a
  // JS array into the vertex buffer was half a gigabyte of garbage on the phone
  // and that is what crashed the tab during the build
  function NumBuf(Ctor) {
    this.C = Ctor;
    this.a = new Ctor(4096);
    this.n = 0;
  }
  NumBuf.prototype.push = function () {
    const k = arguments.length;
    if (this.n + k > this.a.length) {
      let cap = this.a.length * 2;
      while (cap < this.n + k) cap *= 2;
      const nb = new this.C(cap);
      nb.set(this.a.subarray(0, this.n));
      this.a = nb;
    }
    const a = this.a;
    let n = this.n;
    for (let i = 0; i < k; i++) a[n++] = arguments[i];
    this.n = n;
  };
  Object.defineProperty(NumBuf.prototype, 'length', { get: function () { return this.n; } });
  // the exact-size array for the GPU, and the builder's copy let go
  NumBuf.prototype.take = function () {
    const out = this.a.slice(0, this.n);
    this.a = new this.C(0);
    this.n = 0;
    return out;
  };
  function Build() {
    this.p = new NumBuf(Float32Array); this.n = new NumBuf(Float32Array);
    this.c = new NumBuf(Float32Array); this.u = new NumBuf(Float32Array);
    this.i = new NumBuf(Uint32Array);
    this.v = 0;
  }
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
  Build.prototype.box = function (geo, cx, yBase, cz, w, h, d, yaw, color, colorTop) {
    this.add(geo || geos().box, cx, yBase + h / 2, cz, w / 2, h / 2, d / 2, yaw || 0, color, colorTop);
  };
  // a flat vertical panel facing (nx, nz): a window pane is a 2-triangle quad,
  // never a 12-triangle box — 40,000 windows were 490,000 triangles and their
  // back and side faces were never seen from the street
  Build.prototype.panel = function (cx, yBase, cz, w, h, nx, nz, color) {
    const nl = Math.hypot(nx, nz) || 1;
    const ux = nx / nl, uz = nz / nl;
    const tx = uz, tz = -ux, hw = w / 2;
    const P = [
      [cx - tx * hw, yBase, cz - tz * hw], [cx + tx * hw, yBase, cz + tz * hw],
      [cx + tx * hw, yBase + h, cz + tz * hw], [cx - tx * hw, yBase + h, cz - tz * hw]
    ];
    const ord = [0, 1, 2, 0, 2, 3];
    for (let k = 0; k < 6; k++) {
      const p = P[ord[k]];
      this.p.push(p[0], p[1], p[2]);
      this.n.push(ux, 0, uz);
      this.c.push(color[0], color[1], color[2]);
    }
    const base = this.v; this.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); this.v += 6;
  };
  // a vertical textured panel (a shop sign) facing local +z rotated by yaw;
  // u0,v0 is the bottom-left of its atlas cell and u1,v1 the top-right
  Build.prototype.uvQuad = function (cx, yBase, cz, w, h, yaw, col, u0, v0, u1, v1) {
    const cs = Math.cos(yaw || 0), sn = Math.sin(yaw || 0);
    const hw = w / 2;
    const nx = sn, nz = cs;
    const P = [[-hw, 0, 0.07, u0, v0], [hw, 0, 0.07, u1, v0], [hw, h, 0.07, u1, v1], [-hw, h, 0.07, u0, v1]];
    const ord = [0, 1, 2, 0, 2, 3];
    for (let k = 0; k < 6; k++) {
      const p = P[ord[k]];
      this.p.push(p[0] * cs + p[2] * sn + cx, yBase + p[1], -p[0] * sn + p[2] * cs + cz);
      this.n.push(nx, 0, nz);
      this.c.push(col[0], col[1], col[2]);
      this.u.push(p[3], p[4]);
    }
    const base = this.v; this.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); this.v += 6;
  };
  // horizontal textured floor quad (normal up), uv in world metres so the tile
  // size is real and never stretches
  Build.prototype.uvFloor = function (x0, z0, x1, z1, y, us, col, down) {
    const c = col || [1, 1, 1];
    const S = us || 2.0;
    const P = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const ord = down ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (let k = 0; k < 6; k++) {
      const p = P[ord[k]];
      this.p.push(p[0], y, p[1]);
      this.n.push(0, down ? -1 : 1, 0);
      this.c.push(c[0], c[1], c[2]);
      this.u.push(p[0] / S, p[1] / S);
    }
    const base = this.v; this.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); this.v += 6;
  };
  // vertical textured wall quad from (x0,z0) to (x1,z1), facing (nx,nz)
  Build.prototype.uvWall = function (x0, z0, x1, z1, y0, y1, us, nx, nz, col) {
    const c = col || [1, 1, 1];
    const S = us || 2.6;
    const ex = x1 - x0, ez = z1 - z0;
    const len = Math.hypot(ex, ez) || 1;
    const nl = Math.hypot(nx, nz) || 1;
    const ux = nx / nl, uz = nz / nl;
    const flip = (ux * (-ez) + uz * ex) < 0;
    const u1 = len / S, v0 = y0 / S, v1 = y1 / S;
    const A = [x0, y0, z0, 0, v0], B = [x1, y0, z1, u1, v0];
    const C = [x1, y1, z1, u1, v1], D = [x0, y1, z0, 0, v1];
    const ord = flip ? [A, C, B, A, D, C] : [A, B, C, A, C, D];
    for (let k = 0; k < 6; k++) {
      const p = ord[k];
      this.p.push(p[0], p[1], p[2]);
      this.n.push(ux, 0, uz);
      this.c.push(c[0], c[1], c[2]);
      this.u.push(p[3], p[4]);
    }
    const base = this.v; this.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); this.v += 6;
  };
  // a real building footprint extruded straight up: clay prism with a roof and
  // softly shaded walls, so streets and sidewalks are never swallowed by a
  // bounding box around a diagonal or L-shaped building. Walls and roof get
  // world-scale UVs so the brick and roof detail textures tile them properly.
  // optional `gap`: a real doorway cut out of one wall edge (the wall faces the
  // street), from gap.y0 to gap.y1 between t0 and t1 of that edge, with the wall
  // carried over it as a lintel and under it as a sill. The interior room sits
  // behind this hole, so the player walks through the wall, not a teleport.
  Build.prototype.prism = function (ring, yBase, h, col, roofCol, roofB, us, gap) {
    const n = ring.length;
    if (n < 3) return;
    const rb = roofB || this;
    const US = us || 3.2, RS = 8.0;
    const contour = ring.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    let faces = [];
    try { faces = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { faces = []; }
    for (let f = 0; f < faces.length; f++) {
      const ia = faces[f][0], ib = faces[f][1], ic = faces[f][2];
      const ax = ring[ia][0], az = ring[ia][1], bx = ring[ib][0], bz = ring[ib][1], cx = ring[ic][0], cz = ring[ic][1];
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      const ord = ny >= 0 ? [ia, ib, ic] : [ia, ic, ib];
      for (let q = 0; q < 3; q++) {
        const p = ring[ord[q]];
        rb.p.push(p[0], yBase + h, p[1]);
        rb.n.push(0, 1, 0);
        rb.c.push(roofCol[0], roofCol[1], roofCol[2]);
        rb.u.push(p[0] / RS, p[1] / RS);
      }
      const base = rb.v; rb.i.push(base, base + 1, base + 2); rb.v += 3;
    }
    const A = signedArea(ring) >= 0 ? 1 : -1;
    const bot = [col[0] * 0.86, col[1] * 0.86, col[2] * 0.86];
    const top = [col[0], col[1], col[2]];
    const y0 = yBase, y1 = yBase + h;
    const B = this;
    function colAt(yy) {
      const t = clamp((yy - y0) / ((y1 - y0) || 1), 0, 1);
      return [lerp(bot[0], top[0], t), lerp(bot[1], top[1], t), lerp(bot[2], top[2], t)];
    }
    function wallPart(p, dx, dz, nx, nz, u1, ta, tb, ya, yb) {
      if (tb - ta < 1e-4 || yb - ya < 1e-3) return;
      const apx = p[0] + dx * ta, apz = p[1] + dz * ta;
      const bqx = p[0] + dx * tb, bqz = p[1] + dz * tb;
      const ua = ta * u1, ub = tb * u1, va = ya / US, vb = yb / US;
      const cB = colAt(ya), cT = colAt(yb);
      const P = A > 0
        ? [[apx, ya, apz, cB, ua, va], [apx, yb, apz, cT, ua, vb], [bqx, yb, bqz, cT, ub, vb],
           [apx, ya, apz, cB, ua, va], [bqx, yb, bqz, cT, ub, vb], [bqx, ya, bqz, cB, ub, va]]
        : [[apx, ya, apz, cB, ua, va], [bqx, ya, bqz, cB, ub, va], [bqx, yb, bqz, cT, ub, vb],
           [apx, ya, apz, cB, ua, va], [bqx, yb, bqz, cT, ub, vb], [apx, yb, apz, cT, ua, vb]];
      for (let k = 0; k < 6; k++) {
        const v = P[k];
        B.p.push(v[0], v[1], v[2]);
        B.n.push(nx, 0, nz);
        B.c.push(v[3][0], v[3][1], v[3][2]);
        B.u.push(v[4], v[5]);
      }
      const base = B.v; B.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); B.v += 6;
    }
    for (let e = 0; e < n; e++) {
      const p = ring[e], q = ring[(e + 1) % n];
      const dx = q[0] - p[0], dz = q[1] - p[1];
      const l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      const nx = dz / l * A, nz = -dx / l * A;
      const u1 = l / US;
      if (gap && e === gap.edge && gap.y1 > gap.y0) {
        const t0 = clamp(gap.t0, 0, 1), t1 = clamp(gap.t1, 0, 1);
        if (t0 > 0.001) wallPart(p, dx, dz, nx, nz, u1, 0, t0, y0, y1);
        if (t1 < 0.999) wallPart(p, dx, dz, nx, nz, u1, t1, 1, y0, y1);
        if (gap.y0 > y0 + 0.001) wallPart(p, dx, dz, nx, nz, u1, t0, t1, y0, Math.min(gap.y0, y1));
        if (gap.y1 < y1 - 0.001) wallPart(p, dx, dz, nx, nz, u1, t0, t1, gap.y1, y1);
      } else {
        wallPart(p, dx, dz, nx, nz, u1, 0, 1, y0, y1);
      }
    }
  };
  Build.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.take(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.n.take(), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.c.take(), 3));
    if (this.u.length === this.v * 2) g.setAttribute('uv', new THREE.BufferAttribute(this.u.take(), 2));
    g.setIndex(new THREE.BufferAttribute(this.i.take(), 1));
    g.computeBoundingSphere();
    return g;
  };

  // ---- data loading
  async function loadLand() {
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
        let clipped = clipPoly(outer, lonOf(-EDGE), latOf(EDGE), lonOf(EDGE), latOf(-EDGE));
        if (clipped.length < 3) return;
        clipped = simplify(clipped, 0.00002, true);
        if (clipped.length < 3) return;
        const ring = clipped.map(function (p) { return [GX(p[0]), GZ(p[1])]; });
        if (Math.abs(signedArea(ring)) < 30) return;
        out.push({ name: name, code: code, ring: ring });
      });
    });
    return out;
  }
  // the map's real square (the game square in lon/lat, a hair wider so every
  // feature that touches the edge is returned and then clipped in game space)
  function mapBoxSQL() {
    const s = latOf(EDGE) - 0.0002, n = latOf(-EDGE) + 0.0002;
    const w = lonOf(-EDGE) - 0.0001, e = lonOf(EDGE) + 0.0001;
    return 'POLYGON((' + w + ' ' + s + ',' + e + ' ' + s + ',' + e + ' ' + n + ',' + w + ' ' + n + ',' + w + ' ' + s + '))';
  }
  // the real water in this slice (NYC Planimetric Hydrography): the Harlem
  // River, the Bronx Kill and any other real waterbody inside the map. The
  // land is the map floor with these real water shapes cut out of it, so the
  // shore matches the real place and every real street and building is on land
  async function loadWater() {
    const where = "intersects(the_geom,'" + mapBoxSQL() + "')";
    const url = 'https://data.cityofnewyork.us/resource/pjs3-c3z5.json?$select=name,feat_code,the_geom&$limit=200&$where=' + encodeURIComponent(where);
    const rows = await fetchJSON(url);
    const out = [];
    function clean(ring) {
      const res = [];
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = res.length ? res[res.length - 1] : null;
        if (q && Math.abs(p[0] - q[0]) < 1e-4 && Math.abs(p[1] - q[1]) < 1e-4) continue;
        res.push(p);
      }
      while (res.length > 3) {
        const a = res[0], b = res[res.length - 1];
        if (Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4) res.pop(); else break;
      }
      return res;
    }
    rows.forEach(function (f) {
      const g = f.the_geom; if (!g) return;
      const polys = g.type === 'MultiPolygon' ? g.coordinates : (g.type === 'Polygon' ? [g.coordinates] : []);
      polys.forEach(function (poly) {
        const rings = [];
        for (let r = 0; r < poly.length; r++) {
          let src = poly[r];
          if (!src || src.length < 4) continue;
          if (src[0][0] === src[src.length - 1][0] && src[0][1] === src[src.length - 1][1]) src = src.slice(0, src.length - 1);
          let ring = src.map(function (p) { return [GX(p[0]), GZ(p[1])]; });
          ring = clipPoly(ring, -EDGE, -EDGE, EDGE, EDGE);
          ring = clean(ring);
          if (ring.length < 3) continue;
          ring = simplify(ring, 0.35, true);
          ring = clean(ring);
          if (ring.length < 3) continue;
          const area = Math.abs(signedArea(ring));
          if (area < (r === 0 ? 8 : 0.5)) continue;
          let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
          for (let i = 0; i < ring.length; i++) {
            const p = ring[i];
            if (p[0] < bx0) bx0 = p[0]; if (p[0] > bx1) bx1 = p[0];
            if (p[1] < bz0) bz0 = p[1]; if (p[1] > bz1) bz1 = p[1];
          }
          rings.push({ ring: ring, area: area, bx0: bx0, bx1: bx1, bz0: bz0, bz1: bz1 });
        }
        if (!rings.length) return;
        rings.sort(function (a, b) { return b.area - a.area; });
        const outer = rings[0];
        out.push({
          name: String(f.name || ''), code: String(f.feat_code || ''),
          ring: outer.ring, bx0: outer.bx0, bx1: outer.bx1, bz0: outer.bz0, bz1: outer.bz1,
          area: outer.area,
          holes: rings.slice(1).map(function (h) { return h.ring; })
        });
      });
    });
    return out;
  }
  async function loadBuildings() {
    const where = "intersects(the_geom,'" + mapBoxSQL() + "')";
    const url = 'https://data.cityofnewyork.us/resource/5zhs-2jue.json?$select=the_geom,height_roof,construction_year&$limit=8000&$where=' + encodeURIComponent(where);
    const rows = await fetchJSON(url);
    const out = [];
    rows.forEach(function (f) {
      const g = f.the_geom; if (!g) return;
      const polys = g.type === 'MultiPolygon' ? g.coordinates : (g.type === 'Polygon' ? [g.coordinates] : []);
      polys.forEach(function (poly) {
        const outer = poly[0].slice(0, poly[0].length - 1);
        if (outer.length < 3) return;
        // every real building that touches the slice is kept, clipped to the
        // map square so the edge blocks are complete instead of missing
        let ring = outer.map(function (p) { return [GX(p[0]), GZ(p[1])]; });
        ring = clipPoly(ring, -EDGE, -EDGE, EDGE, EDGE);
        if (ring.length < 3) return;
        ring = simplify(ring, 0.7, true);
        if (ring.length < 3) return;
        const area = Math.abs(signedArea(ring));
        if (area < 1.6) return;
        out.push({ ring: ring, area: area, hft: parseFloat(f.height_roof) || 0, cy: parseInt(f.construction_year, 10) || 0 });
      });
    });
    return out;
  }
  async function loadStreets() {
    const where = "intersects(the_geom,'" + mapBoxSQL() + "')";
    const url = 'https://data.cityofnewyork.us/resource/inkn-q76z.json?$select=the_geom,streetwidth,full_street_name&$limit=8000&$where=' + encodeURIComponent(where);
    const rows = await fetchJSON(url);
    const out = [];
    function clipSegBox(ax, az, bx, bz, x0, z0, x1, z1) {
      let t0 = 0, t1 = 1;
      const dx = bx - ax, dz = bz - az;
      function cp(p, q) {
        if (Math.abs(p) < 1e-12) return q >= 0;
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
        return true;
      }
      if (!cp(-dx, ax - x0)) return null;
      if (!cp(dx, x1 - ax)) return null;
      if (!cp(-dz, az - z0)) return null;
      if (!cp(dz, z1 - az)) return null;
      if (t1 - t0 < 1e-6) return null;
      return [[ax + dx * t0, az + dz * t0], [ax + dx * t1, az + dz * t1]];
    }
    rows.forEach(function (f) {
      const g = f.the_geom; if (!g) return;
      const parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates];
      const wm = clamp((parseFloat(f.streetwidth) || 30) * 0.3048, 6, 60);
      const name = (f.full_street_name || '').trim();
      parts.forEach(function (part) {
        if (!part || part.length < 2) return;
        const src = simplify(part, 0.000015, false);
        if (src.length < 2) return;
        const pts = src.map(function (p) { return [GX(p[0]), GZ(p[1])]; });
        let cur = null;
        for (let i = 0; i < pts.length - 1; i++) {
          const seg = clipSegBox(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], -EDGE, -EDGE, EDGE, EDGE);
          if (!seg) { cur = null; continue; }
          if (cur && Math.abs(cur[cur.length - 1][0] - seg[0][0]) < 1e-4 && Math.abs(cur[cur.length - 1][1] - seg[0][1]) < 1e-4) {
            cur.push(seg[1]);
          } else {
            cur = [seg[0], seg[1]];
            out.push({ pts: cur, w: clamp(wm, 7, 30), name: name });
          }
        }
      });
    });
    return out;
  }
  async function loadTerrain() {
    const z = 14;
    const tx = lon => Math.floor((lon + 180) / 360 * (1 << z));
    const ty = lat => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * (1 << z));
    const x0 = tx(BB.w), x1 = tx(BB.e), y0 = ty(BB.n), y1 = ty(BB.s);
    const nx = x1 - x0 + 1, ny = y1 - y0 + 1, SZ = 256;
    const W = nx * SZ, H = ny * SZ;
    const data = new Float32Array(W * H);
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
              data[(j * SZ + py) * W + (i * SZ + pxx)] = px[o] * 256 + px[o + 1] + px[o + 2] / 256 - 32768;
            }
          }
        } catch (e) { /* sea level fallback */ }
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

  // ---- interior kits (hallway + furnished apartment)
  function InteriorKit() {
    this.b = new Build();
    this.lights = new Build();
    // textured surfaces (floors, painted walls, ceilings): each room adds its
    // own quads here and openKit draws them with the interior textures; door
    // faces (paneled wood) and the apartment wood floor have their own
    this.tex = {
      floor: new Build(), wall: new Build(), ceil: new Build(),
      wood: new Build(), door: new Build()
    };
    this.colliders = [];
    this.doors = [];
    this.ramps = [];
    this.flats = [];
    // ceiling planes (world-space y per floor area): a jump inside bonks the
    // ceiling instead of passing through it
    this.ceilings = [];
    this.bounds = { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 };
    this.spawn = { x: 0, z: 1.2, yaw: 0 };
  }
  InteriorKit.prototype.wallSeg = function (x0, z0, x1, z1, t, h, col, gap0, gap1, gapH) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (len < 1e-3) return;
    const ux = dx / len, uz = dz / len;
    const yaw = Math.atan2(-uz, ux);
    const parts = [];
    if (gap0 !== undefined && gap1 !== undefined && gap1 > gap0) {
      if (gap0 > 0.01) parts.push([0, gap0]);
      if (len - gap1 > 0.01) parts.push([gap1, len]);
      const mx = x0 + ux * (gap0 + gap1) / 2, mz = z0 + uz * (gap0 + gap1) / 2;
      const lh = h - (gapH || 2.15);
      if (lh > 0.05) this.b.box(geos().low, mx, 0 + (gapH || 2.15), mz, gap1 - gap0, lh, t, yaw, col);
    } else {
      parts.push([0, len]);
    }
    for (let p = 0; p < parts.length; p++) {
      const a = parts[p][0], bnd = parts[p][1], mid = (a + bnd) / 2;
      const w = bnd - a;
      if (w < 0.02) continue;
      const cx = x0 + ux * mid, cz = z0 + uz * mid;
      this.b.box(geos().low, cx, 0, cz, w, h, t, yaw, col);
      this.colliders.push({ x: cx, z: cz, hw: w / 2, hd: t / 2, yaw: yaw });
      // textured painted plaster on both faces of the wall (the same photo
      // texture as the buildings), in the room's own wall colour: every room
      // (hallway, apartment, bodega) is textured from the same wallSeg call
      const pnx = -uz, pnz = ux;
      const tw = [Math.min(1, col[0] * 1.12), Math.min(1, col[1] * 1.12), Math.min(1, col[2] * 1.12)];
      const ax = x0 + ux * a, az = z0 + uz * a, bx = x0 + ux * bnd, bz = z0 + uz * bnd;
      const off = t / 2 + 0.006;
      this.tex.wall.uvWall(ax + pnx * off, az + pnz * off, bx + pnx * off, bz + pnz * off, 0.02, h, 2.6, pnx, pnz, tw);
      this.tex.wall.uvWall(ax - pnx * off, az - pnz * off, bx - pnx * off, bz - pnz * off, 0.02, h, 2.6, -pnx, -pnz, tw);
    }
  };
  InteriorKit.prototype.light = function (x, y, z, r) {
    this.lights.add(geos().disc, x, y, z, r || 0.38, (r || 0.38) * 0.55, r || 0.38, 0, rgb(PAL.lampWarm));
  };
  InteriorKit.prototype.door = function (x, z, yaw, label, kind, col, yBase) {
    const yb = yBase || 0;
    this.b.box(geos().low, x, yb + 0.02, z, 1.02, 2.12, 0.14, yaw, rgb(col || PAL.door));
    this.b.box(geos().low, x, yb + 2.16, z, 1.32, 0.16, 0.2, yaw, rgb(PAL.woodMid));
    // textured paneled wood on the face of the door that opens into the room
    const sn = Math.sin(yaw || 0), cs = Math.cos(yaw || 0);
    this.tex.door.uvQuad(x + sn * 0.075, yb + 0.03, z + cs * 0.075, 0.98, 2.08, yaw, [1.0, 1.0, 1.0], 0.1, 0.08, 0.43, 0.75);
    this.doors.push({ x: x, z: z, y: yb, yaw: yaw, label: label, kind: kind });
  };

  function makeHall(bld, floorNo) {
    const kit = new InteriorKit();
    const wallC = rgb(PAL.wall[bld.seed % PAL.wall.length]);
    const accent = rgb(PAL.wallAccent[bld.seed % PAL.wallAccent.length]);
    const trim = rgb(PAL.trim);
    const wood = rgb(PAL.woodMid);
    const floorC = rgb(PAL.floorTile);
    const W = 3.0, L = 13.6, H = 3.05, T = 0.24;
    // buildings of more than one floor have a stairwell at the end of the
    // hallway: the ceiling stops short of the flight so the slab never cuts
    // off the view on the way up to the upper landing
    const hasStairs = bld.floors > 1 && floorNo === 0;
    const sz0 = L - 2.6, sw = 1.5, rise = 3.05, ly = rise, LH = H, lx = 2.3;
    const ceilEnd = hasStairs ? sz0 : L;
    // textured hallway: tile floor, painted plaster walls and a ceiling panel
    // (the walls are textured by wallSeg in the room's own wall colour)
    kit.tex.floor.uvFloor(-W / 2, 0, W / 2, L, 0.004, 1.8, [0.93, 0.92, 0.88]);
    kit.tex.ceil.uvFloor(-W / 2, 0, W / 2, ceilEnd, H - 0.002, 2.0, [0.95, 0.95, 0.93], true);
    kit.b.box(geos().low, 0, -0.1, L / 2, W + T * 2, 0.1, L + T * 2, 0, floorC);
    const roofZ1 = hasStairs ? ceilEnd : L + T;
    kit.b.box(geos().low, 0, H, (-T + roofZ1) / 2, W + T * 2, 0.12, roofZ1 + T, 0, rgb(PAL.ceil));
    kit.wallSeg(-W / 2 + T / 2, 0, -W / 2 + T / 2, L, T, H, wallC);
    kit.wallSeg(W / 2 - T / 2, 0, W / 2 - T / 2, L, T, H, wallC);
    kit.wallSeg(-W / 2, 0.02, W / 2, 0.02, T, H, wallC);
    kit.wallSeg(-W / 2, L, W / 2, L, T, H, wallC, 0.75, 2.25, H);
    kit.b.box(geos().low, -W / 2 + T + 0.01, 0, L / 2, 0.06, 1.05, L - 0.5, 0, accent);
    kit.b.box(geos().low, W / 2 - T - 0.01, 0, L / 2, 0.06, 1.05, L - 0.5, 0, accent);
    for (let i = 0; i < 4; i++) {
      const lz = 2.0 + i * 3.2;
      if (lz > ceilEnd - 0.5) break;
      kit.light(0, H - 0.07, lz, 0.34);
    }
    kit.door(0, 0.12, 0, 'EXIT TO STREET', 'exit', PAL.trim);
    const doorsZ = [2.3, 5.5, 8.7];
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < doorsZ.length; i++) {
        const dz = doorsZ[i];
        const dx = side ? W / 2 - T - 0.06 : -W / 2 + T + 0.06;
        const yaw = side ? -Math.PI / 2 : Math.PI / 2;
        const num = (floorNo * 2 + 1) + (side ? 100 : 0) + i * 2;
        const label = 'APARTMENT ' + num + (['A', 'B', 'C'][i] || 'A');
        kit.door(dx, dz, yaw, label, 'apt', PAL.door);
        kit.b.box(geos().low, dx + (side ? -0.14 : 0.14), 1.85, dz, 0.06, 0.26, 0.44, yaw, rgb(PAL.paper));
      }
    }
    kit.b.box(geos().low, -W / 2 + T + 0.16, 0.9, 0.95, 0.28, 0.7, 0.95, 0, rgb(PAL.steel));
    kit.b.box(geos().low, W / 2 - T - 0.16, 0.2, 1.1, 0.28, 0.55, 0.75, 0, rgb(PAL.steel));
    kit.b.box(geos().low, -W / 2 + T + 0.35, 0, L - 2.2, 0.52, 0.55, 1.1, 0, wood);
    kit.colliders.push({ x: -W / 2 + T + 0.35, z: L - 2.2, hw: 0.3, hd: 0.6, yaw: 0 });
    if (hasStairs) {
      const sz1 = L, steps = 9;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps;
        const z0 = sz0 + (sz1 - sz0) * t0, z1 = sz0 + (sz1 - sz0) * t1;
        const y1 = rise * t1;
        kit.b.box(geos().low, 0, y1 - 0.2, (z0 + z1) / 2, sw, 0.4, z1 - z0 + 0.06, 0, wood);
      }
      kit.ramps.push({ minX: -sw / 2, maxX: sw / 2, minZ: sz0, maxZ: sz1, y0: 0, y1: rise });
      kit.b.box(geos().low, -sw / 2 - 0.08, 0, (sz0 + sz1) / 2, 0.1, 1.0, sz1 - sz0, 0, trim);
      kit.b.box(geos().low, sw / 2 + 0.08, 0, (sz0 + sz1) / 2, 0.1, 1.0, sz1 - sz0, 0, trim);
      kit.colliders.push({ x: -sw / 2 - 0.08, z: (sz0 + sz1) / 2, hw: 0.06, hd: (sz1 - sz0) / 2, yaw: 0 });
      kit.colliders.push({ x: sw / 2 + 0.08, z: (sz0 + sz1) / 2, hw: 0.06, hd: (sz1 - sz0) / 2, yaw: 0 });
      const lz1 = L + 3.0, lz0 = L;
      // the stair shaft over the flight: hallway walls carried up to the
      // landing's ceiling, so the well is a real stairwell and not a hole
      // into the sky
      const shY0 = H, shY1 = ly + LH, shZ = (sz0 + sz1) / 2, shD = sz1 - sz0 + T;
      kit.b.box(geos().low, -W / 2 + T / 2, shY0, shZ, T, LH, shD, 0, wallC);
      kit.b.box(geos().low, W / 2 - T / 2, shY0, shZ, T, LH, shD, 0, wallC);
      const twSh = [Math.min(1, wallC[0] * 1.12), Math.min(1, wallC[1] * 1.12), Math.min(1, wallC[2] * 1.12)];
      for (let sd = 0; sd < 2; sd++) {
        const sx = sd ? W / 2 - T : -W / 2 + T;
        const nx = sd ? -1 : 1;
        kit.tex.wall.uvWall(sx, sz0, sx, sz1, shY0, shY1, 2.6, nx, 0, twSh);
      }
      kit.b.box(geos().low, 0, shY1, shZ, W + T * 2, 0.12, shD, 0, rgb(PAL.ceil));
      kit.tex.ceil.uvFloor(-W / 2, sz0, W / 2, sz1, shY1 - 0.004, 2.0, [0.95, 0.95, 0.93], true);
      kit.b.box(geos().low, 0, ly - 0.12, (lz0 + lz1) / 2, 2 * lx + T * 2, 0.12, lz1 - lz0, 0, floorC);
      kit.b.box(geos().low, 0, ly + LH, (lz0 + lz1) / 2, 2 * lx + T * 2, 0.12, lz1 - lz0, 0, rgb(PAL.ceil));
      kit.b.box(geos().low, -lx - T / 2, ly, (lz0 + lz1) / 2, T, LH, lz1 - lz0, 0, wallC);
      kit.b.box(geos().low, lx + T / 2, ly, (lz0 + lz1) / 2, T, LH, lz1 - lz0, 0, wallC);
      kit.b.box(geos().low, 0, ly, lz1 + T / 2, 2 * lx + T * 2, LH, T, 0, wallC);
      // landing front beside the stair mouth: a rail keeps her on the floor
      // instead of stepping off into the well
      const rx0 = sw / 2 + 0.08, rx1 = lx + T / 2, rw = rx1 - rx0, rxm = (rx0 + rx1) / 2;
      kit.b.box(geos().low, -rxm, ly, lz0, rw, 1.0, 0.1, 0, trim);
      kit.b.box(geos().low, rxm, ly, lz0, rw, 1.0, 0.1, 0, trim);
      kit.colliders.push({ x: -rxm, z: lz0, hw: rw / 2, hd: 0.06, yaw: 0 });
      kit.colliders.push({ x: rxm, z: lz0, hw: rw / 2, hd: 0.06, yaw: 0 });
      kit.colliders.push({ x: -lx - T / 2, z: (lz0 + lz1) / 2, hw: T / 2, hd: (lz1 - lz0) / 2, yaw: 0 });
      kit.colliders.push({ x: lx + T / 2, z: (lz0 + lz1) / 2, hw: T / 2, hd: (lz1 - lz0) / 2, yaw: 0 });
      kit.colliders.push({ x: 0, z: lz1 + T / 2, hw: lx + T, hd: T / 2, yaw: 0 });
      kit.light(0, ly + LH - 0.07, L + 0.8, 0.32);
      kit.light(0, ly + LH - 0.07, L + 2.4, 0.3);
      kit.flats.push({ minX: -lx + T, maxX: lx - T, minZ: lz0, maxZ: lz1 - T, y: ly });
      kit.door(-lx + 0.1, L + 1.4, Math.PI / 2, 'APARTMENT ' + (floorNo * 2 + 3) + 'A', 'apt', PAL.door, ly);
      kit.door(lx - 0.1, L + 1.4, -Math.PI / 2, 'APARTMENT ' + (floorNo * 2 + 3) + 'B', 'apt', PAL.door, ly);
      kit.b.box(geos().low, 0, ly, lz0 + 0.16, 1.4, 0.06, 0.08, 0, trim);
    }
    kit.ceilings.push({ minX: -W / 2, maxX: W / 2, minZ: 0, maxZ: hasStairs ? sz0 : L, y: H });
    if (hasStairs) {
      // over the stair well and the landing the ceiling is the upper storey's
      kit.ceilings.push({ minX: -lx - T, maxX: lx + T, minZ: sz0, maxZ: L + 3.0 + T, y: ly + LH });
    }
    kit.bounds = { minX: -1.8, maxX: 1.8, minZ: 0.3, maxZ: bld.floors > 1 && floorNo === 0 ? 16.4 : 13.5 };
    kit.spawn = { x: 0, z: 1.25, yaw: Math.PI };
    return kit;
  }

  function makeApartment(bld, label) {
    const kit = new InteriorKit();
    const seed = hashStr(bld.seed + '|' + label);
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
    const G = geos();
    const b = kit.b;
    const W = 15, D = 10.4;
    b.box(G.low, W / 2, -0.1, D / 2, W, 0.1, D, 0, floorC);
    // real oak planks (CC0 photo) on the apartment floor, in the same warm
    // brown the flat floor had; the ceilings get the ceiling panel texture and
    // every wall is painted plaster from wallSeg
    kit.tex.wood.uvFloor(0, 0, W, D, 0.004, 1.6, [0.86, 0.78, 0.68]);
    function ceil(x0, z0, x1, z1) {
      b.box(G.low, (x0 + x1) / 2, H, (z0 + z1) / 2, x1 - x0, 0.12, z1 - z0, 0, rgb(PAL.ceil));
      kit.tex.ceil.uvFloor(x0, z0, x1, z1, H - 0.004, 2.0, [0.96, 0.95, 0.93], true);
    }
    ceil(0, 0, 3.2, 3.0); ceil(0, 3.0, 3.2, 5.6); ceil(3.2, 0, 9.6, 5.6);
    ceil(9.6, 0, 15, 4.4); ceil(9.6, 4.4, 11.8, 5.6);
    ceil(0, 5.6, 8.6, D); ceil(8.6, 5.6, 11.8, D); ceil(11.8, 4.4, 15, D);
    kit.wallSeg(0, 0, 0, D, T, H, wallC);
    kit.wallSeg(W, 0, W, D, T, H, wallC);
    kit.wallSeg(0, 0, W, 0, T, H, wallC);
    kit.wallSeg(0, D, W, D, T, H, wallC);
    kit.wallSeg(3.2, 0, 3.2, 3.0, T, H, wallC, 1.15, 2.15, 2.2);
    kit.wallSeg(0, 3.0, 3.2, 3.0, T, H, wallC, 0.8, 2.0, 2.2);
    kit.wallSeg(3.2, 3.0, 3.2, 5.6, T, H, wallC);
    kit.wallSeg(9.6, 0, 9.6, 4.4, T, H, wallC, 1.2, 3.2, 2.35);
    kit.wallSeg(9.6, 4.4, 9.6, 5.6, T, H, wallC);
    kit.wallSeg(3.2, 5.6, 8.6, 5.6, T, H, wallC, 1.2, 2.3, 2.15);
    kit.wallSeg(8.6, 5.6, 8.6, D, T, H, wallC);
    // the doorway from the kitchen straight into the back room sits east of the
    // kitchen table, so the table never stands in the way of the opening
    kit.wallSeg(9.6, 4.4, 15, 4.4, T, H, wallC, 2.6, 3.9, 2.35);
    kit.wallSeg(11.8, 5.6, 11.8, D, T, H, wallC);
    kit.wallSeg(8.6, 5.6, 11.8, 5.6, T, H, wallC, 0.9, 1.95, 2.1);
    kit.ceilings.push({ minX: 0, maxX: W, minZ: 0, maxZ: D, y: H });
    b.box(G.low, T + 0.01, 0, D / 2, 0.07, 0.22, D - 0.4, 0, trim);
    b.box(G.low, W - T - 0.01, 0, D / 2, 0.07, 0.22, D - 0.4, 0, trim);
    b.box(G.low, W / 2, 0, T + 0.01, W - 0.4, 0.22, 0.07, 0, trim);
    b.box(G.low, W / 2, 0, D - T - 0.01, W - 0.4, 0.22, 0.07, 0, trim);
    b.box(G.low, 6.4, 0, 5.6 - T / 2 - 0.005, 2.4, 2.15, 0.03, 0, accent);
    b.box(G.low, 3.2 + T / 2 + 0.005, 0, 4.3, 0.03, 2.15, 2.4, 0, accent);
    kit.light(1.6, H - 0.06, 1.5, 0.3);
    kit.light(6.3, H - 0.06, 2.6, 0.4);
    kit.light(12.2, H - 0.06, 2.0, 0.36);
    kit.light(5.9, H - 0.06, 7.8, 0.36);
    kit.light(10.2, H - 0.06, 7.9, 0.32);
    kit.light(13.4, H - 0.06, 7.2, 0.32);
    function floorLamp(x, z) {
      b.box(G.pill, x, 0, z, 0.12, 1.55, 0.12, 0, rgb(PAL.lamp));
      b.box(G.pill, x, 1.5, z, 0.42, 0.32, 0.42, 0, rgb(PAL.lampWarm));
    }
    // entry
    kit.door(0.14, 1.5, Math.PI / 2, 'EXIT TO HALLWAY', 'exitApt', PAL.door);
    b.box(G.low, 0.5, 0, 2.4, 0.55, 0.45, 1.1, 0, wood);
    b.box(G.low, 0.5, 0.45, 2.4, 0.5, 0.12, 1.05, 0, cushionC);
    b.box(G.low, 1.7, 0, 0.28, 1.2, 0.06, 0.55, 0, rgb(PAL.dark));
    b.box(G.pill, 2.85, 0, 0.55, 0.14, 1.7, 0.14, 0, woodDark);
    b.box(G.low, 2.85, 1.5, 0.55, 0.7, 0.12, 0.5, 0, woodDark);
    b.box(G.low, 2.85, 1.0, 0.55, 0.42, 0.5, 0.35, 0, fabC);
    b.box(G.low, 2.55, 1.25, 3.0 - T - 0.05, 0.7, 0.9, 0.06, 0, accent);
    // living room
    b.box(G.low, 6.4, 0.01, 2.9, 4.4, 0.05, 3.2, 0, rugC);
    b.box(G.box, 6.4, 0, 0.62, 3.1, 0.48, 1.1, 0, sofaC);
    b.box(G.low, 6.4, 0.48, 0.42, 3.0, 0.72, 0.42, 0, sofaC);
    b.box(G.low, 4.86, 0.3, 0.72, 0.36, 0.7, 1.05, 0, sofaC);
    b.box(G.low, 7.94, 0.3, 0.72, 0.36, 0.7, 1.05, 0, sofaC);
    b.box(G.low, 5.6, 0.48, 0.82, 1.25, 0.26, 0.85, 0, cushionC);
    b.box(G.low, 7.0, 0.48, 0.82, 1.25, 0.26, 0.85, 0, cushionC);
    b.box(G.low, 5.2, 0.72, 0.58, 0.55, 0.5, 0.2, -0.15, fabC);
    b.box(G.low, 7.5, 0.72, 0.58, 0.55, 0.5, 0.2, 0.12, rgb(PAL.cushion[0]));
    b.box(G.low, 6.4, 0.34, 2.85, 1.5, 0.14, 0.8, 0, woodDark);
    b.box(G.low, 6.4, 0, 2.85, 1.2, 0.34, 0.6, 0, wood);
    b.box(G.pill, 6.0, 0.48, 2.85, 0.22, 0.22, 0.22, 0, rgb(PAL.paper));
    b.box(G.low, 6.4, 0, 5.5, 2.6, 0.62, 0.55, 0, woodDark);
    b.box(G.box, 6.4, 0.78, 5.47, 2.35, 1.4, 0.14, 0, rgb(PAL.tv));
    b.box(G.low, 6.4, 0.96, 5.4, 2.05, 1.05, 0.05, 0, rgb(PAL.screen));
    b.box(G.low, 6.4, 0.62, 5.5, 1.4, 0.1, 0.42, 0, trim);
    b.box(G.box, 8.4, 0, 3.4, 1.0, 0.46, 1.0, -0.5, rgb(PAL.sofa[(seed + 1) % PAL.sofa.length]));
    b.box(G.low, 8.4, 0.46, 3.96, 1.0, 0.65, 0.3, -0.5, rgb(PAL.sofa[(seed + 1) % PAL.sofa.length]));
    b.box(G.low, 3.45, 0, 3.1, 0.34, 1.9, 1.2, 0, wood);
    for (let i = 0; i < 4; i++) {
      b.box(G.low, 3.34, 0.3 + i * 0.42, 3.1, 0.3, 0.06, 1.1, 0, woodDark);
      const bc = [PAL.awning[0], PAL.awning[1], PAL.awning[2], PAL.awning[3], PAL.cushion[i % 4]];
      for (let q = 0; q < 5; q++) {
        b.box(G.low, 3.3, 0.36 + i * 0.42, 2.68 + q * 0.2, 0.22, 0.3 + ((q + i) % 3) * 0.05, 0.14, 0, rgb(bc[q % bc.length]));
      }
    }
    b.box(G.low, 9.2, 0, 0.65, 0.55, 0.55, 0.55, 0, rgb(PAL.pot));
    b.add(G.ball, 9.2, 1.25, 0.65, 0.6, 0.75, 0.6, 0, rgb(PAL.plant));
    b.add(G.ball, 9.45, 1.75, 0.55, 0.4, 0.5, 0.4, 0, rgb(PAL.plant));
    floorLamp(3.75, 0.75);
    b.box(G.low, 6.4, 1.15, 0.14, 1.8, 1.25, 0.08, 0, rgb(PAL.glass));
    b.box(G.low, 6.4, 1.1, 0.16, 2.0, 0.1, 0.12, 0, rgb(PAL.white));
    b.box(G.low, 6.4, 2.42, 0.16, 2.0, 0.1, 0.12, 0, rgb(PAL.white));
    b.box(G.low, 6.4, 1.2, 0.24, 0.1, 1.3, 0.1, 0, rgb(PAL.white));
    b.box(G.low, 5.32, 1.15, 0.16, 0.14, 1.3, 0.12, 0, rgb(PAL.white));
    b.box(G.low, 7.48, 1.15, 0.16, 0.14, 1.3, 0.12, 0, rgb(PAL.white));
    // kitchen
    b.box(G.low, 12.3, 0.005, 2.2, 5.0, 0.03, 4.0, 0, rgb(PAL.blueTile));
    b.box(G.low, 12.3, 0, 0.55, 5.0, 0.86, 0.72, 0, rgb(PAL.white));
    b.box(G.low, 12.3, 0.86, 0.55, 5.05, 0.1, 0.78, 0, woodDark);
    for (let i = 0; i < 8; i++) b.box(G.low, 10.1 + i * 0.6, 0.2, 0.2, 0.5, 0.62, 0.06, 0, wood);
    b.box(G.low, 11.2, 0.9, 0.55, 1.0, 0.14, 0.5, 0, rgb(PAL.steel));
    b.box(G.low, 11.2, 0.94, 0.55, 0.8, 0.06, 0.38, 0, rgb(PAL.dark));
    b.box(G.pill, 11.2, 0.98, 0.25, 0.12, 0.42, 0.12, 0, rgb(PAL.steel));
    b.box(G.pill, 11.2, 1.36, 0.4, 0.1, 0.12, 0.36, 0, rgb(PAL.steel));
    b.box(G.box, 13.4, 0, 0.55, 1.05, 0.88, 0.74, 0, rgb(PAL.steel));
    b.box(G.low, 13.4, 0.88, 0.55, 1.0, 0.08, 0.68, 0, rgb(PAL.dark));
    for (let bx = 0; bx < 2; bx++) for (let bz = 0; bz < 2; bz++) {
      b.box(G.pill, 13.15 + bx * 0.5, 0.96, 0.38 + bz * 0.34, 0.34, 0.05, 0.34, 0, rgb(PAL.dark));
    }
    b.box(G.low, 13.4, 1.85, 0.35, 1.2, 0.5, 0.6, 0, rgb(PAL.steel));
    b.box(G.box, 14.45, 0, 1.9, 1.0, 2.15, 1.0, 0, rgb(PAL.steel));
    b.box(G.low, 13.93, 0.95, 1.9, 0.08, 0.5, 0.16, 0, rgb(PAL.dark));
    b.box(G.low, 13.93, 0.4, 1.9, 0.08, 0.5, 0.16, 0, rgb(PAL.dark));
    b.box(G.low, 11.7, 1.65, 0.32, 3.0, 0.75, 0.42, 0, rgb(PAL.white));
    for (let i = 0; i < 4; i++) b.box(G.low, 10.5 + i * 0.75, 1.7, 0.1, 0.12, 0.5, 0.06, 0, wood);
    b.box(G.low, 13.4, 1.62, 0.6, 0.9, 0.5, 0.45, 0, rgb(PAL.dark));
    b.box(G.low, 13.4, 1.7, 0.37, 0.6, 0.32, 0.05, 0, rgb(PAL.screen));
    b.box(G.box, 11.0, 0, 2.9, 1.5, 0.08, 1.1, 0, wood);
    b.box(G.pill, 11.0, 0, 2.9, 0.22, 0.72, 0.22, 0, woodDark);
    b.add(G.ball, 11.0, 0.86, 2.9, 0.16, 0.14, 0.16, 0, rgb(PAL.pot));
    b.add(G.ball, 11.0, 1.02, 2.9, 0.28, 0.24, 0.28, 0, rgb(PAL.plant));
    // the bar stools sit against the ends of the kitchen table, clear of the
    // doorway from the living room
    b.box(G.low, 10.0, 0, 3.0, 0.48, 0.48, 0.48, 0, wood);
    b.box(G.low, 10.0, 0.44, 3.0, 0.62, 0.16, 0.62, 0, cushionC);
    b.box(G.low, 12.1, 0, 3.0, 0.48, 0.48, 0.48, 0, wood);
    b.box(G.low, 12.1, 0.44, 3.0, 0.62, 0.16, 0.62, 0, cushionC);
    b.box(G.pill, 10.1, 0, 3.9, 0.5, 0.72, 0.5, 0, rgb(PAL.steel));
    b.box(G.low, 12.4, 1.15, 0.14, 1.8, 1.2, 0.07, 0, rgb(PAL.glass));
    // bedroom
    b.box(G.box, 5.7, 0, 9.0, 2.1, 0.42, 2.3, 0, woodDark);
    b.box(G.box, 5.7, 0.42, 9.0, 1.95, 0.36, 2.15, 0, rgb(PAL.white));
    b.box(G.low, 5.7, 0.62, 9.55, 2.0, 0.16, 1.3, 0, rgb(PAL.fabric[(seed + 2) % PAL.fabric.length]));
    b.box(G.low, 5.25, 0.78, 8.2, 0.85, 0.22, 0.55, 0, rgb(PAL.white));
    b.box(G.low, 6.15, 0.78, 8.2, 0.85, 0.22, 0.55, 0, rgb(PAL.white));
    b.box(G.box, 5.7, 0, 10.12, 2.3, 1.25, 0.3, 0, woodDark);
    b.box(G.box, 4.25, 0, 9.9, 0.7, 0.62, 0.65, 0, wood);
    b.box(G.pill, 4.25, 0.62, 9.9, 0.3, 0.4, 0.3, 0, rgb(PAL.lampWarm));
    b.box(G.box, 7.15, 0, 9.9, 0.7, 0.62, 0.65, 0, wood);
    b.box(G.pill, 7.15, 0.62, 9.9, 0.3, 0.4, 0.3, 0, rgb(PAL.lampWarm));
    b.box(G.box, 8.3, 0, 8.0, 0.6, 1.15, 1.7, 0, wood);
    b.box(G.low, 8.0, 1.15, 8.0, 0.08, 0.9, 1.25, 0, rgb(PAL.glass));
    for (let i = 0; i < 3; i++) b.box(G.low, 7.98, 0.18 + i * 0.32, 8.0, 0.06, 0.24, 0.5, 0, woodDark);
    b.box(G.low, 5.6, 0.01, 7.3, 2.6, 0.05, 1.9, 0, rgb(PAL.rug[(seed + 1) % PAL.rug.length]));
    b.box(G.low, 3.8, 0, 9.9, 0.5, 0.5, 0.5, 0, rgb(PAL.pot));
    b.add(G.ball, 3.8, 1.0, 9.9, 0.55, 0.7, 0.55, 0, rgb(PAL.plant));
    b.box(G.low, 5.7, 1.2, 9.9, 1.7, 1.25, 0.07, 0, rgb(PAL.glass));
    b.box(G.low, 5.7, 1.15, 9.82, 1.9, 0.1, 0.12, 0, rgb(PAL.white));
    b.box(G.low, 4.75, 1.2, 9.78, 0.36, 1.5, 0.1, 0, rgb(PAL.fabric[(seed + 3) % PAL.fabric.length]));
    b.box(G.low, 6.65, 1.2, 9.78, 0.36, 1.5, 0.1, 0, rgb(PAL.fabric[(seed + 3) % PAL.fabric.length]));
    b.box(G.low, 4.0, 1.5, 5.72 + T / 2, 0.9, 0.7, 0.06, 0, rgb(PAL.cushion[(seed + 1) % PAL.cushion.length]));
    b.box(G.low, 4.0, 1.58, 5.74 + T / 2, 0.6, 0.44, 0.04, 0, rgb(PAL.paper));
    // bathroom
    b.box(G.low, 10.2, 0.005, 8.0, 3.0, 0.03, 4.4, 0, rgb(PAL.blueTile));
    b.box(G.box, 9.5, 0, 9.6, 1.55, 0.62, 1.5, 0, rgb(PAL.white));
    b.box(G.box, 9.5, 0.3, 9.6, 1.25, 0.34, 1.2, 0, rgb(PAL.blueTile));
    b.box(G.pill, 9.5, 0.95, 8.95, 0.18, 0.2, 0.18, 0, rgb(PAL.steel));
    b.box(G.pill, 11.05, 0, 6.6, 0.7, 0.45, 0.7, 0, rgb(PAL.white));
    b.box(G.low, 11.4, 0, 6.6, 0.35, 0.8, 0.6, 0, rgb(PAL.white));
    b.box(G.box, 9.0, 0, 6.1, 0.8, 0.85, 1.1, 0, rgb(PAL.white));
    b.box(G.pill, 9.0, 0.85, 6.1, 0.6, 0.14, 0.8, 0, rgb(PAL.steel));
    b.box(G.low, 8.67, 1.2, 6.1, 0.06, 0.95, 0.8, 0, rgb(PAL.glass));
    b.box(G.pill, 8.72, 0.95, 6.1, 0.1, 0.3, 0.12, 0, rgb(PAL.steel));
    b.box(G.pill, 11.68, 1.35, 8.0, 0.08, 0.08, 0.8, 0, rgb(PAL.steel));
    b.box(G.low, 11.6, 0.8, 7.8, 0.1, 0.62, 0.4, 0, rgb(PAL.fabric[seed % PAL.fabric.length]));
    b.box(G.low, 10.2, 0, 6.0, 0.8, 0.06, 0.5, 0, rgb(PAL.rug[seed % PAL.rug.length]));
    // den
    b.box(G.box, 13.3, 0, 9.3, 2.0, 0.42, 1.3, 0, woodDark);
    b.box(G.box, 13.3, 0.42, 9.3, 1.85, 0.28, 1.15, 0, rgb(PAL.fabric[(seed + 1) % PAL.fabric.length]));
    b.box(G.low, 13.9, 0.7, 9.3, 0.55, 0.24, 0.6, 0, rgb(PAL.white));
    b.box(G.low, 14.45, 0.7, 6.6, 0.75, 0.1, 1.8, 0, wood);
    b.box(G.low, 14.5, 0, 5.9, 0.55, 0.7, 0.12, 0, woodDark);
    b.box(G.low, 14.5, 0, 7.3, 0.55, 0.7, 0.12, 0, woodDark);
    b.box(G.low, 14.35, 0.8, 6.6, 0.5, 0.34, 1.1, 0, rgb(PAL.screen));
    b.box(G.box, 13.4, 0, 6.6, 0.55, 0.46, 0.55, 0, rgb(0x7e8790));
    b.box(G.low, 13.4, 0.46, 6.6, 0.55, 0.5, 0.12, 0, rgb(0x7e8790));
    b.box(G.low, 12.05, 0, 8.7, 0.35, 1.7, 1.3, 0, wood);
    for (let i = 0; i < 3; i++) b.box(G.low, 12.2, 0.34 + i * 0.44, 8.7, 0.06, 0.3, 1.1, 0, rgb(PAL.awning[i % 4]));
    b.box(G.low, 13.3, 0.01, 7.4, 2.4, 0.05, 2.2, 0, rgb(PAL.rug[(seed + 2) % PAL.rug.length]));
    b.box(G.low, 14.86, 1.2, 8.0, 0.07, 1.25, 1.7, 0, rgb(PAL.glass));
    b.box(G.low, 14.78, 1.15, 8.0, 0.12, 0.1, 1.9, 0, rgb(PAL.white));
    // colliders
    function col(x, z, hw, hd, yaw) { kit.colliders.push({ x: x, z: z, hw: hw, hd: hd, yaw: yaw || 0 }); }
    col(6.4, 0.75, 1.6, 0.6); col(6.4, 2.85, 0.8, 0.45); col(6.4, 5.45, 1.3, 0.32);
    col(8.4, 3.4, 0.6, 0.6, -0.5); col(3.45, 3.1, 0.22, 0.65); col(9.2, 0.65, 0.35, 0.35);
    col(3.75, 0.75, 0.2, 0.2); col(12.3, 0.55, 2.55, 0.42); col(13.4, 0.55, 0.56, 0.42);
    col(14.45, 1.9, 0.55, 0.55); col(11.0, 2.9, 0.8, 0.6); col(10.0, 3.0, 0.3, 0.3);
    col(12.1, 3.0, 0.3, 0.3); col(10.1, 3.9, 0.3, 0.3); col(5.7, 9.05, 1.1, 1.2);
    col(4.25, 9.9, 0.4, 0.36); col(7.15, 9.9, 0.4, 0.36); col(8.3, 8.0, 0.35, 0.9);
    col(3.8, 9.9, 0.3, 0.3); col(9.5, 9.6, 0.8, 0.8); col(11.05, 6.6, 0.45, 0.4);
    col(9.0, 6.1, 0.45, 0.6); col(13.3, 9.3, 1.05, 0.7); col(14.45, 6.6, 0.45, 0.95);
    col(13.4, 6.6, 0.35, 0.35); col(12.05, 8.7, 0.25, 0.7); col(0.5, 2.4, 0.35, 0.6);
    col(2.85, 0.55, 0.2, 0.3);
    kit.bounds = { minX: 0.2, maxX: W - 0.2, minZ: 0.2, maxZ: D - 0.2 };
    kit.spawn = { x: 1.5, z: 1.65, yaw: -Math.PI / 2 };
    return kit;
  }

  // ---- the corner deli / bodega interior (ground-floor shops): checker
  // linoleum floor, glass-door drink coolers, grocery shelves, checkout
  // counter with sneeze guard, register, slicer, steam table, coffee machine,
  // ATM, chip rack, beer cases, drop ceiling with fluorescent tubes
  function makeBodega(bld, label, shopIdx) {
    const kit = new InteriorKit();
    const G = geos();
    const b = kit.b;
    const seed = hashStr(bld.seed + '|deli|' + shopIdx);
    const rng = makeRng(seed);
    const H = 3.1, T = 0.22, W = 9.4, D = 12.6;
    const wallC = rgb(PAL.wall[0]), accent = rgb(0xbcd0d6), ceilC = rgb(0xd9d5c8);
    const tile1 = rgb(0xe6e2d4), tile2 = rgb(0xc7c2ae);
    const green = rgb(0x2f7a4a), red = rgb(0xb23a34), yellow = rgb(0xd9b23a), blue = rgb(0x2f5f9a);
    const steel = rgb(PAL.steel), glassC = rgb(PAL.glass), dark = rgb(PAL.dark);
    // textured tile floor (real tile size), painted plaster walls (textured by
    // wallSeg) and ceiling
    kit.tex.floor.uvFloor(0, 0, W, D, 0.004, 1.6, [0.97, 0.95, 0.9]);
    kit.tex.ceil.uvFloor(0, 0, W, D, H - 0.002, 2.0, [0.95, 0.95, 0.93], true);
    // updated checker linoleum floor (0.8 m tiles) under the tile texture seam
    const TS = 0.8;
    for (let i = 0; i < Math.ceil(W / TS); i++) {
      for (let j = 0; j < Math.ceil(D / TS); j++) {
        const x0 = i * TS, z0 = j * TS;
        b.box(G.plain, x0 + TS / 2, -0.06, z0 + TS / 2, Math.min(TS, W - x0), 0.06, Math.min(TS, D - z0), 0, (i + j) % 2 ? tile1 : tile2);
      }
    }
    // walls with a tiled wainscot, drop ceiling and fluorescent tubes
    kit.wallSeg(0, 0, 0, D, T, H, wallC);
    kit.wallSeg(W, 0, W, D, T, H, wallC);
    kit.wallSeg(0, 0, W, 0, T, H, wallC);
    kit.wallSeg(0, D, W, D, T, H, wallC);
    b.box(G.low, W / 2, 0, T / 2 + 0.01, W - 0.3, 1.2, 0.05, 0, accent);
    b.box(G.low, T / 2 + 0.01, 0, D / 2, 0.05, 1.2, D - 0.3, 0, accent);
    b.box(G.low, W - T / 2 - 0.01, 0, D / 2, 0.05, 1.2, D - 0.3, 0, accent);
    b.box(G.low, W / 2, H, D / 2, W + T, 0.12, D + T, 0, ceilC);
    for (let z = 2.2; z < D; z += 2.6) b.box(G.plain, W / 2, H - 0.02, z, W - 0.8, 0.04, 0.06, 0, rgb(0x8f8b7e));
    for (const lz of [2.4, 6.2, 10.0]) {
      kit.lights.box(G.plain, W / 2 - 0.95, H - 0.1, lz, 1.4, 0.06, 0.16, 0, rgb(0xffffff));
      kit.lights.box(G.plain, W / 2 + 0.95, H - 0.1, lz, 1.4, 0.06, 0.16, 0, rgb(0xffffff));
      kit.light(W / 2 - 0.95, H - 0.16, lz, 0.2);
      kit.light(W / 2 + 0.95, H - 0.16, lz, 0.2);
    }
    // back wall: four glass-door drink coolers full of coloured drinks
    for (let i = 0; i < 4; i++) {
      const cx = 1.55 + i * 2.05, cz = D - 0.62;
      // hollow cabinet (sides, top, base and a lit back panel): a solid box
      // would hide every drink inside it
      b.box(G.low, cx - 0.94, 0, cz, 0.08, 2.22, 0.9, 0, steel);
      b.box(G.low, cx + 0.94, 0, cz, 0.08, 2.22, 0.9, 0, steel);
      b.box(G.low, cx, 2.12, cz, 1.96, 0.1, 0.9, 0, steel);
      b.box(G.low, cx, 0, cz, 1.96, 0.12, 0.9, 0, steel);
      b.box(G.low, cx, 0.12, cz + 0.42, 1.8, 2.0, 0.06, 0, rgb(0xeceadf));
      for (let r = 0; r < 4; r++) {
        const yy = 0.3 + r * 0.44;
        b.box(G.low, cx, yy, cz - 0.02, 1.7, 0.04, 0.38, 0, rgb(0xcac6b8));
        for (let k = 0; k < 6; k++) {
          const bc = [red, yellow, green, blue, rgb(0xd9752f), rgb(0x7a3d8f)][(i + r + k) % 6];
          b.box(G.pill, cx - 0.68 + k * 0.27, yy + 0.04, cz - 0.02, 0.13, 0.34, 0.13, 0, bc);
        }
        b.box(G.plain, cx, yy + 0.1, cz - 0.22, 1.55, 0.05, 0.02, 0, rgb(0xf4f1e6));
      }
      // glass door frame (thin mullions, so the coloured drinks show through)
      b.box(G.low, cx - 0.86, 0.12, cz - 0.47, 0.07, 1.9, 0.05, 0, steel);
      b.box(G.low, cx + 0.86, 0.12, cz - 0.47, 0.07, 1.9, 0.05, 0, steel);
      b.box(G.low, cx, 0.12, cz - 0.47, 0.05, 1.9, 0.05, 0, steel);
      b.box(G.low, cx, 0.12, cz - 0.47, 1.79, 0.08, 0.05, 0, steel);
      b.box(G.low, cx, 1.94, cz - 0.47, 1.79, 0.08, 0.05, 0, steel);
      b.box(G.pill, cx + 0.72, 0.85, cz - 0.5, 0.05, 0.5, 0.05, 0, steel);
      b.box(G.low, cx, 2.15, cz - 0.48, 1.95, 0.16, 0.06, 0, rgb(0xf2efe4));
      kit.colliders.push({ x: cx, z: cz, hw: 0.98, hd: 0.46, yaw: 0 });
    }
    // left wall: grocery shelves stocked with goods
    for (const sz of [3.0, 6.0, 9.0]) {
      b.box(G.low, T + 0.3, 0, sz, 0.6, 0.25, 2.5, 0, rgb(0x7a7f7a));
      b.box(G.low, T + 0.3, 1.85, sz, 0.6, 0.12, 2.5, 0, rgb(0x7a7f7a));
      for (let r = 0; r < 3; r++) {
        const yy = 0.3 + r * 0.5;
        b.box(G.low, T + 0.3, yy, sz, 0.56, 0.05, 2.4, 0, rgb(0xb9b6a8));
        for (let k = 0; k < 9; k++) {
          const pc = [red, yellow, green, blue, rgb(0xd9752f), rgb(0xe8e4d6), rgb(0x7a3d8f)][(r * 3 + k + shopIdx) % 7];
          const ph = 0.22 + ((k + r) % 3) * 0.06;
          b.box(G.low, T + 0.3, yy + 0.05, sz - 1.05 + k * 0.26, 0.32, ph, 0.2, 0, pc);
        }
      }
      kit.colliders.push({ x: T + 0.3, z: sz, hw: 0.3, hd: 1.25, yaw: 0 });
    }
    // checkout counter: striped front, sneeze guard, register, slicer,
    // steam table and coffee machine
    const cx0 = 5.3, cx1 = 8.4, czc = 5.0, cw = cx1 - cx0, cd = 0.95;
    b.box(G.box, (cx0 + cx1) / 2, 0, czc, cw, 0.92, cd, 0, rgb(0xe8e4d6));
    b.box(G.low, (cx0 + cx1) / 2, 0.9, czc, cw + 0.08, 0.08, cd + 0.08, 0, rgb(0x7a5c42));
    for (let k = 0; k < 5; k++) b.box(G.plain, cx0 + 0.3 + k * 0.62, 0.12, czc - cd / 2 - 0.02, 0.54, 0.62, 0.03, 0, k % 2 ? yellow : red);
    for (const px of [cx0 + 0.3, (cx0 + cx1) / 2, cx1 - 0.3]) b.box(G.pill, px, 0.98, czc - cd / 2 + 0.12, 0.05, 0.5, 0.05, 0, steel);
    b.box(G.low, (cx0 + cx1) / 2, 1.46, czc - cd / 2 + 0.14, cw - 0.5, 0.48, 0.04, 0, rgb(0xbfd5dd));
    b.box(G.low, cx1 - 0.7, 0.98, czc, 0.5, 0.34, 0.45, 0, dark);
    b.box(G.low, cx1 - 0.7, 1.28, czc - 0.05, 0.4, 0.16, 0.06, 0, rgb(0x2f6f8a));
    b.box(G.low, cx1 - 1.35, 0.98, czc, 0.42, 0.3, 0.4, 0, rgb(0x4a4f52));
    b.box(G.pill, cx0 + 0.85, 0.98, czc + 0.05, 0.34, 0.4, 0.34, 0, steel);
    b.box(G.low, cx0 + 0.85, 1.34, czc + 0.05, 0.4, 0.12, 0.4, 0, steel);
    b.box(G.box, cx0 + 2.2, 0.98, czc, 1.2, 0.22, 0.5, 0, steel);
    for (let k = 0; k < 3; k++) b.box(G.low, cx0 + 1.75 + k * 0.4, 1.02, czc, 0.32, 0.16, 0.4, 0, k === 1 ? rgb(0x8a4a2a) : rgb(0x6f6a62));
    b.box(G.box, cx0 + 0.32, 0.98, czc + 0.12, 0.44, 0.55, 0.44, 0, rgb(0x3a3d40));
    b.box(G.pill, cx0 + 0.32, 1.02, czc - 0.12, 0.22, 0.18, 0.2, 0, rgb(0x5a3a22));
    kit.colliders.push({ x: (cx0 + cx1) / 2, z: czc, hw: cw / 2, hd: cd / 2, yaw: 0 });
    // ATM by the door, ice-cream freezer, chip rack and beer cases
    b.box(G.box, W - T - 0.25, 0, 2.2, 0.5, 1.7, 0.62, 0, rgb(0x3a4a5a));
    b.box(G.low, W - T - 0.53, 1.0, 2.2, 0.04, 0.4, 0.36, 0, rgb(0x9ac4d9));
    kit.colliders.push({ x: W - T - 0.25, z: 2.2, hw: 0.27, hd: 0.34, yaw: 0 });
    b.box(G.box, W - 0.75, 0, 8.6, 1.1, 0.86, 1.9, 0, rgb(0xe8e6dc));
    b.box(G.low, W - 0.75, 0.86, 8.6, 1.0, 0.06, 1.75, 0, rgb(0x8fb4c4));
    kit.colliders.push({ x: W - 0.75, z: 8.6, hw: 0.6, hd: 1.0, yaw: 0 });
    b.box(G.pill, 8.2, 0, 6.9, 0.07, 1.85, 0.07, 0, steel);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) {
      const bc = [yellow, rgb(0xd9752f), green, red, blue][(r + k) % 5];
      b.box(G.low, 8.2 - 0.34 + k * 0.34, 0.42 + r * 0.34, 6.9, 0.3, 0.32, 0.12, 0, bc);
    }
    kit.colliders.push({ x: 8.2, z: 6.9, hw: 0.44, hd: 0.2, yaw: 0 });
    for (let k = 0; k < 4; k++) b.box(G.box, 0.8, 0, 11.4, 0.52, k * 0.32, 0.42, k * 0.06, k % 2 ? yellow : red);
    for (let k = 0; k < 3; k++) b.box(G.low, 1.45, 0, 11.5, 0.5, 0.28, 0.4, k * 0.05, blue);
    kit.colliders.push({ x: 1.1, z: 11.4, hw: 0.75, hd: 0.35, yaw: 0 });
    // lottery and poster boards on the back wall
    for (const p of [[W / 2 - 0.5, 2.52, 0.9, 0.5, red], [W / 2 + 0.5, 2.52, 0.9, 0.5, yellow], [W / 2 + 0.5, 1.98, 0.7, 0.42, blue]]) {
      b.box(G.plain, p[0], p[1], D - T - 0.02, p[2], p[3], 0.03, 0, p[4]);
    }
    // the door to the street
    kit.door(1.6, 0.12, 0, 'EXIT TO STREET', 'exit', PAL.door);
    kit.ceilings.push({ minX: 0, maxX: W, minZ: 0, maxZ: D, y: H });
    kit.bounds = { minX: 0.3, maxX: W - 0.3, minZ: 0.3, maxZ: D - 0.3 };
    kit.spawn = { x: 1.6, z: 1.7, yaw: Math.PI };
    return kit;
  }

  // ---- Role Play runtime state
  const R = {
    active: false, ready: false, land: [], water: [], buildings: [], streets: [], terrain: null,
    bridges: [], props: [],
    time: 10.5, skyT: -1, day: 1,
    root: null, landName: null, nearestStreet: null, doorList: [], station: { x: 0, z: 0 },
    hillH: null, hCount: 0, HG: 6.0, hX0: -HALF, cellIn: null, flat: null,
    interior: null, enterables: [],
    modelPlan: [], modelDecks: [], flatironKey: '', bigModels: [],
    // the model row houses' stoops (real step profiles) and the flatiron
    // model's plaza, so she walks up the model's own steps and on its slab
    stoops: [], modelFlat: null
  };
  // real water: the holes cut out of the solid map floor
  function inWater(x, z) {
    const W = R.water;
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (x < w.bx0 - 0.02 || x > w.bx1 + 0.02 || z < w.bz0 - 0.02 || z > w.bz1 + 0.02) continue;
      if (!pointInRing(x, z, w.ring)) continue;
      let inHole = false;
      for (let h = 0; h < w.holes.length; h++) if (pointInRing(x, z, w.holes[h])) { inHole = true; break; }
      if (!inHole) return true;
    }
    return false;
  }
  // the whole map floor is land except where the real water is
  function inLand(x, z) {
    if (x < -EDGE || x > EDGE || z < -EDGE || z > EDGE) return false;
    return !inWater(x, z);
  }
  function landNameAt(x, z) {
    for (let i = 0; i < R.land.length; i++) if (pointInRing(x, z, R.land[i].ring)) return R.land[i].name;
    // the real shoreline is more detailed than the borough outline: a block
    // between them belongs to the borough whose outline is nearest
    let bn = '', bd = 1e9;
    for (let i = 0; i < R.land.length; i++) {
      const d = ringInfo(x, z, R.land[i].ring).d;
      if (d < bd) { bd = d; bn = R.land[i].name; }
    }
    return bd < 160 ? bn : '';
  }
  function hillAt(x, z) {
    if (!R.flat) return 0;
    const hCount = R.hCount, cw = hCount - 1;
    const fx = (x - R.hX0) / R.HG, fz = (z - R.hX0) / R.HG;
    if (fx < 0 || fz < 0 || fx >= cw || fz >= cw) return 0;
    const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz;
    if (!R.cellIn[iz * cw + ix]) return 0;
    const k = iz * hCount + ix;
    const v00 = R.flat[k], v10 = R.flat[k + 1], v01 = R.flat[k + hCount], v11 = R.flat[k + hCount + 1];
    if (ax + az <= 1) return v00 + ax * (v10 - v00) + az * (v01 - v00);
    return v11 + (1 - ax) * (v01 - v11) + (1 - az) * (v10 - v11);
  }
  function worldGroundY(x, z) { return BASE + hillAt(x, z); }
  function elevAt(x, z) { return R.terrain ? Math.max(0, R.terrain.at(lonOf(x), latOf(z))) : 0; }
  function insideObstacle(x, z, r) {
    // exact building footprints (no bounding boxes swallowing streets and
    // sidewalks), with the whole body radius so no part of her clips a wall
    const skin = 0.05 + (r || 0.42);
    for (let i = 0; i < R.buildings.length; i++) {
      const b = R.buildings[i];
      if (b.noCollide) continue;
      if (x < b.bx0 - skin || x > b.bx1 + skin || z < b.bz0 - skin || z > b.bz1 + skin) continue;
      // the real doorway: the one gap through the wall, where she walks in and
      // out of the building instead of being stopped by the footprint ring
      const d = b.door;
      if (d && b.roomOk !== false) {
        const ddx = x - d.x, ddz = z - d.z;
        const along = ddx * d.nz - ddz * d.nx;
        const across = ddx * d.nx + ddz * d.nz;
        // the doorway is a real passage through the wall: in to the room
        // behind it (deep enough to walk straight in and out, never stopped
        // at the wall line, with a little slack so no edge can wedge her)
        if (Math.abs(along) < 0.58 && across < 0.8 && across > -1.25) continue;
      }
      const ri = ringInfo(x, z, b.ring);
      if (ri.inside || ri.d < skin) return true;
    }
    return false;
  }
  function interiorFloor(x, z, feetY) {
    const I = R.interior;
    if (!I) return 0;
    const lp = kitLocal(I, x, z), lx = lp.x, lz = lp.z;
    const base = I.oy || 0;
    if (I.kit.ramps) {
      for (let i = 0; i < I.kit.ramps.length; i++) {
        const rp = I.kit.ramps[i];
        if (lx >= rp.minX && lx <= rp.maxX && lz >= rp.minZ && lz <= rp.maxZ) {
          return base + rp.y0 + (rp.y1 - rp.y0) * ((lz - rp.minZ) / (rp.maxZ - rp.minZ));
        }
      }
    }
    if (I.kit.flats) {
      // the storey she stands on: the highest floor at or below her feet, so a
      // slab over a room never lifts her onto it from underneath (a single-floor
      // room has one flat and reads exactly as it always did)
      const known = typeof feetY === 'number' && isFinite(feetY) && feetY < 500;
      let best = null, lowest = null;
      for (let i = 0; i < I.kit.flats.length; i++) {
        const fl = I.kit.flats[i];
        if (lx < fl.minX || lx > fl.maxX || lz < fl.minZ || lz > fl.maxZ) continue;
        const fy = base + fl.y;
        if (lowest === null || fy < lowest) lowest = fy;
        if (!known || fy <= feetY + 0.45) { if (best === null || fy > best) best = fy; }
      }
      if (best !== null) return best;
      if (lowest !== null) return lowest;
    }
    return base;
  }
  function insideHitObstacle(x, z, r, feetY) {
    const I = R.interior;
    if (!I) return false;
    const lp = kitLocal(I, x, z), lx = lp.x, lz = lp.z;
    // the open doorway on the street wall: walk straight in or out (the hole
    // is cut at x = shift, the room may sit off the door; a little slack at
    // the jambs so the edges never trap her)
    const dsh = (I.kit && typeof I.kit.shift === 'number') ? I.kit.shift : 0;
    if (Math.abs(lx - dsh) < 0.52 && lz > -1.1 && lz < 0.6) return false;
    const b = I.kit.bounds;
    if (lx < b.minX + r || lx > b.maxX - r || lz < b.minZ + r || lz > b.maxZ - r) return true;
    const list = I.kit.colliders;
    const fy = (typeof feetY === 'number') ? feetY - (I.oy || 0) : 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      // a collider may name the height it stands between (y0..y1, room metres):
      // the furniture of one storey then never blocks the floor above it
      if (c.y0 !== undefined && (fy + 0.1 > c.y1 || fy + 1.72 < c.y0)) continue;
      const dx = lx - c.x, dz = lz - c.z;
      const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0);
      const ex = dx * cs - dz * sn, ez = dx * sn + dz * cs;
      if (Math.abs(ex) < c.hw + r && Math.abs(ez) < c.hd + r) return true;
    }
    return false;
  }

  function interiorCeilingY(x, z, feetY) {
    const I = R.interior;
    if (!I || !I.kit.ceilings) return null;
    const lp = kitLocal(I, x, z), lx = lp.x, lz = lp.z;
    const base = I.oy || 0;
    let best = null;
    const list = I.kit.ceilings;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (lx < c.minX || lx > c.maxX || lz < c.minZ || lz > c.maxZ) continue;
      const cy = base + c.y;
      if (cy < (feetY || 0) + 1.2) continue;   // the ceiling of the floor we stand on
      if (best === null || cy < best) best = cy;
    }
    return best;
  }
  async function build() {
    reset();
    const G = geos();
    // PBR surfaces: the CC0 Poly Haven 1K sets already in the repo (diffuse +
    // OpenGL normal + roughness) — asphalt road, concrete pavement, red brick,
    // dark brick, NYCHA tan brick, concrete panels, concrete roof, interior
    // floor and interior painted wall — plus the drawn glass curtain wall, the
    // drawn ground grain, wood door, wood floor and ceiling photos
    const PBR_DIR = 'assets/city-lights/tex/';
    const pbrNames = ['asphalt_04', 'concrete_pavement', 'wall_brick_001', 'brick_wall_04',
      'brick_wall_12', 'wall_concrete_005', 'floor_concrete_03', 'floor_antislip', 'wall_layers'];
    // Low graphics quality keeps only the colour map of each surface: the
    // normal and roughness maps of the nine city materials are 18 more maps
    // sitting in the phone's texture memory
    const liteMaps = (typeof state !== 'undefined' && state && state.graphicsQuality === 'low');
    const pbrP = Promise.all(pbrNames.map(function (nm) {
      return Promise.all([
        texLoad(PBR_DIR + nm + '_diff.jpg', true),
        liteMaps ? null : texLoad(PBR_DIR + nm + '_nor.jpg', false),
        liteMaps ? null : texLoad(PBR_DIR + nm + '_rough.jpg', false)
      ]).then(function (a) { return { diff: a[0], nor: a[1], rough: a[2] }; });
    })).catch(function () { return []; });
    const texP = Promise.all([
      skinTexture('textures/wood_door.jpg'),
      skinTexture('textures/wood_floor.jpg'),
      skinTexture('textures/ceiling.jpg')
    ]).then(function (t) { t.push(glassCurtainTexture(), groundDetailTexture()); return t; });
    const [boroLand, waterBodies, rawBuildings, rawStreets, texes, pbrs] = await Promise.all([
      loadLand(), loadWater().catch(function () { return []; }), loadBuildings(), loadStreets(),
      texP, pbrP
    ]);
    let terrain = null;
    try { terrain = await loadTerrain(); } catch (e) { terrain = null; }
    R.land = boroLand; R.water = waterBodies; R.terrain = terrain; R.streets = rawStreets;
    // the subway's real street entrance openings must be known before the
    // land, hills and sidewalk ribbons are built (they are cut out of them)
    if (global.RPSubway && global.RPSubway.startBuild) global.RPSubway.startBuild(R);
    // the big approved street rows replace whole runs of real buildings: their
    // rectangles are planned first, so the prisms under them are skipped below
    planBigModels(rawStreets, rawBuildings);
    const root = new THREE.Group();
    root.name = 'nyc-roleplay';
    mapWorldGroup.add(root);
    R.root = root;
    const clayMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    R.clayMat = clayMat;
    // a PBR surface material: diffuse + normal + roughness maps, matte
    // (metalness 0), still tinted by the per-building vertex colour
    function pbrMat(set) {
      if (!set || !set.diff) return new THREE.MeshLambertMaterial({ vertexColors: true });
      const m = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: set.diff,
        normalMap: set.nor || null,
        roughnessMap: set.rough || null,
        roughness: 1.0,
        metalness: 0.0
      });
      if (set.nor) m.normalScale.set(0.8, 0.8);
      return m;
    }
    const roadMat = pbrMat(pbrs[0]);
    const walkMat = pbrMat(pbrs[1]);
    // the sidewalk: real concrete slabs, scored joints every ~1.5 m, like the
    // city's own pavements (the ribbons' UVs are world metres / 3, so this 3 m
    // tile holds two slabs each way; the Poly Haven concrete photo sits under
    // the drawn joint grid)
    if (pbrs[1]) {
      const SZ = 512, cv = document.createElement('canvas');
      cv.width = cv.height = SZ;
      const g = cv.getContext('2d');
      const img = pbrs[1].diff && pbrs[1].diff.image;
      try { if (img && img.width) g.drawImage(img, 0, 0, SZ, SZ); } catch (_) {}
      g.fillStyle = 'rgba(166, 164, 158, 0.42)';
      g.fillRect(0, 0, SZ, SZ);
      const half = SZ / 2;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        g.fillStyle = ((i + j) % 2) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
        g.fillRect(i * half + 2, j * half + 2, half - 4, half - 4);
      }
      g.strokeStyle = 'rgba(54, 52, 48, 0.85)'; g.lineWidth = 4;
      g.beginPath();
      for (let k = 0; k <= 2; k++) { const p = k * half; g.moveTo(p, 0); g.lineTo(p, SZ); g.moveTo(0, p); g.lineTo(SZ, p); }
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 2;
      g.beginPath();
      for (let k = 0; k <= 2; k++) { const p = k * half + 4; g.moveTo(p, 0); g.lineTo(p, SZ); g.moveTo(0, p); g.lineTo(SZ, p); }
      g.stroke();
      for (let n = 0; n < 70; n++) {
        const x = (n * 97) % SZ, y = (n * 193) % SZ, r = 5 + (n % 7) * 4;
        g.fillStyle = (n % 2) ? 'rgba(86,82,76,0.05)' : 'rgba(255,255,255,0.04)';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      const slabTex = new THREE.CanvasTexture(cv);
      slabTex.wrapS = slabTex.wrapT = THREE.RepeatWrapping;
      slabTex.anisotropy = 4;
      if (THREE.sRGBEncoding !== undefined) slabTex.encoding = THREE.sRGBEncoding;
      walkMat.map = slabTex;
      walkMat.needsUpdate = true;
    }
    R.roadMat = roadMat; R.walkMat = walkMat;
    // 0 red brick, 1 dark brick, 2 NYCHA tan brick, 3 concrete panels, 4 glass
    const wallMats = [pbrMat(pbrs[2]), pbrMat(pbrs[3]), pbrMat(pbrs[4]), pbrMat(pbrs[5]),
      new THREE.MeshLambertMaterial({ vertexColors: true, map: texes[3] || null })];
    const roofMat = pbrMat(pbrs[6]);
    const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: texes[4] || null });
    // interior surfaces (bodegas and building hallways only, apartments keep
    // their own furniture look): floor tiles, painted plaster, ceiling panels
    R.floorMat = pbrMat(pbrs[7]);
    R.wallMatI = pbrMat(pbrs[8]);
    R.ceilMatI = new THREE.MeshLambertMaterial({ vertexColors: true, map: texes[2] || null });
    // CC0 doors (dark paneled wood) and apartment wood floors: the door faces
    // and the apartment interiors get the same real photo textures as the
    // buildings, in the same tones they already wear
    R.doorMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: texes[0] || null });
    R.woodFloorMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: texes[1] || null });
    const signMat = new THREE.MeshBasicMaterial({ map: signAtlasTexture() });
    R.signMat = signMat;
    const glowB = new Build();

    // sky dome: a low-poly dome with a drawn gradient between the horizon haze
    // and the sky; the day/night clock repaints it as the hours pass
    const skyGeo = new THREE.SphereGeometry(EDGE * 1.05, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const skyN = skyGeo.attributes.position.count;
    skyGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skyN * 3), 3));
    const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.name = 'nyc-sky-dome';
    skyMesh.renderOrder = -100;
    root.add(skyMesh);
    R.skyGeo = skyGeo; R.skyMesh = skyMesh;

    // water reaches the horizon under the fog
    const water = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.MeshLambertMaterial({ color: PAL.water }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.02;
    root.add(water);
    R.waterMat = water.material;
    R.waterMesh = water;

    // the map floor: one solid slab over the whole square, cut only where the
    // real water (Harlem River, Bronx Kill) actually is, with sloped clay
    // banks down into the water so nothing is ever floating over a gap
    const lb = new Build();
    const topCol = rgb(PAL.land), edgeCol = rgb(PAL.landEdge);
    const landRect = [[-EDGE, -EDGE], [EDGE, -EDGE], [EDGE, EDGE], [-EDGE, EDGE]];
    function landTop(ring2, holes) {
      const src = [ring2].concat(holes || []);
      const all = [], vec = [];
      for (let r = 0; r < src.length; r++) {
        let pts = src[r];
        if (pts.length > 3) {
          const pa = pts[0], pb = pts[pts.length - 1];
          if (pa[0] === pb[0] && pa[1] === pb[1]) pts = pts.slice(0, pts.length - 1);
        }
        vec.push(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
        for (let i = 0; i < pts.length; i++) all.push(pts[i]);
      }
      let faces = [];
      try { faces = THREE.ShapeUtils.triangulateShape(vec[0], vec.slice(1)); } catch (e) { faces = []; }
      for (let f = 0; f < faces.length; f++) {
        const a = faces[f][0], b = faces[f][1], c = faces[f][2];
        const ax = all[a][0], az = all[a][1], bx = all[b][0], bz = all[b][1], cx = all[c][0], cz = all[c][1];
        const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        const order = ny >= 0 ? [a, b, c] : [a, c, b];
        for (let q = 0; q < 3; q++) {
          const p = all[order[q]];
          lb.p.push(p[0], BASE, p[1]); lb.n.push(0, 1, 0); lb.c.push(topCol[0], topCol[1], topCol[2]);
        }
        const base = lb.v; lb.i.push(base, base + 1, base + 2); lb.v += 3;
      }
    }
    function landBank(ring2, into) {
      const m = ring2.length;
      if (m < 3) return;
      const A = signedArea(ring2);
      const dir = (A > 0 ? 1 : -1) * into;
      for (let i = 0; i < m; i++) {
        const p = ring2[i], q = ring2[(i + 1) % m];
        let ex = q[0] - p[0], ez = q[1] - p[1];
        const el = Math.hypot(ex, ez) || 1; ex /= el; ez /= el;
        const nx1 = ez * dir, nz1 = -ex * dir;
        const pOut = [p[0] + nx1 * 0.55, -0.06, p[1] + nz1 * 0.55];
        const qOut = [q[0] + nx1 * 0.55, -0.06, q[1] + nz1 * 0.55];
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
    }
    const waterOuter = [], waterIslands = [];
    R.water.forEach(function (W) {
      waterOuter.push(W.ring);
      (W.holes || []).forEach(function (h) { waterIslands.push(h); });
    });
    const landTopHoles = waterOuter.slice();
    if (global.RPSubway && global.RPSubway.landHoles) {
      const lh = global.RPSubway.landHoles();
      for (let i = 0; i < lh.length; i++) landTopHoles.push(lh[i]);
    }
    landTop(landRect, landTopHoles);
    landBank(landRect, 1);                      // the map edge, facing out
    waterOuter.forEach(function (r) { landBank(r, -1); });   // the real banks, facing the water
    waterIslands.forEach(function (r) { landTop(r, []); landBank(r, 1); });
    // the land is tiled below, after the bridge sides have joined the same
    // builder (the land and the bridge sides are one clay layer)

    // exact hills
    const HG = R.HG || 6.0, cw = Math.ceil(EDGE * 2 / HG);
    const hCount = cw + 1, hX0 = -EDGE;
    R.HG = HG; R.hCount = hCount; R.hX0 = hX0;
    const hillH = new Float32Array(hCount * hCount);
    const hillIn = new Uint8Array(hCount * hCount);
    for (let j = 0; j < hCount; j++) {
      for (let i = 0; i < hCount; i++) {
        const x = hX0 + i * HG, z = hX0 + j * HG, k = j * hCount + i;
        hillIn[k] = inLand(x, z) ? 1 : 0;
        hillH[k] = hillIn[k] ? elevAt(x, z) * VS : 0;
      }
    }
    const cellIn = new Uint8Array(cw * cw);
    for (let j = 0; j < cw; j++) {
      for (let i = 0; i < cw; i++) {
        const k = j * hCount + i;
        // a shoreline cell (even one corner on land) is drawn too: the terrain
        // runs down into the water instead of leaving a bare strip of the base
        // sheet along every bank
        cellIn[j * cw + i] = (hillIn[k] || hillIn[k + 1] || hillIn[k + hCount] || hillIn[k + hCount + 1]) ? 1 : 0;
      }
    }
    const flat = new Float32Array(hillH);
    for (let j = 0; j < hCount; j++) {
      for (let i = 0; i < hCount; i++) {
        const ci = i - 1, cj = j - 1;
        function cin(ii, jj) { return (ii >= 0 && jj >= 0 && ii < cw && jj < cw && cellIn[jj * cw + ii]) ? 1 : 0; }
        if (cin(ci, cj) && cin(ci + 1, cj) && cin(ci, cj + 1) && cin(ci + 1, cj + 1)) continue;
        // a corner in the river drops below the water plane: the bank slopes in
        flat[j * hCount + i] = hillIn[j * hCount + i] ? 0 : -0.32;
      }
    }
    R.cellIn = cellIn; R.flat = flat;
    // the drawn terrain meets the real shoreline: a grid vertex that is in the
    // river beside a land cell is pulled onto the nearest point of the real
    // water edge, so the riverbank is the smooth shoreline of the water data
    // instead of a staircase of 6 m grid squares (the walk grid above is
    // untouched: only the drawn mesh's vertex positions move)
    const snapX = new Float32Array(hCount * hCount);
    const snapZ = new Float32Array(hCount * hCount);
    for (let j = 0; j < hCount; j++) {
      for (let i = 0; i < hCount; i++) {
        const k = j * hCount + i;
        snapX[k] = hX0 + i * HG; snapZ[k] = hX0 + j * HG;
      }
    }
    const shoreNeed = new Uint8Array(hCount * hCount);
    for (let j = 0; j < cw; j++) {
      for (let i = 0; i < cw; i++) {
        if (!cellIn[j * cw + i]) continue;
        const ks = [j * hCount + i, j * hCount + i + 1, (j + 1) * hCount + i, (j + 1) * hCount + i + 1];
        for (let q = 0; q < 4; q++) if (!hillIn[ks[q]]) shoreNeed[ks[q]] = 1;
      }
    }
    const shoreSegs = [];
    R.water.forEach(function (W) {
      const r = W.ring;
      for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length];
        shoreSegs.push(p[0], p[1], q[0], q[1]);
      }
      (W.holes || []).forEach(function (h) {
        for (let i = 0; i < h.length; i++) {
          const p = h[i], q = h[(i + 1) % h.length];
          shoreSegs.push(p[0], p[1], q[0], q[1]);
        }
      });
    });
    for (let k = 0; k < shoreNeed.length; k++) {
      if (!shoreNeed[k]) continue;
      const px = snapX[k], pz = snapZ[k];
      let bx = px, bz = pz, bd = 1e9;
      for (let s = 0; s < shoreSegs.length; s += 4) {
        const x0 = shoreSegs[s], z0 = shoreSegs[s + 1], x1 = shoreSegs[s + 2], z1 = shoreSegs[s + 3];
        const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
        let t = l2 > 0 ? ((px - x0) * dx + (pz - z0) * dz) / l2 : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const qx = x0 + dx * t, qz = z0 + dz * t;
        const d = (qx - px) * (qx - px) + (qz - pz) * (qz - pz);
        if (d < bd) { bd = d; bx = qx; bz = qz; }
      }
      if (bd <= 144) { snapX[k] = bx; snapZ[k] = bz; }
    }
    const hb = new Build();
    const hillCol = rgb(PAL.land), hillCol2 = rgb(0xa9ae90);
    const vid = new Int32Array(hCount * hCount).fill(-1);
    const hillPos = [];
    for (let j = 0; j < cw; j++) {
      for (let i = 0; i < cw; i++) {
        if (!cellIn[j * cw + i]) continue;
        if (global.RPSubway && global.RPSubway.skipHillCell &&
            global.RPSubway.skipHillCell(hX0 + (i + 0.5) * HG, hX0 + (j + 0.5) * HG)) continue;
        const ks = [j * hCount + i, j * hCount + i + 1, (j + 1) * hCount + i, (j + 1) * hCount + i + 1];
        for (let q = 0; q < 4; q++) {
          const k = ks[q];
          if (vid[k] < 0) {
            vid[k] = hillPos.length / 3;
            const vx = snapX[k], vz = snapZ[k];
            hillPos.push(vx, BASE + flat[k], vz);
            const t = smooth01(flat[k] / 6);
            const cc = mixc(hillCol, hillCol2, t * 0.55);
            hb.c.push(cc[0], cc[1], cc[2]);
            hb.u.push(vx / 10, vz / 10);
          }
        }
        const a = vid[ks[0]], b = vid[ks[1]], c = vid[ks[2]], d = vid[ks[3]];
        hb.i.push(a, c, b, b, c, d);
      }
    }
    const hillGeo = new THREE.BufferGeometry();
    hillGeo.setAttribute('position', new THREE.Float32BufferAttribute(hillPos, 3));
    hillGeo.setAttribute('color', new THREE.BufferAttribute(hb.c.take(), 3));
    hillGeo.setAttribute('uv', new THREE.BufferAttribute(hb.u.take(), 2));
    hillGeo.setIndex(new THREE.BufferAttribute(hb.i.take(), 1));
    hillGeo.computeVertexNormals();
    hillGeo.computeBoundingSphere();
    addTiled(root, hillGeo, groundMat, 'nyc-hills', 300, 220);

    // streets: smooth ribbons (bridges lift over the river). Roads, sidewalks
    // and the painted markings are separate meshes, each with the right surface
    // the crowd for the railings and the sign atlas: the road, sidewalk and
    // paint meshes, and the bridge sides (girders + parapets) beneath them
    // the clay layers share one builder per cull distance: the land and the
    // bridge sides are one tiled layer, and the road paint, the real doors and
    // the street life are one tiled layer — one clay draw call per tile, with
    // the same vertices they were built with (no copy, no extra memory)
    const clayFarB = new Build();
    const sbWalk = new Build(), sbRoad = new Build(), sbMark = clayFarB, sbEdge = lb;
    const steelC = rgb(0x70767c), parapetC = rgb(0x9a958a);
    const roadCol = texes[0] ? [0.92, 0.92, 0.92] : rgb(PAL.road);
    const walkCol = texes[1] ? [0.97, 0.95, 0.93] : rgb(PAL.sidewalk);
    R.walkCol = walkCol;
    const crossProf = [[-0.5, 0.02], [-0.42, 0.06], [0, 0.08], [0.42, 0.06], [0.5, 0.02]];
    const markProf = [[-0.5, 0.0], [0.5, 0.0]];
    const lineY = rgb(0xd2bd62), lineW = rgb(0xdad7cd);
    const bridgeSlabC = rgb(0x8b8b85), bridgePierC = rgb(0x6f6f6a);
    function ribbon(bld, pts, width, prof, col, yOff, lift, uvDiv, caps, cut, noWater) {
      if (cut && global.RPSubway && global.RPSubway.subdivideForHoles) {
        const holes = global.RPSubway.sidewalkHoles ? global.RPSubway.sidewalkHoles() : null;
        if (holes && holes.length) {
          const sub = global.RPSubway.subdivideForHoles(pts, holes);
          if (sub && sub.length >= 2) pts = sub;
        }
      }
      const n = pts.length;
      if (n < 2) return;
      const ys = new Array(n);
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        ys[i] = inLand(p[0], p[1]) ? worldGroundY(p[0], p[1]) : -1;
      }
      let i = 0;
      while (i < n) {
        if (ys[i] >= 0) { i++; continue; }
        let a = i - 1, b = i;
        while (b < n && ys[b] < 0) b++;
        const ya = a >= 0 ? ys[a] : BASE, yb = b < n ? ys[b] : BASE;
        for (let k = i; k < b; k++) {
          const t = (k - a) / (b - a);
          ys[k] = lerp(ya, yb, t) + Math.sin(t * Math.PI) * (typeof lift === 'number' ? lift : 1.1);
        }
        i = b;
      }
      // miter joins: the cross-section at a bend is the shared bisector line of
      // the two segments either side of it (clamped at sharp corners), so the
      // two quads meet with no wedge-shaped gap on the outside of the bend and
      // no overlap on the inside — the asphalt stays one unbroken surface
      const jnx = new Array(n), jnz = new Array(n), jms = new Array(n);
      for (let k = 0; k < n; k++) {
        let ax = 0, az = 0, bx = 0, bz = 0;
        if (k > 0) {
          const l = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
          if (l > 1e-4) { ax = (pts[k][0] - pts[k - 1][0]) / l; az = (pts[k][1] - pts[k - 1][1]) / l; }
        }
        if (k < n - 1) {
          const l = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
          if (l > 1e-4) { bx = (pts[k + 1][0] - pts[k][0]) / l; bz = (pts[k + 1][1] - pts[k][1]) / l; }
        }
        if (!(ax || az)) { jnx[k] = bz; jnz[k] = -bx; jms[k] = 1; continue; }
        if (!(bx || bz)) { jnx[k] = az; jnz[k] = -ax; jms[k] = 1; continue; }
        const n0x = az, n0z = -ax, n1x = bz, n1z = -bx;
        let mx = n0x + n1x, mz = n0z + n1z;
        const ml = Math.hypot(mx, mz);
        if (ml < 1e-4) { jnx[k] = n0x; jnz[k] = n0z; jms[k] = 1; continue; }
        mx /= ml; mz /= ml;
        const c = mx * n0x + mz * n0z;
        jnx[k] = mx; jnz[k] = mz;
        jms[k] = 1 / Math.max(0.42, c);
      }
      for (let k = 0; k < n - 1; k++) {
        const p0 = pts[k], p1 = pts[k + 1];
        // the street ribbons stop at the water's edge: the bridge carries its
        // own asphalt slab across the span (drawn in the bridge pass)
        if (noWater && !inLand((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5)) continue;
        let dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        const l = Math.hypot(dx, dz); if (l < 1e-4) continue;
        dx /= l; dz /= l;
        const nx0 = jnx[k], nz0 = jnz[k], m0 = jms[k];
        const nx1 = jnx[k + 1], nz1 = jnz[k + 1], m1 = jms[k + 1];
        const y0off = (typeof yOff === 'function') ? yOff(p0) : yOff;
        const y1off = (typeof yOff === 'function') ? yOff(p1) : yOff;
        for (let q = 0; q < prof.length - 1; q++) {
          const o0 = prof[q][0] * width, o1 = prof[q + 1][0] * width;
          const h0 = prof[q][1], h1 = prof[q + 1][1];
          // every corner of the strip stands on the ground under that corner,
          // not the centreline's: across a slope the pavement lies on the hill
          // it crosses instead of being buried by it on the uphill side and
          // hanging over it on the downhill side, the exact height streetTopAt
          // gives her feet (a bridge span keeps its own lifted plane)
          const l0 = ys[k] >= 0, l1 = ys[k + 1] >= 0;
          const xa0 = p0[0] + nx0 * o0 * m0, za0 = p0[1] + nz0 * o0 * m0;
          const xa1 = p0[0] + nx0 * o1 * m0, za1 = p0[1] + nz0 * o1 * m0;
          const xb0 = p1[0] + nx1 * o0 * m1, zb0 = p1[1] + nz1 * o0 * m1;
          const xb1 = p1[0] + nx1 * o1 * m1, zb1 = p1[1] + nz1 * o1 * m1;
          const ga0 = (l0 && inLand(xa0, za0)) ? worldGroundY(xa0, za0) : ys[k];
          const ga1 = (l0 && inLand(xa1, za1)) ? worldGroundY(xa1, za1) : ys[k];
          const gb0 = (l1 && inLand(xb0, zb0)) ? worldGroundY(xb0, zb0) : ys[k + 1];
          const gb1 = (l1 && inLand(xb1, zb1)) ? worldGroundY(xb1, zb1) : ys[k + 1];
          const a0 = [xa0, ga0 + y0off + h0, za0];
          const a1 = [xa1, ga1 + y0off + h1, za1];
          const b0 = [xb0, gb0 + y1off + h0, zb0];
          const b1 = [xb1, gb1 + y1off + h1, zb1];
          if (cut && global.RPSubway && global.RPSubway.cutQuadByHoles) {
            // cut the strip quad exactly around the subway stair openings:
            // the parts outside every opening are emitted, the part over an
            // opening is dropped so the stairs show through it
            const parts = global.RPSubway.cutQuadByHoles(a0, a1, b0, b1);
            if (parts) {
              for (let pi = 0; pi < parts.length; pi++) {
                const poly = parts[pi];
                for (let t = 1; t + 1 < poly.length; t++) {
                  const tri = [poly[0], poly[t], poly[t + 1]];
                  for (let q2 = 0; q2 < 3; q2++) {
                    const vv = tri[q2];
                    bld.p.push(vv[0], vv[1], vv[2]);
                    bld.n.push(0, 1, 0);
                    bld.c.push(col[0], col[1], col[2]);
                    if (uvDiv) bld.u.push(vv[0] / uvDiv, vv[2] / uvDiv);
                  }
                  const base = bld.v; bld.i.push(base, base + 1, base + 2); bld.v += 3;
                }
              }
              continue;
            }
          }
          for (let t = 0; t < 6; t++) {
            const vv = t === 0 ? a0 : t === 1 ? b0 : t === 2 ? b1 : t === 3 ? a0 : t === 4 ? b1 : a1;
            bld.p.push(vv[0], vv[1], vv[2]);
            bld.n.push(0, 1, 0);
            bld.c.push(col[0], col[1], col[2]);
            if (uvDiv) bld.u.push(vv[0] / uvDiv, vv[2] / uvDiv);
          }
          const base = bld.v; bld.i.push(base, base + 1, base + 2, base + 3, base + 4, base + 5); bld.v += 6;
        }
      }
      // solid end walls close the kerb cross-section where a run stops at a
      // junction corner (the kerb ends in a face, never a hollow slit)
      if (caps) {
        for (let e = 0; e < 2; e++) {
          const kk = e === 0 ? 0 : n - 1;
          const p = pts[kk], pp = pts[e === 0 ? 1 : n - 2];
          let tx = p[0] - pp[0], tz = p[1] - pp[1];
          const tl = Math.hypot(tx, tz);
          if (tl < 1e-4 || ys[kk] < 0) continue;
          tx /= tl; tz /= tl;
          const nx = tz, nz = -tx;
          const yoff = (typeof yOff === 'function') ? yOff(p) : yOff;
          for (let q = 0; q < prof.length - 1; q++) {
            const h0 = prof[q][1], h1 = prof[q + 1][1];
            if (h0 < 0.055 && h1 < 0.055) continue;   // the dropped strip under the road
            const o0 = prof[q][0] * width, o1 = prof[q + 1][0] * width;
            // the same per-corner ground the strip itself follows, so the end
            // face closes the kerb right up to the drawn surface
            const cx0 = p[0] + nx * o0, cz0 = p[1] + nz * o0;
            const cx1 = p[0] + nx * o1, cz1 = p[1] + nz * o1;
            const gA = inLand(cx0, cz0) ? worldGroundY(cx0, cz0) : ys[kk];
            const gB = inLand(cx1, cz1) ? worldGroundY(cx1, cz1) : ys[kk];
            const yBaseA = gA + yoff - 0.07, yBaseB = gB + yoff - 0.07;
            const y0 = gA + yoff + h0, y1 = gB + yoff + h1;
            const A = [cx0, yBaseA, cz0];
            const B = [cx1, yBaseB, cz1];
            const C = [cx1, y1, cz1];
            const D = [cx0, y0, cz0];
            // both windings: the wall shows from either side of the corner
            const tri = [A, B, C, A, C, D, A, C, B, A, D, C];
            for (let t = 0; t < 12; t++) {
              const vv = tri[t];
              bld.p.push(vv[0], vv[1], vv[2]);
              bld.n.push(tx, 0, tz);
              bld.c.push(col[0], col[1], col[2]);
              if (uvDiv) bld.u.push(vv[0] / uvDiv, vv[2] / uvDiv);
            }
            const base = bld.v;
            for (let t = 0; t < 12; t += 3) bld.i.push(base + t, base + t + 1, base + t + 2);
            bld.v += 12;
          }
        }
      }
    }
    rawStreets.forEach(function (st, si) {
      // the ribbon follows the real hills: on a slope it is subdivided so the
      // street surface is always the ground she stands on (no sinking)
      const pts = followGround(st.pts);
      if (pts.length < 2) return;
      // bridge spans: the real water gap under the street, from the last land
      // point before the water to the first land point after it — the same
      // subdivided vertices the deck hump is drawn on, so the deck she walks
      // on and the deck she sees are the same hump (no sinking at the ends)
      {
        let bI = 0;
        while (bI < pts.length) {
          if (inLand(pts[bI][0], pts[bI][1])) { bI++; continue; }
          // the water run and the land vertices either side of it: the very
          // span the ribbon's deck hump is interpolated over (a = the last
          // land vertex, b = the first land vertex after the water)
          const aI = bI - 1, nP = pts.length;
          let bJ = bI;
          while (bJ < nP && !inLand(pts[bJ][0], pts[bJ][1])) bJ++;
          const pA = aI >= 0 ? pts[aI] : [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
          const pB = bJ < nP ? pts[bJ] : [2 * pts[nP - 1][0] - pts[nP - 2][0], 2 * pts[nP - 1][1] - pts[nP - 2][1]];
          const yA2 = aI >= 0 ? worldGroundY(pts[aI][0], pts[aI][1]) : BASE;
          const yB2 = bJ < nP ? worldGroundY(pts[bJ][0], pts[bJ][1]) : BASE;
          R.bridges.push({
            ax: pA[0], az: pA[1], bx: pB[0], bz: pB[1],
            yA: yA2, yB: yB2, w: st.w + SW * 2 + 0.4, rh: st.w / 2,
            n: Math.max(1, bJ - aI), lift: BRIDGE_LIFT
          });
          // the bridge is one solid asphalt slab from bank to bank: the deck
          // ribbon rises over the water on the same hump she walks on, and the
          // concrete skirt under it, the parapets on its edges and a pier wall
          // every ~24 m hold it up — never a paper sheet floating on the river
          const halfB = st.w / 2 + SW, spanB = Math.max(1, bJ - aI);
          const spanPts = [];
          for (let k3 = Math.max(0, aI); k3 <= bJ && k3 < nP; k3++) spanPts.push(pts[k3]);
          if (spanPts.length >= 2) {
            ribbon(sbRoad, spanPts, st.w + SW * 2, [[-0.5, 0], [0.5, 0]], roadCol, BRIDGE_TOP, BRIDGE_LIFT, 7.0);
          }
          let pierAcc = 0;
          for (let k3 = Math.max(0, aI); k3 < Math.min(nP - 1, bJ); k3++) {
            const p3 = pts[k3], q3 = pts[k3 + 1];
            let dx3 = q3[0] - p3[0], dz3 = q3[1] - p3[1];
            const l3 = Math.hypot(dx3, dz3); if (l3 < 1e-3) continue;
            dx3 /= l3; dz3 /= l3;
            const nx3 = dz3, nz3 = -dx3;
            const t3 = (k3 - aI + 0.5) / spanB;
            const yc3 = lerp(yA2, yB2, t3) + Math.sin(Math.PI * t3) * BRIDGE_LIFT;
            const yaw3 = Math.atan2(dx3, dz3) + Math.PI / 2;
            const mx3 = (p3[0] + q3[0]) / 2, mz3 = (p3[1] + q3[1]) / 2;
            // the slab's own body under the asphalt (its edge shows from the banks and the water)
            sbEdge.box(G.box, mx3, yc3 - 0.55, mz3, l3 + 0.2, 0.61, halfB * 2 - 0.02, yaw3, bridgeSlabC);
            // low concrete parapets along both edges, flush on the deck
            for (let s3 = -1; s3 <= 1; s3 += 2) {
              const ex3 = mx3 + nx3 * (halfB - 0.16) * s3, ez3 = mz3 + nz3 * (halfB - 0.16) * s3;
              sbEdge.box(G.box, ex3, yc3 + 0.06, ez3, l3 + 0.12, 0.82, 0.28, yaw3, parapetC);
            }
            // a solid pier wall down into the river every ~24 m
            pierAcc += l3;
            if (pierAcc > 24) {
              pierAcc = 0;
              const pierTop = yc3 - 0.55;
              sbEdge.box(G.box, mx3, -1.5, mz3, 1.5, pierTop + 1.5, halfB * 2 - 1.8, yaw3, bridgePierC);
            }
          }
          bI = bJ > bI ? bJ : bI + 1;
        }
      }
      // every real street is drawn: a piece whose centreline lies over the
      // water is a real bridge span (3rd Ave, Willis Ave, RFK, the Harlem
      // River Drive ramp), and the ribbon lifts it into a walkable deck
      // a bridge span is flat smooth pavement from bank to bank (no hump):
      // the deck is the street's own surface carried straight over the water
      ribbon(sbRoad, pts, st.w, crossProf, roadCol, 0.04, 0, 7.0, false, true, true);
      // the roadbed under the whole street corridor: dark asphalt under the
      // kerb strip as well as the carriageway, so where a sidewalk run is cut
      // back at a junction or a ramp merges into the avenue the gap reads as
      // asphalt instead of a wedge of bare ground (it sits below the sidewalk
      // and the road, so it only ever shows through a gap between them)
      ribbon(sbRoad, pts, st.w + SW * 2 - 0.8, [[-0.5, 0], [0.5, 0]], roadCol, 0.03, 0, 7.0, false, true, true);
      // the street's own parts that are not inside another street's road:
      // sidewalks and paint stop at every junction (no kerb strip across a
      // crossing street), and end with a kerb ramp down to the asphalt
      const runs = freeRuns(pts, si, st.w);
      // sidewalks: two raised kerb strips either side of the carriageway, with
      // the middle dropped below the road so the asphalt and its paint show
      const Wtot = st.w + SW * 2, rr = st.w / (2 * Wtot);
      const walkProfSt = [[-0.5, -0.06], [-0.46, 0.12], [-rr - 0.015, 0.16], [-rr, 0.02],
        [rr, 0.02], [rr + 0.015, 0.16], [0.46, 0.12], [0.5, -0.06]];
      for (let ri = 0; ri < runs.length; ri++) {
        if (runs[ri].length >= 2) ribbon(sbWalk, runs[ri], Wtot, walkProfSt, walkCol, 0.02, 0, 3.0, true, true, true);
      }
      // painted road markings: yellow centre line on every street, white
      // parking-lane lines on the avenues. Each line sits on the crown of the
      // asphalt it is painted on (8 mm proud), never flat over the curve
      if (st.w >= 8.5) {
        const yLine = 0.04 + roadProfileH(0) + 0.008;
        for (let ri = 0; ri < runs.length; ri++) {
          if (runs[ri].length >= 2) ribbon(sbMark, runs[ri], 0.2, markProf, lineY, yLine, 0, 0, false, false, true);
        }
      }
      if (st.w >= 13) {
        const pLat = 1 - 6.2 / st.w;
        const pY = 0.04 + roadProfileH(pLat) + 0.008;
        for (const side of [1, -1]) {
          const off = (st.w / 2 - 3.1) * side;
          for (let ri = 0; ri < runs.length; ri++) {
            const run = runs[ri];
            if (run.length < 2) continue;
            const op = [];
            for (let i = 0; i < run.length; i++) {
              const p = run[i];
              const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)];
              let dx = b[0] - a[0], dz = b[1] - a[1];
              const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
              op.push([p[0] + dz * off, p[1] - dx * off]);
            }
            ribbon(sbMark, op, 0.13, markProf, lineW, pY, 0, 0, false, false, true);
          }
        }
      }
    });
    addTiled(root, sbWalk.geo(), walkMat, 'nyc-sidewalks', 300, 220);
    addTiled(root, sbRoad.geo(), roadMat, 'nyc-roads', 300, 220);
    // the land and the bridge sides (both clay) are one tiled layer
    addTiled(root, lb.geo(), clayMat, 'nyc-land', 300, 220);

    // every bridge span is already pushed above, on the very same subdivided
    // vertices the street ribbon lifts its deck hump on

    // buildings: real textured prisms (one mesh per facade family), colliders
    // for the game
    const gbList = [new Build(), new Build(), new Build(), new Build(), new Build()];
    const gbRoof = new Build(), signB = new Build(), doorFaceB = new Build();
    // the real doors are clay: they go into the clay builder of the road paint
    // and the street life (one tiled layer for the three of them)
    const db = clayFarB;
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
    // street proximity grid (a street point every 5 m) so a wall only gets
    // windows when a real street actually runs along it
    const stGrid = new Map(), SGRID = 24;
    function stKey(cx, cz) { return cx * 100003 + cz; }
    rawStreets.forEach(function (st) {
      const pts = st.pts;
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        if (l < 0.5) continue;
        const cnt = Math.max(1, Math.ceil(l / 5));
        for (let i = 0; i <= cnt; i++) {
          const x = a[0] + dx * i / cnt, z = a[1] + dz * i / cnt;
          const kk = stKey(Math.floor(x / SGRID), Math.floor(z / SGRID));
          let cell = stGrid.get(kk);
          if (!cell) { cell = []; stGrid.set(kk, cell); }
          cell.push({ x: x, z: z, w: st.w });
        }
      }
    });
    function nearStreet(x, z, pad) {
      const cx = Math.floor(x / SGRID), cz = Math.floor(z / SGRID);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cell = stGrid.get(stKey(cx + i, cz + j));
        if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const p = cell[k];
          if (Math.hypot(x - p.x, z - p.z) < p.w / 2 + SW + (pad || 3.0)) return true;
        }
      }
      return false;
    }
    R.nearestStreet = nearestStreet;
    // the room that fits behind a building's door (rp-police picks its host
    // with it); null when the footprint is too tight for a real room
    R.fitFor = function (b) {
      const d = b && b.door;
      if (!d || !d.gap) return null;
      return fitRoom(b.ring, d, Math.min(9.0, Math.max(1.6, (d.el || 3) - 0.1)), 10.0);
    };
    // how far a point is outside the nearest real street's carriageway and
    // sidewalk (from the 5 m street-point grid): the model buildings pick
    // their street wall with it — the wall nearest a real street gets the door
    function streetClearAt(x, z) {
      const cx = Math.floor(x / SGRID), cz = Math.floor(z / SGRID);
      let best = 1e9;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const cell = stGrid.get(stKey(cx + i, cz + j));
        if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const p = cell[k];
          const d = Math.hypot(x - p.x, z - p.z) - (p.w / 2 + SW);
          if (d < best) best = d;
        }
      }
      return best < 1e8 ? best : null;
    }
    R.streetClearAt = streetClearAt;
    const G2 = geos();
    rawBuildings.forEach(function (B, bi) {
      const ring = B.ring, n = ring.length;
      if (n < 3) return;
      let cx = 0, cz = 0;
      let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
      for (let i = 0; i < n; i++) {
        const p = ring[i];
        cx += p[0]; cz += p[1];
        if (p[0] < bx0) bx0 = p[0]; if (p[0] > bx1) bx1 = p[0];
        if (p[1] < bz0) bz0 = p[1]; if (p[1] > bz1) bz1 = p[1];
      }
      cx /= n; cz /= n;
      if (!inLand(cx, cz)) return;
      const ox = (bx0 + bx1) / 2, oz = (bz0 + bz1) / 2;
      const w = Math.max(2.0, bx1 - bx0), d = Math.max(2.0, bz1 - bz0);
      const hReal = B.hft > 3 ? B.hft * 0.3048 : 9 + Math.min(36, Math.sqrt(B.area / GS / GS) * 0.42);
      const h = clamp(hReal * VS, 3.2, 140);   // real New York heights
      const gy = worldGroundY(ox, oz);
      // the footing reaches down past the lowest point of the footprint, so
      // on a slope no corner of the building is ever floating above the ground
      let gyMin = gy;
      for (let i = 0; i < n; i++) {
        const yy = worldGroundY(ring[i][0], ring[i][1]);
        if (yy < gyMin) gyMin = yy;
      }
      const seed = hashStr(Math.round(ox * 13) + ',' + Math.round(oz * 13));
      const brng = makeRng(seed);
      // the real construction year of this building (NYC OpenData footprints)
      // decides its face, exactly like the street looks: 19th-century
      // brownstone rows are dark brown brick, pre-war tenements red brick,
      // 1950-79 NYCHA / postwar brick apartments tan brick, and 1980+ towers
      // concrete panels or glass curtain wall
      const ns = nearestStreet(ox, oz);
      const nm = ((ns && ns.name) || '').toUpperCase();
      // the footprint data carries no name for these: the bridge decks and
      // highway ramps are the footprints whose nearest street is a bridge or a
      // ramp (bridge exits and entrance ramps, the greenway, the bike paths,
      // the RFK ramps). They are structures, not buildings: drawn as solid
      // prisms they sat on the roads they carry and walled the street off, so
      // they are kept in the list with no prism and no collision — the street
      // and bridge layers already draw the real ramps
      const rampStruct = /BRIDGE|BRDG|\bBRG\b|\bBR\b|RAMP|GREENWAY|BIKE PATH|RVR DRV/.test(nm);
      const onAve = !!(ns && ns.w >= 13);
      const area = w * d;
      const year = B.cy || 0;
      let fam = 0, wallUs = 3.2;
      const spick = brng();
      if (year >= 1980) {
        if (h >= 28) { fam = 4; wallUs = 12.0; }
        else { fam = h < 11 ? 0 : 3; wallUs = fam === 0 ? 3.2 : 2.8; }
      } else if (year >= 1955) {
        if (h >= 10 || area >= 400) { fam = 2; wallUs = 1.7; }
        else { fam = 0; wallUs = 3.2; }
      } else if (year >= 1900) {
        if (h < 15 && area < 420 && spick < 0.35) { fam = 1; wallUs = 3.0; }
        else { fam = 0; wallUs = 3.2; }
      } else if (year > 0) {
        if (h < 22 && area < 700) { fam = 1; wallUs = 3.0; }
        else { fam = 0; wallUs = 3.2; }
      } else if (h >= 28) {
        if (landNameAt(ox, oz) === 'MANHATTAN' && area < 3200 && nm.indexOf('125') < 0 && spick < 0.5) { fam = 4; wallUs = 12.0; }
        else { fam = 2; wallUs = 1.7; }
      } else if (h >= 20 && area >= 700) {
        fam = 2; wallUs = 1.7;
      } else if (nm.indexOf('125') >= 0 && area >= 400) {
        fam = 3; wallUs = 2.8;
      } else if (onAve && area >= 480 && h >= 13) {
        fam = spick < 0.62 ? 0 : 3; wallUs = fam === 0 ? 3.2 : 2.8;
      } else if (h < 16 && area < 450) {
        fam = spick < 0.6 ? 1 : 0; wallUs = fam === 1 ? 3.0 : 3.2;
      } else {
        fam = spick < 0.72 ? 0 : 1; wallUs = fam === 0 ? 3.2 : 3.0;
      }
      // slight per-building tone over the photo texture
      const tv = 0.9 + brng() * 0.12;
      const col = [tv, tv, tv];
      const rv = 0.82 + brng() * 0.16;
      const roofCol = [rv, rv, rv];
      // door on the wall that faces the nearest street
      let doorX = cx, doorZ = cz, nx = 0, nz = 0, doorYaw = 0, winEdge = -1, doorT = 0.5;
      let doorEdgeLen = 0, doorG = gy, gap = null;
      if (ns) {
        let best = 1e9;
        for (let i = 0; i < n; i++) {
          const a = ring[i], q = ring[(i + 1) % n];
          const ex = q[0] - a[0], ez = q[1] - a[1], l2 = ex * ex + ez * ez;
          if (l2 < 1e-6) continue;
          const t = clamp(((ns.x - a[0]) * ex + (ns.z - a[1]) * ez) / l2, 0.08, 0.92);
          const px = a[0] + ex * t, pz = a[1] + ez * t;
          const dd = (px - ns.x) * (px - ns.x) + (pz - ns.z) * (pz - ns.z);
          if (dd < best) { best = dd; winEdge = i; doorT = t; }
        }
        if (winEdge >= 0) {
          const a = ring[winEdge], q = ring[(winEdge + 1) % n];
          const ex = q[0] - a[0], ez = q[1] - a[1], el = Math.hypot(ex, ez) || 1;
          let enx = ez / el, enz = -ex / el;
          if ((a[0] + ex * doorT - ox) * enx + (a[1] + ez * doorT - oz) * enz < 0) { enx = -enx; enz = -enz; }
          doorX = a[0] + ex * doorT; doorZ = a[1] + ez * doorT;
          nx = enx; nz = enz;
          doorYaw = Math.atan2(nx, nz);
          doorEdgeLen = el;
          // the door hole fits inside the wall edge it sits on; a building whose
          // doorway edge is too narrow keeps a closed door
          if (el >= 1.35) {
            const ht = 0.5 / el;
            doorT = clamp(doorT, ht + 0.03, 1 - ht - 0.03);
            doorX = a[0] + ex * doorT; doorZ = a[1] + ez * doorT;
            doorG = Math.min(worldGroundY(doorX, doorZ), worldGroundY(doorX + nx * 0.7, doorZ + nz * 0.7));
            gap = { edge: winEdge, t0: doorT - ht, t1: doorT + ht, y0: doorG, y1: doorG + 2.25 };
          }
        }
      }
      // the big approved street rows and the flatiron model replace these
      // buildings: their prisms, windows, signs, roofs and doors are not built.
      // Under a big street row the collision moves to the model's own building
      // nodes (addModelBlocks); the flatiron host keeps its real ring.
      let coverPlan = inModelPlan(ox, oz);
      if (!coverPlan) {
        for (let ci = 0; ci < n; ci++) {
          coverPlan = inModelPlan(ring[ci][0], ring[ci][1]);
          if (coverPlan) break;
        }
      }
      const fkey = Math.round(ox * 10) + ',' + Math.round(oz * 10);
      const flatHost = !coverPlan && !!R.flatironKey && fkey === R.flatironKey;
      const hideGeom = !!(coverPlan || flatHost || rampStruct);
      // the walls are the real footprint: an extruded prism textured with the
      // brick / concrete / glass that belongs on this street, with the doorway
      // cut out of the street wall so the player walks through the real door
      if (!hideGeom) gbList[fam].prism(ring, gyMin - 0.5, gy + h - (gyMin - 0.5), col, roofCol, gbRoof, wallUs, gap);
      // ground-floor shop: a storefront on 125th St or an avenue (or a corner
      // deli on a side street) gets an invented sign and a deli inside
      const isShop = fam !== 4 && h >= 10 && area >= 150 && ns &&
        nearStreet(doorX + nx * 1.5, doorZ + nz * 1.5, 1.5) &&
        (nm.indexOf('125') >= 0 || onAve || (h < 20 && area < 500 && spick < 0.3));
      const shopIdx = isShop && !hideGeom ? (seed % SHOP_NAMES.length) : -1;
      // storefront sign above the door: sized to the shopfront wall it sits on
      // (a real shop board spans the storefront, not a tiny plaque)
      if (shopIdx >= 0) {
        const suv = signCellUV(shopIdx);
        let sel = 4.0;
        if (winEdge >= 0) {
          const pa = ring[winEdge], pb = ring[(winEdge + 1) % n];
          sel = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
        }
        const sw = clamp(sel * 0.55, 3.2, 5.8), sh = sw / 4;
        const sy = gy + 2.95;
        db.box(G2.plain, doorX + nx * 0.03, sy - 0.06, doorZ + nz * 0.03, sw + 0.16, sh + 0.12, 0.1, doorYaw, rgb(PAL.trim));
        signB.uvQuad(doorX + nx * 0.085, sy, doorZ + nz * 0.085, sw, sh, doorYaw, [1, 1, 1], suv[0], suv[1], suv[2], suv[3]);
        if (SHOP_NAMES[shopIdx].style === 'awning') {
          db.box(G2.plain, doorX + nx * 0.78, sy - 0.5, doorZ + nz * 0.78, sw - 0.1, 0.18, 1.3, doorYaw, rgb(PAL.awning[shopIdx % PAL.awning.length]));
        }
      }
      const bld = {
        id: bi, ox: ox, oz: oz, w: w, d: d, h: h, yaw: 0, ground: gy, fam: fam, year: year, store: shopIdx,
        ring: ring, bx0: bx0, bx1: bx1, bz0: bz0, bz1: bz1,
        door: { x: doorX + nx * 0.12, z: doorZ + nz * 0.12, nx: nx, nz: nz, y: gy, dg: doorG, el: doorEdgeLen, gap: !!gap, idx: bi },
        name: (ns && ns.name) ? ns.name : '', seed: seed,
        floors: Math.min(32, Math.max(1, Math.round(h / 3.1)))
      };
      R.buildings.push(bld);
      if (coverPlan) {
        bld.hiddenModel = coverPlan.name; bld.noVisual = true; bld.noCollide = true; bld.roomOk = false;
      } else if (flatHost) {
        bld.flatironHost = true; bld.noVisual = true; bld.roomOk = false;
      } else if (rampStruct) {
        bld.rampStruct = true; bld.noVisual = true; bld.noCollide = true; bld.roomOk = false;
      }
      if (bld.noVisual) return;
      // building collision is the exact ring test in insideObstacle

      // low threshold step at the doorway (the door panel itself is the
      // animated instanced door built after the buildings)
      const trim = rgb(PAL.trim);
      const dG = doorG;
      db.box(G2.plain, doorX + nx * 0.34, dG - 0.08, doorZ + nz * 0.34, 1.5, 0.14, 0.7, doorYaw, rgb(PAL.sidewalk));
      if (h < 10 && brng() < 0.42) {
        const ac = rgb(PAL.awning[seed % PAL.awning.length]);
        db.box(G2.plain, doorX + nx * 0.5, dG + 2.35, doorZ + nz * 0.5, 2.3, 0.28, 1.05, doorYaw, ac);
      }
      // windows on every wall that faces a street (party walls stay blank;
      // glass towers carry their panes in the curtain-wall texture)
      if (h > 6.2 && fam !== 4) {
        const gc = rgb(PAL.glass);
        const maxFl = h >= 28 ? Math.min(12, bld.floors) : Math.min(4, bld.floors);
        const stepW = h >= 28 ? 4.4 : 3.6;
        for (let e = 0; e < n; e++) {
          const a = ring[e], q = ring[(e + 1) % n];
          const ex = q[0] - a[0], ez = q[1] - a[1], el = Math.hypot(ex, ez);
          if (el < 4.0) continue;
          const mx2 = a[0] + ex * 0.5, mz2 = a[1] + ez * 0.5;
          let enx = ez / el, enz = -ex / el;
          if (pointInRing(mx2 + enx * 0.2, mz2 + enz * 0.2, ring)) { enx = -enx; enz = -enz; }
          if (!nearStreet(mx2 + enx * 3.0, mz2 + enz * 3.0, 3.0)) continue;
          const ux = ex / el, uz = ez / el, wyaw = Math.atan2(-uz, ux);
          // the ground at this wall (not the block's centre height): a big
          // building on a slope keeps its shopfront and base course ON the
          // pavement at the street instead of floating over it
          const eG = worldGroundY(mx2 + enx * 0.6, mz2 + enz * 0.6);
          // ground-floor shopfronts (big glass windows) on the street level
          if (nearStreet(mx2 + enx * 2.0, mz2 + enz * 2.0, 1.4)) {
            const shopC = mixc(rgb(PAL.glass), rgb(PAL.dark), 0.35);
            for (let s = 1.4; s <= el - 1.4; s += 4.4) {
              const wx = a[0] + ux * s + enx * 0.04, wz = a[1] + uz * s + enz * 0.04;
              if (Math.hypot(wx - doorX, wz - doorZ) < 1.8) continue;
              db.panel(wx + enx * 0.05, eG - 0.2, wz + enz * 0.05, 2.6, 2.1, enx, enz, shopC);
            }
          }
          for (let fl = 1; fl < maxFl; fl++) {
            const yy = gy + fl * 3.1 + 0.95;
            for (let s = 1.8; s <= el - 1.8; s += stepW) {
              if (brng() < 0.3) continue;
              const wx = a[0] + ux * s + enx * 0.04, wz = a[1] + uz * s + enz * 0.04;
              db.panel(wx + enx * 0.05, yy - 0.8, wz + enz * 0.05, 1.15, 1.6, enx, enz, gc);
              // some windows show a light at night
              if (brng() < 0.16) {
                const lc = brng() < 0.7 ? [1.0, 0.84, 0.54] : [0.74, 0.88, 1.0];
                glowB.panel(wx + enx * 0.11, yy - 0.64, wz + enz * 0.11, 1.0, 1.44, enx, enz, lc);
              }
            }
          }
          // the cornice: a stone/trim band overhanging the top of the street
          // wall, the parapet line every older building carries
          if (el >= 4.0) {
            const cornC = mixc(col, trim, 0.45);
            db.box(G2.plain, mx2 + enx * 0.16, gy + h - 0.34, mz2 + enz * 0.16, el + 0.16, 0.34, 0.42, wyaw, cornC);
            // stone base course at the foot of the wall (on the ground at this
            // wall, so a slope never lifts the band off the pavement, and down
            // into it — a plinth on the pavement, never a band floating over it)
            db.box(G2.plain, mx2 + enx * 0.05, eG - 0.04, mz2 + enz * 0.05, el + 0.08, 0.55, 0.18, wyaw, mixc(col, trim, 0.3));
          }
          // fire escapes on the older brick walk-ups: iron landings and rails
          // on the street face, one or two floors up
          if ((fam === 0 || fam === 2) && h >= 10 && h <= 26 && el >= 6.0 && brng() < 0.34) {
            const iron = rgb(0x3a3d40);
            const feFl = Math.min(2, bld.floors - 1);
            for (let f = 1; f <= feFl; f++) {
              const yy = gy + f * 3.1 + 0.35;
              const s0 = el * 0.5;
              const fx2 = a[0] + ux * s0 + enx * 0.42, fz2 = a[1] + uz * s0 + enz * 0.42;
              db.box(G2.plain, fx2, yy, fz2, 2.6, 0.08, 0.85, wyaw, iron);
              db.box(G2.plain, fx2 + enx * 0.42, yy + 0.52, fz2 + enz * 0.42, 2.6, 0.06, 0.06, wyaw, iron);
              for (let b2 = -1; b2 <= 1; b2 += 2) {
                db.box(G2.plain, fx2 + ux * b2 * 1.3, yy + 0.28, fz2 + uz * b2 * 1.3, 0.06, 0.56, 0.85, wyaw, iron);
              }
            }
          }
        }
      }
      // roof: water tank and bulkhead, only on a spot that is truly on the roof
      function roofSpot(margin) {
        for (let k = 0; k < 8; k++) {
          const tx = ox + (brng() - 0.5) * w * 0.8, tz = oz + (brng() - 0.5) * d * 0.8;
          const ri = ringInfo(tx, tz, ring);
          if (ri.inside && ri.d > margin) return [tx, tz];
        }
        return null;
      }
      if (h > 7 && h < 40 && w > 4 && d > 4 && brng() < 0.3) {
        const sp = roofSpot(1.0);
        if (sp) {
          const tx = sp[0], tz = sp[1], ty = gy + h, r = 0.55 + brng() * 0.25;
          db.box(G2.slim, tx, ty + 0.5, tz, r * 2, 1.8, r * 2, 0, rgb(PAL.wood));
          db.box(G2.puff, tx, ty + 2.3, tz, r * 2.2, 0.55, r * 2.2, 0, rgb(PAL.roof));
          for (let lg = 0; lg < 4; lg++) {
            db.box(G2.slim, tx + (lg % 2 ? 0.32 : -0.32) * r, ty, tz + (lg < 2 ? 0.32 : -0.32) * r, 0.13, 0.6, 0.13, 0, trim);
          }
        }
      } else if (h > 9 && brng() < 0.5) {
        const sp = roofSpot(0.8);
        if (sp) db.box(G2.cup, sp[0], gy + h, sp[1], 1.4, 0.9, 1.3, 0, mixc(col, trim, 0.35));
      }
      R.doorList.push(bld);
    });
    // the far city beyond the slice: real textured blocks (faint in the haze)
    // so the map edge reads as the city going on, never a cut-off world.
    // They are scenery with no collider, so every one of them stands outside
    // the walk edge: a block inside the map is a wall she walks straight
    // through, sitting randomly in the middle of a real street.
    const farRng = makeRng(hashStr('far-city'));
    for (let i = 0; i < 150; i++) {
      const side = i % 4;
      const out = EDGE + 36 + farRng() * 340;
      const along = (farRng() * 2 - 1) * (EDGE + 120);
      const fx = side < 2 ? along : (side === 2 ? -out : out);
      const fz = side < 2 ? (side === 0 ? -out : out) : along;
      const fw = 16 + farRng() * 22, fd = 16 + farRng() * 22;
      const fh = 18 + farRng() * farRng() * 95;
      const rot = farRng() * 1.2 - 0.6;
      const ca = Math.cos(rot), sa = Math.sin(rot);
      const fRing = [[-fw / 2, -fd / 2], [fw / 2, -fd / 2], [fw / 2, fd / 2], [-fw / 2, fd / 2]].map(function (p) {
        return [fx + p[0] * ca - p[1] * sa, fz + p[0] * sa + p[1] * ca];
      });
      const ffam = farRng() < 0.6 ? 0 : 2;
      const ftv = 0.55 + farRng() * 0.12;
      gbList[ffam].prism(fRing, -1, fh, [ftv, ftv, ftv], [ftv * 0.55, ftv * 0.58, ftv * 0.62], gbRoof, ffam === 2 ? 1.7 : 3.2);
    }
    // the brick walls and roofs are one draw per tile: 600 m tiles keep them in
    // the same few draws for the whole block she stands on and beside her
    for (let f = 0; f < 5; f++) {
      addTiled(root, gbList[f].geo(), wallMats[f], 'nyc-buildings-' + f, 600, 220);
    }
    addTiled(root, gbRoof.geo(), roofMat, 'nyc-roofs', 600, 220);
    addTiled(root, signB.geo(), signMat, 'nyc-shop-signs', 300);
    if (doorFaceB.v > 0) {
      addTiled(root, doorFaceB.geo(), R.doorMat || clayMat, 'nyc-door-faces', 300);
    }
    // every real building door is an animated wood panel in its doorway hole:
    // one instanced mesh for the whole city, the one you walk through swings in
    buildDoorPanels(root);

    // street life: trees, hydrants, lamps, yellow cabs — built into the clay
    // builder of the road paint and the doors, so the three are one tiled layer
    const pb = clayFarB;
    const treeCols = PAL.tree.map(rgb), trunkCol = rgb(PAL.trunk);
    function addTree(x, z, s) {
      const gy = worldGroundY(x, z) + 0.18;
      R.treeSpots.push({ x: x, z: z });
      pb.box(G2.trunk, x, gy - 0.1, z, 0.42 * s, 3.1 * s, 0.42 * s, 0, trunkCol);
      const c1 = treeCols[(Math.abs(Math.round(x * 7 + z * 3)) % treeCols.length)] || treeCols[0];
      pb.add(G2.round, x, gy + 4.0 * s, z, 1.75 * s, 1.9 * s, 1.75 * s, 0, c1);
      pb.add(G2.puff, x + 0.6 * s, gy + 5.2 * s, z + 0.25 * s, 1.1 * s, 1.15 * s, 1.1 * s, 0, c1);
      R.props.push({ x: x, z: z, r: 0.55 * s });
    }
    function addHydrant(x, z) {
      const gy = worldGroundY(x, z) + 0.18, rc = rgb(PAL.hydrant);
      pb.box(G2.slim, x, gy - 0.05, z, 0.4, 0.85, 0.4, 0, rc);
      pb.box(G2.slim, x, gy + 0.78, z, 0.52, 0.24, 0.52, 0, rc);
      pb.box(G2.slim, x, gy + 0.36, z, 0.84, 0.2, 0.26, 0, rc);
      R.props.push({ x: x, z: z, r: 0.3 });
    }
    function addLamp(x, z, yaw) {
      const gy = worldGroundY(x, z) + 0.18, lc = rgb(PAL.lamp);
      R.lampSpots.push({ x: x, z: z, yaw: yaw });
      pb.box(G2.slim, x, gy - 0.05, z, 0.26, 6.2, 0.26, 0, lc);
      pb.box(G2.slim, x + Math.sin(yaw) * 1.05, gy + 6.0, z + Math.cos(yaw) * 1.05, 0.22, 0.18, 2.0, yaw, lc);
      pb.box(G2.puff, x + Math.sin(yaw) * 1.75, gy + 5.86, z + Math.cos(yaw) * 1.75, 0.62, 0.22, 0.62, yaw, rgb(PAL.lampWarm));
      // the lamp glows at night (a soft warm bulb under the head)
      glowB.add(G2.puff, x + Math.sin(yaw) * 1.75, gy + 5.8, z + Math.cos(yaw) * 1.75, 0.52, 0.34, 0.52, 0, [1.0, 0.82, 0.5]);
      R.props.push({ x: x, z: z, r: 0.28 });
    }
    function addCab(x, z, yaw, roadW) {
      // parked flush at the kerb on the asphalt parking lane, wheels on the road
      const lat = roadW ? Math.max(0, 1 - 2.36 / roadW) : 0;
      const gy = worldGroundY(x, z) + 0.04 + roadProfileH(lat);
      const body = rgb(PAL.cab), dark = rgb(PAL.dark), glass = rgb(PAL.glass);
      pb.box(G2.cup, x, gy + 0.4, z, 1.9, 0.86, 4.5, yaw, body);
      pb.box(G2.puff, x, gy + 1.26, z - Math.cos(yaw) * 0.15, 1.72, 0.68, 2.3, yaw, glass);
      pb.box(G2.puff, x, gy + 1.94, z - Math.cos(yaw) * 0.15, 1.5, 0.16, 1.8, yaw, body);
      pb.box(G2.plain, x, gy + 2.18, z - Math.cos(yaw) * 0.15, 0.8, 0.26, 0.4, yaw, rgb(PAL.lampWarm));
      for (let q = 0; q < 4; q++) {
        const sx = (q % 2 ? 0.9 : -0.9), sz = (q < 2 ? 1.45 : -1.45);
        const wx = x + Math.cos(yaw) * sx + Math.sin(yaw) * sz;
        const wz = z - Math.sin(yaw) * sx + Math.cos(yaw) * sz;
        pb.box(G2.puff, wx, gy - 0.01, wz, 0.68, 0.68, 0.68, yaw, dark);
      }
      R.props.push({ x: x, z: z, hw: 1.05, hd: 2.35, yaw: yaw });
    }
    // a spot is on a road when it lies inside ANY street's carriageway, so a
    // prop on one street's sidewalk never stands in a crossing street's road
    function onAnyRoad(x, z, pad) {
      for (let i = 0; i < rawStreets.length; i++) {
        const st = rawStreets[i], pts = st.pts;
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
          if (l2 < 1e-6) continue;
          const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1);
          const px = a[0] + dx * t, pz = a[1] + dz * t;
          if (Math.hypot(x - px, z - pz) < st.w / 2 + (pad || 0.35)) return true;
        }
      }
      return false;
    }
    rawStreets.forEach(function (st, si) {
      const pts = st.pts;
      let acc = 0, nextT = 10 + (si % 5) * 5, nextH = 20, nextL = 30, nextC = 40;
      for (let k = 1; k < pts.length; k++) {
        const x0 = pts[k - 1][0], z0 = pts[k - 1][1], x1 = pts[k][0], z1 = pts[k][1];
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 1e-4) continue;
        const ux = dx / l, uz = dz / l, nx = uz, nz = -ux;
        // sidewalk centre: every prop sits ON the sidewalk, never in the road
        // and never inside a building (it tries both sides and the curb)
        function sidewalkSpot(along, wantRoad) {
          const px = x0 + ux * along, pz = z0 + uz * along;
          for (let pass = 0; pass < 4; pass++) {
            const side = ((si + Math.floor(along)) % 2 ? 1 : -1) * (pass % 2 ? -1 : 1);
            const lane = pass < 2 ? 0.55 : 0.3;
            const off = wantRoad ? (st.w / 2 - 1.3) : (st.w / 2 + SW * lane);
            const tx = px + nx * off * side, tz = pz + nz * off * side;
            if (inModelPlan(tx, tz)) continue;
            if (global.RPSubway && global.RPSubway.inEntranceArea && global.RPSubway.inEntranceArea(tx, tz, 1.6)) continue;
            if (inLand(tx, tz) && !insideObstacle(tx, tz, 0.9) && !onAnyRoad(tx, tz, 0.35)) return [tx, tz, side];
          }
          return null;
        }
        let t = nextT - acc;
        while (t < l) {
          const sp = sidewalkSpot(t, false);
          if (sp) addTree(sp[0], sp[1], 0.9 + ((si * 7 + Math.floor(t)) % 5) * 0.07);
          nextT += 22 + ((si + Math.floor(t)) % 4) * 8;
          t = nextT - acc;
        }
        let hl = nextH - acc;
        while (hl < l) {
          const sp = sidewalkSpot(hl, false);
          if (sp) {
            const px = x0 + ux * hl, pz = z0 + uz * hl;
            const side = sp[2];
            const hx = px + nx * (st.w / 2 + 0.75) * side, hz = pz + nz * (st.w / 2 + 0.75) * side;
            if (inLand(hx, hz) && !insideObstacle(hx, hz, 0.6) && !onAnyRoad(hx, hz, 0.35)) addHydrant(hx, hz);
          }
          nextH += 80 + (si % 3) * 30;
          hl = nextH - acc;
        }
        // street lamps on BOTH sidewalks of every street, staggered half a step
        // apart (32–40 m each side) so the pools of light overlap and the whole
        // block reads lit at night instead of a few lamps 100 m apart
        const lampStep = 28 + (si % 3) * 2;
        let ll = nextL - acc;
        while (ll < l) {
          for (let ls = 0; ls < 2; ls++) {
            const along = ll + (ls ? lampStep * 0.5 : 0);
            if (along >= l) continue;
            const side = ls ? 1 : -1;
            const off = st.w / 2 + 0.65;
            const lx = x0 + ux * along + nx * off * side;
            const lz = z0 + uz * along + nz * off * side;
            if (!inLand(lx, lz)) continue;
            if (global.RPSubway && global.RPSubway.inEntranceArea && global.RPSubway.inEntranceArea(lx, lz, 1.5)) continue;
            if (insideObstacle(lx, lz, 0.5) || onAnyRoad(lx, lz, 0.35)) continue;
            addLamp(lx, lz, Math.atan2(-nx * side, -nz * side));
          }
          nextL += lampStep;
          ll = nextL - acc;
        }
        let cl = nextC - acc;
        while (cl < l) {
          const px = x0 + ux * cl, pz = z0 + uz * cl;
          const off = st.w / 2 - 1.18;
          const cx2 = px + nx * off, cz2 = pz + nz * off;
          if (inLand(cx2, cz2) && st.w > 9.5) addCab(cx2, cz2, Math.atan2(ux, uz), st.w);
          nextC += 72 + (si % 5) * 22;
          cl = nextC - acc;
        }
        acc += l;
      }
    });
    // ---- the rest of the street and shore detail -------------------------------
    // junctions: crosswalk stripes across the roads, a traffic light on the
    // corner (a dark signal box with three lamps on a pole and an arm, like
    // the street prop models), a stop sign. Along the sidewalks: trash cans,
    // mailboxes, bus stops, news boxes, parking meters. On the road: manhole
    // covers. Around the shore: a low sea wall with a railing. Fills the land
    // the old build left as bare empty space.
    {
      const dk = rgb(PAL.dark), stC = rgb(PAL.steel), trC = rgb(PAL.trim);
      const whC = rgb(0xd8d4c8), redC = rgb(0xa8342a), ambC = rgb(0xc8822a), grnC = rgb(0x2f8a4a), bluC = rgb(0x2f5a8a);
      const seaC = rgb(PAL.landEdge), railC = rgb(0x3f4248);
      const roadTop = (x, z) => worldGroundY(x, z) + streetTopAt(x, z);
      function segDirNear(st, x, z, maxD) {
        let bd = 1e9, bx = 1, bz = 0;
        for (let k = 1; k < st.pts.length; k++) {
          const a = st.pts[k - 1], b = st.pts[k];
          const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
          if (l2 < 1e-6) continue;
          const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1);
          const px = a[0] + dx * t, pz = a[1] + dz * t;
          const d = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (d < bd) { bd = d; const l = Math.sqrt(l2); bx = dx / l; bz = dz / l; }
        }
        return bd < maxD * maxD ? { ux: bx, uz: bz, nx: bz, nz: -bx } : null;
      }
      function segCross(p1, p2, p3, p4) {
        const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
        if (Math.abs(d) < 1e-6) return null;
        const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
        const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
        if (t < 0.02 || t > 0.98 || u < 0.02 || u > 0.98) return null;
        return [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
      }
      // street-name plates: the real street names from the data drawn as the
      // green NYC name signs (white border, white caps) on one small atlas.
      // The plates are collected with the signal poles and the atlas is drawn
      // after the junction loop from the names that actually got a pole.
      const NM_CW = 512, NM_CH = 128, NM_COLS = 2, NM_ROWS = 4, NM_MAX = NM_COLS * NM_ROWS;
      const nmNames = [], nmPlates = [];
      // the pedestrian WALK / countdown box and the ONE WAY plate on each pole
      const sigPlates = [];
      function nmCell(nm) { return nmNames.indexOf(nm); }
      function nmUV(i) {
        const c = i % NM_COLS, r = Math.floor(i / NM_COLS);
        return [c / NM_COLS, 1 - (r + 1) / NM_ROWS, (c + 1) / NM_COLS, 1 - r / NM_ROWS];
      }
      const boxOf = rawStreets.map(function (st) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let i = 0; i < st.pts.length; i++) {
          const p = st.pts[i];
          if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
          if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1];
        }
        return [x0 - 6, x1 + 6, z0 - 6, z1 + 6];
      });
      let junctions = 0;
      for (let i = 0; i < rawStreets.length && junctions < 16; i++) {
        const A = rawStreets[i];
        if (A.w < 7) continue;
        for (let j = i + 1; j < rawStreets.length && junctions < 16; j++) {
          const B = rawStreets[j];
          if (B.w < 7) continue;
          const ba = boxOf[i], bb = boxOf[j];
          if (ba[1] < bb[0] || bb[1] < ba[0] || ba[3] < bb[2] || bb[3] < ba[2]) continue;
          let hit = null;
          for (let ka = 1; ka < A.pts.length && !hit; ka++) {
            for (let kb = 1; kb < B.pts.length && !hit; kb++) {
              hit = segCross(A.pts[ka - 1], A.pts[ka], B.pts[kb - 1], B.pts[kb]);
            }
          }
          if (!hit) continue;
          const cx = hit[0], cz = hit[1];
          if (inModelPlan(cx, cz)) continue;
          if (!inLand(cx, cz) || insideObstacle(cx, cz, 0.6)) continue;
          const dA = segDirNear(A, cx, cz, 4.5), dB = segDirNear(B, cx, cz, 4.5);
          if (!dA || !dB) continue;
          junctions++;
          // crosswalks: stripes across the road on both sides of the junction,
          // each laid on the crown of the asphalt under it (not floating over)
          for (let s = 0; s < 2; s++) {
            const B2 = s ? B : A, d2 = s ? dB : dA, o2 = s ? A : B;
            const off = (s ? A.w : B.w) / 2 + 1.4;
            const bx0 = cx + d2.ux * off, bz0 = cz + d2.uz * off;
            const bx1 = cx - d2.ux * off, bz1 = cz - d2.uz * off;
            for (let side = -1; side <= 1; side += 2) {
              const ox = side < 0 ? bx0 : bx1, oz = side < 0 ? bz0 : bz1;
              const n2 = { x: d2.nx, z: d2.nz };
              const yawStripe = Math.atan2(d2.ux, d2.uz);
              for (let o = -B2.w / 2 + 0.8; o <= B2.w / 2 - 0.8; o += 1.05) {
                const sx2 = ox + n2.x * o, sz2 = oz + n2.z * o;
                if (!inLand(sx2, sz2) || insideObstacle(sx2, sz2, 0.3)) continue;
                const sy2 = worldGroundY(sx2, sz2) + 0.04 + roadProfileH(o / (B2.w / 2));
                pb.box(G2.plain, sx2, sy2 - 0.015, sz2, 0.5, 0.026, 1.25, yawStripe, whC);
              }
            }
          }
          // a traffic light on the corner (pole, arm, three-lamp head) and a
          // stop sign on the opposite corner
          if (junctions % 2 === 1) {
            const side = ((i + j) % 2) ? 1 : -1;
            const lx = cx + dA.nx * side * (A.w / 2 + SW * 0.62) + dB.ux * (B.w / 2 + 1.0);
            const lz = cz + dA.nz * side * (A.w / 2 + SW * 0.62) + dB.uz * (B.w / 2 + 1.0);
            if (inLand(lx, lz) && !insideObstacle(lx, lz, 0.5)) {
              const gy = roadTop(lx, lz);
              const yaw = Math.atan2(dA.nx, dA.nz);
              pb.box(G2.pill, lx, gy, lz, 0.15, 5.4, 0.15, 0, dk);
              pb.box(G2.pill, lx + dA.nx * side * -1.5, gy + 5.3, lz + dA.nz * side * -1.5, 0.1, 0.1, 3.0, yaw, dk);
              const hx2 = lx + dA.nx * side * -2.7, hz2 = lz + dA.nz * side * -2.7;
              pb.box(G2.box, hx2, gy + 4.9, hz2, 0.34, 0.95, 0.3, yaw, dk);
              // the lamps turn with the crossing: one street is green, the
              // crossing street is red, the third lens stays dark (it used to
              // draw all three bright at once)
              const aGo = ((i + j) % 3) !== 0;
              const lensOff = rgb(0x3c3a33);
              pb.box(G2.disc, hx2 + dA.nx * -0.16, gy + 5.2, hz2 + dA.nz * -0.16, 0.2, 0.2, 0.1, yaw, aGo ? lensOff : redC);
              pb.box(G2.disc, hx2 + dA.nx * -0.16, gy + 4.9, hz2 + dA.nz * -0.16, 0.2, 0.2, 0.1, yaw, lensOff);
              pb.box(G2.disc, hx2 + dA.nx * -0.16, gy + 4.6, hz2 + dA.nz * -0.16, 0.2, 0.2, 0.1, yaw, aGo ? grnC : lensOff);
              // the head for the crossing street on the pole, the other colour
              const yawB = Math.atan2(dB.nx, dB.nz);
              pb.box(G2.box, lx + dB.nx * 0.12, gy + 3.2, lz + dB.nz * 0.12, 0.3, 0.86, 0.26, yawB, dk);
              pb.box(G2.disc, lx + dB.nx * 0.28, gy + 3.82, lz + dB.nz * 0.28, 0.17, 0.17, 0.09, yawB, aGo ? redC : lensOff);
              pb.box(G2.disc, lx + dB.nx * 0.28, gy + 3.55, lz + dB.nz * 0.28, 0.17, 0.17, 0.09, yawB, lensOff);
              pb.box(G2.disc, lx + dB.nx * 0.28, gy + 3.28, lz + dB.nz * 0.28, 0.17, 0.17, 0.09, yawB, aGo ? lensOff : grnC);
              // the pedestrian signal box on the pole
              pb.box(G2.box, lx, gy + 2.4, lz, 0.3, 0.32, 0.26, yaw, dk);
              pb.box(G2.disc, lx + dA.nx * -0.14, gy + 2.4, lz + dA.nz * -0.14, 0.17, 0.17, 0.1, yaw, redC);
              // the WALK / countdown box facing the crosswalk across A and the
              // ONE WAY plate facing along B
              sigPlates.push({ x: lx + dA.nx * 0.17, y: gy + 2.22, z: lz + dA.nz * 0.17, yaw: Math.atan2(-dA.ux, -dA.uz), w: 0.44, h: 0.44, cell: aGo ? 1 : 0 });
              sigPlates.push({ x: lx + dB.nx * 0.17, y: gy + 3.12, z: lz + dB.nz * 0.17, yaw: Math.atan2(dB.ux, dB.uz), w: 0.8, h: 0.27, cell: 2 });
              R.props.push({ x: lx, z: lz, r: 0.2 });
              // collect the two street-name plates for this pole: the real
              // names of the streets that cross here, each facing along its
              // own street so it reads to the traffic on that street
              const nmA = String(A.name || '').trim().toUpperCase();
              if (nmA) nmPlates.push({ x: lx, y: gy + 3.74, z: lz, yaw: Math.atan2(dA.ux, dA.uz), nm: nmA });
              const nmB = String(B.name || '').trim().toUpperCase();
              if (nmB) nmPlates.push({ x: lx, y: gy + 3.38, z: lz, yaw: Math.atan2(dB.ux, dB.uz), nm: nmB });
            }
          }
          if (junctions % 2 === 0) {
            const side = ((i + j) % 2) ? -1 : 1;
            const sx3 = cx + dA.nx * side * (A.w / 2 + SW * 0.6) - dB.ux * (B.w / 2 + 1.0);
            const sz3 = cz + dA.nz * side * (A.w / 2 + SW * 0.6) - dB.uz * (B.w / 2 + 1.0);
            if (inLand(sx3, sz3) && !insideObstacle(sx3, sz3, 0.4)) {
              const gy = roadTop(sx3, sz3);
              pb.box(G2.pill, sx3, gy, sz3, 0.07, 2.6, 0.07, 0, stC);
              pb.box(G2.disc, sx3, gy + 2.0, sz3, 0.7, 0.7, 0.06, 0, redC);
              R.props.push({ x: sx3, z: sz3, r: 0.12 });
            }
          }
        }
      }
      // sidewalk furniture on every street: trash cans, mailboxes, bus stops,
      // news boxes — the soft props that make the blocks lived in
      let trashN = 0, mailN = 0, busN = 0, newsN = 0, manN = 0;
      rawStreets.forEach(function (st, si) {
        const pts = st.pts;
        let acc = 0, nextTr = 18 + (si % 3) * 6, nextMa = 70, nextBu = 120, nextNe = 95, nextMn = 22;
        for (let k = 1; k < pts.length; k++) {
          const x0 = pts[k - 1][0], z0 = pts[k - 1][1], x1 = pts[k][0], z1 = pts[k][1];
          const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
          if (l < 1e-4) continue;
          const ux = dx / l, uz = dz / l, nx = uz, nz = -ux;
          function sideSpot(along, wantRoad) {
            const px = x0 + ux * along, pz = z0 + uz * along;
            for (let pass = 0; pass < 4; pass++) {
              const side = ((si + Math.floor(along)) % 2 ? 1 : -1) * (pass % 2 ? -1 : 1);
              const off = st.w / 2 + (wantRoad ? 0.9 : SW * 0.62);
              const tx = px + nx * off * side, tz = pz + nz * off * side;
              if (inModelPlan(tx, tz)) continue;
              if (global.RPSubway && global.RPSubway.inEntranceArea && global.RPSubway.inEntranceArea(tx, tz, 1.6)) continue;
              if (!inLand(tx, tz)) continue;
              if (insideObstacle(tx, tz, 0.45)) continue;
              if (!wantRoad && onAnyRoad(tx, tz, 0.35)) continue;
              if (wantRoad && !onAnyRoad(tx, tz, 0.05)) continue;
              return [tx, tz, side];
            }
            return null;
          }
          let t = nextTr - acc;
          while (t < l && trashN < 70) {
            const sp = sideSpot(t, false);
            if (sp) {
              const gy = worldGroundY(sp[0], sp[1]) + streetTopAt(sp[0], sp[1]);
              pb.box(G2.slim, sp[0], gy, sp[1], 0.52, 0.88, 0.52, 0, stC);
              pb.box(G2.puff, sp[0], gy + 0.88, sp[1], 0.6, 0.12, 0.6, 0, dk);
              R.props.push({ x: sp[0], z: sp[1], r: 0.3 });
              R.trashSpots.push({ x: sp[0], z: sp[1], yaw: Math.atan2(ux, uz) });
              trashN++;
            }
            nextTr += 34 + ((si + Math.floor(t)) % 4) * 9;
            t = nextTr - acc;
          }
          let tm = nextMa - acc;
          while (tm < l && mailN < 28) {
            const sp = sideSpot(tm, false);
            if (sp) {
              const gy = worldGroundY(sp[0], sp[1]) + streetTopAt(sp[0], sp[1]);
              pb.box(G2.cup, sp[0], gy, sp[1], 0.56, 1.0, 0.5, 0, bluC);
              pb.box(G2.puff, sp[0], gy + 0.52, sp[1], 0.5, 0.2, 0.44, 0, dk);
              R.props.push({ x: sp[0], z: sp[1], r: 0.3 });
              mailN++;
            }
            nextMa += 120 + (si % 3) * 35;
            tm = nextMa - acc;
          }
          let tb = nextBu - acc;
          while (tb < l && busN < 18) {
            const sp = sideSpot(tb, false);
            if (sp) {
              const gy = worldGroundY(sp[0], sp[1]) + streetTopAt(sp[0], sp[1]);
              const yawN = Math.atan2(ux, uz);
              const sgn = sp[2];
              pb.box(G2.slim, sp[0], gy, sp[1], 0.07, 3.2, 0.07, 0, stC);
              pb.box(G2.plain, sp[0], gy + 3.1, sp[1], 0.6, 0.44, 0.06, yawN, bluC);
              // a small bench beside the stop
              const bx2 = sp[0] + nx * sgn * 1.5, bz2 = sp[1] + nz * sgn * 1.5;
              if (inLand(bx2, bz2) && !insideObstacle(bx2, bz2, 0.5) && !onAnyRoad(bx2, bz2, 0.3)) {
                const bgy = worldGroundY(bx2, bz2) + streetTopAt(bx2, bz2);
                pb.box(G2.plain, bx2, bgy + 0.4, bz2, 0.46, 0.08, 1.6, Math.atan2(ux, uz), trC);
                pb.box(G2.plain, bx2, bgy, bz2, 0.36, 0.42, 0.16, Math.atan2(ux, uz), stC);
                R.props.push({ x: bx2, z: bz2, hw: 0.33, hd: 0.9, yaw: Math.atan2(ux, uz) });
                R.benchSpots.push({ x: bx2, z: bz2, yaw: Math.atan2(ux, uz) });
              }
              R.props.push({ x: sp[0], z: sp[1], r: 0.14 });
              busN++;
            }
            nextBu += 150 + (si % 4) * 40;
            tb = nextBu - acc;
          }
          let tn = nextNe - acc;
          while (tn < l && newsN < 18) {
            const sp = sideSpot(tn, false);
            if (sp) {
              const gy = worldGroundY(sp[0], sp[1]) + streetTopAt(sp[0], sp[1]);
              pb.box(G2.plain, sp[0], gy, sp[1], 0.44, 0.9, 0.42, 0, redC);
              pb.box(G2.plain, sp[0], gy, sp[1], 0.46, 0.3, 0.44, 0, whC);
              R.props.push({ x: sp[0], z: sp[1], r: 0.26 });
              newsN++;
            }
            nextNe += 140 + (si % 5) * 30;
            tn = nextNe - acc;
          }
          let th = nextMn - acc;
          while (th < l && manN < 60) {
            const sp = sideSpot(th, true);
            if (sp) {
              // on the crown of the asphalt under it, flush with the road
              const gy = worldGroundY(sp[0], sp[1]) + 0.04 + roadProfileH(1 - 2.6 / st.w);
              pb.box(G2.puff, sp[0], gy - 0.008, sp[1], 0.72, 0.018, 0.72, 0, dk);
              pb.box(G2.puff, sp[0], gy + 0.002, sp[1], 0.5, 0.014, 0.5, 0, stC);
              manN++;
            }
            nextMn += 34 + (si % 3) * 8;
            th = nextMn - acc;
          }
          acc += l;
        }
      });
      // the shore: the real waterfront sea wall and railing along every real
      // water body's bank, sitting on the ground and blocking her body so she
      // can lean on it but never clip through it
      let wallN = 0;
      for (let li = 0; li < R.water.length && wallN < 900; li++) {
        const ring = R.water[li].ring;
        for (let k = 0; k < ring.length && wallN < 900; k++) {
          const a = ring[k], b = ring[(k + 1) % ring.length];
          if (Math.abs(a[0]) > EDGE - 0.05 && Math.abs(b[0]) > EDGE - 0.05) continue;   // clipped at the map edge, not a real shore
          if (Math.abs(a[1]) > EDGE - 0.05 && Math.abs(b[1]) > EDGE - 0.05) continue;
          const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
          if (l < 1.2) continue;
          const pieces = Math.min(3, Math.max(1, Math.round(l / 9)));
          for (let q = 0; q < pieces && wallN < 900; q++) {
            const t = (q + 0.5) / pieces;
            const wx = a[0] + dx * t, wz = a[1] + dz * t;
            // the street mouths at the shore: the bridge decks pass through
            // here, so no sea wall or railing is ever across a bridge
            if (onAnyRoad(wx, wz, SW + 1.2)) continue;
            if (inModelPlan(wx, wz)) continue;
            const gy = worldGroundY(wx, wz);
            const yaw = Math.atan2(dx, dz) + Math.PI / 2;
            const seg = l / pieces + 0.25;
            // a low clay bulkhead along the water: same clay as the banks,
            // no railing clutter, and it blocks her body from the water
            pb.box(G2.plain, wx, gy - 0.08, wz, seg, 0.42, 0.5, yaw, seaC);
            R.props.push({ x: wx, z: wz, hw: seg * 0.5, hd: 0.32, yaw: yaw });
            wallN++;
          }
        }
      }
      // draw the street-name atlas from the names that got a pole, then add
      // the plates to the tiled street layer (in the map's own tiles)
      if (nmPlates.length) {
        for (let i = 0; i < nmPlates.length && nmNames.length < NM_MAX; i++) {
          if (nmNames.indexOf(nmPlates[i].nm) < 0) nmNames.push(nmPlates[i].nm);
        }
        const cv = document.createElement('canvas');
        cv.width = NM_CW * NM_COLS; cv.height = NM_CH * NM_ROWS;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#17603a'; ctx.fillRect(0, 0, cv.width, cv.height);
        for (let i = 0; i < nmNames.length; i++) {
          const x = (i % NM_COLS) * NM_CW, y = Math.floor(i / NM_COLS) * NM_CH;
          const nm = nmNames[i];
          ctx.save();
          ctx.beginPath(); ctx.rect(x, y, NM_CW, NM_CH); ctx.clip();
          ctx.fillStyle = '#17603a'; ctx.fillRect(x, y, NM_CW, NM_CH);
          ctx.strokeStyle = '#f2f4ef'; ctx.lineWidth = 9;
          ctx.strokeRect(x + 9, y + 9, NM_CW - 18, NM_CH - 18);
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          let sz = 74;
          ctx.font = 'bold ' + sz + 'px Arial, Helvetica, sans-serif';
          while (sz > 34 && ctx.measureText(nm).width > NM_CW * 0.86) {
            sz -= 4;
            ctx.font = 'bold ' + sz + 'px Arial, Helvetica, sans-serif';
          }
          ctx.fillStyle = '#f5f7f2';
          ctx.fillText(nm, x + NM_CW / 2, y + NM_CH * 0.52);
          // a little wear along the bottom edge so it reads as enamel on the street
          const gr = ctx.createLinearGradient(0, y + NM_CH * 0.66, 0, y + NM_CH);
          gr.addColorStop(0, 'rgba(0,0,0,0)');
          gr.addColorStop(1, 'rgba(0,0,0,0.22)');
          ctx.fillStyle = gr; ctx.fillRect(x, y + NM_CH * 0.66, NM_CW, NM_CH * 0.34);
          ctx.restore();
        }
        const nmTex = new THREE.CanvasTexture(cv);
        nmTex.anisotropy = 4;
        nmTex.wrapS = nmTex.wrapT = THREE.ClampToEdgeWrapping;
        if (THREE.sRGBEncoding !== undefined) nmTex.encoding = THREE.LinearEncoding;
        const nmMat = new THREE.MeshBasicMaterial({ map: nmTex, side: THREE.DoubleSide });
        R.nameMat = nmMat;
        const nameB = new Build();
        for (let i = 0; i < nmPlates.length; i++) {
          const pl = nmPlates[i];
          const cell = nmCell(pl.nm);
          if (cell < 0) continue;
          const uv = nmUV(cell);
          nameB.uvQuad(pl.x, pl.y, pl.z, 1.18, 0.295, pl.yaw, [1, 1, 1], uv[0], uv[1], uv[2], uv[3]);
        }
        if (nameB.v > 0) addTiled(root, nameB.geo(), nmMat, 'nyc-street-names', 300);
      }
      // the pedestrian WALK / countdown and ONE WAY plates on their own atlas
      if (sigPlates.length) {
        const sMat = new THREE.MeshBasicMaterial({ map: streetSignAtlas(), side: THREE.DoubleSide });
        R.sigMat = sMat;
        const sigB = new Build();
        for (let i = 0; i < sigPlates.length; i++) {
          const pl = sigPlates[i];
          const uv = sigCellUV(pl.cell);
          sigB.uvQuad(pl.x, pl.y, pl.z, pl.w, pl.h, pl.yaw, [1, 1, 1], uv[0], uv[1], uv[2], uv[3]);
        }
        if (sigB.v > 0) addTiled(root, sigB.geo(), sMat, 'nyc-street-signs', 300);
      }
    }
    // the road paint, the real doors and the street life, one tiled clay layer
    addTiled(root, pb.geo(), clayMat, 'nyc-street-life', 300, 200);
    // real street furniture models (the CC0 Poly Haven sets already in the
    // repo): lamps, benches, trash cans, planters and shrubs on the sidewalks
    // near the station, merged per material so they cost almost no draw calls
    loadStreetModels(root);
    // the approved building models (models/nyc/*.glb) are loaded after the
    // station below, so "the biggest footprints near the station" is the real
    // station

    // night lights (street lamps and lit windows), shown after dusk
    const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false });
    const glowMesh = new THREE.Mesh(glowB.geo(), glowMat);
    glowMesh.name = 'nyc-night-lights';
    glowMesh.visible = false;
    root.add(glowMesh);
    R.glowMat = glowMat; R.glowMesh = glowMesh;

    // the train station: everyone spawns at it (player + bots)
    buildStation(root, clayMat, G, onAnyRoad);
    // the real NYC subway system (the city subway, added after the city so
    // the stations, tunnels and trains are built on the real city ground)
    if (global.RPSubway && global.RPSubway.build) global.RPSubway.build(root, R);
    // the approved building models (models/nyc/*.glb) on the biggest real
    // footprints near the station, fitted to the footprint, height and turn
    loadNycBuildingModels(root);
    // pools of warm light under every street lamp (rebuilt once the building
    // models have loaded, so each patch then sits on the model's own pavement)
    buildLampPools(root);
    // the job board and the ATM stand beside the station canopy
    if (global.RPShops) { try { global.RPShops.addStationTargets(R.station); } catch (_) {} }

    // invisible boundary walls around the map
    const wallH = 60, wallY = wallH / 2, wallL = EDGE * 2 + 8;
    addBoxCollider(wallL, wallH, 2, 0, wallY, -EDGE - 1);
    addBoxCollider(wallL, wallH, 2, 0, wallY, EDGE + 1);
    addBoxCollider(2, wallH, wallL, -EDGE - 1, wallY, 0);
    addBoxCollider(2, wallH, wallL, EDGE + 1, wallY, 0);

    // three gas stations: three real shop doors spread across the city, marked
    // on the map as GAS STATION and used by the car refuel prompt
    (function pickGas() {
      const out = [], anchors = [[-320, -260], [150, 120], [-80, 520]], bl = R.buildings || [];
      for (let a = 0; a < anchors.length; a++) {
        let best = null, bd = 1e9;
        for (let i = 0; i < bl.length; i++) {
          const b = bl[i];
          if (!b || !b.door || b.store < 0 || b.noVisual || out.indexOf(b) >= 0) continue;
          const dx = b.door.x - anchors[a][0], dz = b.door.z - anchors[a][1];
          const d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = b; }
        }
        if (best) out.push(best);
      }
      R.gasStations = out;
    })();

    R.active = true;
    R.ready = true;
    // hills near the map edge? clamp support: the game keeps the player on the slab
    return {
      spawn: { x: R.station.x, z: R.station.z },
      botSpawns: botSpawnsAroundStation()
    };
  }

  // ---- the train station landmark (everyone spawns at it): a real-size
  // subway entrance canopy on the sidewalk beside the street, along the
  // block, so the road itself stays clear to walk and drive
  function buildStation(root, clayMat, G, onAnyRoad) {
    const targetX = -HALF * 0.35, targetZ = 0;
    let best = null, bd = 1e9;
    const HALFW = 1.8, HALFL = 4.4;
    for (let i = 0; i < R.streets.length; i++) {
      const st = R.streets[i], pts = st.pts;
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        if (l < 8) continue;
        const ux = dx / l, uz = dz / l, nx = uz, nz = -ux;
        const px = a[0] + dx * 0.5, pz = a[1] + dz * 0.5;
        for (const side of [1, -1]) {
          const off = st.w / 2 + SW * 0.5;
          const sx = px + nx * off * side, sz = pz + nz * off * side;
          const d = (sx - targetX) ** 2 + (sz - targetZ) ** 2;
          if (d >= bd) continue;
          let ok = true;
          for (let t = -HALFL; t <= HALFL && ok; t += HALFL / 2) {
            for (let c = -HALFW; c <= HALFW && ok; c += HALFW) {
              const tx = sx + ux * t + nx * c, tz = sz + uz * t + nz * c;
              if (!inLand(tx, tz)) ok = false;
              else if (insideObstacle(tx, tz, 1.0)) ok = false;
              else if (onAnyRoad && onAnyRoad(tx, tz, 0.05)) ok = false;
            }
          }
          if (!ok) continue;
          bd = d;
          best = { x: sx, z: sz, yaw: Math.atan2(ux, uz), ux: ux, uz: uz, rx: -nx * side, rz: -nz * side };
        }
      }
    }
    if (!best) best = { x: 0, z: 0, yaw: 0, ux: 0, uz: 1, rx: 1, rz: 0 };
    const sx = best.x, sz = best.z, yaw = best.yaw;
    const ux = best.ux, uz = best.uz, rx = best.rx, rz = best.rz;
    function at(acr, alo) { return [sx + rx * acr + ux * alo, sz + rz * acr + uz * alo]; }
    const gy = worldGroundY(sx, sz) + streetTopAt(sx, sz);
    R.station = { x: sx, z: sz, y: gy, yaw: yaw };
    const sb = new Build();
    const green = rgb(PAL.station), trim = rgb(PAL.stationTrim), steel = rgb(PAL.steel);
    // real-size sidewalk entrance: 3.9 m x 9.2 m canopy on four slim posts, 3 m high
    for (const acr of [-1.5, 1.5]) for (const alo of [-4.0, 4.0]) {
      const p = at(acr, alo);
      sb.box(G.pill, p[0], gy - 0.1, p[1], 0.22, 3.1, 0.22, 0, trim);
      R.props.push({ x: p[0], z: p[1], r: 0.22 });
    }
    sb.box(G.box, sx, gy + 3.0, sz, 3.9, 0.26, 9.2, yaw, green);
    sb.box(G.low, sx, gy + 3.26, sz, 3.4, 0.16, 8.4, yaw, trim);
    // the stair mouth under the canopy (dark steps down)
    sb.box(G.low, sx, gy - 0.05, sz, 2.4, 0.12, 5.6, yaw, rgb(PAL.dark));
    for (let i = 0; i < 6; i++) {
      const p = at(0, -2.2 + i * 0.9);
      sb.box(G.low, p[0], gy + 0.01, p[1], 2.3, 0.08, 0.42, yaw, i % 2 ? green : rgb(PAL.steel));
    }
    // the sign board on the canopy edge facing the road
    const sg = at(1.98, 0), sg2 = at(2.12, 0);
    sb.box(G.low, sg[0], gy + 2.55, sg[1], 2.9, 0.86, 0.14, yaw, rgb(PAL.white));
    sb.box(G.low, sg2[0], gy + 2.62, sg2[1], 2.4, 0.56, 0.08, yaw, green);
    // globe lamp at the street corner of the canopy
    const gp = at(1.7, 4.6);
    sb.box(G.pill, gp[0], gy, gp[1], 0.16, 3.6, 0.16, 0, steel);
    sb.add(G.ball, gp[0], gy + 3.8, gp[1], 0.5, 0.5, 0.5, 0, rgb(0x6fae72));
    R.props.push({ x: gp[0], z: gp[1], r: 0.25 });
    const m = new THREE.Mesh(sb.geo(), clayMat);
    m.name = 'nyc-train-station';
    root.add(m);
  }
  function botSpawnsAroundStation() {
    const out = [];
    const s = R.station;
    const yaw = s.yaw || 0;
    const ux = Math.sin(yaw), uz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    // spots on the same sidewalk at either end of the station, never in the road
    const tries = [[0, 5.4], [0, -5.4], [0, 6.6], [0, -6.6], [0.5, 5.4], [-0.5, -5.4], [0, 8.2], [0, -8.2]];
    for (let i = 0; i < tries.length && out.length < 4; i++) {
      const acr = tries[i][0], alo = tries[i][1];
      const x = s.x + rx * acr + ux * alo, z = s.z + rz * acr + uz * alo;
      if (!inLand(x, z)) continue;
      if (insideObstacle(x, z, 0.8)) continue;
      if (propBlocked(x, z, 0.4)) continue;
      out.push([x, z]);
    }
    if (!out.length) out.push([s.x, s.z]);
    return out;
  }

  // ---- interiors in the game: built in place behind the real doors
  function disposeInterior() {
    const I = R.stream || R.interior;
    R.interior = null;
    R.stream = null;
    if (!I) return;
    if (I.group && I.group.parent) I.group.parent.remove(I.group);
    if (I.group) I.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
  }
  // local coordinates of an in-place room (the room group is placed at the
  // building's door and turned to face into the building)
  function kitLocal(I, x, z) {
    const dx = x - I.ox, dz = z - I.oz;
    const cs = I.cos || 1, sn = I.sin || 0;
    return { x: dx * cs - dz * sn, z: dx * sn + dz * cs };
  }
  function kitWorld(I, lx, lz) {
    const cs = I.cos || 1, sn = I.sin || 0;
    return { x: I.ox + lx * cs + lz * sn, z: I.oz - lx * sn + lz * cs };
  }
  // the largest room that fits inside the real footprint behind the doorway
  function fitRoom(ring, door, maxW, maxD) {
    const tx = door.nz, tz = -door.nx;       // local +x: along the wall
    const ix = -door.nx, iz = -door.nz;      // local +z: into the building
    const wx = door.x - door.nx * 0.12, wz = door.z - door.nz * 0.12;   // the wall line
    function ok(W, D, u0) {
      // the front edge sits on the building's own street wall (the doorway is
      // there); the sides and back must stay inside the footprint with a gap
      // to the walls so the room never pokes out of the building
      const s = u0 || 0;
      const pts = [[s - W / 2, 0.02, false], [s + W / 2, 0.02, false], [s - W / 2, D, true], [s + W / 2, D, true],
        [s, D, true], [s - W / 2, D / 2, true], [s + W / 2, D / 2, true], [s, 0.05, false]];
      for (let i = 0; i < pts.length; i++) {
        const u = pts[i][0], v = pts[i][1];
        const x = wx + tx * u + ix * v, z = wz + tz * u + iz * v;
        const ri = ringInfo(x, z, ring);
        if (!ri.inside) return false;
        if (pts[i][2] && ri.d < 0.14) return false;
      }
      return true;
    }
    // the width is tried every 5 cm: a narrow row house (2 m of hallway beside
    // the stoop door) fits a real two-room flat instead of losing the width.
    // The room also slides along the street wall (u0) to the widest spot inside
    // the footprint, so a door beside a corner still gets a real room width
    for (let W = maxW; W >= 1.05; W -= 0.05) {
      for (let D = maxD; D >= 1.5; D -= 0.5) {
        for (let u0 = 0; u0 <= 3.5; u0 += 0.25) {
          if (ok(W, D, u0)) return { W: Math.round(W * 100) / 100, D: D, u: u0 };
          if (u0 > 0 && ok(W, D, -u0)) return { W: Math.round(W * 100) / 100, D: D, u: -u0 };
        }
      }
    }
    return null;
  }
  // the midtown avenue building on E 125 St is the city's high school: the
  // school is keyed by its street door (and its footprint seed) so it is the
  // same building in every session
  const SCHOOL_DOOR = { x: -205.56, z: -67.69 };
  function isSchool(bld) {
    if (!bld || !bld.door) return false;
    if (bld.seed === 2238479113) return true;
    return Math.hypot(bld.door.x - SCHOOL_DOOR.x, bld.door.z - SCHOOL_DOOR.z) < 3.0;
  }
  function roomKindFor(bld) {
    if (isSchool(bld)) return 'school';
    if (isHospital(bld)) return 'hospital';
    if (bld && bld.store >= 0) return 'deli';
    return 'hall';
  }
  function roomLabelFor(bld, kind) {
    if (kind === 'school') return 'MIDTOWN HIGH SCHOOL';
    if (kind === 'hospital') return 'HOSPITAL · EMERGENCY ROOM';
    if (kind === 'deli') {
      if (bld && bld.trapHouse) return 'TRAP HOUSE';
      const shop = SHOP_NAMES[(bld && bld.store >= 0 ? bld.store : 0) % SHOP_NAMES.length];
      return shop.name;
    }
    return 'HALLWAY · FLOOR 1';
  }
  // a real room sized to the footprint: floor, ceiling, painted walls, the
  // doorway on the street wall and furniture that belongs in that kind of room
  function makePlaceKit(kind, bld, label) {
    const door = bld && bld.door;
    if (!door || !door.gap) return null;
    // the room runs as wide as the street wall allows (a narrow brownstone
    // frontage keeps a real room width: the whole facade, never the old 55 cm
    // margin that made a 1.8 m corridor)
    const maxW = Math.min(9.0, Math.max(1.6, (door.el || 3) - 0.1));
    // the school builds its own two-storey interior (rp-school.js): the whole
    // facade behind the door, fitted inside the real footprint
    if (kind === 'school' && global.RPSchool && global.RPSchool.makeKit) {
      const fitS = fitRoom(bld.ring, door, 26.0, 28.0);
      if (!fitS) return null;
      return global.RPSchool.makeKit(bld, {
        fit: fitS, PAL: PAL, rgb: rgb, geos: geos,
        newKit: function () { return new InteriorKit(); }
      }) || null;
    }
    // the police station builds its own two-storey room (rp-police.js): it
    // needs the same footprint fit and the interior kit helpers
    if (kind === 'police' && global.RPPolice && global.RPPolice.makeKit) {
      const fitP = fitRoom(bld.ring, door, maxW, 10.0);
      if (!fitP) return null;
      return global.RPPolice.makeKit(bld, {
        fit: fitP, PAL: PAL, rgb: rgb, geos: geos,
        newKit: function () { return new InteriorKit(); },
        fitFor: function (b) {
          const d = b && b.door;
          if (!d || !d.gap) return null;
          return fitRoom(b.ring, d, Math.min(9.0, Math.max(1.6, (d.el || 3) - 0.1)), 10.0);
        }
      }) || null;
    }
    const fit = fitRoom(bld.ring, door, maxW, 10.0);
    if (!fit) return null;
    const kit = new InteriorKit();
    const G = geos(), b = kit.b;
    const W = fit.W, D = fit.D, H = 2.66, T = 0.18;
    // the room's centre can sit off the door (the widest spot inside the
    // footprint): the doorway stays on the door, so the exit sits at x = sh
    const sh = fit.u || 0;
    kit.shift = sh;
    const seed = bld.seed || 0;
    const wallC = rgb(PAL.wall[seed % PAL.wall.length]);
    const accent = rgb(PAL.wallAccent[seed % PAL.wallAccent.length]);
    const trim = rgb(PAL.trim), wood = rgb(PAL.woodMid), woodDark = rgb(PAL.woodDark), dark = rgb(PAL.dark);
    const tile = rgb(PAL.floorTile), steel = rgb(PAL.steel), white = rgb(PAL.white);
    const isApt = kind === 'apt';
    // wide apartments are two-storey: the room rises 2.4 m taller and a loft
    // floor with its own stairs goes over the back of the flat
    const loft = isApt && W >= 6.0 && D >= 4.4;
    const HH = loft ? H + 2.4 : H;
    const z0 = -0.12, z1 = D + T;
    // floor slab and ceiling slab (they reach the doorway so it never floats)
    b.box(G.low, 0, -0.1, (z0 + z1) / 2, W + T * 2, 0.1, z1 - z0, 0, tile);
    b.box(G.low, 0, HH, (z0 + z1) / 2, W + T * 2, 0.12, z1 - z0, 0, rgb(PAL.ceil));
    kit.tex.floor.uvFloor(-W / 2, z0, W / 2, D, 0.004, 1.8, isApt ? [0.86, 0.78, 0.66] : [0.94, 0.92, 0.88]);
    if (isApt) kit.tex.wood.uvFloor(-W / 2, z0, W / 2, D, 0.008, 2.6, [0.9, 0.8, 0.66]);
    kit.tex.ceil.uvFloor(-W / 2, z0, W / 2, z1, HH - 0.002, 2.0, [0.95, 0.95, 0.93], true);
    // the four walls: the street wall keeps the 0.96 m doorway with a lintel
    kit.wallSeg(-W / 2 + T / 2, 0, -W / 2 + T / 2, D, T, HH, wallC);
    kit.wallSeg(W / 2 - T / 2, 0, W / 2 - T / 2, D, T, HH, wallC);
    kit.wallSeg(-W / 2, D, W / 2, D, T, HH, wallC);
    kit.wallSeg(-W / 2, 0, W / 2, 0, T, HH, wallC, W / 2 + sh - 0.48, W / 2 + sh + 0.48, 2.2);
    // the painted doorway casing on the room's street wall: the jambs and the
    // head close the sliver between the room's doorway opening and the street
    // wall's own door hole, so no street shows through the edges of the door
    for (const sd of [-1, 1]) {
      b.box(G.low, sh + sd * 0.515, 0, 0, 0.07, 2.3, T + 0.06, 0, trim);
    }
    b.box(G.low, sh, 2.2, 0, 1.16, 0.1, T + 0.06, 0, trim);
    // skirting along the side walls
    b.box(G.low, -W / 2 + T + 0.01, 0, D / 2, 0.05, 0.24, D - 0.3, 0, accent);
    b.box(G.low, W / 2 - T - 0.01, 0, D / 2, 0.05, 0.24, D - 0.3, 0, accent);
    kit.ceilings.push({ minX: -W / 2, maxX: W / 2, minZ: 0, maxZ: D, y: HH });
    kit.flats.push({ minX: -W / 2 + T, maxX: W / 2 - T, minZ: 0, maxZ: loft ? D - 2.9 : D - T, y: 0 });
    kit.bounds = { minX: -W / 2 + T / 2, maxX: W / 2 - T / 2, minZ: -0.06, maxZ: D - T / 2 };
    kit.spawn = { x: 0, z: Math.min(1.25, D * 0.4), yaw: 0 };
    const nl = D > 6 ? 2 : 1;
    for (let i = 0; i < nl; i++) kit.light(0, HH - 0.07, D * (nl === 1 ? 0.5 : (0.3 + i * 0.4)), nl === 1 ? 0.42 : 0.32);

    function furn(cx, cy, cz, w, h, d, col, hit) {
      b.box(G.low, cx, cy, cz, w, h, d, 0, col);
      if (hit) kit.colliders.push({ x: cx, z: cz, hw: w / 2, hd: d / 2, yaw: 0 });
    }
    const halfW = W / 2 - T;

    if (kind === 'hall') {
      const twoRoom = D >= 5.4 && W >= 2.0;
      if (twoRoom) {
        // a real two-room flat behind the street door: the front hallway and a
        // furnished apartment at the back, joined by a physical doorway in the
        // partition wall — you walk from one room into the other
        const D1 = Math.min(2.8, D - 2.4);
        const dz = D1;
        kit.wallSeg(-W / 2, dz, W / 2, dz, T, H, wallC, W / 2 + sh - 0.48, W / 2 + sh + 0.48, 2.2);
        // the painted door frame round the interior doorway
        furn(sh - 0.56, 0, dz, 0.12, 2.24, 0.22, trim, false);
        furn(sh + 0.56, 0, dz, 0.12, 2.24, 0.22, trim, false);
        furn(sh, 2.2, dz, 1.36, 0.12, 0.24, trim, false);
        // front hallway: mailboxes on the left, a radiator by the door
        if (D1 >= 2.2) {
          const mz = Math.min(D1 * 0.5, 1.4);
          for (let i = 0; i < 3; i++) furn(-halfW + 0.09, 0.85 + i * 0.26, mz, 0.12, 0.24, 0.62, steel, false);
          kit.colliders.push({ x: -halfW + 0.09, z: mz, hw: 0.07, hd: 0.33, yaw: 0 });
        }
        if (W >= 2.2) furn(halfW - 0.14, 0.18, Math.min(D1 * 0.5, 1.3), 0.2, 0.55, 0.7, steel, true);
        // the apartment at the back: sofa, TV, rug, a bed and a kitchenette
        const z0b = dz + T / 2 + 0.1, D2 = D - z0b - T / 2;
        const sofaC = rgb(PAL.sofa[seed % PAL.sofa.length]);
        const rugC = rgb(PAL.rug[seed % PAL.rug.length]);
        const c0 = z0b + Math.min(D2 * 0.3, 1.2);
        // a narrow row house flat keeps a clear path past the sofa and the TV
        const soW = Math.min(0.8, Math.max(0.42, W * 0.26));
        const soX = -halfW + 0.04 + soW / 2;
        furn(soX, 0, c0, soW, 0.42, Math.min(1.4, D2 * 0.4), sofaC, true);
        furn(soX, 0.42, c0 - Math.min(0.5, D2 * 0.14), soW, 0.34, 0.22, sofaC, false);
        furn(halfW - 0.08, 0.5, c0, 0.1, 0.72, Math.min(1.0, W * 0.45), dark, false);
        kit.colliders.push({ x: halfW - 0.08, z: c0, hw: 0.05, hd: Math.min(0.5, W * 0.225), yaw: 0 });
        b.box(G.low, 0, 0.006, c0, Math.min(1.4, W - 0.9), 0.02, Math.min(1.3, D2 * 0.36), 0, rugC);
        if (D2 >= 3.0) {
          const bz = D - T / 2 - 0.95;
          furn(-halfW + 0.66, 0, bz, 1.2, 0.4, 1.75, wood, true);
          furn(-halfW + 0.66, 0.4, bz - 0.5, 1.1, 0.14, 0.4, white, false);
          furn(-halfW + 0.66, 0.4, bz + 0.25, 1.12, 0.16, 0.9, rgb(PAL.fabric[seed % PAL.fabric.length]), false);
        }
        if (W >= 2.4 && D2 >= 2.6) {
          const kz = D - T - 0.5;
          furn(halfW - 0.28, 0, kz, 0.5, 0.9, Math.min(1.2, D2 * 0.4), rgb(PAL.woodDark), true);
          furn(halfW - 0.28, 0.9, kz, 0.55, 0.06, Math.min(1.3, D2 * 0.4) + 0.1, white, false);
        }
        kit.light(0, H - 0.07, Math.min(1.2, D1 * 0.5), 0.34);
        kit.light(0, H - 0.07, z0b + D2 * 0.5, 0.34);
        kit.doors.push({ x: sh, z: 0, y: 0, yaw: 0, label: 'EXIT TO STREET', kind: 'exit' });
      } else {
        // the shared hallway: mailboxes on the left wall, a radiator by the door
        // and the apartment door at the back
        if (D >= 2.2) {
          const mz = Math.min(D * 0.45, 1.5);
          for (let i = 0; i < 3; i++) furn(-halfW + 0.09, 0.85 + i * 0.26, mz, 0.12, 0.24, 0.62, steel, false);
          kit.colliders.push({ x: -halfW + 0.09, z: mz, hw: 0.07, hd: 0.33, yaw: 0 });
        }
        if (D >= 2.2 && W >= 2.2) furn(halfW - 0.14, 0.18, Math.min(D * 0.45, 1.4), 0.2, 0.55, 0.7, steel, true);
        if (D >= 3.4 && W >= 1.9) {
          kit.door(0, D - T - 0.08, Math.PI, 'APARTMENT ' + (1 + (seed % 4)) + 'A', 'apt', PAL.door);
        }
        kit.doors.push({ x: sh, z: 0, y: 0, yaw: 0, label: 'EXIT TO STREET', kind: 'exit' });
      }
    } else if (kind === 'apt') {
      // a furnished flat: sofa and TV facing each other, a bed at the back and
      // a kitchenette on the street side
      const sofaC = rgb(PAL.sofa[seed % PAL.sofa.length]);
      const rugC = rgb(PAL.rug[seed % PAL.rug.length]);
      if (!loft && D >= 2.4 && W >= 2.0) {
        // a clear strip in front of the doorway (|x - sh| < 1) stays empty, so
        // the sofa and the telly never crowd the way in or out of the flat
        const soD = Math.min(1.5, D * 0.45);
        const soX = -halfW + 0.46;
        let cz = Math.min(D * 0.45, 1.9);
        if (sh > soX - 0.41 - 1.0 && sh < soX + 0.41 + 1.0) cz = Math.max(cz, 1.9 + soD / 2);
        if (cz + soD / 2 < D - 0.8) {
          furn(soX, 0, cz, 0.82, 0.42, soD, sofaC, true);
          furn(soX, 0.42, cz - Math.min(0.6, D * 0.19), 0.82, 0.34, 0.22, sofaC, false);
        }
        const tvX = halfW - 0.24, tvD = Math.min(1.15, W * 0.5), tvHd = Math.min(0.575, W * 0.25);
        let tz = Math.min(D * 0.45, 1.9);
        if (sh > tvX - 1.1 && sh < tvX + 1.1) tz = Math.max(tz, 1.9 + tvHd);
        if (tz + tvHd < D - 0.8) {
          furn(tvX, 0.5, tz, 0.1, 0.72, tvD, dark, false);
          kit.colliders.push({ x: tvX, z: tz, hw: 0.1, hd: tvHd, yaw: 0 });
        }
        b.box(G.low, 0, 0.006, Math.min(cz, D * 0.45), Math.min(1.5, W - 0.8), 0.02, Math.min(1.5, D * 0.42), 0, rugC);
      }
      if (!loft && D >= 4.2 && W >= 2.2) {
        const bz = D - 1.3;
        furn(-halfW + 0.68, 0, bz, 1.25, 0.4, Math.min(1.9, D * 0.35), wood, true);
        furn(-halfW + 0.68, 0.4, bz - Math.min(0.55, D * 0.12), 1.15, 0.14, 0.42, white, false);
        furn(-halfW + 0.68, 0.4, bz + Math.min(0.25, D * 0.08), 1.18, 0.16, Math.min(1.0, D * 0.2), rgb(PAL.fabric[seed % PAL.fabric.length]), false);
      }
      if (!loft && W >= 2.4) {
        // kitchenette counter on the right near the street wall (pushed back
        // out of the doorway strip when the door is on that side)
        const kd = Math.min(1.6, D * 0.35);
        let kz = Math.max(1.4, Math.min(loft ? (D - 4.0) - 1.2 : D - 2.6, D * 0.25));
        const kx = halfW - 0.3;
        if (sh > kx - 1.3 && sh < kx + 1.3) kz = Math.max(kz, 1.9 + kd / 2);
        if (kz < D - 0.8) {
          furn(kx, 0, kz, 0.55, 0.9, kd, rgb(PAL.woodDark), true);
          furn(kx, 0.9, kz, 0.6, 0.06, kd + 0.1, white, false);
          // the kitchen sink: a steel basin set in the counter and a tap over
          // it, with the spot in front of it where she stands to wash her hands
          b.box(G.low, kx, 0.955, kz + 0.05, 0.42, 0.06, Math.min(0.52, kd * 0.55), 0, rgb(0x8e9aa2));
          b.box(G.pill, kx + 0.2, 0.96, kz + 0.05, 0.045, 0.34, 0.045, 0, rgb(PAL.steel));
          b.box(G.pill, kx + 0.08, 1.28, kz + 0.05, 0.3, 0.045, 0.045, 0, rgb(PAL.steel));
          kit.wash = { x: kx - 0.9, z: kz + 0.05 };
        }
      }
      if (loft) {
        // wide flats are two-storey: the room rises 2.4 m, a loft bedroom sits
        // over the back, stairs go up the right wall, and a kitchenette with
        // the sink lines the front wall on the side away from the door — every
        // walk space (door, kitchen, stairs, loft) stays clear
        const ly = H, lz0 = D - 2.9, ld = (D - T) - lz0;
        const sw = 1.2, sx0 = halfW - sw, sx1 = halfW;
        b.box(G.low, 0, ly - 0.12, (lz0 + D - T) / 2, W - T * 2, 0.12, (D - T) - lz0, 0, tile);
        kit.tex.wood.uvFloor(-halfW, lz0, halfW, D - T, ly + 0.004, 2.6, [0.9, 0.8, 0.66]);
        kit.flats.push({ minX: -halfW, maxX: halfW, minZ: lz0, maxZ: D - T, y: ly });
        kit.wallSeg(-halfW, lz0, sx0 - 0.05, lz0, 0.16, H, wallC);
        const railC = rgb(PAL.trim);
        b.box(G.low, (-halfW + sx0) / 2, ly + 0.86, lz0, sx0 + halfW, 0.06, 0.06, 0, railC);
        for (let px = -halfW + 0.2; px < sx0 - 0.1; px += 0.72) b.box(G.pill, px, ly, lz0, 0.05, 0.88, 0.05, 0, railC);
        // stair flight up the right wall (no blocking rail: walk it any side)
        const run = Math.max(1.0, Math.min(1.7, lz0 - 0.35));
        const sz0 = lz0 - run, sz1 = lz0, steps = 9;
        for (let i = 0; i < steps; i++) {
          const t0 = i / steps, t1 = (i + 1) / steps;
          const a0 = sz0 + (sz1 - sz0) * t0, a1 = sz0 + (sz1 - sz0) * t1;
          b.box(G.low, (sx0 + sx1) / 2, ly * t1 - 0.18, (a0 + a1) / 2, sw, 0.3, a1 - a0 + 0.04, 0, wood);
        }
        kit.ramps.push({ minX: sx0, maxX: sx1, minZ: sz0, maxZ: sz1, y0: 0, y1: ly });
        // kitchenette on the front wall, opposite the door
        const kSide = sh < 0 ? 1 : -1;
        const kw = Math.min(2.0, W * 0.34), kx = kSide * (halfW - kw / 2 - 0.05), kz = 0.42;
        furn(kx, 0, kz, kw, 0.9, 0.56, rgb(PAL.woodDark), true);
        furn(kx, 0.9, kz, kw + 0.06, 0.06, 0.62, white, false);
        b.box(G.low, kx - kSide * 0.15, 0.955, kz, Math.min(0.5, kw * 0.4), 0.05, 0.44, 0, rgb(0x8e9aa2));
        b.box(G.pill, kx - kSide * 0.15, 0.96, kz + 0.18, 0.045, 0.34, 0.045, 0, rgb(PAL.steel));
        b.box(G.pill, kx - kSide * 0.15, 1.28, kz + 0.08, 0.045, 0.045, 0.28, 0, rgb(PAL.steel));
        kit.wash = { x: kx, z: 1.3 };
        // a rug and a plant downstairs, the bed, dresser and lamp up in the loft
        b.box(G.low, 0, 0.006, Math.min(1.6, D * 0.42), Math.min(2.2, W - 2.4), 0.02, Math.min(1.4, D - 1.4), 0, rugC);
        b.box(G.low, -kSide * (halfW - 0.5), 0, Math.max(1.2, lz0 - 0.5), 0.45, 0.5, 0.45, 0, rgb(PAL.pot));
        b.add(G.ball, -kSide * (halfW - 0.5), 1.05, Math.max(1.2, lz0 - 0.5), 0.5, 0.65, 0.5, 0, rgb(PAL.plant));
        const bl = Math.min(1.9, ld - 0.35);
        b.box(G.low, -halfW + 0.66, ly, lz0 + 0.35 + bl / 2, 1.2, 0.4, bl, 0, wood);
        b.box(G.low, -halfW + 0.66, ly + 0.4, lz0 + 0.55, 1.1, 0.14, 0.4, 0, white);
        b.box(G.low, -halfW + 0.66, ly + 0.4, lz0 + 0.35 + bl * 0.62, 1.12, 0.16, Math.max(0.5, bl * 0.5), 0, rgb(PAL.fabric[seed % PAL.fabric.length]));
        b.box(G.low, 0.4, ly, lz0 + ld - 0.4, 1.15, 0.85, 0.4, 0, woodDark);
        b.box(G.low, 0.4, ly + 0.85, lz0 + ld - 0.4, 1.2, 0.06, 0.44, 0, trim);
        b.box(G.pill, sx0 - 0.35, ly, lz0 + ld - 0.4, 0.12, 1.55, 0.12, 0, rgb(PAL.lamp));
        b.box(G.pill, sx0 - 0.35, ly + 1.5, lz0 + ld - 0.4, 0.42, 0.32, 0.42, 0, rgb(PAL.lampWarm));
        kit.light(0, HH - 0.07, lz0 + ld * 0.5, 0.34);
      }
      kit.doors.push({ x: sh, z: 0, y: 0, yaw: 0, label: 'EXIT TO HALLWAY', kind: 'exitApt' });
    } else if (kind === 'deli') {
      // the shop: counter on the right, stocked shelves at the back, a cooler
      if (W >= 2.2) {
        const cz = Math.min(D * 0.45, 1.8);
        furn(halfW - 0.42, 0, cz, 0.65, 0.98, Math.min(2.2, D * 0.6), woodDark, true);
        furn(halfW - 0.42, 0.98, cz, 0.72, 0.06, Math.min(2.3, D * 0.6) + 0.08, white, false);
        furn(halfW - 0.42, 1.32, cz, 0.2, 0.34, 0.5, dark, false);
      }
      if (D >= 2.6) {
        const sz = D - T - 0.24, sw = Math.min(2.6, W - 1.3);
        furn(-halfW + 0.3 + sw / 2, 0, sz, sw, 1.95, 0.42, steel, true);
        const cols = PAL.cushion, wrapC = [0xa84b3c, 0x3f7a56, 0xc08a34, 0x395f83, 0xd6a65f];
        for (let i = 0; i < 6; i++) {
          const gx = -halfW + 0.5 + (i % 3) * (sw / 3.4), gy2 = 0.5 + Math.floor(i / 3) * 0.62;
          furn(gx, gy2, sz - 0.2, 0.22, 0.34, 0.1, rgb(wrapC[i % wrapC.length] || cols[0]), false);
        }
      }
      if (W >= 2.2 && D >= 3.6) furn(-halfW + 0.34, 0, Math.min(D - 1.2, 1.4), 0.46, 1.9, 0.7, rgb(0xd8e6ea), true);
      // a steel wall sink (the same basin the police station lobby has) on a
      // free stretch of wall so she can wash gunshot residue off her hands in
      // any shop or trap house. It hangs on the wall at waist height, with a
      // small footprint, and is put on the first wall stretch clear of the
      // counter, shelves, cooler, doorway and the spot she wakes up in
      {
        const hwS = 0.24, hdS = 0.21;         // basin half extents (0.48 x 0.42)
        const innerX = halfW - 0.005, backZ = D - T / 2 - 0.005;
        const spz = Math.min(1.25, D * 0.4);
        const cols = kit.colliders;
        function sinkFree(cx, cz) {
          if (cx - hwS < -halfW - 0.001 || cx + hwS > innerX + 0.001) return false;
          if (cz - hdS < 0.45 - 0.001 || cz + hdS > backZ + 0.001) return false;
          if (Math.abs(cx - sh) < hwS + 0.55 && cz < 1.9) return false;
          if (Math.abs(cx) < hwS + 0.25 && Math.abs(cz - spz) < hdS + 0.25) return false;
          for (let i = 0; i < cols.length; i++) {
            const c = cols[i];
            // the room's own wall colliders are thin lines on the wall planes
            // and the basin hangs on those walls: they never block it
            if (Math.abs(c.hd) <= 0.1 && (c.z >= D - T - 0.01 || c.z <= T + 0.01 || Math.abs(c.x) >= halfW - 0.01)) continue;
            if (Math.abs(cx - c.x) < hwS + Math.abs(c.hw) + 0.02 &&
                Math.abs(cz - c.z) < hdS + Math.abs(c.hd) + 0.02) return false;
          }
          return true;
        }
        let sxp = null, szp = null, syaw = 0;
        for (let z = 0.75; z <= backZ - hdS && sxp === null; z += 0.08) {
          if (sinkFree(innerX - hwS - 0.001, z)) { sxp = innerX - hwS - 0.001; szp = z; syaw = -Math.PI / 2; }
        }
        for (let z = 0.75; z <= backZ - hdS && sxp === null; z += 0.08) {
          if (sinkFree(-halfW + hwS + 0.001, z)) { sxp = -halfW + hwS + 0.001; szp = z; syaw = Math.PI / 2; }
        }
        for (let x = -halfW + hwS + 0.01; x <= innerX - hwS && sxp === null; x += 0.08) {
          if (sinkFree(x, backZ - hdS - 0.001)) { sxp = x; szp = backZ - hdS - 0.001; syaw = Math.PI; }
        }
        if (sxp !== null) {
          // basin on a steel bracket, white rim and a steel bowl; the tap sits
          // on the wall side of it
          b.box(G.low, sxp, 0.78, szp, 0.44, 0.14, 0.4, 0, steel);
          b.box(G.low, sxp, 0.92, szp, 0.5, 0.06, 0.46, 0, white);
          b.box(G.low, sxp, 0.98, szp, 0.34, 0.04, 0.32, 0, rgb(0x8e9aa2));
          const bx0 = sxp - Math.sin(syaw) * 0.16, bz0 = szp - Math.cos(syaw) * 0.16;
          b.box(G.pill, bx0, 0.94, bz0, 0.045, 0.3, 0.045, 0, white);
          b.box(G.pill, bx0 + Math.sin(syaw) * 0.1, 1.22, bz0 + Math.cos(syaw) * 0.1, 0.045, 0.045, 0.24, 0, white);
          kit.colliders.push({ x: sxp, z: szp, hw: 0.26, hd: 0.24, yaw: 0 });
          kit.wash = { x: sxp, z: szp };
        }
      }
      kit.doors.push({ x: sh, z: 0, y: 0, yaw: 0, label: 'EXIT TO STREET', kind: 'exit' });
    } else if (kind === 'hospital') {
      // the emergency room: reception desk, waiting chairs and treatment beds
      if (D >= 2.4) {
        const rz = Math.min(1.7, D * 0.35), rw = Math.min(2.4, W - 1.2);
        furn(0, 0, rz, rw, 0.96, 0.55, rgb(0xd8e0e4), true);
        furn(0, 0.96, rz, rw + 0.06, 0.06, 0.6, rgb(PAL.woodDark), false);
        furn(0, 1.2, rz + 0.1, 0.5, 0.34, 0.4, dark, false);
      }
      const beds = Math.max(0, Math.min(3, Math.floor((D - 2.6) / 1.9)));
      for (let i = 0; i < beds; i++) {
        const bz = 2.4 + i * 1.85;
        furn(-halfW + 0.62, 0.34, bz, 0.92, 0.12, 1.75, white, true);
        furn(-halfW + 0.62, 0, bz, 1.0, 0.34, 0.12, steel, false);
        furn(-halfW + 0.62, 0.46, bz - 0.5, 0.42, 0.12, 0.32, rgb(PAL.paper), false);
        furn(-halfW + 0.15, 2.45, bz, 0.05, 2.1, 1.6, rgb(0x9ab8c8), false);
        furn(-halfW + 0.92, 0.9, bz + 0.78, 0.2, 0.2, 0.06, rgb(0xe8f4fa), false);
        furn(-halfW + 0.92, 0, bz + 0.78, 0.05, 1.4, 0.05, steel, false);
      }
      if (W >= 2.4 && D >= 3.0) {
        const nch = Math.min(4, Math.floor((W - 1.6) / 0.62));
        for (let i = 0; i < nch; i++) {
          furn(halfW - 0.5 - i * 0.62, 0, 2.4, 0.5, 0.44, 0.5, rgb(0x2f6a8a), false);
          furn(halfW - 0.5 - i * 0.62, 0.44, 2.2, 0.5, 0.46, 0.08, steel, false);
        }
      }
      kit.doors.push({ x: sh, z: 0, y: 0, yaw: 0, label: 'EXIT TO STREET', kind: 'exit' });
    }
    return kit;
  }
  // mount an in-place room behind the building's door (the room group is at the
  // door, turned into the building); the player is not moved by this
  function openKit(kit, kind, bld, label) {
    disposeInterior();
    const d = bld && bld.door ? bld.door : null;
    const g = new THREE.Group();
    let ox = 0, oy = 0, oz = 0, yaw = 0;
    if (d) {
      // a room behind a model's wall sits slightly inside it (inset), so the
      // model's own facade hides the room's front wall and only the doorway
      // the model's wall is cut open for shows the room
      const inset = (typeof d.inset === 'number') ? d.inset : 0;
      ox = d.x - d.nx * (0.03 + inset);
      oz = d.z - d.nz * (0.03 + inset);
      // the room's centre sits at the widest spot inside the footprint: it
      // slides along the street wall by kit.shift, so the doorway stays on
      // the real door (the room's own hole is cut at x = shift)
      const wsh = (kit && typeof kit.shift === 'number') ? kit.shift : 0;
      if (wsh) { ox += wsh * d.nz; oz -= wsh * d.nx; }
      oy = (typeof d.dg === 'number') ? d.dg : worldGroundY(d.x, d.z);
      yaw = Math.atan2(-d.nx, -d.nz);
      g.position.set(ox, oy, oz);
      g.rotation.y = yaw;
    }
    g.name = 'nyc-interior-' + kind;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    g.add(new THREE.Mesh(kit.b.geo(), mat));
    if (kit.tex) {
      if (kit.tex.floor && kit.tex.floor.v > 0) g.add(new THREE.Mesh(kit.tex.floor.geo(), R.floorMat || mat));
      if (kit.tex.wood && kit.tex.wood.v > 0) g.add(new THREE.Mesh(kit.tex.wood.geo(), R.woodFloorMat || mat));
      if (kit.tex.wall && kit.tex.wall.v > 0) g.add(new THREE.Mesh(kit.tex.wall.geo(), R.wallMatI || mat));
      if (kit.tex.ceil && kit.tex.ceil.v > 0) g.add(new THREE.Mesh(kit.tex.ceil.geo(), R.ceilMatI || mat));
      if (kit.tex.door && kit.tex.door.v > 0) g.add(new THREE.Mesh(kit.tex.door.geo(), R.doorMat || mat));
    }
    if (kit.lights.p.length) g.add(new THREE.Mesh(kit.lights.geo(), new THREE.MeshBasicMaterial({ vertexColors: true })));
    mapWorldGroup.add(g);
    const obj = {
      kind: kind, kit: kit, group: g, ox: ox, oy: oy, oz: oz, yaw: yaw,
      cos: Math.cos(yaw), sin: Math.sin(yaw), bld: bld, label: label
    };
    R.stream = obj;
    return obj;
  }
  function placeAtSpawn(obj) {
    const sp = obj.kit.spawn || { x: 0, z: 1, yaw: 0 };
    const w = kitWorld(obj, sp.x, sp.z);
    head.position.set(w.x, obj.oy + EYE, w.z);
    const y = obj.yaw + (sp.yaw || 0);
    state.yaw = y; state.bodyYaw = y;
    state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
  }
  // ---- a real hospital interior: the emergency room every hospital building
  // gets — tiled corridor, reception desk, waiting chairs, treatment beds with
  // curtains and IV stands. Dying puts you back at the nearest one.
  function isHospital(bld) {
    return !!bld && /HOSPITAL|MEDICAL CENTER|MEDICAL|CLINIC|EMERGENCY/i.test(bld.name || '');
  }
  function makeHospital(bld) {
    const kit = new InteriorKit();
    const G = geos(), b = kit.b;
    const wallC = rgb(0xe4e8ea), tile = rgb(0xc8d2d6), trim = rgb(PAL.trim);
    const floorC = rgb(0xd4dce0), steel = rgb(PAL.steel), curtain = rgb(0x9ab8c8);
    const H = 3.0, T = 0.22, W = 14, D = 10;
    b.box(G.low, W / 2, -0.1, D / 2, W, 0.1, D, 0, floorC);
    kit.tex.floor.uvFloor(0, 0, W, D, 0.004, 1.4, [0.94, 0.96, 0.97]);
    function ceil(x0, z0, x1, z1) {
      b.box(G.low, (x0 + x1) / 2, H, (z0 + z1) / 2, x1 - x0, 0.12, z1 - z0, 0, rgb(PAL.ceil));
      kit.tex.ceil.uvFloor(x0, z0, x1, z1, H - 0.004, 2.0, [0.96, 0.97, 0.98], true);
    }
    ceil(0, 0, W, D);
    kit.wallSeg(0, 0, 0, D, T, H, wallC);
    kit.wallSeg(W, 0, W, D, T, H, wallC);
    kit.wallSeg(0, 0, W, 0, T, H, wallC);
    kit.wallSeg(0, D, W, D, T, H, wallC);
    kit.wallSeg(5.0, 0, 5.0, 3.2, T, H, wallC);
    kit.wallSeg(5.0, 5.4, 5.0, D, T, H, wallC);
    kit.ceilings.push({ minX: 0, maxX: W, minZ: 0, maxZ: D, y: H });
    // the tiled corridor down the middle and the baseboards
    b.box(G.low, 2.6, 0.006, D / 2, 4.2, 0.03, D - 0.6, 0, tile);
    b.box(G.low, T + 0.01, 0, D / 2, 0.07, 0.22, D - 0.4, 0, trim);
    b.box(G.low, W - T - 0.01, 0, D / 2, 0.07, 0.22, D - 0.4, 0, trim);
    b.box(G.low, W / 2, 0, T + 0.01, W - 0.4, 0.22, 0.07, 0, trim);
    b.box(G.low, W / 2, 0, D - T - 0.01, W - 0.4, 0.22, 0.07, 0, trim);
    kit.light(1.4, H - 0.06, 1.6, 0.55);
    kit.light(2.4, H - 0.06, 5.2, 0.5);
    kit.light(2.4, H - 0.06, 8.4, 0.5);
    kit.light(9.6, H - 0.06, 1.6, 0.55);
    kit.light(9.6, H - 0.06, 5.0, 0.5);
    kit.light(9.6, H - 0.06, 8.4, 0.5);
    kit.door(1.2, 0.14, 0, 'EXIT TO STREET', 'exit', PAL.door);
    // reception desk and the waiting area
    b.box(G.box, 9.6, 0, 1.0, 3.2, 0.98, 0.9, 0, rgb(0xd8e0e4));
    b.box(G.low, 9.6, 0.98, 1.0, 3.3, 0.1, 1.0, 0, rgb(PAL.woodDark));
    b.box(G.low, 9.6, 0.2, 1.55, 3.2, 0.7, 0.06, 0, rgb(0x9ab8c8));
    b.box(G.box, 9.6, 1.0, 0.6, 0.9, 0.5, 0.5, 0, rgb(PAL.dark));
    b.box(G.low, 9.6, 0.03, 2.6, 0.02, 0.02, 0.02, 0, rgb(PAL.white));
    // the emergency sign on the back wall (a white cross on green)
    b.box(G.low, 9.6, 2.3, D - T - 0.06, 3.4, 0.7, 0.08, 0, rgb(0x2f6a4a));
    b.box(G.low, 9.6, 2.36, D - T - 0.11, 2.6, 0.18, 0.04, 0, rgb(0xf2f2f2));
    b.box(G.low, 9.6, 2.36, D - T - 0.11, 0.6, 0.5, 0.04, 0, rgb(0xf2f2f2));
    // waiting chairs
    for (let i = 0; i < 5; i++) {
      const cx = 6.0 + i * 0.62, cz = 3.4;
      b.box(G.low, cx, 0, cz, 0.52, 0.45, 0.52, 0, steel);
      b.box(G.low, cx, 0.45, cz - 0.22, 0.52, 0.5, 0.08, 0, steel);
      b.box(G.low, cx, 0.48, cz, 0.46, 0.1, 0.46, 0, rgb(0x2f6a8a));
      kit.colliders.push({ x: cx, z: cz, hw: 0.3, hd: 0.3, yaw: 0 });
    }
    // treatment beds with curtains, IV stands and monitors
    for (let i = 0; i < 4; i++) {
      const bz = 2.0 + i * 2.0, bx = 2.6;
      b.box(G.low, bx, 0.38, bz, 1.0, 0.12, 2.0, 0, rgb(PAL.white));
      b.box(G.low, bx, 0, bz, 1.12, 0.38, 0.12, 0, steel);
      for (let q = 0; q < 2; q++) b.box(G.pill, bx + (q ? 0.45 : -0.45), 0, bz + (q ? 0.85 : -0.85), 0.07, 0.42, 0.07, 0, steel);
      b.box(G.low, bx, 0.48, bz + 0.68, 0.5, 0.12, 0.36, 0, rgb(PAL.paper));
      b.box(G.low, bx, 0.46, bz - 0.3, 0.8, 0.06, 1.1, 0, rgb(0xd8e6ee));
      b.box(G.pill, bx - 0.66, 2.4, bz, 0.04, 0.04, 2.1, 0, steel);
      b.box(G.low, bx - 0.66, 0.12, bz + 0.5, 0.05, 2.1, 1.0, 0, curtain);
      b.box(G.pill, bx + 0.68, 0, bz + 0.9, 0.05, 1.7, 0.05, 0, steel);
      b.box(G.pill, bx + 0.68, 1.7, bz + 0.9, 0.32, 0.04, 0.04, 0, steel);
      b.add(G.ball, bx + 0.81, 1.48, bz + 0.9, 0.18, 0.26, 0.18, 0, rgb(0xe8f4fa));
      b.box(G.box, bx + 0.75, 0.7, bz - 0.3, 0.42, 0.32, 0.42, 0, rgb(PAL.dark));
      kit.colliders.push({ x: bx, z: bz, hw: 0.6, hd: 1.05, yaw: 0 });
    }
    // benches along the back right and the desk
    b.box(G.box, 10.6, 0, 8.0, 3.2, 0.45, 0.8, 0, steel);
    b.box(G.low, 10.6, 0.45, 8.35, 3.2, 0.5, 0.08, 0, steel);
    kit.colliders.push({ x: 9.6, z: 1.0, hw: 1.65, hd: 0.5, yaw: 0 });
    kit.colliders.push({ x: 10.6, z: 8.0, hw: 1.65, hd: 0.45, yaw: 0 });
    kit.bounds = { minX: 0.3, maxX: W - 0.3, minZ: 0.3, maxZ: D - 0.3 };
    kit.spawn = { x: 1.2, z: 1.9, yaw: Math.PI };
    return kit;
  }
  // can she stand here and walk away? a respawn or a doorway hand-off must
  // never drop her inside a wall, a prop, a stairwell or the carriageway: inside
  // a collider every step is refused and she is stuck on the spot
  function standSpot(x, z) {
    if (!inLand(x, z)) return null;
    for (let i = 0; i < R.streets.length; i++) {
      const st = R.streets[i], pts = st.pts;
      const lim = st.w / 2 + 0.35;
      for (let k = 1; k < pts.length; k++) {
        const ax = pts[k - 1][0], az = pts[k - 1][1], bx = pts[k][0], bz = pts[k][1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
        const qx = ax + dx * t, qz = az + dz * t;
        if (Math.hypot(x - qx, z - qz) < lim) return null;
      }
    }
    const y = worldGroundY(x, z) + streetTopAt(x, z);
    if (blocksAt(x, z, y, 0.42)) return null;
    return y;
  }
  // the nearest hospital's door (who you wake up beside after going down)
  function hospitalAt(x, z, maxD) {
    // she wakes up on the street: never inside the room she went down in
    // (an interior left open would keep its own walls around her)
    R.interior = null;
    R.bldName = '';
    let best = null, bd = (maxD || 1e9) * (maxD || 1e9);
    for (let i = 0; i < R.buildings.length; i++) {
      const b = R.buildings[i];
      if (!isHospital(b) || !b.door) continue;
      const dx = b.door.x - x, dz = b.door.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      // a few steps out from the door until one is pavement she can walk from
      const yaw = Math.atan2(-best.door.nx, -best.door.nz);
      for (let k = 0; k < 6; k++) {
        const dist = 1.7 + k * 0.9;
        const dx = best.door.x + best.door.nx * dist, dz = best.door.z + best.door.nz * dist;
        const y = standSpot(dx, dz);
        if (y !== null) return { x: dx, z: dz, y: y, yaw: yaw, name: best.name || 'HOSPITAL', bld: best };
      }
    }
    // the city data has no HOSPITAL building (or its doorway is blocked): the
    // cleared sidewalk around the station, in the station's own frame, the
    // first spot she can stand on and step away from
    const s = R.station || { x: 0, z: 0, yaw: 0 };
    const sy = s.yaw || 0;
    const ux = Math.sin(sy), uz = Math.cos(sy), rx = Math.cos(sy), rz = -Math.sin(sy);
    const tries = [[0, 7.5], [0, -7.5], [2.7, 7.5], [-2.7, 7.5], [0, 10.5], [2.7, -7.5], [-2.7, -7.5],
      [0, -10.5], [3.4, 0], [-3.4, 0], [0, 14], [0, -14], [0, 18], [0, -18]];
    for (let i = 0; i < tries.length; i++) {
      const px = s.x + rx * tries[i][0] + ux * tries[i][1];
      const pz = s.z + rz * tries[i][0] + uz * tries[i][1];
      const y = standSpot(px, pz);
      if (y !== null) {
        return { x: px, z: pz, y: y, yaw: sy, name: 'NEW YORK HOSPITAL', bld: { name: 'NEW YORK HOSPITAL', seed: 'nyc-hospital' }, fallback: true };
      }
    }
    const fy = worldGroundY(s.x, s.z) + streetTopAt(s.x, s.z);
    return { x: s.x, z: s.z, y: fy, yaw: sy, name: 'NEW YORK HOSPITAL', bld: { name: 'NEW YORK HOSPITAL', seed: 'nyc-hospital' }, fallback: true };
  }

  function enterRoom(bld, kind, label) {
    if (!bld || !bld.door) return null;
    if (label === undefined || label === null) label = roomLabelFor(bld, kind);
    const kit = makePlaceKit(kind, bld, label);
    if (!kit) { bld.roomOk = false; return null; }
    bld.roomOk = true;
    const obj = openKit(kit, kind, bld, label);
    R.interior = obj;
    R.bldName = bld.name || 'NEW YORK';
    // a shop panel left open over the street is put away for the room HUD
    if (global.RPShops && typeof global.RPShops.close === 'function') { try { global.RPShops.close(); } catch (_) {} }
    return obj;
  }
  function enterStore(bld) {
    const obj = enterRoom(bld, 'deli');
    if (!obj) return;
    placeAtSpawn(obj);
    // the store's own shelf: the shop panel opens as you walk in
    if (global.RPShops) { try { global.RPShops.openShop(bld); } catch (_) {} }
  }
  function enterHall(bld, floorNo) {
    if (isSchool(bld)) {
      const sobj = enterRoom(bld, 'school', 'MIDTOWN HIGH SCHOOL');
      if (sobj) placeAtSpawn(sobj);
      return;
    }
    if (bld && bld.policeStation) {
      const pobj = enterRoom(bld, 'police', 'POLICE STATION');
      if (pobj) placeAtSpawn(pobj);
      return;
    }
    if (bld && isHospital(bld)) { enterHospital(bld); return; }
    if (bld && bld.store >= 0 && !(floorNo || 0)) { enterStore(bld); return; }
    const obj = enterRoom(bld, 'hall', 'HALLWAY · FLOOR 1');
    if (obj) placeAtSpawn(obj);
  }
  function enterApt(bld, label) {
    const obj = enterRoom(bld, 'apt', label + ' · FURNISHED APARTMENT');
    if (obj) placeAtSpawn(obj);
  }
  function enterHospital(bld) {
    const obj = enterRoom(bld, 'hospital', 'HOSPITAL · EMERGENCY ROOM');
    if (obj) placeAtSpawn(obj);
  }
  function exitToStreet() {
    const I = R.interior || R.stream;
    const bld = I && I.bld ? I.bld : null;
    R.interior = null;
    R.bldName = '';
    if (!bld) return;
    // the street outside the door: a spot she can stand on and step away from,
    // never inside the next wall over (a doorway that opens onto a collider
    // would leave her stuck the moment she walks out)
    let px = bld.door.x + bld.door.nx * 1.4, pz = bld.door.z + bld.door.nz * 1.4;
    let gy = null, found = false;
    const etx = bld.door.nz, etz = -bld.door.nx;
    for (let k = 0; k < 7 && !found; k++) {
      const dist = 1.4 + k * 0.8;
      // fan out sideways too: straight out of some doors is walled off, the
      // clear pavement is a step to one side of the doorway
      for (let lat = -4.2; lat <= 4.21 && !found; lat += 0.7) {
        const dx = bld.door.x + bld.door.nx * dist + etx * lat;
        const dz = bld.door.z + bld.door.nz * dist + etz * lat;
        const y = standSpot(dx, dz);
        if (y !== null) { px = dx; pz = dz; gy = y; found = true; }
      }
    }
    if (gy === null) gy = worldGroundY(px, pz) + streetTopAt(px, pz);
    head.position.set(px, gy + EYE, pz);
    state.yaw = Math.atan2(-bld.door.nx, -bld.door.nz);
    state.bodyYaw = state.yaw;
    state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
  }
  // back into the room she left (a saved hallway, apartment or store): the
  // server keeps the room, the building and her spot inside it, so joining the
  // persistent city puts her back exactly where she stood
  function restore(saved) {
    if (!saved || typeof saved !== 'object' || !R.active) return false;
    const kind = String(saved.room || '');
    if (!kind || kind === 'int') return false;
    const parts = String(saved.bld || '').split('|');
    const bname = parts[0] || '', label = parts[1] || '';
    let bld = null;
    for (let i = 0; i < R.buildings.length; i++) {
      const b = R.buildings[i];
      if ((b.name || '') !== bname) continue;
      if (kind === 'deli' && b.store < 0) continue;
      if (kind === 'hospital' && !isHospital(b)) continue;
      if (kind !== 'deli' && kind !== 'hospital' && b.store >= 0) continue;
      bld = b; break;
    }
    if (!bld) return false;
    if (kind === 'deli') enterStore(bld);
    else if (kind === 'hospital') enterHospital(bld);
    else if (kind === 'apt') enterApt(bld, label.split(' · ')[0]);
    else enterHall(bld, 0);
    const I = R.interior;
    if (!I) return false;
    const sp = I.kit.spawn || { x: 0, z: 1 };
    let lx = typeof saved.lx === 'number' ? saved.lx : sp.x;
    let lz = typeof saved.lz === 'number' ? saved.lz : sp.z;
    // the saved world spot is the truth when there is one: it is measured in
    // the room's own turned frame (raw lx/lz offsets landed her in a wall in a
    // room that faces another way)
    if (typeof saved.x === 'number' && typeof saved.z === 'number') {
      const lp = kitLocal(I, saved.x, saved.z);
      lx = lp.x; lz = lp.z;
    }
    const b = I.kit.bounds;
    if (lx < b.minX || lx > b.maxX || lz < b.minZ || lz > b.maxZ) { lx = sp.x; lz = sp.z; }
    let w = kitWorld(I, lx, lz);
    // never come back standing inside a wall or a prop: fall back to the room's
    // own spawn spot, which is always clear
    if (insideHitObstacle(w.x, w.z, 0.2, I.oy)) {
      w = kitWorld(I, sp.x, sp.z);
    }
    head.position.set(w.x, I.oy + EYE, w.z);
    state.yaw = I.yaw + (sp.yaw || 0); state.bodyYaw = state.yaw;
    state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
    return true;
  }

  // ---- prompts & interaction
  function nearestPrompt() {
    const I = R.interior;
    if (I) {
      const lp = kitLocal(I, head.position.x, head.position.z);
      const lx = lp.x, lz = lp.z;
      let best = null, bd = 1.7 * 1.7;
      const doors = I.kit.doors;
      for (let i = 0; i < doors.length; i++) {
        const dr = doors[i], dx = dr.x - lx, dz = dr.z - lz, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = dr; }
      }
      if (!best) return null;
      if (best.kind === 'apt') return { label: 'ENTER ' + best.label, run: function () { enterApt(I.bld, best.label); } };
      if (best.kind === 'exitApt') return { label: 'BACK TO HALLWAY', run: function () { enterHall(I.bld, 0); } };
      if (best.kind === 'exit') return { label: 'EXIT TO STREET', run: function () { exitToStreet(); } };
      return null;
    }
    // on the street: nearest real building door
    if (global.RPSubway && global.RPSubway.prompt) {
      const sp = global.RPSubway.prompt();
      if (sp) return sp;
      if (global.RPSubway.inSubway && global.RPSubway.inSubway(head.position.x, head.position.z, head.position.y - EYE)) return null;
    }
    let bld = null, bd = 1.9 * 1.9;
    for (let i = 0; i < R.doorList.length; i++) {
      const b = R.doorList[i], dx = b.door.x - head.position.x, dz = b.door.z - head.position.z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; bld = b; }
    }
    if (!bld) return null;
    if (isHospital(bld)) {
      return { label: 'ENTER HOSPITAL', run: function () { enterHospital(bld); } };
    }
    if (bld.policeStation) {
      return { label: 'ENTER POLICE STATION', run: function () { enterHall(bld, 0); } };
    }
    if (isSchool(bld)) {
      return { label: 'HIGH SCHOOL', run: function () { enterHall(bld, 0); } };
    }
    if (bld.store >= 0) {
      const sn = bld.trapHouse ? 'TRAP HOUSE' : SHOP_NAMES[bld.store % SHOP_NAMES.length].name;
      return { label: 'ENTER ' + sn, run: function () { enterStore(bld); } };
    }
    return { label: 'ENTER BUILDING', run: function () { enterHall(bld, 0); } };
  }
  let promptEl = null, promptBtn = null, promptAction = null;
  function ensurePrompt() {
    if (promptEl) return;
    promptEl = document.getElementById('nyc-prompt');
    promptBtn = document.getElementById('nyc-prompt-btn');
    if (promptBtn) {
      promptBtn.addEventListener('touchstart', function (e) { e.preventDefault(); e.stopPropagation(); interact(); }, { passive: false });
      promptBtn.addEventListener('mousedown', function (e) { e.preventDefault(); e.stopPropagation(); interact(); });
    }
  }
  // ---- the day/night cycle (GTA V's clock, sped up: 24 in-game hours in 24
  // real minutes, 1 real second an in-game minute). Sun, sky dome, fog, water,
  // signs and the night lights all follow it.
  function timeClock() {
    const t = R.time || 0;
    const hh = Math.floor(t), mm = Math.floor((t - hh) * 60);
    return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }
  function applyTimeOfDay() {
    if (typeof scene === 'undefined' || !R.skyGeo) return;
    const sa = ((R.time || 0) - 6) / 24 * Math.PI * 2;
    const sh = Math.sin(sa);
    const day = smooth01((sh + 0.08) / 0.28);
    const warm = Math.max(0, 1 - Math.abs(sh) / 0.35) * (sh > -0.35 ? 1 : 0);
    const dayTop = [0.58, 0.70, 0.82], dayHor = [0.86, 0.84, 0.79];
    const setTop = [0.38, 0.34, 0.48], setHor = [0.94, 0.58, 0.34];
    const ngtTop = [0.06, 0.08, 0.14], ngtHor = [0.14, 0.16, 0.23];
    let top, hor;
    if (sh >= 0) {
      const k = smooth01(Math.min(1, sh / 0.32));
      top = mixc(setTop, dayTop, k); hor = mixc(setHor, dayHor, k);
    } else {
      const k = smooth01(Math.min(1, -sh / 0.28));
      top = mixc(setTop, ngtTop, k); hor = mixc(setHor, ngtHor, k);
    }
    // the sky dome gradient (only repainted when the hour moved)
    if (Math.abs((R.time || 0) - (R.skyT === undefined ? -99 : R.skyT)) > 0.02) {
      R.skyT = R.time || 0;
      const pos = R.skyGeo.attributes.position, col = R.skyGeo.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        const t = smooth01(clamp((pos.getY(i) + 80) / 620, 0, 1));
        const c = mixc(hor, top, t);
        col.setXYZ(i, c[0], c[1], c[2]);
      }
      col.needsUpdate = true;
    }
    if (typeof ambientLight !== 'undefined') {
      ambientLight.intensity = lerp(0.2, 0.85, day);
      ambientLight.color.setRGB(lerp(0.8, 1, day) + warm * 0.08, lerp(0.84, 1, day), lerp(0.96, 1, day) - warm * 0.06);
    }
    if (typeof sun !== 'undefined') {
      sun.intensity = lerp(0.06, 0.6, day);
      sun.color.setRGB(1, lerp(0.86, 0.95, day) + warm * 0.04, lerp(0.78, 0.9, day) - warm * 0.14);
      sun.position.set(Math.cos(sa) * 320, Math.max(14, sh * 420), Math.sin(sa) * 180);
    }
    if (scene.fog) {
      // the draw distance slider is the view radius here too: the fog ends at
      // the chosen radius and cullTiles drops every tile past it, so the city
      // sent to the phone is only what the slider asks for (Low quality keeps
      // its own shorter 180 m cap)
      const ddRaw = (typeof state !== 'undefined' && state && state.drawDistance) ? state.drawDistance : 220;
      const ddCap = (typeof state !== 'undefined' && state && state.graphicsQuality === 'low') ? 180 : 460;
      const dd = Math.max(90, Math.min(ddCap, ddRaw));
      scene.fog.near = Math.min(lerp(60, 85, day), dd * 0.34);
      scene.fog.far = dd;
      scene.fog.color.setRGB(hor[0], hor[1], hor[2]);
    }
    if (scene.background && scene.background.isColor) scene.background.setRGB(hor[0], hor[1], hor[2]);
    if (R.waterMat) {
      const wc = mixc([0.2, 0.24, 0.3], [0.56, 0.6, 0.61], day);
      R.waterMat.color.setRGB(wc[0], wc[1], wc[2]);
    }
    if (R.signMat) {
      const s = lerp(1.0, 0.72, day);
      R.signMat.color.setRGB(s, s, s);
      if (R.nameMat) R.nameMat.color.setRGB(s, s, s);
      if (R.sigMat) R.sigMat.color.setRGB(s, s, s);
    }
    if (R.glowMat && R.glowMesh) {
      const on = clamp((0.55 - day) / 0.4, 0, 1);
      R.glowMesh.visible = on > 0.02;
      R.glowMat.opacity = on;
    }
    if (R.poolMat) {
      const pon = clamp((0.55 - day) / 0.4, 0, 1);
      R.poolOn = pon > 0.02;
      R.poolMat.opacity = pon * 0.85;
    }
    // the sky dome rides with the camera so the horizon stays unbroken
    if (typeof camera !== 'undefined' && R.skyMesh) {
      R.skyMesh.position.set(camera.position.x, camera.position.y - 40, camera.position.z);
    }
    R.day = day;
  }

  // ---- GTA-style minimap + full map (Role Play only) ---------------------
  // The base map is drawn once from the real street and building data, so it
  // always matches the map on the ground. The minimap draws that canvas turned
  // to her heading; tapping it opens the whole map where you drag to pan,
  // pinch (or + / -) to zoom, tap to set a checkpoint and clear it again.
  const MM = {
    base: null, S: 1024, open: false, zoom: 0.5, cx: 0, cz: 0, wp: null,
    canvas: null, ctx: null, mini: null, mctx: null,
    lastDraw: 0, lastBig: 0, moved: false, downX: 0, downY: 0, lastX: 0, lastY: 0,
    bigCache: null, bigKey: '', miniKey: '', bigDrawKey: '', bigQueued: false, baseVer: 0
  };
  // the map base is rebuilt whenever a 3D model hides or replaces footprints:
  // bump the version so both maps redraw with the new base
  function mapBaseDirty() {
    MM.base = null; MM.baseVer++;
    MM.miniKey = ''; MM.bigKey = ''; MM.bigDrawKey = '';
  }
  function mapBase() {
    if (MM.base) return MM.base;
    const S = MM.S;
    const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
    const ctx = cv.getContext('2d');
    const k = S / (EDGE * 2);
    function X(x) { return (x + EDGE) * k; }
    function Z(z) { return (z + EDGE) * k; }
    function path(ring) {
      ctx.beginPath();
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i];
        if (i) ctx.lineTo(X(p[0]), Z(p[1])); else ctx.moveTo(X(p[0]), Z(p[1]));
      }
      ctx.closePath();
    }
    // water, land (the map floor with the real water cut out), building
    // footprints, then the street grid on top
    ctx.fillStyle = '#18232e'; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#343b44';
    ctx.beginPath();
    ctx.rect(0, 0, S, S);
    (R.water || []).forEach(function (W) {
      [W.ring].concat(W.holes || []).forEach(function (ring) {
        if (!ring || ring.length < 3) return;
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i];
          if (i) ctx.lineTo(X(p[0]), Z(p[1])); else ctx.moveTo(X(p[0]), Z(p[1]));
        }
        ctx.closePath();
      });
    });
    ctx.fill('evenodd');
    ctx.fillStyle = '#454d58';
    (R.buildings || []).forEach(function (b) {
      if (b.hiddenModel) return;
      const ring = b.ring; if (!ring || ring.length < 3) return;
      path(ring); ctx.fill();
    });
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const streets = R.streets || [];
    function strokeStreet(st, w) {
      const pts = st.pts; if (!pts || pts.length < 2) return;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (i) ctx.lineTo(X(p[0]), Z(p[1])); else ctx.moveTo(X(p[0]), Z(p[1]));
      }
      ctx.stroke();
    }
    // dark casing, then the lighter grey road surface
    ctx.strokeStyle = '#20262e';
    for (let i = 0; i < streets.length; i++) strokeStreet(streets[i], Math.max(1.6, streets[i].w * k + 1.4));
    ctx.strokeStyle = '#7d8794';
    for (let i = 0; i < streets.length; i++) strokeStreet(streets[i], Math.max(1.0, streets[i].w * k * 0.62));
    if (global.RPSubway && global.RPSubway.drawMapBase) {
      try { global.RPSubway.drawMapBase(ctx, X, Z); } catch (_) {}
    }
    MM.base = cv;
    return cv;
  }
  function roundPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function headingNow() {
    let y = state.bodyYaw;
    if (typeof y !== 'number' || !isFinite(y)) y = state.yaw || 0;
    return y;
  }
  function wpMarker(ctx, sx, sy) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18, 16, 12, 0.8)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#f2b13a'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.moveTo(0, -4); ctx.lineTo(0, 4);
    ctx.lineWidth = 2; ctx.strokeStyle = '#f9d36c'; ctx.stroke();
    ctx.restore();
  }
  // ---- map detail: numbered neighbourhoods (100+), street names, markers ----
  // Every land cell of the map gets its own number, counting up from 100 (the
  // FiveM postal map look), and every real street carries its name along the
  // centreline. Both are drawn live on the minimap and the big map from the
  // real street and land data, so they always match the map on the ground.
  const MD = { built: false, ref: null, zones: [], streets: [], ZG: 128 };
  function mapDetail() {
    if (MD.built && MD.ref === R.buildings) return MD;
    MD.built = true;
    MD.ref = R.buildings;
    MD.zones.length = 0; MD.streets.length = 0;
    const G = MD.ZG;
    let n = 100;
    for (let gz = -EDGE; gz < EDGE; gz += G) {
      for (let gx = -EDGE; gx < EDGE; gx += G) {
        const cx = gx + G / 2, cz = gz + G / 2;
        if (!inLand(cx, cz)) continue;
        MD.zones.push({ x: cx, z: cz, n: n++ });
      }
    }
    const list = R.streets || [];
    for (let i = 0; i < list.length; i++) {
      const st = list[i], pts = st.pts || [];
      if (!st.name || pts.length < 2) continue;
      let acc = 0, next = 45;
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        if (l < 1e-3) continue;
        while (next <= acc + l) {
          const t = (next - acc) / l;
          const x = a[0] + dx * t, z = a[1] + dz * t;
          if (inLand(x, z)) MD.streets.push({ x: x, z: z, ux: dx / l, uz: dz / l, name: String(st.name).toUpperCase() });
          next += 95;
        }
        acc += l;
      }
    }
    return MD;
  }
  // map markers: the police station, the trap houses and the shops (delis and
  // clothing stores carry their own markers and names so they can be found)
  const MAP_SHOP_KINDS = ['corner', 'corner', 'corner', 'liquor', 'corner', 'gun', 'clothes', 'pawn',
    'corner', 'corner', 'gas', 'corner', 'corner', 'corner', 'pawn', 'gas'];
  function mapMarkers() {
    const out = [];
    if (R.policeStation && R.policeStation.door) out.push({ x: R.policeStation.door.x, z: R.policeStation.door.z, kind: 'pd' });
    if (!R.school) {
      const bl = R.buildings || [];
      for (let i = 0; i < bl.length; i++) if (isSchool(bl[i])) { R.school = bl[i]; break; }
    }
    if (R.school && R.school.door) out.push({ x: R.school.door.x, z: R.school.door.z, kind: 'school' });
    const tr = R.trapHouses || [];
    for (let i = 0; i < tr.length; i++) if (tr[i] && tr[i].door) out.push({ x: tr[i].door.x, z: tr[i].door.z, kind: 'trap' });
    const gs = R.gasStations || [];
    for (let i = 0; i < gs.length; i++) if (gs[i] && gs[i].door) out.push({ x: gs[i].door.x, z: gs[i].door.z, kind: 'gas' });
    const bl = R.buildings || [];
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (!b || !b.door || b.store < 0 || b.hiddenModel || b.noVisual || b.modelBlock) continue;
      const k = MAP_SHOP_KINDS[Math.abs(b.store | 0) % MAP_SHOP_KINDS.length];
      if (k !== 'corner' && k !== 'clothes') continue;
      out.push({ x: b.door.x, z: b.door.z, kind: k === 'clothes' ? 'clothes' : 'deli' });
    }
    return out;
  }
  const MAP_GLOW = { x: 0, z: 0, until: 0 };
  // Every map label is rasterised once into a small offscreen sprite with the
  // same font, outline and fill and then blitted: a redraw (every pan, pinch
  // and zoom frame while the map is dragged) is a few hundred image blits
  // instead of a few thousand text rasterisations, and the map looks the same
  const LBL = new Map();
  function labelSprite(text, size, lw, stroke, fill) {
    const key = size + '|' + lw + '|' + stroke + '|' + fill + '|' + text;
    let s = LBL.get(key);
    if (s) return s;
    const font = 'bold ' + size + 'px Arial, Helvetica, sans-serif';
    if (!LBL.meas) {
      const mc = document.createElement('canvas').getContext('2d');
      mc.font = font;
      LBL.meas = mc;
    }
    LBL.meas.font = font;
    const tw = Math.ceil(LBL.meas.measureText(text).width);
    const w = tw + 8, h = Math.ceil(size * 1.8) + 4;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (lw > 0) { c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(text, w / 2, h / 2); }
    c.fillStyle = fill; c.fillText(text, w / 2, h / 2);
    s = { cv: cv, w: w, h: h };
    if (LBL.size > 3000) LBL.clear();
    LBL.set(key, s);
    return s;
  }
  function drawMapLabels(ctx, W, H, proj, mini, px, pz, yaw) {
    const D = mapDetail();
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // numbered neighbourhoods
    const zSize = mini ? 10 : 13;
    for (let i = 0; i < D.zones.length; i++) {
      const zn = D.zones[i];
      if (mini && Math.abs(zn.x - px) + Math.abs(zn.z - pz) > 150) continue;
      const p = proj(zn.x, zn.z);
      if (!p || p[0] < -14 || p[0] > W + 14 || p[1] < -12 || p[1] > H + 12) continue;
      const sp = labelSprite(String(zn.n), zSize, 3, 'rgba(8,12,18,0.78)', 'rgba(236,230,214,0.82)');
      ctx.drawImage(sp.cv, Math.round(p[0] - sp.w / 2), Math.round(p[1] - sp.h / 2));
    }
    // street names along the road
    const sSize = mini ? 8 : 11;
    const sLw = mini ? 2.4 : 3;
    const sFill = mini ? 'rgba(255,255,255,0.92)' : 'rgba(246,240,226,0.92)';
    const lim = mini ? 58 : 1e9;
    for (let i = 0; i < D.streets.length; i++) {
      if (proj.showStreets === false) break;
      const s = D.streets[i];
      if (mini) {
        const dx = s.x - px, dz = s.z - pz;
        if (dx * dx + dz * dz > lim * lim) continue;
      }
      const p = proj(s.x, s.z);
      if (!p || p[0] < -50 || p[0] > W + 50 || p[1] < -20 || p[1] > H + 20) continue;
      const dv = proj.dir ? proj.dir(s.ux, s.uz) : [s.ux, s.uz];
      const sx = dv[0], sy = dv[1];      // the street's direction on screen
      let ang = Math.atan2(sy, sx);
      if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
      const sp = labelSprite(s.name, sSize, sLw, 'rgba(8,12,18,0.8)', sFill);
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(ang);
      ctx.drawImage(sp.cv, -sp.w / 2, -sp.h / 2);
      ctx.restore();
    }
    // markers: the police station and the trap houses
    const mk = mapMarkers();
    for (let i = 0; i < mk.length; i++) {
      const m = mk[i];
      const p = proj(m.x, m.z);
      if (!p || p[0] < -20 || p[0] > W + 20 || p[1] < -20 || p[1] > H + 20) continue;
      const r = mini ? 6 : 8;
      ctx.beginPath();
      if (m.kind === 'pd') {
        ctx.fillStyle = '#2f6fd6'; ctx.strokeStyle = '#eaf2ff'; ctx.lineWidth = 2;
        ctx.rect(p[0] - r, p[1] - r, r * 2, r * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + (mini ? 7 : 9) + 'px Arial, Helvetica, sans-serif';
        ctx.fillText('PD', p[0], p[1] + 0.5);
        if (!mini) {
          ctx.font = 'bold 10px Arial, Helvetica, sans-serif'; ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(8,12,18,0.85)'; ctx.fillStyle = '#cfe2ff';
          ctx.strokeText('POLICE STATION', p[0], p[1] - r - 8);
          ctx.fillText('POLICE STATION', p[0], p[1] - r - 8);
        } else {
          // on the minimap the station is named by its jail cells, so the
          // building with the cell block is easy to pick out of the blocks
          const sp = labelSprite('JAIL CELLS', 8, 2.4, 'rgba(8,12,18,0.9)', '#dbe9ff');
          ctx.drawImage(sp.cv, Math.round(p[0] - sp.w / 2), Math.round(p[1] + r + 2));
        }
      } else if (m.kind === 'school') {
        // the high school: a gold marker with its name under it on both maps
        ctx.fillStyle = '#f6c95a'; ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(p[0] - r, p[1] - r, r * 2, r * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#1a1208'; ctx.font = 'bold ' + (mini ? 6 : 8) + 'px Arial, Helvetica, sans-serif';
        ctx.fillText('SCH', p[0], p[1] + 0.5);
        const ssp = labelSprite(mini ? 'SCHOOL' : 'HIGH SCHOOL', mini ? 8 : 10, mini ? 2.4 : 3,
          'rgba(8,12,18,0.9)', '#ffe6a8');
        ctx.drawImage(ssp.cv, Math.round(p[0] - ssp.w / 2), Math.round(p[1] + r + 2));
      } else if (m.kind === 'gas') {
        // the gas stations: an orange pump marker named on both maps
        ctx.fillStyle = '#e58a1f'; ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(p[0] - r * 0.9, p[1] - r * 0.9, r * 1.8, r * 1.8);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff8e6'; ctx.font = 'bold ' + (mini ? 7 : 9) + 'px Arial, Helvetica, sans-serif';
        ctx.fillText('GAS', p[0], p[1] + 0.5);
        const gsp = labelSprite('GAS STATION', mini ? 7 : 10, 2.6, 'rgba(8,12,18,0.9)', '#ffd9a0');
        ctx.drawImage(gsp.cv, Math.round(p[0] - gsp.w / 2), Math.round(p[1] + r + 2));
      } else if (m.kind === 'deli' || m.kind === 'clothes') {
        // the shops: a coloured diamond at the door, named on the minimap (and
        // on the full map once it is zoomed in, where a name fits)
        const deli = m.kind === 'deli';
        const dr = mini ? 4 : 6;
        ctx.fillStyle = deli ? '#2f8f4e' : '#b04a8f';
        ctx.strokeStyle = 'rgba(8,12,18,0.88)'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1] - dr); ctx.lineTo(p[0] + dr, p[1]);
        ctx.lineTo(p[0], p[1] + dr); ctx.lineTo(p[0] - dr, p[1]);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        const zoomShown = mini || (proj.scale || 0) >= 1.4;
        if (zoomShown) {
          const sp = labelSprite(deli ? 'DELI' : 'CLOTHES', mini ? 8 : 10, mini ? 2.4 : 3,
            'rgba(8,12,18,0.9)', deli ? '#c9f2d6' : '#f7d3ef');
          ctx.drawImage(sp.cv, Math.round(p[0] - sp.w / 2), Math.round(p[1] + dr + 1));
        }
      } else {
        ctx.fillStyle = '#c8791f'; ctx.strokeStyle = '#fff1d6'; ctx.lineWidth = 2;
        ctx.arc(p[0], p[1], r * 0.82, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + (mini ? 7 : 9) + 'px Arial, Helvetica, sans-serif';
        ctx.fillText('T', p[0], p[1] + 0.5);
        if (!mini) {
          ctx.font = 'bold 10px Arial, Helvetica, sans-serif'; ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(8,12,18,0.85)'; ctx.fillStyle = '#ffd9a0';
          ctx.strokeText('TRAP HOUSE', p[0], p[1] - r - 8);
          ctx.fillText('TRAP HOUSE', p[0], p[1] - r - 8);
        }
      }
    }
    // dispatch alert: a two-block red glow where a shot went off
    if (MAP_GLOW.until > Date.now()) {
      const gp = proj(MAP_GLOW.x, MAP_GLOW.z);
      if (gp) {
        const rr = mini ? 44 : 46 * (proj.scale || 1);
        const g = ctx.createRadialGradient(gp[0], gp[1], 2, gp[0], gp[1], Math.max(18, rr));
        g.addColorStop(0, 'rgba(255,60,40,0.55)');
        g.addColorStop(1, 'rgba(255,60,40,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(gp[0], gp[1], Math.max(18, rr), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  // what the markers and the dispatch glow say right now: part of both map
  // caches' keys, so a marker that is picked or a glow that moves or fades
  // redraws the map instead of leaving a stale picture
  function mapExtrasSig(now) {
    let s = '';
    const ps = R.policeStation;
    if (ps && ps.door) s += 'p' + Math.round(ps.door.x) + ',' + Math.round(ps.door.z);
    const tr = R.trapHouses || [];
    for (let i = 0; i < tr.length; i++) if (tr[i] && tr[i].door) s += '|t' + Math.round(tr[i].door.x) + ',' + Math.round(tr[i].door.z);
    if (R.school && R.school.door) s += '|s' + Math.round(R.school.door.x) + ',' + Math.round(R.school.door.z);
    if (MAP_GLOW.until > now) s += '|g' + Math.round(MAP_GLOW.x) + ',' + Math.round(MAP_GLOW.z);
    return s;
  }
  function drawMinimap(now) {
    const cv = MM.mini; if (!cv) return;
    if (now - MM.lastDraw < 30) return;
    MM.lastDraw = now;
    const ctx = MM.mctx, W = cv.width, H = cv.height;
    const yawNow = headingNow();
    const px0 = head.position.x, pz0 = head.position.z;
    // nothing moved, turned or changed on the map: the frame already drawn is
    // the same picture, so skip the whole redraw (no base blit, no labels)
    const mKey = W + 'x' + H + '|' + px0 + '|' + pz0 + '|' + yawNow + '|' +
      (R.interior ? 1 : 0) + '|' + (MM.wp ? 1 : 0) + '|' + MM.baseVer + '|' + mapExtrasSig(now);
    if (mKey === MM.miniKey) return;
    MM.miniKey = mKey;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    roundPath(ctx, 0, 0, W, H, 24); ctx.clip();
    ctx.fillStyle = '#10151b'; ctx.fillRect(0, 0, W, H);
    const yaw = yawNow;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const px = head.position.x, pz = head.position.z;
    const I = R.interior;
    const s = H / 92;  // GTA minimap zoom: about 92 m top to bottom
    if (!I) {
      const base = mapBase();
      const kb = base.width / (EDGE * 2);
      const a = (rx * s) / kb, c = (rz * s) / kb;
      const b = (-fx * s) / kb, d = (-fz * s) / kb;
      const e = ((-EDGE - px) * rx + (-EDGE - pz) * rz) * s + W / 2;
      const f = -((-EDGE - px) * fx + (-EDGE - pz) * fz) * s + H / 2;
      ctx.setTransform(a, b, c, d, e, f);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      ctx.fillStyle = '#171c24'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(242,234,217,0.5)';
      ctx.font = 'bold 20px Arial, Helvetica, sans-serif';
      ctx.fillText('INTERIOR', W / 2, H / 2 + 8);
    }
    if (!I) {
      const proj = function (wx, wz) {
        const dx = wx - px, dz = wz - pz;
        return [(dx * rx + dz * rz) * s + W / 2, -(dx * fx + dz * fz) * s + H / 2];
      };
      proj.dir = function (ux, uz) { return [ux * rx + uz * rz, -(ux * fx + uz * fz)]; };
      proj.scale = s * 60;
      drawMapLabels(ctx, W, H, proj, true, px, pz, yaw);
    }
    // checkpoint marker, kept at the edge with an arrow when it is far away
    if (MM.wp) {
      const dx = MM.wp.x - px, dz = MM.wp.z - pz;
      let sx = (dx * rx + dz * rz) * s + W / 2;
      let sy = -(dx * fx + dz * fz) * s + H / 2;
      const ox = sx - W / 2, oy = sy - H / 2;
      const lim = Math.min((W / 2 - 24) / Math.max(1e-6, Math.abs(ox)), (H / 2 - 24) / Math.max(1e-6, Math.abs(oy)));
      if (lim < 1) { sx = W / 2 + ox * lim; sy = H / 2 + oy * lim; }
      wpMarker(ctx, sx, sy);
    }
    // her own arrow in the middle, pointing up (the map turns with her)
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(11, 11); ctx.lineTo(0, 5); ctx.lineTo(-11, 11);
    ctx.closePath();
    ctx.fillStyle = '#f7f4ee'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#14161a'; ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
  function mapFitZoom() {
    const cv = MM.canvas; if (!cv) return 0.5;
    return Math.max(0.2, Math.min(cv.width, cv.height) / (EDGE * 2) * 0.98);
  }
  // the full map opens filling its whole panel (the wider side of the canvas
  // fills it): no dark empty bands above and below the square in portrait;
  // zooming out from there still reaches the whole square
  function mapCoverZoom() {
    const cv = MM.canvas; if (!cv) return 0.5;
    return Math.max(mapFitZoom(), Math.max(cv.width, cv.height) / (EDGE * 2) * 0.98);
  }
  function mapResize() {
    const cv = MM.canvas; if (!cv) return;
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(200, Math.round(r.width * dpr)), h = Math.max(140, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  function drawBigMap() {
    const cv = MM.canvas; if (!cv || !MM.open) return;
    const ctx = MM.ctx, W = cv.width, H = cv.height;
    const z = MM.zoom;
    const nowMs = Date.now();
    // The map layer itself (background, streets, buildings, neighbourhood
    // numbers, street names, markers, glow) is cached in an offscreen canvas
    // and only re-drawn when the view really changes (pan, zoom, resize, glow
    // on/off, markers, map base). While the map just sits open the 5 Hz tick is
    // a single blit plus her arrow — and when even the arrow has not moved it
    // is nothing at all: the same picture as before, ~600x less work.
    const glowOn = MAP_GLOW.until > nowMs;
    const mKey = W + 'x' + H + '|' + z + '|' + MM.cx + '|' + MM.cz + '|' +
      (glowOn ? (MAP_GLOW.x + ',' + MAP_GLOW.z) : '') + '|' +
      MM.baseVer + '|' + mapExtrasSig(nowMs);
    const px = head.position.x, pz = head.position.z;
    const yaw = headingNow();
    const dKey = mKey + '|' + px + '|' + pz + '|' + yaw + '|' +
      (R.interior ? 1 : 0) + '|' + (MM.wp ? (MM.wp.x + ',' + MM.wp.z) : '');
    if (dKey === MM.bigDrawKey) return;
    MM.bigDrawKey = dKey;
    if (!MM.bigCache) MM.bigCache = document.createElement('canvas');
    const bc = MM.bigCache;
    if (MM.bigKey !== mKey || bc.width !== W || bc.height !== H) {
      if (bc.width !== W || bc.height !== H) { bc.width = W; bc.height = H; }
      const bctx = bc.getContext('2d');
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.fillStyle = '#10151b'; bctx.fillRect(0, 0, W, H);
      const base = mapBase();
      const kb = base.width / (EDGE * 2);
      const a = z / kb;
      bctx.setTransform(a, 0, 0, a, (-EDGE - MM.cx) * z + W / 2, (-EDGE - MM.cz) * z + H / 2);
      bctx.imageSmoothingEnabled = true;
      bctx.drawImage(base, 0, 0);
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      const projBig = function (wx, wz) {
        return [(wx - MM.cx) * z + W / 2, (wz - MM.cz) * z + H / 2];
      };
      projBig.dir = function (ux, uz) { return [ux, uz]; };
      projBig.showStreets = z >= 0.52;
      projBig.scale = z;
      drawMapLabels(bctx, W, H, projBig, false, MM.cx, MM.cz, 0);
      MM.bigKey = mKey;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bc, 0, 0);
    // her arrow on the map (north up)
    if (!R.interior) {
      const sx = (px - MM.cx) * z + W / 2, sy = (pz - MM.cz) * z + H / 2;
      if (sx > -40 && sx < W + 40 && sy > -40 && sy < H + 40) {
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.atan2(fx, -fz));
        ctx.beginPath();
        ctx.moveTo(0, -15); ctx.lineTo(11, 11); ctx.lineTo(0, 5); ctx.lineTo(-11, 11);
        ctx.closePath();
        ctx.fillStyle = '#f7f4ee'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#14161a'; ctx.stroke();
        ctx.restore();
      }
    }
    if (MM.wp) wpMarker(ctx, (MM.wp.x - MM.cx) * z + W / 2, (MM.wp.z - MM.cz) * z + H / 2);
    const info = document.getElementById('nyc-map-info');
    if (info) {
      let txt = 'TAP THE MAP TO SET A CHECKPOINT · DRAG TO PAN · PINCH TO ZOOM';
      if (MM.wp) {
        txt = R.interior ? 'CHECKPOINT SET · EXIT TO THE STREET TO FOLLOW IT'
          : 'CHECKPOINT · ' + Math.round(Math.hypot(MM.wp.x - px, MM.wp.z - pz)) + ' M AWAY';
      }
      if (info.textContent !== txt) info.textContent = txt;
    }
  }
  // pointermove and pinch fire many times a frame: the redraw is coalesced to
  // one per animation frame, so a drag never draws the same map twice a frame
  function scheduleBigMap() {
    if (MM.bigQueued) return;
    MM.bigQueued = true;
    const run = function () { MM.bigQueued = false; if (MM.open) drawBigMap(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else run();
  }
  function openBigMap() {
    if (!R.active || state.activeMode !== 'role-play') return;
    const ov = document.getElementById('nyc-map-overlay');
    const cv = document.getElementById('nyc-map-canvas');
    if (!ov || !cv) return;
    MM.open = true;
    MM.canvas = cv; MM.ctx = cv.getContext('2d');
    ov.classList.add('open');
    mapResize();
    // open focused on the map: it fills the panel edge to edge instead of
    // sitting small in the middle with empty bands around it
    MM.zoom = mapCoverZoom();
    MM.cx = 0; MM.cz = 0;
    MM.bigDrawKey = '';
    drawBigMap();
  }
  function closeBigMap() {
    const ov = document.getElementById('nyc-map-overlay');
    if (ov) ov.classList.remove('open');
    MM.open = false;
    // the minimap skipped its frames while the map covered it: draw it again
    MM.miniKey = '';
    MM.bigDrawKey = '';
    if (MM.canvas) MM.canvas.style.cursor = '';
  }
  function zoomAbout(factor, sx, sy) {
    const cv = MM.canvas; if (!cv) return;
    const W = cv.width, H = cv.height;
    if (sx === undefined) { sx = W / 2; sy = H / 2; }
    const z0 = MM.zoom, z1 = clamp(z0 * factor, mapFitZoom(), 8.0);
    const wx = (sx - W / 2) / z0 + MM.cx, wz = (sy - H / 2) / z0 + MM.cz;
    MM.cx = wx - (sx - W / 2) / z1;
    MM.cz = wz - (sy - H / 2) / z1;
    MM.zoom = z1;
    scheduleBigMap();
  }
  function mapScreen(wx, wz) {
    const cv = MM.canvas;
    return { x: (wx - MM.cx) * MM.zoom + cv.width / 2, y: (wz - MM.cz) * MM.zoom + cv.height / 2 };
  }
  function mapWorld(sx, sy) {
    const cv = MM.canvas;
    return { x: (sx - cv.width / 2) / MM.zoom + MM.cx, z: (sy - cv.height / 2) / MM.zoom + MM.cz };
  }
  let mapWired = false;
  function ensureMap() {
    if (mapWired) return;
    mapWired = true;
    MM.mini = document.getElementById('nyc-minimap');
    if (MM.mini) MM.mctx = MM.mini.getContext('2d');
    if (MM.mini) {
      const openMini = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } openBigMap(); };
      MM.mini.addEventListener('touchstart', openMini, { passive: false });
      MM.mini.addEventListener('mousedown', openMini);
    }
    const cv = document.getElementById('nyc-map-canvas');
    if (!cv) return;
    const btn = function (id, fn) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', function (e) { if (e) e.preventDefault(); fn(); });
    };
    btn('nyc-map-close', closeBigMap);
    btn('nyc-map-zoom-in', function () { zoomAbout(1.5); });
    btn('nyc-map-zoom-out', function () { zoomAbout(1 / 1.5); });
    btn('nyc-map-center', function () {
      MM.cx = R.interior ? 0 : head.position.x;
      MM.cz = R.interior ? 0 : head.position.z;
      MM.zoom = Math.max(MM.zoom, mapFitZoom() * 2.6);
      drawBigMap();
    });
    btn('nyc-map-clear', function () { MM.wp = null; drawBigMap(); });
    // pan, pinch zoom and tap to set the checkpoint (pointer events cover
    // touch and mouse alike)
    const ptrs = new Map();
    let pinch0 = 0, pinchZoom = 1, pinchMid = null;
    function local(e) {
      const r = cv.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (cv.width / Math.max(1, r.width)),
        y: (e.clientY - r.top) * (cv.height / Math.max(1, r.height))
      };
    }
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      const p = local(e);
      ptrs.set(e.pointerId, p);
      if (ptrs.size === 1) {
        MM.moved = false;
        MM.downX = p.x; MM.downY = p.y; MM.lastX = p.x; MM.lastY = p.y;
      } else if (ptrs.size === 2) {
        const a = Array.from(ptrs.values());
        pinch0 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
        pinchZoom = MM.zoom;
        pinchMid = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
        MM.moved = true;
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!ptrs.has(e.pointerId)) return;
      e.preventDefault();
      const p = local(e);
      ptrs.set(e.pointerId, p);
      if (ptrs.size >= 2) {
        const a = Array.from(ptrs.values());
        const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
        const z1 = clamp(pinchZoom * (d / pinch0), mapFitZoom(), 8.0);
        const mid = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
        const w = mapWorld(pinchMid.x, pinchMid.y);
        MM.zoom = z1;
        MM.cx = w.x - (mid.x - cv.width / 2) / z1;
        MM.cz = w.z - (mid.y - cv.height / 2) / z1;
        scheduleBigMap();
        return;
      }
      const dx = p.x - MM.lastX, dy = p.y - MM.lastY;
      MM.lastX = p.x; MM.lastY = p.y;
      if (!MM.moved && Math.hypot(p.x - MM.downX, p.y - MM.downY) > 7) MM.moved = true;
      if (MM.moved) {
        MM.cx -= dx / MM.zoom;
        MM.cz -= dy / MM.zoom;
        scheduleBigMap();
      }
    });
    function up(e) {
      if (!ptrs.has(e.pointerId)) return;
      const p = ptrs.get(e.pointerId);
      ptrs.delete(e.pointerId);
      if (ptrs.size === 0 && !MM.moved && MM.open) {
        // a tap on the map drops the checkpoint there
        const w = mapWorld(p.x, p.y);
        if (Math.abs(w.x) <= EDGE && Math.abs(w.z) <= EDGE) {
          MM.wp = { x: w.x, z: w.z };
          drawBigMap();
        }
      }
    }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', function (e) { ptrs.delete(e.pointerId); });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      const p = local(e);
      zoomAbout(e.deltaY < 0 ? 1.2 : 1 / 1.2, p.x, p.y);
    }, { passive: false });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    window.addEventListener('resize', function () { if (MM.open) { mapResize(); drawBigMap(); } });
  }
  // ---- tiled city layers -----------------------------------------------------
  // A merged layer (whole-city sidewalks, doors, buildings...) is split into
  // 300 m tiles that share the same vertex buffers: each tile has its own index
  // and its own bounding sphere, so the frustum culls the tiles off screen and
  // the update hides the tiles past the fog — the phone only draws the city
  // around her, not the whole 1.8 km square on every frame.
  function addTiled(root, geo, mat, name, size, sub) {
    if (!R.tiles) R.tiles = [];
    const pos = geo.attributes.position;
    if (!pos || !geo.index) {
      const single = new THREE.Mesh(geo, mat);
      single.name = name;
      root.add(single);
      return;
    }
    const idx = geo.index.array;
    const n = Math.floor(idx.length / 3);
    const T = size || 300;
    const maps = new Map();
    for (let t = 0; t < n; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      const mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3;
      const k = Math.floor(mx / T) + ',' + Math.floor(mz / T);
      let G = maps.get(k);
      if (!G) { G = { i: [], minX: 1e9, minY: 1e9, minZ: 1e9, maxX: -1e9, maxY: -1e9, maxZ: -1e9 }; maps.set(k, G); }
      G.i.push(a, b, c);
      if (ax < G.minX) G.minX = ax; if (ax > G.maxX) G.maxX = ax;
      if (bx < G.minX) G.minX = bx; if (bx > G.maxX) G.maxX = bx;
      if (cx < G.minX) G.minX = cx; if (cx > G.maxX) G.maxX = cx;
      if (ay < G.minY) G.minY = ay; if (ay > G.maxY) G.maxY = ay;
      if (by < G.minY) G.minY = by; if (by > G.maxY) G.maxY = by;
      if (cy < G.minY) G.minY = cy; if (cy > G.maxY) G.maxY = cy;
      if (az < G.minZ) G.minZ = az; if (az > G.maxZ) G.maxZ = az;
      if (bz < G.minZ) G.minZ = bz; if (bz > G.maxZ) G.maxZ = bz;
      if (cz < G.minZ) G.minZ = cz; if (cz > G.maxZ) G.maxZ = cz;
    }
    const attrNames = Object.keys(geo.attributes);
    // the layers of small detail (window panes, shop signs, street names,
    // paint, street life) stop being drawn long before the fog ends: a pane
    // or a tree is a pixel past ~340 m while the wall texture still reads,
    // and those layers are 4 of the 5 heaviest tile sets in the frame
    const small = /^nyc-(doors|shop-signs|street-names|road-marks|street-life|street-signs|door-faces|lamp-pools)$/.test(name);
    function emit(list, minX, minY, minZ, maxX, maxY, maxZ, cull) {
      const g = new THREE.BufferGeometry();
      for (let q = 0; q < attrNames.length; q++) g.setAttribute(attrNames[q], geo.attributes[attrNames[q]]);
      g.setIndex(list);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
      const r = 0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) + 0.5;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
      const m = new THREE.Mesh(g, mat);
      m.name = name;
      m.userData.cull = cull;
      root.add(m);
      R.tiles.push(m);
    }
    maps.forEach(function (G) {
      const cx = (G.minX + G.maxX) / 2, cy = (G.minY + G.maxY) / 2, cz = (G.minZ + G.maxZ) / 2;
      const r = 0.5 * Math.hypot(G.maxX - G.minX, G.maxY - G.minY, G.maxZ - G.minZ) + 0.5;
      const cull = { x: cx, z: cz, r: r, far: small ? 280 : 0 };
      // the tile is cut into smaller chunks for the frustum to cull, but every
      // chunk keeps this tile's own cull circle, so what is drawn near the fog
      // is exactly what the single tile drew before — only the pieces behind
      // or beside the camera stop being sent to the phone
      // only the heavy tiles are cut finer: a tile of a thousand triangles
      // gains little from culling and would only add draw calls, while the
      // 10k+ triangle tiles gain the most
      const parts = (sub && sub < T && G.i.length / 3 >= 3000) ? splitIndexByCell(pos, G.i, sub) : null;
      if (!parts) { emit(G.i, G.minX, G.minY, G.minZ, G.maxX, G.maxY, G.maxZ, cull); return; }
      parts.forEach(function (P) { emit(P.i, P.minX, P.minY, P.minZ, P.maxX, P.maxY, P.maxZ, cull); });
    });
  }
  function cullTiles() {
    const list = R.tiles;
    if (!list || !list.length) return;
    const px = head.position.x, pz = head.position.z;
    const far = (typeof scene !== 'undefined' && scene.fog && scene.fog.far ? scene.fog.far : 760) + 55;
    const hideLand = !!R.hideLand;
    for (let i = 0; i < list.length; i++) {
      const m = list[i], c = m.userData.cull;
      if (!c) continue;
      const dx = c.x - px, dz = c.z - pz;
      const lim = c.far && c.far < far ? c.far : far;
      let vis = Math.sqrt(dx * dx + dz * dz) - c.r < lim;
      // underground in the subway the flat base land sheet would slice through
      // the stations and stairs, so it is hidden (the subway hides it too)
      if (hideLand && m.name === 'nyc-land') vis = false;
      // the lamp light pools only exist after dusk
      if (m.name === 'nyc-lamp-pools' && !R.poolOn) vis = false;
      if (m.visible !== vis) m.visible = vis;
    }
  }

  // ---- real street furniture from the repo's approved Poly Haven models ------
  // Every placement is merged into one geometry per material, so a whole run of
  // lamps, benches, trash cans, planters or shrubs is a couple of draw calls.
  // The building models go through the same merge: their materials are grouped
  // by what shows in this city's light (the maps and the surface band) and each
  // material's own colour is written into the vertices, so a model's 96
  // materials become a few dozen meshes instead of one mesh per material.
  function modelRoughBand(r) { return r === undefined ? undefined : (r < 0.3 ? 0.15 : (r < 0.65 ? 0.5 : 0.9)); }
  function modelMetalBand(m) { return m === undefined ? undefined : (m < 0.25 ? 0 : (m < 0.65 ? 0.5 : 0.8)); }
  function modelMatSig(mat) {
    const rm = mat.roughness === undefined ? 1 : mat.roughness;
    const mm = mat.metalness === undefined ? 1 : mat.metalness;
    return [
      mat.type || '',
      mat.map ? mat.map.uuid : '',
      mat.normalMap ? mat.normalMap.uuid : '',
      mat.roughnessMap ? mat.roughnessMap.uuid : '',
      mat.emissiveMap ? mat.emissiveMap.uuid : '',
      modelMetalBand(mm), modelRoughBand(rm),
      mat.emissive ? mat.emissive.getHexString() : '',
      mat.alphaTest ? 1 : 0, mat.transparent ? 1 : 0,
      mat.transparent ? Math.round((mat.opacity === undefined ? 1 : mat.opacity) * 100) : 100,
      mat.side || 0, mat.clearcoat ? (mat.clearcoat < 0.6 ? 1 : 2) : 0
    ].join('|');
  }
  function mergeModelParts(obj, placements) {
    const groups = new Map();
    obj.updateMatrixWorld(true);
    // the doorway cuts on the model buildings (addModelBlocks): a cut belongs
    // to one building node, so only that node's meshes are cut
    const cutMap = new Map();
    for (let k = 0; k < placements.length; k++) {
      const pl = placements[k];
      if (pl.cuts) for (let i = 0; i < pl.cuts.length; i++) cutMap.set(pl.cuts[i].node, pl.cuts[i]);
    }
    let curCr = 1, curCg = 1, curCb = 1;
    function emitPoly(G, poly) {
      const base = G.v;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        G.p.push(p[0], p[1], p[2]);
        G.n.push(p[3], p[4], p[5]);
        G.u.push(p[6], p[7]);
        G.c.push(curCr, curCg, curCb);
        if (i >= 2) G.i.push(base, base + i - 1, base + i);
      }
      G.v += poly.length;
    }
    // clip a convex polygon by one half-plane of the doorway rectangle; keep
    // the side f(v) <= 0 and interpolate the corner attributes on the cut edge
    function clipHalf(poly, f) {
      const out = [];
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const va = f(a), vb = f(b);
        if (va <= 0) out.push(a);
        if ((va < 0 && vb > 0) || (va > 0 && vb < 0)) {
          const t = va / (va - vb);
          const r = new Array(10);
          for (let j = 0; j < 10; j++) r[j] = a[j] + (b[j] - a[j]) * t;
          out.push(r);
        }
      }
      return out.length >= 3 ? out : null;
    }
    obj.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const g = o.geometry;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mat) return;
      const mname = mat.name || '';
      // the parked cars baked into the street-row models (taxis and silver/blue
      // cars, with their glass, tyres, rims and lamps) are left out: the model
      // is fitted to a real building footprint, so its own cars end up standing
      // in the middle of the road and on the crosswalks. The street's own cabs
      // are the kerbside ones the city places along the parking lane.
      if (/^(Taxi_|Car_|Tyre$|Rim$|Head_Lamp$|Tail_Lamp$)/.test(mname)) return;
      const key = modelMatSig(mat);
      let G = groups.get(key);
      if (!G) {
        G = {
          mat: mat, rough: modelRoughBand(mat.roughness), metal: modelMetalBand(mat.metalness),
          p: new NumBuf(Float32Array), n: new NumBuf(Float32Array), u: new NumBuf(Float32Array),
          c: new NumBuf(Float32Array), i: new NumBuf(Uint32Array), v: 0, mul: false
        };
        groups.set(key, G);
      }
      const cr = mat.color ? mat.color.r : 1, cg = mat.color ? mat.color.g : 1, cb = mat.color ? mat.color.b : 1;
      if (cr < 0.999 || cg < 0.999 || cb < 0.999) G.mul = true;
      curCr = cr; curCg = cg; curCb = cb;
      let top = null;
      if (cutMap.size) {
        top = o;
        while (top.parent && top.parent !== obj) top = top.parent;
      }
      const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, idx = g.index;
      for (let k = 0; k < placements.length; k++) {
        const pl = placements[k];
        // a cut belongs to this placement: either its own building node or, a
        // model whose walls have no per-building nodes, the whole model (node 0)
        let cut = null;
        if (top && pl.cuts) {
          for (let ci = 0; ci < pl.cuts.length; ci++) {
            const cc = pl.cuts[ci];
            if (!cc.node || cc.node === top) { cut = cc; break; }
          }
        }
        if (cut && cut.skip && cut.skip.test(mname)) continue;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(pl.x, pl.y, pl.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, pl.yaw || 0, 0)),
          new THREE.Vector3(pl.sx || pl.s || 1, pl.sy || pl.s || 1, pl.sz || pl.s || 1)
        );
        const mm = new THREE.Matrix4().multiplyMatrices(m, o.matrixWorld);
        const nm = new THREE.Matrix3().getNormalMatrix(mm);
        const pv = new THREE.Vector3(), nv = new THREE.Vector3();
        if (!cut) {
          const base = G.v;
          for (let q = 0; q < pos.count; q++) {
            pv.fromBufferAttribute(pos, q).applyMatrix4(mm);
            // the big street rows lie on the real hills: every vertex is moved
            // by the ground under it, so the model's street stays on the ground
            // she walks on and its base sinks into the hill instead of floating
            if (pl.drape !== undefined) pv.y = worldGroundY(pv.x, pv.z) + (pl.lift || 0) + (pv.y - pl.drape);
            G.p.push(pv.x, pv.y, pv.z);
            if (nor) { nv.fromBufferAttribute(nor, q).applyMatrix3(nm).normalize(); G.n.push(nv.x, nv.y, nv.z); }
            else G.n.push(0, 1, 0);
            if (uv) G.u.push(uv.getX(q), uv.getY(q));
            G.c.push(curCr, curCg, curCb);
          }
          if (idx) { for (let q = 0; q < idx.count; q++) G.i.push(idx.getX(q) + base); }
          else { for (let q = 0; q < pos.count; q++) G.i.push(base + q); }
          G.v += pos.count;
          continue;
        }
        // a doorway cut mesh (a building wall): its vertices are moved to
        // world space once, then the facade triangles are clipped against the
        // doorway hole so the model's wall is really open behind the door
        const V = new Float64Array(pos.count * 10);
        for (let q = 0; q < pos.count; q++) {
          pv.fromBufferAttribute(pos, q).applyMatrix4(mm);
          if (pl.drape !== undefined) pv.y = worldGroundY(pv.x, pv.z) + (pl.lift || 0) + (pv.y - pl.drape);
          let nx = 0, ny = 1, nz = 0;
          if (nor) { nv.fromBufferAttribute(nor, q).applyMatrix3(nm).normalize(); nx = nv.x; ny = nv.y; nz = nv.z; }
          const o10 = q * 10;
          const dxc = pv.x - cut.dx, dzc = pv.z - cut.dz;
          V[o10] = pv.x; V[o10 + 1] = pv.y; V[o10 + 2] = pv.z;
          V[o10 + 3] = nx; V[o10 + 4] = ny; V[o10 + 5] = nz;
          V[o10 + 6] = uv ? uv.getX(q) : 0; V[o10 + 7] = uv ? uv.getY(q) : 0;
          V[o10 + 8] = dxc * cut.tx + dzc * cut.tz;      // along the wall
          V[o10 + 9] = dxc * cut.nx + dzc * cut.nz;      // out of the wall
        }
        const cnt = idx ? idx.count : pos.count;
        for (let q = 0; q < cnt; q += 3) {
          const i0 = (idx ? idx.getX(q) : q) * 10;
          const i1 = (idx ? idx.getX(q + 1) : q + 1) * 10;
          const i2 = (idx ? idx.getX(q + 2) : q + 2) * 10;
          const onWall = V[i0 + 9] >= cut.nMin && V[i0 + 9] <= cut.nMax &&
            V[i1 + 9] >= cut.nMin && V[i1 + 9] <= cut.nMax &&
            V[i2 + 9] >= cut.nMin && V[i2 + 9] <= cut.nMax;
          if (!onWall) {
            G.p.push(V[i0], V[i0 + 1], V[i0 + 2], V[i1], V[i1 + 1], V[i1 + 2], V[i2], V[i2 + 1], V[i2 + 2]);
            G.n.push(V[i0 + 3], V[i0 + 4], V[i0 + 5], V[i1 + 3], V[i1 + 4], V[i1 + 5], V[i2 + 3], V[i2 + 4], V[i2 + 5]);
            G.u.push(V[i0 + 6], V[i0 + 7], V[i1 + 6], V[i1 + 7], V[i2 + 6], V[i2 + 7]);
            G.c.push(curCr, curCg, curCb, curCr, curCg, curCb, curCr, curCg, curCb);
            const b0 = G.v;
            G.i.push(b0, b0 + 1, b0 + 2);
            G.v += 3;
            continue;
          }
          const poly = [
            [V[i0], V[i0 + 1], V[i0 + 2], V[i0 + 3], V[i0 + 4], V[i0 + 5], V[i0 + 6], V[i0 + 7], V[i0 + 8], V[i0 + 9]],
            [V[i1], V[i1 + 1], V[i1 + 2], V[i1 + 3], V[i1 + 4], V[i1 + 5], V[i1 + 6], V[i1 + 7], V[i1 + 8], V[i1 + 9]],
            [V[i2], V[i2 + 1], V[i2 + 2], V[i2 + 3], V[i2 + 4], V[i2 + 5], V[i2 + 6], V[i2 + 7], V[i2 + 8], V[i2 + 9]]
          ];
          // outside the doorway rectangle: three strips round the hole
          const p1 = clipHalf(poly, function (v) { return v[8] - cut.tMin; });
          if (p1) emitPoly(G, p1);
          const q1 = clipHalf(poly, function (v) { return cut.tMin - v[8]; });
          if (!q1) continue;
          const p2 = clipHalf(q1, function (v) { return cut.tMax - v[8]; });
          if (p2) emitPoly(G, p2);
          const q2 = clipHalf(q1, function (v) { return v[8] - cut.tMax; });
          if (!q2) continue;
          const p3 = clipHalf(q2, function (v) { return cut.yMax - v[1]; });
          if (p3) emitPoly(G, p3);
          const q3 = clipHalf(q2, function (v) { return v[1] - cut.yMax; });
          if (!q3) continue;
          const p4 = clipHalf(q3, function (v) { return v[1] - cut.yMin; });
          if (p4) emitPoly(G, p4);
          // what is left (inside the rectangle) is the doorway hole
        }
      }
    });
    return groups;
  }
  function loadStreetModels(root) {
    if (!THREE.GLTFLoader) return;
    const station = R.station || { x: 0, z: 0 };
    const sets = [
      { name: 'street-lamp', baked: 'street_lamp_01', file: 'street_lamp_01/street_lamp_01_1k.gltf', spots: R.lampSpots, cap: 10, scale: 1.0, maxR: 260 },
      { name: 'trash-can', baked: 'metal_trash_can', file: 'metal_trash_can/metal_trash_can_1k.gltf', spots: R.trashSpots, cap: 14, scale: 1.0, maxR: 9999 },
      { name: 'bench', baked: 'painted_wooden_bench', file: 'painted_wooden_bench/painted_wooden_bench_1k.gltf', spots: R.benchSpots, cap: 10, scale: 1.0, maxR: 9999 },
      { name: 'planter', baked: 'planter_box_01', file: 'planter_box_01/planter_box_01_1k.gltf', spots: R.treeSpots, stride: 4, cap: 6, scale: 0.85, maxR: 240 },
      { name: 'shrub', baked: 'shrub_03', file: 'shrub_03/shrub_03_1k.gltf', spots: R.treeSpots, stride: 5, cap: 8, scale: 1.0, maxR: 240, off: 0.95 },
      { name: 'crate', baked: 'wooden_crate_01', file: 'wooden_crate_01/wooden_crate_01_1k.gltf', spots: R.trashSpots, stride: 3, cap: 8, scale: 0.8, maxR: 9999, off: 1.15 }
    ];
    const base = 'assets/city-lights/models/';
    const loader = new THREE.GLTFLoader();
    // one model at a time: six GLTFs parsed together (1K photos + full meshes)
    // blow the phone's memory, so each one is parsed, merged and freed before
    // the next one is fetched
    let qi = 0;
    function nextModel() {
      if (qi >= sets.length) return;
      const s = sets[qi++];
      const src = s.spots || [];
      if (!src.length) { nextModel(); return; }
      const picks = [];
      const stride = s.stride || 1;
      for (let i = 0; i < src.length; i += stride) {
        const p = src[i];
        const dx = p.x - station.x, dz = p.z - station.z;
        if (dx * dx + dz * dz > s.maxR * s.maxR) continue;
        if (inModelPlan(p.x, p.z)) continue;
        picks.push(p);
        if (picks.length >= s.cap) break;
      }
      if (!picks.length) { nextModel(); return; }
      const onGltf = function (gltf) {
        if (R.active && R.root) {
          const obj = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (obj) {
            smallModelMaps(obj, 256);
            const placements = picks.map(function (p) {
              const yaw = p.yaw || 0;
              const ox = s.off ? Math.cos(yaw) * s.off : 0;
              const oz = s.off ? -Math.sin(yaw) * s.off : 0;
              return {
                x: p.x + ox,
                y: worldGroundY(p.x + ox, p.z + oz) + streetTopAt(p.x + ox, p.z + oz),
                z: p.z + oz, yaw: yaw, s: s.scale || 1
              };
            });
            const groups = mergeModelParts(obj, placements);
            addGroupMeshes(R.root, groups, 'nyc-model-' + s.name);
            freeModelSource(obj);
          }
        }
        setTimeout(nextModel, 50);
      };
      // the runner-baked 512 px file first, the original glTF as the fallback
      loader.load(base + 'baked/' + s.baked + '.glb?v=2', onGltf, undefined, function () {
        loader.load(base + s.file, onGltf, undefined, function () { setTimeout(nextModel, 50); });
      });
    }
    nextModel();
  }

  // Split a triangle index list into world-space cells (cell metres across):
  // the chunks share the vertex buffers and each keeps tight bounds, so the
  // frustum culls the chunks off screen and the phone stops drawing the
  // triangles it cannot see. The triangles, their coordinates and the material
  // are exactly the same — only what is drawn when it is out of view changes.
  function splitIndexByCell(pos, idxList, cell) {
    const n = Math.floor(idxList.length / 3);
    const maps = new Map();
    for (let t = 0; t < n; t++) {
      const a = idxList[t * 3], b = idxList[t * 3 + 1], c = idxList[t * 3 + 2];
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      const k = Math.floor(((ax + bx + cx) / 3) / cell) + ',' + Math.floor(((az + bz + cz) / 3) / cell);
      let G = maps.get(k);
      if (!G) { G = { i: [], minX: 1e9, minY: 1e9, minZ: 1e9, maxX: -1e9, maxY: -1e9, maxZ: -1e9 }; maps.set(k, G); }
      G.i.push(a, b, c);
      if (ax < G.minX) G.minX = ax; if (ax > G.maxX) G.maxX = ax;
      if (bx < G.minX) G.minX = bx; if (bx > G.maxX) G.maxX = bx;
      if (cx < G.minX) G.minX = cx; if (cx > G.maxX) G.maxX = cx;
      if (ay < G.minY) G.minY = ay; if (ay > G.maxY) G.maxY = ay;
      if (by < G.minY) G.minY = by; if (by > G.maxY) G.maxY = by;
      if (cy < G.minY) G.minY = cy; if (cy > G.maxY) G.maxY = cy;
      if (az < G.minZ) G.minZ = az; if (az > G.maxZ) G.maxZ = az;
      if (bz < G.minZ) G.minZ = bz; if (bz > G.maxZ) G.maxZ = bz;
      if (cz < G.minZ) G.minZ = cz; if (cz > G.maxZ) G.maxZ = cz;
    }
    return maps.size > 1 ? maps : null;
  }
  // add a merged mesh to the map split into 120 m chunks sharing its vertex
  // buffers: a whole-block GLB model is one mesh per material covering the
  // whole block, so without this the frustum can never cull the part of it
  // behind the camera and the phone draws a whole block of triangles it
  // cannot see
  function addChunkedMesh(root, geo, mat, name, added, cell) {
    const pos = geo.attributes.position;
    const idx = geo.index ? geo.index.array : null;
    const chunks = (pos && idx && idx.length / 3 >= 400) ? splitIndexByCell(pos, idx, cell || 120) : null;
    if (!chunks) {
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      if (geo.boundingSphere && R.tiles) {
        mesh.userData.cull = { x: geo.boundingSphere.center.x, z: geo.boundingSphere.center.z, r: geo.boundingSphere.radius, far: 0 };
        R.tiles.push(mesh);
      }
      root.add(mesh);
      added.push(mesh);
      return;
    }
    const attrNames = Object.keys(geo.attributes);
    if (!R.tiles) R.tiles = [];
    chunks.forEach(function (G) {
      const cg = new THREE.BufferGeometry();
      for (let q = 0; q < attrNames.length; q++) cg.setAttribute(attrNames[q], geo.attributes[attrNames[q]]);
      cg.setIndex(G.i);
      const cx = (G.minX + G.maxX) / 2, cy = (G.minY + G.maxY) / 2, cz = (G.minZ + G.maxZ) / 2;
      const r = 0.5 * Math.hypot(G.maxX - G.minX, G.maxY - G.minY, G.maxZ - G.minZ) + 0.5;
      cg.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
      const mesh = new THREE.Mesh(cg, mat);
      mesh.name = name;
      // a model chunk is culled by the draw distance like the city tiles: the
      // block's model is never drawn past the view radius the slider asks for
      mesh.userData.cull = { x: cx, z: cz, r: r, far: 0 };
      R.tiles.push(mesh);
      root.add(mesh);
      added.push(mesh);
    });
  }
  function addGroupMeshes(root, groups, name) {
    const added = [];
    groups.forEach(function (g) {
      if (!g.v) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.p.take(), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(g.n.take(), 3));
      if (g.u.length === g.v * 2) geo.setAttribute('uv', new THREE.BufferAttribute(g.u.take(), 2));
      // the group's materials keep their own colour in the vertices (3 bytes a
      // vertex, normalized), so one mesh holds all the colours of the group
      let tinted = false;
      if (g.mul && g.c.length === g.v * 3) {
        const cf = g.c.take();
        const cb8 = new Uint8Array(cf.length);
        for (let k = 0; k < cf.length; k++) {
          const t = cf[k];
          cb8[k] = t <= 0 ? 0 : (t >= 1 ? 255 : Math.round(t * 255));
        }
        geo.setAttribute('color', new THREE.BufferAttribute(cb8, 3, true));
        tinted = true;
      }
      geo.setIndex(new THREE.BufferAttribute(g.i.take(), 1));
      const mat = g.mat.clone ? g.mat.clone() : g.mat;
      mat.vertexColors = tinted;
      if (tinted) mat.color.setRGB(1, 1, 1);
      if (g.rough !== undefined) mat.roughness = g.rough;
      if (g.metal !== undefined) mat.metalness = g.metal;
      mat.fog = true;
      if (mat.map) mat.map.anisotropy = 2;
      addChunkedMesh(root, geo, mat, name, added, 180);
    });
    return added;
  }
  // the smallest rectangle around a real footprint (tried on every footprint
  // edge): a building set at an angle to the street gets its model turned with
  // it, instead of an axis box that sticks out into the street
  function ringOBB(ring) {
    let best = null;
    const n = ring.length;
    for (let k = 0; k < n; k++) {
      const a = ring[k], q = ring[(k + 1) % n];
      const ex = q[0] - a[0], ez = q[1] - a[1];
      const l = Math.hypot(ex, ez);
      if (l < 0.5) continue;
      const ux = ex / l, uz = ez / l;
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (let i = 0; i < n; i++) {
        const p = ring[i];
        const pu = p[0] * ux + p[1] * uz;
        const pv = -p[0] * uz + p[1] * ux;
        if (pu < u0) u0 = pu;
        if (pu > u1) u1 = pu;
        if (pv < v0) v0 = pv;
        if (pv > v1) v1 = pv;
      }
      const w = u1 - u0, d = v1 - v0, area = w * d;
      if (!best || area < best.area) {
        const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
        best = {
          area: area, w: w, d: d,
          x: cu * ux - cv * uz, z: cu * uz + cv * ux,
          yaw: Math.atan2(-uz, ux)
        };
      }
    }
    return best;
  }
  // ---- the approved building models: the big street rows (the brownstone
  // street and the midtown avenue) are planned before the city is built, so
  // the real prisms under them are skipped and the models replace the whole
  // run; the single models (flatiron, city tower, brick apartment, storefront
  // row) are fitted to the one building each that suits them.
  function modelPlanLocal(pl, x, z) {
    const dx = x - pl.x, dz = z - pl.z;
    return { x: dx * pl.cs - dz * pl.sn, z: dx * pl.sn + dz * pl.cs };
  }
  function inModelPlan(x, z, pad) {
    const L = R.modelPlan;
    if (!L || !L.length) return null;
    for (let i = 0; i < L.length; i++) {
      const pl = L[i];
      const p = modelPlanLocal(pl, x, z), extra = pad || 0;
      if (Math.abs(p.x) <= pl.halfW + extra && Math.abs(p.z) <= pl.halfD + extra) return pl;
    }
    return null;
  }
  function rawBuildingBox(B) {
    if (!B || !B.ring || B.ring.length < 3) return null;
    const ring = B.ring, n = ring.length;
    let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
    for (let i = 0; i < n; i++) {
      const p = ring[i];
      if (p[0] < bx0) bx0 = p[0]; if (p[0] > bx1) bx1 = p[0];
      if (p[1] < bz0) bz0 = p[1]; if (p[1] > bz1) bz1 = p[1];
    }
    const ox = (bx0 + bx1) / 2, oz = (bz0 + bz1) / 2;
    const w = Math.max(2.0, bx1 - bx0), d = Math.max(2.0, bz1 - bz0);
    const area = B.area || Math.max(1, w * d);
    const hReal = B.hft > 3 ? B.hft * 0.3048 : 9 + Math.min(36, Math.sqrt(area / GS / GS) * 0.42);
    return {
      ox: ox, oz: oz, w: w, d: d, h: clamp(hReal * VS, 3.2, 140),
      year: B.cy || 0, ring: ring, area: area
    };
  }
  function auxStreetSegs(rawStreets) {
    const segs = [];
    for (let si = 0; si < rawStreets.length; si++) {
      const st = rawStreets[si];
      if (!st.name) continue;
      const pts = st.pts;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        if (l < 3) continue;
        segs.push({ name: st.name, w: st.w, ax: a[0], az: a[1], bx: b[0], bz: b[1], ux: dx / l, uz: dz / l, l: l });
      }
    }
    return segs;
  }
  function planBigModels(rawStreets, rawBuildings) {
    R.modelPlan = []; R.modelDecks = []; R.flatironKey = '';
    if (!rawStreets || rawStreets.length < 4) return;
    const segs = auxStreetSegs(rawStreets);
    function crossAt(px, pz, ux, uz, B, maxS) {
      if (Math.abs(B.ux * ux + B.uz * uz) > 0.3) return null;
      const den = ux * B.uz - uz * B.ux;
      if (Math.abs(den) < 1e-6) return null;
      const rx = B.ax - px, rz = B.az - pz;
      const t = (rx * B.uz - rz * B.ux) / den;
      const u = (rx * uz - rz * ux) / den;
      if (u < -2 || u > B.l + 2) return null;
      if (Math.abs(t) > maxS + 2) return null;
      return { s: t, u: u };
    }
    function crossingsAlong(px, pz, ux, uz, skipName, maxS) {
      const res = [];
      for (let i = 0; i < segs.length; i++) {
        const B = segs[i];
        if (B.name === skipName) continue;
        const c = crossAt(px, pz, ux, uz, B, maxS);
        if (!c) continue;
        res.push({ s: c.s, name: B.name, w: B.w });
      }
      res.sort(function (a, b) { return Math.abs(a.s) - Math.abs(b.s); });
      const out = [];
      for (let i = 0; i < res.length; i++) {
        let dup = false;
        for (let j = 0; j < out.length; j++) if (Math.abs(out[j].s - res[i].s) < 8) { dup = true; break; }
        if (!dup) out.push(res[i]);
      }
      return out;
    }
    function coverLine(px, pz, ux, uz, s0, s1) {
      for (let s = s0; s <= s1; s += 4) {
        const qx = px + ux * s, qz = pz + uz * s;
        let ok = false;
        for (let i = 0; i < segs.length; i++) {
          const Q = segs[i];
          if (Math.abs(Q.ux * ux + Q.uz * uz) < 0.985) continue;
          const dx = Q.bx - Q.ax, dz = Q.bz - Q.az;
          const tt = clamp(((qx - Q.ax) * dx + (qz - Q.az) * dz) / (dx * dx + dz * dz), 0, 1);
          if (Math.hypot(qx - (Q.ax + dx * tt), qz - (Q.az + dz * tt)) < 3.0) { ok = true; break; }
        }
        if (!ok) return false;
      }
      return true;
    }
    function rectOnLand(px, pz, ux, uz, hw, hd) {
      for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
        const x = px + ux * hd * a - uz * hw * c, z = pz + uz * hd * a + ux * hw * c;
        if (!inLand(x, z)) return false;
      }
      return true;
    }
    const targetX = -HALF * 0.35, targetZ = 0;
    const CR_OFFS = [-160, -80, 0, 80, 160];
    // 1. the avenue corridor: five cross streets 80 m apart with the avenue
    // face 29 m wide (3rd Ave at E 125th, right on the station)
    let best = null, bestScore = 1e9;
    for (let ai = 0; ai < segs.length; ai++) {
      const A = segs[ai];
      if (A.w < 17 || A.w > 26) continue;
      if (Math.hypot((A.ax + A.bx) / 2 - targetX, (A.az + A.bz) / 2 - targetZ) > 420) continue;
      for (let bi = 0; bi < segs.length; bi++) {
        const B = segs[bi];
        if (B === A) continue;
        const c = crossAt(A.ax, A.az, A.ux, A.uz, B, A.l);
        if (!c || c.s < 0 || c.s > A.l) continue;
        const px = A.ax + A.ux * c.s, pz = A.az + A.uz * c.s;
        const dist = Math.hypot(px - targetX, pz - targetZ);
        if (dist > 380) continue;
        if (!coverLine(px, pz, A.ux, A.uz, -205, 205)) continue;
        const cr = crossingsAlong(px, pz, A.ux, A.uz, A.name, 225);
        let err = 0;
        for (let k = 0; k < CR_OFFS.length; k++) {
          let bd = 1e9;
          for (let j = 0; j < cr.length; j++) bd = Math.min(bd, Math.abs(cr[j].s - CR_OFFS[k]));
          err += bd;
        }
        // no real cross street may run through the model's blocks
        if (err > 60) continue;
        if (!rectOnLand(px, pz, A.ux, A.uz, 140.8, 200.8)) continue;
        const score = err + Math.abs(A.w + SW * 2 - 29.0) * 3 + dist * 0.5;
        if (score < bestScore) {
          bestScore = score;
          const yaw = Math.atan2(A.ux, A.uz);
          best = {
            name: 'new-york-midtown-avenue', x: px, z: pz, yaw: yaw,
            cs: Math.cos(yaw), sn: Math.sin(yaw),
            halfW: 140.8, halfD: 200.8, streetY: 3.71, lift: 0.19
          };
        }
      }
    }
    if (best) R.modelPlan.push(best);
    // 2. the brownstone street: a side street block with rows of old low
    // buildings on both sides and a cross street in the middle (5th Ave at W 129th)
    let bestB = null, bestBScore = -1e9;
    const rawBoxes = [];
    for (let k = 0; k < (rawBuildings || []).length; k++) {
      const rb = rawBuildingBox(rawBuildings[k]);
      if (rb && inLand(rb.ox, rb.oz)) rawBoxes.push(rb);
    }
    const seenB = {};
    for (let ai = 0; ai < segs.length; ai++) {
      const A = segs[ai];
      if (A.w < 8 || A.w > 13 || A.l < 30) continue;
      for (let bi = 0; bi < segs.length; bi++) {
        const B = segs[bi];
        if (B === A || B.w < 7) continue;
        const c = crossAt(A.ax, A.az, A.ux, A.uz, B, A.l);
        if (!c || c.s < 0 || c.s > A.l) continue;
        const px = A.ax + A.ux * c.s, pz = A.az + A.uz * c.s;
        const bk = Math.round(px / 15) + ',' + Math.round(pz / 15) + ',' + A.name;
        if (seenB[bk]) continue;
        seenB[bk] = 1;
        if (!coverLine(px, pz, A.ux, A.uz, 12, 150) || !coverLine(px, pz, A.ux, A.uz, -150, -12)) continue;
        const cr = crossingsAlong(px, pz, A.ux, A.uz, A.name, 150);
        let bad = false;
        for (let j = 0; j < cr.length; j++) if (Math.abs(cr[j].s) > 25 && Math.abs(cr[j].s) < 150) { bad = true; break; }
        if (bad) continue;
        if (!coverLine(px, pz, B.ux, B.uz, 5, 45) || !coverLine(px, pz, B.ux, B.uz, -45, -5)) continue;
        if (!rectOnLand(px, pz, A.ux, A.uz, 42.5, 150)) continue;
        let overlap = false;
        for (let k = 0; k < R.modelPlan.length && !overlap; k++) {
          const m = R.modelPlan[k];
          for (let a = -150; a <= 150 && !overlap; a += 50) for (let b = -42; b <= 42 && !overlap; b += 21) {
            const x = px + A.ux * a - A.uz * b, z = pz + A.uz * a + A.ux * b;
            const lp = modelPlanLocal(m, x, z);
            if (Math.abs(lp.x) <= m.halfW && Math.abs(lp.z) <= m.halfD) overlap = true;
          }
        }
        if (overlap) continue;
        let n = 0, brown = 0;
        for (let k = 0; k < rawBoxes.length; k++) {
          const rb = rawBoxes[k];
          const dx = rb.ox - px, dz = rb.oz - pz;
          const al = dx * A.ux + dz * A.uz, ac = -dx * A.uz + dz * A.ux;
          if (Math.abs(al) < 150 && Math.abs(ac) < 42) {
            n++;
            if (rb.h <= 20 && rb.year > 0 && rb.year < 1935) brown++;
          }
        }
        const wfit = Math.abs(A.w + SW * 2 - 19.2) + Math.abs(B.w + SW * 2 - 21.6);
        const dist = Math.hypot(px - targetX, pz - targetZ);
        const score = brown * 3 + n * 0.3 - wfit * 1.5 - dist * 0.004;
        if (score > bestBScore) {
          bestBScore = score;
          const yaw = Math.atan2(-A.uz, A.ux);
          bestB = {
            name: 'new-york-brownstone-street', x: px, z: pz, yaw: yaw,
            cs: Math.cos(yaw), sn: Math.sin(yaw),
            halfW: 150.0, halfD: 42.5, streetY: 2.20, lift: 0.19
          };
        }
      }
    }
    if (bestB) R.modelPlan.push(bestB);
    // 3. the one building the flatiron model replaces: its upper body is
    // narrower than its podium, so the building's own prism is dropped
    let fBest = null, fScore = 1e9;
    for (let k = 0; k < rawBoxes.length; k++) {
      const rb = rawBoxes[k];
      if (rb.w < 8 || rb.d < 8) continue;
      let cov = inModelPlan(rb.ox, rb.oz) !== null;
      if (!cov) for (let i = 0; i < rb.ring.length; i++) if (inModelPlan(rb.ring[i][0], rb.ring[i][1])) { cov = true; break; }
      if (cov) continue;
      const e1 = Math.abs(Math.log((rb.w / rb.h) / 0.4656)) + Math.abs(Math.log((rb.d / rb.h) / 0.4656));
      const e2 = Math.abs(Math.log((rb.d / rb.h) / 0.4656)) + Math.abs(Math.log((rb.w / rb.h) / 0.4656));
      const s = Math.min(e1, e2);
      if (s > 0.85) continue;
      const dist = Math.hypot(rb.ox - targetX, rb.oz - targetZ);
      if (dist > 380) continue;
      const score = s + dist * 0.001;
      if (score < fScore) { fScore = score; fBest = rb; }
    }
    if (fBest) R.flatironKey = Math.round(fBest.ox * 10) + ',' + Math.round(fBest.oz * 10);
  }
  // the model's own walking surface, in model coordinates: a 2 m grid of the
  // highest ground-level vertex (road, kerb, sidewalk) under the big models,
  // so she stands on the model's street instead of sinking into it
  function makeModelDeck(obj, pl) {
    // a grid over the model's own ground at 2 m spacing, one height per grid
    // node: every ground triangle is draped onto the world ground exactly as
    // the placed model is and sampled onto the nodes it covers, so the deck is
    // the surface she sees (sampling only the mesh's corners left the deck
    // empty between the row model's big 8 m triangles, and she stood 20 cm
    // under its pavement; storing absolute draped heights also removes the few
    // centimetres a height-over-ground table lost across the curved terrain).
    const cell = 2.0;
    const nx = Math.ceil((pl.halfW * 2) / cell) + 1, nz = Math.ceil((pl.halfD * 2) / cell) + 1;
    const grid = new Float32Array(nx * nz);
    for (let i = 0; i < grid.length; i++) grid[i] = -9;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    obj.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      // the street / sidewalk surface: the model's own ground materials (the
      // avenue and brownstone rows name theirs Sidewalk and Asphalt) plus the
      // Streets_And_Ground node the older models use. Cars, hydrants, trees and
      // stoops are not ground she walks flat on, and Base_Earth is the base slab
      // under the model, not its pavement
      let top = o;
      while (top.parent && top.parent !== obj) top = top.parent;
      const mm = Array.isArray(o.material) ? o.material[0] : o.material;
      const mn = mm ? (mm.name || '') : '';
      const groundMesh = /^(Sidewalk|Asphalt)$/i.test(mn) || top.name === 'Streets_And_Ground';
      if (!groundMesh) return;
      const pos = o.geometry.attributes.position;
      const idx = o.geometry.index;
      const n = idx ? idx.count : pos.count;
      const mw = o.matrixWorld;
      for (let t = 0; t + 2 < n; t += 3) {
        const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(mw);
        b.fromBufferAttribute(pos, i1).applyMatrix4(mw);
        c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
        const den = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
        if (Math.abs(den) < 1e-7) continue;   // a vertical face (kerb riser), not ground
        // the draped world height of each corner, as mergeModelParts places it
        const ay = worldGroundY(pl.x + a.x * pl.cs + a.z * pl.sn, pl.z - a.x * pl.sn + a.z * pl.cs) + pl.lift + (a.y - pl.streetY);
        const by = worldGroundY(pl.x + b.x * pl.cs + b.z * pl.sn, pl.z - b.x * pl.sn + b.z * pl.cs) + pl.lift + (b.y - pl.streetY);
        const cy = worldGroundY(pl.x + c.x * pl.cs + c.z * pl.sn, pl.z - c.x * pl.sn + c.z * pl.cs) + pl.lift + (c.y - pl.streetY);
        const base = worldGroundY(pl.x, pl.z) + pl.lift + (pl.streetY - pl.streetY);
        if (Math.abs(ay - base) > 0.9 && Math.abs(by - base) > 0.9 && Math.abs(cy - base) > 0.9) continue;
        const minX = Math.min(a.x, b.x, c.x), maxX = Math.max(a.x, b.x, c.x);
        const minZ = Math.min(a.z, b.z, c.z), maxZ = Math.max(a.z, b.z, c.z);
        const ix0 = Math.max(0, Math.ceil((minX + pl.halfW) / cell - 1e-4));
        const ix1 = Math.min(nx - 1, Math.floor((maxX + pl.halfW) / cell + 1e-4));
        const iz0 = Math.max(0, Math.ceil((minZ + pl.halfD) / cell - 1e-4));
        const iz1 = Math.min(nz - 1, Math.floor((maxZ + pl.halfD) / cell + 1e-4));
        for (let iz = iz0; iz <= iz1; iz++) {
          const pz = -pl.halfD + iz * cell;
          for (let ix = ix0; ix <= ix1; ix++) {
            const px = -pl.halfW + ix * cell;
            const u = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / den;
            const w2 = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / den;
            if (u < -0.02 || w2 < -0.02 || u + w2 > 1.02) continue;
            const y = u * ay + w2 * by + (1 - u - w2) * cy;
            const k = iz * nx + ix;
            if (y > grid[k]) grid[k] = y;
          }
        }
      }
    });
    return {
      x: pl.x, z: pl.z, cs: pl.cs, sn: pl.sn, halfW: pl.halfW, halfD: pl.halfD,
      cell: cell, nx: nx, nz: nz, grid: grid, lift: pl.lift
    };
  }
  function modelDeckAt(x, z) {
    const L = R.modelDecks;
    if (!L || !L.length) return null;
    for (let i = 0; i < L.length; i++) {
      const d = L[i];
      const dx = x - d.x, dz = z - d.z;
      const lx = dx * d.cs - dz * d.sn, lz = dx * d.sn + dz * d.cs;
      if (Math.abs(lx) > d.halfW || Math.abs(lz) > d.halfD) continue;
      const fx = (lx + d.halfW) / d.cell, fz = (lz + d.halfD) / d.cell;
      const ix = Math.min(d.nx - 2, Math.max(0, Math.floor(fx)));
      const iz = Math.min(d.nz - 2, Math.max(0, Math.floor(fz)));
      const ax = Math.min(1, Math.max(0, fx - ix)), az = Math.min(1, Math.max(0, fz - iz));
      const k = iz * d.nx + ix;
      const corners = [
        [d.grid[k], (1 - ax) * (1 - az)],
        [d.grid[k + 1], ax * (1 - az)],
        [d.grid[k + d.nx], (1 - ax) * az],
        [d.grid[k + d.nx + 1], ax * az]
      ];
      let sum = 0, wsum = 0;
      for (let q = 0; q < 4; q++) {
        if (corners[q][0] < -1) continue;
        sum += corners[q][0] * corners[q][1]; wsum += corners[q][1];
      }
      let delta = wsum > 1e-6 ? sum / wsum : -9;
      if (delta < -1) {
        // no ground node right here: take the nearest known one around it
        for (let r = 1; r <= 2 && delta < -1; r++) {
          for (let j = -r; j <= r; j++) for (let k2 = -r; k2 <= r; k2++) {
            const jx = ix + k2, jz = iz + j;
            if (jx < 0 || jx >= d.nx || jz < 0 || jz >= d.nz) continue;
            const g = d.grid[jz * d.nx + jx];
            if (g > delta) delta = g;
          }
        }
      }
      if (delta < -1) { delta = worldGroundY(x, z) + d.lift; return delta; }
      return delta;
    }
    return null;
  }
  // the real top surface of a model row house's own stoop (the RH_Base mesh)
  // as a height profile from its raised door down to the sidewalk: the profile
  // is the model's real steps, so she climbs them to the raised brownstone door
  function makeStoop(stoopMeshes, pl, wx, wz, nx, nz, tx, tz) {
    const cs = pl.cs, sn = pl.sn, lift = pl.lift || 0, streetY = pl.streetY || 0;
    const T = [];
    const v = new THREE.Vector3();
    for (let m = 0; m < stoopMeshes.length; m++) {
      const o = stoopMeshes[m];
      const g = o.geometry, pos = g.attributes.position, idx = g.index;
      const n = pos.count;
      if (!n) continue;
      const so = new Float64Array(n), sl = new Float64Array(n), sy = new Float64Array(n);
      for (let q = 0; q < n; q++) {
        v.fromBufferAttribute(pos, q).applyMatrix4(o.matrixWorld);
        const x = pl.x + v.x * cs + v.z * sn;
        const z = pl.z - v.x * sn + v.z * cs;
        const dx = x - wx, dz = z - wz;
        so[q] = dx * nx + dz * nz;
        sl[q] = dx * tx + dz * tz;
        sy[q] = worldGroundY(x, z) + lift + (v.y - streetY);
      }
      const cnt = idx ? idx.count : n;
      for (let q = 0; q < cnt; q += 3) {
        const i0 = idx ? idx.getX(q) : q, i1 = idx ? idx.getX(q + 1) : q + 1, i2 = idx ? idx.getX(q + 2) : q + 2;
        T.push(so[i0], sl[i0], sy[i0], so[i1], sl[i1], sy[i1], so[i2], sl[i2], sy[i2]);
      }
    }
    if (!T.length) return null;
    function hAt(out, lat) {
      let best = -1e9;
      for (let k = 0; k < T.length; k += 9) {
        const ax = T[k], ay = T[k + 1], az = T[k + 2];
        const bx = T[k + 3], by = T[k + 4], bz = T[k + 5];
        const cx = T[k + 6], cy = T[k + 7], cz = T[k + 8];
        const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (den > -1e-9 && den < 1e-9) continue;
        const u = ((by - cy) * (out - cx) + (cx - bx) * (lat - cy)) / den;
        const w2 = ((cy - ay) * (out - cx) + (ax - cx) * (lat - cy)) / den;
        if (u < -1e-4 || w2 < -1e-4 || u + w2 > 1 + 1e-4) continue;
        const y = u * az + w2 * bz + (1 - u - w2) * cz;
        if (y > best) best = y;
      }
      return best;
    }
    // the sidewalk at the foot of the stoop (outside the steps)
    let deck = modelDeckAt(wx + nx * 5.0, wz + nz * 5.0);
    if (deck === null) deck = worldGroundY(wx + nx * 5.0, wz + nz * 5.0) + lift + 0.12;
    // the stair between its cheek walls: where the steps are higher than the
    // sidewalk at the middle of the flight
    let la0 = 1e9, la1 = -1e9;
    for (let la = -3.0; la <= 3.0; la += 0.05) {
      if (hAt(1.5, la) > deck + 0.3) {
        if (la < la0) la0 = la;
        if (la > la1) la1 = la;
      }
    }
    if (la1 - la0 < 0.5) return null;
    const tc = (la0 + la1) / 2, halfT = (la1 - la0) / 2 - 0.05;
    // the profile of the real step tops, cell by cell down from the door
    const cell = 0.1;
    const prof = [];
    let sMax = 0;
    for (let k = 0; k < 60; k++) {
      const out = k * cell;
      let y = -1e9;
      for (let q = -1; q <= 1; q++) {
        const h = hAt(out, tc + q * Math.min(0.3, halfT * 0.6));
        if (h > y) y = h;
      }
      if (y < deck + 0.06) {
        if (k > 2 && prof.length) { sMax = (k + 0.5) * cell; break; }
        continue;
      }
      prof.push(y);
    }
    if (prof.length < 4) return null;
    if (sMax <= 0) sMax = prof.length * cell;
    // the profile drops to the sidewalk at the foot of the steps
    prof.push(deck);
    return {
      x: wx, z: wz, nx: nx, nz: nz, tx: tx, tz: tz,
      tc: tc, halfT: halfT, cell: cell, sMax: sMax,
      prof: new Float32Array(prof)
    };
  }
  // the flatiron model is a tower standing on a flat plaza, set back from the
  // real footprint: the tower's own walls become the host building's real ring
  // (the collision she is stopped by, the minimap block and the room behind
  // its door), the middle of the tower's +z face becomes the street door (the
  // model's wall is cut open there) and the model's plaza is the flat slab she
  // walks on round the tower
  function flatironHost(b, obj, pl, size) {
    const yaw = pl.yaw, cs = Math.cos(yaw), sn = Math.sin(yaw);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    const v = new THREE.Vector3();
    const yLo = size.y * 0.3;
    let firstMesh = null;
    obj.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      if (!firstMesh) firstMesh = o;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        if (v.y < yLo) continue;
        if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x;
        if (v.z < z0) z0 = v.z; if (v.z > z1) z1 = v.z;
      }
    });
    if (!firstMesh || x1 - x0 < 0.05 || z1 - z0 < 0.05) return null;
    function wpt(px, pz) {
      return [pl.x + px * pl.sx * cs + pz * pl.sz * sn, pl.z - px * pl.sx * sn + pz * pl.sz * cs];
    }
    const ring = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(function (p) { return wpt(p[0], p[1]); });
    let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
    for (let k = 0; k < 4; k++) {
      const p = ring[k];
      if (p[0] < bx0) bx0 = p[0]; if (p[0] > bx1) bx1 = p[0];
      if (p[1] < bz0) bz0 = p[1]; if (p[1] > bz1) bz1 = p[1];
    }
    const ox = (bx0 + bx1) / 2, oz = (bz0 + bz1) / 2;
    // the tower's +z face is the street face: the placement turned it to the
    // street the real doorway opens onto
    const nx = sn, nz = cs;
    const fw = wpt((x0 + x1) / 2, z1);
    const doorX = fw[0] + nx * 0.12, doorZ = fw[1] + nz * 0.12;
    const el = (x1 - x0) * pl.sx;
    // the plaza's own surface: cast down on the model round the tower and take
    // the middle of the real base tops (the plaza is the model's flat slab, set
    // 0.8 m over its footing, never the real ground under it)
    const rc = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const spots = [
      [(x0 + x1) / 2, z1 + 0.07], [(x0 + x1) / 2, z0 - 0.03],
      [x0 - 0.12, (z0 + z1) / 2], [x1 + 0.12, (z0 + z1) / 2],
      [(x0 + x1) / 2, z1 + 0.16], [x0 - 0.2, z0 - 0.02], [x1 + 0.2, z0 - 0.02]
    ];
    const hitsY = [];
    for (let i = 0; i < spots.length; i++) {
      rc.set(new THREE.Vector3(spots[i][0], size.y + 1, spots[i][1]), down, 0, size.y + 4);
      const hits = rc.intersectObject(obj, true);
      if (!hits.length) continue;
      const hy = hits[0].point.y;
      if (hy > size.y * 0.5) continue;
      hitsY.push(pl.y + hy * pl.sy);
    }
    hitsY.sort(function (p, q) { return p - q; });
    const plazaY = hitsY.length ? hitsY[Math.floor(hitsY.length / 2)] : worldGroundY(ox, oz);
    const dg = plazaY + 0.02;
    const door = { x: doorX, z: doorZ, nx: nx, nz: nz, dg: dg, el: el };
    if (!fitRoom(ring, door, Math.min(9.0, Math.max(1.6, el - 0.1)), 10.0)) return null;
    door.gap = true;
    door.off = 0.06;
    door.inset = 0.28;
    door.idx = 0;
    b.ring = ring; b.bx0 = bx0; b.bx1 = bx1; b.bz0 = bz0; b.bz1 = bz1;
    b.ox = ox; b.oz = oz; b.w = bx1 - bx0; b.d = bz1 - bz0;
    b.ground = pl.y;
    b.door = door;
    b.roomOk = false;
    b.name = 'FLATIRON BUILDING';
    b.seed = hashStr('flatiron');
    if (R.doorList.indexOf(b) < 0) R.doorList.push(b);
    // the plaza round the tower: the model's base is a diamond in its own axes
    R.modelFlat = {
      x: pl.x, z: pl.z, cs: cs, sn: sn,
      hx: size.x * 0.5 * pl.sx, hz: size.z * 0.5 * pl.sz, y: plazaY
    };
    let top = firstMesh;
    while (top.parent && top.parent !== obj) top = top.parent;
    return {
      node: top, dx: fw[0], dz: fw[1], nx: nx, nz: nz, tx: nz, tz: -nx,
      tMin: -0.48, tMax: 0.48, yMin: dg + 0.04, yMax: dg + 2.24,
      nMin: -0.20, nMax: 0.5, skip: null
    };
  }
  // the big model's own buildings are solid: every building/tower node of the
  // GLB becomes a real collision rectangle (and a footprint on the minimap),
  // because the real prisms under the model have been dropped. Every street
  // wall of them also gets a real door: the wall is cut open at the doorway
  // (mergeModelParts skips the triangles in the hole), the animated wood panel
  // sits on the model's wall and a room is built in place behind it.
  function addModelBlocks(obj, pl) {
    const cs = pl.cs, sn = pl.sn;
    const lift = pl.lift || 0, streetY = pl.streetY || 0;
    const cuts = [];
    let id = 900000 + R.buildings.length;
    obj.updateMatrixWorld(true);
    const kids = obj.children || [];
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      const nm = c.name || '';
      if (!/(_Building_\d+|_Tower_\d+|^Row_House_\d+|^Corner_Deli_Building_\d+)$/.test(nm)) continue;
      if (/^Water_Tower/.test(nm)) continue;
      const box = new THREE.Box3().setFromObject(c);
      if (box.isEmpty()) continue;
      // the walls are the Facade / Shop / Party meshes: the cornice, the
      // awning, the fire escape and the stoop stick out of the real wall box
      let body = null;
      c.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const mn = (o.material && o.material.name) || '';
        if (!/^(Facade_|Shop_|Party_)/.test(mn)) return;
        const b = new THREE.Box3().setFromObject(o);
        if (b.isEmpty()) return;
        if (!body) body = b.clone(); else body.union(b);
      });
      if (!body) continue;
      const x0 = body.min.x, x1 = body.max.x, z0 = body.min.z, z1 = body.max.z;
      if (x1 - x0 < 0.5 || z1 - z0 < 0.5) continue;
      const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(function (p) {
        return [pl.x + p[0] * cs + p[1] * sn, pl.z - p[0] * sn + p[1] * cs];
      });
      let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
      for (let k = 0; k < 4; k++) {
        const p = corners[k];
        if (p[0] < bx0) bx0 = p[0]; if (p[0] > bx1) bx1 = p[0];
        if (p[1] < bz0) bz0 = p[1]; if (p[1] > bz1) bz1 = p[1];
      }
      const ox = (bx0 + bx1) / 2, oz = (bz0 + bz1) / 2;
      const h = Math.max(3, box.max.y - streetY);
      const bid = id++;
      const bld = {
        id: bid, ox: ox, oz: oz, w: bx1 - bx0, d: bz1 - bz0, h: h, yaw: pl.yaw,
        ground: worldGroundY(ox, oz), fam: 0, year: 0, store: -1,
        ring: corners, bx0: bx0, bx1: bx1, bz0: bz0, bz1: bz1,
        door: null, roomOk: false, modelBlock: true, name: pl.name + ' #' + bid,
        seed: hashStr('mb' + Math.round(ox * 7) + ',' + Math.round(oz * 7))
      };
      R.buildings.push(bld);
      // the model's own door (a brownstone row house) and its stoop mesh
      let doorMesh = null;
      const stoopMeshes = [];
      c.traverse(function (o) {
        if (!o.isMesh) return;
        const mn = (o.material && o.material.name) || '';
        if (/^RH_Door/.test(mn)) doorMesh = o;
        else if (/^RH_Base/.test(mn)) stoopMeshes.push(o);
      });
      // the street wall: the edge nearest a real street; a row house keeps the
      // door on the facade its own modelled door and stoop stand on
      let ei = -1;
      if (doorMesh) {
        const dm = new THREE.Box3().setFromObject(doorMesh);
        const dcx = (dm.min.x + dm.max.x) / 2, dcz = (dm.min.z + dm.max.z) / 2;
        const dwx = pl.x + dcx * cs + dcz * sn, dwz = pl.z - dcx * sn + dcz * cs;
        let bd = 1e9;
        for (let k = 0; k < 4; k++) {
          const a = corners[k], q = corners[(k + 1) % 4];
          const ex = q[0] - a[0], ez = q[1] - a[1], l2 = ex * ex + ez * ez;
          if (l2 < 1e-6) continue;
          const tt = clamp(((dwx - a[0]) * ex + (dwz - a[1]) * ez) / l2, 0, 1);
          const dd = Math.hypot(dwx - (a[0] + ex * tt), dwz - (a[1] + ez * tt));
          if (dd < bd) { bd = dd; ei = k; }
        }
        if (bd > 0.9) ei = -1;
      } else if (R.streetClearAt) {
        let best = 1e9, bestLen = 0;
        for (let k = 0; k < 4; k++) {
          const a = corners[k], q = corners[(k + 1) % 4];
          const ex = q[0] - a[0], ez = q[1] - a[1], el = Math.hypot(ex, ez);
          if (el < 1.4) continue;
          let nx = ez / el, nz = -ex / el;
          const mx = (a[0] + q[0]) / 2, mz = (a[1] + q[1]) / 2;
          if ((mx - ox) * nx + (mz - oz) * nz < 0) { nx = -nx; nz = -nz; }
          const clr = R.streetClearAt(mx + nx * 0.4, mz + nz * 0.4);
          if (clr === null || clr > 8.5) continue;
          if (clr < best - 0.3 || (Math.abs(clr - best) <= 0.3 && el > bestLen)) {
            best = clr; bestLen = el; ei = k;
          }
        }
      }
      if (ei < 0) continue;
      const a = corners[ei], q = corners[(ei + 1) % 4];
      const ex = q[0] - a[0], ez = q[1] - a[1], el = Math.hypot(ex, ez);
      if (el < 1.35) continue;
      let nx = ez / el, nz = -ex / el;
      if ((a[0] + ex * 0.5 - ox) * nx + (a[1] + ez * 0.5 - oz) * nz < 0) { nx = -nx; nz = -nz; }
      let tt = 0.5, doorLow = 0;
      if (doorMesh) {
        const dm = new THREE.Box3().setFromObject(doorMesh);
        const dcx = (dm.min.x + dm.max.x) / 2, dcz = (dm.min.z + dm.max.z) / 2;
        const dwx = pl.x + dcx * cs + dcz * sn, dwz = pl.z - dcx * sn + dcz * cs;
        tt = clamp(((dwx - a[0]) * ex + (dwz - a[1]) * ez) / (el * el), 0, 1);
        doorLow = dm.min.y;
      }
      const ht = 0.5 / el + 0.03;
      tt = clamp(tt, ht, 1 - ht);
      const wx = a[0] + ex * tt, wz = a[1] + ez * tt;          // the wall face
      const doorX = wx + nx * 0.12, doorZ = wz + nz * 0.12;   // the door hinge
      // the floor behind the door: the brownstone's own stoop landing (the
      // real step top) or the model's own sidewalk for the avenue and corners
      const gnd = worldGroundY(wx, wz);
      const tx = nz, tz = -nx;
      let dg, stoop = null;
      if (doorMesh) {
        if (stoopMeshes.length) stoop = makeStoop(stoopMeshes, pl, wx, wz, nx, nz, tx, tz);
        dg = stoop ? stoop.prof[0] + 0.02 : gnd + lift + (doorLow - streetY) + 0.02;
      } else {
        const dy = modelDeckAt(wx, wz);
        dg = (dy !== null ? dy : gnd + lift + 0.12) + 0.01;
      }
      const maxW = Math.min(9.0, Math.max(1.6, el - 0.1));
      const door = { x: doorX, z: doorZ, nx: nx, nz: nz, dg: dg, el: el };
      if (!fitRoom(corners, door, maxW, 10.0)) continue;
      door.gap = true;
      door.off = 0.06;
      door.inset = 0.28;
      door.idx = 0;
      bld.door = door;
      R.doorList.push(bld);
      // the doorway cut out of the model's wall (the wall face and the trim
      // standing on it): a 0.96 m wide, 2.2 m high opening behind the panel
      const cy = dg + 0.04;
      cuts.push({
        node: c, dx: wx, dz: wz, nx: nx, nz: nz, tx: tx, tz: tz,
        tMin: -0.48, tMax: 0.48, yMin: cy, yMax: cy + 2.2,
        nMin: -0.10, nMax: 0.46,
        skip: doorMesh ? /^RH_Door/ : null
      });
      // the brownstone stoop: the model's real steps up to the raised door
      if (stoop) R.stoops.push(stoop);
    }
    if (cuts.length) pl.cuts = cuts;
  }
  // pools of warm light under every street lamp: a soft radial additive patch
  // laid as a 3x3 grid per lamp so it follows the ground on a slope, and the
  // whole set is tiled and hidden past the near distance. Built first on the
  // street, then once more when the building models have loaded so each patch
  // sits on the model's own pavement where one covers the street. Shown after
  // dusk with the bulbs (R.poolOn / R.poolMat.opacity in update).
  function buildLampPools(root2) {
    if (!root2 || !R.lampSpots || !R.lampSpots.length) return;
    if (R.poolMat) {
      for (let i = R.tiles.length - 1; i >= 0; i--) {
        const t = R.tiles[i];
        if (t.name !== 'nyc-lamp-pools') continue;
        if (t.parent) t.parent.remove(t);
        if (t.geometry && t.geometry.dispose) t.geometry.dispose();
        R.tiles.splice(i, 1);
      }
      if (R.poolMat.map && R.poolMat.map.dispose) R.poolMat.map.dispose();
      if (R.poolMat.dispose) R.poolMat.dispose();
      R.poolMat = null;
    }
    // the soft radial falloff as a 64 px data texture: a hot spot under the
    // head fading to nothing at the rim, so no edge of the 20 m patch ever shows
    const N = 64, px = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const dx = (x + 0.5) / N - 0.5, dz = (y + 0.5) / N - 0.5;
        const r = Math.min(1, Math.hypot(dx, dz) * 2);
        const edge = r < 0.7 ? 1 : (1 - (r - 0.7) / 0.3);
        const a = 0.95 * Math.exp(-2.6 * r * r) * edge * edge;
        const i = (y * N + x) * 4;
        px[i] = 255; px[i + 1] = 255; px[i + 2] = 255;
        px[i + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
      }
    }
    const poolTex = new THREE.DataTexture(px, N, N, THREE.RGBAFormat);
    poolTex.minFilter = THREE.LinearFilter;
    poolTex.magFilter = THREE.LinearFilter;
    poolTex.wrapS = poolTex.wrapT = THREE.ClampToEdgeWrapping;
    poolTex.needsUpdate = true;
    R.poolMat = new THREE.MeshBasicMaterial({
      map: poolTex, color: 0xffc98a, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const pos = [], uv = [], idx = [];
    // a lamp's pooled light is about 20 m across, so the lamps up the same
    // sidewalk (30 m apart) overlap and the whole block reads lit
    const HS = 10.2;
    let vi = 0;
    for (let i = 0; i < R.lampSpots.length; i++) {
      const sp = R.lampSpots[i];
      const ax = Math.sin(sp.yaw || 0), az = Math.cos(sp.yaw || 0);
      // the pool sits where the lamp head throws its light: across the kerb
      // onto the road, and back over the sidewalk she walks on
      const cx = sp.x + ax * 1.3, cz = sp.z + az * 1.3;
      // the kerb height is read once at the lamp's own street, then each grid
      // vertex takes the higher of the hill road under it and the pavement
      // slab the building models lay over it, riding 14 cm clear
      const kerb = streetTopAt(cx, cz);
      const base = vi;
      for (let gz = 0; gz < 3; gz++) {
        for (let gx = 0; gx < 3; gx++) {
          const fx = gx * 0.5, fz = gz * 0.5;
          const x = cx + (fx - 0.5) * 2 * HS, z = cz + (fz - 0.5) * 2 * HS;
          let y = worldGroundY(x, z) + kerb;
          const deck = modelDeckAt(x, z);
          if (deck !== null && deck > y) y = deck;
          pos.push(x, y + 0.14, z);
          uv.push(fx, fz);
          vi++;
        }
      }
      for (let gz = 0; gz < 2; gz++) {
        for (let gx = 0; gx < 2; gx++) {
          const a = base + gz * 3 + gx, b2 = a + 1, c2 = a + 3, dd = c2 + 1;
          idx.push(a, c2, b2, b2, c2, dd);
        }
      }
    }
    const pgGeo = new THREE.BufferGeometry();
    pgGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pgGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    pgGeo.setIndex(idx);
    pgGeo.computeBoundingSphere();
    R.poolOn = false;
    addTiled(root2, pgGeo, R.poolMat, 'nyc-lamp-pools', 200);
  }
  function loadNycBuildingModels(root) {
    if (!THREE.GLTFLoader) return;
    const station = R.station || { x: 0, z: 0 };
    const cands = [];
    for (let i = 0; i < R.buildings.length; i++) {
      const b = R.buildings[i];
      if (b.modelBlock || b.hiddenModel) continue;
      if (b.noVisual && !b.flatironHost) continue;
      // the police station and the trap houses are chosen for their clean
      // prism interiors: a GLTF model's own walls would stand inside the room
      if (b.policeStation || b.trapHouse) continue;
      const dx = b.ox - station.x, dz = b.oz - station.z;
      if (dx * dx + dz * dz > 350 * 350) continue;
      if (b.w < 8 || b.d < 8) continue;
      cands.push(b);
    }
    // the approved models' own proportions (width / height and depth / height):
    // a model only goes on a building whose size suits it, so its walls and
    // windows are not stretched into a flat or a pulled-up sheet. Each GLB is
    // downloaded and parsed once, one at a time, so the phone is never asked
    // to hold the 10 MB avenue model in memory beside another one.
    const models = [
      { name: 'flatiron-building', asp: [0.4656, 0.4656], fams: [0, 1, 2, 3, 4], cap: 1, flatHost: true },
      { name: 'new-york-city-building', asp: [0.40, 0.46], fams: [0, 1, 2, 3, 4], cap: 2 },
      { name: 'brick-apartment-building', asp: [0.79, 0.61], fams: [1, 2], cap: 4 },
      { name: 'downtown-storefront-row', asp: [1.9, 1.9], fams: [0, 1, 2, 3, 4], cap: 2 }
    ];
    const used = {};
    const tasks = [];
    for (let m = 0; m < models.length; m++) {
      const md = models[m];
      const list = [];
      for (let i = 0; i < cands.length; i++) {
        const b = cands[i];
        if (used[b.id]) continue;
        if (md.flatHost) { if (b.flatironHost) list.push({ b: b, s: 0 }); continue; }
        if (b.flatironHost) continue;
        if (md.fams.indexOf(b.fam) < 0) continue;
        // both ways round: a model can be set turned a quarter on the footprint
        const e1 = Math.abs(Math.log((b.w / b.h) / md.asp[0])) + Math.abs(Math.log((b.d / b.h) / md.asp[1]));
        const e2 = Math.abs(Math.log((b.d / b.h) / md.asp[0])) + Math.abs(Math.log((b.w / b.h) / md.asp[1]));
        const s = Math.min(e1, e2);
        if (s > 0.85) continue;
        list.push({ b: b, s: s });
      }
      list.sort(function (p, q) { return p.s - q.s; });
      const take = list.slice(0, md.cap).map(function (x) { return x.b; });
      // remember every building a model will cover (set before the map is
      // ready, so the station pick can skip them)
      take.forEach(function (b) { used[b.id] = 1; b.modelHost = md.name; });
      if (take.length) tasks.push({ name: md.name, bs: take, flatHost: !!md.flatHost, big: null });
    }
    for (let i = 0; i < R.modelPlan.length; i++) {
      tasks.push({ name: R.modelPlan[i].name, bs: null, flatHost: false, big: R.modelPlan[i] });
    }
    function onSingleModel(obj, task) {
      smallModelMaps(obj, modelMapSize(obj));
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3(); box.getSize(size);
      if (size.x < 0.01 || size.z < 0.01 || size.y < 0.01) { freeModelSource(obj); return; }
      // the wall box below the roofline: rooftop pieces and overhangs stick
      // out of the bbox, so the footprint fit uses the walls, not the whole box
      const body = new THREE.Box3();
      const yLim = box.max.y - size.y * 0.12;
      const vtmp = new THREE.Vector3();
      obj.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const p = o.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          vtmp.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
          if (vtmp.y <= yLim) body.expandByPoint(vtmp);
        }
      });
      let bsz = size.clone(), bctr = new THREE.Vector3();
      if (!body.isEmpty()) { body.getSize(bsz); body.getCenter(bctr); }
      if (bsz.x < 0.01 || bsz.z < 0.01) { bsz.copy(size); bctr.set(0, 0, 0); }
      // base centre on the origin, then fit each footprint with its own scale
      obj.position.set(-bctr.x, -box.min.y, -bctr.z);
      obj.updateMatrixWorld(true);
      const placements = task.bs.map(function (b) {
        const ob = ringOBB(b.ring);
        if (!ob) return null;
        // the scale is applied in the model's own axes before the turn, so a
        // model whose long side is the other way round is turned a quarter
        let yaw = ob.yaw, w = ob.w, d = ob.d;
        if ((w >= d) !== (bsz.x >= bsz.z)) { yaw += Math.PI / 2; const t0 = w; w = d; d = t0; }
        const dn = b.door && typeof b.door.nx === 'number' ? b.door : null;
        // the model's own door is the middle of its +z face: that face is
        // turned to the street the real doorway opens onto (the +z face of a
        // model placed at yaw points (sin yaw, cos yaw) in the world)
        if (dn && Math.sin(yaw) * dn.nx + Math.cos(yaw) * dn.nz < 0) yaw += Math.PI;
        const baseG = typeof b.ground === 'number' ? b.ground : worldGroundY(b.ox, b.oz);
        const dg = b.door && typeof b.door.dg === 'number' ? b.door.dg : baseG;
        // the foot of the model reaches the lowest ground the prism reaches
        // and its top sits just over the prism roof, so no prism shows through
        const gy = Math.min(dg, baseG);
        const sx = (w * 1.03) / bsz.x, sz = (d * 1.03) / bsz.z;
        // slide the model along its own facade so its own door stands in the
        // real doorway hole; a building whose door is far off the middle of
        // the facade keeps the model centred (the 3 % wider model still covers
        // the prism), instead of leaving the building without its model
        let mx = ob.x, mz = ob.z, t = 0;
        if (dn) {
          const cs = Math.cos(yaw), sn = Math.sin(yaw);
          t = (dn.x - ob.x) * cs - (dn.z - ob.z) * sn;
          if (task.flatHost || Math.abs(t) > w * 0.2) t = 0;
          mx += t * cs; mz -= t * sn;
        }
        // the model's own wall is cut open at the real doorway: a model with no
        // per-building nodes gets its hole cut across the whole model, so no
        // bricks stand in the doorway behind the door panel
        let cuts = null;
        if (dn && dn.gap) {
          const wyx = dn.x - dn.nx * 0.12, wyz = dn.z - dn.nz * 0.12;
          cuts = [{
            node: null, dx: wyx, dz: wyz, nx: dn.nx, nz: dn.nz, tx: dn.nz, tz: -dn.nx,
            tMin: -0.48, tMax: 0.48,
            yMin: (typeof dn.dg === 'number' ? dn.dg : gy) + 0.04,
            yMax: (typeof dn.dg === 'number' ? dn.dg : gy) + 0.04 + 2.2,
            // deep enough to reach a recessed shopfront wall as well as a flat one
            nMin: -1.6, nMax: 0.9
          }];
        }
        return {
          x: mx, y: gy, z: mz, yaw: yaw,
          sx: sx,
          sy: ((baseG + b.h * 1.02) - gy) / size.y,
          sz: sz,
          cuts: cuts
        };
      }).filter(function (p) { return !!p; });
      if (placements.length) {
        // the flatiron model: its tower gives the host building its real walls
        // and its street door, and its plaza is the slab she walks on
        if (task.flatHost && task.bs[0] && task.bs[0].flatironHost) {
          const fcut = flatironHost(task.bs[0], obj, placements[0], size);
          if (fcut) placements[0].cuts = [fcut];
          mapBaseDirty();
        }
        const groups = mergeModelParts(obj, placements);
        addGroupMeshes(R.root, groups, 'nyc-building-model-' + task.name);
        // the real door panel sits proud of the model's 3 % larger facade, so
        // the doorway she walks through is still drawn on the model
        for (let i = 0; i < task.bs.length; i++) {
          const b = task.bs[i];
          if (b.door && !b.flatironHost) {
            b.door.off = 0.12 + 0.015 * (b.door.el || Math.max(b.w, b.d));
          }
        }
      }
      freeModelSource(obj);
    }
    function onBigModel(obj, pl) {
      smallModelMaps(obj, modelMapSize(obj));
      obj.updateMatrixWorld(true);
      pl.cs = Math.cos(pl.yaw); pl.sn = Math.sin(pl.yaw);
      R.modelDecks.push(makeModelDeck(obj, pl));
      addModelBlocks(obj, pl);
      // the minimap cache had the old footprints: redraw it with the model's
      mapBaseDirty();
      const placement = {
        x: pl.x, y: 0, z: pl.z, yaw: pl.yaw,
        sx: 1, sy: 1, sz: 1, drape: pl.streetY, lift: pl.lift,
        cuts: pl.cuts
      };
      const groups = mergeModelParts(obj, [placement]);
      const added = addGroupMeshes(R.root, groups, 'nyc-building-model-' + pl.name);
      R.bigModels.push({
        x: pl.x, z: pl.z, cs: pl.cs, sn: pl.sn, halfW: pl.halfW, halfD: pl.halfD,
        meshes: added, vis: true
      });
      freeModelSource(obj);
      // the station stands on the model's new sidewalk: lift the canopy and
      // steps so the subway entrance sits flush on the model's pavement
      if (pl.name === 'new-york-midtown-avenue' && R.station) {
        const sm = R.root.getObjectByName('nyc-train-station');
        if (sm) {
          const deckY = modelDeckAt(R.station.x, R.station.z);
          if (deckY !== null) {
            const dd = deckY - R.station.y;
            if (Math.abs(dd) < 2.5) { sm.position.y += dd; R.station.y = deckY; }
          }
        }
      }
    }
    const loader = new THREE.GLTFLoader();
    const base = 'models/nyc/';
    let qi = 0;
    function nextTask() {
      if (qi >= tasks.length) {
        // the models are all in place: the lamp pools now sit on their pavement
        buildLampPools(R.root);
        // the model buildings' doors are in the door list now: one more door
        // panel for each of them (the panel mesh was sized before they loaded)
        if (R.ready && R.root) rebuildDoorPanels();
        return;
      }
      if (!R.root) return;
      const task = tasks[qi++];
      const onGltf = function (gltf) {
        if (R.root) {
          const obj = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (obj) {
            if (task.big) onBigModel(obj, task.big);
            else onSingleModel(obj, task);
          }
        }
        setTimeout(nextTask, 90);
      };
      const onErr = function () { setTimeout(nextTask, 90); };
      // the baked file first (runner-baked dedup/simplify/512 px), original as fallback
      loader.load(base + 'baked/' + task.name + '.glb?v=2', onGltf, undefined, function () {
        loader.load(base + task.name + '.glb', onGltf, undefined, onErr);
      });
    }
    nextTask();
  }

  // ---- the physical doors: one instanced animated wood panel per real door ---
  function buildDoorPanels(root) {
    const list = R.doorList;
    if (!list || !list.length || typeof THREE.InstancedMesh !== 'function') return;
    const base = R.doorMat && R.doorMat.map ? R.doorMat.map : null;
    const tex = base ? base.clone() : null;
    if (tex) {
      tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.offset.set(0.1, 0.08);
      tex.repeat.set(0.33, 0.67);
    }
    // the panel is a plank 7 cm thick: from the street and from the room only
    // its front and its back face are ever seen, so the 12-triangle box (4 edge
    // strips nobody looks at) is two quads — the city's 2,375 panels are 9,500
    // triangles instead of 28,500
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0.035, 0.96, 0, 0.035, 0.96, 2.2, 0.035, 0, 2.2, 0.035,
      0, 0, -0.035, 0.96, 0, -0.035, 0.96, 2.2, -0.035, 0, 2.2, -0.035
    ], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([
      0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
      0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1
    ], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([
      0, 0, 1, 0, 1, 1, 0, 1,
      1, 0, 0, 0, 0, 1, 1, 1
    ], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
    geo.computeBoundingSphere();
    const mat = new THREE.MeshLambertMaterial({ map: tex || null, color: tex ? 0xffffff : 0x6a523c });
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.name = 'nyc-door-panels';
    inst.frustumCulled = false;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < list.length; i++) {
      list[i].door.idx = i;
      const d = list[i].door;
      const tx = d.nz, tz = -d.nx;
      const dg = (typeof d.dg === 'number') ? d.dg : worldGroundY(d.x, d.z);
      const off = (typeof d.off === 'number') ? d.off : 0.12;
      dummy.position.set(d.x - d.nx * off - tx * 0.48, dg + 0.04, d.z - d.nz * off - tz * 0.48);
      dummy.rotation.set(0, Math.atan2(d.nx, d.nz), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    R.doorMesh = inst;
    R.doorDummy = dummy;
    R.doorAnim = { idx: -1, angle: 0 };
    root.add(inst);
  }
  // the panels' instance count is fixed when the city is built, and the model
  // buildings add their doors after that: the one instanced panel mesh is built
  // again over the whole door list (every door gets its new index again)
  function rebuildDoorPanels() {
    const root = R.root;
    if (!root || !R.doorList || !R.doorList.length) return;
    const old = root.getObjectByName('nyc-door-panels');
    if (old) {
      root.remove(old);
      if (old.geometry) old.geometry.dispose();
      if (old.material) {
        if (old.material.map && old.material.map !== (R.doorMat && R.doorMat.map)) old.material.map.dispose();
        old.material.dispose();
      }
    }
    R.doorMesh = null; R.doorDummy = null; R.doorAnim = null;
    buildDoorPanels(root);
  }
  function setDoorAngle(idx, angle) {
    const inst = R.doorMesh, dummy = R.doorDummy, list = R.doorList;
    if (!inst || !dummy || !list || idx < 0 || idx >= list.length) return;
    const d = list[idx].door;
    const tx = d.nz, tz = -d.nx;
    const dg = (typeof d.dg === 'number') ? d.dg : worldGroundY(d.x, d.z);
    const off = (typeof d.off === 'number') ? d.off : 0.12;
    dummy.position.set(d.x - d.nx * off - tx * 0.48, dg + 0.04, d.z - d.nz * off - tz * 0.48);
    dummy.rotation.set(0, Math.atan2(d.nx, d.nz) + angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
    inst.instanceMatrix.needsUpdate = true;
  }
  function updateDoor(dt) {
    const inst = R.doorMesh;
    if (!inst || !R.doorList || !R.doorList.length) return;
    let want = -1;
    // inside a room the room's own door stays shut: the doorway hole is
    // covered by the panel, so the street is never on show through the flat.
    // It swings open only in the last metre before the doorway (from inside or
    // from the street), so she still walks out through it.
    const insideDoor = (R.interior && R.interior.bld && R.interior.bld.door) ? R.interior.bld : null;
    const hx = head.position.x, hz = head.position.z;
    let bd = insideDoor ? 1.15 * 1.15 : 2.3 * 2.3;
    for (let i = 0; i < R.doorList.length; i++) {
      const b = R.doorList[i];
      if (b.roomOk === false) continue;
      if (insideDoor && b !== insideDoor) continue;
      const d = b.door, dx = d.x - hx, dz = d.z - hz, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; want = i; }
    }
    const cur = R.doorAnim || (R.doorAnim = { idx: -1, angle: 0 });
    if (want >= 0 && want !== cur.idx) {
      if (cur.idx >= 0 && cur.angle > 0) setDoorAngle(cur.idx, 0);
      cur.idx = want; cur.angle = 0;
      setDoorAngle(cur.idx, 0);
    }
    if (cur.idx < 0) return;
    const target = want >= 0 ? 1.72 : 0;
    if (cur.angle < target) {
      cur.angle = Math.min(target, cur.angle + dt * 7.5);
      setDoorAngle(cur.idx, cur.angle);
    } else if (cur.angle > target) {
      cur.angle = Math.max(target, cur.angle - dt * 7.5);
      setDoorAngle(cur.idx, cur.angle);
      if (cur.angle <= 0 && want < 0) cur.idx = -1;
    }
  }
  // ---- streaming and the physical walk-in / walk-out ---------------------------
  // The room behind the nearest real door is built as she comes near it; she
  // steps through the doorway hole to be inside and steps back out to the
  // street. The room is dropped once she has walked away from the door.
  function updateRoom(dt) {
    const hx = head.position.x, hz = head.position.z;
    if (R.interior) {
      const I = R.interior;
      if (!I.bld) return;
      const p = kitLocal(I, hx, hz);
      // walked out through the doorway onto the street (the doorway is cut at
      // x = shift in the room)
      const osh = (I.kit && typeof I.kit.shift === 'number') ? I.kit.shift : 0;
      if (p.z < -0.14 && Math.abs(p.x - osh) < 0.7) {
        R.interior = null;
        R.bldName = '';
      }
      return;
    }
    // down in the subway (stairs, a station or a train) the city's doorways are
    // overhead: never build or step into a room from down there, or a train
    // passing under a shop's door drags the rider into the shop and off the train
    if (global.RPSubway && global.RPSubway.state) {
      const sq = global.RPSubway.state;
      const fy = head.position.y - EYE;
      if (sq.riding || fy < (worldGroundY(hx, hz) + streetTopAt(hx, hz)) - 0.9) return;
    }
    let bld = null, bd = 8.0 * 8.0;
    for (let i = 0; i < R.doorList.length; i++) {
      const b = R.doorList[i], dx = b.door.x - hx, dz = b.door.z - hz, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; bld = b; }
    }
    if (!bld) {
      if (R.stream && R.stream.bld) {
        const d = R.stream.bld.door;
        if (Math.hypot(d.x - hx, d.z - hz) > 16) { disposeInterior(); R.triedBld = null; }
      }
      return;
    }
    if (R.triedBld !== bld) {
      R.triedBld = bld;
      const kind = roomKindFor(bld), label = roomLabelFor(bld, kind);
      const kit = makePlaceKit(kind, bld, label);
      if (kit) {
        bld.roomOk = true;
        openKit(kit, kind, bld, label);
      } else {
        bld.roomOk = false;
        if (R.stream) disposeInterior();
      }
    }
    const S = R.stream;
    if (S && S.bld === bld) {
      const p = kitLocal(S, hx, hz);
      // stepped through the doorway: she is inside the building now (the
      // doorway sits at x = shift when the room is slid off the door)
      const ish = (S.kit && typeof S.kit.shift === 'number') ? S.kit.shift : 0;
      // stepped through the doorway: past the street wall and inside the room's
      // own rectangle. The old narrow strip (|x - shift| < 0.55) left her in the
      // city's wall collider when she walked in a little off centre, where every
      // step was refused and she was stuck in the doorway
      const rb = S.kit.bounds || { minX: -1e9, maxX: 1e9, maxZ: 1e9 };
      const inRoomNow = p.z > 0.14 &&
        (Math.abs(p.x - ish) < 0.55 ||
          (p.x > rb.minX - 0.3 && p.x < rb.maxX + 0.3 && p.z < rb.maxZ + 0.3));
      if (inRoomNow) {
        R.interior = S;
        R.bldName = bld.name || 'NEW YORK';
        // walked in through the doorway: the shop panel from the street closes
        // so the room HUD (ENTER button, BAG, money) is clear inside
        if (global.RPShops && typeof global.RPShops.close === 'function') { try { global.RPShops.close(); } catch (_) {} }
      }
    }
  }
  function update(dt) {
    if (!R.active || state.activeMode !== 'role-play') return;
    if (global.RPSubway && global.RPSubway.update) global.RPSubway.update(dt, head, state);
    updateRoom(dt);
    updateDoor(dt);
    cullTiles();
    // the two big street rows are whole blocks: when the nearest edge of the
    // block is past the detail cull distance (420 m) its ~90 meshes are not
    // drawn (the fog is already closing over it), so only the block she is in
    // or beside costs draw calls
    for (let bi = 0; bi < R.bigModels.length; bi++) {
      const M = R.bigModels[bi];
      const mdx = head.position.x - M.x, mdz = head.position.z - M.z;
      const mlx = mdx * M.cs - mdz * M.sn, mlz = mdx * M.sn + mdz * M.cs;
      const mox = Math.max(0, Math.abs(mlx) - M.halfW), moz = Math.max(0, Math.abs(mlz) - M.halfD);
      const mlim = (typeof scene !== 'undefined' && scene.fog && scene.fog.far ? scene.fog.far : 420) + 40;
      const mvis = Math.hypot(mox, moz) < mlim;
      if (M.vis !== mvis) {
        M.vis = mvis;
        for (let k = 0; k < M.meshes.length; k++) M.meshes[k].visible = mvis;
      }
    }
    // the sky dome stays centred on her, so the sky is the sky anywhere in the
    // bigger city and never a giant dome sitting off to one side
    if (R.skyMesh && head) { R.skyMesh.position.x = head.position.x; R.skyMesh.position.z = head.position.z; }
    // day length: 24 hours in 24 real minutes (1 real second a minute)
    R.time = ((R.time === undefined ? 10.5 : R.time) + dt * (24 / 1440)) % 24;
    applyTimeOfDay();
    ensurePrompt();
    ensureMap();
    if (document.body && !document.body.classList.contains('rp-map')) document.body.classList.add('rp-map');
    promptAction = nearestPrompt();
    // the single ENTER button: the door prompt at the bottom centre
    if (promptEl) {
      if (promptAction) {
        promptEl.style.display = 'block';
        if (promptBtn) promptBtn.textContent = promptAction.label;
      } else {
        promptEl.style.display = 'none';
      }
    }
    // the GTA-style minimap and, while it is open, the full map (the minimap
    // is covered by the overlay, so it is not drawn at all while the map is up)
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (MM.open) {
      if (now - MM.lastBig > 200) { MM.lastBig = now; drawBigMap(); }
    } else {
      drawMinimap(now);
    }
  }
  function interact() {
    if (!R.active || state.activeMode !== 'role-play' || state.isPaused) return;
    const act = promptAction || nearestPrompt();
    if (act) act.run();
    promptAction = null;
  }
  function reset() {
    disposeInterior();
    if (global.RPSubway && global.RPSubway.reset) { try { global.RPSubway.reset(); } catch (_) {} }
    R.triedBld = null;
    R.doorMesh = null; R.doorDummy = null; R.doorAnim = null;
    R.active = false; R.ready = false;
    R.tiles = [];
    R.lampSpots = []; R.trashSpots = []; R.benchSpots = []; R.treeSpots = [];
    R.land = []; R.water = []; R.buildings = []; R.streets = []; R.doorList = []; R.bridges = []; R.props = [];
    R.modelPlan = []; R.modelDecks = []; R.flatironKey = ''; R.bigModels = [];
    R.stoops = []; R.modelFlat = null;
    R.flat = null; R.cellIn = null; R.terrain = null; R.station = { x: 0, z: 0 };
    R.policeStation = null; R.trapHouses = []; R.school = null;
    R.time = 10.5; R.skyT = -1; R.day = 1;
    R.skyMesh = null; R.skyGeo = null; R.glowMat = null; R.glowMesh = null;
    R.poolMat = null; R.poolMesh = null; R.poolOn = false;
    R._propGrid = null; R._propGridN = -1;
    R.signMat = null; R.nameMat = null; R.sigMat = null; R.waterMat = null; R.waterMesh = null;
    R.hideLand = false;
    R.bldName = '';
    ensurePrompt();
    // the minimap and the full map start again from the new map
    closeBigMap();
    mapBaseDirty();
    MM.wp = null;
    if (document.body) document.body.classList.remove('rp-map');
    if (promptEl) promptEl.style.display = 'none';
    promptAction = null;
  }
  function bridgeAt(x, z) {
    const list = R.bridges;
    if (!list || !list.length) return null;
    for (let i = 0; i < list.length; i++) {
      const br = list[i];
      const dx = br.bx - br.ax, dz = br.bz - br.az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-6) continue;
      const t = ((x - br.ax) * dx + (z - br.az) * dz) / l2;
      if (t < 0 || t > 1) continue;
      const px = br.ax + dx * t, pz = br.az + dz * t;
      const off = Math.hypot(x - px, z - pz);
      if (off <= br.w / 2) {
        // the deck hump sampled at the same vertices the road ribbon is drawn
        // on, straight between them: the deck she walks on is exactly the deck
        // she sees, never above or below it between two samples
        const n = br.n || 1, lift = br.lift || 0;
        const f = Math.min(n - 1e-6, Math.max(0, t * n));
        const k0 = Math.floor(f), kf = f - k0;
        const h0 = lerp(br.yA, br.yB, k0 / n) + Math.sin(Math.PI * k0 / n) * lift;
        const h1 = lerp(br.yA, br.yB, (k0 + 1) / n) + Math.sin(Math.PI * (k0 + 1) / n) * lift;
        const ys = lerp(h0, h1, kf);
        // the flat asphalt slab laid over the deck is what she stands on
        return ys + BRIDGE_TOP;
      }
    }
    return null;
  }
  // true when (x, z) lies on a bridge deck (or within pad metres of its edge)
  function onBridge(x, z, pad) {
    const list = R.bridges;
    if (!list || !list.length) return false;
    const p = pad || 0;
    for (let i = 0; i < list.length; i++) {
      const br = list[i];
      const dx = br.bx - br.ax, dz = br.bz - br.az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - br.ax) * dx + (z - br.az) * dz) / l2));
      const px = br.ax + dx * t, pz = br.az + dz * t;
      if (Math.hypot(x - px, z - pz) <= br.w / 2 + p) return true;
    }
    return false;
  }
  // the street / sidewalk surface height above the hill ground (so her feet
  // stand ON the pavement, never sunk in it)
  function streetTopAt(x, z) {
    // the highest real street surface at this point: where one street's
    // sidewalk crosses another street's road, or two roads meet at a junction,
    // the surface she actually stands on is the highest of them (never the
    // nearest one), so her feet never sink into the top ribbon
    const list = R.streets;
    let top = 0;
    for (let i = 0; i < list.length; i++) {
      const st = list[i], pts = st.pts;
      let bd = 1e9;
      for (let k = 1; k < pts.length; k++) {
        const ax = pts[k - 1][0], az = pts[k - 1][1], bx = pts[k][0], bz = pts[k][1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
        const px = ax + dx * t, pz = az + dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < bd) bd = d;
      }
      if (bd >= st.w / 2 + SW) continue;
      let h;
      if (bd <= st.w / 2) {
        h = 0.04 + roadProfileH(bd / (st.w / 2));
      } else {
        // the sidewalk ribbon exactly as it is drawn at this lateral offset:
        // the same profile and the same 2 cm lift as the sidewalk mesh, so
        // she stands flat on the concrete slab and down its outer bevel
        h = 0.02 + walkProfileH(bd / (st.w + SW * 2), st);
      }
      if (h > top) top = h;
    }
    return top;
  }
  // the sidewalk ribbon's own profile at lateral lat = distance / full width
  // (0 = the road centre, 0.5 = the outer edge): the road edge at 2 cm, the
  // kerb rising 14 cm at the road edge, the slab easing 16 -> 12 cm, and the
  // outer 17 cm bevel down to below the kerb — the exact profile the
  // sidewalk mesh is drawn with, so the walk height and the drawn concrete
  // are the same surface
  function walkProfileH(lat, st) {
    const Wtot = st.w + SW * 2;
    const rr = st.w / (2 * Wtot);
    const l = Math.min(0.5, Math.abs(lat));
    if (l <= rr) return 0.02;
    if (l <= rr + 0.015) return lerp(0.02, 0.16, (l - rr) / 0.015);
    if (l <= 0.46) return lerp(0.16, 0.12, (l - rr - 0.015) / Math.max(1e-6, 0.46 - rr - 0.015));
    return lerp(0.12, -0.06, (l - 0.46) / 0.04);
  }
  // the road crown the asphalt ribbon actually draws: 8 cm at the centre,
  // 6 cm at 84% of the half width, 2 cm at the kerb (relative to its base)
  function roadProfileH(lat) {
    const t = Math.min(1, Math.abs(lat));
    return t <= 0.84 ? lerp(0.08, 0.06, t / 0.84) : lerp(0.06, 0.02, (t - 0.84) / 0.16);
  }
  // subdivide a street line wherever the real ground under it is not straight:
  // flat stretches stay one segment, a slope or a bridge gets a sample every
  // 8 m (the elevation data is gentle: 8 m is a centimetre of error), so the
  // road, sidewalk and paint ribbons always lie on the ground she stands on
  // and never sink into the hills or hang over the shore
  function followGround(pts) {
    if (!pts || pts.length < 2) return pts || [];
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      const n = Math.max(1, Math.ceil(l / 10.0));
      let straight = inLand(a[0], a[1]) && inLand(b[0], b[1]);
      if (straight && n > 1) {
        const ya = worldGroundY(a[0], a[1]), yb = worldGroundY(b[0], b[1]);
        for (let k = 1; k < n; k++) {
          const t = k / n;
          const x = a[0] + dx * t, z = a[1] + dz * t;
          if (!inLand(x, z)) { straight = false; break; }
          const y = worldGroundY(x, z);
          if (Math.abs(y - (ya + (yb - ya) * t)) > 0.02) { straight = false; break; }
        }
      } else if (n > 1) {
        straight = false;
      }
      if (straight) { out.push(b); continue; }
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        out.push([a[0] + dx * t, a[1] + dz * t]);
      }
    }
    return out;
  }
  // whether a point sits inside another street's carriageway (a junction)
  let roadGrid = null, roadGridRef = null;
  const RG = 16;
  function roadCellKey(cx, cz) { return cx * 100003 + cz; }
  // a coarse grid over the street carriageways, so the junction test only looks
  // at the streets nearby (it is called tens of thousands of times while the
  // sidewalks and paint runs are cut)
  function ensureRoadGrid() {
    if (roadGrid && roadGridRef === R.streets) return;
    roadGridRef = R.streets;
    roadGrid = new Map();
    const list = R.streets;
    for (let i = 0; i < list.length; i++) {
      const st = list[i], pts = st.pts;
      const lim = st.w / 2 - 0.45;
      if (lim < 0.6) continue;
      for (let k = 1; k < pts.length; k++) {
        const ax = pts[k - 1][0], az = pts[k - 1][1], bx = pts[k][0], bz = pts[k][1];
        const x0 = Math.min(ax, bx) - lim, x1 = Math.max(ax, bx) + lim;
        const z0 = Math.min(az, bz) - lim, z1 = Math.max(az, bz) + lim;
        for (let cx = Math.floor(x0 / RG); cx <= Math.floor(x1 / RG); cx++) {
          for (let cz = Math.floor(z0 / RG); cz <= Math.floor(z1 / RG); cz++) {
            const kk = roadCellKey(cx, cz);
            let cell = roadGrid.get(kk);
            if (!cell) { cell = []; roadGrid.set(kk, cell); }
            cell.push(i, ax, az, bx, bz);
          }
        }
      }
    }
  }
  function onOtherRoad(x, z, selfIdx) {
    ensureRoadGrid();
    const cell = roadGrid.get(roadCellKey(Math.floor(x / RG), Math.floor(z / RG)));
    if (!cell) return false;
    const list = R.streets;
    for (let c = 0; c < cell.length; c += 5) {
      if (cell[c] === selfIdx) continue;
      const st = list[cell[c]];
      const lim = st.w / 2 - 0.45;
      if (lim < 0.6) continue;
      const ax = cell[c + 1], az = cell[c + 2], bx = cell[c + 3], bz = cell[c + 4];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      if (l2 < 1e-6) continue;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const px = ax + dx * t, pz = az + dz * t;
      if (Math.hypot(x - px, z - pz) < lim) return true;
    }
    return false;
  }
  // the whole sidewalk band round the centreline has to be clear of every other
  // street's carriageway, not just the centreline: on the near-parallel ramps
  // (125 St and the RFK entrance ramps) a raised kerb strip was otherwise laid
  // straight across the neighbouring road's asphalt
  function roadFreeAt(x, z, ux, uz, w, selfIdx) {
    if (onOtherRoad(x, z, selfIdx)) return false;
    const nx = uz, nz = -ux;
    const o1 = w / 2 + 0.15, o2 = w / 2 + SW - 0.15;
    for (let s = -1; s <= 1; s += 2) {
      if (onOtherRoad(x + nx * o1 * s, z + nz * o1 * s, selfIdx)) return false;
      if (onOtherRoad(x + nx * o2 * s, z + nz * o2 * s, selfIdx)) return false;
    }
    return true;
  }
  // the street's own runs outside every junction: a polyline is cut where it
  // enters another street's road, so its sidewalk and paint stop at the corner
  function freeRuns(pts, selfIdx, w) {
    const out = [];
    let cur = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      const ux = dx / l, uz = dz / l;
      const n = Math.max(1, Math.ceil(l / 1.5));
      let prevFree = roadFreeAt(a[0], a[1], ux, uz, w, selfIdx);
      let prevPt = a;
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const p = [a[0] + dx * t, a[1] + dz * t];
        const isFree = roadFreeAt(p[0], p[1], ux, uz, w, selfIdx);
        if (isFree !== prevFree) {
          // a run ends (or starts) exactly on the boundary between the two
          // samples: the 1.5 m step would otherwise leave the kerb stopping up
          // to a sample short of the crossing road, a wedge of bare ground
          // against the asphalt
          let lo = prevPt, hi = p;
          for (let it = 0; it < 7; it++) {
            const mx = (lo[0] + hi[0]) / 2, mz = (lo[1] + hi[1]) / 2;
            const fm = roadFreeAt(mx, mz, ux, uz, w, selfIdx);
            if (fm === prevFree) lo = [mx, mz]; else hi = [mx, mz];
          }
          const bnd = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
          if (prevFree) {
            if (cur) cur.push(bnd);
            cur = null;
          } else {
            cur = [bnd];
            out.push(cur);
          }
        }
        if (isFree) {
          if (!cur) { cur = [prevPt]; out.push(cur); }
          cur.push(p);
        } else {
          cur = null;
        }
        prevFree = isFree;
        prevPt = p;
      }
    }
    const runs = [];
    for (let i = 0; i < out.length; i++) {
      const r = straightRun(out[i]);
      if (r.length >= 2) runs.push(r);
    }
    return runs;
  }
  // the junction test samples a street every 1.5 m; once a run is cut, every
  // sample that lies on a straight, flat stretch is dropped again, so a sidewalk
  // is built on the same ~10 m vertices as its road instead of 1.5 m ones (that
  // sampling was 43,000 kerb segments and 600,000 triangles for 56 km of street)
  function straightRun(pts) {
    if (!pts || pts.length < 3) return pts || [];
    const out = [pts[0]];
    let last = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], nx = pts[i + 1];
      const ax = p[0] - last[0], az = p[1] - last[1];
      const bx = nx[0] - p[0], bz = nx[1] - p[1];
      const ex = nx[0] - last[0], ez = nx[1] - last[1];
      const le = Math.hypot(ex, ez);
      if (le < 1e-4) continue;
      // the sideways bend off the straight chord last -> nx (m) and the extra length
      const dev = Math.abs(ax * ez - az * ex) / le;
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      if (dev > 0.05 || la + lb - le > 0.04) { out.push(p); last = p; continue; }
      // and only where the ground under it is flat too (the ribbon follows the hills)
      const yl = worldGroundY(last[0], last[1]), yp = worldGroundY(p[0], p[1]), yn = worldGroundY(nx[0], nx[1]);
      if (Math.abs(yp - (yl + (yn - yl) * (la / (la + lb)))) > 0.02) { out.push(p); last = p; }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  // props are bucketed into a coarse 16 m grid once, so a step only tests the
  // handful of things standing in its own cell and its neighbours instead of
  // the whole city's street furniture every frame
  const PROP_CELL = 16;
  function propGrid() {
    const list = R.props;
    if (!list) return null;
    if (R._propGrid && R._propGridN === list.length) return R._propGrid;
    const g = new Map();
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const rad = p.r !== undefined ? p.r : Math.hypot(p.hw, p.hd);
      const x0 = Math.floor((p.x - rad) / PROP_CELL), x1 = Math.floor((p.x + rad) / PROP_CELL);
      const z0 = Math.floor((p.z - rad) / PROP_CELL), z1 = Math.floor((p.z + rad) / PROP_CELL);
      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          const k = gx + ',' + gz;
          let a = g.get(k);
          if (!a) { a = []; g.set(k, a); }
          a.push(p);
        }
      }
    }
    R._propGrid = g;
    R._propGridN = list.length;
    return g;
  }
  function propBlocked(x, z, rr) {
    const list = R.props;
    if (!list || !list.length) return false;
    const g = propGrid();
    const gx = Math.floor(x / PROP_CELL), gz = Math.floor(z / PROP_CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const a = g.get((gx + dx) + ',' + (gz + dz));
        if (!a) continue;
        for (let i = 0; i < a.length; i++) {
          const p = a[i];
          const ddx = x - p.x, ddz = z - p.z;
          if (p.r !== undefined) {
            const rr2 = p.r + rr;
            if (ddx * ddx + ddz * ddz < rr2 * rr2) return true;
          } else {
            const cs = Math.cos(p.yaw), sn = Math.sin(p.yaw);
            const lx = ddx * cs - ddz * sn, lz = ddx * sn + ddz * cs;
            if (Math.abs(lx) < p.hw + rr && Math.abs(lz) < p.hd + rr) return true;
          }
        }
      }
    }
    return false;
  }
  // the model row house's own stoop: a 1D profile of the real step tops from
  // the door down to the sidewalk, so she climbs the model's steps to the
  // raised door instead of a wall of collision
  function stoopY(x, z) {
    const list = R.stoops;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const dx = x - s.x, dz = z - s.z;
      const out = dx * s.nx + dz * s.nz;
      if (out < -0.3 || out > s.sMax) continue;
      const lat = dx * s.tx + dz * s.tz - s.tc;
      if (lat < -s.halfT || lat > s.halfT) continue;
      const f = (out < 0 ? 0 : out) / s.cell;
      const k = Math.floor(f), kf = f - k;
      const p = s.prof, n = p.length;
      const y0 = p[k < n ? k : n - 1], y1 = p[k + 1 < n ? k + 1 : n - 1];
      return y0 + (y1 - y0) * kf;
    }
    return null;
  }
  function supportY(x, z, feetY) {
    if (!R.active) return null;
    if (state.activeMode !== 'role-play') return null;
    if (R.interior) return interiorFloor(x, z, feetY);
    if (global.RPSubway && global.RPSubway.supportY) {
      const sy = global.RPSubway.supportY(x, z, feetY);
      if (sy !== null && sy !== undefined) return sy;
    }
    const stp = stoopY(x, z);
    if (stp !== null) return stp;
    const deckY = modelDeckAt(x, z);
    if (deckY !== null) {
      // the model's own pavement, or the city street under it when that is the
      // higher surface: she walks on whichever floor is drawn on top, never
      // sunk into it
      return Math.max(deckY, worldGroundY(x, z) + streetTopAt(x, z));
    }
    // the flatiron model's plaza: a flat slab the model carries under its tower
    if (R.modelFlat) {
      const F = R.modelFlat;
      const dx = x - F.x, dz = z - F.z;
      const lx = dx * F.cs - dz * F.sn, lz = dx * F.sn + dz * F.cs;
      if (Math.abs(lx) / F.hx + Math.abs(lz) / F.hz <= 1.03) return F.y;
    }
    const br = bridgeAt(x, z);
    if (br !== null) return br;
    return worldGroundY(x, z) + streetTopAt(x, z);
  }
  function blocksAt(x, z, feetY, radius) {
    if (!R.active || state.activeMode !== 'role-play') return false;
    if (!R.interior && global.RPSubway && global.RPSubway.blocksAt) {
      if (global.RPSubway.blocksAt(x, z, feetY, radius)) return true;
      // underground in the subway: only the subway's own walls and trains
      // stop her, never the city's above-ground building footprints overhead
      if (global.RPSubway.inSubway && global.RPSubway.inSubway(x, z, feetY)) return false;
    }
    const r = radius || 0.42;
    const rr = r * 0.5;
    if (R.interior) return insideHitObstacle(x, z, rr, feetY);
    if (propBlocked(x, z, rr)) return true;
    // a steep hill or bank rising above the feet is a cliff to walk around,
    // never something to phase through; the hills themselves can be walked up
    // (only a real cliff stops her, so the buildings on the hills are reachable)
    const sup = supportY(x, z);
    if (sup !== null && sup > (feetY || 0) + 1.05) return true;
    if (bridgeAt(x, z) !== null) return insideObstacle(x, z, r);
    if (!inLand(x, z)) return true;
    // her body is wider than a point: no part of it may hang over the water
    const br = r * 0.85;
    for (let a = 0; a < 4; a++) {
      const px = x + Math.cos(a * Math.PI * 0.5) * br, pz = z + Math.sin(a * Math.PI * 0.5) * br;
      if (!inLand(px, pz)) return true;
    }
    return insideObstacle(x, z, r);
  }

  // a spot near (x, z) she can really stand on and walk away from: comes back
  // empty-handed only when the whole area is water or walls
  function clearSpot(x, z) {
    if (!R.active) return null;
    const y0 = standSpot(x, z);
    if (y0 !== null) return { x: x, z: z, y: y0 };
    for (let r = 0.6; r <= 14; r += 0.6) {
      const steps = Math.max(8, Math.round(r * 4));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
        const y = standSpot(nx, nz);
        if (y !== null) return { x: nx, z: nz, y: y };
      }
    }
    // last chance: any spot that is not blocked, even on the carriageway
    for (let r = 0.5; r <= 10; r += 0.5) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
        const y = worldGroundY(nx, nz) + streetTopAt(nx, nz);
        if (!blocksAt(nx, nz, y, 0.42)) return { x: nx, z: nz, y: y };
      }
    }
    return null;
  }
  // a way out when she is somehow standing inside a collider: put her on the
  // nearest spot she can walk from (or the room's own spawn inside a room)
  function unstick() {
    if (!R.active || !head) return false;
    if (R.interior) {
      const I = R.interior;
      const sp = I.kit.spawn || { x: 0, z: 1 };
      const w = kitWorld(I, sp.x, sp.z);
      head.position.set(w.x, I.oy + EYE, w.z);
      state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
      return true;
    }
    const spot = clearSpot(head.position.x, head.position.z);
    if (!spot) return false;
    head.position.set(spot.x, spot.y + EYE, spot.z);
    state.velX = 0; state.velZ = 0; state.velY = 0; state.grounded = true;
    return true;
  }

  global.NYCRolePlay = {
    build: build, reset: reset, update: update, interact: interact,
    restore: restore,
    clearSpot: clearSpot, unstick: unstick,
    onBridge: onBridge,
    enterHospital: enterHospital, hospitalAt: hospitalAt, isHospital: isHospital,
    active: function () { return R.active; },
    supportY: supportY, blocksAt: blocksAt,
    ceilingAbove: function (x, z, feetY) {
      let best = interiorCeilingY(x, z, feetY);
      if (global.RPSubway && global.RPSubway.ceilingAbove) {
        const sy = global.RPSubway.ceilingAbove(x, z, feetY);
        if (sy !== null && sy !== undefined && (best === null || sy < best)) best = sy;
      }
      return best;
    },
    // shared real-coordinate helpers + geometry builders for the subway module
    Build: Build, geos: geos, rgb: rgb, NumBuf: NumBuf,
    gx: GX, gz: GZ, edge: EDGE, base: BASE,
    groundY: worldGroundY,
    surfaceY: function (x, z) { return worldGroundY(x, z) + streetTopAt(x, z); },
    inLand: inLand,
    state: R,
    nearestStreetName: function (x, z) { const ns = R.nearestStreet ? R.nearestStreet(x, z) : null; return ns ? ns.name : ''; },
    // the dispatch alert on the map: a two-block red glow where a shot went off
    dispatchGlow: function (x, z, ms) { MAP_GLOW.x = x; MAP_GLOW.z = z; MAP_GLOW.until = Date.now() + (ms || 8000); },
    landName: function (x, z) { return landNameAt(x, z); },
    mapOpen: function () { return !!MM.open; },
    mapState: function () {
      return { open: MM.open, zoom: MM.zoom, cx: MM.cx, cz: MM.cz, waypoint: MM.wp };
    }
  };
})(window);
