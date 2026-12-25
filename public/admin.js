const $ = (s) => document.querySelector(s);
const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` };
const n = (v) => Number(v).toLocaleString('id-ID');
const get = (p) => fetch(p, { headers: H });
const cell = (tr, v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); };
async function load() {
  const [s, k, u] = await Promise.all([get('/api/admin/summary'), get('/api/admin/apikey'), get('/api/admin/users')]);
  if (!u.ok) { $('#state').textContent = u.status === 403 ? 'Akun ini bukan admin.' : 'Masuk dulu di halaman utama.'; $('#keyinfo').textContent = ''; return; }
  const sm = await s.json(), key = await k.json(), rows = await u.json();
  const stats = $('#stats'); stats.innerHTML = '';
  [['Token hari ini (perkiraan)', n(sm.tokensToday)],
   ['Chat hari ini', n(sm.chatsToday) + (sm.globalLimit ? ` / ${n(sm.globalLimit)}` : '')],
   ['Token 7 hari (perkiraan)', n(sm.last7.reduce((a, d) => a + d.tokens, 0))]].forEach(([l, v]) => {
    const d = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span');
    d.className = 'stat'; b.textContent = v; sp.textContent = l; d.append(b, sp); stats.append(d);
  });
  $('#keyinfo').textContent = `Key aktif: ${key.hint} (dari ${key.source})`;
  $('#state').textContent = `${rows.length} user`;
  const tb = $('#rows'); tb.innerHTML = '';
  rows.forEach((r) => {
    const tr = document.createElement('tr'); if (r.blocked) tr.className = 'blocked';
    cell(tr, r.username); cell(tr, n(r.today)); cell(tr, n(r.tokens_today)); cell(tr, n(r.tokens_total));
    const td = document.createElement('td'), b = document.createElement('button');
    b.className = 'ghost'; b.textContent = r.blocked ? 'Buka blokir' : 'Blokir';
    b.onclick = async () => { await fetch(`/api/admin/users/${r.id}/block`, { method: 'POST', headers: H, body: JSON.stringify({ blocked: !r.blocked }) }); load(); };
    td.append(b); tr.append(td); tb.append(tr);
  });
}
$('#keyform').addEventListener('submit', async (e) => {
  e.preventDefault(); const msg = $('#keymsg'); msg.textContent = 'Mengecek key...';
  const r = await fetch('/api/admin/apikey', { method: 'POST', headers: H, body: JSON.stringify({ key: $('#newkey').value.trim() }) });
  const d = await r.json().catch(() => ({}));
  msg.textContent = r.ok ? 'Key berhasil diganti.' : d.error || 'Gagal.';
  if (r.ok) { $('#newkey').value = ''; load(); }
});
load();
