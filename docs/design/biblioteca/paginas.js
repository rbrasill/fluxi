/* ===== Peças ===== */
// A trilha mostra só onde o documento está: o nome dele já é o título, logo abaixo.
const trilha = (l) => (l.length ? `<nav class="trilha w" aria-label="Caminho"><ol>${l.map(([t, h]) => `<li><a href="${h}">${esc(t)}</a></li>`).join('')}</ol></nav>` : `<p class="trilha w">${esc(D.org)}</p>`);
const RAIZ = [D.org, '#/'], daArea = (id) => [area.get(id).nome, `#/area/${id}`];
const item = (d, o = {}) => { const p = o.parte >= 0 ? d.partes[o.parte] : null, tr = p && trecho(p.t, o.q);
  return `<li><a href="${href(d)}${p ? `?s=${p.s}` : ''}">${icone(d)}<div><div class="nm">${o.tipo === false ? '' : `${tag(d)} `}${realce(d.nome, o.q)}</div><p class="${o.desc ? 'duas' : ''}">${o.desc ? esc(d.resumo) : realce(onde(d), o.q)}</p>${p ? `<p>${realce(p.r, o.q)}${tr ? `. ${tr}` : ''}</p>` : ''}</div><div class="d">${esc(o.dir ?? '')}</div></a></li>`; };
