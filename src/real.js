// 『まだ、なにものでもない』3D：本物に近いリアル版（?style=real）
// 無料のCC0素材を読みこんで、簡易表示の町を置きかえる
//   人物・アニメーション：Quaternius「Universal Base Characters」「Universal Animation Library」(CC0)
//   木・小物・地面や壁の質感・空：Poly Haven (CC0)
// 素材がない・読みこめないときは、簡易表示のまま遊べる
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const A = '/3d/assets/';
const CHAR_SCALE = 0.62; // 人の身長1.8m → 町の1マス≒1.6m

export async function upgradeReal(c) {
  const { THREE, scene, renderer } = c;
  const loading = document.getElementById('loading');
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, n, total) => { if (loading) loading.textContent = `町を読みこみ中… ${Math.round((n / total) * 100)}%`; };
  const gltfLoader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const texLoader = new THREE.TextureLoader(manager);
  const hdrLoader = new HDRLoader(manager);
  const glb = (f) => gltfLoader.loadAsync(A + f);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMappingExposure = 1.0;
  const pmrem = new THREE.PMREMGenerator(renderer);

  /* ---------- 質感（PBR） ---------- */
  const TEXC = {};
  const tex = (name, kind, srgb) => {
    const k = name + kind;
    if (!TEXC[k]) {
      const t = texLoader.load(`${A}tex/${name}_${kind}.jpg`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      TEXC[k] = t;
    }
    return TEXC[k];
  };
  const pbr = (name, opt = {}) => new THREE.MeshStandardMaterial({
    map: tex(name, 'diff', true), normalMap: tex(name, 'nor'), roughnessMap: tex(name, 'arm'), metalnessMap: tex(name, 'arm'),
    roughness: 1, metalness: 1, normalScale: new THREE.Vector2(1, 1), ...opt,
  });
  const M = {
    grass: pbr('leafy_grass'), path: pbr('concrete_pavement_02'), road: pbr('asphalt_02'), sand: pbr('gravel_road'), snow: pbr('snow_02'),
    cedar: pbr('japanese_cedar_planks', { color: 0x8c7c6c }), plaster: pbr('painted_plaster_wall'), school: pbr('grey_plaster_02', { color: 0xf0ece4 }),
    roofGrey: pbr('grey_roof_tiles'), roofClay: pbr('clay_roof_tiles_02'), flatRoof: pbr('grey_plaster_02', { color: 0x8a8a8a }), planks: pbr('brown_planks_05'),
  };
  const rep = (m, r) => { for (const k of ['map', 'normalMap', 'roughnessMap']) { m[k] = m[k].clone(); m[k].repeat.set(r, r); } };
  rep(M.cedar, 2.5); rep(M.roofGrey, 2); rep(M.roofClay, 2); rep(M.plaster, 1.5);
  M.wetRoad = M.road.clone(); M.wetRoad.roughnessMap = null; M.wetRoad.roughness = 0.25; M.wetRoad.metalnessMap = null; M.wetRoad.metalness = 0.1; M.wetRoad.color = new THREE.Color(0x8a8a8a);

  /* ---------- 空（HDRI） ---------- */
  const SKY = {};
  async function sky(name) {
    if (!SKY[name]) {
      const t = await hdrLoader.loadAsync(`${A}sky/${name}.hdr`);
      t.mapping = THREE.EquirectangularReflectionMapping;
      SKY[name] = { bg: t, env: pmrem.fromEquirectangular(t).texture };
    }
    return SKY[name];
  }
  let rain = false;
  async function applySky() {
    const name = c.evening ? 'evening' : (c.season === 3 || rain) ? 'overcast' : 'day';
    const s = await sky(name);
    scene.background = s.bg; scene.environment = s.env;
    scene.backgroundIntensity = c.evening ? 0.9 : rain ? 0.55 : 1;
    scene.environmentIntensity = c.evening ? 0.7 : rain ? 0.6 : 1;
    const fog = c.evening ? 0xd9a27c : name === 'overcast' ? (rain ? 0x8e959c : 0xc4cad0) : 0xc9dbe9;
    scene.fog = new THREE.Fog(fog, rain ? 10 : 22, rain ? 45 : 85);
    c.hemi.intensity = 0.25;
    c.sun.intensity = c.evening ? 1.6 : name === 'overcast' ? 0.5 : 2.6;
    c.sun.color.setHex(c.evening ? 0xffa86a : 0xfff4e2);
  }

  /* ---------- 読みこみ ---------- */
  const [male, female, ...rest] = await Promise.all([
    glb('people/male.glb'), glb('people/female.glb'),
    glb('people/hair_simpleparted.glb'), glb('people/hair_long.glb'), glb('people/hair_buns.glb'), glb('people/hair_buzzed.glb'), glb('people/hair_beard.glb'),
    glb('props/tree_small.glb'), glb('props/jacaranda.glb'), glb('props/street_lamp.glb'), glb('props/bench.glb'), glb('props/utility_box.glb'),
    glb('props/manhole.glb'), glb('props/pole.glb'), glb('props/shrub.glb'), glb('props/grass.glb'),
    sky('day'),
  ]);
  const [hParted, hLong, hBuns, hBuzzed, hBeard, treeSmall, treeBig, lamp, bench, ubox, manhole, pole, shrub, grass] = rest;
  const HAIR = { parted: hParted, long: hLong, buns: hBuns, buzzed: hBuzzed, beard: hBeard };

  const shadowAll = (o, cast = true) => o.traverse((m) => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = true; } });
  const place = (g, x, z, s = 1, ry = 0) => { const o = g.scene.clone(); o.position.set(x, 0, z); o.scale.setScalar(s); o.rotation.y = ry; shadowAll(o); c.town.add(o); return o; };
  const sizeOf = (g) => new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3());

  /* ---------- 地面・建物 ---------- */
  c.groundMeshes.road.material = M.road;
  c.groundMeshes.sand.material = M.sand;
  for (const g of c.buildingGroups) {
    const i = g.userData.info;
    i.wallMesh.material = i.school || i.station ? M.school : i.wallCh === 'H' ? M.cedar : M.plaster;
    if (i.roofMesh) i.roofMesh.material = i.school || i.station ? M.flatRoof : i.roof === 'R' || i.roof === 'O' ? M.roofClay : M.roofGrey;
    g.traverse((o) => { if (o.userData.win) o.userData.glass = 1; });
  }
  c.town.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0x9a7048) o.material = M.planks; });
  // 川：空を映す水面
  c.water.material = new THREE.MeshPhysicalMaterial({ color: 0x1d4a5a, roughness: 0.06, metalness: 0, transmission: 0, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.92 });

  /* ---------- 木 ---------- */
  // 葉の色を季節で変える：葉の模様の明るさだけ残して色をのせる
  const leafMats = new Set();
  [treeSmall, treeBig].forEach((g) => g.scene.traverse((o) => { if (o.isMesh && /leaves/.test(o.material.name)) { o.material.transparent = false; o.material.alphaTest = 0; leafMats.add(o.material); } }));
  const leafOrig = new Map([...leafMats].map((m) => [m, m.map]));
  const tinted = new Map();
  function tint(map, rgb) {
    const k = map.uuid + rgb;
    if (tinted.has(k)) return tinted.get(k);
    const img = map.image; const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height), p = d.data;
    const [r, gg, b] = rgb;
    for (let i = 0; i < p.length; i += 4) { const l = Math.min(1, (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 150); p[i] = r * l; p[i + 1] = gg * l; p[i + 2] = b * l; }
    g.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = map.flipY; t.wrapS = map.wrapS; t.wrapT = map.wrapT;
    tinted.set(k, t); return t;
  }
  const realTrees = [];
  const treeLeaf = new Set();
  for (const t of c.trees) {
    const park = t.y >= 17 && t.y <= 22 && t.x > 0 && t.x < 31;
    const g = park ? treeBig : treeSmall;
    const s = park ? 0.15 + ((t.x * 7) % 3) * 0.02 : 0.78 + ((t.x * 13 + t.y * 7) % 5) * 0.06;
    const o = place(g, t.g.position.x, t.g.position.z, s, (t.x * 1.7 + t.y) % 6.28);
    o.visible = false;
    // 木ごとに材質を分けて、カメラの前に来たら透かせるようにする
    const mats = [];
    o.traverse((m) => { if (m.isMesh) { const src = m.material; m.material = src.clone(); mats.push(m.material); if (leafMats.has(src)) { treeLeaf.add(m.material); leafOrig.set(m.material, leafOrig.get(src)); } } });
    realTrees.push({ o, proxy: t.g, mats, r: park ? 3.2 : 1.8, faded: false });
  }

  /* ---------- 小物 ---------- */
  c.town.traverse((o) => { if (o.userData.kind === 'b' || o.userData.kind === 'L') o.visible = false; });
  const fit = (g, h) => h / Math.max(0.01, sizeOf(g).y);
  const poleS = fit(pole, 3.9), benchS = fit(bench, 0.5), boxS = fit(ubox, 0.75), shrubS = fit(shrub, 0.55);
  // 街灯：金属の柱の上にランタンをのせる
  const lampHead = fit(lamp, 0.42);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.7 });
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.05, 2.3, 10);
  const lampGlass = [];
  function streetLamp(x, z) {
    const p = new THREE.Mesh(poleGeo, poleMat); p.position.set(x, 1.15, z); p.castShadow = true; c.town.add(p);
    const h = place(lamp, x, z, lampHead, 0); h.position.y = 2.3;
  }
  // 歩道の街灯と電柱（電線つき）
  const poleTops = [];
  for (let x = 1; x < c.W; x += 6) {
    streetLamp(c.TX(x) + 0.3, c.TZ(11) + 0.35);
    const p = place(pole, c.TX(x + 3), c.TZ(7) - 0.3, poleS, 0);
    poleTops.push(new THREE.Vector3(c.TX(x + 3), 3.6, c.TZ(7) - 0.3));
  }
  streetLamp(c.TX(25), c.TZ(14));
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1c1c1c });
  for (let i = 0; i < poleTops.length - 1; i++) for (const [dy, dz] of [[0, -0.18], [0, 0.18], [-0.35, 0]]) {
    const a = poleTops[i].clone().add(new THREE.Vector3(0, dy, dz)), b = poleTops[i + 1].clone().add(new THREE.Vector3(0, dy, dz));
    const pts = []; for (let k = 0; k <= 16; k++) { const f = k / 16; const v = a.clone().lerp(b, f); v.y -= Math.sin(f * Math.PI) * 0.35; pts.push(v); }
    c.town.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  }
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) {
    const t = c.at(x, y);
    if (t === 'b') place(bench, c.TX(x), c.TZ(y), benchS, (x % 2) * Math.PI);
    if (t === 'F' && (x + y) % 2 === 0) place(shrub, c.TX(x), c.TZ(y), shrubS * (0.8 + (x % 3) * 0.15), x);
  }
  place(ubox, c.TX(5) + 0.4, c.TZ(15) - 0.3, boxS, 0);
  place(ubox, c.TX(23), c.TZ(6), boxS, Math.PI);
  for (const x of [6, 19, 27]) place(manhole, c.TX(x), c.TZ(8.6), fit(manhole, 0.05) > 50 ? 0.8 : 0.8, 0);
  // 草のかたまり（季節で色が変わり、冬は消える）
  const grassParts = [];
  grass.scene.updateMatrixWorld(true);
  grass.scene.traverse((o) => { if (o.isMesh) grassParts.push(o); });
  const spots = [];
  let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) {
    const t = c.at(x, y);
    if (t === '.' || t === 'F') for (let k = 0; k < 3; k++) spots.push([c.TX(x) + rnd() - 0.5, c.TZ(y) + rnd() - 0.5, rnd() * 6.28, 0.9 + rnd() * 0.7]);
  }
  const grassMeshes = [];
  for (const part of grassParts) {
    const im = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const local = part.matrixWorld.clone(); local.setPosition(0, part.matrixWorld.elements[13], 0);
    spots.forEach(([x, z, r, s], i) => { e.set(0, r, 0); q.setFromEuler(e); m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s)).multiply(local); im.setMatrixAt(i, m4); });
    im.receiveShadow = true; c.town.add(im); grassMeshes.push(im);
  }

  /* ---------- 人 ---------- */
  function dress(base, o) {
    const m = base.clone();
    m.normalScale = new THREE.Vector2(0.5, 0.5);
    const u = { uShirt: { value: new THREE.Color(o.shirt) }, uPants: { value: new THREE.Color(o.pants) }, uShoes: { value: new THREE.Color(o.shoes || 0x2a2622) }, uSleeve: { value: o.sleeve || 0.5 }, uH: { value: o.h }, uW: { value: o.w }, uSkirt: { value: o.skirt ? 1 : 0 } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBind;\nuniform vec3 uShirt, uPants, uShoes;\nuniform float uSleeve, uH, uW, uSkirt;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float hy = vBind.y / uH; float ax = abs(vBind.x) / uW;
          float shoe = step(hy, 0.055);
          float legTop = mix(0.555, 0.56, uSkirt), legBottom = mix(0.055, 0.32, uSkirt);
          float pants = (1.0 - shoe) * step(legBottom, hy) * step(hy, legTop) * step(ax, mix(0.33, 0.4, uSkirt));
          float shirt = step(legTop - 0.02, hy) * step(hy, 0.838) * step(ax, uSleeve);
          shirt *= 1.0 - step(0.81, hy) * step(0.02, vBind.z) * step(abs(vBind.x) / uW, 0.1);
          float socks = (1.0 - shoe) * step(hy, legBottom) * uSkirt;
          float cloth = clamp(shoe + pants + shirt + socks, 0.0, 1.0);
          vec3 cc = shoe * uShoes + pants * uPants + shirt * uShirt + socks * vec3(0.9);
          float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          diffuseColor.rgb = mix(diffuseColor.rgb, cc * (0.8 + 0.45 * lum), cloth);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.92, cloth);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, cloth * 0.85));');
    };
    m.customProgramCacheKey = () => 'dress-v1';
    return m;
  }
  const BODY = { male: { g: male, h: 1.81, w: 0.9 }, female: { g: female, h: 1.77, w: 0.83 } };
  function person(L) {
    const B = BODY[L.sex || 'male'];
    const root = new THREE.Group();
    const body = SkeletonUtils.clone(B.g.scene);
    body.scale.setScalar(CHAR_SCALE * (L.scale || 1));
    root.add(body);
    const bones = {}; let skinParent = null;
    body.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        if (/Superhero|Regular/i.test(o.material.name)) { o.material = dress(o.material, { ...L.clothes, h: B.h, w: B.w }); skinParent = o.parent; }
      }
    });
    // 髪：頭の骨にあわせて同じ骨格につなぎなおす
    for (const hk of L.hair || []) {
      const hs = SkeletonUtils.clone(HAIR[hk].scene);
      const meshes = []; hs.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
      for (const hm of meshes) {
        const bs = hm.skeleton.bones.map((b) => bones[b.name] || b);
        hm.bind(new THREE.Skeleton(bs, hm.skeleton.boneInverses), hm.bindMatrix);
        hm.material = hm.material.clone(); hm.material.color = new THREE.Color(L.hairColor || 0x2a2420);
        hm.castShadow = true; hm.frustumCulled = false;
        (skinParent || body).add(hm);
      }
    }
    const mixer = new THREE.AnimationMixer(body);
    const clips = B.g.animations;
    const act = {}; for (const cl of clips) act[cl.name] = mixer.clipAction(cl);
    let cur = null;
    const play = (name, fade = 0.25) => { const a = act[name] || act.Idle; if (cur === a) return; a.reset().fadeIn(fade).play(); if (cur) cur.fadeOut(fade); cur = a; };
    play(L.idle || 'Idle', 0);
    root.userData.play = play;
    root.userData.anim = (moving, dt) => { play(moving ? (L.move || 'Jog_Fwd') : (root.userData.talk ? 'Idle_Talking' : (L.idle || 'Idle'))); mixer.update(dt); };
    return root;
  }
  const LOOKS = {
    '湊': { sex: 'male', hair: ['parted'], hairColor: 0x5a341c, clothes: { shirt: 0xd8702e, pants: 0x2f3a52, sleeve: 0.48 }, idle: 'Idle_Talking' },
    '葵': { sex: 'female', hair: ['buns'], hairColor: 0x6e6a74, clothes: { shirt: 0x6c7a8a, pants: 0x2a2a30, sleeve: 0.74 }, idle: 'Idle' },
    '七海': { sex: 'female', hair: ['long'], hairColor: 0x1c1820, clothes: { shirt: 0x2f3d66, pants: 0x3a3f5a, sleeve: 0.74, skirt: 1 }, idle: 'Idle' },
    'ゴロウさん': { sex: 'male', hair: ['buzzed', 'beard'], hairColor: 0xd4d0c8, clothes: { shirt: 0x7a6a3a, pants: 0x4a4438, sleeve: 0.74 }, idle: 'Idle_FoldArms' },
    '近所のおばあさん': { sex: 'female', hair: ['buns'], hairColor: 0xc8c8c8, clothes: { shirt: 0x7a5a8a, pants: 0x4a3a52, sleeve: 0.74, skirt: 1 }, idle: 'Idle' },
    '公園の小学生': { sex: 'male', hair: ['buzzed'], hairColor: 0x3a2418, clothes: { shirt: 0xe0b040, pants: 0x3a5a9a, sleeve: 0.48 }, scale: 0.72, idle: 'Idle' },
    '駅へ急ぐ会社員': { sex: 'male', hair: ['parted'], hairColor: 0x1e1a18, clothes: { shirt: 0x2e3142, pants: 0x2e3142, sleeve: 0.74, shoes: 0x111111 }, idle: 'Idle_TalkingPhone' },
    '川沿いの大学生': { sex: 'female', hair: ['long'], hairColor: 0x4a3226, clothes: { shirt: 0x8a6aa0, pants: 0x34405a, sleeve: 0.74 }, idle: 'Idle' },
  };
  for (const n of c.NPCS) {
    const L = LOOKS[n.name]; if (!L) continue;
    const p = person(L);
    p.position.copy(n.obj.position); p.rotation.y = n.obj.rotation.y;
    scene.remove(n.obj); n.obj = p; scene.add(p);
  }
  // 主人公：2D版で選んだ髪型・髪色を引きつぐ
  const ml = c.me.look || {};
  const fem = ['long', 'bob', 'tied'].includes(ml.style);
  const player = person({
    sex: fem ? 'female' : 'male', hair: [fem ? (ml.style === 'long' ? 'long' : 'buns') : 'parted'], hairColor: new THREE.Color(ml.hair || '#1f1b24').getHex(),
    clothes: { shirt: 0x24304e, pants: 0x262a36, sleeve: 0.74, skirt: fem ? 1 : 0 }, move: 'Jog_Fwd',
  });
  c.player = player;
  c.HOOK.speed = 2.1;

  // 町を行き来する人（話しかけられないが、町に人の気配をつくる）
  const walkers = [];
  const routes = [[c.TZ(7) + 0.25, 1], [c.TZ(11) - 0.25, -1], [c.TZ(16), 1], [c.TZ(7) - 0.2, -1], [c.TZ(16) + 0.3, -1]];
  const WL = [
    { sex: 'female', hair: ['long'], hairColor: 0x2a1e18, clothes: { shirt: 0xe8e2d6, pants: 0x5a6a8a, sleeve: 0.48 }, move: 'Walk' },
    { sex: 'male', hair: ['parted'], hairColor: 0x1a1614, clothes: { shirt: 0x2a3244, pants: 0x2a3244, sleeve: 0.74 }, move: 'Walk_Formal' },
    { sex: 'male', hair: ['buzzed'], hairColor: 0x3a2a20, clothes: { shirt: 0x5a8a5a, pants: 0x6a5a48, sleeve: 0.48 }, move: 'Walk' },
    { sex: 'female', hair: ['buns'], hairColor: 0x7a5a3a, clothes: { shirt: 0xc85a6a, pants: 0x2a2a34, sleeve: 0.74, skirt: 1 }, move: 'Walk' },
    { sex: 'male', hair: ['parted'], hairColor: 0x6a4a2a, clothes: { shirt: 0xf0f0ea, pants: 0x1e2436, sleeve: 0.48 }, move: 'Walk' },
  ];
  routes.forEach(([z, dir], i) => {
    const p = person(WL[i]); p.position.set(-c.W / 2 + 2 + i * 6, 0, z); p.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(p); walkers.push({ p, dir, z, sp: 0.8 + (i % 3) * 0.08, pause: 0 });
  });

  /* ---------- 音（その場で合成。音のファイルは使わない） ---------- */
  const audio = makeAudio(c);

  /* ---------- 雨 ---------- */
  const RN = 1400, rg = new THREE.BufferGeometry(), rp = new Float32Array(RN * 6);
  for (let i = 0; i < RN; i++) { const x = (Math.random() - 0.5) * 30, y = Math.random() * 12, z = (Math.random() - 0.5) * 30; rp.set([x, y, z, x + 0.03, y - 0.35, z], i * 6); }
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rainLines = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.5 }));
  rainLines.visible = false; rainLines.frustumCulled = false; scene.add(rainLines);
  const rainBtn = document.getElementById('bRain');
  if (rainBtn) {
    rainBtn.hidden = false;
    rainBtn.addEventListener('click', () => { rain = !rain; rainBtn.textContent = rain ? '晴れにする' : '雨にする'; rainLines.visible = rain; c.groundMeshes.road.material = rain ? M.wetRoad : M.road; audio.setRain(rain); applySky(); });
  }

  /* ---------- 季節 ---------- */
  function season(se) {
    const winter = se === 3;
    c.groundMeshes.grass.material = c.groundMeshes.grass2.material = winter ? M.snow : M.grass;
    M.grass.color.setHex([0xffffff, 0xe8ffe0, 0xd8c890, 0xffffff][se]);
    c.groundMeshes.path.material = M.path;
    for (const m of treeLeaf) {
      const orig = leafOrig.get(m);
      m.map = se === 0 ? tint(orig, [255, 196, 214]) : se === 2 ? tint(orig, [236, 118, 40]) : orig;
      m.color.setHex(0xffffff); m.needsUpdate = true;
    }
    [treeSmall, treeBig].forEach(() => {});
    c.town.traverse((o) => { if (o.isMesh && treeLeaf.has(o.material)) o.visible = !winter; });
    grassMeshes.forEach((g) => { g.visible = !winter; });
    for (const gp of grassParts) gp.material.color.setHex([0xffffff, 0xe0ffd0, 0xd8b070, 0xffffff][se]);
    audio.setSeason(se);
  }
  c.HOOK.season = season;
  c.HOOK.sky = () => { applySky(); audio.setEvening(c.evening); };

  /* ---------- 毎フレーム ---------- */
  let lodT = 0;
  const tmp = new THREE.Vector3();
  c.HOOK.tick = (dt, moving, t) => {
    // 遠くの木は簡易表示に（スマホの負担を減らす）
    lodT -= dt;
    if (lodT <= 0) {
      lodT = 0.4;
      for (const r of realTrees) { const d = Math.hypot(r.o.position.x - c.me.x, r.o.position.z - c.me.z); const near = d < 20; r.o.visible = near; r.proxy.visible = !near; }
    }
    // カメラと主人公のあいだの木を透かす
    const cx = c.camera.position.x, cz = c.camera.position.z, px = c.me.x, pz = c.me.z, vx = px - cx, vz = pz - cz, vl = vx * vx + vz * vz || 1;
    for (const r of realTrees) {
      if (!r.o.visible) continue;
      const tx = r.o.position.x, tz = r.o.position.z;
      const k = Math.max(0, Math.min(1, ((tx - cx) * vx + (tz - cz) * vz) / vl));
      const d = Math.hypot(cx + vx * k - tx, cz + vz * k - tz);
      const fade = d < r.r && k < 0.97;
      if (fade !== r.faded) { r.faded = fade; for (const m of r.mats) { m.transparent = fade; m.opacity = fade ? 0.18 : 1; m.depthWrite = !fade; m.needsUpdate = true; } }
    }
    // 町を行き来する人
    for (const w of walkers) {
      if (w.pause > 0) { w.pause -= dt; w.p.userData.anim(false, dt); continue; }
      w.p.position.x += w.dir * w.sp * dt;
      if (Math.abs(w.p.position.x) > c.W / 2 - 1) { w.dir *= -1; w.pause = 1 + Math.random() * 3; w.p.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
      const d = Math.hypot(w.p.position.x - c.me.x, w.p.position.z - c.me.z);
      w.p.visible = d < 30;
      if (w.p.visible) w.p.userData.anim(true, dt);
    }
    // 話している人は身ぶりをつける
    for (const n of c.NPCS) if (n.obj.userData.anim) n.obj.userData.talk = !document.getElementById('dlg').hidden && Math.hypot(n.obj.position.x - c.me.x, n.obj.position.z - c.me.z) < 1.8;
    if (rain) {
      const a = rg.attributes.position.array;
      for (let i = 0; i < RN; i++) {
        const o = i * 6; a[o + 1] -= 14 * dt; a[o + 4] -= 14 * dt;
        if (a[o + 4] < 0) { const x = c.me.x + (Math.random() - 0.5) * 30, z = c.me.z + (Math.random() - 0.5) * 30, y = 10 + Math.random() * 3; a.set([x, y, z, x + 0.03, y - 0.35, z], o); }
      }
      rg.attributes.position.needsUpdate = true;
    }
    audio.tick(dt, moving, c.me, c.TZ(19.5));
  };

  season(c.season);
  await applySky();
  if (loading) { loading.textContent = ''; loading.hidden = true; }
  window.__real = { person, walkers, audio, M };
}

