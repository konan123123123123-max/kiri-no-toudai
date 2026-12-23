// 『まだ、なにものでもない』3D試作：灯野町を歩く
// ローポリ（かわいい感じ）、キャラの後ろから追いかける視点
// ビルド: npm run build3d（esbuildで 3d/town3d.js に1ファイルにまとめる）
import * as THREE from 'three';
// リアル版で素材を読みこんだあとに差しこむ処理
const HOOK = { tick: null, season: null, sky: null };

/* ---------- 町の地図（2D版と同じ） ---------- */
const ROWS = [
  'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  'TYYYYYT.QQQQQQQQQQQQQQQQ.TUUUUUT',
  'TYYYYYT.QQQQQQQQQQQQQQQQ.TUUUUUT',
  'THWHWHT.GWGWGWGWGWGWGWGG.THWHWHT',
  'THHDHHT.GGGGGGGGDGGGGGGG.THHDHHT',
  'T..,..F.#.......,......#.F..,..T',
  'T..,....#..F....,..F...#....,..T',
  ',,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,',
  '================================',
  '--------------------------------',
  '================================',
  ',,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,',
  '.OOOO.RRRRR.UUUUU.YYYYYY.v.KKKKK',
  '.AAAA.AAAAA.AAAAA.HWHWHH...JJJJJ',
  '.SDSS.SSDSS.SSDSS.HHDHHH.LPJJDJJ',
  '..,.....,.....,.....,........,..',
  ',,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,',
  'T......T.....,,..TT...T....T...T',
  'T.F..b...qq..,,.........b......T',
  'T..T....qq..~BB~~~~~~~~~~~~~~~~~',
  'T....F......~BB~~~~~~~~~~~~~~~~~',
  'T..b...T......,,...b.....F..b..T',
  'T....T.....F..,,......T........T',
  'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
];
const W = ROWS[0].length, H = ROWS.length;
const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 'T' : ROWS[y][x]);
const ROOF = { Y: 0x8a5a3a, R: 0xb0463a, U: 0x3f6a9a, O: 0xc9733a, Q: 0x7d838e, K: 0x2f5a5a };
const WALL = { H: 0xefe2c4, G: 0xe6e6e0, S: 0xf4efe6, J: 0xd8d2c4 };
const BUILDING = new Set([...Object.keys(ROOF), ...Object.keys(WALL), 'W', 'D', 'A']);
const SOLID = new Set(['T', '~', 'b', 'v', 'L', 'P', '#', ...BUILDING]);
// 名前のついた建物（入口の位置 → 名前）
const PLACES = { '3,4': '自宅', '16,4': '灯野高校', '28,4': '町の図書館', '2,14': '酒屋「みなと屋」', '8,14': '喫茶店「灯」', '14,14': 'コンビニ', '20,14': '公民館', '29,14': '灯野駅' };

/* ---------- 季節 ---------- */
const SEASONS = ['春', '夏', '秋', '冬'];
const SEASON_COL = [
  { grass: 0x8cc46e, grass2: 0x7ab35e, canopy: [0xf5b8cc, 0xe594ae, 0xfde3ec], sky: 0xbfe3f5, fog: 0xdfeef5, part: 0xffc4d6 },
  { grass: 0x5fae4e, grass2: 0x4e9a40, canopy: [0x3f9a48, 0x2f7a3a, 0x58b05a], sky: 0x8fd0f5, fog: 0xcfeaf7, part: null },
  { grass: 0xb4a650, grass2: 0x9c8c3e, canopy: [0xe0782a, 0xc4502a, 0xf2a44a], sky: 0xf3d6a8, fog: 0xf1dfc4, part: 0xe0782a },
  { grass: 0xe9eff3, grass2: 0xd3dde4, canopy: null, sky: 0xc9d6e2, fog: 0xe3e9ef, part: 0xffffff },
];

/* ---------- 絵柄：ローポリ / リアル寄り（?style=real） ---------- */
const REAL = new URLSearchParams(location.search).get('style') === 'real';

/* ---------- 画面 ---------- */
const view = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = REAL ? 0.95 : 1.05;
if (REAL) renderer.outputColorSpace = THREE.SRGBColorSpace;
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(REAL ? 42 : 48, 1, 0.1, 140);
function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.4);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(REAL ? 2048 : 1024, REAL ? 2048 : 1024);
if (REAL) { sun.shadow.radius = 3; sun.shadow.normalBias = 0.02; }
const sc = sun.shadow.camera;
sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 60;
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

/* ---------- 材質（色ごとに使い回す） ---------- */
const MATS = new Map();
// リアル寄りのときだけ、模様（質感）をプログラムで描く。画像ファイルは使わない
const TEX = {};
function rnd(seed) { let x = seed; return () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; }
function texture(kind) {
  if (TEX[kind]) return TEX[kind];
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), r = rnd(kind.length * 977 + 13);
  g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, N, N);
  const speck = (n, a, b, sz) => { for (let i = 0; i < n; i++) { const v = a + r() * (b - a) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * N, r() * N, sz, sz); } };
  if (kind === 'grass') { speck(9000, 195, 255, 2); for (let i = 0; i < 1400; i++) { const v = 175 + r() * 80 | 0; g.strokeStyle = `rgb(${v},${v},${v})`; g.beginPath(); const x = r() * N, y = r() * N; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 5); g.stroke(); } }
  else if (kind === 'asphalt') { speck(16000, 185, 255, 1.5); speck(300, 150, 180, 3); }
  else if (kind === 'paving') { speck(6000, 190, 255, 2); g.strokeStyle = '#9a9a9a'; g.lineWidth = 3; for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(0, i * 128); g.lineTo(N, i * 128); g.stroke(); g.beginPath(); g.moveTo(i * 128 + (i % 2) * 0, 0); g.lineTo(i * 128, N); g.stroke(); } }
  else if (kind === 'plaster') { speck(12000, 222, 255, 2); speck(200, 205, 225, 4); }
  else if (kind === 'siding') { speck(5000, 205, 255, 2); for (let y = 0; y < N; y += 32) { g.fillStyle = '#b8b8b8'; g.fillRect(0, y, N, 3); g.fillStyle = '#f6f6f6'; g.fillRect(0, y + 3, N, 2); } }
  else if (kind === 'roof') { for (let y = 0; y < N; y += 32) for (let x = -(y / 32 % 2) * 16; x < N; x += 32) { const v = 185 + r() * 60 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 1, y + 1, 30, 29); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y + 27, 32, 5); } }
  else if (kind === 'bark') { for (let x = 0; x < N; x += 3) { const v = 120 + r() * 120 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 2 + r() * 3, N); } }
  else if (kind === 'leaf') { speck(4000, 185, 255, 6); speck(1500, 150, 200, 3); }
  else if (kind === 'wood') { for (let y = 0; y < N; y += 2) { const v = 180 + Math.sin(y * 0.3 + r()) * 30 + r() * 30 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, N, 2); } }
  else if (kind === 'cloth') { for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) { const v = ((x + y) / 2) % 2 ? 235 : 215; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 2, 2); } }
  else speck(8000, 228, 255, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (TEX[kind] = t);
}
const mat = (color, opt = {}) => {
  const k = color + JSON.stringify(opt);
  if (!MATS.has(k)) {
    const { tex, ...o } = opt;
    if (REAL) {
      const map = texture(tex || 'noise');
      MATS.set(k, new THREE.MeshStandardMaterial({ color, map, bumpMap: map, bumpScale: tex ? 0.25 : 0.05, roughness: 0.9, metalness: 0, ...o }));
    } else MATS.set(k, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...o }));
  }
  return MATS.get(k);
};
// リアル寄りでは模様が引きのばされないよう、面の大きさに合わせてUVを広げる
const box = (w, h, d) => {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (REAL) {
    const uv = geo.attributes.uv, span = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const j = f * 4 + i; uv.setXY(j, uv.getX(j) * span[f][0], uv.getY(j) * span[f][1]); }
  }
  return geo;
};
function mesh(geo, m, x, y, z, parent = scene, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow; o.receiveShadow = true;
  parent.add(o);
  return o;
}
// タイル座標(x,y) → 3D座標(X,Z)。地図の上が奥（-Z）
const TX = (x) => x - W / 2 + 0.5, TZ = (y) => y - H / 2 + 0.5;

