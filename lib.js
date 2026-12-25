// Fungsi murni (tanpa database/jaringan) supaya gampang dites
export function calc(expr) {
  const s = String(expr).replace(/\s+/g, '').replace(/,/g, '.');
  if (!/^[0-9+\-*/%^().]+$/.test(s) || s.length > 200) throw new Error('Ekspresi tidak valid');
  let i = 0;
  const bad = () => new Error('Ekspresi tidak valid');
  const num = () => { const m = /^\d*\.?\d+/.exec(s.slice(i)); if (!m) throw bad(); i += m[0].length; return parseFloat(m[0]); };
  const atom = () => {
    if (s[i] === '(') { i++; const v = add(); if (s[i++] !== ')') throw bad(); return v; }
    return num();
  };
  const unary = () => { if (s[i] === '-') { i++; return -unary(); } if (s[i] === '+') { i++; return unary(); } return pow(); };
  const pow = () => { const b = atom(); if (s[i] === '^') { i++; return Math.pow(b, unary()); } return b; };
  const mul = () => { let v = unary(); while (s[i] === '*' || s[i] === '/' || s[i] === '%') { const o = s[i++], r = unary(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; };
  const add = () => { let v = mul(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], r = mul(); v = o === '+' ? v + r : v - r; } return v; };
  const v = add();
  if (i < s.length || !Number.isFinite(v)) throw bad();
  return v;
}
