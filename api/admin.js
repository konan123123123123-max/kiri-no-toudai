// 管理用API：変な書き込み（住人・すれ違う人のひとこと・言葉・みんなの人生）を見て消す
// 使い方：Vercelの環境変数 ADMIN_PASSWORD を決めて、/admin.html から入る
// POST {pw, op:'list'} / {pw, op:'del', kind, id|raw|to} / {pw, op:'ban'|'unban', id}
const crypto = require('crypto');
const BASE = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const PW = process.env.ADMIN_PASSWORD || '';

async function redis(...args) {
  const r = await fetch(BASE, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const parse = (arr) => (arr || []).map((raw) => { try { return { raw, ...JSON.parse(raw) }; } catch (e) { return null; } }).filter(Boolean);
const idOk = (v) => /^[A-Za-z0-9-]{8,12}$/.test(String(v || ''));

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!BASE || !TOKEN) return res.status(503).json({ error: 'storage not configured' });
  if (PW.length < 8) return res.status(503).json({ error: 'ADMIN_PASSWORD（8文字以上）が未設定です' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
  const failKey = `mada:adminfail:${ip}`;
  try {
    const fails = Number(await redis('GET', failKey)) || 0;
    if (fails >= 5) return res.status(429).json({ error: '失敗が多いので10分待ってください' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    if (!same(b.pw || '', PW)) {
      await redis('INCR', failKey); await redis('EXPIRE', failKey, 600);
      return res.status(401).json({ error: 'パスワードがちがいます' });
    }
    if (b.op === 'list') {
      const flat = (h) => redis('HGETALL', h).then((a) => { const o = []; for (let i = 0; i < (a || []).length; i += 2) o.push(a[i + 1]); return parse(o); });
      const [chars, walkers, lives, msgs, bans] = await Promise.all([
        flat('mada:chars'), flat('mada:walkers'), redis('LRANGE', 'mada:lives', 0, 299).then(parse),
        redis('LRANGE', 'mada:msglog', 0, 299).then((a) => (a || []).map((line) => { try { const L = JSON.parse(line); const m = JSON.parse(L.raw); return { line, to: L.to, fromId: L.fromId, from: m.from, text: m.text, t: m.t }; } catch (e) { return null; } }).filter(Boolean)),
        redis('SMEMBERS', 'mada:ban'),
      ]);
      walkers.sort((a, c) => (c.t || 0) - (a.t || 0));
      return res.status(200).json({ chars, walkers: walkers.slice(0, 300), lives, msgs, bans: bans || [] });
    }
    if (b.op === 'del') {
      if (b.kind === 'char' && idOk(b.id)) await redis('HDEL', 'mada:chars', b.id);
      else if (b.kind === 'walker' && idOk(b.id)) await redis('HDEL', 'mada:walkers', b.id);
      else if (b.kind === 'life' && typeof b.raw === 'string') await redis('LREM', 'mada:lives', 0, b.raw);
      else if (b.kind === 'msg' && typeof b.line === 'string') {
        // b.line は msglog の1行（{to, fromId, raw}）
        const L = JSON.parse(b.line);
        if (idOk(L.to)) await redis('LREM', 'mada:msg:' + L.to, 0, L.raw);
        await redis('LREM', 'mada:msglog', 0, b.line);
      } else return res.status(400).json({ error: 'bad kind' });
      return res.status(200).json({ ok: true });
    }
    if ((b.op === 'ban' || b.op === 'unban') && idOk(b.id)) {
      await redis(b.op === 'ban' ? 'SADD' : 'SREM', 'mada:ban', b.id);
      if (b.op === 'ban') { await redis('HDEL', 'mada:chars', b.id); await redis('HDEL', 'mada:walkers', b.id); }
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'bad op' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'server' });
  }
};
