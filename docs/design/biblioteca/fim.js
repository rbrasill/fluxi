/* ===== Cliques ===== */
document.addEventListener('click', (e) => { if (e.target.closest('a[href="#tela"]')) { e.preventDefault(); $('h1', main).focus(); $('h1', main).scrollIntoView({ block: 'center' }); return; } const a = e.target.closest('a[href^="#/"]');
  if (a) { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); const u = a.getAttribute('href'), dt = a.closest('.idx details'); if (dt && !matchMedia('(min-width: 901px)').matches) dt.open = false; if (u === (livre ? location.hash || '#/' : atual || '#/')) irParaSecao(ler().q.get('s'), true); else ir(u); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.q) ir(`#/busca?q=${encodeURIComponent(b.dataset.q)}`);  else if (b.id === 'ler') { const on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', on); b.textContent = on ? 'Ler menos' : 'Ler tudo'; $('#lead').classList.toggle('curta', !on); }
  else if (b.dataset.ampliar) ampliar(b.dataset.ampliar); else if (b.id === 'pdf') aviso('O PDF não é gerado neste protótipo.'); });
document.addEventListener('keydown', (e) => { if (e.key === '/' && !e.target.closest('input, select, textarea') && !dlg.open) { const i = $('#q-inicio') || $('#q-busca') || $('#q-topo'); if (i) { e.preventDefault(); i.focus(); } } });
$('#busca-topo').innerHTML = campo('q-topo'); atual = location.hash || '#/'; gravar(atual, false); mostrarTela(false);