/* ---------- 地面 ---------- */
const town = new THREE.Group();
scene.add(town);
const groundTiles = { grass: [], grass2: [], path: [], road: [], sand: [] };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const t = at(x, y);
  if (t === ',' || t === 'v' || t === 'L' || t === 'P') groundTiles.path.push([x, y]);
  else if (t === '=' || t === '-') groundTiles.road.push([x, y]);
  else if (t === 'q') groundTiles.sand.push([x, y]);
  else if (t === '~' || t === 'B') { /* 川は別 */ }
  else groundTiles[(x * 7 + y * 13) % 5 === 1 ? 'grass2' : 'grass'].push([x, y]);
}
const groundMeshes = {};
const GROUND_TEX = {};
function groundLayer(key, color, h, tex) {
  GROUND_TEX[key] = tex;
  const list = groundTiles[key];
  const im = new THREE.InstancedMesh(box(1, h, 1), mat(color, { tex }), list.length);
  const m4 = new THREE.Matrix4();
  list.forEach(([x, y], i) => { m4.makeTranslation(TX(x), h / 2 - 0.2, TZ(y)); im.setMatrixAt(i, m4); });
  im.receiveShadow = true;
  town.add(im);
  groundMeshes[key] = im;
}
groundLayer('grass', 0x8cc46e, 0.2, 'grass');
groundLayer('grass2', 0x7ab35e, 0.2, 'grass');
groundLayer('path', 0xd6c6a6, 0.22, 'paving');
groundLayer('road', 0x5a5a62, 0.18, 'asphalt');
groundLayer('sand', 0xe3cf96, 0.2, 'noise');
// 道路の白線
for (let x = 0; x < W; x++) mesh(box(0.5, 0.02, 0.12), mat(0xf2ecd0), TX(x), -0.01, TZ(9), town, false);
// 川（少し低く、ゆらゆら）
const waterMat = REAL ? new THREE.MeshStandardMaterial({ color: 0x2a5f7a, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.9 }) : new THREE.MeshStandardMaterial({ color: 0x3a86b0, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.88, flatShading: true });
const waterGeo = new THREE.PlaneGeometry(20, 2, 40, 4);
waterGeo.rotateX(-Math.PI / 2);
const water = new THREE.Mesh(waterGeo, waterMat);
water.position.set(TX(12) + 9.5, -0.14, TZ(19.5));
water.receiveShadow = true;
town.add(water);
const waterBase = waterGeo.attributes.position.array.slice();
// 川底と土手
mesh(box(20, 0.1, 2), mat(0x2a5a70), TX(12) + 9.5, -0.32, TZ(19.5), town, false);
// 橋
for (let i = 0; i < 2; i++) {
  mesh(box(1, 0.12, 2.6), mat(0x9a7048, { tex: 'wood' }), TX(13 + i), 0.02, TZ(19.5), town);
}
mesh(box(0.1, 0.35, 2.6), mat(0x6a4630), TX(13) - 0.48, 0.2, TZ(19.5), town);
mesh(box(0.1, 0.35, 2.6), mat(0x6a4630), TX(14) + 0.48, 0.2, TZ(19.5), town);

// 町の外側の地面（リアル寄りで地平線まで続いて見えるように）
if (REAL) { const out = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x6f8a50, roughness: 1 })); out.rotation.x = -Math.PI / 2; out.position.y = -0.21; out.receiveShadow = true; scene.add(out); }

