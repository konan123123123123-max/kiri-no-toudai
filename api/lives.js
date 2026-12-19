// みんなの人生（エンディングを迎えた人生の記録）を共有するAPI（Vercel Serverless Function）
// GET: 最近の人生をランダムに最大20件 / POST: 自分の人生を公開（本人が「公開する」を押したときだけ）
// 保存先: Upstash Redis のリスト mada:lives（最新300件だけ残す）
const BASE = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'mada:lives';
const KEEP = 300;
const KINDS = ['search', 'rest', 'world', 'scholar', 'maker', 'bond', 'artist', 'detour', 'ground', 'start', 'together'];
const AXES = ['adv', 'bond', 'inner', 'steady'];

async function redis(...args) {
  const r = await fetch(BASE, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

// URLやメールっぽいもの、制御文字を消して長さをそろえる
const s = (v, max) => String(v == null ? '' : v)
  .replace(/[\u0000-\u001f]/g, ' ')
  .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/gi, '')
  .trim().slice(0, max);
const n = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

function clean(b) {
  if (!b || typeof b !== 'object') return null;
  const name = s(b.name, 8);
  const kind = KINDS.includes(b.kind) ? b.kind : null;
  if (!name || !kind) return null;
  const tend = {};
  for (const k of AXES) tend[k] = n(b.tend && b.tend[k], 0, 100);
  return {
    name,
    kind,
    goal: s(b.goal, 40),
    route: (Array.isArray(b.route) ? b.route : []).slice(0, 8).map((x) => s(x, 40)).filter(Boolean),
    memories: (Array.isArray(b.memories) ? b.memories : []).slice(0, 5).map((x) => s(x, 60)).filter(Boolean),
    tend,
    type: s(b.type, 20),
    blank: n(b.blank, 0, 99),
  };
}

module.exports = async (req, res) => {
  if (!BASE || !TOKEN) return res.status(503).json({ error: 'storage not configured' });
  try {
    if (req.method === 'GET') {
      const raw = (await redis('LRANGE', KEY, 0, 99)) || [];
      const list = [];
      for (const r of raw) { try { const e = clean(JSON.parse(r)); if (e) list.push({ ...e, t: JSON.parse(r).t || 0 }); } catch (e) {} }
      // 新しい10件＋残りからランダム10件
      const head = list.slice(0, 10);
      const rest = list.slice(10).sort(() => Math.random() - 0.5).slice(0, 10);
      res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=60');
      return res.status(200).json({ lives: head.concat(rest) });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const dev = String(body.dev || '');
      if (!/^[A-Za-z0-9-]{8,64}$/.test(dev)) return res.status(400).json({ error: 'bad id' });
      if (await redis('SISMEMBER', 'mada:ban', dev.slice(0, 12))) return res.status(403).json({ error: 'banned' });
      const e = clean(body);
      if (!e) return res.status(400).json({ error: 'bad life' });
      const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      const k = `mada:lives:d:${day}:${dev}`;
      const c = await redis('INCR', k);
      if (c === 1) await redis('EXPIRE', k, 60 * 60 * 48);
      if (c > 5) return res.status(429).json({ error: 'too many' });
      await redis('LPUSH', KEY, JSON.stringify({ ...e, id: dev.slice(0, 12), t: Date.now() }));
      await redis('LTRIM', KEY, 0, KEEP - 1);
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: 'server error' });
  }
};
