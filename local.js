// Model Qwen lokal: unduh model + llama-server sekali, lalu jalankan di 127.0.0.1
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, statSync, mkdirSync, renameSync, rmSync, readdirSync, chmodSync, openSync, readSync, closeSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

const env = process.env;
export const enabled = (env.LOCAL_MODEL || 'on').toLowerCase() !== 'off';
export const port = Number(env.LOCAL_PORT || 8089);
export const ctx = Number(env.LOCAL_CTX || 8192);
export const maxTokens = Number(env.LOCAL_MAX_TOKENS || 2048);
export const base = `http://127.0.0.1:${port}/v1`;
const MODEL_URL = env.LOCAL_MODEL_URL || 'https://huggingface.co/bartowski/Qwen_Qwen3.5-4B-GGUF/resolve/main/Qwen_Qwen3.5-4B-Q4_K_M.gguf';
export const name = env.LOCAL_MODEL_NAME || 'Qwen3.5 4B (lokal)';
const dir = path.resolve(env.LOCAL_DIR || './models');
const modelFile = path.join(dir, path.basename(new URL(MODEL_URL).pathname));
const RELEASE_API = env.LLAMA_RELEASE_API || 'https://api.github.com/repos/ggml-org/llama.cpp/releases/latest';

// mmproj = "mata" model: tanpa ini Qwen lokal cuma bisa baca teks
const MMPROJ_URL = env.LOCAL_MMPROJ_URL || 'https://huggingface.co/bartowski/Qwen_Qwen3.5-4B-GGUF/resolve/main/mmproj-Qwen_Qwen3.5-4B-f16.gguf';
const mmprojOn = (env.LOCAL_MMPROJ || 'on').toLowerCase() !== 'off';
const mmprojFile = path.join(dir, path.basename(new URL(MMPROJ_URL).pathname));
let visionReady = false;
export const vision = () => enabled && visionReady;

export const status = { state: enabled ? 'menunggu' : 'mati', pct: 0, msg: '' };
const set = (state, msg = '', pct = 0) => Object.assign(status, { state, msg, pct });
export const ready = () => status.state === 'siap';

async function download(url, dest, onPct) {
  const part = `${dest}.part`;
  const have = existsSync(part) ? statSync(part).size : 0;
  const res = await fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {} });
  if (res.status === 416) rmSync(part, { force: true });
  if (!res.ok) throw new Error(`unduhan gagal (kode ${res.status}) dari ${new URL(url).host}`);
  const resumed = res.status === 206;
  const total = Number(res.headers.get('content-length') || 0) + (resumed ? have : 0);
  let got = resumed ? have : 0;
  const count = async function* (src) {
    for await (const c of src) { got += c.length; if (total) onPct(Math.floor((got / total) * 100)); yield c; }
  };
  await pipeline(Readable.fromWeb(res.body), count, createWriteStream(part, { flags: resumed ? 'a' : 'w' }));
  if (total && got !== total) throw new Error('unduhan terpotong, akan dilanjutkan');
  renameSync(part, dest);
}

function isGguf(file) {
  const b = Buffer.alloc(4), fd = openSync(file, 'r');
  try { readSync(fd, b, 0, 4, 0); } finally { closeSync(fd); }
  return b.toString() === 'GGUF';
}

function findBin(root) {
  if (!existsSync(root)) return null;
  for (const e of readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, e.name);
    if (e.isDirectory()) { const f = findBin(p); if (f) return f; }
    else if (e.name === 'llama-server') return p;
  }
  return null;
}

async function getBinary() {
  if (env.LLAMA_BIN) return env.LLAMA_BIN;
  const binDir = path.join(dir, 'llama');
  const found = findBin(binDir);
  if (found) return found;
  const arch = { x64: 'x64', arm64: 'arm64' }[process.arch];
  if (process.platform !== 'linux' || !arch) throw new Error('unduh otomatis cuma untuk Linux x64/arm64. Isi LLAMA_BIN di .env');
  set('unduh', 'mengunduh llama-server');
  let url = env.LLAMA_URL;
  if (!url) {
    const r = await fetch(RELEASE_API, { headers: { 'User-Agent': 'tanya-ai' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`GitHub menolak (kode ${r.status}). Isi LLAMA_URL di .env`);
    const re = new RegExp(`bin-ubuntu-${arch}\\.(tar\\.gz|zip)$`);
    url = (await r.json()).assets?.find((a) => re.test(a.name))?.browser_download_url;
    if (!url) throw new Error(`rilis llama.cpp untuk ${arch} tidak ketemu. Isi LLAMA_URL di .env`);
  }
  mkdirSync(binDir, { recursive: true });
  const archive = path.join(dir, url.endsWith('.zip') ? 'llama.zip' : 'llama.tar.gz');
  await download(url, archive, (p) => { status.pct = p; });
  if (archive.endsWith('.zip')) execFileSync('unzip', ['-oq', archive, '-d', binDir]);
  else execFileSync('tar', ['-xzf', archive, '-C', binDir]);
  rmSync(archive);
  const bin = findBin(binDir);
  if (!bin) throw new Error('llama-server tidak ada di dalam arsip');
  chmodSync(bin, 0o755);
  return bin;
}

let child = null, crashes = 0;
process.on('exit', () => child?.kill());
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));

