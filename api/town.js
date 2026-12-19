// 町のオンライン要素（Vercel Serverless Function / Upstash Redis）
//  ?t=walkers  … 他のプレイヤーの主人公（いま・最近この町を歩いている人）
//      GET  ?t=walkers&dev=..&ch=..  → 最近遊んだ人を最大8人（同じ季節の人を優先）
//      POST {dev, me:{...}}           → 自分の主人公の今の姿を登録（1台1人、上書き）
//  ?t=chars    … プレイヤーが作った住人
//      GET                            → ランダムに最大6人
//      POST {dev, ch:{...}} / {dev, del:true}
//  ?t=msg      … 出会った人に残す、ひとことの手紙
//      GET  ?t=msg&dev=..             → 自分あての言葉（最新20件）
//      POST {dev, to, from, text}
const BASE = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const WALK = 'mada:walkers', CHARS = 'mada:chars';
const DAY = 86400;

async function redis(...args) {
  const r = await fetch(BASE, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
async function pipeline(cmds) {
  const r = await fetch(BASE + '/pipeline', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(cmds) });
  return r.json();
}

// ひどい言葉はまとめて伏せる（完全ではない）
const NG = /(死ね|しね|殺す|ころす|消えろ|きえろ|ブス|ぶす|デブ|でぶ|ガイジ|ちんこ|ちんぽ|まんこ|セックス|せっくす|レイプ|fuck|shit|bitch|kill\s*you|nigg)/gi;
const s = (v, max) => String(v == null ? '' : v)
  .replace(/[\u0000-\u001f<>]/g, ' ')
  .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|\d{2,4}-?\d{2,4}-?\d{3,4}/gi, '')
  .replace(NG, '〇〇')
  .trim().slice(0, max);
const n = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
const pickOf = (v, list, d) => (list.includes(v) ? v : d);
const COLOR = /^#[0-9a-fA-F]{6}$/;
const col = (v, d) => (COLOR.test(String(v)) ? String(v) : d);
const okDev = (d) => /^[A-Za-z0-9-]{8,64}$/.test(String(d || ''));

const STYLES = ['short', 'long', 'bob', 'tied', 'spiky', 'bun'];
const CLOTHES = ['tee', 'hoodie', 'shirt', 'cardigan', 'jersey', 'uniform', 'suit', 'coat', 'apron'];
const ACCS = ['', 'glasses', 'camera', 'band', 'beard'];
const TYPES = ['陽気', 'クール', 'ふしぎ', 'おせっかい', 'ねむそう', 'まじめ', 'ロマンチスト'];
const SPOTS = ['park', 'river', 'street', 'station', 'school'];
const AXES = ['adv', 'bond', 'inner', 'steady'];

// 写真から作った48×64のドット絵（PNG）だけ受けつける
const photoOk = (p) => typeof p === 'string' && p.length < 20000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(p);
function cleanLook(l) {
  l = l || {};
  return {
    hair: col(l.hair, '#1f1b24'), style: pickOf(l.style, STYLES, 'short'), skin: col(l.skin, '#f2c9a0'),
    cl: pickOf(l.cl, CLOTHES, 'tee'), col: col(l.col, '#4f7fbf'), acc: pickOf(l.acc || '', ACCS, '') || null,
    ...(photoOk(l.photo) ? { photo: l.photo } : {}),
  };
}
function cleanWalker(b, dev) {
  if (!b || typeof b !== 'object') return null;
  const name = s(b.name, 8);
  if (!name) return null;
  return {
    id: dev.slice(0, 12), name, look: cleanLook(b.look), ch: n(b.ch, 0, 24), stage: s(b.stage, 16),
    goal: s(b.goal, 40), word: s(b.word, 40), trait: s(b.trait, 8), path: s(b.path, 10), t: Date.now(),
    start: n(b.start, 0, 9e15), axis: pickOf(b.axis, AXES, ''),
    ints: (Array.isArray(b.ints) ? b.ints : []).slice(0, 3).map((x) => s(x, 10)).filter(Boolean),
  };
}
function cleanChar(b, dev) {
  if (!b || typeof b !== 'object') return null;
  const name = s(b.name, 8);
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 3).map((x) => s(x, 40)).filter(Boolean);
  if (!name || !lines.length) return null;
  return {
    id: dev.slice(0, 12), name, role: s(b.role, 20), type: pickOf(b.type, TYPES, '陽気'),
    look: cleanLook(b.look), lines, spot: pickOf(b.spot, SPOTS, 'park'), t: Date.now(),
  };
}
async function limited(key, max) {
  const out = await pipeline([['INCR', key], ['EXPIRE', key, DAY]]);
  return Number(out && out[0] && out[0].result) > max;
}
async function sample(hash, count) {
  let flat;
  try { flat = await redis('HRANDFIELD', hash, count, 'WITHVALUES'); }
  catch (e) { flat = await redis('HGETALL', hash); }
  const out = [];
  for (let i = 1; i < (flat || []).length; i += 2) { try { out.push(JSON.parse(flat[i])); } catch (e) {} }
  return out;
}