/* ---------- 建物 ---------- */
const seen = new Set();
const buildings = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (!BUILDING.has(at(x, y)) || seen.has(x + ',' + y)) continue;
  // 同じ建物のタイルをまとめる（屋根色が変わったら別の建物）
  const q = [[x, y]]; const cells = [];
  seen.add(x + ',' + y);
  let roofCh = null;
  while (q.length) {
    const [cx, cy] = q.pop(); cells.push([cx, cy]);
    if (ROOF[at(cx, cy)]) roofCh = roofCh || at(cx, cy);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy, t = at(nx, ny);
      if (!BUILDING.has(t) || seen.has(nx + ',' + ny)) continue;
      const a = at(cx, cy);
      if (ROOF[a] && ROOF[t] && a !== t) continue;
      if (dx !== 0 && ROOF[t] && roofCh && t !== roofCh) continue;
      seen.add(nx + ',' + ny); q.push([nx, ny]);
    }
  }
  const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
  buildings.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), roof: roofCh || 'Y', cells });
}
const doors = [];
const buildingGroups = [];
for (const b of buildings) {
  const w = b.x1 - b.x0 + 1, d = b.y1 - b.y0 + 1;
  const cx = (TX(b.x0) + TX(b.x1)) / 2, cz = (TZ(b.y0) + TZ(b.y1)) / 2;
  const school = b.roof === 'Q';
  const station = b.roof === 'K';
  const hgt = school ? 3.6 : station ? 2.6 : 2.2;
  const wallCh = b.cells.map((c) => at(c[0], c[1])).find((t) => WALL[t]) || 'H';
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  town.add(g);
  buildingGroups.push(g);
  const wallMesh = mesh(box(w - 0.1, hgt, d - 0.1), mat(WALL[wallCh], { tex: wallCh === 'H' ? 'siding' : 'plaster' }), 0, hgt / 2, 0, g);
  g.userData.info = { wallMesh, wallCh, school, station, roof: b.roof, w, d, hgt, cells: b.cells };
  // 屋根：学校と駅は平ら、ほかは切妻
  const rc = ROOF[b.roof];
  if (school || station) {
    g.userData.info.roofMesh = mesh(box(w + 0.1, 0.25, d + 0.1), mat(rc), 0, hgt + 0.12, 0, g);
  } else {
    const shape = new THREE.Shape();
    shape.moveTo(-(d / 2 + 0.2), 0); shape.lineTo(0, 1.1); shape.lineTo(d / 2 + 0.2, 0); shape.lineTo(-(d / 2 + 0.2), 0);
    const rg = new THREE.ExtrudeGeometry(shape, { depth: w + 0.2, bevelEnabled: false });
    rg.translate(0, 0, -(w + 0.2) / 2);
    rg.rotateY(Math.PI / 2);
    const r = mesh(rg, mat(rc, { tex: 'roof' }), 0, hgt, 0, g);
    r.castShadow = true;
    g.userData.info.roofMesh = r;
  }
  // 正面（南側）の窓・ドア・ひさし
  const front = d / 2 - 0.04;
  for (const [x, y] of b.cells) {
    const t = at(x, y), lx = TX(x) - cx;
    if (t === 'W') {
      for (const yy of (school ? [1.2, 2.6] : [1.35])) {
        mesh(box(0.62, 0.55, 0.06), mat(0x5a5248), lx, yy, front, g, false);
        mesh(box(0.5, 0.43, 0.07), mat(0x9fd0ea, { roughness: 0.2, emissive: 0x000000 }), lx, yy, front + 0.01, g, false).userData.win = 1;
      }
    }
    if (t === 'D') {
      mesh(box(0.7, 1.15, 0.08), mat(0x6a4a34), lx, 0.58, front + 0.01, g, false);
      mesh(box(0.08, 0.08, 0.04), mat(0xe8c860), lx + 0.22, 0.6, front + 0.06, g, false);
      doors.push({ x, y: y + 1, name: PLACES[x + ',' + y] || '建物' });
    }
    if (t === 'A') {
      const col = x < 5 ? 0x3f8a5a : x < 11 ? 0x8a4a2a : x < 17 ? 0x3a6aba : 0xa03a3a;
      const aw = mesh(box(1, 0.08, 0.7), mat(x % 2 ? col : 0xf4efe6), lx, 1.7, front + 0.32, g);
      aw.rotation.x = 0.35;
    }
  }
  // 看板
  if (station) {
    mesh(box(2.4, 0.5, 0.1), mat(0xf4f2ea), 0, hgt - 0.45, front + 0.05, g, false);
    mesh(box(2.2, 0.08, 0.11), mat(0x2a6aaa), 0, hgt - 0.38, front + 0.06, g, false);
    mesh(box(2.2, 0.08, 0.11), mat(0xc83a3a), 0, hgt - 0.55, front + 0.06, g, false);
  }
  if (school) {
    const clock = mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 16), mat(0xf4f2ea), 0, hgt - 0.2, front + 0.06, g, false);
    clock.rotation.x = Math.PI / 2;
    mesh(box(0.06, 0.32, 0.02), mat(0x333333), 0, hgt - 0.08, front + 0.12, g, false);
  }
}

/* ---------- 木・花・小物 ---------- */
const trees = [];
const trunkGeo = new THREE.CylinderGeometry(0.1, 0.14, 0.8, 6);
const canopyGeo = REAL ? new THREE.IcosahedronGeometry(0.55, 3) : new THREE.IcosahedronGeometry(0.55, 0);
const canopyGeo2 = REAL ? new THREE.IcosahedronGeometry(0.38, 3) : new THREE.IcosahedronGeometry(0.38, 0);
// リアル寄り：葉のかたまりを少しでこぼこにする
if (REAL) for (const gg of [canopyGeo, canopyGeo2]) { const a = gg.attributes.position; for (let i = 0; i < a.count; i++) { const k = 1 + Math.sin(a.getX(i) * 9) * 0.06 + Math.cos(a.getY(i) * 11 + a.getZ(i) * 7) * 0.06; a.setXYZ(i, a.getX(i) * k, a.getY(i) * k, a.getZ(i) * k); } gg.computeVertexNormals(); }
const LEAF = REAL ? { tex: 'leaf' } : {};
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const t = at(x, y);
  if (t === 'T') {
    const g = new THREE.Group();
    const s = 0.85 + ((x * 31 + y * 17) % 7) / 20;
    g.position.set(TX(x), 0, TZ(y)); g.scale.setScalar(s); g.rotation.y = (x * 13 + y * 7) % 6;
    mesh(trunkGeo, mat(0x6a4630, { tex: 'bark' }), 0, 0.4, 0, g);
    const c1 = mesh(canopyGeo, mat(0xf5b8cc, LEAF), 0, 1.05, 0, g);
    const c2 = mesh(canopyGeo2, mat(0xe594ae, LEAF), 0.22, 1.45, 0.1, g);
    if (REAL) { g.scale.multiplyScalar(1.35); }
    const snow = mesh(new THREE.ConeGeometry(0.45, 0.25, 6), mat(0xffffff), 0, 1.0, 0, g);
    snow.visible = false;
    town.add(g);
    trees.push({ c1, c2, snow, k: (x + y) % 3, g, x, y });
  }
  if (t === 'F') {
    for (let i = 0; i < 4; i++) {
      const f = mesh(new THREE.IcosahedronGeometry(0.07, 0), mat([0xf06a8a, 0xffd23a, 0xf6a0c0, 0xff7a5c][i]), TX(x) + ((i * 37) % 7 - 3) / 9, 0.12, TZ(y) + ((i * 53) % 7 - 3) / 9, town, false);
      f.userData.flower = 1;
    }
  }
  if (t === 'b') {
    const g = new THREE.Group(); g.position.set(TX(x), 0, TZ(y)); town.add(g); g.userData.kind = 'b';
    mesh(box(0.9, 0.06, 0.32), mat(0x9a6a3a), 0, 0.32, 0, g);
    mesh(box(0.9, 0.25, 0.05), mat(0x8a5a30), 0, 0.5, -0.15, g);
    mesh(box(0.06, 0.32, 0.3), mat(0x4a4a4a), -0.38, 0.16, 0, g);
    mesh(box(0.06, 0.32, 0.3), mat(0x4a4a4a), 0.38, 0.16, 0, g);
  }
  if (t === 'v') {
    const g = new THREE.Group(); g.position.set(TX(x), 0, TZ(y)); town.add(g);
    mesh(box(0.7, 1.4, 0.55), mat(0xc83a3a), 0, 0.7, 0, g);
    mesh(box(0.55, 0.5, 0.05), mat(0xdfe8f0, { emissive: 0x334455 }), 0, 1.0, 0.28, g, false);
  }
  if (t === 'L') {
    mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6), mat(0x4a4a52), TX(x), 1.1, TZ(y), town).userData.kind = 'L';
    const lamp = mesh(box(0.3, 0.2, 0.3), mat(0xfff2c0, { emissive: 0x000000 }), TX(x), 2.2, TZ(y), town);
    lamp.userData.lamp = 1; lamp.userData.kind = 'L';
  }
  if (t === 'P') {
    mesh(box(0.9, 0.7, 0.06), mat(0x8a5a30), TX(x), 0.95, TZ(y), town);
    mesh(box(0.78, 0.58, 0.07), mat(0xe8dcc0), TX(x), 0.95, TZ(y) + 0.01, town, false);
    mesh(box(0.06, 0.6, 0.06), mat(0x5a3a24), TX(x) - 0.38, 0.3, TZ(y), town);
    mesh(box(0.06, 0.6, 0.06), mat(0x5a3a24), TX(x) + 0.38, 0.3, TZ(y), town);
  }
  if (t === '#') {
    mesh(box(1, 0.08, 0.06), mat(0xf6f6f6), TX(x), 0.45, TZ(y), town);
    mesh(box(1, 0.08, 0.06), mat(0xf6f6f6), TX(x), 0.25, TZ(y), town);
    mesh(box(0.08, 0.55, 0.08), mat(0xffffff), TX(x), 0.28, TZ(y), town);
  }
}

