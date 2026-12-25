const $ = (s) => document.querySelector(s);
let token = localStorage.getItem('token'), mode = 'login', inviteRequired = false;
let me = null, convos = [], cur = null, msgs = [], busy = false, ctrl = null, pending = [];
const H = () => ({ 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) });
const api = (p, o = {}) => fetch(p, { ...o, headers: H() });
async function j(p, o) {
  const r = await api(p, o), d = await r.json().catch(() => ({}));
  if (r.status === 401) { logout(); throw new Error('401'); }
  if (!r.ok) throw new Error(d.error || 'Gagal. Coba lagi.');
  return d;
}

/* ---------- Auth ---------- */
let resetToken = '';
function setMode(m) {
  mode = m; document.body.dataset.mode = m;
  const T = { login: ['Masuk ke akunmu', 'Masuk'], signup: ['Buat akun baru', 'Daftar'], forgot: ['Lupa password', 'Kirim link reset'], reset: ['Buat password baru', 'Simpan password'] };
  $('#tab-login').setAttribute('aria-selected', m === 'login'); $('#tab-signup').setAttribute('aria-selected', m === 'signup');
  $('#auth-title').textContent = T[m][0]; $('#auth-submit').textContent = T[m][1];
  $('#password').autocomplete = m === 'login' ? 'current-password' : 'new-password'; $('#pw-label').textContent = m === 'reset' ? 'Password baru' : 'Password';
  $('#uname-label').textContent = m === 'login' ? 'Username atau email' : 'Username';
  $('#invite-wrap').hidden = m !== 'signup' || !inviteRequired; $('#auth-error').hidden = true; $('#resend').hidden = true;
}
$('#forgot-link').onclick = (e) => { e.preventDefault(); setMode('forgot'); };
$('#tab-login').onclick = () => setMode('login');
$('#tab-signup').onclick = () => setMode('signup');
let widget = null, siteKey = '', emailRequired = false;
const note = (m, ok) => { const e = $('#auth-error'); e.textContent = m; e.className = ok ? 'note' : 'error'; e.hidden = !m; };
const captchaToken = () => (siteKey && window.turnstile ? turnstile.getResponse(widget) : '');
const resetCaptcha = () => { if (siteKey && window.turnstile) turnstile.reset(widget); };
function loadCaptcha() {
  if (!siteKey) return;
  const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
  s.onload = () => { widget = turnstile.render('#captcha', { sitekey: siteKey, theme: 'auto' }); };
  document.head.append(s);
}
$('#auth-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const btn = $('#auth-submit'); note(''); $('#resend').hidden = true;
  if (siteKey && !captchaToken()) return note('Selesaikan verifikasi "bukan robot" dulu.');
  if ((mode === 'signup' || mode === 'reset') && $('#password').value !== $('#confirm').value) return note('Konfirmasi password tidak sama.');
  btn.disabled = true;
  try {
    const res = await fetch(`/api/${mode}`, { method: 'POST', headers: H(), body: JSON.stringify({ username: $('#username').value.trim(), password: $('#password').value, invite: $('#invite').value.trim(), email: $('#email').value.trim(), confirm: $('#confirm').value, token: resetToken, captcha: captchaToken() }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok && mode === 'forgot') return note('Kalau emailnya terdaftar, link reset password sudah dikirim. Cek inbox dan folder spam. Link berlaku 1 jam.', true);
    if (res.ok && mode === 'reset') { history.replaceState(null, '', location.pathname); resetToken = ''; $('#password').value = ''; $('#confirm').value = ''; setMode('login'); return note('Password berhasil diganti. Silakan masuk dengan password baru.', true); }
    if (d.needVerify) $('#resend').hidden = false;
    if (res.status === 201 && d.needVerify) { $('#password').value = ''; return note('Akun dibuat. Cek email kamu (termasuk folder spam), klik link verifikasinya, lalu masuk.', true); }
    if (!res.ok) throw new Error(d.error || 'Gagal. Coba lagi.');
    token = d.token; localStorage.setItem('token', token); $('#password').value = ''; $('#confirm').value = ''; await showApp();
  } catch (x) { note(x.message); } finally { btn.disabled = false; resetCaptcha(); }
});
$('#resend').onclick = async () => {
  if (siteKey && !captchaToken()) return note('Selesaikan verifikasi "bukan robot" dulu.');
  const r = await fetch('/api/resend-verification', { method: 'POST', headers: H(), body: JSON.stringify({ username: $('#username').value.trim(), captcha: captchaToken() }) });
  const d = await r.json().catch(() => ({}));
  note(r.ok ? 'Kalau akunnya ada dan belum terverifikasi, link baru sudah dikirim.' : d.error || 'Gagal. Coba lagi.', r.ok); resetCaptcha();
};
function logout() {
  token = null; me = null; cur = null; msgs = []; convos = []; localStorage.removeItem('token');
  $('#chat-view').hidden = true; $('#auth-view').hidden = false; setMode('login');
}

/* ---------- Markdown aman (HTML di-escape dulu) ---------- */
function md(src) {
  const blocks = [], codes = [];
  let t = src.replace(/\u0000/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/```([\w+-]*)[^\n]*\n?([\s\S]*?)(```|$)/g, (_, l, c, _e, off, str) => {
      const name = fileName(l, c, str.slice(0, off).trimEnd().split('\n').pop() || '', blocks.length);
      blocks.push(`<div class="code" data-name="${name}"><div class="code-bar"><span>${name}</span><span class="btns"><button type="button" class="copy">Salin</button><button type="button" class="dl">Unduh</button></span></div><pre><code>${c.replace(/\n$/, '')}</code></pre></div>`);
      return `\n\u0000${blocks.length - 1}\u0000\n`;
    });
  // Kode sebaris dan link disimpan dulu supaya tidak ikut diubah aturan lain. Gambar sengaja tidak dirender.
  const keep = (html) => `\u0001${codes.push(html) - 1}\u0001`;
  const link = (url, text) => keep(`<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`);
  const inline = (x) => x
    .replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${c}</code>`))
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, text, url) => link(url, text))
    .replace(/(^|[\s(])(https?:\/\/[^\s)\u0001]*[^\s).,;:!?\u0001])/g, (_, p, url) => p + link(url, url))
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const lines = t.split('\n'), out = [];
  let list = null, m;
  const close = () => { if (list) out.push(`</${list}>`); list = null; };
  const item = (type, text, start) => { if (list !== type) { close(); out.push(start > 1 ? `<ol start="${start}">` : `<${type}>`); list = type; } out.push(`<li>${inline(text)}</li>`); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if ((m = line.match(/^\s*[-*+]\s+(.*)/))) { item('ul', m[1]); continue; }
    if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)/))) { item('ol', m[2], Number(m[1])); continue; }
    close();
    if (/^\s*\u0000\d+\u0000\s*$/.test(line)) out.push(line.trim());
    else if (/^\s*\|.*\|/.test(line) && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] || '')) {
      const head = cells(line), rows = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(cells(lines[i]));
      i--;
      out.push(`<div class="tbl"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if ((m = line.match(/^(#{1,6})\s+(.*)/))) { const h = Math.min(5, Math.max(3, m[1].length + 2)); out.push(`<h${h}>${inline(m[2])}</h${h}>`); }
    else if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) out.push('<hr>');
    else if ((m = line.match(/^&gt;\s?(.*)/))) out.push(`<blockquote>${inline(m[1])}</blockquote>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join('').replace(/\u0001(\d+)\u0001/g, (_, i) => codes[i]).replace(/\u0001(\d+)\u0001/g, (_, i) => codes[i]).replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
}

/* ---------- Percakapan (disimpan di server) ---------- */
async function newChat() {
  if (busy) return;
  if (cur && !msgs.length) return closeSide();
  const c = await j('/api/conversations', { method: 'POST', body: '{}' });
  convos.unshift(c); cur = c; msgs = []; renderAll(); closeSide(); $('#prompt').focus();
}
async function openChat(id) {
  if (busy) return;
  const d = await j(`/api/conversations/${id}`);
  cur = d.conversation; msgs = d.messages; renderAll(); closeSide();
}
let grouped = false, shownCount = 12, hits = [], searchTimer = 0;
const dayGroup = (c) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(`${String(c.updated_at).replace(' ', 'T')}Z`).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? 'Hari ini' : days === 1 ? 'Kemarin' : days < 7 ? '7 hari terakhir' : 'Lebih lama';
};
async function renameChat(c) {
  const title = await askSheet('Nama chat', c.title);
  if (!title) return;
  try { const n = await j(`/api/conversations/${c.id}`, { method: 'PATCH', body: JSON.stringify({ title }) }); c.title = n.title; if (cur?.id === c.id) { cur.title = n.title; $('#title').textContent = n.title; } renderList(); } catch (x) { openSheet('Gagal', h('p', { textContent: x.message })); }
}
async function deleteChat(c) {
  if (busy || !(await confirmSheet('Hapus chat?', `"${c.title}" akan dihapus permanen.`))) return;
  try { await j(`/api/conversations/${c.id}`, { method: 'DELETE' }); } catch { return; }
  convos = convos.filter((x) => x.id !== c.id);
  if (cur && cur.id === c.id) { cur = null; msgs = []; if (convos[0]) await openChat(convos[0].id); else await newChat(); } else renderList();
}
function chatMenu(c) {
  const d = openSheet(c.title,
    action('edit', 'Ganti nama', () => { d.close(); renameChat(c); }),
    ...(cur?.id === c.id ? [action('down', 'Ekspor (.md)', () => { d.close(); exportChat(); })] : []),
    action('trash', 'Hapus', () => { d.close(); deleteChat(c); }, 'danger'));
}
function renderList() {
  const box = $('#list'); box.innerHTML = '';
  const find = $('#search').value.trim().toLowerCase();
  const matched = convos.filter((c) => c.title.toLowerCase().includes(find));
  const list = find ? matched : matched.slice(0, shownCount);
  if (!matched.length && !hits.length) box.append(h('p', { className: 'muted empty', textContent: find ? 'Tidak ada chat yang cocok.' : 'Belum ada chat.' }));
  let last = '';
  list.forEach((c) => {
    if (grouped && dayGroup(c) !== last) { last = dayGroup(c); box.append(h('p', { className: 'sub-group', textContent: last })); }
    const row = h('div', { className: 'item' + (cur && c.id === cur.id ? ' on' : '') },
      h('button', { className: 'pick', type: 'button', textContent: c.title, onclick: () => openChat(c.id).catch(() => {}) }),
      h('button', { className: 'dots', type: 'button', ariaLabel: `Pilihan untuk ${c.title}`, onclick: () => chatMenu(c) }, icon('dots')));
    row.oncontextmenu = (e) => { e.preventDefault(); chatMenu(c); }; // tekan lama di HP
    box.append(row);
  });
  if (find && hits.length) {
    box.append(h('p', { className: 'sub-group', textContent: 'Di dalam chat' }));
    hits.forEach((x) => box.append(h('button', { className: 'hit', type: 'button', onclick: () => openChat(x.id).catch(() => {}) }, h('span', { textContent: x.title }), h('small', { textContent: x.snippet }))));
  }
  if (!find && matched.length > shownCount) box.append(h('button', { className: 'showmore', type: 'button', textContent: 'Tampilkan lebih banyak', onclick: () => { shownCount += 20; renderList(); } }));
}
function msgEl(role, content) {
  const el = document.createElement('div'); el.className = `msg ${role}`;
  const body = document.createElement('div'); body.className = 'body';
  if (role === 'ai') body.innerHTML = content ? md(content) : '<span class="dots"><span></span><span></span><span></span></span>';
  else body.textContent = content;
  el.append(body); return el;
}
function renderMsgs() {
  const box = $('#messages'); box.innerHTML = '';
  if (!msgs.length) {
    const hr = new Date().getHours(), h_ = hr, sapa = hr < 4 ? 'Masih melek' : h_ < 11 ? 'Selamat pagi' : h_ < 15 ? 'Selamat siang' : h_ < 18 ? 'Selamat sore' : 'Selamat malam';
    box.innerHTML = '<div class="welcome"><img src="/logo.svg" alt=""><h2></h2><div class="chips"></div></div>';
    box.querySelector('h2').textContent = `${sapa}${me ? `, ${me.nickname || me.username}` : ''}`;
    [['edit', 'Rapikan tulisan', 'Tolong rapikan tulisan ini biar lebih enak dibaca:\n'],
     ['code', 'Bikin web', 'Bikinin halaman web untuk '],
     ['file', 'Baca file', null],
     ['book', 'Jelaskan topik', 'Jelaskan dengan contoh sederhana: '],
     ...(me?.webSearch ? [['globe', 'Kabar terbaru', 'Cari kabar terbaru tentang ']] : [])].forEach(([ic, label, pre]) => {
      box.querySelector('.chips').append(h('button', { type: 'button', onclick: () => { if (pre === null) return $('#pick').click(); $('#prompt').value = pre; $('#prompt').focus(); fit(); } }, icon(ic), h('span', { textContent: label })));
    });
  } else msgs.forEach((m, i) => {
    const sf = m.role === 'user' ? splitFiles(m.content) : null;
    const el = msgEl(m.role === 'user' ? 'user' : 'ai', sf ? sf.text : m.content);
    const bodyEl = el.querySelector('.body');
    const chip = (n) => { const c = document.createElement('span'); c.className = 'chip'; c.textContent = n; bodyEl.append(c); };
    (m.att || []).forEach((a) => { if (a.kind === 'img') { const im = new Image(); im.src = a.url; im.className = 'sent'; bodyEl.append(im); } else chip(a.kind === 'project' ? `Project ${a.name} · ${a.count} file` : a.name); });
    (sf ? sf.names : []).forEach(chip);
    if (m.steps?.length) bodyEl.prepend(stepsEl(m.steps));
    if (m.meta) { const n = document.createElement('p'); n.className = m.meta.fell ? 'muted meta warn' : 'muted meta'; n.textContent = m.meta.fell ? `Model pilihanmu sedang bermasalah, jadi dijawab pakai ${m.meta.model}.` : m.meta.model; el.querySelector('.body').append(n); }
    if (m.role === 'assistant') {
      const nCode = el.querySelectorAll('.code').length, last = i === msgs.length - 1;
      const btn = (a, ic, label) => h('button', { type: 'button', ariaLabel: label, title: label }, icon(ic));
      const acts = h('div', { className: 'acts' });
      [['copy', 'copy', 'Salin jawaban'], ['save', 'down', 'Unduh jawaban'], ...(last ? [['redo', 'redo', 'Ulangi']] : [])].forEach(([a, ic, label]) => { const b = btn(a, ic, label); b.dataset.a = a; b.dataset.i = i; acts.append(b); });
      if (nCode > 1) acts.append(h('button', { type: 'button', className: 'zip', textContent: 'Unduh semua (.zip)' }));
      el.querySelector('.body').append(acts);
    }
    box.append(el);
  });
  box.scrollTop = box.scrollHeight;
}
function renderAll() { $('#title').textContent = cur.title; renderList(); renderMsgs(); }

$('#messages').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('copy')) { navigator.clipboard?.writeText(b.closest('.code').querySelector('pre').innerText); b.textContent = 'Tersalin'; setTimeout(() => (b.textContent = 'Salin'), 1200); }
  if (b.dataset.a === 'copy') { navigator.clipboard?.writeText(msgs[b.dataset.i].content); b.replaceChildren(icon('check')); setTimeout(() => b.replaceChildren(icon('copy')), 1200); }
  if (b.dataset.a === 'save') saveBlob('jawaban.md', new Blob([msgs[b.dataset.i].content], { type: 'text/markdown' }));
  if (b.dataset.a === 'redo' && !busy) send('', true);
  if (b.classList.contains('dl')) { const c = b.closest('.code'); saveBlob(c.dataset.name.split('/').pop(), new Blob([c.querySelector('pre').innerText], { type: 'text/plain' })); }
  if (b.classList.contains('zip')) saveBlob('proyek.zip', zipFiles([...b.closest('.body').querySelectorAll('.code')].map((c) => ({ name: c.dataset.name, data: c.querySelector('pre').innerText }))));
});
$('#new').onclick = $('#new2').onclick = () => newChat().catch(() => {});
$('#more').onclick = () => { if (cur) chatMenu(cur); };
$('#sort').onclick = () => { grouped = !grouped; $('#sort').setAttribute('aria-pressed', grouped); renderList(); };
$('#model').onchange = () => localStorage.setItem('model', $('#model').value);
$('#plus').onclick = () => {
  const web = $('#web'), on = web.getAttribute('aria-pressed') === 'true';
  const d = openSheet('Tambah ke chat',
    action('image', 'Foto', () => { d.close(); $('#pick').accept = 'image/*'; $('#pick').click(); }),
    action('file', 'File atau project (.zip)', () => { d.close(); $('#pick').accept = ''; $('#pick').click(); }),
    ...(me?.webSearch ? [action('globe', on ? 'Matikan Cari web' : 'Cari web untuk pesan ini', () => { d.close(); setWeb(!on); }, on ? 'active' : '')] : []),
    action('plug', 'Konektor', () => { location.href = '/settings.html#konektor'; }),
    action('book', 'Skill', () => { location.href = '/settings.html#skill'; }));
};
$('#pick').onchange = async (e) => {
  const bad = [], loose = [], count = (k) => pending.filter((p) => p.kind === k).length;
  for (const f of [...e.target.files]) {
    const lower = f.name.toLowerCase();
    try {
      if (f.type.startsWith('image/')) { if (count('img') < 4) pending.push({ kind: 'img', name: f.name, url: await shrink(f) }); }
      else if (lower.endsWith('.zip')) { const pr = await projectFromZip(f); pending = pending.filter((p) => p.kind !== 'project'); pending.push(pr); }
      else if (/\.(docx|pptx)$/.test(lower)) { if (count('file') < 3) pending.push({ kind: 'file', name: f.name, text: (await officeText(f)).slice(0, 30000) }); }
      else if (f.type.startsWith('text/') || f.type === 'application/json' || isText(f.name)) loose.push(f);
      else bad.push(f.name);
    } catch { bad.push(f.name); }
  }
  if (loose.length) {
    try {
      if (loose.length + count('file') <= 3) {
        for (const f of loose) { const t = await f.text(); pending.push({ kind: 'file', name: t.length > 30000 ? `${f.name} (dipotong)` : f.name, text: t.slice(0, 30000) }); }
      } else {
        const files = [];
        for (const f of loose) if (f.size <= 150000 && !SKIP_FILE.test(f.name)) files.push({ path: f.webkitRelativePath || f.name, text: await f.text() });
        const pr = packProject(`${files.length} file`, files);
        if (pr.count) { pending = pending.filter((p) => p.kind !== 'project'); pending.push(pr); }
      }
    } catch { bad.push('file teks'); }
  }
  e.target.value = ''; renderThumbs();
  if (bad.length) alert(`Belum bisa baca: ${bad.join(', ')}.\nYang didukung: foto, file teks dan kode, Word (.docx), PowerPoint (.pptx), dan .zip project. PDF belum bisa.`);
};
function splitFiles(c) {
  const names = [];
  const text = c
    .replace(/\n\n\[\[FILE:([^\]\n]*)\]\][\s\S]*?\[\[\/FILE\]\]/g, (_, n) => { names.push(n); return ''; })
    .replace(/\n\n\[\[PROJECT:([^\]\n]*)\]\][\s\S]*?\[\[\/PROJECT\]\]/g, (_, n) => { names.push(`Project ${n}`); return ''; });
  return { text, names };
}
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c.toDataURL('image/jpeg', 0.82);
}
function renderThumbs() {
  const t = $('#thumbs'); t.innerHTML = ''; t.hidden = !pending.length;
  pending.forEach((p, i) => {
    const w = document.createElement('div'), x = document.createElement('button'); w.className = 't';
    if (p.kind === 'img') { const im = new Image(); im.src = p.url; w.append(im); } else { w.classList.add('file'); const s = document.createElement('span'); s.textContent = p.kind === 'project' ? `Project ${p.name} · ${p.count} file` : p.name; w.append(s); }
    x.type = 'button'; x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Hapus lampiran'); x.onclick = () => { pending.splice(i, 1); renderThumbs(); };
    w.append(x); t.append(w);
  });
}
const openSide = () => { $('#side').classList.add('open'); $('#scrim').hidden = false; };
const setWeb = (on) => { $('#web').setAttribute('aria-pressed', on); $('#web').hidden = !on; };
const closeSide = () => { $('#side').classList.remove('open'); $('#scrim').hidden = true; };
$('#menu').onclick = openSide; $('#scrim').onclick = closeSide;

/* ---------- Kirim, streaming, gambar ---------- */
const TOOL_LABEL = { cari_web: 'Mencari di web', baca_halaman: 'Membaca halaman', kalkulator: 'Menghitung', waktu_sekarang: 'Mengecek waktu', simpan_memori: 'Menyimpan ke memori', ingat_chat: 'Mengingat chat lama', cari_chat: 'Mencari di chat lama', daftar_file: 'Melihat daftar file', baca_file: 'Membaca file', cari_di_project: 'Mencari di project', cari_drive: 'Mencari di Google Drive', baca_drive: 'Membaca file Drive', pakai_skill: 'Memakai skill' };
function stepsEl(steps) {
  const ul = document.createElement('ul'); ul.className = 'steps';
  steps.forEach((s) => {
    const li = document.createElement('li'), span = document.createElement('span'), b = document.createElement('b');
    b.textContent = TOOL_LABEL[s.tool] || s.tool; span.append(b);
    if (s.detail) span.append(` ${s.detail}`);
    li.append(span); ul.append(li);
  });
  return ul;
}
async function loadMe() {
  me = await j('/api/me');
  $('#admin').hidden = !me.isAdmin;
  $('#quota').textContent = me.remaining <= 10 ? `Sisa ${me.remaining} dari ${me.dailyLimit} chat hari ini.` : 'Tanya AI bisa salah. Cek lagi info yang penting.';
  const sel = $('#model'), keep = sel.value; sel.innerHTML = '';
  me.models.forEach((m) => sel.add(new Option(m.label, m.id)));
  if (!me.models.length) sel.add(new Option('Belum ada model', ''));
  showLocal(me.local); const want = keep || localStorage.getItem('model'); if (want && [...sel.options].some((o) => o.value === want)) sel.value = want;
}
let poll = 0;
function showLocal(l) {
  const el = $('#local'); clearTimeout(poll);
  const T = { menunggu: 'Model lokal disiapkan...', unduh: `Mengunduh model lokal ${l.pct}%`, muat: 'Memuat model lokal...', gagal: `Model lokal gagal dimuat. ${l.msg}` };
  el.textContent = T[l.state] || ''; el.hidden = !T[l.state] || (l.state === 'gagal' && !me.isAdmin); el.classList.toggle('warn', l.state === 'gagal');
  if (T[l.state] && token) poll = setTimeout(() => loadMe().catch(() => {}), 5000);
}
$('#search').oninput = () => {
  clearTimeout(searchTimer); hits = []; renderList();
  const q = $('#search').value.trim();
  if (q.length > 2) searchTimer = setTimeout(async () => { try { const r = await j(`/api/search?q=${encodeURIComponent(q)}`); if ($('#search').value.trim() === q) { hits = r; renderList(); } } catch {} }, 350);
};
function exportChat() {
  if (!msgs.length) return openSheet('Belum bisa diekspor', h('p', { textContent: 'Chat ini masih kosong.' }));
  const text = msgs.map((m) => `## ${m.role === 'user' ? 'Kamu' : 'Tanya AI'}\n\n${m.role === 'user' ? splitFiles(m.content).text : m.content}`).join('\n\n');
  saveBlob(`${cur.title.replace(/[^\w-]+/g, '-').slice(0, 40) || 'chat'}.md`, new Blob([`# ${cur.title}\n\n${text}\n`], { type: 'text/markdown' }));
}
async function send(text, regen = false) {
  if (busy || (!text && !regen && !pending.length)) return;
  busy = true; ctrl = new AbortController();
  const btn = $('#send'); btn.replaceChildren(icon('stop')); btn.ariaLabel = 'Stop'; btn.type = 'button'; btn.onclick = () => ctrl.abort();
  const box = $('#messages'), att = regen ? [] : pending.slice(); let old = null;
  const imgs = att.filter((a) => a.kind === 'img').map((a) => a.url), files = att.filter((a) => a.kind === 'file').map((a) => ({ name: a.name, text: a.text }));
  const pj = att.find((a) => a.kind === 'project'), project = pj ? { name: pj.name, files: pj.files } : undefined;
  if (regen) old = msgs.pop(); else { msgs.push({ role: 'user', content: text || (imgs.length ? 'Lihat gambar ini.' : project ? 'Pelajari project ini.' : 'Baca file ini.'), att }); pending = []; renderThumbs(); }
  renderMsgs();
  const el = msgEl('ai', ''), body = el.querySelector('.body'); box.append(el); box.scrollTop = box.scrollHeight;
  let full = '', failed = false, thinking = false, cut = false, meta = null;
  const steps = [];
  let raf = 0; const paint = () => {
    raf = 0;
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 120; // jangan tarik layar kalau user sedang baca di atas
    body.innerHTML = full ? md(full) : '<span class="dots"><span></span><span></span><span></span></span>';
    if (steps.length) body.prepend(stepsEl(steps));
    if (stick) box.scrollTop = box.scrollHeight;
  };
  const fail = (m) => { failed = true; body.innerHTML = ''; body.className = 'body bad'; body.textContent = m; };
  try {
    const res = await fetch('/api/chat', { method: 'POST', signal: ctrl.signal, headers: H(),
      body: JSON.stringify({ conversation_id: cur.id, message: text, regenerate: regen, model: $('#model').value, images: imgs, files, project, web: $('#web').getAttribute('aria-pressed') === 'true' || undefined }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); fail(d.error || `Gagal (${res.status}). Coba lagi.`); if (res.status === 401) return logout(); return; }
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop();
      for (const ln of lines) {
        if (!ln.startsWith('data:')) continue; const p = ln.slice(5).trim(); if (!p || p === '[DONE]') continue;
        try {
          const jj = JSON.parse(p);
          if (jj.meta) { meta = jj.meta; continue; }
          if (jj.tool) { steps.push({ tool: jj.tool, detail: jj.detail }); if (!raf) raf = requestAnimationFrame(paint); continue; }
          const ch = jj.choices?.[0], dl = ch?.delta?.content;
          if (ch?.delta?.reasoning_content || ch?.delta?.reasoning) thinking = true;
          if (ch?.finish_reason === 'length') cut = true;
          if (dl) { body.className = 'body'; full += dl; if (!raf) raf = requestAnimationFrame(paint); }
        } catch {}
      }
    }
    if (!full) fail(thinking ? 'Model kehabisan batas token waktu berpikir. Kirim ulang, atau pilih model lain.' : 'Model nggak ngasih jawaban. Coba ganti model.');
    else if (cut) full += '\n\n*(Terpotong karena batas panjang. Ketik "lanjut" buat nerusin.)*';
  } catch (x) { if (x.name !== 'AbortError') fail('Koneksi terputus. Coba lagi.'); }
  finally {
    busy = false; btn.replaceChildren(icon('up')); btn.ariaLabel = 'Kirim'; btn.type = 'submit'; btn.onclick = null;
    if (!failed) setWeb(false);
    if (full && !failed) msgs.push({ role: 'assistant', content: full, meta, steps });
    else if (regen) msgs.push(old);
    else {
      const u = msgs.pop();
      if (failed) { $('#prompt').value = text; fit(); if (u?.att?.length) { pending = u.att.slice(); renderThumbs(); } }
    }
    try { convos = await j('/api/conversations'); const c = convos.find((x) => x.id === cur.id); if (c) { cur = c; $('#title').textContent = c.title; } } catch {}
    renderList();
    if (!failed) renderMsgs(); else if (regen) { renderMsgs(); box.append(el); }
    loadMe().catch(() => {});
  }
}
$('#web').onclick = () => setWeb(false);
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Speech) {
  let rec = null; const mic = $('#mic'); mic.hidden = false;
  mic.onclick = () => {
    if (rec) return rec.stop();
    rec = new Speech(); rec.lang = localStorage.getItem('dictLang') || 'id-ID'; rec.interimResults = true;
    const before = $('#prompt').value;
    rec.onresult = (e) => { $('#prompt').value = `${before}${before ? ' ' : ''}${[...e.results].map((r) => r[0].transcript).join('')}`; fit(); };
    rec.onend = () => { rec = null; mic.classList.remove('rec'); };
    rec.onerror = (e) => { if (e.error === 'not-allowed') openSheet('Mikrofon diblokir', h('p', { textContent: 'Izinkan akses mikrofon di setelan browser untuk memakai dikte.' })); };
    mic.classList.add('rec'); rec.start();
  };
}
const fit = () => { const t = $('#prompt'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, innerHeight * 0.4)}px`; };
$('#prompt').addEventListener('input', fit);
$('#prompt').addEventListener('focus', () => setTimeout(() => { const b = $('#messages'); b.scrollTop = b.scrollHeight; }, 300));
$('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#prompt').value.trim(); if (!t && !pending.length) return; $('#prompt').value = ''; fit(); send(t); });
$('#prompt').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && localStorage.getItem('enterSend') !== 'off' && !matchMedia('(max-width:800px)').matches) { e.preventDefault(); $('#chat-form').requestSubmit(); } });

const STEPS = [
  ['Ngobrol dan minta tolong', 'Ketik pesanmu di kolom bawah lalu tekan tombol panah. Tekan tombol kotak kalau mau menghentikan jawaban.'],
  ['Lampiran dan alat', 'Tombol + untuk mengirim foto, file, atau project .zip, menyalakan Cari web, dan membuka Konektor atau Skill.'],
  ['Menu samping', 'Berisi chat terbaru, pencarian sampai ke isi chat, Konektor, Skill, dan API key. Tekan lama atau tombol titik tiga untuk ganti nama atau hapus chat.'],
  ['Daya ingat', 'Tanya AI mengingat hal penting tentang kamu dan bisa mencari di chat lama. Atur atau hapus lewat Pengaturan, bagian Tanya AI Anda.'],
  ['Pilih model', 'Pilihan model ada di bawah judul chat. Model lokal jalan di server sendiri, lebih lambat tapi tanpa kuota API.'],
];
let ti = 0;
function showStep() {
  $('#tstep').textContent = `${ti + 1} dari ${STEPS.length}`; $('#tt').textContent = STEPS[ti][0]; $('#tb').textContent = STEPS[ti][1];
  $('#tprev').hidden = ti === 0; $('#tnext').textContent = ti === STEPS.length - 1 ? 'Mulai pakai' : 'Lanjut';
}
function openTutor() { ti = 0; showStep(); $('#tutor').hidden = false; }
function closeTutor() { $('#tutor').hidden = true; localStorage.setItem('tutor1', '1'); $('#prompt').focus(); }
$('#help').onclick = openTutor; $('#tskip').onclick = closeTutor;
$('#tprev').onclick = () => { ti--; showStep(); };
$('#tnext').onclick = () => { if (ti === STEPS.length - 1) closeTutor(); else { ti++; showStep(); } };
paintIcons();
async function showApp() {
  try { await loadMe(); convos = await j('/api/conversations'); } catch { return; }
  $('#auth-view').hidden = true; $('#chat-view').hidden = false;
  if (!localStorage.getItem('tutor1')) openTutor();
  const draft = sessionStorage.getItem('draft');
  try {
    if (draft) { await newChat(); sessionStorage.removeItem('draft'); $('#prompt').value = draft; fit(); } // pertanyaan dari halaman depan
    else if (convos[0]) await openChat(convos[0].id); else await newChat();
  } catch {}
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
(async () => {
  try { const c = await (await fetch('/api/config')).json(); inviteRequired = c.inviteRequired; emailRequired = c.emailRequired; siteKey = c.turnstileSiteKey || ''; loadCaptcha(); } catch {}
  const hm = /^#reset=([0-9a-f]{64})$/.exec(location.hash);
  if (hm) { resetToken = hm[1]; setMode('reset'); } else setMode(location.hash === '#daftar' ? 'signup' : 'login');
  const v = new URLSearchParams(location.search).get('verified');
  if (v === '1') note('Email terverifikasi. Silakan masuk.', true); else if (v === '0') note('Link verifikasi tidak valid atau sudah kedaluwarsa. Masuk lalu kirim ulang.'); if (token && !hm) showApp();
})();
