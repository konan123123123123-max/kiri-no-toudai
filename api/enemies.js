// みんなが作った敵を保存・配信するAPI（Vercel Serverless Function）
// 保存先: Upstash Redis（Vercel の Storage から追加すると環境変数が自動で入る）
const BASE = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'enemies';
const MAX = 500;
const PATS = ['slime', 'bat', 'wolf', 'wisp', 'golem'];

async function redis(...args) {
  const r = await fetch(BASE, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(args),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

function clean(b) {
  if (!b || typeof b !== 'object') return null;
  const name = String(b.name || '').trim().slice(0, 10);
  if (!name) return null;
  const n = (v, max) => Math.min(max, Math.max(0, parseInt(v, 10) || 0));
  return {
    name,
    pat: PATS.includes(b.pat) ? b.pat : 'slime',
    col: n(b.col, 5),
    style: n(b.style, 2),
    cry: String(b.cry || '').slice(0, 30),
  };
}

module.exports = async (req, res) => {
  if (!BASE || !TOKEN) return res.status(503).json({ error: 'storage not configured' });
  try {
    if (req.method === 'GET') {
      const flat = (await redis('HGETALL', KEY)) || [];
      const list = [];
      for (let i = 1; i < flat.length; i += 2) {
        try { const e = clean(JSON.parse(flat[i])); if (e) list.push(e); } catch (e) {}
      }
      res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
      return res.status(200).json({ enemies: list });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const id = String(body.id || '');
      if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return res.status(400).json({ error: 'bad id' });
      const e = clean(body);
      if (!e) return res.status(400).json({ error: 'bad enemy' });
      const exists = await redis('HEXISTS', KEY, id);
      if (!exists && (await redis('HLEN', KEY)) >= MAX) return res.status(429).json({ error: 'full' });
      await redis('HSET', KEY, id, JSON.stringify({ ...e, t: Date.now() }));
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: 'server error' });
  }
};
