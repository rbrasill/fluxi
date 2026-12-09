// Entrega um arquivo do Visio ao importador do próprio draw.io e devolve o desenho em .drawio (decisão 224).
// O draw.io abre num quadro escondido, recebe o arquivo como endereço de dados no lugar do XML (o modo embutido
// aceita .vsdx e .vsd assim), desenha e exporta o XML. A conversão roda no navegador, dentro do quadro do draw.io.
import { DRAWIO_ORIGIN } from '@/lib/drawio';

const ENDERECO = `${DRAWIO_ORIGIN}/?${new URLSearchParams({ embed: '1', proto: 'json', spin: '0', noExitBtn: '1', noSaveBtn: '1' })}`;
const ESPERA_MS = 60_000; // o draw.io baixa o leitor de Visio na primeira vez; arquivo corrompido não avisa, só não responde
const FALHOU = 'O draw.io não conseguiu abrir este arquivo do Visio. Abra no Visio, salve de novo como .vsdx e tente outra vez.';

export function desenharVisio(dados: string): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const quadro = document.createElement('iframe');
    quadro.setAttribute('aria-hidden', 'true');
    quadro.tabIndex = -1;
    // Fora da tela, mas com tamanho: o draw.io precisa de área para montar o desenho.
    quadro.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
    const enviar = (msg: object) => quadro.contentWindow?.postMessage(JSON.stringify(msg), DRAWIO_ORIGIN);
    const prazo = window.setTimeout(() => acabar(new Error(FALHOU)), ESPERA_MS);
    function acabar(erro: Error | null, xml = '') {
      window.clearTimeout(prazo);
      window.removeEventListener('message', aoReceber);
      quadro.remove();
      if (erro) rejeitar(erro); else resolver(xml);
    }
    function aoReceber(e: MessageEvent) {
      if (e.origin !== DRAWIO_ORIGIN || e.source !== quadro.contentWindow || typeof e.data !== 'string') return;
      let msg: { event?: string; xml?: string };
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.event === 'init') enviar({ action: 'load', xml: dados, autosave: 0, modified: 0 });
      else if (msg.event === 'load') enviar({ action: 'export', format: 'xml' });
      else if (msg.event === 'export') acabar(msg.xml ? null : new Error(FALHOU), msg.xml ?? '');
    }
    window.addEventListener('message', aoReceber);
    quadro.addEventListener('error', () => acabar(new Error('Não foi possível carregar o draw.io para abrir o arquivo do Visio. Confira a conexão e tente de novo.')));
    quadro.src = ENDERECO;
    document.body.appendChild(quadro);
  });
}