/* ---------- キャラクター（ローポリのちびキャラ） ---------- */
function makeChar(L) {
  if (REAL) return makeRealChar(L);
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const cl = new THREE.Color(L.col || '#4f7fbf').getHex();
  const hair = new THREE.Color(L.hair || '#1f1b24').getHex();
  const skin = new THREE.Color(L.skin || '#f2c9a0').getHex();
  const legL = mesh(box(0.13, 0.3, 0.14), mat(0x3a3a48), -0.09, 0.15, 0, body);
  const legR = mesh(box(0.13, 0.3, 0.14), mat(0x3a3a48), 0.09, 0.15, 0, body);
  const torso = mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.42, 7), mat(cl), 0, 0.5, 0, body);
  const armL = mesh(box(0.09, 0.32, 0.1), mat(cl), -0.26, 0.52, 0, body);
  const armR = mesh(box(0.09, 0.32, 0.1), mat(cl), 0.26, 0.52, 0, body);
  [armL, armR].forEach((a) => { a.geometry = a.geometry.clone(); a.geometry.translate(0, -0.12, 0); a.position.y += 0.12; });
  const head = new THREE.Group(); head.position.y = 0.98; body.add(head);
  mesh(new THREE.IcosahedronGeometry(0.27, 1), mat(skin), 0, 0, 0, head);
  // 目とほっぺ
  mesh(box(0.05, 0.08, 0.02), mat(0x2a2028), -0.09, 0.0, 0.255, head, false);
  mesh(box(0.05, 0.08, 0.02), mat(0x2a2028), 0.09, 0.0, 0.255, head, false);
  mesh(box(0.06, 0.03, 0.02), mat(0xf0a0a0), -0.15, -0.08, 0.235, head, false);
  mesh(box(0.06, 0.03, 0.02), mat(0xf0a0a0), 0.15, -0.08, 0.235, head, false);
  // 髪
  const hm = mat(hair);
  const cap = mesh(new THREE.SphereGeometry(0.29, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hm, 0, 0.03, -0.02, head);
  cap.rotation.x = -0.25;
  if (L.style === 'long') mesh(box(0.5, 0.5, 0.16), hm, 0, -0.18, -0.18, head);
  if (L.style === 'bob') mesh(box(0.58, 0.3, 0.4), hm, 0, -0.06, -0.06, head);
  if (L.style === 'tied') { mesh(new THREE.IcosahedronGeometry(0.11, 0), hm, 0, 0.12, -0.3, head); }
  if (L.style === 'bun') mesh(new THREE.IcosahedronGeometry(0.13, 0), hm, 0, 0.3, -0.12, head);
  if (L.style === 'spiky') for (let i = 0; i < 5; i++) { const s = mesh(new THREE.ConeGeometry(0.07, 0.18, 4), hm, -0.16 + i * 0.08, 0.27, -0.02, head); s.rotation.z = (i - 2) * -0.3; }
  if (L.acc === 'glasses') { mesh(box(0.34, 0.03, 0.02), mat(0x222222), 0, 0.02, 0.27, head, false); }
  if (L.acc === 'beard') mesh(box(0.3, 0.14, 0.1), mat(0xdcd8d0), 0, -0.19, 0.18, head);
  if (L.acc === 'camera') mesh(box(0.18, 0.12, 0.1), mat(0x333333), 0, 0.45, 0.2, body);
  if (L.acc === 'band') mesh(box(0.56, 0.06, 0.56), mat(0xd04a4a), 0, 0.14, 0, head);
  if (L.old) { torso.scale.set(1.05, 0.95, 1.05); }
  // 影（足もと）
  const sh = new THREE.Mesh(new THREE.CircleGeometry(0.28, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.015; root.add(sh);
  root.userData = { legL, legR, armL, armR, body, head, t: 0 };
  return root;
}
// リアル寄りの人：7頭身くらい、なめらかな形
function makeRealChar(L) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const cl = new THREE.Color(L.col || '#4f7fbf').getHex();
  const hair = new THREE.Color(L.hair || '#1f1b24').getHex();
  const skin = new THREE.Color(L.skin || '#f2c9a0').getHex();
  const cloth = mat(cl, { tex: 'cloth' }), pants = mat(L.old ? 0x4a4438 : 0x2e3140, { tex: 'cloth' }), sk = mat(skin, { roughness: 0.6 }), hm = mat(hair, { roughness: 0.5 });
  const shoe = mat(0x2a2420, { roughness: 0.4 });
  const limb = (r, len, m, x, y, parent) => { const g = new THREE.CapsuleGeometry(r, len, 4, 10); g.translate(0, -len / 2 - r, 0); return mesh(g, m, x, y, 0, parent); };
  const legL = limb(0.055, 0.4, pants, -0.065, 0.52, body), legR = limb(0.055, 0.4, pants, 0.065, 0.52, body);
  mesh(box(0.09, 0.05, 0.16), shoe, 0, -0.5, 0.03, legL); mesh(box(0.09, 0.05, 0.16), shoe, 0, -0.5, 0.03, legR);
  mesh(new THREE.CapsuleGeometry(0.1, 0.12, 4, 12), pants, 0, 0.56, 0, body).scale.set(1.25, 1, 0.9);
  const torso = mesh(new THREE.CapsuleGeometry(0.12, 0.24, 4, 12), cloth, 0, 0.8, 0, body); torso.scale.set(1.2, 1, 0.8);
  const armL = limb(0.04, 0.34, cloth, -0.17, 0.97, body), armR = limb(0.04, 0.34, cloth, 0.17, 0.97, body);
  mesh(new THREE.SphereGeometry(0.038, 10, 8), sk, 0, -0.43, 0, armL); mesh(new THREE.SphereGeometry(0.038, 10, 8), sk, 0, -0.43, 0, armR);
  mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.08, 10), sk, 0, 1.02, 0, body);
  const head = new THREE.Group(); head.position.y = 1.13; body.add(head);
  const hd = mesh(new THREE.SphereGeometry(0.1, 20, 16), sk, 0, 0, 0, head); hd.scale.set(0.92, 1.1, 1);
  mesh(new THREE.SphereGeometry(0.012, 8, 6), mat(0x1a1418, { roughness: 0.2 }), -0.035, 0.01, 0.092, head, false);
  mesh(new THREE.SphereGeometry(0.012, 8, 6), mat(0x1a1418, { roughness: 0.2 }), 0.035, 0.01, 0.092, head, false);
  mesh(new THREE.SphereGeometry(0.014, 8, 6), sk, 0, -0.02, 0.1, head, false);
  // 髪
  const cap = mesh(new THREE.SphereGeometry(0.108, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hm, 0, 0.012, -0.008, head); cap.scale.set(0.97, 1.12, 1.06); cap.rotation.x = -0.3;
  if (L.style === 'long') { const h2 = mesh(new THREE.CapsuleGeometry(0.09, 0.16, 4, 12), hm, 0, -0.09, -0.04, head); h2.scale.set(1.15, 1, 0.75); }
  if (L.style === 'bob') { const h2 = mesh(new THREE.SphereGeometry(0.115, 16, 12), hm, 0, -0.02, -0.02, head); h2.scale.set(1.02, 0.95, 1); }
  if (L.style === 'tied') mesh(new THREE.CapsuleGeometry(0.03, 0.12, 4, 8), hm, 0, -0.04, -0.12, head);
  if (L.style === 'bun') mesh(new THREE.SphereGeometry(0.045, 12, 10), hm, 0, 0.1, -0.07, head);
  if (L.style === 'spiky') for (let i = 0; i < 6; i++) { const sp = mesh(new THREE.ConeGeometry(0.025, 0.07, 6), hm, -0.06 + i * 0.024, 0.1, 0.01 - (i % 2) * 0.03, head); sp.rotation.z = (i - 2.5) * -0.25; }
  if (L.acc === 'glasses') { const gl = mat(0x222222, { roughness: 0.3 }); mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14), gl, -0.035, 0.01, 0.1, head, false); mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14), gl, 0.035, 0.01, 0.1, head, false); }
  if (L.acc === 'beard') { const b = mesh(new THREE.SphereGeometry(0.07, 12, 10), mat(0xdcd8d0), 0, -0.07, 0.04, head); b.scale.set(1, 0.8, 0.8); }
  if (L.acc === 'camera') mesh(box(0.1, 0.07, 0.06), mat(0x222222, { roughness: 0.3 }), 0, 0.82, 0.12, body);
  if (L.acc === 'band') { const t = mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 20), mat(0xd04a4a), 0, 0.05, 0, head, false); t.rotation.x = Math.PI / 2; }
  if (L.old) body.rotation.x = 0.08;
  const sh = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.12 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.015; root.add(sh);
  root.userData = { legL, legR, armL, armR, body, head, t: 0 };
  return root;
}
function animate(ch, moving, dt) {
  if (ch.userData.anim) { ch.userData.anim(moving, dt); return; }
  const u = ch.userData;
  u.t += dt * (moving ? 10 : 2);
  const s = moving ? Math.sin(u.t) * (REAL ? 0.45 : 0.6) : 0;
  u.legL.rotation.x = s; u.legR.rotation.x = -s;
  u.armL.rotation.x = -s * 0.8; u.armR.rotation.x = s * 0.8;
  u.body.position.y = moving ? Math.abs(Math.sin(u.t)) * (REAL ? 0.025 : 0.06) : Math.sin(u.t) * 0.01;
}

