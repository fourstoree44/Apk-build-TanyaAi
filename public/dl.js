const EXT = { html: 'html', css: 'css', js: 'js', javascript: 'js', ts: 'ts', typescript: 'ts', jsx: 'jsx', tsx: 'tsx', json: 'json', python: 'py', py: 'py', php: 'php', java: 'java', c: 'c', cpp: 'cpp', csharp: 'cs', go: 'go', rust: 'rs', ruby: 'rb', sh: 'sh', bash: 'sh', sql: 'sql', md: 'md', markdown: 'md', yaml: 'yml', yml: 'yml', xml: 'xml', kotlin: 'kt', swift: 'swift', dart: 'dart', vue: 'vue', txt: 'txt' };
const DEF = { html: 'index', css: 'style', js: 'script', javascript: 'script', py: 'main', python: 'main' };
function fileName(lang, code, prev, i) {
  const l = (lang || '').toLowerCase(), ext = EXT[l] || 'txt';
  const pick = (s) => (s.length < 90 && (s.match(/[\w\-./]+\.[A-Za-z0-9]{1,5}\b/g) || []).pop()) || '';
  const ok = (s) => s && s.split('.').pop().toLowerCase() === ext;
  const found = [pick(prev.replace(/[*`_#:]/g, ' ')), pick(code.split('\n')[0] || '')].find(ok);
  const n = found || `${DEF[l] || 'file' + (i + 1)}.${ext}`;
  return n.replace(/^[/.]+/, '').replace(/\.\.+/g, '.').replace(/[^\w.\-/]/g, '_');
}
function saveBlob(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zipFiles(files) {
  const enc = new TextEncoder(), parts = [], cd = [], seen = {}; let off = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    let nm = f.name; if (seen[nm]) { const d = nm.lastIndexOf('.'); nm = d > 0 ? `${nm.slice(0, d)}-${seen[nm] + 1}${nm.slice(d)}` : `${nm}-${seen[nm] + 1}`; } seen[f.name] = (seen[f.name] || 0) + 1;
    const name = enc.encode(nm), data = enc.encode(f.data), crc = crc32(data);
    const head = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 33, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0]);
    parts.push(head, name, data); cd.push({ name, crc, size: data.length, off }); off += head.length + name.length + data.length;
  }
  const start = off, tail = [];
  for (const e of cd) {
    const h = new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 33, 0, ...u32(e.crc), ...u32(e.size), ...u32(e.size), ...u16(e.name.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(e.off)]);
    tail.push(h, e.name); off += h.length + e.name.length;
  }
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(cd.length), ...u16(cd.length), ...u32(off - start), ...u32(start), 0, 0]);
  return new Blob([...parts, ...tail, end], { type: 'application/zip' });
}

// ---------- Baca file: zip project, docx, pptx ----------
const TEXT_EXT = /\.(txt|md|markdown|rst|csv|tsv|json|jsonc|ya?ml|toml|ini|cfg|conf|xml|html?|css|scss|sass|less|jsx?|tsx?|mjs|cjs|vue|svelte|py|rb|php|java|kt|kts|swift|dart|go|rs|c|h|cpp|hpp|cs|sh|bat|ps1|sql|graphql|prisma|gradle|properties|lua|r|pl|ex|exs|scala|tf|log|env|gitignore)$/i;
const TEXT_NAME = /^(dockerfile|makefile|procfile|readme|\.gitignore|\.env\.example|\.editorconfig)$/i;
const SKIP_DIR = /(^|\/)(node_modules|\.git|dist|build|out|\.next|\.nuxt|__pycache__|\.venv|venv|vendor|target|coverage|\.idea|\.vscode|\.gradle|Pods)\//i;
const SKIP_FILE = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|\.min\.(js|css)|\.map)$/i;
const isText = (n) => { const b = n.split('/').pop(); return TEXT_EXT.test(b) || TEXT_NAME.test(b); };
async function readZip(file) {
  if (file.size > 30e6) throw new Error('zip terlalu besar');
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip rusak');
  const n = dv.getUint16(e + 10, true), entries = []; let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    entries.push({ name: new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)), method: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), usize: dv.getUint32(p + 24, true), off: dv.getUint32(p + 42, true) });
    p += 46 + nl + el + cl;
  }
  return { buf, dv, entries };
}
async function zipData(z, ent) {
  const lh = ent.off, start = lh + 30 + z.dv.getUint16(lh + 26, true) + z.dv.getUint16(lh + 28, true);
  const data = z.buf.subarray(start, start + ent.csize);
  if (ent.method === 0) return data;
  if (ent.method !== 8) throw new Error('metode zip tidak didukung');
  const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter();
  w.write(data); w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
function packProject(name, files) {
  const keep = files.filter((f) => f.text && !f.text.includes('\u0000')).sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
  const out = []; let total = 0;
  for (const f of keep) { if (out.length >= 300 || total + f.text.length > 3000000) break; out.push(f); total += f.text.length; }
  return { kind: 'project', name, files: out, count: out.length, skipped: files.length - out.length };
}
async function projectFromZip(file) {
  if (typeof DecompressionStream === 'undefined') throw new Error('browser tidak mendukung');
  const z = await readZip(file), files = []; let budget = 5000000;
  const names = z.entries.map((e) => e.name).filter((n) => !n.endsWith('/') && !n.startsWith('__MACOSX/'));
  const roots = new Set(names.map((n) => n.split('/')[0]));
  const strip = roots.size === 1 && names.every((n) => n.includes('/')) ? `${[...roots][0]}/` : '';
  for (const e of z.entries) {
    if (e.name.endsWith('/') || e.name.startsWith('__MACOSX/')) continue;
    const path = strip && e.name.startsWith(strip) ? e.name.slice(strip.length) : e.name;
    if (SKIP_DIR.test(path) || SKIP_FILE.test(path) || !isText(path) || e.usize > 150000 || budget < e.usize) continue;
    budget -= e.usize;
    try { files.push({ path, text: new TextDecoder().decode(await zipData(z, e)) }); } catch { /* lewati file rusak */ }
  }
  if (!files.length) throw new Error('kosong');
  return packProject(file.name.replace(/\.zip$/i, ''), files);
}
async function officeText(f) {
  const z = await readZip(f), docx = f.name.toLowerCase().endsWith('.docx');
  const re = docx ? /^word\/document\.xml$/ : /^ppt\/slides\/slide\d+\.xml$/;
  const parts = [];
  for (const e of z.entries.filter((x) => re.test(x.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
    parts.push(new TextDecoder().decode(await zipData(z, e)));
  if (!parts.length) throw new Error('kosong');
  const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return parts.map((x, i) => (docx ? '' : `\n--- Slide ${i + 1} ---\n`) + dec(x.replace(/<\/(w:p|a:p)>/g, '\n').replace(/<[^>]+>/g, ''))).join('').trim();
}
