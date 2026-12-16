'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icone } from '@/components/Icone';
import { avisar, confirmar, confirmarCritico } from '@/components/Dialogos';
import { useAcesso } from '@/lib/acessos';
import { DRAWIO_ORIGIN, DRAWIO_URL, configuracao, type MensagemDrawio } from '@/lib/drawio';
import { gerarXml } from '@/lib/fluxo/gerar-xml';
import { TIPOS_DE_FLUXOGRAMA, excluir, obter, salvar, type Fluxograma } from '@/lib/fluxogramas';

type Status = 'carregando' | 'salvo' | 'salvando' | 'erro';
// 'publicacao': o SVG que a página pública mostra (decisão 32), gerado ao abrir e a cada salvamento.
type Exportacao = 'png' | 'svg' | 'miniatura' | 'publicacao';

const TEXTO_STATUS: Record<Status, string> = {
  carregando: 'Carregando editor…',
  salvo: 'Tudo salvo',
  salvando: 'Salvando…',
  erro: 'Erro ao salvar',
};

/** Conteúdo de um data URI de SVG (base64 ou texto codificado), como texto. */
function textoDoSvg(dataUri: string) {
  const [cabecalho, dados = ''] = dataUri.split(',', 2);
  if (!cabecalho.startsWith('data:image/svg+xml')) return null;
  if (!cabecalho.includes(';base64')) return decodeURIComponent(dados);
  const bytes = Uint8Array.from(atob(dados), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function baixar(nome: string, href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = nome;
  a.click();
}

export function EditorDrawio({ id, voltar = null }: { id: string; voltar?: string | null }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [fluxo, setFluxo] = useState<Fluxograma | null | undefined>(undefined);
  const [nome, setNome] = useState('');
  const [status, setStatus] = useState<Status>('carregando');
  const [menu, setMenu] = useState<'exportar' | 'layout' | 'biblioteca' | 'mais' | null>(null);
  const router = useRouter();
  const acesso = useAcesso('fluxograma', id);
  const [excluindo, setExcluindo] = useState(false);
  const excluido = useRef(false); // depois de excluir, nada mais é salvo
  const xmlAtual = useRef('');
  const pendente = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Pedidos de exportação em andamento, na ordem (o draw.io responde na mesma ordem).
  const exportando = useRef<Exportacao[]>([]);
  const biblioteca = useRef<Promise<unknown[]>>(null);
  const miniaturaAoCarregar = useRef(false);

  const salvo = useRef('');

  useEffect(() => {
    biblioteca.current = fetch('/drawio/biblioteca-inc.json').then((r) => r.json());
    obter(id)
      .then((f) => {
        setFluxo(f);
        setNome(f.nome);
        xmlAtual.current = f.xml;
        salvo.current = f.xml;
      })
      .catch(() => setFluxo(null));
  }, [id]);

  const enviar = useCallback((msg: object) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify(msg), DRAWIO_ORIGIN);
  }, []);

  const exportar = useCallback((tipo: Exportacao, msg: object) => {
    exportando.current.push(tipo);
    enviar({ action: 'export', ...msg, fluxi: tipo }); // o draw.io devolve o pedido em `message`
  }, [enviar]);

  // SVG em vetor, com as imagens embutidas e a animação das setas (Flow Animation), para a página pública.
  const gerarSvgPublico = useCallback(() => exportar('publicacao', { format: 'svg', embedImages: true, border: 20 }), [exportar]);

  const gravar = useCallback(
    async (xml: string) => {
      if (xml === salvo.current) return setStatus('salvo');
      try {
        await salvar(id, { xml });
        salvo.current = xml;
        if (xmlAtual.current === xml) setStatus('salvo');
        gerarSvgPublico();
      } catch {
        setStatus('erro');
      }
    },
    [id, gerarSvgPublico],
  );

  const gerarMiniatura = useCallback(() => exportar('miniatura', { format: 'svg', embedImages: false, border: 10 }), [exportar]);

  useEffect(() => {
    if (!fluxo) return;
    async function onMessage(e: MessageEvent) {
      if (e.origin !== DRAWIO_ORIGIN || typeof e.data !== 'string') return;
      let msg: MensagemDrawio;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      switch (msg.event) {
        case 'configure': {
          // Sem a biblioteca do INCFlow (decisão 223), o editor abre só com as formas do draw.io.
          const lib = fluxo!.biblioteca === 'nenhuma' ? null : ((await biblioteca.current) as Parameters<typeof configuracao>[0]);
          enviar({ action: 'configure', config: configuracao(lib) });
          break;
        }
        case 'init':
          enviar({ action: 'load', xml: xmlAtual.current, autosave: 1, title: fluxo!.nome });
          break;
        case 'load':
          setStatus('salvo');
          enviar({ action: 'fit', border: 24, maxScale: 1 });
          // Desenho que já chega pronto e sem miniatura (o importado de outra ferramenta) ganha a sua ao abrir.
          if (miniaturaAoCarregar.current || (!fluxo!.miniatura && xmlAtual.current.includes('<mxCell'))) {
            miniaturaAoCarregar.current = false;
            gerarMiniatura();
          }
          // Ao abrir, o SVG publicado fica igual ao desenho (fluxograma novo, gerado pela IA ou de antes da publicação).
          gerarSvgPublico();
          break;
        case 'autosave':
          xmlAtual.current = msg.xml;
          setStatus('salvando');
          if (pendente.current) clearTimeout(pendente.current);
          pendente.current = setTimeout(() => gravar(msg.xml), 1200);
          break;
        case 'save':
          xmlAtual.current = msg.xml;
          if (pendente.current) clearTimeout(pendente.current);
          gravar(msg.xml);
          enviar({ action: 'status', message: 'Salvo', modified: false });
          gerarMiniatura();
          break;
        case 'export': {
          // Exportações assíncronas (PNG, imagens embutidas) podem voltar fora de ordem: vale o tipo devolvido no pedido.
          const devolvido = msg.message?.fluxi as Exportacao | undefined;
          const i = devolvido ? exportando.current.indexOf(devolvido) : 0;
          const tipo = exportando.current.splice(i < 0 ? 0 : i, 1)[0];
          const base = nome.trim() || 'fluxograma';
          if (tipo === 'miniatura') salvar(id, { miniatura: msg.data }).catch(() => {});
          else if (tipo === 'publicacao') {
            const svg = textoDoSvg(msg.data);
            if (svg) salvar(id, { svg }).catch(() => {});
          } else if (tipo === 'png') baixar(`${base}.png`, msg.data);
          else if (tipo === 'svg') baixar(`${base}.svg`, msg.data);
          break;
        }
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [fluxo, enviar, gravar, gerarMiniatura, gerarSvgPublico, id, nome]);

  // Garante que nada se perde ao sair da página.
  useEffect(() => {
    const flush = () => {
      if (excluido.current) return;
      if (pendente.current) {
        clearTimeout(pendente.current);
        pendente.current = null;
        if (xmlAtual.current !== salvo.current) {
          // keepalive só aceita corpos pequenos (~64 KB); acima disso, envia normal.
          salvar(id, { xml: xmlAtual.current }, xmlAtual.current.length < 60_000).catch(() => {});
        }
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [id]);

  /** Exclui o fluxograma e volta ao processo (decisão 208), que passa a mostrar "Processo sem fluxograma". */
  async function excluirFluxograma() {
    setMenu(null);
    const toBe = fluxo?.tipo === 'to_be';
    const qual = fluxo?.processo_id ? ` ${TIPOS_DE_FLUXOGRAMA[fluxo.tipo ?? 'as_is'].rotulo}` : '';
    // Publicado (decisão 209): aviso crítico, com o "ciente" antes de liberar a exclusão.
    if (fluxo?.publicado) {
      if (!(await confirmarCritico({
        titulo: 'Este fluxograma está publicado',
        mensagem: 'Ele é o fluxograma da versão publicada do processo. Se você excluir:\n• o desenho é apagado e não pode ser recuperado;\n• o processo fica sem fluxograma aqui no sistema;\n• a página pública continua mostrando a versão publicada até alguém publicar o processo de novo. Nessa próxima publicação, ela fica sem fluxograma, a menos que um novo seja criado.',
        ciente: 'Entendo que este fluxograma está publicado e que a exclusão não pode ser desfeita.',
        acao: 'Excluir fluxograma publicado',
      }))) return;
    } else if (!(await confirmar({
      titulo: `Excluir o fluxograma${qual}?`,
      mensagem: toBe || !fluxo?.processo_id
        ? 'O desenho é apagado e não pode ser recuperado.'
        : 'O desenho é apagado e não pode ser recuperado. A página pública continua com a versão já publicada até você publicar o processo de novo.',
      acao: 'Excluir', perigo: true,
    }))) return;
    setExcluindo(true);
    // O que estava para ser salvo não vale mais.
    if (pendente.current) { clearTimeout(pendente.current); pendente.current = null; }
    excluido.current = true;
    try {
      await excluir(id);
      router.push(voltar ?? (fluxo?.processo_id ? `/app/processos/${fluxo.processo_id}` : '/app/tarefas'));
    } catch (e) {
      excluido.current = false;
      setExcluindo(false);
      void avisar('Não foi possível excluir o fluxograma.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    }
  }

  function exportarArquivo(tipo: 'png' | 'svg' | 'drawio') {
    setMenu(null);
    const base = nome.trim() || 'fluxograma';
    if (tipo === 'drawio') {
      const blob = new Blob([xmlAtual.current], { type: 'application/xml' });
      const url = URL.createObjectURL(blob);
      baixar(`${base}.drawio`, url);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    exportar(tipo, tipo === 'png' ? { format: 'png', scale: 2, border: 20, spinKey: 'exporting' } : { format: 'xmlsvg', border: 20, spinKey: 'exporting' });
  }

  function reorganizar(layout: 'horizontalFlow' | 'verticalFlow') {
    setMenu(null);
    enviar({ action: 'layout', layouts: [{ layout }] });
  }

  // Fluxograma gerado pela IA: monta de novo a partir da estrutura original, com o layout em raias do INCFlow.
  async function refazerPadrao() {
    setMenu(null);
    if (!fluxo?.schema) return;
    const comInc = fluxo.biblioteca !== 'nenhuma';
    if (!(await confirmar({ titulo: comInc ? 'Refazer no padrão INC?' : 'Refazer o desenho?', mensagem: 'O fluxograma é montado de novo a partir do que a Maia gerou. As mudanças feitas à mão neste fluxograma serão perdidas.', acao: 'Refazer', perigo: true }))) return;
    // O que a Maia gerou sai sem caixas de comentário (decisão 253): as anotações de um fluxograma antigo não voltam.
    const xml = gerarXml(fluxo.origem === 'ia' ? { ...fluxo.schema, anotacoes: [] } : fluxo.schema, { biblioteca: fluxo.biblioteca });
    xmlAtual.current = xml;
    miniaturaAoCarregar.current = true;
    setStatus('salvando');
    enviar({ action: 'load', xml, autosave: 1, title: fluxo.nome });
    gravar(xml);
  }

  // Trocar a biblioteca de formas deste fluxograma (decisão 223). O desenho não muda: muda o painel de formas e o
  // estilo do que for desenhado daqui em diante. O editor recarrega para abrir com a outra configuração.
  async function trocarBiblioteca(nova: 'inc' | 'nenhuma') {
    setMenu(null);
    if (!fluxo || (fluxo.biblioteca ?? 'inc') === nova) return;
    const ok = await confirmar(nova === 'inc'
      ? { titulo: 'Usar a biblioteca do INCFlow?', mensagem: 'O painel de formas passa a abrir com a Biblioteca de Processos, e as formas novas saem nas cores e na fonte do padrão INC. O desenho atual não muda.', acao: 'Usar a biblioteca' }
      : { titulo: 'Usar a biblioteca padrão do draw.io?', mensagem: 'O painel de formas passa a mostrar só as formas padrão do draw.io, sem as cores e a fonte do INCFlow. O desenho atual não muda.', acao: 'Usar a biblioteca padrão' });
    if (!ok) return;
    try {
      if (pendente.current) { clearTimeout(pendente.current); pendente.current = null; }
      await salvar(id, { xml: xmlAtual.current, biblioteca: nova });
      salvo.current = xmlAtual.current;
      setStatus('carregando');
      setFluxo((f) => (f ? { ...f, biblioteca: nova } : f)); // a chave do quadro muda e o editor abre de novo
    } catch (e) {
      void avisar('Não foi possível trocar a biblioteca.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    }
  }

  function telaCheia() {
    if (document.fullscreenElement) document.exitFullscreen();
    else container.current?.requestFullscreen();
  }

  function renomear() {
    const n = nome.trim();
    if (!n || n === fluxo?.nome) return;
    salvar(id, { nome: n }).catch(() => setStatus('erro'));
    setFluxo((f) => (f ? { ...f, nome: n } : f));
  }

  if (fluxo === null) {
    return (
      <div className="page">
        <div className="empty">
          <h2>Fluxograma não encontrado</h2>
          <p>Ele pode ter sido excluído, ou houve um erro de conexão.</p>
          <Link href="/app/tarefas" className="btn btn-primary">Ir para Minhas tarefas</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="editor" ref={container}>
      <header className="editor-bar">
        <Link href={voltar ?? (fluxo?.processo_id ? `/app/processos/${fluxo.processo_id}` : '/app/tarefas')} className="btn btn-icon" aria-label="Voltar" title={voltar?.startsWith('/app/pops/') ? 'Voltar ao POP' : fluxo?.processo_id ? 'Voltar ao processo' : 'Voltar'}><Icone nome="voltar" /></Link>
        <input
          className="title-input"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onBlur={renomear}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="Nome do fluxograma"
        />
        {/* Qual dos dois fluxogramas do processo é este (decisão 207). */}
        {fluxo?.processo_id && <span className={`fluxo-etiqueta etiqueta-no-titulo ${fluxo.tipo === 'to_be' ? 'etiqueta-to-be' : 'etiqueta-as-is'}`} title={fluxo.tipo === 'to_be' ? 'O processo desejado: não é publicado' : 'O processo atual: é o do processo publicado'}>{TIPOS_DE_FLUXOGRAMA[fluxo.tipo ?? 'as_is'].rotulo}</span>}
        {fluxo && <span className="code hide-sm">{fluxo.codigo}</span>}
        <span className="status" role="status">
          <span className={`dot ${status === 'salvando' || status === 'carregando' ? 'saving' : status === 'erro' ? 'error' : ''}`} />
          {TEXTO_STATUS[status]}
        </span>

        <div className="bar-group" style={{ marginLeft: 'auto' }}>
          <button className="btn hide-sm" onClick={() => enviar({ action: 'fit', border: 24, maxScale: 1 })} title="Ajustar à tela">
            <Icone nome="ajustar" />Ajustar
          </button>
          <div className="menu hide-sm">
            <button className="btn" aria-expanded={menu === 'layout'} onClick={() => setMenu(menu === 'layout' ? null : 'layout')}>
              <Icone nome="layout" />Reorganizar
            </button>
            {menu === 'layout' && (
              <div className="menu-list" role="menu">
                {fluxo?.schema && <button role="menuitem" onClick={refazerPadrao}>{fluxo.biblioteca === 'nenhuma' ? 'Refazer o desenho' : 'Refazer no padrão INC'}</button>}
                <button role="menuitem" onClick={() => reorganizar('horizontalFlow')}>Fluxo horizontal</button>
                <button role="menuitem" onClick={() => reorganizar('verticalFlow')}>Fluxo vertical</button>
              </div>
            )}
          </div>
          {/* A biblioteca de formas deste fluxograma (decisão 223), à vista na barra para quem pode editar. */}
          {fluxo && acesso.pode('editar') && (
            <div className="menu hide-sm">
              <button className="btn" aria-haspopup="true" aria-expanded={menu === 'biblioteca'} onClick={() => setMenu(menu === 'biblioteca' ? null : 'biblioteca')} title="Biblioteca de formas deste fluxograma">
                <Icone nome="livro" />Biblioteca
              </button>
              {menu === 'biblioteca' && (
                <div className="menu-list menu-biblioteca" role="menu" aria-label="Biblioteca de formas">
                  {([['inc', 'Biblioteca do INCFlow', 'Formas, cores e fonte do padrão INC'], ['nenhuma', 'Biblioteca padrão do draw.io', 'Formas do draw.io, sem o padrão INC']] as const).map(([valor, rotulo, ajuda]) => {
                    const atual = (fluxo.biblioteca ?? 'inc') === valor;
                    return (
                      <button key={valor} type="button" role="menuitemradio" aria-checked={atual} onClick={() => void trocarBiblioteca(valor)}>
                        <span className="menu-marca" aria-hidden="true">{atual ? <Icone nome="check" tamanho={16} /> : null}</span>
                        <span className="menu-biblioteca-texto"><strong>{rotulo}</strong><small>{ajuda}</small></span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <button className="btn btn-icon" onClick={telaCheia} aria-label="Tela cheia" title="Tela cheia"><Icone nome="expandir" /></button>
          <span className="bar-sep" />
          <div className="menu">
            <button className="btn btn-primary" aria-expanded={menu === 'exportar'} onClick={() => setMenu(menu === 'exportar' ? null : 'exportar')}>
              <Icone nome="baixar" />Exportar
            </button>
            {menu === 'exportar' && (
              <div className="menu-list" role="menu">
                <button role="menuitem" onClick={() => exportarArquivo('png')}>Imagem PNG</button>
                <button role="menuitem" onClick={() => exportarArquivo('svg')}>SVG editável</button>
                <button role="menuitem" onClick={() => exportarArquivo('drawio')}>Arquivo .drawio</button>
              </div>
            )}
          </div>
          {/* Excluir fica no próprio fluxograma, para quem pode editar (decisão 208). */}
          {fluxo && acesso.pode('editar') && (
            <div className="menu">
              <button type="button" className="btn btn-icon" aria-label="Mais ações" title="Mais ações" aria-haspopup="true" aria-expanded={menu === 'mais'} disabled={excluindo}
                onClick={() => setMenu(menu === 'mais' ? null : 'mais')}><Icone nome="mais-acoes" tamanho={20} traco={3} /></button>
              {menu === 'mais' && (
                <div className="menu-list menu-com-icones menu-direita" role="menu">
                  <button type="button" role="menuitem" className="menu-perigo" onClick={() => void excluirFluxograma()}><Icone nome="lixo" tamanho={18} />Excluir fluxograma</button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      <div className="frame-wrap">
        {fluxo && <iframe key={fluxo.biblioteca ?? 'inc'} ref={frame} src={DRAWIO_URL} title="Editor de fluxograma" allow="clipboard-read; clipboard-write; fullscreen" />}
        {status === 'carregando' && <div className="loading">Carregando editor…</div>}
      </div>
    </div>
  );
}