const lista = (l, o) => `<ul class="lst">${l.map((d) => item(d, typeof o === 'function' ? o(d) : o)).join('')}</ul>`;
/* Os dados do documento, cada um com o ícone num círculo. Com muitos, ficam alinhados em quatro colunas. */
const fatos = (l) => { const v = l.filter((x) => x[2]); return `<dl class="fatos ${v.length > 6 ? 'quatro' : ''}">${v.map(([i, k, t]) => `<div><span class="bola">${ic(i, 18)}</span><dt>${k}</dt><dd${i === 'codigo' ? ' class="cod"' : ''}>${esc(t)}</dd></div>`).join('')}</dl>`; };
const campo = (id) => `<label class="vh" for="${id}">Buscar processo ou POP</label><div class="campo">${ic('busca')}<input id="${id}" type="search" placeholder="Nome, código ou assunto" autocomplete="off" enterkeyhint="search"><button type="button" class="limpa" aria-label="Limpar busca" hidden>${ic('fechar', 18)}</button></div>`;
const meta = (q, o) => (q || o ? `<span class="meta">${q ? `<span>${ic('pessoa', 15)}<span><span class="vh">Quem executa: </span>${esc(q)}</span></span>` : ''}${o ? `<span>${ic('local', 15)}<span><span class="vh">Onde acontece: </span>${esc(o)}</span></span>` : ''}</span>` : '');
const desenho = (c) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SVGS[c])}`;
const aviso = (t) => { $('#aviso').textContent = t; clearTimeout(aviso.t); aviso.t = setTimeout(() => { $('#aviso').textContent = ''; }, 3500); };
/* A faixa do documento: tipo, nome, para que serve e os dados. A descrição só é cortada quando passa muito do comum. */
const faixa = (d, caminho, lead, dados, pdf) => `<div class="faixa ${d.k === 'pop' ? 'bpo' : 'papel'}">${trilha(caminho)}<div class="w"><p class="tipo">${d.k === 'pop' ? 'POP · Procedimento Operacional Padrão' : 'Processo'}</p><h1 tabindex="-1">${esc(d.nome)}</h1>${d.resumo ? `<div class="lead rico ${d.resumo.length > 700 ? 'curta' : ''}" id="lead">${lead}</div>${d.resumo.length > 700 ? '<button type="button" class="elo" id="ler" aria-expanded="false" aria-controls="lead">Ler tudo</button>' : ''}` : ''}${fatos(dados)}${pdf ? `<button type="button" class="btn" id="pdf">${ic('baixar')}Baixar em PDF</button>` : ''}</div></div>`;
/* "Nesta página": ao lado do texto no computador; no celular, uma barra que abre. */
const indice = (d, l) => `<nav class="idx ${d.k === 'pop' ? 'bpo-idx' : ''}" aria-label="Nesta página"><details ${matchMedia('(min-width: 901px)').matches ? 'open' : ''}><summary>Nesta página${ic('baixo', 18)}</summary><ol>${l.map(([s, t, sub]) => `<li${sub ? ' class="sub"' : ''}><a href="${href(d)}?s=${s}" data-sec="${s}">${esc(t)}</a></li>`).join('')}</ol></details></nav>`;

/* ===== Páginas ===== */
function inicio() {
  const rec = [...DOCS].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 5);
  main.innerHTML = `<div class="heroi">${trilha([])}<div class="w"><div class="meio"><h1 tabindex="-1">O que você precisa fazer?</h1><form class="busca g" role="search">${campo('q-inicio')}<button class="btn">Buscar</button></form>
  <div class="exemplos"><span>Exemplos:</span>${['comprar material', 'pedido de compra', 'conferir entrega', 'cotação'].map((t) => `<button type="button" data-q="${t}">${t}</button>`).join('')}</div></div></div></div>
  <div class="w"><section class="sec" aria-label="Tipos de documento"><div class="tipos"><a class="bpr" href="#/busca?tipo=processo"><span class="ic">${ic('processos', 24)}</span><span><b>Processos</b>Mostram como um trabalho acontece, do começo ao fim.</span></a><a class="bpo" href="#/busca?tipo=pop"><span class="ic po">${ic('pop', 24)}</span><span><b>POPs</b>Ensinam a fazer uma atividade, passo a passo.</span></a></div></section>
  <section class="sec"><div class="cab"><h2>Áreas</h2></div><ul class="areas" style="--n:${Math.min(3, D.areas.length)}">${D.areas.map((a) => `<li><a href="#/area/${a.id}">${ic(a.i, 26)}<b>${esc(a.nome)}</b><span>${D.processos.filter((p) => p.area === a.id).map((p) => esc(p.nome)).join(', ')}</span></a></li>`).join('')}</ul></section>
  <section class="sec"><div class="cab"><h2>Publicados recentemente</h2><a href="#/busca">Ver todos os documentos</a></div>${lista(rec, (d) => ({ dir: data(d.data) }))}</section></div>`;
  return 'Início';
}
function paginaArea(a) {
  const ps = D.processos.filter((p) => p.area === a.id);
  main.innerHTML = `${trilha([RAIZ])}<div class="w"><section class="sec" style="padding-top:28px"><h1 tabindex="-1">${esc(a.nome)}</h1>${a.desc ? `<p style="margin-top:10px;font-size:18px">${esc(a.desc)}</p>` : ''}<div class="cab" style="margin-top:36px"><h2>Processos</h2></div>${lista(ps, (p) => ({ tipo: false, desc: true, dir: p.pops.length ? pl(p.pops.length, 'POP') : '' }))}</section></div>`;
  return a.nome;
}
/* As etapas com o desenho do PDF do processo: número num círculo, título num cartão com textura, quem executa e onde acontece em azul, a linha de pontos, cada atividade saindo dela numa curva e a marca de fim. */
const galho = '<svg class="galho" width="56" height="16" viewBox="0 0 56 16" aria-hidden="true"><path d="M1.5 0 C1.5 7 6 11 14 11 H44" fill="none" stroke="#C6C8DA" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="0 5.2"/><circle cx="51" cy="11" r="3.3" fill="#fff" stroke="#A9ADC9" stroke-width="1.5"/></svg>';
const etapasDoProcesso = (l) => `<ol class="ets">${l.map((e, i) => { const fim = i === l.length - 1; return `<li id="s-etapa-${i + 1}"><span class="num" aria-hidden="true">${i + 1}</span><div class="blocos"><div class="bl">${!fim || e.s.length ? '<span class="fio"></span>' : ''}<h3><span class="vh">Etapa ${i + 1}: </span>${esc(e.n)}</h3>${meta(e.q, e.o)}${e.t ? `<p>${esc(e.t)}</p>` : ''}</div>${e.s.map((s, k) => `<div class="bl at">${!fim || k < e.s.length - 1 ? '<span class="fio"></span>' : ''}${galho}<h4><i>${i + 1}.${k + 1}</i> ${esc(s.n)}</h4>${meta(s.q !== e.q ? s.q : '', s.o !== e.o ? s.o : '')}${s.t ? `<p>${esc(s.t)}</p>` : ''}</div>`).join('')}</div>${fim ? '' : '<span class="seta"></span>'}</li>`; }).join('')}</ol><p class="fim"><span>Fim</span></p>`;
function paginaProcesso(p) {
  const viz = (t, l) => `<section><h2>${t}</h2>${l.length ? lista(l.map((c) => PR.get(c)), { tipo: false }) : '<p class="sem">Nenhum.</p>'}</section>`, vizinhos = p.antes.length + p.depois.length;
  main.innerHTML = `${faixa(p, [RAIZ, daArea(p.area)], p.desc, [['area', 'Área', area.get(p.area).nome], ['codigo', 'Código', p.c], ['versao', 'Versão', p.versao], ['calendario', 'Publicado em', data(p.data)], ['lista', 'Etapas', p.etapas.length && `${p.etapas.length}, com ${pl(p.etapas.reduce((n, e) => n + e.s.length, 0), 'atividade')}`], ['pop', 'POPs', p.pops.length]], p.etapas.length)}
  <div class="w pagina">${indice(p, [...(p.etapas.length ? [['etapas', 'Etapas do processo'], ...p.etapas.map((e, i) => [`etapa-${i + 1}`, `${i + 1}. ${e.n}`, true])] : []), ...(p.fluxo ? [['fluxograma', 'Fluxograma']] : []), ['pops', 'POPs deste processo'], ...(vizinhos ? [['vizinhos', 'Processos relacionados']] : [])])}
  <div>${p.etapas.length ? `<section class="parte" id="s-etapas"><h2>Etapas do processo</h2>${etapasDoProcesso(p.etapas)}</section>` : ''}
  ${p.fluxo ? `<section class="parte" id="s-fluxograma"><div class="cab"><h2>Fluxograma</h2><button type="button" class="elo" data-ampliar="${p.c}">${ic('expandir', 17)}Ampliar</button></div><button type="button" class="quadro" data-ampliar="${p.c}" aria-label="Ampliar o fluxograma"><img alt="Fluxograma do processo ${esc(p.nome)}" src="${desenho(p.c)}"></button></section>` : ''}
  <section class="parte" id="s-pops"><h2>POPs deste processo</h2>${p.pops.length ? lista(p.pops, (o) => ({ tipo: false, desc: true, dir: o.ident || o.c })) : '<p class="sem">Nenhum POP publicado.</p>'}</section>
  ${vizinhos ? `<div class="parte viz" id="s-vizinhos">${viz('Processos anteriores', p.antes)}${viz('Processos posteriores', p.depois)}</div>` : ''}</div></div>`;
  return p.nome;
}
function paginaPop(o) {
  const p = o.pr, irmaos = p.pops.filter((x) => x !== o), T = o.et.length; let n = 0;
  // Quem está envolvido só aparece quando acrescenta algo: outra área ou outro cargo além dos que já estão na página.
  const outros = o.env.filter(([a, c]) => (a && norm(a) !== norm(area.get(p.area).nome)) || (c && norm(c) !== norm(o.quem))).map((x) => x.filter(Boolean).join(': ')).join('; ');
  main.innerHTML = `${faixa(o, [RAIZ, daArea(p.area), [p.nome, href(p)]], o.obj, [['area', 'Área', area.get(p.area).nome], ['processos', 'Processo', p.nome], ['codigo', 'Identificação', o.ident || o.c], ['versao', 'Versão', o.versao], ['pessoa', 'Quem executa', o.quem], ['relogio', 'Tempo de execução', o.tempo], ['repetir', 'Frequência', o.freq], ['calendario', 'Publicado em', data(o.data)], ['pessoas', 'Áreas e cargos envolvidos', outros]], true)}
  <div class="w pagina">${indice(o, o.et.map((e, i) => [`etapa-${i + 1}`, `${i + 1}. ${e.n || `Etapa ${i + 1}`}`]))}
  <div class="texto"><h2 class="vh">Passo a passo</h2>${o.et.map((e, i) => `<section class="etapa" id="s-etapa-${i + 1}"><h3><small>Etapa ${i + 1} de ${T}</small>${esc(e.n)}</h3><ol class="passos">${e.s.map((s) => `<li><span class="n"><span class="vh">Passo </span>${++n}</span><div>${s.t ? `<div class="tx rico">${s.h}</div>` : ''}${s.i ? `<div class="jan"><div style="aspect-ratio:${s.i[0]}/${s.i[1]}">${ic('imagem', 18)}Imagem da tela</div></div>` : ''}</div></li>`).join('')}</ol></section>`).join('')}
  ${irmaos.length ? `<section class="parte"><h2>Outros POPs deste processo</h2>${lista(irmaos, { tipo: false, desc: true })}</section>` : ''}</div></div>`;
  return o.nome;
}
function paginaBusca(q) {
  const est = { q: q.get('q') || '', tipo: ['processo', 'pop'].includes(q.get('tipo')) ? q.get('tipo') : '', area: area.has(q.get('area')) ? q.get('area') : '' };
  main.innerHTML = `${trilha([RAIZ])}<div class="w sec" style="padding-top:24px"><h1 tabindex="-1" style="margin-bottom:20px">Busca</h1><form class="busca g" role="search" id="f-busca">${campo('q-busca')}</form>
  <div class="filtros"><fieldset><legend>Tipo</legend><div class="seg">${[['', 'Todos'], ['processo', 'Processos'], ['pop', 'POPs']].map(([v, t]) => `<label><input type="radio" name="tipo" value="${v}" ${est.tipo === v ? 'checked' : ''}>${t}</label>`).join('')}</div></fieldset><div><label class="r" for="f-area">Área</label><select id="f-area"><option value="">Todas as áreas</option>${D.areas.map((a) => `<option value="${a.id}" ${est.area === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></div></div><div id="res"></div><p class="vh" role="status" id="fala"></p></div>`;
  const i = $('#q-busca'); i.value = est.q; limpador(i);
  const mostrar = () => { const v = est.q.trim(), serve = (d) => (!est.tipo || d.k === est.tipo) && (!est.area || d.area === est.area), tudo = v ? buscar(v) : [...DOCS].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((d) => ({ d, parte: -1 })), l = tudo.filter((x) => serve(x.d)), nq = `“${esc(v)}”`; let h;
    if (l.length) h = `<p class="qtd">${pl(l.length, v ? 'resultado' : 'documento')}${v ? ` para ${nq}` : ''}</p><ul class="lst">${l.map((x) => item(x.d, { q: v, parte: x.parte, dir: x.d.ident || x.d.c })).join('')}</ul>`;
    else if (tudo.length) h = `<div class="vazio"><h2>Nenhum resultado com esses filtros</h2><p>${tudo.length === 1 ? 'Há 1 resultado' : `Há ${tudo.length} resultados`}${v ? ` para ${nq}` : ''} em outras áreas ou tipos.</p><button type="button" class="btn" id="limpar">Limpar filtros</button></div>`;
    else h = `<div class="vazio"><h2>Nada encontrado para ${nq}</h2><p>Confira a escrita ou tente uma palavra só.</p><p style="margin-top:24px;font-weight:600">Procure pela área</p><ul>${D.areas.map((a) => `<li><a class="btn s" href="#/area/${a.id}">${esc(a.nome)}</a></li>`).join('')}</ul></div>`;
    $('#res').innerHTML = h; clearTimeout(mostrar.t); mostrar.t = setTimeout(() => { const f = $('#fala'); if (f) f.textContent = l.length ? pl(l.length, v ? 'resultado' : 'documento') : 'Nenhum resultado'; }, 500); };
  const mudou = () => { const u = new URLSearchParams(); for (const k of ['q', 'tipo', 'area']) if (est[k].trim()) u.set(k, est[k].trim()); trocar(`#/busca${u.size ? `?${u}` : ''}`); mostrar(); };
  i.addEventListener('input', () => { est.q = i.value; mudou(); }); for (const r of $$('input[name=tipo]')) r.addEventListener('change', () => { est.tipo = r.value; mudou(); }); $('#f-area').addEventListener('change', (e) => { est.area = e.target.value; mudou(); });
  $('#f-busca').addEventListener('submit', (e) => { e.preventDefault(); i.blur(); }); $('#res').addEventListener('click', (e) => { if (e.target.closest('#limpar')) { est.tipo = est.area = ''; $('input[name=tipo][value=""]').checked = true; $('#f-area').value = ''; mudou(); i.focus(); } });
  mostrar(); return 'Busca';
}

/* ===== Navegação: cada tela tem endereço, e o voltar do navegador devolve a rolagem ===== */
let atual = '', chave = 0, livre = true, docAberto = '', marcar = null; const rolagem = {};
const ler = () => { const h = livre ? location.hash : atual, [c, q = ''] = (h || '#/').replace(/^#\/?/, '').split('?'); return { p: c.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(q) }; };
const gravar = (u, nova) => { try { history[nova ? 'pushState' : 'replaceState']({ k: nova ? ++chave : chave }, '', u); } catch { livre = false; if (nova) chave++; } atual = u; };
const trocar = (u) => gravar(u, false);
function mostrarTela(foco) {
  const { p, q } = ler(); let t; const doc = p[0] === 'processo' ? PR.get(p[1]) : p[0] === 'pop' ? PO.get(p[1]) : null, este = doc ? `${p[0]}/${p[1]}` : '';
  if (este && este === docAberto) { irParaSecao(q.get('s'), true); return; }
  docAberto = este; marcar = null;
  if (doc) t = doc.k === 'pop' ? paginaPop(doc) : paginaProcesso(doc); else if (p[0] === 'area' && area.has(p[1])) t = paginaArea(area.get(p[1])); else if (p[0] === 'busca') t = paginaBusca(q); else if (!p.length) t = inicio();
  else { main.innerHTML = `${trilha([RAIZ])}<div class="w sec"><div class="vazio"><h1 tabindex="-1" style="font-size:24px">Documento não encontrado</h1><p>Ele pode ter saído do ar.</p><a class="btn" href="#/">Ir para o início</a></div></div>`; t = 'Documento não encontrado'; }
  document.title = p.length ? `${t} · Biblioteca INCFlow` : 'Biblioteca INCFlow'; $('#busca-topo').hidden = !p.length || p[0] === 'busca'; const qt = $('#q-topo'); qt.value = ''; limpador(qt); ligarBuscas();
  if (foco) $('h1', main)?.focus({ preventScroll: true }); if (doc) { vigiar(); if (q.get('s')) irParaSecao(q.get('s')); }
}
const irParaSecao = (s, suave) => { const e = s && document.getElementById(`s-${s}`), comportamento = suave && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto'; if (!e) return scrollTo({ top: 0, behavior: comportamento }); e.scrollIntoView({ behavior: comportamento, block: 'start' }); e.tabIndex = -1; e.focus({ preventScroll: true }); };
const ir = (u) => { rolagem[chave] = scrollY; const antes = docAberto; gravar(u, true); mostrarTela(true); if ((docAberto !== antes || !docAberto) && !ler().q.get('s')) scrollTo(0, 0); };
addEventListener('popstate', (e) => { rolagem[chave] = scrollY; chave = e.state?.k ?? 0; atual = location.hash; docAberto = ''; mostrarTela(true); scrollTo(0, rolagem[chave] ?? 0); });
try { history.scrollRestoration = 'manual'; } catch { /* sem histórico */ }
/* A etapa que está na tela fica marcada em "Nesta página". */
function vigiar() { const ls = $$('.idx a'); if (!ls.length) return; marcar = () => { const lim = innerHeight * 0.34; let a = ls[0]; for (const l of ls) { const e = document.getElementById(`s-${l.dataset.sec}`); if (e && e.getBoundingClientRect().top <= lim) a = l; } for (const l of ls) l === a ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current'); }; marcar(); }
let pedido = 0; addEventListener('scroll', () => { if (marcar && !pedido) pedido = requestAnimationFrame(() => { pedido = 0; marcar?.(); }); }, { passive: true });