async function run(bin) {
  set('muat', 'memuat model ke RAM');
  const args = ['-m', modelFile, '--host', '127.0.0.1', '--port', String(port), '-c', String(ctx), '-np', '1', '--jinja',
    '--chat-template-kwargs', '{"enable_thinking":false}'];
  if (env.LOCAL_THREADS) args.push('-t', env.LOCAL_THREADS);
  if (visionReady) args.push('--mmproj', mmprojFile);
  if (visionReady && env.LOCAL_IMAGE_MAX_TOKENS) args.push('--image-max-tokens', env.LOCAL_IMAGE_MAX_TOKENS);
  let tail = '';
  const libs = [path.dirname(bin), env.LD_LIBRARY_PATH].filter(Boolean).join(':');
  child = spawn(bin, args, { env: { ...env, LD_LIBRARY_PATH: libs }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { tail = (tail + d).slice(-600); });
  let dead = false;
  const onDead = (why) => {
    if (dead) return;
    dead = true; child = null;
    console.error('llama-server berhenti:', why, '\n', tail);
    if (++crashes > 3) return set('gagal', `llama-server berhenti terus (${why}). Cek RAM dan log panel.`);
    set('menunggu', 'menjalankan ulang');
    setTimeout(() => run(bin), 5000);
  };
  child.on('error', (e) => onDead(e.message));
  child.on('exit', (code, sig) => onDead(sig || `kode ${code}`));
  while (!dead) {
    await new Promise((r) => setTimeout(r, 1500));
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(3000) });
      if (r.ok && !dead) { crashes = 0; set('siap', '', 100); console.log(`Model lokal siap: ${name}`); return; }
    } catch { /* belum siap */ }
  }
}

export async function start(attempt = 1) {
  if (!enabled) return;
  try {
    mkdirSync(dir, { recursive: true });
    const bin = await getBinary();
    if (!existsSync(modelFile)) {
      set('unduh', 'mengunduh model');
      let last = -10;
      await download(MODEL_URL, modelFile, (p) => { status.pct = p; if (p >= last + 10) { last = p; console.log(`unduh model ${p}%`); } });
    }
    if (!isGguf(modelFile)) { rmSync(modelFile); throw new Error('file model rusak, dihapus untuk diunduh ulang'); }
    if (mmprojOn) {
      // Kalau mmproj gagal diunduh, chat teks tetap jalan
      try {
        if (!existsSync(mmprojFile)) {
          set('unduh', 'mengunduh mmproj (untuk baca foto)');
          await download(MMPROJ_URL, mmprojFile, (p) => { status.pct = p; });
        }
        if (!isGguf(mmprojFile)) { rmSync(mmprojFile); throw new Error('file mmproj rusak'); }
        visionReady = true;
      } catch (e) { console.error('mmproj:', e.message, '- model lokal jalan tanpa baca foto'); }
    }
    await run(bin);
  } catch (e) {
    console.error('model lokal:', e.message);
    set('gagal', e.message);
    if (attempt < 5) setTimeout(() => start(attempt + 1), 15000 * attempt).unref();
  }
}

// Konteks model lokal kecil: buang pesan terlama, lalu potong pesan terakhir kalau masih kepanjangan.
// Ruang untuk jawaban dibatasi sepertiga konteks, supaya LOCAL_MAX_TOKENS yang besar tidak memangkas riwayat.
export function fit(messages, budget = Math.max((ctx - Math.min(maxTokens, Math.floor(ctx / 3)) - 1500) * 3, 4000)) {
  const [system, ...rest] = messages.map((m) => ({ ...m }));
  const len = (m) => (Array.isArray(m.content) ? m.content.reduce((n, p) => n + (p.type === 'text' ? p.text.length : 3000), 0) : String(m.content || '').length);
  let total = len(system) + rest.reduce((n, m) => n + len(m), 0);
  while (rest.length > 1 && total > budget) total -= len(rest.shift());
  while (rest.length > 1 && rest[0].role === 'tool') total -= len(rest.shift()); // hasil alat tanpa pemanggilnya ditolak server
  if (total > budget && rest.length) {
    const cut = (t) => `${t.slice(0, Math.max(budget - len(system), 1000))}\n[dipotong: terlalu panjang untuk model lokal]`;
    const c = rest[0].content;
    if (typeof c === 'string') rest[0].content = cut(c);
    else if (Array.isArray(c)) rest[0].content = c.map((p) => (p.type === 'text' ? { ...p, text: cut(p.text) } : p));
  }
  return [system, ...rest];
}
