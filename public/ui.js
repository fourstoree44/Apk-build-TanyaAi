// Ikon dan lembar pilihan (bottom sheet) yang dipakai halaman chat dan pengaturan
const ICONS = {
  menu: 'M4 8h16M4 16h11', back: 'M19 12H5m6-6-6 6 6 6', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18',
  edit: 'M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z',
  more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', dots: 'M5.5 12v.01M12 12v.01M18.5 12v.01', check: 'm5 12.5 4.5 4.5L19 7.5', right: 'm9 6 6 6-6 6',
  up: 'M12 19V5m-6 6 6-6 6 6', stop: 'M8 8h8v8H8Z', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 3a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.700 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.500a7 7 0 0 0 0 2.400l-2 1.500 2 3.400 2.400-1a7 7 0 0 0 2 1.200l.4 2.700h4l.300-2.700a7 7 0 0 0 2-1.200l2.300 1 2-3.400-2-1.500c.1-.4.1-.8.1-1.200Z',
  sort: 'M4 7h16M7 12h10M10 17h4', copy: 'M9 9h10v11H9ZM5 15V4h10', redo: 'M20 11a8 8 0 0 0-14-4L4 9m0-5v5h5M4 13a8 8 0 0 0 14 4l2-2m0 5v-5h-5', down: 'M12 4v11m-4-4 4 4 4-4M5 20h14',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM5 20a7 7 0 0 1 14 0',
  chart: 'M5 20V11M12 20V4M19 20v-6', palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.500-2-.6-1.300.2-2.500 1.500-2.500h2.500c2 0 3.500-1.500 3.500-3.500 0-5.500-4-10-9-10ZM7.500 11v.01M10 7.500v.01M14 7.500v.01',
  spark: 'M4 18h16M5 15a7 7 0 0 1 14 0ZM12 8V5m-2 0h4', case: 'M4 8h16v12H4ZM9 8V5h6v3', shield: 'M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6ZM12 10.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3Zm0 3V16',
  plug: 'M4 4h7v7H4ZM4 13h7v7H4ZM13 13h7v7h-7ZM14 4h6v6h-6Z', key: 'M14.500 4a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11ZM10.500 13.500 4 20m3-3 2 2', book: 'M5 4h14v16H7a2 2 0 0 1-2-2ZM5 17a2 2 0 0 1 2-2h12',
  phone: 'M7 3h10v18H7ZM11 18h2', wave: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2', out: 'M14 4H5v16h9M10 12h11m-4-4 4 4-4 4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c-5 5-5 13 0 18m0-18c5 5 5 13 0 18', file: 'M6 3h9l4 4v14H6ZM14 3v5h5', image: 'M4 5h16v14H4Zm0 11 5-5 5 5 2-2 4 4M15 9v.01', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4 4',
  code: 'm9 8-5 4 5 4m6-8 5 4-5 4',
};
const icon = (name) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'more' || name === 'dots' ? 3 : 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', ICONS[name] || ''); s.append(p);
  return s;
};
const paintIcons = (root = document) => root.querySelectorAll('[data-ic]').forEach((n) => { n.prepend(icon(n.dataset.ic)); n.removeAttribute('data-ic'); });
const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return n; };

function openSheet(title, ...nodes) {
  const d = h('dialog', { className: 'pop' });
  const x = h('button', { type: 'button', className: 'round', ariaLabel: 'Tutup', onclick: () => d.close() }, icon('close'));
  d.append(h('div', { className: 'pop-head' }, h('h2', { textContent: title }), x), h('div', { className: 'pop-body' }, ...nodes));
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
  return d;
}
const action = (ic, label, onclick, cls = '') => h('button', { type: 'button', className: `rowbtn ${cls}`, onclick }, icon(ic), h('span', { textContent: label }));
function confirmSheet(title, text, label = 'Hapus') {
  return new Promise((resolve) => {
    let ok = false;
    const d = openSheet(title, h('p', { className: 'muted', textContent: text }), h('button', { type: 'button', className: 'wide danger-btn', textContent: label, onclick: () => { ok = true; d.close(); } }));
    d.addEventListener('close', () => resolve(ok));
  });
}
function askSheet(title, value = '', max = 80) {
  return new Promise((resolve) => {
    let out = null;
    const input = h('input', { value, maxLength: max, ariaLabel: title });
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); out = input.value.trim(); d.close(); } }, input, h('button', { type: 'submit', className: 'wide primary', textContent: 'Simpan' }));
    const d = openSheet(title, form);
    d.addEventListener('close', () => resolve(out));
    input.select();
  });
}
