// Klien MCP (Streamable HTTP) + permintaan keluar yang aman dari SSRF
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

const allowPrivate = () => process.env.ALLOW_PRIVATE_URLS === '1';
const blocked = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2002::', 16]]) blocked.addSubnet(a, p, 'ipv6');
export const isPrivate = (ip) => (net.isIPv6(ip) ? blocked.check(ip, 'ipv6') : blocked.check(ip, 'ipv4'));

// Alamat dicek saat koneksi dibuat, jadi trik ganti DNS tidak bisa dipakai menembus jaringan lokal
function guardedLookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!allowPrivate() && list.some((x) => isPrivate(x.address))) return cb(new Error('alamat jaringan lokal tidak diizinkan'));
    if (opts.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

export function checkUrl(value) {
  let u;
  try { u = new URL(value); } catch { throw new Error('URL tidak valid'); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && allowPrivate())) throw new Error('URL harus diawali https://');
  if (u.username || u.password) throw new Error('URL tidak boleh berisi username/password');
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate() && (h === 'localhost' || (net.isIP(h) && isPrivate(h)))) throw new Error('alamat jaringan lokal tidak diizinkan');
  return u;
}

// Tidak mengikuti redirect. `until` boleh menghentikan baca lebih awal (untuk SSE).
export function safeRequest(url, { method = 'GET', headers = {}, body, timeout = 20000, max = 1_500_000, until } = {}) {
  const u = checkUrl(url);
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, { method, headers: body ? { ...headers, 'Content-Length': Buffer.byteLength(body) } : headers, lookup: guardedLookup }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      const done = () => { clearTimeout(timer); resolve({ status: res.statusCode, headers: res.headers, text }); };
      res.on('data', (d) => {
        text += d;
        if (text.length > max) { req.destroy(); clearTimeout(timer); reject(new Error('respons terlalu besar')); }
        else if (until?.(text, res)) { done(); req.destroy(); }
      });
      res.on('end', done);
      res.on('error', reject);
    });
    const timer = setTimeout(() => req.destroy(new Error('waktu habis')), timeout);
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    req.end(body);
  });
}

const sseMessages = (text) => text.replace(/\r/g, '').split('\n\n').map((block) => block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n')).filter(Boolean)
  .map((d) => { try { return JSON.parse(d); } catch { return null; } }).filter(Boolean);

// Satu objek = satu sesi MCP
export function mcpSession(url, extraHeaders = {}) {
  let session = '', version = '2025-06-18', nextId = 1, ready = null;
  async function post(msg, timeout) {
    const wantId = msg.id;
    const r = await safeRequest(url, {
      method: 'POST', timeout,
      headers: { ...extraHeaders, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'User-Agent': 'tanya-ai/3', 'MCP-Protocol-Version': version, ...(session ? { 'Mcp-Session-Id': session } : {}) },
      body: JSON.stringify(msg),
      until: (t, res) => wantId != null && String(res.headers['content-type']).includes('text/event-stream') && /\r?\n\r?\n$/.test(t) && sseMessages(t).some((m) => m.id === wantId),
    });
    if (r.headers['mcp-session-id']) session = r.headers['mcp-session-id'];
    if (r.status === 401 || r.status === 403) throw new Error(`server menolak token/kunci (kode ${r.status})`);
    if (r.status >= 300) throw new Error(`server MCP membalas kode ${r.status}`);
    if (wantId == null) return null;
    let list;
    if (String(r.headers['content-type']).includes('text/event-stream')) list = sseMessages(r.text);
    else { try { list = [JSON.parse(r.text)].flat(); } catch { throw new Error('balasan bukan format MCP'); } }
    const m = list.find((x) => x.id === wantId);
    if (!m) throw new Error('server MCP tidak mengirim jawaban');
    if (m.error) throw new Error(String(m.error.message || 'error MCP').slice(0, 200));
    return m.result;
  }
  const rpc = (method, params, timeout = 30000) => post({ jsonrpc: '2.0', id: nextId++, method, params }, timeout);
  async function init() {
    const res = await rpc('initialize', { protocolVersion: version, capabilities: {}, clientInfo: { name: 'tanya-ai', version: '3.0.0' } });
    if (res?.protocolVersion) version = res.protocolVersion;
    await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, 10000);
  }
  const ensure = () => (ready ||= init().catch((e) => { ready = null; throw e; }));
  return {
    async listTools() {
      await ensure();
      const tools = []; let cursor;
      do { const r = await rpc('tools/list', cursor ? { cursor } : {}); tools.push(...(r.tools || [])); cursor = r.nextCursor; } while (cursor && tools.length < 200);
      return tools;
    },
    async callTool(name, args) {
      await ensure();
      const r = await rpc('tools/call', { name, arguments: args || {} }, 60000);
      const text = (r.content || []).map((c) => (c.type === 'text' ? c.text : c.type === 'resource' ? c.resource?.text || c.resource?.uri : c.uri || `[${c.type}]`)).filter(Boolean).join('\n');
      const out = text || (r.structuredContent ? JSON.stringify(r.structuredContent) : 'Selesai (tanpa isi).');
      return r.isError ? `Error dari alat: ${out}` : out;
    },
  };
}
