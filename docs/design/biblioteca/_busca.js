/* ===== Busca: nome, código, identificação, processo, área e o texto do documento. Aceita sem acento e com um erro de digitação. ===== */
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), pal = (s) => norm(s ?? '').match(/[a-z0-9]+/g) || [];
const VAZIAS = new Set('a o e as os um uma de do da dos das em no na nos nas para pra por com como que qual ao se ser ou meu minha'.split(' '));
const umErro = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const r = (x, y) => a.slice(i + x) === b.slice(i + y); return r(1, 1) || r(1, 0) || r(0, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && r(2, 2)); };
// Igual, começo da palavra, mesma raiz ("cadastrar" encontra "cadastro") ou um erro de digitação.
const casa = (t, w) => { if (w === t) return 1; if (t.length >= 2 && w.startsWith(t)) return 0.9; if (t.length < 5 || w.length < 5) return 0; let i = 0; while (i < t.length && t[i] === w[i]) i++; return i >= 5 && i >= t.length - 2 && i >= w.length - 3 ? 0.7 : umErro(t, w) ? 0.6 : 0; };
const melhor = (t, ws) => { let m = 0; for (const w of ws) { const c = casa(t, w); if (c > m) { m = c; if (m === 1) break; } } return m; };
const termos = (q) => { const p = pal(q), u = p.filter((t) => !VAZIAS.has(t)); return u.length ? u : p; };
const partes = (d) => (d.k === 'processo' ? [{ s: 'descricao', r: 'Descrição', t: d.resumo }, ...d.etapas.flatMap((e, i) => [{ s: `etapa-${i + 1}`, r: `Etapa ${i + 1}: ${e.n}`, t: [e.t, e.q].join(' ') }, ...e.s.map((x, k) => ({ s: `etapa-${i + 1}`, r: `Atividade ${i + 1}.${k + 1}: ${x.n}`, t: x.t }))])]
  : [{ s: 'objetivo', r: 'Objetivo', t: d.resumo }, ...d.et.flatMap((e, i) => e.s.map((x) => ({ s: `etapa-${i + 1}`, r: `Etapa ${i + 1}${e.n ? `: ${e.n}` : ''}`, t: x.t })))]);
let indexado = false;
const indexar = () => { if (indexado) return; indexado = true; for (const d of DOCS) { d.partes = partes(d); d.ix = { n: pal(d.nome), c: norm(d.c + (d.ident || '')).replace(/[^a-z0-9]/g, ''), p: d.k === 'pop' ? pal(d.pr.nome) : [], a: pal(area.get(d.area).nome), r: d.partes.map((x) => pal(x.r)), t: d.partes.map((x) => new Set(pal(x.t))) }; } };
function buscar(q) {
  indexar(); const ts = termos(q), cod = norm(q).replace(/[^a-z0-9]/g, ''); if (!ts.length) return [];
  const r = DOCS.map((d) => { let s = cod.length >= 3 && d.ix.c.includes(cod) ? 60 : 0, ok = s ? ts.length : 0, parte = -1;
    if (!s) for (const t of ts) { const fora = Math.max(melhor(t, d.ix.n) * 10, melhor(t, d.ix.p) * 5, melhor(t, d.ix.a) * 4); let dentro = 0; d.ix.t.forEach((w, i) => { const m = Math.max(melhor(t, w) * 2, melhor(t, d.ix.r[i]) * 3); if (m > dentro) { dentro = m; if (!fora && parte < 0) parte = i; } }); const v = Math.max(fora, dentro); if (v) { ok++; s += v; } }
    return { d, s, ok, parte }; }).filter((x) => x.ok === ts.length);
  return r.sort((a, b) => b.s - a.s || (a.d.k === 'processo' ? 0 : 1) - (b.d.k === 'processo' ? 0 : 1) || a.d.nome.localeCompare(b.d.nome, 'pt-BR'));
}
const realce = (s, q) => { const ts = q ? termos(q) : []; return ts.length ? String(s).split(/([\p{L}\d]+)/u).map((w, i) => (i % 2 && ts.some((t) => casa(t, norm(w))) ? `<mark>${esc(w)}</mark>` : esc(w))).join('') : esc(s); };
const trecho = (t, q) => { const ts = termos(q), ps = [...t.matchAll(/[\p{L}\d]+/gu)], m = ps.find((x) => ts.some((k) => casa(k, norm(x[0])))); if (!m) return ''; let i = Math.max(0, m.index - 60), f = Math.min(t.length, m.index + 110); if (i) i = t.indexOf(' ', i) + 1; if (f < t.length) f = t.lastIndexOf(' ', f); return `${i ? '… ' : ''}${realce(t.slice(i, f), q)}${f < t.length ? ' …' : ''}`; };

