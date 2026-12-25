document.getElementById('year').textContent = new Date().getFullYear();
if (localStorage.getItem('token')) {
  document.querySelectorAll('[data-open]').forEach((a) => { a.textContent = 'Buka chat'; });
  document.querySelectorAll('[data-open-main]').forEach((a) => { a.textContent = 'Buka chat'; a.setAttribute('href', '/app.html'); });
}

// Kotak tanya di halaman depan: teksnya dibawa ke chat
const ask = document.getElementById('ask'), q = document.getElementById('q');
ask.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = q.value.trim();
  if (text) sessionStorage.setItem('draft', text);
  location.href = localStorage.getItem('token') ? '/app.html' : '/app.html#daftar';
});
q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask.requestSubmit(); } });
document.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', () => { q.value = b.dataset.ask; q.focus(); }));
