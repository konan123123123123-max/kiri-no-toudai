// リアルタイム通信（Ably）の鍵を配るAPI
// GET /api/rt            → {rt:true/false}（ABLY_API_KEY が設定されているか）
// GET /api/rt?dev=...    → Ablyのトークンリクエスト（APIキーそのものはブラウザに渡さない）
// できること：mada: で始まるチャンネルでの送信・受信・在室表示だけ
const Ably = require('ably');
const KEY = process.env.ABLY_API_KEY;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const dev = String((req.query && req.query.dev) || '');
  if (!dev) return res.status(200).json({ rt: !!KEY });
  if (!KEY) return res.status(503).json({ error: 'realtime not configured' });
  if (!/^[A-Za-z0-9-]{8,64}$/.test(dev)) return res.status(400).json({ error: 'bad id' });
  const BASE = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (BASE && TOK) {
    try {
      const r = await fetch(BASE, { method: 'POST', headers: { Authorization: `Bearer ${TOK}` }, body: JSON.stringify(['SISMEMBER', 'mada:ban', dev.slice(0, 12)]) });
      const j = await r.json();
      if (j.result) return res.status(403).json({ error: 'banned' });
    } catch (e) {}
  }
  try {
    const rest = new Ably.Rest({ key: KEY });
    const token = await rest.auth.createTokenRequest({
      clientId: dev.slice(0, 12),
      capability: JSON.stringify({ 'mada:*': ['publish', 'subscribe', 'presence'] }),
      ttl: 60 * 60 * 1000,
    });
    return res.status(200).json(token);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'token' });
  }
};
