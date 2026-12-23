// Poly Haven（CC0）の木を、スマホでも動く軽さにする
// 葉：1枚ずつ（つながった三角形のかたまり）に分け、一部だけ残して大きくする
// 枝・幹：meshoptimizer で減らす
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS as KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify, weld, prune, dedup, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { quantize, meshopt } from '@gltf-transform/functions';
import fs from 'node:fs';
const [, , input, output, keepRatio, grow, simpRatio, leafRatio] = process.argv;
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': (await import('meshoptimizer')).MeshoptDecoder });
const doc = await io.read(input);
await MeshoptSimplifier.ready;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const mname = prim.getMaterial().getName();
  if (!/leaves/.test(mname)) continue;
  const idx = prim.getIndices().getArray(); const pos = prim.getAttribute('POSITION').getArray();
  const n = pos.length / 3; const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]), b = find(idx[t + 1]), c = find(idx[t + 2]); par[b] = a; par[find(c)] = a; }
  const keep = new Map(); // root -> keep?
  const out = [];
  for (let t = 0; t < idx.length; t += 3) {
    const r = find(idx[t]);
    if (!keep.has(r)) keep.set(r, rnd() < +keepRatio);
    if (keep.get(r)) out.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  // 残した葉を中心から拡大
  const sum = new Map();
  for (const v of new Set(out)) { const r = find(v); const s = sum.get(r) || [0, 0, 0, 0]; s[0] += pos[v * 3]; s[1] += pos[v * 3 + 1]; s[2] += pos[v * 3 + 2]; s[3]++; sum.set(r, s); }
  const np = pos.slice();
  for (const v of new Set(out)) { const s = sum.get(find(v)); for (let k = 0; k < 3; k++) { const c = s[k] / s[3]; np[v * 3 + k] = c + (pos[v * 3 + k] - c) * +grow; } }
  prim.getAttribute('POSITION').setArray(np);
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(out)).setBuffer(doc.getRoot().listBuffers()[0]));
  console.log('leaves', keep.size, 'groups ->', out.length / 3, 'tris');
}
await doc.transform(prune());
// 葉以外を減らす（葉のmeshは別primitiveなので、simplifyは全体にかかるが葉は小さな塊なので崩れにくい）
// 葉以外（枝・幹）だけ減らす
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const leaf = /leaves/.test(prim.getMaterial().getName());
  const idx = new Uint32Array(prim.getIndices().getArray()); const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
  const target = Math.floor(idx.length * +(leaf ? leafRatio : simpRatio) / 3) * 3;
  const [res] = leaf ? MeshoptSimplifier.simplify(idx, pos, 3, target, 0.02, []) : MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target, 0.05);
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(res).setBuffer(doc.getRoot().listBuffers()[0]));
}
await doc.transform(prune(), dedup());
// 使っていない頂点を消す
const { compactPrimitive } = await import('@gltf-transform/functions');
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) compactPrimitive(prim);
await doc.transform(prune());
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) console.log(p.getMaterial().getName(), p.getIndices().getCount() / 3);
// テクスチャを512に
for (const t of doc.getRoot().listTextures()) {
  const uri = t.getURI(); const file = input.replace(/[^/]+$/, '') + uri;
  const small = file.replace(/\.jpg$/, '_512.jpg');
  if (!fs.existsSync(small)) throw new Error('need ' + small);
  t.setImage(fs.readFileSync(small)).setMimeType('image/jpeg').setURI(uri.split('/').pop());
}
await MeshoptEncoder.ready;
await doc.transform(quantize(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(output, doc);
console.log(output, fs.statSync(output).size);
