// Bake the approved New York building GLBs and the street furniture GLTFs into
// game-ready files: dedup + prune + flatten + weld, simplify the meshes and
// shrink every texture to 512 px (JPEG, or PNG when the texture needs its
// alpha channel). Runs on a build machine (GitHub Actions), never on the phone.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, flatten, weld, simplify, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

function stats(doc) {
  const root = doc.getRoot();
  let prims = 0, verts = 0, tris = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      prims++;
      const pos = prim.getAttribute('POSITION');
      if (pos) verts += pos.getCount();
      const ind = prim.getIndices();
      if (ind) tris += ind.getCount() / 3;
    }
  }
  return {
    ext: root.listExtensionsUsed().map((e) => e.extensionName).join(',') || 'none',
    meshes: root.listMeshes().length,
    prims, verts: Math.round(verts), tris: Math.round(tris),
    tex: root.listTextures().length
  };
}

function dirSize(p) {
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.size;
  let n = 0;
  for (const f of fs.readdirSync(p)) n += dirSize(path.join(p, f));
  return n;
}

async function bake(inPath, outPath, ratio, label, size, quality) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const doc = await io.read(inPath);
  const before = stats(doc);
  await doc.transform(
    dedup(),
    prune(),
    flatten(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.005 }),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [size, size], quality }),
    prune()
  );
  // textures that carry an alpha channel are skipped by the JPEG pass above
  // (base colour with alpha mode MASK/BLEND): shrink them to a PNG instead
  for (const tex of doc.getRoot().listTextures()) {
    if (tex.getMimeType() === 'image/jpeg') continue;
    const img = tex.getImage();
    if (!img || !img.length) continue;
    const out = await sharp(Buffer.from(img))
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
    tex.setImage(new Uint8Array(out)).setMimeType('image/png');
  }
  await io.write(outPath, doc);
  const after = stats(doc);
  const inKb = dirSize(path.dirname(inPath)) / 1024;
  const outKb = fs.statSync(outPath).size / 1024;
  console.log(`${label}: ${inKb.toFixed(0)} KB -> ${outKb.toFixed(0)} KB | ` +
    `ext[${before.ext}] meshes ${before.meshes}->${after.meshes} prims ${before.prims}->${after.prims} ` +
    `verts ${before.verts}->${after.verts} tris ${before.tris}->${after.tris} tex ${before.tex}->${after.tex}`);
}

// 1. the approved New York building GLBs: public/models/nyc/<name>.glb
// (they stand 100 m tall right in front of the player, so their walls keep
// 1024 px maps while the street furniture drops to 512; the meshes keep a
// quarter of their triangles — the row models are the biggest chunk of the
// Role Play frame, the midtown street row alone was 424k triangles)
const NYC = 'public/models/nyc';
for (const file of fs.readdirSync(NYC).filter((f) => f.endsWith('.glb'))) {
  await bake(path.join(NYC, file), path.join(NYC, 'baked', file), 0.25, file, 1024, 82);
}

// 2. the approved street furniture GLTFs: public/assets/city-lights/models/<dir>/<dir>_1k.gltf
// (1K textures + full meshes are too heavy to decode on the phone several times).
// The furniture is small on screen, so it is cut to 12 % of its triangles: a
// street lamp was 18,453 tris (10 of them 184,000 — the most drawn geometry in
// the Role Play frame), now ~3,700; a trash can 8,632, now ~1,700.
const STREET = 'public/assets/city-lights/models';
for (const d of fs.readdirSync(STREET, { withFileTypes: true })) {
  if (!d.isDirectory() || d.name === 'baked') continue;
  const gltf = path.join(STREET, d.name, d.name + '_1k.gltf');
  if (!fs.existsSync(gltf)) continue;
  await bake(gltf, path.join(STREET, 'baked', d.name + '.glb'), 0.12, 'street/' + d.name + '.gltf', 512, 78);
}