/* ---------- 人 ---------- */
const NPCS = [
  { name: '湊', x: 4, y: 15, look: { hair: '#7a4a2a', style: 'spiky', col: '#e0703a', acc: 'band' }, lines: ['よう！ 聞いてくれ、Gコード、ついに押さえられるようになった。……あ、元から弾けたわ。', '俺の伝説、どこから始めようかな。やっぱ武道館？ いや、まずは駅前か。'] },
  { name: '葵', x: 9, y: 21, look: { hair: '#8f8c9c', style: 'bob', col: '#6c7a8a', acc: 'camera' }, lines: ['……ん。光、きれいだったから。', '今日は、マンホールを七枚撮った。この町のマンホール、いい顔してる。'] },
  { name: '七海', x: 27, y: 15, look: { hair: '#231d28', style: 'long', col: '#2f3d66', acc: 'glasses' }, lines: ['図書館ってどっちだっけ。……知ってる。知ってるけど、聞いただけ。', 'この参考書、もう三周目なんだ。四周目は、逆から読む。'] },
  { name: 'ゴロウさん', x: 6, y: 18, look: { hair: '#d9d4ca', style: 'spiky', col: '#7a6a3a', acc: 'beard', old: 1 }, lines: ['わしは町の見張り番、ゴロウだ。今日は、何かが起きる。わしにはわかる。', 'バナナは体にいいんだぞ。'] },
  { name: '近所のおばあさん', x: 10, y: 15, look: { hair: '#cccccc', style: 'bun', col: '#7a5a8a', old: 1 }, lines: ['桜はね、散るから見に来るんだよ。'] },
  { name: '公園の小学生', x: 11, y: 18, look: { hair: '#7a4a2a', style: 'spiky', col: '#e0b040' }, lines: ['ねえねえ、大人になったら何になるの？'], small: 1 },
  { name: '駅へ急ぐ会社員', x: 21, y: 11, look: { hair: '#3a2a24', style: 'short', col: '#3a3d52', old: 1 }, lines: ['若いうちは迷っていいんだよ。……俺も、まだ迷ってるけど。'] },
  { name: '川沿いの大学生', x: 18, y: 21, look: { hair: '#1f1b24', style: 'long', col: '#8a6aa0' }, lines: ['川の音って、なんか落ち着くよね。'] },
];
for (const n of NPCS) {
  n.obj = makeChar(n.look);
  n.obj.position.set(TX(n.x), 0, TZ(n.y));
  if (n.small) n.obj.scale.setScalar(0.75);
  n.obj.rotation.y = (n.x * 5) % 6;
  scene.add(n.obj);
}

