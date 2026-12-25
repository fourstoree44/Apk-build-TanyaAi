// API key milik user + endpoint kompatibel OpenAI di /v1
import { randomBytes, createHash } from 'node:crypto';
import express from 'express';

const MAX_KEYS = 5;
const hash = (k) => createHash('sha256').update(k).digest('hex');

export function setupOpenAI({ app, raw, auth, limiter, db, today, getModels, providerOf, modelOf, local, LOCAL_ID, maxTokens, publicBase, qGlobal, qBlocked, qAddTokens, globalLimit }) {
  const limit = Number(process.env.API_DAILY_LIMIT || 200);
  raw.exec(`CREATE TABLE IF NOT EXISTS api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, hash TEXT UNIQUE NOT NULL,
    hint TEXT NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER)`);

  app.get('/api/keys', auth, async (req, res) => res.json({
    baseUrl: publicBase(req),
    models: (await getModels()).map(modelOf),
    limit, used: db.usageCount(req.user.id, `api-${today()}`),
    keys: raw.prepare('SELECT id, name, hint, created_at, used_at FROM api_keys WHERE user_id = ? ORDER BY id DESC').all(req.user.id),
  }));
  app.post('/api/keys', auth, limiter(60 * 1000, 10, 'Terlalu cepat. Tunggu sebentar.'), (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 40) || 'Tanpa nama';
    if (raw.prepare('SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ?').get(req.user.id).n >= MAX_KEYS)
      return res.status(400).json({ error: `Maksimal ${MAX_KEYS} key. Hapus yang lama dulu.` });
    const key = `tanya-${randomBytes(24).toString('hex')}`;
    raw.prepare('INSERT INTO api_keys (user_id, name, hash, hint, created_at) VALUES (?, ?, ?, ?, ?)').run(req.user.id, name, hash(key), `${key.slice(0, 10)}...${key.slice(-4)}`, Date.now());
    res.status(201).json({ key }); // cuma ditampilkan sekali; database hanya menyimpan hash
  });
  app.delete('/api/keys/:id', auth, (req, res) => {
    raw.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
    res.json({ ok: true });
  });

  // ---------- /v1 ----------
  const v1 = express.Router();
  const fail = (res, status, message, type = 'invalid_request_error') => res.status(status).json({ error: { message, type } });
  v1.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*'); // aman: autentikasi pakai header, bukan cookie
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  v1.use(limiter(60 * 1000, 60, 'Terlalu banyak permintaan. Coba lagi sebentar.'));
  v1.use((req, res, next) => {
    const k = /^Bearer\s+(tanya-[0-9a-f]{48})$/.exec(req.headers.authorization || '')?.[1];
    const row = k && raw.prepare('SELECT id, user_id FROM api_keys WHERE hash = ?').get(hash(k));
    if (!row) return fail(res, 401, 'API key salah atau sudah dihapus.', 'authentication_error');
    if (qBlocked.get(row.user_id)) return fail(res, 403, 'Akun diblokir.', 'authentication_error');
    req.key = row;
    next();
  });
  v1.use(express.json({ limit: '6mb' }));
  v1.get('/models', async (_req, res) => res.json({ object: 'list', data: (await getModels()).map((id) => ({ id: modelOf(id), object: 'model', created: 0, owned_by: providerOf(id).name })) }));

  v1.post('/chat/completions', async (req, res) => {
    const b = req.body || {};
    if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 100 || b.messages.some((m) => !m || typeof m !== 'object'))
      return fail(res, 400, '"messages" harus array berisi 1-100 pesan.');
    const models = await getModels();
    if (!models.length) return fail(res, 503, 'Belum ada model yang siap.', 'server_error');
    const want = String(b.model || '');
    const id = !want ? models[0] : models.find((x) => modelOf(x) === want) || (/^(qwen|lokal|local)/i.test(want) && models.includes(LOCAL_ID) ? LOCAL_ID : null);
    if (!id) return fail(res, 404, `Model "${want.slice(0, 80)}" tidak ada. Lihat GET /v1/models.`);
    const isLocal = id === LOCAL_ID;
    // llama-server bisa mengunduh URL gambar sendiri, jadi untuk model lokal hanya terima data:
    if (isLocal && b.messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p?.type !== 'text' && !(p?.type === 'image_url' && /^data:image\//.test(p.image_url?.url || '')))))
      return fail(res, 400, 'Model lokal hanya menerima teks dan gambar data:image/...;base64.');

    const day = today(), apiDay = `api-${day}`, uid = req.key.user_id;
    if (db.bumpUsage(uid, apiDay) > limit) { db.refundUsage(uid, apiDay); return fail(res, 429, 'Jatah API hari ini sudah habis.', 'rate_limit_error'); }
    if (globalLimit && qGlobal.get(day).n + qGlobal.get(apiDay).n > globalLimit) { db.refundUsage(uid, apiDay); return fail(res, 503, 'Server sedang penuh hari ini.', 'server_error'); }
    raw.prepare('UPDATE api_keys SET used_at = ? WHERE id = ?').run(Date.now(), req.key.id);

    const cap = isLocal ? local.maxTokens : maxTokens;
    const out = { model: modelOf(id), messages: b.messages, stream: !!b.stream, max_tokens: Math.min(Number(b.max_tokens || b.max_completion_tokens) || cap, cap) };
    for (const k of ['temperature', 'top_p', 'stop', 'tools', 'tool_choice', 'response_format', 'presence_penalty', 'frequency_penalty', 'seed', 'stream_options']) if (b[k] !== undefined) out[k] = b[k];
    const ac = new AbortController();
    res.on('close', () => ac.abort());
    let sent = 0, ok = false;
    try {
      const pv = providerOf(id);
      const up = await fetch(`${pv.base}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${pv.key()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(out), signal: AbortSignal.any([ac.signal, AbortSignal.timeout(900000)]) });
      if (!up.ok) {
        console.error('api upstream:', up.status, (await up.text().catch(() => '')).slice(0, 300));
        return fail(res, up.status === 400 ? 400 : 502, 'Model gagal menjawab. Periksa isi permintaan atau coba model lain.', 'upstream_error');
      }
      res.status(200);
      res.setHeader('Content-Type', up.headers.get('content-type') || 'application/json');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-Accel-Buffering', 'no');
      for await (const chunk of up.body) { sent += chunk.length; res.write(chunk); }
      ok = true;
      res.end();
    } catch (e) {
      if (!ac.signal.aborted) console.error('api error:', e.message);
      if (!res.headersSent) fail(res, 502, 'Model tidak bisa dihubungi.', 'server_error'); else res.end();
    } finally {
      if (!ok && !sent) db.refundUsage(uid, apiDay);
      else qAddTokens.run(day, uid, Math.ceil((JSON.stringify(b.messages.map((m) => (Array.isArray(m.content) ? m.content.filter((p) => p?.type === 'text') : m.content))).length + (b.stream ? sent / 20 : sent)) / 3.5));
    }
  });
  v1.use((_req, res) => fail(res, 404, 'Endpoint tidak ada. Yang tersedia: GET /v1/models dan POST /v1/chat/completions.'));
  v1.use((err, _req, res, _next) => fail(res, err.status || 500, 'Permintaan tidak valid.'));
  app.use('/v1', v1);
}
