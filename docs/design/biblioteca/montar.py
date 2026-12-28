# Monta o protótipo da Biblioteca num arquivo HTML só: python3 docs/design/biblioteca/montar.py [pasta com dados.json e svgs.json]
import base64, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__)) + '/'; R = os.path.abspath(AQUI + '../../..') + '/'
DADOS = (os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else AQUI + 'exemplo') + '/'
b64 = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
le = lambda p: open((DADOS if p.endswith('.json') else AQUI) + p, encoding='utf-8').read()
seguro = lambda s: s.replace('<', '\\u003c')
css = le('estilo.css').replace('__FONTE__', b64(R + 'app/fontes/plus-jakarta-sans-latin-wght-normal.woff2')).replace('__TOPO__', b64(R + 'templates/processo/imagens/topo.jpg')).replace('__TITULO__', b64(R + 'templates/processo/imagens/titulo.png'))
ib = lambda n, t, p: f'<button type="button" class="ib" data-z="{n}" aria-label="{t}" title="{t}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{p}"/></svg></button>'
html = f'''<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Biblioteca INCFlow</title><meta name="robots" content="noindex">
<link rel="icon" href="data:image/png;base64,{b64(R + 'app/icon.png')}">
<style>{css}</style></head>
<body>
<a class="pular" href="#tela" onclick="document.querySelector('#tela h1').focus();return false">Pular para o conteúdo</a>
<header class="topo"><div class="w"><a class="logo" href="#/"><img src="data:image/png;base64,{b64(R + 'public/logo-incflow-escuro.png')}" alt="INCFlow"><span>Biblioteca</span></a><form class="busca" role="search" id="busca-topo"></form></div></header>
<main id="tela"></main>
<footer><div class="w">Protótipo de navegação, com alguns documentos de exemplo como se estivessem publicados.</div></footer>
<dialog id="visor" aria-label="Fluxograma ampliado"><div class="barra"><b></b>{ib('menos', 'Diminuir', 'M5 12h14')}<output>100%</output>{ib('mais', 'Aumentar', 'M12 5v14M5 12h14')}{ib('ajustar', 'Ajustar à tela', 'M4 4h6M4 4v6M20 4h-6M20 4v6M4 20h6M4 20v-6M20 20h-6M20 20v-6M9 9h6v6H9z')}{ib('fechar', 'Fechar', 'M6 6l12 12M18 6L6 18')}</div><div class="palco"><img alt="" draggable="false"></div></dialog>
<div id="aviso" role="status"></div>
<script type="application/json" id="dados">{seguro(le('dados.json'))}</script>
<script type="application/json" id="desenhos">{seguro(le('svgs.json'))}</script>
<script>(() => {{
{le('base.js')}
{le('_busca.js')}
{le('paginas.js')}
{le('_sug.js')}
{le('_visor.js')}
{le('fim.js')}}})();</script>
</body></html>'''
open(DADOS + 'biblioteca.html', 'w', encoding='utf-8').write(html); print(DADOS + 'biblioteca.html'); print(round(len(html.encode()) / 1024 / 1024, 2), 'MB')
