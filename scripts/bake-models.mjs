// Bake the approved New York building GLBs into game-ready files:
// dedup + prune + weld, simplify the meshes and shrink every texture to 512 px.
// Runs on a build machine (GitHub Actions), never on the phone.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const SRC = 'public/models/nyc';
const OUT = path.join(SRC, 'baked');
fs.mkdirSync(OUT, { recursive: true });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.glb'));

for (const file of files) {
  const inPath = path.join(SRC, file);
  const doc = await io.read(inPath);
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.002 }),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [512, 512], quality: 78 }),
    prune()
  );
  const outPath = path.join(OUT, file);
  await io.write(outPath, doc);
  const before = fs.statSync(inPath).size;
  const after = fs.statSync(outPath).size;
  console.log(`${file}: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
}
