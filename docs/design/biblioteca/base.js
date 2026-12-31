const D = JSON.parse(document.getElementById('dados').textContent), SVGS = JSON.parse(document.getElementById('desenhos').textContent);
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], main = $('#tela');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const data = (d) => new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const pl = (n, um, varios = um + 's') => `${n} ${n === 1 ? um : varios}`;
const I = { busca: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5', fechar: 'M6 6l12 12M18 6L6 18', processos: 'M3 3h7v7H3zM14 14h7v7h-7zM10 6.5h4a2 2 0 0 1 2 2V14', pop: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4', baixo: 'M6 9l6 6 6-6', baixar: 'M12 4v12M7 11l5 5 5-5M5 20h14', expandir: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  pessoa: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', local: 'M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', imagem: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01',
  area: 'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18zM6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4', codigo: 'M5 9h15M4 15h15M10 4L8 20M16 4l-2 16', versao: 'M3 12a9 9 0 1 0 9-9 9.750 9.750 0 0 0-6.740 2.740L3 8M3 3v5h5M12 7v5l4 2', calendario: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4', relogio: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.500V12l3 2', repetir: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3', lista: 'M9 6h11M9 12h11M9 18h11M4.500 6h.010M4.500 12h.010M4.500 18h.010',
  moeda: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM14.5 9.8c-.3-1-1.3-1.6-2.5-1.6-1.500 0-2.500.8-2.500 1.900s1 1.600 2.500 1.900 2.500.8 2.500 1.900-1 1.900-2.500 1.900c-1.200 0-2.200-.6-2.500-1.600M12 6.500v1.700M12 15.800v1.700', pessoas: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.870M16 3.130a4 4 0 0 1 0 7.750', 'pessoa-mais': 'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M8.500 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6', fluxo: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2', megafone: 'M3 11l18-5v12L3 14v-3zM11.600 16.800a3 3 0 1 1-5.800-1.600' };
const ic = (n, t = 20) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[n]}"/></svg>`;

/* ===== Documentos ===== */
const area = new Map(D.areas.map((a) => [a.id, a])), PR = new Map(D.processos.map((p) => [p.c, p])), PO = new Map(D.pops.map((o) => [o.c, o]));
for (const p of D.processos) { p.k = 'processo'; p.pops = D.pops.filter((o) => o.p === p.c); }
for (const o of D.pops) { o.k = 'pop'; o.pr = PR.get(o.p); o.area = o.pr.area; }
const DOCS = [...D.processos, ...D.pops], href = (d) => `#/${d.k}/${d.c}`;
const icone = (d) => `<span class="ic ${d.k === 'pop' ? 'po' : ''}">${ic(d.k === 'pop' ? 'pop' : 'processos', 24)}</span>`;
const tag = (d) => `<span class="tag ${d.k === 'pop' ? 'po' : ''}">${d.k === 'pop' ? 'POP' : 'Processo'}</span>`;
const onde = (d) => [area.get(d.area).nome, d.k === 'pop' && d.pr.nome].filter(Boolean).join(' · ');
