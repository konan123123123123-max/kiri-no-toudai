// Microsoft Rocketbox（MIT）の人物をWeb用に変換する
// FBX→glb の変換には FBX2glTF（npm の fbx2gltf）を使う。TGA は先に PNG に変換しておく。
// node rocketbox.mjs <Assetsフォルダ> <出力フォルダ>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, meshopt, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const [, , A, OUT] = process.argv;
const FBX = process.env.FBX2GLTF;
const TMP = '/tmp/rb/conv';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const CHARS = (process.env.CHARS || '').split(',').filter(Boolean);
const TEX = +(process.env.TEX || 512);
const img = async (f, size, png) => {
  const s = sharp(f).resize(size, size);
  return png ? s.png({ compressionLevel: 9, palette: true }).toBuffer() : s.removeAlpha().jpeg({ quality: 80 }).toBuffer();
};
function conv(fbx, name) {
  execFileSync(FBX, ['-b', '-i', fbx, '-o', path.join(TMP, name)], { stdio: 'ignore' });
  return path.join(TMP, name + '.glb');
}
for (const c of CHARS) {
  const [grp, n] = c.split('/');
  const dir = path.join(A, 'Avatars', grp, n);
  const doc = await io.read(conv(path.join(dir, 'Export', n + '.fbx'), n));
  const root = doc.getRoot();
  const tdir = path.join(dir, 'Textures');
  const tx = fs.readdirSync(tdir);
  const find = (re) => tx.find((f) => re.test(f));
  for (const a of root.listAnimations()) a.dispose();
  for (const m of root.listMaterials()) {
    const nm = m.getName();
    const part = /_head$/.test(nm) ? 'head' : /_opacity$/.test(nm) ? 'opacity' : 'body';
    const cf = find(new RegExp(`_${part}_color\\.png$`));
    for (const t of [m.getBaseColorTexture(), m.getNormalTexture(), m.getMetallicRoughnessTexture()]) if (t) t.dispose();
    m.setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.85).setEmissiveFactor([0, 0, 0]);
    if (cf) {
      const png = part === 'opacity';
      const t = doc.createTexture(`${n}_${part}`).setImage(await img(path.join(tdir, cf), part === 'opacity' ? TEX / 2 : TEX, png)).setMimeType(png ? 'image/png' : 'image/jpeg');
      m.setBaseColorTexture(t);
      if (png) m.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
      else m.setAlphaMode('OPAQUE');
    }
    if (part === 'body' && process.env.NORMAL) {
      const nf = find(/_body_normal\.png$/);
      if (nf) m.setNormalTexture(doc.createTexture(n + '_bn').setImage(await img(path.join(tdir, nf), TEX / 2)).setMimeType('image/jpeg'));
    }
  }
  await doc.transform(prune(), dedup(), quantize(), meshopt({ encoder: MeshoptEncoder }));
  const out = path.join(OUT, n.toLowerCase() + '.glb');
  await io.write(out, doc);
  console.log(n, fs.statSync(out).size);
}
// 動き：性別ごとに1ファイルへまとめる
const ANIMS = JSON.parse(process.env.ANIMS || '{}');
for (const [sex, list] of Object.entries(ANIMS)) {
  let base = null;
  for (const [nm, file] of Object.entries(list)) {
    const d = await io.read(conv(path.join(A, 'Animations', file), sex + '_' + nm));
    const an = d.getRoot().listAnimations()[0]; an.setName(nm);
    if (!base) { base = d; continue; }
    // 骨の名前でつなぎなおして base に移す
    const nodes = Object.fromEntries(base.getRoot().listNodes().map((x) => [x.getName(), x]));
    const na = base.createAnimation(nm);
    const acc = (a) => base.createAccessor().setType(a.getType()).setArray(a.getArray().slice());
    for (const ch of an.listChannels()) {
      const t = nodes[ch.getTargetNode().getName()]; if (!t) continue;
      const s = ch.getSampler();
      const ns = base.createAnimationSampler().setInput(acc(s.getInput())).setOutput(acc(s.getOutput())).setInterpolation(s.getInterpolation());
      na.addSampler(ns).addChannel(base.createAnimationChannel().setTargetNode(t).setTargetPath(ch.getTargetPath()).setSampler(ns));
    }
  }
  for (const m of base.getRoot().listMeshes()) m.dispose();
  for (const b of base.getRoot().listBuffers().slice(1)) b.dispose();
  const buf = base.getRoot().listBuffers()[0];
  for (const a of base.getRoot().listAccessors()) a.setBuffer(buf);
  await base.transform(resample(), prune(), quantize(), meshopt({ encoder: MeshoptEncoder }));
  const out = path.join(OUT, `anims_${sex}.glb`);
  await io.write(out, base);
  console.log('anims', sex, fs.statSync(out).size, base.getRoot().listAnimations().map((a) => a.getName()).join(','));
}
