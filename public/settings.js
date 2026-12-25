const $ = (s) => document.querySelector(s);
const token = localStorage.getItem('token');
if (!token) location.replace('/app.html');
const toLogin = () => { localStorage.removeItem('token'); location.replace('/app.html'); };
async function call(path, method = 'GET', body) {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) toLogin();
  if (!r.ok) throw new Error(d.error || 'Gagal. Coba lagi.');
  return d;
}
let toastTimer = 0;
function toast(text, bad) {
  // Lembar pilihan yang terbuka menutupi halaman, jadi pesannya ikut ditaruh di dalamnya
  const t = $('#toast'), host = document.querySelector('dialog[open]') || document.body;
  host.append(t); t.textContent = text; t.className = bad ? 'bad' : ''; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}
const fail = (e) => toast(e.message, true);
const local = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };

/* ---------- Potongan tampilan ---------- */
const group = (...rows) => h('div', { className: 'group-card' }, ...rows.filter(Boolean));
const label = (text) => h('p', { className: 'set-label', textContent: text });
const hint = (text) => h('p', { className: 'set-hint', textContent: text });
const texts = (title, detail) => h('span', { className: 'grow' }, h('span', { textContent: title }), detail ? h('small', { textContent: detail }) : null);
const link = (ic, title, href, value) => h('a', { className: 'srow', href }, ic ? icon(ic) : null, texts(title), value ? h('em', { textContent: value }) : null);
const info = (title, detail, ...controls) => h('div', { className: 'srow' }, texts(title, detail), ...controls);
const tap = (title, detail, onclick, { ic, value, cls = '' } = {}) => h('button', { type: 'button', className: `srow ${cls}`, onclick }, ic ? icon(ic) : null, texts(title, detail), value ? h('em', { textContent: value }) : null);
function toggle(title, detail, checked, onchange, ic) {
  const box = h('input', { type: 'checkbox', role: 'switch', className: 'switch', checked, onchange: async () => { try { await onchange(box.checked); } catch (e) { box.checked = !box.checked; fail(e); } } });
  return h('label', { className: 'srow' }, ic ? icon(ic) : null, texts(title, detail), box);
}
function choice(title, key, def, options, after) {
  const sel = h('select', { ariaLabel: title, onchange: () => { localStorage.setItem(key, sel.value); after?.(); } }, ...options.map(([v, t]) => h('option', { value: v, textContent: t })));
  sel.value = local(key, def);
  return h('label', { className: 'srow' }, texts(title), sel);
}
const copyRow = (title, value) => tap(title, value, async () => { try { await navigator.clipboard.writeText(value); toast('Tersalin'); } catch { toast('Tidak bisa menyalin otomatis', true); } }, { value: 'Salin' });
const field = (title, props = {}, tag = 'input') => { const input = h(tag, props); return { input, row: h('label', { className: 'field' }, h('span', { textContent: title }), input) }; };
function sheetForm(title, rows, submit, run) {
  const btn = h('button', { type: 'submit', className: 'wide primary', textContent: submit });
  const form = h('form', { onsubmit: async (e) => { e.preventDefault(); btn.disabled = true; try { await run(); d.close(); } catch (x) { fail(x); } finally { btn.disabled = false; } } }, ...rows, btn);
  const d = openSheet(title, form);
  return d;
}
const pref = (p, key, title, detail, ic) => toggle(title, detail, p[key], (v) => call('/api/prefs', 'PUT', { [key]: v }), ic);
const save = async (name, data) => { const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'application/json' })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

