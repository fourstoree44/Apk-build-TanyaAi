// Koneksi per user: server MCP, GitHub, Google Drive, Skill, dan pencarian web Keenable (lewat MCP)
import { readFileSync, readdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { mcpSession, safeRequest, checkUrl } from './mcp.js';

const MAX_SERVERS = 8, MAX_SKILLS = 30, MAX_SKILL_CHARS = 20000;

// ---------- Skill ----------
export function parseSkill(text) {
  const t = String(text).replace(/^\uFEFF/, '').replace(/\r/g, '');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(t);
  const meta = {};
  if (m) for (const line of m[1].split('\n')) { const x = /^(name|description):\s*(.*)$/.exec(line); if (x) meta[x[1]] = x[2].replace(/^["']|["']$/g, '').trim(); }
  return { name: meta.name || '', description: meta.description || '', body: (m ? m[2] : t).trim() };
}
const dir = new URL('./skills/', import.meta.url);
export const BUILTIN = readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => ({ ...parseSkill(readFileSync(new URL(f, dir), 'utf8')), key: f.slice(0, -3) }));

// ---------- Keenable lewat MCP ----------
const KEENABLE_KEY = process.env.KEENABLE_API_KEY || '';
const KEENABLE_URL = process.env.KEENABLE_MCP_URL || 'https://api.keenable.ai/mcp';
export const keenableOn = Boolean(KEENABLE_KEY);
let keen = null;
export async function keenable(tool, args) {
  keen ||= mcpSession(KEENABLE_URL, { 'X-API-Key': KEENABLE_KEY });
  try { return await keen.callTool(tool, args); } catch (e) {
    keen = mcpSession(KEENABLE_URL, { 'X-API-Key': KEENABLE_KEY }); // sesi bisa kedaluwarsa: coba sekali dengan sesi baru
    return keen.callTool(tool, args);
  }
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20);
const looksReadOnly = (t) => t.annotations?.readOnlyHint ?? /^(get|list|search|read|fetch|find|query|cari|baca|lihat)([_\-A-Z]|$)/.test(t.name);

export function setupConnect({ app, raw, auth, limiter, encrypt, decrypt, jwtSecret, appUrl }) {
  raw.exec(`
    CREATE TABLE IF NOT EXISTS mcp_servers (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL,
      token TEXT NOT NULL DEFAULT '', header TEXT NOT NULL DEFAULT 'Authorization', enabled INTEGER NOT NULL DEFAULT 1, writes INTEGER NOT NULL DEFAULT 0, tools TEXT NOT NULL DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS skills (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL, body TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1, always INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS builtin_skill_off (user_id INTEGER NOT NULL, key TEXT NOT NULL, PRIMARY KEY (user_id, key));
    CREATE TABLE IF NOT EXISTS google_tokens (user_id INTEGER PRIMARY KEY, refresh TEXT NOT NULL);
  `);
  const all = (sql, ...a) => raw.prepare(sql).all(...a);
  const get = (sql, ...a) => raw.prepare(sql).get(...a);
  const run = (sql, ...a) => raw.prepare(sql).run(...a);
  const headersFor = (row) => {
    if (!row.token) return {};
    const t = decrypt(row.token);
    return { [row.header]: row.header === 'Authorization' && !/^(bearer|token|basic)\s/i.test(t) ? `Bearer ${t}` : t };
  };
  const session = (row) => mcpSession(row.url, headersFor(row));
  const slim = (tools) => tools.slice(0, 80).map((t) => ({ name: t.name, description: String(t.description || '').slice(0, 300), inputSchema: t.inputSchema, readOnly: looksReadOnly(t) }))
    .filter((t) => JSON.stringify(t).length < 6000);
  const publicServer = (r) => {
    const tools = JSON.parse(r.tools);
    return { id: r.id, name: r.name, url: r.url, enabled: !!r.enabled, writes: !!r.writes, hasToken: !!r.token, tools: tools.map((t) => ({ name: t.name, readOnly: t.readOnly })) };
  };
  const guard = limiter(60 * 1000, 30, 'Terlalu cepat. Tunggu sebentar.');
  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

  // ---------- Server MCP ----------
  app.get('/api/mcp', auth, (req, res) => res.json(all('SELECT * FROM mcp_servers WHERE user_id = ? ORDER BY id', req.user.id).map(publicServer)));
  app.post('/api/mcp', auth, guard, async (req, res) => {
    let { name, url, token = '', header = 'Authorization', preset } = req.body || {};
    if (preset === 'github') { name = 'GitHub'; url = process.env.GITHUB_MCP_URL || 'https://api.githubcopilot.com/mcp/readonly'; header = 'Authorization'; if (!token) return bad(res, 'Tempel token GitHub dulu.'); }
    name = String(name || '').trim().slice(0, 40);
    token = String(token || '').trim();
    if (!name) return bad(res, 'Beri nama koneksinya.');
    if (typeof url !== 'string' || url.length > 500) return bad(res, 'URL tidak valid.');
    if (token.length > 2000 || /[\r\n]/.test(token)) return bad(res, 'Token tidak valid.');
    if (!/^[A-Za-z0-9-]{1,50}$/.test(header) || /^(host|content-length|transfer-encoding|connection|cookie)$/i.test(header)) return bad(res, 'Nama header tidak valid.');
    if (get('SELECT COUNT(*) AS n FROM mcp_servers WHERE user_id = ?', req.user.id).n >= MAX_SERVERS) return bad(res, `Maksimal ${MAX_SERVERS} koneksi.`);
    const row = { url: url.trim(), header, token: token ? encrypt(token) : '' };
    let tools;
    try { checkUrl(row.url); tools = slim(await session(row).listTools()); } catch (e) { return bad(res, `Gagal tersambung: ${e.message}`); }
    run('INSERT INTO mcp_servers (user_id, name, url, token, header, tools) VALUES (?, ?, ?, ?, ?, ?)', req.user.id, name, row.url, row.token, header, JSON.stringify(tools));
    res.status(201).json({ ok: true, tools: tools.length });
  });
  const mine = (req) => get('SELECT * FROM mcp_servers WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  app.patch('/api/mcp/:id', auth, (req, res) => {
    const row = mine(req);
    if (!row) return bad(res, 'Koneksi tidak ditemukan.', 404);
    const { enabled, writes } = req.body || {};
    run('UPDATE mcp_servers SET enabled = ?, writes = ? WHERE id = ?', enabled === undefined ? row.enabled : +!!enabled, writes === undefined ? row.writes : +!!writes, row.id);
    res.json({ ok: true });
  });
  app.post('/api/mcp/:id/refresh', auth, guard, async (req, res) => {
    const row = mine(req);
    if (!row) return bad(res, 'Koneksi tidak ditemukan.', 404);
    try {
      const tools = slim(await session(row).listTools());
      run('UPDATE mcp_servers SET tools = ? WHERE id = ?', JSON.stringify(tools), row.id);
      res.json({ ok: true, tools: tools.length });
    } catch (e) { bad(res, `Gagal tersambung: ${e.message}`); }
  });
  app.delete('/api/mcp/:id', auth, (req, res) => { run('DELETE FROM mcp_servers WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id); res.json({ ok: true }); });

  // ---------- Skill ----------
  const builtinOn = (uid, key) => !get('SELECT 1 FROM builtin_skill_off WHERE user_id = ? AND key = ?', uid, key);
  const listSkills = (uid) => [
    ...BUILTIN.map((s) => ({ id: s.key, name: s.name, description: s.description, body: s.body, builtin: true, enabled: builtinOn(uid, s.key), always: true })),
    ...all('SELECT id, name, description, body, enabled, always FROM skills WHERE user_id = ? ORDER BY id', uid).map((s) => ({ ...s, builtin: false, enabled: !!s.enabled, always: !!s.always })),
  ];
  app.get('/api/skills', auth, (req, res) => res.json(listSkills(req.user.id)));
  app.post('/api/skills', auth, guard, async (req, res) => {
    let { name, description, body, url, markdown, always } = req.body || {};
    if (url) {
      // Link halaman GitHub diubah ke link file mentah
      const u = String(url).trim().replace(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//, 'https://raw.githubusercontent.com/$1/$2/');
      try {
        const r = await safeRequest(u, { headers: { 'User-Agent': 'tanya-ai' }, max: 200000 });
        if (r.status !== 200) return bad(res, `Link tidak bisa diambil (kode ${r.status}).`);
        if (/^\s*<(!doctype|html)/i.test(r.text)) return bad(res, 'Itu halaman web, bukan file skill. Pakai link file .md.');
        markdown = r.text;
      } catch (e) { return bad(res, `Link tidak bisa diambil: ${e.message}`); }
    }
    if (markdown) { const p = parseSkill(markdown); name ||= p.name; description ||= p.description; body = p.body; }
    name = String(name || '').trim().slice(0, 50); description = String(description || '').trim().slice(0, 300); body = String(body || '').trim();
    if (!name) return bad(res, 'Skill butuh nama.');
    if (!body) return bad(res, 'Isi instruksi skill masih kosong.');
    if (body.length > MAX_SKILL_CHARS) return bad(res, `Instruksi maksimal ${MAX_SKILL_CHARS.toLocaleString('id-ID')} karakter.`);
    if (get('SELECT COUNT(*) AS n FROM skills WHERE user_id = ?', req.user.id).n >= MAX_SKILLS) return bad(res, `Maksimal ${MAX_SKILLS} skill.`);
    run('INSERT INTO skills (user_id, name, description, body, always) VALUES (?, ?, ?, ?, ?)', req.user.id, name, description || body.slice(0, 150), body, +!!always);
    res.status(201).json({ ok: true, name });
  });
  app.patch('/api/skills/:id', auth, (req, res) => {
    const { enabled, always } = req.body || {};
    const b = BUILTIN.find((s) => s.key === req.params.id);
    if (b) {
      if (enabled === false) run('INSERT OR IGNORE INTO builtin_skill_off (user_id, key) VALUES (?, ?)', req.user.id, b.key);
      else if (enabled === true) run('DELETE FROM builtin_skill_off WHERE user_id = ? AND key = ?', req.user.id, b.key);
      return res.json({ ok: true });
    }
    const row = get('SELECT * FROM skills WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
    if (!row) return bad(res, 'Skill tidak ditemukan.', 404);
    run('UPDATE skills SET enabled = ?, always = ? WHERE id = ?', enabled === undefined ? row.enabled : +!!enabled, always === undefined ? row.always : +!!always, row.id);
    res.json({ ok: true });
  });
  app.delete('/api/skills/:id', auth, (req, res) => { run('DELETE FROM skills WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id); res.json({ ok: true }); });

  // ---------- Google Drive (OAuth, hanya baca) ----------
  const G_ID = process.env.GOOGLE_CLIENT_ID || '', G_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
  const G_AUTH = process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
  const G_TOKEN = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
  const G_API = process.env.GOOGLE_API_URL || 'https://www.googleapis.com/drive/v3';
  const driveReady = Boolean(G_ID && G_SECRET && appUrl);
  const redirectUri = `${appUrl}/oauth/google/callback`;
  const access = new Map();
  const hasDrive = (uid) => driveReady && !!get('SELECT 1 FROM google_tokens WHERE user_id = ?', uid);
  app.get('/api/google', auth, (req, res) => res.json({ available: driveReady, connected: hasDrive(req.user.id), redirectUri: redirectUri }));
  app.post('/api/google/start', auth, guard, (req, res) => {
    if (!driveReady) return bad(res, 'Google Drive belum diaktifkan pengelola.', 503);
    const nonce = randomBytes(16).toString('hex');
    const state = jwt.sign({ g: req.user.id, n: nonce }, jwtSecret, { expiresIn: '10m' });
    // Cookie mengikat proses ini ke browser yang memulainya, supaya link izin tidak bisa dititipkan ke orang lain
    res.setHeader('Set-Cookie', `gnonce=${nonce}; HttpOnly; SameSite=Lax; Path=/oauth; Max-Age=600${appUrl.startsWith('https') ? '; Secure' : ''}`);
    const q = new URLSearchParams({ client_id: G_ID, redirect_uri: redirectUri, response_type: 'code', scope: 'https://www.googleapis.com/auth/drive.readonly', access_type: 'offline', prompt: 'consent', state });
    res.json({ url: `${G_AUTH}?${q}` });
  });
  const tokenCall = async (params) => {
    const r = await fetch(G_TOKEN, { method: 'POST', body: new URLSearchParams({ client_id: G_ID, client_secret: G_SECRET, ...params }), signal: AbortSignal.timeout(15000) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error_description || d.error || `kode ${r.status}`);
    return d;
  };
  app.get('/oauth/google/callback', async (req, res) => {
    const done = (ok) => res.redirect(`/settings.html?drive=${ok ? 1 : 0}#koneksi`);
    try {
      const { g: uid, n } = jwt.verify(String(req.query.state || ''), jwtSecret);
      const cookie = /(?:^|;\s*)gnonce=([0-9a-f]+)/.exec(req.headers.cookie || '')?.[1];
      if (!uid || cookie !== n || !req.query.code) return done(false);
      const d = await tokenCall({ code: String(req.query.code), redirect_uri: redirectUri, grant_type: 'authorization_code' });
      if (!d.refresh_token) return done(false);
      run('INSERT INTO google_tokens (user_id, refresh) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET refresh = excluded.refresh', uid, encrypt(d.refresh_token));
      access.delete(uid);
      done(true);
    } catch (e) { console.error('google oauth:', e.message); done(false); }
  });
  app.delete('/api/google', auth, (req, res) => { run('DELETE FROM google_tokens WHERE user_id = ?', req.user.id); access.delete(req.user.id); res.json({ ok: true }); });
  async function drive(uid, path) {
    let a = access.get(uid);
    if (!a || a.exp < Date.now()) {
      const row = get('SELECT refresh FROM google_tokens WHERE user_id = ?', uid);
      if (!row) throw new Error('Google Drive belum tersambung');
      const d = await tokenCall({ refresh_token: decrypt(row.refresh), grant_type: 'refresh_token' });
      a = { token: d.access_token, exp: Date.now() + (d.expires_in - 60) * 1000 };
      access.set(uid, a);
    }
    const r = await fetch(`${G_API}${path}`, { headers: { Authorization: `Bearer ${a.token}` }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`Google Drive kode ${r.status}`);
    return r;
  }
  async function driveTool(name, a, uid) {
    if (name === 'cari_drive') {
      const q = String(a.kueri || '').slice(0, 100).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const p = new URLSearchParams({ pageSize: '15', fields: 'files(id,name,mimeType,modifiedTime,webViewLink)', q: q ? `fullText contains '${q}' and trashed = false` : 'trashed = false' });
      const files = (await (await drive(uid, `/files?${p}`)).json()).files || [];
      return files.length ? files.map((f) => `${f.name} | id: ${f.id} | ${f.mimeType} | ${f.modifiedTime} | ${f.webViewLink}`).join('\n') : 'Tidak ada file yang cocok.';
    }
    const id = String(a.id || '');
    if (!/^[\w-]{5,200}$/.test(id)) return 'ID file tidak valid. Cari dulu dengan cari_drive.';
    const f = await (await drive(uid, `/files/${id}?fields=name,mimeType,size`)).json();
    const g = f.mimeType.startsWith('application/vnd.google-apps.');
    if (!g && (!/^text\/|json|xml|javascript|csv/.test(f.mimeType) || Number(f.size) > 1_000_000)) return `${f.name} (${f.mimeType}) belum bisa dibaca: hanya Google Docs/Sheets/Slides dan file teks.`;
    const path = g ? `/files/${id}/export?mimeType=${encodeURIComponent(f.mimeType.endsWith('spreadsheet') ? 'text/csv' : 'text/plain')}` : `/files/${id}?alt=media`;
    const text = await (await drive(uid, path)).text();
    const from = Math.max(0, Number(a.mulai) || 0);
    return `${f.name} [karakter ${from}-${Math.min(from + 5500, text.length)} dari ${text.length}]\n${text.slice(from, from + 5500)}`;
  }
  const DRIVE_TOOLS = [
    { type: 'function', function: { name: 'cari_drive', description: 'Cari file di Google Drive milik user. Kueri kosong = file terbaru.', parameters: { type: 'object', properties: { kueri: { type: 'string' } } } } },
    { type: 'function', function: { name: 'baca_drive', description: 'Baca isi satu file Google Drive berdasarkan id dari cari_drive.', parameters: { type: 'object', properties: { id: { type: 'string' }, mulai: { type: 'integer' } }, required: ['id'] } } },
  ];

  // ---------- Dipakai saat chat ----------
  // Menyusun alat dan instruksi untuk satu permintaan. Model lokal punya konteks kecil, jadi alat dipilih yang paling relevan.
  function forChat(uid, query, { small = false } = {}) {
    const words = String(query).toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    const map = new Map();
    const found = [];
    for (const s of all('SELECT * FROM mcp_servers WHERE user_id = ? AND enabled = 1 ORDER BY id', uid)) {
      for (const t of JSON.parse(s.tools)) {
        if (!t.readOnly && !s.writes) continue;
        const fn = `m${s.id}_${String(t.name).replace(/[^\w-]/g, '_')}`.slice(0, 64);
        const hay = `${s.name} ${t.name} ${t.description}`.toLowerCase();
        found.push({ fn, s, t, score: words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0) });
      }
    }
    found.sort((a, b) => b.score - a.score);
    const tools = [];
    let budget = small ? 3500 : 60000;
    for (const { fn, s, t } of found) {
      const def = { type: 'function', function: { name: fn, description: `[${s.name}] ${t.description}`.slice(0, small ? 160 : 300), parameters: t.inputSchema || { type: 'object', properties: {} } } };
      const size = JSON.stringify(def).length;
      if (size > budget || tools.length >= (small ? 8 : 60)) continue;
      budget -= size; tools.push(def); map.set(fn, { server: s, tool: t.name });
    }
    if (hasDrive(uid)) tools.push(...DRIVE_TOOLS);

    let prompt = '';
    const skills = listSkills(uid).filter((s) => s.enabled);
    let room = small ? 3500 : 30000;
    const onDemand = [];
    for (const s of skills) {
      const asked = String(query).toLowerCase().includes(`/${slug(s.name).replace(/_/g, '-')}`);
      if ((s.always || asked) && s.body.length <= room) { prompt += `\n\n## Skill: ${s.name}\n${s.body}`; room -= s.body.length; } else onDemand.push(s);
    }
    if (onDemand.length) {
      prompt += `\n\nSkill lain yang tersedia. Kalau tugas cocok, panggil alat pakai_skill dulu lalu ikuti isinya:\n${onDemand.map((s) => `- ${s.name}: ${s.description.slice(0, 120)}`).join('\n')}`;
      tools.push({ type: 'function', function: { name: 'pakai_skill', description: 'Ambil instruksi lengkap sebuah skill.', parameters: { type: 'object', properties: { nama: { type: 'string' } }, required: ['nama'] } } });
    }

    const label = (name) => (map.has(name) ? `${map.get(name).server.name}: ${map.get(name).tool}` : name);
    async function exec(name, a) {
      if (map.has(name)) { const { server, tool } = map.get(name); return session(server).callTool(tool, a); }
      if (name === 'cari_drive' || name === 'baca_drive') return driveTool(name, a, uid);
      if (name === 'pakai_skill') return skills.find((s) => slug(s.name) === slug(a.nama || ''))?.body || 'Skill tidak ditemukan.';
      return null;
    }
    return { tools, prompt, exec, label };
  }
  return { forChat };
}
