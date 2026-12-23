// Poly Haven（CC0）の小物を軽くする：いらない部品を消し、三角形を減らし、テクスチャを512に、meshopt圧縮
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, meshopt, flatten, join, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const [, , input, output, maxTris, keep] = process.argv;
const doc = await io.read(input);
const root = doc.getRoot();
if (keep) { const re = new RegExp(keep); for (const n of root.listNodes()) if (!re.test(n.getName())) n.dispose(); }
const scene = root.listScenes()[0];
for (const n of root.listNodes()) if (!n.getParentNode() && !scene.listChildren().includes(n)) scene.addChild(n);
await doc.transform(prune());
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
  const idx = new Uint32Array(p.getIndices().getArray()), pos = new Float32Array(p.getAttribute('POSITION').getArray());
  const tris = idx.length / 3; if (tris <= +maxTris) continue;
  const target = Math.floor(+maxTris) * 3;
  let [res] = MeshoptSimplifier.simplify(idx, pos, 3, target, 0.02, []);
  if (res.length > target * 1.5) [res] = [MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target, 0.05)[0]];
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(res).setBuffer(root.listBuffers()[0]));
  compactPrimitive(p);
}
for (const t of root.listTextures()) {
  const file = input.replace(/[^/]+$/, '') + t.getURI();
  const png = file.replace(/\.jpg$/, '_512.png');
  if (fs.existsSync(png)) t.setImage(fs.readFileSync(png)).setMimeType('image/png').setURI(t.getURI().split('/').pop().replace(/\.jpg$/, '.png'));
  else t.setImage(fs.readFileSync(file.replace(/\.jpg$/, '_512.jpg'))).setMimeType('image/jpeg').setURI(t.getURI().split('/').pop());
}
for (const m of root.listMaterials()) if (m.getAlphaMode() === 'BLEND' && /grass/.test(m.getName())) m.setAlphaMode('MASK').setAlphaCutoff(0.4);
await doc.transform(dedup(), prune(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(output, doc);
let tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
console.log(output.split('/').pop(), fs.statSync(output).size, 'tris', tris);