/* ---------- Halaman ---------- */
const PAGES = {
  '': { title: 'Pengaturan', async draw() {
    const me = await call('/api/me'), name = me.nickname || me.username;
    return [
      h('a', { className: 'profile', href: '#akun' }, h('span', { className: 'avatar', textContent: name[0].toUpperCase() }), h('span', { className: 'grow' }, h('span', { textContent: name }), h('small', { textContent: `${me.email || `@${me.username}`} · ${me.isAdmin ? 'Admin' : 'Gratis'}` }))),
      group(link('user', 'Akun', '#akun'), link('chart', 'Pemakaian', '#pemakaian', `${me.remaining}/${me.dailyLimit}`)),
      group(link('palette', 'Tampilan', '#tampilan'), link('spark', 'Tanya AI Anda', '#asisten'), link('case', 'Kemampuan', '#kemampuan'), link('shield', 'Privasi', '#privasi')),
      group(link('plug', 'Konektor', '#konektor'), link('book', 'Skill', '#skill'), link('key', 'API key', '#api')),
      group(link('phone', 'Aplikasi', '#aplikasi'), link('wave', 'Suara dan dikte', '#suara')),
      group(tap('Keluar', '', toLogin, { ic: 'out', cls: 'danger' })),
    ];
  } },
  akun: { title: 'Akun', async draw() {
    const me = await call('/api/me');
    const nick = field('Nama panggilan', { value: me.nickname, maxLength: 40, placeholder: me.username });
    nick.input.onchange = async () => { try { await call('/api/prefs', 'PUT', { nickname: nick.input.value }); toast('Nama panggilan disimpan'); } catch (e) { fail(e); } };
    return [
      h('div', { className: 'who' }, h('span', { className: 'avatar big', textContent: (me.nickname || me.username)[0].toUpperCase() }), h('p', { textContent: me.email || `@${me.username}` })),
      group(info('Username', '', h('em', { textContent: me.username })), nick.row),
      hint('Tanya AI memanggil kamu dengan nama panggilan ini.'),
      label('Sesi'),
      group(tap('Keluar dari semua perangkat', 'Semua sesi login diakhiri, termasuk yang ini.', async () => { if (!(await confirmSheet('Akhiri semua sesi?', 'Kamu harus masuk lagi di semua perangkat.', 'Akhiri sesi'))) return; try { await call('/api/logout-all', 'POST'); toLogin(); } catch (e) { fail(e); } })),
      group(tap('Keluar', '', toLogin, { ic: 'out', cls: 'danger' })),
    ];
  } },
  pemakaian: { title: 'Pemakaian', async draw() {
    const [me, keys, lib, chats] = await Promise.all([call('/api/me'), call('/api/keys'), call('/api/library'), call('/api/conversations')]);
    const meter = (title, used, max) => h('div', { className: 'srow col' }, h('span', { className: 'between' }, h('span', { textContent: title }), h('em', { textContent: `${used} dari ${max}` })), h('progress', { value: used, max }));
    return [label('Hari ini'), group(meter('Chat', me.dailyLimit - me.remaining, me.dailyLimit), meter('Permintaan API', keys.used, keys.limit)),
      label('Tersimpan'), group(info('Percakapan', '', h('em', { textContent: chats.length })), info('Ingatan', '', h('em', { textContent: lib.memories.length })))];
  } },
  tampilan: { title: 'Tampilan', async draw() {
    return [group(choice('Tema', 'theme', 'dark', [['dark', 'Gelap'], ['light', 'Terang'], ['system', 'Ikut sistem']], applyLook), choice('Ukuran huruf', 'size', 'normal', [['small', 'Kecil'], ['normal', 'Normal'], ['large', 'Besar']], applyLook))];
  } },
  asisten: { title: 'Tanya AI Anda', async draw() {
    const [p, lib] = await Promise.all([call('/api/prefs'), call('/api/library')]);
    const ins = h('textarea', { rows: 4, maxLength: 1500, value: lib.instructions, ariaLabel: 'Instruksi', placeholder: 'Cara kamu ingin Tanya AI merespons' });
    ins.onchange = async () => { try { await call('/api/instructions', 'PUT', { text: ins.value }); toast('Instruksi disimpan'); } catch (e) { fail(e); } };
    const mems = lib.memories.map((m) => info(m.text, new Date(m.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }), h('button', { type: 'button', className: 'iconbtn', ariaLabel: `Lupakan: ${m.text}`, onclick: async () => { try { await call(`/api/memories/${m.id}`, 'DELETE'); show(); } catch (e) { fail(e); } } }, icon('close'))));
    return [
      label('Instruksi'), h('div', { className: 'group-card pad' }, ins), hint('Berlaku untuk semua percakapan.'),
      label('Memori'),
      group(pref(p, 'memory', 'Pembuatan memori dari chat', 'Izinkan Tanya AI menyimpan hal penting tentang kamu dan memakainya lagi.'),
        pref(p, 'pastChats', 'Ingat chat lama', 'Cari di percakapan sebelumnya saat nyambung dengan pertanyaanmu.'),
        tap('Setel ulang memori', '', async () => { if (!(await confirmSheet('Setel ulang memori?', 'Semua yang diingat tentang kamu akan dihapus. Riwayat chat tetap ada.'))) return; try { await call('/api/memories', 'DELETE'); show(); } catch (e) { fail(e); } }, { cls: 'danger' })),
      label(`Yang diingat (${mems.length})`),
      mems.length ? group(...mems) : hint('Belum ada. Ceritakan sesuatu di chat, atau tambah lewat tombol + di atas. Contoh: "ingat, gue jualan lewat reddogflog".'),
    ];
  }, add() {
    const text = field('Yang perlu diingat', { rows: 3, maxLength: 300, required: true }, 'textarea');
    sheetForm('Tambah ingatan', [text.row], 'Simpan', async () => { await call('/api/memories', 'POST', { text: text.input.value }); show(); });
  } },
  kemampuan: { title: 'Kemampuan', async draw() {
    const [p, me] = await Promise.all([call('/api/prefs'), call('/api/me')]);
    return [group(
      pref(p, 'autoWeb', 'Cari web otomatis', me.webSearch ? 'Untuk pertanyaan soal hal terbaru, cari dulu sebelum menjawab.' : 'Pencarian web belum diaktifkan di server.', 'globe'),
      pref(p, 'connectors', 'Pakai konektor', 'Izinkan Tanya AI memakai alat dari GitHub, Drive, dan server MCP yang tersambung.', 'plug'),
      pref(p, 'pastChats', 'Ingat chat lama', 'Sambungkan jawaban dengan percakapan sebelumnya.', 'search'))];
  } },
  privasi: { title: 'Privasi', async draw() {
    return [
      h('div', { className: 'group-card pad' }, h('strong', { textContent: 'Data kamu' }), h('p', { className: 'muted', textContent: 'Chat, ingatan, dan instruksi disimpan di server ini. Token konektor disimpan terenkripsi. Pesan yang dijawab model cloud diteruskan ke penyedia API.' })),
      group(tap('Ekspor data chat', 'Unduh semua chat dan ingatan (.json).', async () => { try { await save('tanya-ai-data.json', JSON.stringify(await call('/api/export'), null, 2)); } catch (e) { fail(e); } }, { ic: 'down' })),
      group(tap('Hapus semua chat', 'Tidak bisa dikembalikan.', async () => { if (!(await confirmSheet('Hapus semua chat?', 'Seluruh riwayat percakapan akan dihapus permanen.'))) return; try { await call('/api/conversations', 'DELETE'); toast('Semua chat dihapus'); } catch (e) { fail(e); } }, { ic: 'trash', cls: 'danger' })),
    ];
  } },
  konektor: { title: 'Konektor', async draw() {
    const [p, me, servers, drive] = await Promise.all([call('/api/prefs'), call('/api/me'), call('/api/mcp'), call('/api/google')]);
    const github = servers.find((s) => s.name === 'GitHub');
    const manage = (s) => {
      const d = openSheet(s.name,
        h('p', { className: 'muted wrap-any', textContent: `${s.url} · ${s.tools.length} alat` }),
        group(toggle('Aktif', '', s.enabled, async (v) => { await call(`/api/mcp/${s.id}`, 'PATCH', { enabled: v }); s.enabled = v; }),
          toggle('Boleh mengubah data', 'AI boleh memakai alat yang membuat, mengubah, atau menghapus data di layanan ini.', s.writes, async (v) => { await call(`/api/mcp/${s.id}`, 'PATCH', { writes: v }); s.writes = v; })),
        s.tools.length ? h('p', { className: 'muted wrap-any', textContent: s.tools.map((t) => t.name).join(', ') }) : null,
        action('redo', 'Cek ulang koneksi', async () => { try { const r = await call(`/api/mcp/${s.id}/refresh`, 'POST'); toast(`Tersambung, ${r.tools} alat`); } catch (e) { fail(e); } }),
        action('trash', 'Putuskan', async () => { try { await call(`/api/mcp/${s.id}`, 'DELETE'); d.close(); } catch (e) { fail(e); } }, 'danger'));
      d.addEventListener('close', () => show());
    };
    const githubForm = () => {
      const t = field('Fine-grained token (izin baca)', { type: 'password', required: true, autocomplete: 'off', placeholder: 'github_pat_...' });
      sheetForm('Hubungkan GitHub', [t.row, h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener', textContent: 'Buat token di GitHub' })], 'Hubungkan', async () => { const r = await call('/api/mcp', 'POST', { preset: 'github', token: t.input.value }); toast(`GitHub tersambung, ${r.tools} alat`); show(); });
    };
    const connectDrive = async () => {
      try {
        if (!drive.available) return openSheet('Google Drive belum aktif', h('p', { className: 'muted wrap-any', textContent: `Pengelola server perlu mengisi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, dan APP_URL di .env, lalu mendaftarkan redirect URI ${drive.redirectUri}` }));
        if (!drive.connected) location.href = (await call('/api/google/start', 'POST')).url;
        else if (await confirmSheet('Putuskan Google Drive?', 'Tanya AI tidak bisa membaca file Drive kamu lagi.', 'Putuskan')) { await call('/api/google', 'DELETE'); show(); }
      } catch (e) { fail(e); }
    };
    const others = servers.filter((s) => s !== github);
    return [
      group(pref(p, 'connectors', 'Pakai konektor', 'Tanya AI memilih alat yang cocok dari konektor yang tersambung.', 'plug')),
      label('Bawaan'),
      group(info('Pencarian web', me.webSearch ? 'Keenable lewat MCP, sudah aktif.' : 'Belum aktif. Isi KEENABLE_API_KEY di server.', h('em', { textContent: me.webSearch ? 'Aktif' : 'Nonaktif' })),
        tap('GitHub', 'Baca repo, issue, dan pull request.', () => (github ? manage(github) : githubForm()), { value: github ? 'Atur' : 'Hubungkan' }),
        tap('Google Drive', 'Cari dan baca file (hanya baca).', connectDrive, { value: drive.connected ? 'Tersambung' : 'Hubungkan' })),
      label('Server MCP'),
      others.length ? group(...others.map((s) => tap(s.name, `${s.tools.length} alat${s.enabled ? '' : ' · nonaktif'}`, () => manage(s), { value: 'Atur' }))) : hint('Belum ada. Tekan + untuk menyambungkan server MCP (HTTP).'),
    ];
  }, add() {
    const name = field('Nama', { maxLength: 40, required: true, placeholder: 'Contoh: Rustudio MCP' });
    const url = field('Alamat (URL)', { type: 'url', required: true, placeholder: 'https://contoh.com/mcp' });
    const tok = field('Token atau API key (kalau ada)', { type: 'password', autocomplete: 'off' });
    const head = field('Nama header untuk token', { value: 'Authorization' });
    sheetForm('Tambah konektor MCP', [name.row, url.row, tok.row, head.row], 'Sambungkan', async () => { const r = await call('/api/mcp', 'POST', { name: name.input.value, url: url.input.value, token: tok.input.value, header: head.input.value }); toast(`Tersambung, ${r.tools} alat`); show(); });
  } },
  api: { title: 'API key', async draw() {
    const d = await call('/api/keys');
    const day = (t) => (t ? new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : 'belum pernah');
    const sample = `curl ${d.baseUrl}/chat/completions \\\n  -H "Authorization: Bearer API_KEY_KAMU" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model": "${d.models[0] || 'NAMA_MODEL'}", "messages": [{"role": "user", "content": "Halo"}]}'`;
    return [
      label('Kunci kamu'),
      d.keys.length ? group(...d.keys.map((k) => info(k.name, `${k.hint} · dibuat ${day(k.created_at)}, dipakai ${day(k.used_at)}`, h('button', { type: 'button', className: 'iconbtn danger', ariaLabel: `Hapus key ${k.name}`, onclick: async () => { if (!(await confirmSheet('Hapus API key?', `Aplikasi yang memakai "${k.name}" akan berhenti jalan.`))) return; try { await call(`/api/keys/${k.id}`, 'DELETE'); show(); } catch (e) { fail(e); } } }, icon('trash'))))) : hint('Belum ada API key. Tekan + untuk membuat.'),
      label('Alamat (format OpenAI)'),
      group(copyRow('Base URL', d.baseUrl), copyRow('Endpoint chat', `${d.baseUrl}/chat/completions`), copyRow('Daftar model', `${d.baseUrl}/models`)),
      hint(`Model: ${d.models.join(', ') || 'belum ada yang siap'}. Terpakai hari ini ${d.used} dari ${d.limit}.`),
      label('Contoh pakai'), h('pre', { className: 'sample', textContent: sample }),
    ];
  }, add() {
    const name = field('Nama key', { maxLength: 40, placeholder: 'Contoh: bot WhatsApp' });
    sheetForm('Buat API key', [name.row], 'Buat', async () => {
      const r = await call('/api/keys', 'POST', { name: name.input.value });
      setTimeout(() => openSheet('Salin sekarang', h('p', { className: 'muted', textContent: 'Key ini tidak akan ditampilkan lagi.' }), group(copyRow('API key', r.key))).addEventListener('close', () => show()));
    });
  } },
  skill: { title: 'Skill', async draw() {
    const list = await call('/api/skills');
    const manage = (s) => {
      const d = openSheet(s.name, h('p', { className: 'muted', textContent: s.description }),
        group(toggle('Aktif', '', s.enabled, async (v) => { await call(`/api/skills/${s.id}`, 'PATCH', { enabled: v }); s.enabled = v; }),
          s.builtin ? null : toggle('Selalu pakai', 'Masukkan ke setiap chat.', s.always, async (v) => { await call(`/api/skills/${s.id}`, 'PATCH', { always: v }); s.always = v; })),
        s.builtin ? null : action('trash', 'Hapus skill', async () => { try { await call(`/api/skills/${s.id}`, 'DELETE'); d.close(); } catch (e) { fail(e); } }, 'danger'));
      d.addEventListener('close', () => show());
    };
    return [hint('Skill adalah instruksi yang diikuti AI. Panggil dengan mengetik /nama-skill di chat.'),
      list.length ? group(...list.map((s) => tap(s.builtin ? `${s.name} (bawaan)` : s.name, s.description, () => manage(s), { value: s.enabled ? 'Aktif' : 'Mati' }))) : hint('Belum ada skill.')];
  }, add() {
    const file = field('Impor file SKILL.md', { type: 'file', accept: '.md,.txt' });
    const url = field('atau link file .md', { type: 'url', placeholder: 'https://github.com/nama/repo/blob/main/SKILL.md' });
    const name = field('atau tulis sendiri: nama', { maxLength: 50 });
    const desc = field('Kapan dipakai', { maxLength: 300 });
    const body = field('Instruksinya', { rows: 5, maxLength: 20000 }, 'textarea');
    sheetForm('Tambah skill', [file.row, url.row, name.row, desc.row, body.row], 'Tambah', async () => {
      const f = file.input.files[0];
      if (f && f.size > 200000) throw new Error('File skill terlalu besar.');
      const r = await call('/api/skills', 'POST', { name: name.input.value, description: desc.input.value, body: body.input.value, url: url.input.value, markdown: f ? await f.text() : '' });
      toast(`Skill "${r.name}" ditambahkan`); show();
    });
  } },
  aplikasi: { title: 'Aplikasi', async draw() {
    const enter = toggle('Enter untuk kirim', 'Di komputer. Shift+Enter tetap baris baru.', local('enterSend', 'on') !== 'off', (v) => localStorage.setItem('enterSend', v ? 'on' : 'off'));
    return [group(enter), hint('Mau seperti aplikasi? Buka menu browser lalu pilih "Tambahkan ke layar utama".')];
  } },
  suara: { title: 'Suara dan dikte', async draw() {
    const ok = window.SpeechRecognition || window.webkitSpeechRecognition;
    return [group(choice('Bahasa dikte', 'dictLang', 'id-ID', [['id-ID', 'Indonesia'], ['en-US', 'Inggris'], ['ms-MY', 'Melayu']])),
      hint(ok ? 'Tekan ikon mikrofon di kotak chat untuk bicara. Pengenalan suara dikerjakan oleh browser.' : 'Browser ini belum mendukung dikte. Coba Chrome.')];
  } },
};
const ALIAS = { koneksi: 'konektor', memori: 'asisten' };
let drawing = 0;
async function show() {
  const raw = location.hash.slice(1), key = ALIAS[raw] ?? (PAGES[raw] ? raw : ''), page = PAGES[key], mine = ++drawing;
  document.title = `${page.title} - Tanya AI`;
  $('#heading').textContent = page.title;
  $('#back').href = key ? '#' : '/app.html'; $('#back').replaceChildren(icon('back'));
  $('#add').hidden = !page.add; $('#add').replaceChildren(icon('plus')); $('#add').ariaLabel = 'Tambah'; $('#add').onclick = () => page.add();
  try { const nodes = await page.draw(); if (mine === drawing) $('#view').replaceChildren(...nodes); } catch (e) { fail(e); }
  const drive = new URLSearchParams(location.search).get('drive');
  if (drive) { toast(drive === '1' ? 'Google Drive tersambung' : 'Google Drive gagal disambungkan', drive !== '1'); history.replaceState(null, '', `/settings.html#${key}`); }
}
addEventListener('hashchange', () => { document.querySelectorAll('dialog').forEach((d) => d.close()); $('#view').replaceChildren(); show(); scrollTo(0, 0); });
show();