/* ---------- 主人公 ---------- */
const me = { x: TX(3), z: TZ(6), dir: 0, look: { hair: '#1f1b24', style: 'short', col: '#2b3352' } };
try {
  // 2D版のセーブから見た目を借りる
  for (let i = 0; i < 3; i++) {
    const s = JSON.parse(localStorage.getItem('mada-save-' + i) || 'null');
    if (s && s.look) {
      const HAIRS = { 黒: '#1f1b24', こげ茶: '#4a3022', 明るい茶: '#9a6236', グレー: '#8f8c9c', 金色: '#d9b45a', 赤: '#a8433a', 青: '#3a5a9a', 白: '#e8e4dc' };
      const STY = { 短め: 'short', 長め: 'long', ボブ: 'bob', 結んでいる: 'tied', はねている: 'spiky' };
      me.look = { hair: HAIRS[s.look.hair] || '#1f1b24', style: STY[s.look.style] || 'short', col: '#2b3352', skin: s.look.skin, acc: s.look.acc };
      me.name = s.name;
      break;
    }
  }
} catch (e) {}
let player = makeChar(me.look);
scene.add(player);

/* ---------- 当たり判定 ---------- */
function solidAt(px, pz) {
  const x = Math.floor(px + W / 2), y = Math.floor(pz + H / 2);
  if (SOLID.has(at(x, y))) return true;
  for (const n of NPCS) { const dx = n.obj.position.x - px, dz = n.obj.position.z - pz; if (dx * dx + dz * dz < 0.2) return true; }
  return false;
}
const R = 0.22;
function canStand(px, pz) {
  return !solidAt(px - R, pz - R) && !solidAt(px + R, pz - R) && !solidAt(px - R, pz + R) && !solidAt(px + R, pz + R);
}

/* ---------- 操作 ---------- */
const keys = {};
addEventListener('keydown', (e) => { keys[e.key] = true; if (e.key === ' ' || e.key === 'Enter' || e.key === 'z') { e.preventDefault(); act(); } });
addEventListener('keyup', (e) => { keys[e.key] = false; });
// バーチャルスティック
const stick = document.getElementById('stick'), knob = document.getElementById('knob');
let sx = 0, sy = 0, sid = null, so = null;
stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; stick.setPointerCapture(sid); const r = stick.getBoundingClientRect(); so = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; moveStick(e); });
stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) moveStick(e); });
const endStick = (e) => { if (e.pointerId !== sid) return; sid = null; sx = sy = 0; knob.style.transform = ''; };
stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);
function moveStick(e) {
  let dx = e.clientX - so.x, dy = e.clientY - so.y; const l = Math.hypot(dx, dy), m = so.r * 0.8;
  if (l > m) { dx = (dx / l) * m; dy = (dy / l) * m; }
  sx = dx / m; sy = dy / m; target = null;
  knob.style.transform = `translate(${dx}px,${dy}px)`;
}
// 画面をドラッグして視点を回す／タップでそこへ歩く
let camYaw = 0, camYawT = 0, drag = null, target = null;
const ray = new THREE.Raycaster(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: camYawT, moved: false }; });
addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 8) drag.moved = true; if (drag.moved) { camYawT = drag.yaw - dx * 0.008; manualT = performance.now(); } });
addEventListener('pointerup', (e) => {
  if (!drag) return; const d = drag; drag = null;
  if (d.moved || dlgOpen) return;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hits = ray.intersectObjects(NPCS.map((n) => n.obj), true);
  if (hits.length) { let o = hits[0].object; while (o && !NPCS.some((n) => n.obj === o)) o = o.parent; const n = NPCS.find((n) => n.obj === o); if (n) { target = { x: n.obj.position.x, z: n.obj.position.z, npc: n }; return; } }
  const p = new THREE.Vector3();
  if (ray.ray.intersectPlane(groundPlane, p)) target = { x: p.x, z: p.z };
});
let manualT = 0;
document.getElementById('bA').addEventListener('click', act);
document.getElementById('rotL').addEventListener('click', () => { camYawT += Math.PI / 4; manualT = performance.now(); });
document.getElementById('rotR').addEventListener('click', () => { camYawT -= Math.PI / 4; manualT = performance.now(); });

