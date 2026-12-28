/* ===== Sugestões enquanto digita ===== */
const limpador = (i) => { const b = i.parentElement.querySelector('.limpa'); if (b) b.hidden = !i.value; };
function ligarBuscas() { for (const f of $$('form.busca')) { if (f.dataset.ok || f.id === 'f-busca') { if (f.id === 'f-busca' && !f.dataset.ok) { f.dataset.ok = 1; const i = $('input', f); $('.limpa', f).addEventListener('click', () => { i.value = ''; i.dispatchEvent(new Event('input')); limpador(i); i.focus(); }); i.addEventListener('input', () => limpador(i)); } continue; }
  f.dataset.ok = 1; const i = $('input', f), cx = document.createElement('div'), id = `sug-${i.id}`; cx.className = 'sug'; cx.id = id; cx.hidden = true; cx.setAttribute('role', 'listbox'); cx.setAttribute('aria-label', 'Sugestões'); f.append(cx);
  for (const [k, v] of [['role', 'combobox'], ['aria-expanded', 'false'], ['aria-controls', id], ['aria-autocomplete', 'list']]) i.setAttribute(k, v); let op = [], sel = -1;
  const fechar = () => { cx.hidden = true; sel = -1; i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); };
  const escolher = (n) => { sel = n; $$('[role=option]', cx).forEach((o, k) => { o.setAttribute('aria-selected', k === n); if (k === n) i.setAttribute('aria-activedescendant', o.id); }); if (n < 0) i.removeAttribute('aria-activedescendant'); };
  const todos = () => `#/busca?q=${encodeURIComponent(i.value.trim())}`;
  const abrir = () => { limpador(i); const v = i.value.trim(); if (v.length < 2) return fechar(); const r = buscar(v), l = r.slice(0, 6); op = l.map((x) => href(x.d) + (x.parte >= 0 ? `?s=${x.d.partes[x.parte].s}` : ''));
    cx.innerHTML = l.length ? l.map((x, k) => `<div role="option" id="${id}-${k}" aria-selected="false" data-k="${k}">${tag(x.d)}<b>${realce(x.d.nome, v)}</b><small>${x.parte >= 0 && /^Etapa/.test(x.d.partes[x.parte].r) ? realce(x.d.partes[x.parte].r, v) : esc(onde(x.d))}</small></div>`).join('') + (r.length > l.length ? `<div role="option" class="todos" id="${id}-${l.length}" aria-selected="false" data-k="${l.length}">Ver os ${r.length} resultados</div>` : '') : '<p class="nada">Nada encontrado.</p>';
    if (r.length > l.length) op.push(todos()); sel = -1; cx.hidden = false; i.setAttribute('aria-expanded', 'true'); };
  i.addEventListener('input', abrir); i.addEventListener('focus', () => { if (i.value) abrir(); });
  i.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!cx.hidden) { e.preventDefault(); fechar(); } return; } if (cx.hidden || !op.length || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); const n = op.length; escolher(e.key === 'ArrowDown' ? (sel + 1) % n : sel <= 0 ? n - 1 : sel - 1); });
  const enviar = (e) => { e.preventDefault(); const v = i.value.trim(), u = sel >= 0 ? op[sel] : v ? todos() : '#/busca'; fechar(); i.blur(); ir(u); };
  f.addEventListener('submit', enviar); i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) enviar(e); }); // a tecla é tratada à parte: numa moldura isolada o formulário não é enviado
  cx.addEventListener('pointerdown', (e) => e.preventDefault()); cx.addEventListener('click', (e) => { const o = e.target.closest('[data-k]'); if (o) { fechar(); i.blur(); ir(op[+o.dataset.k]); } });
  $('.limpa', f).addEventListener('click', () => { i.value = ''; limpador(i); fechar(); i.focus(); }); f.addEventListener('focusout', (e) => { if (!f.contains(e.relatedTarget)) fechar(); }); } }

