// Quaternius（CC0）の人物にアニメーションを足し、テクスチャを軽くして glb にまとめる
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS as KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, meshopt } from '@gltf-transform/functions';
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': (await import('meshoptimizer')).MeshoptDecoder });
const OUT = process.argv[2];
const ANIMS = { UAL1: ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Idle_Talking_Loop', 'Sitting_Idle_Loop', 'Walk_Formal_Loop'], UAL2: ['Idle_FoldArms_Loop', 'Idle_TalkingPhone_Loop', 'Yes'] };
function jpg(doc) {
  for (const t of doc.getRoot().listTextures()) {
    const uri = t.getURI().replace(/_png\.png$/, '.png').replace(/\.png$/, '.jpg');
    t.setImage(fs.readFileSync('src/' + uri)).setMimeType('image/jpeg').setURI(uri);
  }
}
async function addAnims(doc) {
  const byName = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
  for (const [lib, names] of Object.entries(ANIMS)) {
    const a = await io.read(`src/${lib}_Standard.glb`);
    for (const anim of a.getRoot().listAnimations()) {
      if (!names.includes(anim.getName())) continue;
      const na = doc.createAnimation(anim.getName().replace(/_Loop$/, ''));
      for (const ch of anim.listChannels()) {
        const tgt = byName.get(ch.getTargetNode()?.getName()); if (!tgt) continue;
        const s = ch.getSampler();
        // 位置の動きは腰（pelvis）以外は捨てて軽くする
        if (ch.getTargetPath() === 'translation' && !/pelvis|root/i.test(tgt.getName())) continue;
        if (ch.getTargetPath() === 'scale') continue;
        const inp = doc.createAccessor().setType(s.getInput().getType()).setArray(s.getInput().getArray().slice());
        const out = doc.createAccessor().setType(s.getOutput().getType()).setArray(s.getOutput().getArray().slice());
        const ns = doc.createAnimationSampler().setInput(inp).setOutput(out).setInterpolation(s.getInterpolation());
        na.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(tgt).setTargetPath(ch.getTargetPath()).setSampler(ns));
      }
    }
  }
}
for (const who of ['Male', 'Female']) for (const kind of (process.env.KINDS || 'Superhero').split(',')) {
  const doc = await io.read(`src/${kind}_${who}_FullBody.gltf`);
  jpg(doc);
  await addAnims(doc);
  const buf = doc.getRoot().listBuffers()[0];
  for (const acc of doc.getRoot().listAccessors()) acc.setBuffer(buf);
  for (const b of doc.getRoot().listBuffers().slice(1)) b.dispose();
  await MeshoptEncoder.ready;
  await doc.transform(dedup(), prune(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/${kind === 'Regular' ? '' : 'hero_'}${who.toLowerCase()}.glb`, doc);
  console.log(who, fs.statSync(`${OUT}/${kind === 'Regular' ? '' : 'hero_'}${who.toLowerCase()}.glb`).size, doc.getRoot().listAnimations().map((a) => a.getName()).join(','));
}
for (const h of ['Hair_SimpleParted', 'Hair_Long', 'Hair_Buns', 'Hair_Buzzed', 'Hair_Beard']) {
  const doc = await io.read(`src/${h}.gltf`);
  jpg(doc);
  await doc.transform(dedup(), prune(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/${h.toLowerCase()}.glb`, doc);
  console.log(h, fs.statSync(`${OUT}/${h.toLowerCase()}.glb`).size);
}
