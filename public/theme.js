// Tema dan ukuran huruf dipasang sebelum halaman digambar supaya tidak berkedip. Bawaannya gelap.
(() => {
  const root = document.documentElement;
  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const apply = () => {
    const t = read('theme') || 'dark';
    if (t === 'system') delete root.dataset.theme; else root.dataset.theme = t;
    root.dataset.size = read('size') || 'normal';
  };
  apply();
  window.applyLook = apply;
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-theme-toggle]')) return;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    try { localStorage.setItem('theme', dark ? 'light' : 'dark'); } catch { /* mode privat */ }
    root.dataset.theme = dark ? 'light' : 'dark';
  });
})();