module.exports = async (req, res) => {
  if (!BASE || !TOKEN) return res.status(503).json({ error: 'storage not configured' });
  const t = String((req.query && req.query.t) || '');
  try {
    if (req.method === 'GET') {
      const dev = String((req.query && req.query.dev) || '');
      if (t === 'walkers') {
        const q = req.query;
        const ch = n(q.ch, 0, 24), start = n(q.start, 0, 9e15), path = s(q.path, 10), axis = s(q.axis, 10);
        const ints = s(q.ints, 40).split(',').filter(Boolean);
        const me = dev.slice(0, 12);
        const now = Date.now();
        const all = (await sample(WALK, 60)).filter((w) => w && w.id !== me && now - (w.t || 0) < 30 * DAY * 1000);
        // 近い人ほど出会いやすい：いま遊んでいる／同じ年齢・季節／人生を始めた日が近い／人生（進路・傾向・好きなこと）が似ている
        all.forEach((w) => {
          w.now = now - w.t < 10 * 60 * 1000 ? 1 : 0;
          const why = [];
          let sc = Math.random() * 6;
          if (w.now) { sc += 30; why.push('now'); }
          const dc = Math.abs((w.ch || 0) - ch);
          sc += Math.max(0, 24 - dc * 6); if (dc === 0) why.push('age');
          const days = start && w.start ? Math.abs(w.start - start) / (DAY * 1000) : 99;
          sc += Math.max(0, 15 - days * 2); if (days < 2) why.push('start');
          let sim = 0;
          if (path && w.path === path && path !== 'hs') sim += 8;
          if (axis && w.axis === axis) sim += 6;
          sim += (w.ints || []).filter((x) => ints.includes(x)).length * 5;
          sc += sim; if (sim >= 10) why.push('similar');
          w.score = sc; w.why = why;
        });
        all.sort((a, b) => b.score - a.score);
        return res.status(200).json({ walkers: all.slice(0, 8).map(({ score, ...w }) => w) });
      }
      if (t === 'chars') return res.status(200).json({ chars: (await sample(CHARS, 6)).filter(Boolean) });
      if (t === 'msg') {
        if (!okDev(dev)) return res.status(400).json({ error: 'bad id' });
        const raw = (await redis('LRANGE', 'mada:msg:' + dev.slice(0, 12), 0, 19)) || [];
        const msgs = [];
        for (const r of raw) { try { msgs.push(JSON.parse(r)); } catch (e) {} }
        return res.status(200).json({ msgs });
      }
      return res.status(400).json({ error: 'bad type' });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const dev = String(body.dev || '');
      if (!okDev(dev)) return res.status(400).json({ error: 'bad id' });
      const id = dev.slice(0, 12);
      if (await redis('SISMEMBER', 'mada:ban', id)) return res.status(403).json({ error: 'banned' });
      if (t === 'walkers') {
        if (await limited(`mada:lim:w:${id}`, 300)) return res.status(429).json({ error: 'too many' });
        const w = cleanWalker(body.me, dev);
        if (!w) return res.status(400).json({ error: 'bad data' });
        await redis('HSET', WALK, id, JSON.stringify(w));
        return res.status(200).json({ ok: true });
      }
      if (t === 'chars') {
        if (await limited(`mada:lim:c:${id}`, 10)) return res.status(429).json({ error: 'too many' });
        if (body.del) { await redis('HDEL', CHARS, id); return res.status(200).json({ ok: true }); }
        const c = cleanChar(body.ch, dev);
        if (!c) return res.status(400).json({ error: 'bad data' });
        await redis('HSET', CHARS, id, JSON.stringify(c));
        return res.status(200).json({ ok: true });
      }
      if (t === 'msg') {
        const to = String(body.to || '');
        if (!/^[A-Za-z0-9-]{8,12}$/.test(to) || to === id) return res.status(400).json({ error: 'bad to' });
        if (await limited(`mada:lim:m:${id}`, 20)) return res.status(429).json({ error: 'too many' });
        const text = s(body.text, 60), from = s(body.from, 8);
        if (!text || !from) return res.status(400).json({ error: 'empty' });
        const key = 'mada:msg:' + to;
        const raw = JSON.stringify({ from, text, ch: n(body.ch, 0, 24), t: Date.now() });
        await pipeline([['LPUSH', key, raw], ['LTRIM', key, 0, 19], ['EXPIRE', key, 60 * DAY],
          ['LPUSH', 'mada:msglog', JSON.stringify({ to, fromId: id, raw })], ['LTRIM', 'mada:msglog', 0, 299]]);
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ error: 'bad type' });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'server' });
  }
};
