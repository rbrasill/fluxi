/* ===== Fluxograma ampliado: roda do mouse, arrastar, dois dedos e botões ===== */
const dlg = $('#visor'), palco = $('.palco'), img = $('img', palco), saida = $('output', dlg); let v = { z: 1, x: 0, y: 0 }, minimo = 0.05;
const pinta = () => { img.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`; saida.textContent = `${Math.round(v.z * 100)}%`; };
const ajustar = () => { const W = palco.clientWidth, H = palco.clientHeight, w = img.naturalWidth || 1200, h = img.naturalHeight || 800, z = Math.min(W / w, H / h) * 0.96; minimo = z * 0.6; v = { z, x: (W - w * z) / 2, y: (H - h * z) / 2 }; pinta(); };
const zoom = (f, cx = palco.clientWidth / 2, cy = palco.clientHeight / 2) => { const z = Math.min(6, Math.max(minimo, v.z * f)); v = { z, x: cx - (cx - v.x) * (z / v.z), y: cy - (cy - v.y) * (z / v.z) }; pinta(); };
const ampliar = (c) => { $('b', dlg).textContent = PR.get(c).nome; img.alt = `Fluxograma do processo ${PR.get(c).nome}`; img.onload = ajustar; img.src = desenho(c); dlg.showModal(); if (img.complete) ajustar(); };
palco.addEventListener('wheel', (e) => { e.preventDefault(); const r = palco.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
const dedos = new Map(); palco.addEventListener('pointerdown', (e) => { palco.setPointerCapture(e.pointerId); dedos.set(e.pointerId, e); palco.classList.add('pega'); });
palco.addEventListener('pointermove', (e) => { const a = dedos.get(e.pointerId); if (!a) return; if (dedos.size === 1) { v.x += e.clientX - a.clientX; v.y += e.clientY - a.clientY; pinta(); } else { const o = [...dedos.values()].find((x) => x.pointerId !== e.pointerId), d = (p) => Math.hypot(p.clientX - o.clientX, p.clientY - o.clientY), r = palco.getBoundingClientRect(); zoom(d(e) / (d(a) || 1), (e.clientX + o.clientX) / 2 - r.left, (e.clientY + o.clientY) / 2 - r.top); } dedos.set(e.pointerId, e); });
for (const t of ['pointerup', 'pointercancel']) palco.addEventListener(t, (e) => { dedos.delete(e.pointerId); if (!dedos.size) palco.classList.remove('pega'); });
dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-z]'); if (!b) return; ({ mais: () => zoom(1.3), menos: () => zoom(1 / 1.3), ajustar, fechar: () => dlg.close() })[b.dataset.z](); }); addEventListener('resize', () => { if (dlg.open) ajustar(); });

