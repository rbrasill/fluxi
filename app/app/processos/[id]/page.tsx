'use client';
import { Trilha } from '@/components/Trilha';
import { DialogoDeAcessos } from '@/components/acesso/DialogoDeAcessos';
import { useAcesso } from '@/lib/acessos';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { BotaoVoltar } from '@/components/BotaoVoltar';
import { ConexoesDoProcesso } from '@/components/ConexoesDoProcesso';
import { CustosDaMaia } from '@/components/CustosDaMaia';
import { Icone } from '@/components/Icone';
import { CentralDeArquivos } from '@/components/arquivos/CentralDeArquivos';
import { listarArquivosDoProcesso, type PopComArquivos } from '@/lib/anexos';
import { QuadroDoProcesso } from '@/components/IconeDoProcesso';
import { SeletorDeIcone } from '@/components/SeletorDeIcone';
import { SeloDocumento } from '@/components/SeloDocumento';
import { avisar, confirmar } from '@/components/Dialogos';
import { PublicarVersao } from '@/components/PublicarVersao';
import { VersoesPublicadas } from '@/components/VersoesPublicadas';
import type { PedidoDePublicacao } from '@/lib/versao';
import { DialogoNome } from '@/components/DialogoNome';
import { EtapasDoProcesso } from '@/components/processo/EtapasDoProcesso';
import { FaixaArquivado } from '@/components/FaixaArquivado';
import { MoverCopiar } from '@/components/MoverCopiar';
import { NovoFluxograma } from '@/components/NovoFluxograma';
import type { RegraRestrita } from '@/components/regra/OpcaoDasRegras';
import { TIPOS_DE_FLUXOGRAMA, criarToBeDoAsIs, etapasForaDoFluxograma, marcarFluxogramaAtualizado, tornarAsIs, type EtapasFora, type TipoDeFluxograma } from '@/lib/fluxogramas';
import { EntrevistasDoProcesso } from '@/components/entrevista/EntrevistasDoProcesso';
import { RegrasDoProcesso } from '@/components/regra/RegrasDoProcesso';
import type { Finalidade } from '@/lib/entrevista/topicos';
import { SeloStatus } from '@/components/SeloStatus';
import { MelhorarComIa } from '@/components/pop/MelhorarComIa';
import { CartaoDaBiblioteca } from '@/components/CartaoDaBiblioteca';
import { PaginaPublica } from '@/components/pop/PaginaPublica';
import { ReferenciasContext } from '@/components/pop/Referencia';
import { TextoRico } from '@/components/pop/TextoRico';
import { textoPuro } from '@/lib/pop/texto-rico';
import { ReferenciadoEm } from '@/components/publico/Referencias';
import type { ResultadoBusca } from '@/lib/referencias';
import { criarPop, restaurarPop, type StatusPop } from '@/lib/pops';
import { arquivarProcesso, atualizarProcesso, definirLinkPublicoProcesso, excluirProcesso, obterProcesso, type Processo, publicarProcesso, restaurarProcesso } from '@/lib/processos';

// Página do processo (decisão 31, redesenhada na decisão 77): a visão geral traz o fluxograma (um por processo) e a
// descrição, com o resumo e a página pública ao lado (o cartão das entrevistas saiu: decisão 162); os POPs e as entrevistas com a
// Maia têm cada um a sua aba. Gravações ficam dentro de cada POP.

const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

// As abas da página (redesign, decisão 77). A aba fica no endereço (#pops, #entrevistas) para o link levar direto a ela.
// "Regras do processo" (decisões 89 e 199) só aparece quando o banco já tem as regras (migração 0024).
type Aba = 'visao' | 'pops' | 'arquivos' | 'entrevistas' | 'regras' | 'versoes';
const ABAS: { id: Aba; rotulo: string }[] = [{ id: 'visao', rotulo: 'Visão geral' }, { id: 'pops', rotulo: 'POPs' }, { id: 'arquivos', rotulo: 'Arquivos' }, { id: 'entrevistas', rotulo: 'Entrevistas' }, { id: 'regras', rotulo: 'Regras do processo' }, { id: 'versoes', rotulo: 'Versões' }];
const SEM_REGRAS_RESTRITAS: RegraRestrita[] = [];
const ICONE_DA_ABA: Record<Aba, string> = { visao: 'layout', pops: 'pop', arquivos: 'clipe', entrevistas: 'microfone', regras: 'balanca', versoes: 'versoes' };
// Vale o último "#" do endereço: ao voltar por um link para a aba em que a página já tinha sido aberta, o Next às vezes
// repete o trecho ("#entrevistas#entrevistas"), e a aba não pode se perder por isso (decisão 205).
const abaDoEndereco = (): Aba => {
  const h = typeof location === 'undefined' ? '' : location.hash.split('#').pop() ?? '';
  return h === 'pops' || h === 'arquivos' || h === 'entrevistas' || h === 'regras' || h === 'versoes' ? h : 'visao';
};

// Filtro da aba POPs (decisão 78). "Arquivados" só aparece quando há algum.
type FiltroPop = 'todos' | 'rascunhos' | 'publicados' | 'arquivados';
const FILTROS_POP: { id: FiltroPop; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' }, { id: 'rascunhos', rotulo: 'Rascunhos' }, { id: 'publicados', rotulo: 'Publicados' }, { id: 'arquivados', rotulo: 'Arquivados' },
];
const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * A miniatura do fluxograma (decisão 124): a que o editor salvou ou, se não houver, o SVG publicado. Se nenhuma das
 * duas existir, ou a imagem não carregar, fica o desenho ilustrativo.
 */
function PreviaDoFluxo({ fluxo }: { fluxo: { id: string; miniatura: string | null; tem_svg: boolean } }) {
  const [falhou, setFalhou] = useState(false);
  const src = fluxo.miniatura || (fluxo.tem_svg ? `/api/fluxogramas/${fluxo.id}/svg` : '');
  if (!src || falhou) return <FluxoIlustrado />;
  return <img className="fluxo-miniatura" src={src} alt="" onError={() => setFalhou(true)} />;
}

/** O desenho de enfeite do cartão do fluxograma, para quando ainda não há miniatura. */
function FluxoIlustrado() {
  return (
    <svg className="fluxo-ilustrado" viewBox="0 0 560 72" aria-hidden="true">
      <path d="M130 36h52M250 36h50M446 36h58" />
      <rect x="2" y="9" width="128" height="54" rx="12" />
      <rect x="196" y="16" width="40" height="40" rx="6" transform="rotate(45 216 36)" />
      <rect x="300" y="9" width="146" height="54" rx="12" className="destaque" />
      <circle cx="531" cy="36" r="27" />
    </svg>
  );
}

function ProcessoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [p, setP] = useState<Processo | null | undefined>(undefined);
  const acesso = useAcesso('processo', id);
  const [nome, setNome] = useState('');
  // O diálogo de criar ou gerar de novo, e para qual dos dois fluxogramas (decisão 207).
  const [fluxoDialogo, setFluxoDialogo] = useState<{ modo: 'criar' | 'substituir'; tipo: TipoDeFluxograma } | null>(null);
  const [criandoPop, setCriandoPop] = useState(false); // diálogo "Novo POP" aberto
  // Etapas incluídas à mão nas conversas que o fluxograma As Is ainda não tem (decisão 279).
  const [etapasFora, setEtapasFora] = useState<EtapasFora | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [salvandoDescricao, setSalvandoDescricao] = useState<'' | 'salvando' | 'erro'>('');
  const [copiado, setCopiado] = useState(false);
  const [alterandoLink, setAlterandoLink] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [escolhendoIcone, setEscolhendoIcone] = useState(false); // seletor do ícone aberto (decisão 133)
  const [mudouDesdePublicar, setMudouDesdePublicar] = useState(false); // editado nesta visita depois de publicar (decisão 129)
  const [janelaDePublicar, setJanelaDePublicar] = useState(false); // a janela que pede o tamanho da alteração e o que mudou (decisão 139)
  const [movendo, setMovendo] = useState(false);
  const [maisAcoes, setMaisAcoes] = useState(false); // o menu "Mais ações" do cabeçalho (decisão 192)
  const [vendoAcessos, setVendoAcessos] = useState(false);
  const [vendoCustos, setVendoCustos] = useState(false); // custos da Maia neste processo (decisão 257): só administradores
  const [aba, setAba] = useState<Aba>('visao');
  const [entrevistas, setEntrevistas] = useState<number | null>(null); // quantas entrevistas ativas (vem da seção)
  const [pedidoDeConvite, setPedidoDeConvite] = useState(0);
  const [finalidadeDoConvite, setFinalidadeDoConvite] = useState<Finalidade>('processo');
  const [regras, setRegras] = useState<{ disponivel: boolean; confirmadas: number; semRestricao: number; sugeridas: number; restritas: RegraRestrita[] } | null>(null);
  const [arquivos, setArquivos] = useState<PopComArquivos[] | null>(null); // a central de arquivos (decisão 141)
  const [filtroPop, setFiltroPop] = useState<FiltroPop>('todos');
  const [buscaPop, setBuscaPop] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carregar = () => obterProcesso(id).then((d) => { setP(d); setNome(d.nome); setDescricao(d.descricao ?? ''); }).catch(() => setP(null));
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // A aba segue o endereço: ao abrir e quando só o "#" muda (um link para outra aba do mesmo processo).
  useEffect(() => {
    const seguir = () => {
      const a = abaDoEndereco();
      setAba(a);
      // Endereço com o "#" repetido: fica só a aba, para o link copiado e o voltar do navegador seguirem certos.
      if (location.hash.lastIndexOf('#') > 0) { try { history.replaceState(null, '', `${location.pathname}${location.search}#${a}`); } catch { /* fica como está */ } }
    };
    seguir();
    window.addEventListener('hashchange', seguir);
    return () => window.removeEventListener('hashchange', seguir);
  }, []);
  function irPara(a: Aba) {
    setAba(a);
    try { history.replaceState(null, '', a === 'visao' ? location.pathname + location.search : `#${a}`); } catch { /* sem histórico: a aba muda só na tela */ }
  }
  useEffect(() => {
    void carregar();
    // Os arquivos dos POPs do processo vêm à parte: a aba mostra a contagem e se há algo vencendo.
    setArquivos(null);
    listarArquivosDoProcesso(id).then((r) => setArquivos(r.pops)).catch(() => setArquivos([]));
    setEtapasFora(null);
    etapasForaDoFluxograma(id).then(setEtapasFora).catch(() => setEtapasFora(null)); // sem a resposta, a tela fica sem o aviso
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (p === undefined) return <div className="page fundo-processo"><p className="notice">Carregando…</p></div>;
  if (p === null) return <div className="page fundo-processo"><div className="empty"><h2>Processo não encontrado</h2><Link href="/app/processos" className="btn btn-primary">Voltar</Link></div></div>;
  const arquivosComAtencao = (arquivos ?? []).reduce((n, x) => n + x.arquivos.filter((a) => a.situacao !== 'vigente').length, 0);
  const citadoEm = p.referenciado_em.length ? ` Atenção: este processo é referenciado em ${p.referenciado_em.length} ${p.referenciado_em.length === 1 ? 'documento' : 'documentos'}.` : '';

  // Novo POP: a pessoa dá o nome antes (o POP não herda o nome do processo).
  async function novoPop(nome: string) {
    const { id: popId } = await criarPop({ processo_id: p!.id, nome });
    router.push(`/app/pops/${popId}`);
  }

  // Arquivar em vez de excluir (decisão 31): só o que está arquivado pode ser excluído, e vai tudo junto.
  async function arquivar() {
    if (!(await confirmar({ titulo: `Arquivar o processo "${p!.nome}"?`, mensagem: `O processo some das listas com os POPs, gravações e fluxograma dele. Nada é apagado: dá para restaurar depois.${citadoEm}`, acao: 'Arquivar' }))) return;
    setOcupado(true);
    try { await arquivarProcesso(p!.id); await carregar(); } catch { void avisar('Não foi possível arquivar o processo.', 'Tente de novo em instantes.'); } finally { setOcupado(false); }
  }

  // O To Be nasce como cópia do As Is e já abre no editor (decisão 207).
  async function copiarDoAsIs() {
    setOcupado(true);
    try { const f = await criarToBeDoAsIs(p!.id, p!.fluxograma!.nome); router.push(`/app/fluxogramas/${f.id}`); }
    catch (e) { void avisar('Não foi possível criar o To Be.', e instanceof Error ? e.message : 'Tente de novo em instantes.'); setOcupado(false); }
  }

  // A melhoria foi implantada: o To Be passa a ser o As Is (decisão 207). Nada é publicado por aqui.
  /** A pessoa diz que o desenho já tem as etapas incluídas à mão (decisão 279): o aviso some. Nada é publicado. */
  async function marcarAtualizado() {
    if (!(await confirmar({ titulo: 'Marcar o fluxograma como atualizado?', mensagem: 'Use quando o desenho já mostra as etapas novas. O aviso some, e o fluxograma não muda.', acao: 'Marcar como atualizado' }))) return;
    setOcupado(true);
    try { setEtapasFora(await marcarFluxogramaAtualizado(p!.id)); }
    catch (e) { void avisar('Não foi possível marcar o fluxograma como atualizado.', e instanceof Error ? e.message : 'Tente de novo em instantes.'); }
    finally { setOcupado(false); }
  }

  async function tornarOToBeAsIs() {
    const temAsIs = !!p!.fluxograma;
    if (!(await confirmar({ titulo: 'Tornar o To Be o processo atual?', mensagem: `${temAsIs ? 'O desenho do To Be entra no lugar do As Is, e o As Is de hoje é substituído.' : 'O To Be passa a ser o As Is.'} A página pública só muda quando você publicar o processo.`, acao: 'Tornar o As Is' }))) return;
    setOcupado(true);
    try { await tornarAsIs(p!.id); await carregar(); }
    catch (e) { void avisar('Não foi possível tornar o To Be o As Is.', e instanceof Error ? e.message : 'Tente de novo em instantes.'); }
    finally { setOcupado(false); }
  }

  async function restaurar() {
    setOcupado(true);
    try { await restaurarProcesso(p!.id); await carregar(); } catch { void avisar('Não foi possível restaurar o processo.', 'Tente de novo em instantes.'); } finally { setOcupado(false); }
  }

  async function excluir() {
    const itens = [
      p!.pops.length && `${p!.pops.length} ${p!.pops.length === 1 ? 'POP' : 'POPs'}`,
      p!.gravacoes.length && `${p!.gravacoes.length} ${p!.gravacoes.length === 1 ? 'gravação' : 'gravações'}`,
      p!.fluxograma && 'o fluxograma',
    ].filter(Boolean).join(', ');
    if (!(await confirmar({ titulo: `Excluir definitivamente o processo "${p!.nome}"?`, mensagem: `${itens ? `Apaga o processo com ${itens}. ` : ''}Essa ação não pode ser desfeita.${citadoEm ? `${citadoEm} As referências passam a apontar para um documento excluído.` : ''}`, acao: 'Excluir', perigo: true }))) return;
    setOcupado(true);
    try {
      await excluirProcesso(p!.id);
      router.push(p!.area ? `/app/areas/${p!.area.id}` : '/app/organizacoes');
    } catch (e) {
      setOcupado(false);
      void avisar('Não foi possível excluir o processo.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    }
  }

  async function restaurarPopArquivado(popId: string) {
    try { await restaurarPop(popId); await carregar(); } catch { void avisar('Não foi possível restaurar o POP.', 'Tente de novo em instantes.'); }
  }

  const salvar = (dados: { nome?: string }) => void atualizarProcesso(p.id, dados);

  // Descrição (texto rico, com referências; decisão 35): salva 1 s depois da última alteração.
  function mudarDescricao(v: string) {
    setDescricao(v);
    setMudouDesdePublicar(true);
    setSalvandoDescricao('salvando');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      atualizarProcesso(p!.id, { descricao: v }).then(() => setSalvandoDescricao('')).catch(() => setSalvandoDescricao('erro'));
    }, 1000);
  }
  /** A descrição escolhida ao gerar as etapas (decisão 299). Em geral já vem gravada; se a gravação falhou, segue o caminho de sempre. */
  function descricaoDasEtapas(v: string, salva: boolean) {
    if (!salva) return mudarDescricao(v);
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setDescricao(v);
    setP((x) => x && { ...x, descricao: v });
    setMudouDesdePublicar(true);
    setSalvandoDescricao('');
  }
  function registrarReferencia(r: ResultadoBusca) {
    const k = `${r.tipo}:${r.id}`;
    setP((x) => x && !x.referencias[k] ? { ...x, referencias: { ...x.referencias, [k]: { tipo: r.tipo, id: r.id, nome: r.nome, identificacao: r.identificacao, codigo: r.codigo, rotulo: r.rotulo, situacao: r.situacao, publico: r.situacao === 'ok', url_app: `/app/${r.tipo === 'pop' ? 'pops' : 'processos'}/${r.id}`, url_publica: null } } } : x);
  }

  // Publicar guarda a versão atual (decisão 129): a página pública mostra só ela até publicar de novo. Cada
  // publicação é uma versão do processo (decisão 139): a janela mostra o número que vai sair e, a partir da segunda,
  // pede o tamanho da alteração e o que mudou. Antes, salva o nome e a descrição que ainda estiverem pendentes, para
  // a versão publicada ser a que está na tela.
  /** Salva o nome e a descrição que ainda estiverem pendentes (antes de publicar e de abrir a prévia). */
  async function salvarPendente() {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const pendente: { nome?: string; descricao?: string } = {};
    if (nome.trim() && nome.trim() !== p!.nome) pendente.nome = nome.trim();
    if (descricao !== p!.descricao) pendente.descricao = descricao;
    if (Object.keys(pendente).length) { await atualizarProcesso(p!.id, pendente); setSalvandoDescricao(''); setP((x) => x && { ...x, ...pendente }); }
  }
  /** Abre a prévia (decisão 149), já com o que estiver pendente salvo. */
  async function verPrevia() {
    try {
      await salvarPendente();
      router.push(`/app/processos/${p!.id}/previa`);
    } catch (e) {
      void avisar('Não foi possível salvar as alterações.', e instanceof Error ? e.message : 'Tente de novo antes de abrir a prévia.');
    }
  }
  async function abrirPublicar() {
    setPublicando(true);
    try {
      await salvarPendente();
      setJanelaDePublicar(true);
    } catch (e) {
      void avisar('Não foi possível salvar as alterações.', e instanceof Error ? e.message : 'Tente de novo antes de publicar.');
    } finally {
      setPublicando(false);
    }
  }
  async function publicar(pedido: PedidoDePublicacao) {
    setPublicando(true);
    try {
      const r = await publicarProcesso(p!.id, pedido);
      setP((x) => x && { ...x, publicado_em: r.publicado_em, versoes: r.versoes, alteracoes_nao_publicadas: false });
      setMudouDesdePublicar(false);
      setJanelaDePublicar(false);
    } catch (e) {
      void avisar('Não foi possível publicar o processo.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    } finally {
      setPublicando(false);
    }
  }

  // Chave da página pública do processo (decisão 35): muda na hora; se o servidor recusar, volta.
  async function alternarLink() {
    const ativo = !p!.link_publico_ativo;
    setAlterandoLink(true);
    setP((x) => x && { ...x, link_publico_ativo: ativo });
    try {
      await definirLinkPublicoProcesso(p!.id, ativo);
    } catch (e) {
      setP((x) => x && { ...x, link_publico_ativo: !ativo });
      void avisar(ativo ? 'Não foi possível colocar a página pública no ar.' : 'Não foi possível tirar a página pública do ar.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    } finally {
      setAlterandoLink(false);
    }
  }
  async function copiarLink() {
    const url = `${location.origin}/pr/${p!.link_publico}`;
    try { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch { void avisar('Copie o link público do processo', url); }
  }

  const arquivado = !!p.arquivado_em;
  // O que a pessoa pode aqui (decisão 178). O servidor confere de novo em cada ação.
  const semEdicao = arquivado || !acesso.pode('editar');
  const organiza = acesso.pode('organizar');
  const gereAcessos = acesso.ativo && acesso.pode('acessos');
  // Sem ver o processo (sem papel nele, ou só com o de Leitor da biblioteca), mas com algo dentro dele (decisão 179): a
  // descrição, o fluxograma e os POPs que a pessoa vê.
  const veTudo = acesso.carregado ? acesso.pode('ver') : !acesso.ativo;
  const veRegras = acesso.carregado ? acesso.regras : !acesso.ativo;
  // As regras confirmadas de acesso restrito que a pessoa vê: não vão para a Maia, e as janelas de gerar avisam (decisão 319).
  // Ali ela pode incluir algumas, uma a uma (decisão 320).
  const regrasRestritas = regras?.restritas ?? SEM_REGRAS_RESTRITAS;
  const publicado = !!p.publicado_em;
  const naoPublicadas = publicado && (p.alteracoes_nao_publicadas || mudouDesdePublicar);
  const versaoAtual = p.versoes[0]?.versao ?? null; // a versão publicada hoje; nula: nunca publicado com versão
  const publicada = publicado ? { versao: versaoAtual, publicadoEm: p.publicado_em } : null; // o que os cartões da Biblioteca e da página pública mostram
  const pops = p.pops.filter((o) => !o.arquivado_em);
  const popsArquivados = p.pops.filter((o) => o.arquivado_em);
  const fluxo = p.fluxograma;
  const fluxoToBe = p.fluxograma_to_be ?? null;

  const contagemPops: Record<FiltroPop, number> = {
    todos: pops.length, rascunhos: pops.filter((o) => o.status === 'rascunho').length,
    publicados: pops.filter((o) => o.status === 'publicado').length, arquivados: popsArquivados.length,
  };
  const filtroAtual: FiltroPop = filtroPop === 'arquivados' && !popsArquivados.length ? 'todos' : filtroPop;
  const termoPop = semAcento(buscaPop.trim());
  const popsVisiveis = (filtroAtual === 'arquivados' ? popsArquivados : pops)
    .filter((o) => filtroAtual === 'rascunhos' ? o.status === 'rascunho' : filtroAtual === 'publicados' ? o.status === 'publicado' : true)
    .filter((o) => !termoPop || semAcento(`${o.nome} ${o.identificacao}`).includes(termoPop));
  // Resumo: "Atualizado" é a alteração mais recente entre o processo, o fluxograma e os POPs ativos.
  const publicados = pops.filter((o) => o.status === 'publicado').length;
  const atualizado = [p.atualizado_em, fluxo?.atualizado_em, ...pops.map((o) => o.atualizado_em)].filter((x): x is string => !!x).sort().at(-1)!;

  return (
    <ReferenciasContext.Provider value={p.referencias}>
    <div className="page fundo-processo pagina-processo">
      {/* Voltar um nível (para a área) e o caminho até o processo. */}
      <div className="topo-voltar">
        <BotaoVoltar destino={p.area ? `/app/areas/${p.area.id}` : '/app/areas'} rotulo={p.area ? 'a área' : 'as áreas'} />
        <Trilha niveis={[
          ...(p.area?.organizacao ? [{ tipo: 'organizacao' as const, nome: p.area.organizacao.nome, href: `/app/organizacoes/${p.area.organizacao.id}` }] : []),
          ...(p.area ? [{ tipo: 'area' as const, nome: p.area.nome, href: `/app/areas/${p.area.id}` }] : []),
          { tipo: 'processo', nome: p.nome },
        ]} />
      </div>

      <div className="page-head proc-cabecalho">
        <div className="proc-titulo">
          {/* O ícone do processo fica ao lado do nome; clicar abre o seletor (decisão 133). */}
          <div className="proc-nome-linha">
            <button type="button" className="proc-icone" onClick={() => setEscolhendoIcone(true)} disabled={semEdicao}
              title={p.icone ? 'Trocar o ícone do processo' : 'Escolher um ícone para o processo'} aria-label={p.icone ? 'Trocar o ícone do processo' : 'Escolher um ícone para o processo'}>
              <QuadroDoProcesso id={p.id} icone={p.icone} tamanho={22} />
            </button>
            <input className="titulo-editavel" value={nome} onChange={(e) => { setNome(e.target.value); setMudouDesdePublicar(true); }} aria-label="Nome do processo" readOnly={semEdicao}
              onBlur={() => nome.trim() && nome !== p.nome && salvar({ nome: nome.trim() })} />
          </div>
          <div className="cab-linha">
          <div className="processo-meta">
            <SeloDocumento tipo="processo" />
            {!arquivado && <SeloStatus status={publicado ? 'publicado' : 'rascunho'} fora={!!p.fora_da_biblioteca_em} />}
            {semEdicao && !arquivado && acesso.carregado && <span className="chip-leitura"><Icone nome="cadeado" tamanho={14} />Somente leitura</span>}
            {versaoAtual && <button type="button" className="chip-versao" onClick={() => irPara('versoes')} title="Versão publicada do processo. Clique para ver todas as versões">v{versaoAtual}</button>}
            {naoPublicadas && !arquivado && <span className="chip-nao-publicado" title="A página pública mostra a versão publicada; publique de novo para atualizá-la">Alterações não publicadas</span>}
          </div>
            {/* As ações do processo (decisão 192): na linha dos selos, à direita; o nome ocupa a largura toda em cima (decisão 149). */}
            <div className="actions proc-acoes">
              {!arquivado && <button className="btn" onClick={() => void verPrevia()} disabled={ocupado} title="Veja como o processo vai ficar ao ser publicado"><Icone nome="olho" tamanho={16} />Ver prévia</button>}
              {!arquivado && acesso.pode('publicar') && (!publicado || naoPublicadas) && (
                <button className="btn btn-primary" onClick={abrirPublicar} disabled={publicando || ocupado}
                  title={versaoAtual ? 'Publica uma versão nova do processo: você diz o tamanho da alteração e o que mudou' : 'Publica o processo como versão 1.0.0: a página pública passa a mostrar esta versão'}>
                  <Icone nome="enviar" tamanho={16} />{publicando ? 'Publicando…' : publicado ? 'Publicar alterações' : 'Publicar'}
                </button>
              )}
              {(gereAcessos || acesso.admin || (!arquivado && organiza)) && (
                <div className="menu">
                  <button type="button" className="btn btn-icon" aria-label="Mais ações" title="Mais ações" aria-haspopup="true" aria-expanded={maisAcoes}
                    onClick={() => setMaisAcoes((x) => !x)} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMaisAcoes(false); }}><Icone nome="mais-acoes" tamanho={20} traco={3} /></button>
                  {maisAcoes && (
                    <div className="menu-list menu-com-icones" role="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMaisAcoes(false); }}>
                      {gereAcessos && <button type="button" role="menuitem" onClick={() => { setMaisAcoes(false); setVendoAcessos(true); }}><Icone nome="escudo" tamanho={18} />Acessos</button>}
                      {acesso.admin && <button type="button" role="menuitem" onClick={() => { setMaisAcoes(false); setVendoCustos(true); }}><Icone nome="moeda" tamanho={18} />Custos da Maia</button>}
                      {!arquivado && organiza && <button type="button" role="menuitem" onClick={() => { setMaisAcoes(false); setMovendo(true); }} disabled={ocupado}><Icone nome="copiar" tamanho={18} />Mover ou copiar</button>}
                      {!arquivado && organiza && <><span className="menu-sep" role="separator" /><button type="button" role="menuitem" className="menu-perigo" onClick={() => { setMaisAcoes(false); void arquivar(); }} disabled={ocupado}><Icone nome="arquivar" tamanho={18} />Arquivar</button></>}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {vendoAcessos && <DialogoDeAcessos recurso="processo" id={p.id} nome={p.nome} aoFechar={() => setVendoAcessos(false)} />}
      {vendoCustos && <CustosDaMaia nivel="processo" id={p.id} nome={p.nome} aoFechar={() => setVendoCustos(false)} />}
      {arquivado && <FaixaArquivado tipo="processo" desde={p.arquivado_em!} aoRestaurar={organiza ? restaurar : undefined} aoExcluir={organiza ? excluir : undefined} ocupado={ocupado} />}

      <div className="abas" role="tablist" aria-label="Seções do processo">
        {ABAS.filter((a) => (a.id !== 'regras' || regras?.disponivel) && (!acesso.contexto || (a.id !== 'entrevistas' && a.id !== 'versoes'))).map((a) => (
          <button key={a.id} type="button" role="tab" id={`aba-${a.id}`} aria-controls={`painel-${a.id}`} aria-selected={aba === a.id} onClick={() => irPara(a.id)}>
            {/* Ícone discreto e o nome, sem contagem (decisão 193): o número fica dentro de cada aba. O ponto só aparece
                quando há algo pedindo atenção: arquivos vencidos ou perto de vencer, regras para revisar. */}
            <Icone nome={ICONE_DA_ABA[a.id]} tamanho={17} traco={1.6} />
            {a.rotulo}
            {a.id === 'arquivos' && arquivosComAtencao > 0 && <i className="aba-sinal sinal-atencao" role="img" aria-label={`${arquivosComAtencao} ${arquivosComAtencao === 1 ? 'arquivo expirado ou perto de vencer' : 'arquivos expirados ou perto de vencer'}`} title={`${arquivosComAtencao} ${arquivosComAtencao === 1 ? 'arquivo expirado ou perto de vencer' : 'arquivos expirados ou perto de vencer'}`} />}
            {a.id === 'regras' && !!regras?.sugeridas && <i className="aba-sinal sinal-revisar" role="img" aria-label={`${regras.sugeridas} ${regras.sugeridas === 1 ? 'regra para revisar' : 'regras para revisar'}`} title={`${regras.sugeridas} ${regras.sugeridas === 1 ? 'regra para revisar' : 'regras para revisar'}`} />}
          </button>
        ))}
      </div>

      {/* Visão geral: à esquerda o processo em si (descrição e fluxograma, decisão 123); à direita, o resumo e a página pública. */}
      <div className="proc-grade" role="tabpanel" id="painel-visao" aria-labelledby="aba-visao" hidden={aba !== 'visao'}>
        <div className="proc-coluna">
          <section className="cartao descricao-processo" inert={semEdicao} aria-labelledby="titulo-descricao">
            <div className="sec-titulo">
              <h3 id="titulo-descricao">Descrição do processo</h3>
              {!semEdicao && (
                <MelhorarComIa variante="botao" rotulo="Descrição do processo" vazio={!textoPuro(descricao)} aoAplicar={mudarDescricao}
                  pedido={() => ({ campo: 'descricao', texto: descricao, processo_id: p.id, processo: p.nome, area: p.area?.nome, organizacao: p.area?.organizacao?.nome })} />
              )}
            </div>
            <TextoRico valor={descricao} aoMudar={mudarDescricao} rotulo="Descrição do processo" linhas={5}
              placeholder="O que é este processo, onde começa e onde termina. Use “Referência” para citar os POPs e os outros processos ligados a ele."
              documento={{ tipo: 'processo', id: p.id }} aoReferenciar={registrarReferencia} />
            <div className="descricao-rodape">
              {salvandoDescricao === 'erro'
                ? <span className="salvo-auto erro" role="alert">Erro ao salvar. Tente editar de novo.</span>
                : salvandoDescricao === 'salvando'
                  ? <span className="salvo-auto" role="status">Salvando…</span>
                  : <span className="salvo-auto ok" role="status"><Icone nome="check" tamanho={15} />Salvo automaticamente</span>}
              <p className="notice">Vai para a página pública quando você publicar o processo. Referências viram links para os documentos citados.</p>
            </div>
          </section>

          {/* As etapas em texto (decisão 299), entre a descrição e o fluxograma. */}
          {p.etapas_disponivel && (
            <EtapasDoProcesso processoId={p.id} guardadas={p.etapas} descricao={descricao} temFluxograma={!!p.fluxograma} pops={p.pops.filter((o) => !o.arquivado_em).length} regras={regras?.semRestricao ?? 0} regrasRestritas={regrasRestritas} leitura={semEdicao}
              aoMudar={(etapas) => { setP((x) => x && { ...x, etapas }); setMudouDesdePublicar(true); }} aoMudarDescricao={descricaoDasEtapas} />
          )}

          {/* Os dois fluxogramas do processo (decisão 207), cada um no seu cartão, com a sua etiqueta colorida: o As Is é
              o processo atual, o que é publicado; o To Be é o processo desejado, a proposta de melhoria. */}
          {(['as_is', 'to_be'] as const).map((tipo) => {
            const ehToBe = tipo === 'to_be';
            const f = ehToBe ? fluxoToBe : fluxo;
            const desatualizado = !ehToBe && !!f && (etapasFora?.fora ?? 0) > 0;
            const etiqueta = <span className={`fluxo-etiqueta ${ehToBe ? 'etiqueta-to-be' : 'etiqueta-as-is'}`}><strong>{TIPOS_DE_FLUXOGRAMA[tipo].sigla}</strong> {TIPOS_DE_FLUXOGRAMA[tipo].nome}</span>;
            return (
              <section key={tipo} id={ehToBe ? undefined : 'fluxograma'} className={`cartao proc-fluxo ${ehToBe ? 'fluxo-to-be' : 'fluxo-as-is'}`} aria-label={`Fluxograma ${TIPOS_DE_FLUXOGRAMA[tipo].rotulo}`}>
                {f ? (
                  <>
                    <Link href={`/app/fluxogramas/${f.id}`} className="fluxo-palco" aria-label={semEdicao ? 'Ver fluxograma' : 'Abrir fluxograma'} title={semEdicao ? 'Ver fluxograma' : 'Abrir fluxograma'}>
                      {desatualizado
                        ? <span className="fluxo-etiquetas">{etiqueta}<span className="fluxo-etiqueta etapas-fora" title={etapasFora!.etapas.join(' · ')}><Icone nome="alerta" tamanho={14} />{etapasFora!.fora === 1 ? '1 etapa nova fora do fluxograma' : `${etapasFora!.fora} etapas novas fora do fluxograma`}</span></span>
                        : etiqueta}
                      <PreviaDoFluxo key={f.id} fluxo={f} />
                    </Link>
                    {desatualizado && (
                      <div className="fluxo-desatualizado" role="status">
                        <p><strong>{etapasFora!.fora === 1 ? 'Uma etapa foi incluída' : `${etapasFora!.fora} etapas foram incluídas`} nas conversas com a Maia depois deste fluxograma:</strong> {etapasFora!.etapas.join('; ')}.{semEdicao ? '' : ' Gere o fluxograma de novo com a Maia ou, se o desenho já está certo, marque como atualizado.'}</p>
                        {!semEdicao && <button type="button" className="btn" disabled={ocupado} onClick={() => void marcarAtualizado()}>Marcar como atualizado</button>}
                      </div>
                    )}
                    <div className="proc-fluxo-corpo">
                      <div>
                        <h3>{f.nome}</h3>
                        <p className="proc-fluxo-meta">{f.origem === 'ia' ? 'Gerado pela Maia' : 'Desenhado à mão'} · atualizado em {data(f.atualizado_em)}{ehToBe ? ' · não é publicado' : ''}</p>
                      </div>
                      <div className="proc-fluxo-acoes">
                        <Link href={`/app/fluxogramas/${f.id}`} className="btn btn-primary" title={semEdicao ? undefined : 'Abre o editor: mude o desenho, os textos e as setas; salva sozinho'}><Icone nome={semEdicao ? 'fluxo' : 'marcar'} tamanho={16} />{semEdicao ? 'Ver fluxograma' : 'Abrir fluxograma'}</Link>
                        {!semEdicao && <button className="btn btn-ia" onClick={() => setFluxoDialogo({ modo: 'substituir', tipo })} title="A Maia gera outro desenho no lugar do atual"><Icone nome="ia" tamanho={16} />Gerar de novo com a Maia</button>}
                        {!semEdicao && ehToBe && <button className="btn" disabled={ocupado} onClick={() => void tornarOToBeAsIs()} title="A melhoria foi implantada: o To Be passa a ser o processo atual"><Icone nome="check" tamanho={16} />Tornar o As Is</button>}
                        {!ehToBe && f.tem_svg && !arquivado && publicado && p.link_publico_ativo && <a className="link-acao" href={`/f/${f.link_publico}`} target="_blank" rel="noopener" title="Página pública só do fluxograma (o link do PDF)">Ver na página pública<Icone nome="externo" tamanho={15} /></a>}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="fluxo-palco vazio">
                      {/* O estado real (decisão 208): sem o fluxograma, a pílula aparece, tenha ele sido excluído ou nunca criado. */}
                      <span className="fluxo-etiquetas">{etiqueta}<span className="fluxo-etiqueta sem-fluxo"><Icone nome="alerta" tamanho={14} />Processo sem fluxograma</span></span>
                      <FluxoIlustrado />
                    </div>
                    {(ehToBe || !semEdicao) && (
                      <div className="proc-fluxo-corpo">
                        {ehToBe && <p className="proc-fluxo-meta sem-margem">O To Be (Como Deveria Ser) mostra como o processo deve funcionar. Ele não é publicado. A página pública continua mostrando como é o processo atual.</p>}
                        {!semEdicao && (
                          <div className="proc-fluxo-acoes">
                            {ehToBe && fluxo && <button className="btn btn-primary" disabled={ocupado} onClick={() => void copiarDoAsIs()} title="Começa com o mesmo desenho do As Is, para mudar só o que melhora"><Icone nome="copiar" tamanho={16} />Copiar do As Is</button>}
                            {/* Um botão só (decisão 241): o diálogo oferece desenhar, gerar com IA ou importar um arquivo. */}
                            <button className={`btn${ehToBe && fluxo ? '' : ' btn-primary'}`} onClick={() => setFluxoDialogo({ modo: 'criar', tipo })}><Icone nome="mais" tamanho={16} />Criar fluxograma</button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })}

          {p.referenciado_em.length > 0 && (
            <section className="cartao" aria-labelledby="titulo-referenciado">
              <h3 id="titulo-referenciado" className="cartao-titulo"><Icone nome="link" tamanho={18} />Referenciado em</h3>
              <ReferenciadoEm itens={p.referenciado_em} href={(x) => x.url_app || null} aviso="Estes documentos citam este processo. Na página pública deles, a referência leva à página pública deste processo." />
            </section>
          )}
        </div>

        <aside className="proc-coluna" aria-label={p.fora_da_biblioteca_em !== undefined ? 'Resumo, Biblioteca e página pública' : 'Resumo e página pública'}>
          <section className="cartao cartao-lateral" aria-labelledby="titulo-resumo">
            <h3 id="titulo-resumo">Resumo</h3>
            <dl className="resumo-processo">
              <div><dt>Código</dt><dd className="mono">{p.codigo}</dd></div>
              {p.area?.organizacao && <div><dt>Organização</dt><dd>{p.area.organizacao.nome}</dd></div>}
              {p.area && <div><dt>Área</dt><dd>{p.area.nome}</dd></div>}
              <div><dt>POPs</dt><dd>{pops.length}{publicados > 0 ? ` (${publicados} ${publicados === 1 ? 'publicado' : 'publicados'})` : ''}</dd></div>
              <div><dt>Entrevistas</dt><dd>{entrevistas ?? '…'}</dd></div>
              <div><dt>Versão</dt><dd>{versaoAtual ?? 'ainda não publicado'}</dd></div>
              <div><dt>Atualizado</dt><dd>{data(atualizado)}</dd></div>
            </dl>
          </section>

          {p.fora_da_biblioteca_em !== undefined && (
            <CartaoDaBiblioteca tipo="processo" id={p.id} estado={arquivado ? 'arquivado' : !publicado ? 'rascunho' : p.fora_da_biblioteca_em ? 'fora' : 'dentro'} publicada={publicada} podeMudar={acesso.pode('publicar')}
              aoMudar={(dentro) => setP((x) => x && { ...x, fora_da_biblioteca_em: dentro ? null : new Date().toISOString() })} />
          )}
          <PaginaPublica tipo="processo" estado={arquivado ? 'arquivado' : !publicado ? 'rascunho' : p.link_publico_ativo ? 'online' : 'offline'} url={`/pr/${p.link_publico}`} publicada={publicada}
            alterando={alterandoLink || !acesso.pode('publicar')} copiado={copiado} aoAlternar={alternarLink} aoCopiar={copiarLink} />

        </aside>
        {/* Conexão entre processos (decisão 160): o mapa do que acontece antes e depois, na largura toda da visão geral. */}
        {p.conexoes && (
          <ConexoesDoProcesso processo={{ id: p.id, nome: nome.trim() || p.nome, icone: p.icone, area_id: p.area_id }} local={[p.area?.organizacao?.nome, p.area?.nome].filter(Boolean).join(' · ')} conexoes={p.conexoes} somenteLeitura={semEdicao}
            aoMudar={(conexoes) => { setP((x) => x && { ...x, conexoes }); setMudouDesdePublicar(true); }} />
        )}
      </div>

      {/* POPs (decisão 78): a visão micro, um POP por atividade. Filtro por situação, busca e, por linha, o que falta
          (sem identificação), os downloads e a ação principal. */}
      <section className="lista-pops-secao" role="tabpanel" id="painel-pops" aria-labelledby="aba-pops" hidden={aba !== 'pops'}>
        <div className="lista-pops-topo">
          <div>
            <h2>POPs do processo</h2>
            <p>Procedimentos operacionais padrão ligados a este processo.</p>
          </div>
          {!arquivado && acesso.pode('criar') && <button className="btn btn-primary" onClick={() => setCriandoPop(true)}><Icone nome="mais" />Novo POP</button>}
        </div>
        {p.pops.length > 0 && (
          <div className="lista-pops-filtros">
            <div className="segmented filtro-pops" role="tablist" aria-label="Filtrar POPs">
              {FILTROS_POP.filter((f) => f.id !== 'arquivados' || popsArquivados.length > 0).map((f) => (
                <button key={f.id} type="button" role="tab" aria-selected={filtroAtual === f.id} onClick={() => setFiltroPop(f.id)}>
                  {f.rotulo}<span className="conta-aba">{contagemPops[f.id]}</span>
                </button>
              ))}
            </div>
            <label className="campo-busca busca-pops">
              <Icone nome="busca" tamanho={18} />
              <input value={buscaPop} onChange={(e) => setBuscaPop(e.target.value)} placeholder="Buscar POP" aria-label="Buscar POP" />
            </label>
          </div>
        )}
        {p.pops.length === 0 ? (
          <p className="lista-pops-vazia">{semEdicao ? 'Nenhum POP neste processo.' : 'Nenhum POP ainda. Cada POP ensina a executar uma atividade do processo: crie um e escreva o passo a passo, gravando a tela se quiser.'}</p>
        ) : popsVisiveis.length === 0 ? (
          <p className="lista-pops-vazia">{buscaPop.trim() ? `Nenhum POP com “${buscaPop.trim()}”.` : 'Nenhum POP nesta situação.'}</p>
        ) : (
          <ul className="pops-linhas">
            {popsVisiveis.map((o) => {
              const arq = !!o.arquivado_em;
              const rascunho = o.status === 'rascunho';
              return (
                <li key={o.id} className={`pop-linha${arq ? ' arquivada' : ''}`}>
                  <span className={`pop-linha-icone ${arq ? 'pi-arquivado' : rascunho ? 'pi-rascunho' : 'pi-publicado'}`}><Icone nome={arq ? 'arquivar' : 'pop'} tamanho={20} /></span>
                  <div className="pop-linha-info">
                    <div className="pop-linha-nome">
                      <Link href={`/app/pops/${o.id}`}>{o.nome}</Link>
                      {arq ? <span className="selo-status selo-arquivada">Arquivado</span> : <SeloStatus status={o.status as StatusPop} fora={!!o.fora_da_biblioteca_em || !!p.fora_da_biblioteca_em} />}
                    </div>
                    <p className="pop-linha-meta">
                      {o.identificacao
                        ? <span className="pop-linha-codigo">{o.identificacao}</span>
                        : <span className="sem-codigo"><Icone nome="alerta" tamanho={15} />Sem identificação{!arquivado && !arq && <> <Link href={`/app/pops/${o.id}#identificacao`}>Definir</Link></>}</span>}
                      {o.versao && <span>v{o.versao}</span>}
                      <span>{arq ? `arquivado em ${data(o.arquivado_em!)}` : `atualizado em ${data(o.atualizado_em)}`}</span>
                    </p>
                  </div>
                  <div className="pop-linha-acoes">
                    {arq ? (
                      !semEdicao && <button type="button" className="btn" onClick={() => restaurarPopArquivado(o.id)}><Icone nome="desfazer" tamanho={16} />Restaurar</button>
                    ) : (
                      <>
                        <a className="btn btn-ghost btn-icon" href={`/api/pops/${o.id}/pdf`} title="Baixar o POP em PDF" aria-label={`Baixar o POP ${o.nome} em PDF`}><Icone nome="baixar" tamanho={18} /></a>
                        {rascunho && !semEdicao
                          ? <Link className="btn" href={`/app/pops/${o.id}`} title="Abre o POP para continuar a edição"><Icone nome="editar" tamanho={16} />Continuar edição</Link>
                          : <Link className="btn" href={`/app/pops/${o.id}`}>Abrir<Icone nome="avancar" tamanho={16} /></Link>}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {/* A contagem já está nos filtros: o rodapé só aparece quando a busca reduz a lista. */}
        {p.pops.length > 0 && termoPop && popsVisiveis.length > 0 && <p className="lista-pops-rodape">Mostrando {popsVisiveis.length} de {contagemPops[filtroAtual]} {contagemPops[filtroAtual] === 1 ? 'POP' : 'POPs'}</p>}
      </section>

      {/* Entrevistas com a Maia sobre este processo (decisão 53): por convite, uma por pessoa. Fica sempre montada,
          mesmo com a aba escondida: é ela que conta as entrevistas e abre o diálogo de convite. */}
      <div role="tabpanel" id="painel-entrevistas" aria-labelledby="aba-entrevistas" hidden={aba !== 'entrevistas'}>
        {veTudo && <EntrevistasDoProcesso processoId={p.id} processoNome={p.nome} arquivado={arquivado} gerencia={acesso.carregado ? acesso.pode('entrevistas') : undefined} pedidoDeConvite={pedidoDeConvite} finalidadeDoPedido={finalidadeDoConvite}
          regrasDisponiveis={!!regras?.disponivel} aoContar={setEntrevistas} aoChamarAtencao={() => irPara('entrevistas')} />}
      </div>

      {/* Regras de negócio (decisão 89): as sugestões da Maia para revisar e as regras confirmadas. Também fica sempre
          montada: é ela que diz se a aba existe e quantas regras há. */}
      <div role="tabpanel" id="painel-regras" aria-labelledby="aba-regras" hidden={aba !== 'regras' || !regras?.disponivel}>
        {veRegras && <RegrasDoProcesso processoId={p.id} arquivado={arquivado} papeis={acesso.ativo} gerencia={acesso.carregado ? acesso.pode('entrevistas') : undefined} atribui={acesso.carregado ? acesso.pode('atribuir') : undefined} visivel={aba === 'regras'} aoCarregar={setRegras}
          aoConvidar={() => { setFinalidadeDoConvite('regras'); setPedidoDeConvite((n) => n + 1); }} />}
      </div>

      {/* Arquivos (decisão 141): a central com os arquivos de todos os POPs do processo. */}
      <div role="tabpanel" id="painel-arquivos" aria-labelledby="aba-arquivos" hidden={aba !== 'arquivos'}>
        <CentralDeArquivos pops={arquivos} />
      </div>

      {/* Versões (decisão 139): uma linha por publicação do processo; os POPs têm as versões deles. */}
      <div role="tabpanel" id="painel-versoes" aria-labelledby="aba-versoes" hidden={aba !== 'versoes'}>
        <VersoesPublicadas documento="processo" versoes={p.versoes} ver={(v) => `/app/processos/${p.id}/versoes/${v}`} />
      </div>

      {janelaDePublicar && <PublicarVersao documento="processo" atual={versaoAtual} publicando={publicando} aoPublicar={(pedido) => void publicar(pedido)} aoFechar={() => setJanelaDePublicar(false)} />}

      {fluxoDialogo && (
        <NovoFluxograma
          processoId={p.id}
          substituir={fluxoDialogo.modo === 'substituir'}
          tipo={fluxoDialogo.tipo}
          nomeSugerido={p.nome}
          regras={regras?.semRestricao ?? 0}
          regrasRestritas={regrasRestritas}
          bibliotecaAtual={fluxoDialogo.modo === 'substituir' ? (fluxoDialogo.tipo === 'to_be' ? p.fluxograma_to_be : p.fluxograma)?.biblioteca : undefined}
          aoFechar={() => setFluxoDialogo(null)}
          aoCriar={(fid) => router.push(`/app/fluxogramas/${fid}`)}
        />
      )}
      {criandoPop && (
        <DialogoNome titulo="Novo POP" rotulo="Nome do POP" exemplo="Ex.: Criação de pedido de compra" aviso={<>O POP entra no processo <b>{p.nome}</b>.</>}
          aoCriar={novoPop} aoFechar={() => setCriandoPop(false)} />
      )}
      {escolhendoIcone && (
        <SeletorDeIcone alvo={{ tipo: 'processo', id: p.id, nome: nome.trim() || p.nome, icone: p.icone }} aoFechar={() => setEscolhendoIcone(false)}
          aoSalvar={(icone) => { setP((x) => x && { ...x, icone }); setEscolhendoIcone(false); }} />
      )}
      {movendo && (
        <MoverCopiar item={{ tipo: 'processo', id: p.id, nome: p.nome, area_id: p.area_id, totais: { pops: pops.length, gravacoes: p.gravacoes.length, fluxograma: !!fluxo } }}
          aoConcluir={({ acao, id: novo }) => { setMovendo(false); if (acao === 'copiar') router.push(`/app/processos/${novo}`); else void carregar(); }}
          aoFechar={() => setMovendo(false)} />
      )}
    </div>
    </ReferenciasContext.Provider>
  );
}

export default function Pagina() {
  return <Suspense><ProcessoPage /></Suspense>;
}