/* ---------- 話す ---------- */
const dlg = document.getElementById('dlg'), dlgName = document.getElementById('dlgName'), dlgText = document.getElementById('dlgText');
let dlgOpen = false, talking = null;
function say(name, text) { dlgOpen = true; dlg.hidden = false; dlgName.textContent = name; dlgText.textContent = text; }
dlg.addEventListener('click', () => { dlgOpen = false; dlg.hidden = true; talking = null; });
function nearNpc() {
  let best = null, bd = 1.6;
  for (const n of NPCS) { const d = Math.hypot(n.obj.position.x - me.x, n.obj.position.z - me.z); if (d < bd) { bd = d; best = n; } }
  return best;
}
function act() {
  if (dlgOpen) { dlg.click(); return; }
  const n = nearNpc();
  if (n) { talking = n; n.i = ((n.i || 0) + 1) % n.lines.length; say(n.name, n.lines[n.i]); return; }
  const fx = me.x + Math.sin(me.dir) * 0.8, fz = me.z + Math.cos(me.dir) * 0.8;
  const x = Math.floor(fx + W / 2), y = Math.floor(fz + H / 2);
  const dr = doors.find((d) => d.x === x && (d.y === y || d.y - 1 === y));
  if (dr) { say(dr.name, '（試作版では、まだ中に入れません。町の中だけ歩けます）'); return; }
  const t = at(x, y);
  const look = { b: '公園のベンチ。座ると、町の音がよく聞こえる。', v: '自販機。あたりが出る……気がする。', '~': '川の流れを見ている。', P: '駅前の掲示板。ボランティアや講座の貼り紙。', L: '古い街灯。夜になると灯る。', T: '大きな木。' }[t];
  if (look) say('', look);
}

/* ---------- 季節と時間 ---------- */
let SE = 0, evening = false;
const partGeo = new THREE.BufferGeometry();
const PN = 260, pp = new Float32Array(PN * 3), pv = [];
for (let i = 0; i < PN; i++) { pp[i * 3] = (Math.random() - 0.5) * 30; pp[i * 3 + 1] = Math.random() * 10; pp[i * 3 + 2] = (Math.random() - 0.5) * 30; pv.push(0.4 + Math.random()); }
partGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
const partMat = new THREE.PointsMaterial({ size: 0.12, color: 0xffc4d6, transparent: true, opacity: 0.9 });
const parts = new THREE.Points(partGeo, partMat);
scene.add(parts);
function setSeason(se) {
  SE = se; const C = SEASON_COL[se];
  groundMeshes.grass.material = mat(C.grass, { tex: 'grass' }); groundMeshes.grass2.material = mat(C.grass2, { tex: 'grass' });
  groundMeshes.path.material = mat(se === 3 ? 0xe4e2de : 0xd6c6a6, { tex: 'paving' });
  for (const t of trees) {
    const bare = !C.canopy;
    t.c1.visible = t.c2.visible = !bare; t.snow.visible = bare;
    if (!bare) { t.c1.material = mat(C.canopy[t.k], LEAF); t.c2.material = mat(C.canopy[(t.k + 1) % 3], LEAF); }
  }
  scene.traverse((o) => { if (o.userData.flower) o.visible = se !== 3; });
  parts.visible = !!C.part; if (C.part) { partMat.color.setHex(C.part); partMat.size = se === 3 ? 0.14 : 0.1; }
  applySky();
  if (HOOK.season) HOOK.season(se);
  document.querySelectorAll('#seasons button').forEach((b, i) => b.classList.toggle('on', i === se));
}
function applySky() {
  const C = SEASON_COL[SE];
  const sky = new THREE.Color(evening ? 0xf2a07a : C.sky), fog = new THREE.Color(evening ? 0xe9a888 : C.fog);
  if (REAL) {
    // 上が濃く、地平線が明るい空
    const c = document.createElement('canvas'); c.width = 2; c.height = 256; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    const top = sky.clone().offsetHSL(0, 0.08, -0.18);
    gr.addColorStop(0, '#' + top.getHexString()); gr.addColorStop(0.75, '#' + sky.getHexString()); gr.addColorStop(1, '#' + fog.getHexString());
    g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    scene.background = t; scene.fog = new THREE.Fog(fog, 18, 60);
  } else { scene.background = sky; scene.fog = new THREE.Fog(fog, 22, 48); }
  sun.color.setHex(evening ? 0xffb07a : 0xfff2dc); sun.intensity = evening ? 1.5 : 2.2;
  hemi.intensity = evening ? 0.9 : 1.4;
  scene.traverse((o) => {
    if (o.userData.lamp) o.material = mat(0xfff2c0, { emissive: evening ? 0xffd27a : 0x000000 });
    if (o.userData.win) o.material = mat(evening ? 0xffe0a0 : 0x9fd0ea, { roughness: 0.2, emissive: evening ? 0x8a6a2a : 0x000000 });
  });
  if (HOOK.sky) HOOK.sky();
}
document.querySelectorAll('#seasons button').forEach((b, i) => b.addEventListener('click', () => setSeason(i)));
document.getElementById('bEve').addEventListener('click', (e) => { evening = !evening; e.target.textContent = evening ? '昼にする' : '夕方にする'; applySky(); });

/* ---------- 視界をさえぎる建物を透かす ---------- */
const fadeRay = new THREE.Raycaster();
const fadeDir = new THREE.Vector3();
let faded = [];
function fadeBetween() {
  for (const g of faded) g.traverse((o) => { if (o.isMesh) { o.material = o.userData.solidMat; } });
  faded = [];
  const head = new THREE.Vector3(me.x, 0.8, me.z);
  fadeDir.subVectors(head, camera.position);
  const len = fadeDir.length(); fadeDir.normalize();
  fadeRay.set(camera.position, fadeDir); fadeRay.far = len - 0.5;
  const hits = fadeRay.intersectObjects(buildingGroups, true);
  for (const h of hits) {
    let g = h.object; while (g.parent && !buildingGroups.includes(g)) g = g.parent;
    if (faded.includes(g)) continue;
    faded.push(g);
    g.traverse((o) => { if (o.isMesh) { o.userData.solidMat = o.userData.solidMat || o.material; o.material = ghost(o.material); } });
  }
}
const GHOSTS = new Map();
function ghost(m) { if (!GHOSTS.has(m)) { const g = m.clone(); g.transparent = true; g.opacity = 0.28; g.depthWrite = false; GHOSTS.set(m, g); } return GHOSTS.get(m); }