/* ---------- 環境音 ---------- */
function makeAudio(c) {
  let ctx = null, master, river, wind, rainG, cicada, cricket, on = localStorage.getItem('mada-3d-sound') !== 'off';
  let se = 0, eve = false, rainOn = false, birdT = 2, stepT = 0;
  const btn = document.getElementById('bSound');
  if (btn) { btn.hidden = false; btn.textContent = on ? '🔊' : '🔇'; btn.addEventListener('click', () => { on = !on; localStorage.setItem('mada-3d-sound', on ? 'on' : 'off'); btn.textContent = on ? '🔊' : '🔇'; if (master) master.gain.value = on ? 0.9 : 0; start(); }); }
  function noise(sec = 2) { const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 * 0.5 + w * 0.5; } const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s; }
  function bed(type, freq, q, vol) { const s = noise(); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = vol; s.connect(f).connect(g).connect(master); s.start(); return g; }
  function start() {
    if (ctx || !on) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    wind = bed('lowpass', 380, 0.5, 0.12);
    river = bed('bandpass', 900, 0.4, 0);
    rainG = bed('highpass', 1800, 0.3, 0);
    // セミ：ざらざらした音をふるわせる
    { const s = noise(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 4; const am = ctx.createGain(); am.gain.value = 0.5; const lfo = ctx.createOscillator(); lfo.frequency.value = 38; const lg = ctx.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain); lfo.start(); cicada = ctx.createGain(); cicada.gain.value = 0; s.connect(f).connect(am).connect(cicada).connect(master); s.start(); }
    // 虫の声（夕方）
    { const o = ctx.createOscillator(); o.frequency.value = 4300; const am = ctx.createGain(); am.gain.value = 0; const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 3.2; const lg = ctx.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain); const bias = ctx.createConstantSource(); bias.offset.value = 0.5; bias.connect(am.gain); bias.start(); lfo.start(); cricket = ctx.createGain(); cricket.gain.value = 0; o.connect(am).connect(cricket).connect(master); o.start(); }
    update();
  }
  function update() {
    if (!ctx) return;
    const t = ctx.currentTime;
    cicada.gain.setTargetAtTime(se === 1 && !eve && !rainOn ? 0.05 : 0, t, 0.8);
    cricket.gain.setTargetAtTime(eve && se !== 3 && !rainOn ? 0.012 : 0, t, 0.8);
    rainG.gain.setTargetAtTime(rainOn ? 0.22 : 0, t, 0.8);
    wind.gain.setTargetAtTime(se === 3 ? 0.2 : 0.1, t, 1);
  }
  function chirp() {
    const t = ctx.currentTime; const n = 2 + (Math.random() * 4 | 0); const base = 2600 + Math.random() * 1800;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(); const t0 = t + i * (0.09 + Math.random() * 0.05);
      o.frequency.setValueAtTime(base, t0); o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t0 + 0.06);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.03, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
      o.connect(g).connect(master); o.start(t0); o.stop(t0 + 0.1);
    }
  }
  function step() {
    const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, ctx.sampleRate * 0.08, ctx.sampleRate);
    const d = s.buffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = se === 3 ? 900 : rainOn ? 2400 : 600; const g = ctx.createGain(); g.gain.value = 0.25;
    s.connect(f).connect(g).connect(master); s.start(t);
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((e) => addEventListener(e, start, { once: false, passive: true }));
  return {
    setSeason(v) { se = v; update(); }, setEvening(v) { eve = v; update(); }, setRain(v) { rainOn = v; update(); },
    tick(dt, moving, me, riverZ) {
      if (!ctx || !on) return;
      if (ctx.state === 'suspended') ctx.resume();
      river.gain.setTargetAtTime(Math.max(0, 0.3 - Math.abs(me.z - riverZ) * 0.04), ctx.currentTime, 0.3);
      birdT -= dt; if (birdT <= 0) { birdT = 2 + Math.random() * 5; if (!eve && se !== 3 && !rainOn) chirp(); }
      if (moving) { stepT -= dt; if (stepT <= 0) { stepT = 0.3; step(); } } else stepT = 0;
    },
  };
}
