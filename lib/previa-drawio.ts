// A página que mostra um desenho do draw.io só para ver, usada na prévia do fluxograma importado.
// Roda dentro de um quadro isolado (iframe com sandbox, sem acesso ao INCFlow): carrega o visualizador do
// draw.io e desenha o XML que recebe por mensagem. Avisa "pronta" ao carregar e "desenhou" ao terminar.
export const VISUALIZADOR_DRAWIO = 'https://viewer.diagrams.net/js/viewer-static.min.js';

export const PAGINA_DA_PREVIA = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#fff;font-family:sans-serif}#g{width:100%}</style></head><body>
<div id="g"></div>
<script src="${VISUALIZADOR_DRAWIO}"></script>
<script>
  addEventListener('message', function (e) {
    if (!e.data || typeof e.data.xml !== 'string') return;
    var g = document.getElementById('g');
    g.innerHTML = ''; g.className = 'mxgraph';
    g.setAttribute('data-mxgraph', JSON.stringify({ xml: e.data.xml, nav: true, center: true, resize: true, 'auto-fit': true, 'max-height': innerHeight - 40, toolbar: 'pages zoom', 'toolbar-nohide': true, lightbox: false }));
    try { GraphViewer.processElements(); parent.postMessage({ previa: 'desenhou' }, '*'); }
    catch (erro) { parent.postMessage({ previa: 'falhou' }, '*'); }
  });
  parent.postMessage({ previa: window.GraphViewer ? 'pronta' : 'falhou' }, '*');
</script></body></html>`;