/* ---------- ループ ---------- */
const clock = new THREE.Clock();
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let fpsT = 0, fpsN = 0;
const fpsEl = document.getElementById('fps');
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  // 入力（カメラの向きを基準に動く）
  let ix = sx, iz = sy;
  if (keys.ArrowLeft || keys.a) ix -= 1; if (keys.ArrowRight || keys.d) ix += 1;
  if (keys.ArrowUp || keys.w) iz -= 1; if (keys.ArrowDown || keys.s) iz += 1;
  let mx = 0, mz = 0;
  if (!dlgOpen && (ix || iz)) {
    const l = Math.min(1, Math.hypot(ix, iz)) / (Math.hypot(ix, iz) || 1);
    const cy = Math.cos(camYaw), sy2 = Math.sin(camYaw);
    mx = (ix * cy + iz * sy2) * l; mz = (-ix * sy2 + iz * cy) * l; target = null;
  } else if (!dlgOpen && target) {
    const dx = target.x - me.x, dz = target.z - me.z, l = Math.hypot(dx, dz);
    if (l < (target.npc ? 1.1 : 0.15)) { const n = target.npc; target = null; if (n) { me.dir = Math.atan2(dx, dz); act(); } }
    else { mx = dx / l; mz = dz / l; }
  }
  const moving = !!(mx || mz);
  if (moving) {
    const sp = (HOOK.speed || 3.2) * dt;
    const nx = me.x + mx * sp, nz = me.z + mz * sp;
    if (canStand(nx, me.z)) me.x = nx; else if (target) target = null;
    if (canStand(me.x, nz)) me.z = nz;
    const want = Math.atan2(mx, mz);
    let d = want - me.dir; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    me.dir += d * Math.min(1, dt * 12);
    // 後ろから追いかける：しばらく手動で回していなければ、カメラが背中側へ回りこむ
    if (performance.now() - manualT > 1500) {
      let cd = (me.dir + Math.PI) - camYawT; while (cd > Math.PI) cd -= Math.PI * 2; while (cd < -Math.PI) cd += Math.PI * 2;
      camYawT += cd * Math.min(1, dt * 1.6);
    }
  }
  player.position.set(me.x, 0, me.z); player.rotation.y = me.dir;
  animate(player, moving, dt);
  // NPCはこっちが近づくと振り向く
  for (const n of NPCS) {
    const d = Math.hypot(n.obj.position.x - me.x, n.obj.position.z - me.z);
    if (d < 2.2) { const want = Math.atan2(me.x - n.obj.position.x, me.z - n.obj.position.z); let dd = want - n.obj.rotation.y; while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2; n.obj.rotation.y += dd * Math.min(1, dt * 6); }
    animate(n.obj, false, dt);
  }
  // カメラ
  camYaw += (camYawT - camYaw) * Math.min(1, dt * 6);
  const dist = REAL ? (talking ? 4.4 : 6.6) : (talking ? 4.2 : 5.2), hgt = REAL ? (talking ? 3.2 : 5.4) : (talking ? 4.2 : 7.2);
  if (talking && REAL) {
    // 会話中：ふたりを横から見る
    const tx = talking.obj.position.x, tz = talking.obj.position.z;
    const dx = tx - me.x, dz = tz - me.z, mx2 = (me.x + tx) / 2, mz2 = (me.z + tz) / 2;
    me.dir = Math.atan2(dx, dz);
    let side = Math.atan2(dx, dz) + Math.PI / 2;
    if (Math.cos(side - camYaw) < 0) side += Math.PI;
    camYawT = side; manualT = performance.now();
    camPos.set(mx2 + Math.sin(camYaw) * 2.6, 1.6, mz2 + Math.cos(camYaw) * 2.6);
    camera.position.lerp(camPos, Math.min(1, dt * 4));
    camLook.set(mx2, 0.85, mz2);
  } else {
    camPos.set(me.x + Math.sin(camYaw) * dist, hgt, me.z + Math.cos(camYaw) * dist);
    camera.position.lerp(camPos, Math.min(1, dt * 5));
    camLook.set(me.x, REAL ? 1.1 : 0.9, me.z);
  }
  camera.lookAt(camLook);
  fadeBetween();
  if (REAL) sun.position.set(me.x + 10, 9, me.z + 5); else sun.position.set(me.x + 8, 14, me.z + 6); sun.target.position.set(me.x, 0, me.z);
  // 川と舞うもの
  const t = clock.elapsedTime;
  const pa = waterGeo.attributes.position.array;
  for (let i = 0; i < pa.length; i += 3) pa[i + 1] = waterBase[i + 1] + Math.sin(t * 1.6 + waterBase[i] * 1.3 + waterBase[i + 2] * 2) * 0.03;
  waterGeo.attributes.position.needsUpdate = true;
  if (parts.visible) {
    const a = partGeo.attributes.position.array;
    for (let i = 0; i < PN; i++) {
      a[i * 3 + 1] -= pv[i] * dt * (SE === 3 ? 0.8 : 0.5);
      a[i * 3] += Math.sin(t + i) * dt * 0.3;
      if (a[i * 3 + 1] < 0) { a[i * 3 + 1] = 9; a[i * 3] = me.x + (Math.random() - 0.5) * 30; a[i * 3 + 2] = me.z + (Math.random() - 0.5) * 30; }
    }
    partGeo.attributes.position.needsUpdate = true;
  }
  // 近くに話せる人がいたら「話す」を光らせる
  document.getElementById('bA').classList.toggle('hot', !dlgOpen && !!nearNpc());
  if (HOOK.tick) HOOK.tick(dt, moving, t);
  renderer.render(scene, camera);
  fpsN++; fpsT += dt; if (fpsT > 1) { fpsEl.textContent = Math.round(fpsN / fpsT) + ' fps'; fpsN = 0; fpsT = 0; }
  if (!window.__stopLoop) requestAnimationFrame(loop);
}
resize();
setSeason(0);
camYaw = camYawT = 0; // 最初は南（手前）から見る
camera.position.set(me.x, REAL ? 4.6 : 7.2, me.z + (REAL ? 5.6 : 5.2));
say(me.name ? `${me.name}` : '', '3Dの試作版です。灯野町を歩いてみてください。\n左下のスティックで移動、画面をドラッグで視点を回す、行きたい場所をタップでも歩けます。\n人の近くで「話す」。右上で季節と夕方を切りかえられます。');
loop();
window.__town3d = { me, setSeason, render: () => renderer.render(scene, camera), loopOnce: loop };
if (REAL) {
  import('./real.js').then(({ upgradeReal }) => upgradeReal({
    THREE, scene, renderer, camera, sun, hemi, town, groundMeshes, buildingGroups, trees, NPCS, me, HOOK, mat, TX, TZ, at, W, H, water, waterMat, parts, partMat, doors,
    get player() { return player; }, set player(p) { scene.remove(player); player = p; scene.add(p); },
    get season() { return SE; }, get evening() { return evening; },
    setSeason, applySky, say,
  })).catch((e) => { console.error(e); const l = document.getElementById('loading'); if (l) l.textContent = '素材の読みこみに失敗しました（簡易表示のままです）'; });
}
