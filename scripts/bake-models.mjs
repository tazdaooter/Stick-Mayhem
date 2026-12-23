// Bake the approved New York building GLBs into game-ready files:
// dedup + prune + flatten + weld, simplify the meshes and shrink every texture
// to 512 px (JPEG, or PNG when the texture needs its alpha channel).
// Runs on a build machine (GitHub Actions), never on the phone.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, flatten, weld, simplify, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const SRC = 'public/models/nyc';
const OUT = path.join(SRC, 'baked');
fs.mkdirSync(OUT, { recursive: true });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.glb'));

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

for (const file of files) {
  const inPath = path.join(SRC, file);
  const doc = await io.read(inPath);
  const before = stats(doc);
  await doc.transform(
    dedup(),
    prune(),
    flatten(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.005 }),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [512, 512], quality: 78 }),
    prune()
  );
  // textures that carry an alpha channel are skipped by the JPEG pass above
  // (base colour with alpha mode MASK/BLEND): shrink them to a 512 PNG instead
  for (const tex of doc.getRoot().listTextures()) {
    if (tex.getMimeType() === 'image/jpeg') continue;
    const img = tex.getImage();
    if (!img || !img.length) continue;
    const out = await sharp(Buffer.from(img))
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
    tex.setImage(new Uint8Array(out)).setMimeType('image/png');
  }
  const outPath = path.join(OUT, file);
  await io.write(outPath, doc);
  const after = stats(doc);
  const inMb = fs.statSync(inPath).size / 1048576;
  const outMb = fs.statSync(outPath).size / 1048576;
  console.log(`${file}: ${inMb.toFixed(1)} MB -> ${outMb.toFixed(1)} MB | ` +
    `ext[${before.ext}] meshes ${before.meshes}->${after.meshes} prims ${before.prims}->${after.prims} ` +
    `verts ${before.verts}->${after.verts} tris ${before.tris}->${after.tris} tex ${before.tex}->${after.tex}`);
}
