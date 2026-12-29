'use client';
import { Trilha } from '@/components/Trilha';
import { DialogoDeAcessos } from '@/components/acesso/DialogoDeAcessos';
import { useAcesso } from '@/lib/acessos';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BotaoVoltar } from '@/components/BotaoVoltar';
import { LateralQueAcompanha } from '@/components/LateralQueAcompanha';
import { ComentariosDoPasso } from '@/components/pop/ComentariosDoPasso';
import { ResponsavelDoPop } from '@/components/pop/ResponsavelDoPop';
import { TempoEFrequencia, TempoEFrequenciaLeitura } from '@/components/pop/TempoEFrequencia';
import { textoDaFrequencia, textoDoTempo } from '@/lib/pop/tempo';
import { comentarPasso, editarComentario, listarComentarios, marcarEntendido, type ComentarioDoPasso, type ComentariosDoPop } from '@/lib/comentarios';
import { Icone } from '@/components/Icone';
import { SeloDocumento } from '@/components/SeloDocumento';
import { avisar, confirmar } from '@/components/Dialogos';
import { FaixaArquivado } from '@/components/FaixaArquivado';
import { ArquivosDaEtapa } from '@/components/arquivos/ArquivosDaEtapa';
import { ArquivosDoPop } from '@/components/arquivos/ArquivosDoPop';
import { JanelaDoArquivo } from '@/components/arquivos/JanelaDoArquivo';
import { VisualizadorDeArquivo } from '@/components/arquivos/VisualizadorDeArquivo';
import { AnexarPrint } from '@/components/pop/AnexarPrint';
import { MelhorarComIa } from '@/components/pop/MelhorarComIa';
import { OrdemDaEtapaComIa } from '@/components/pop/OrdemDaEtapaComIa';
import { BarraDeSelecao, type Movidos } from '@/components/pop/BarraDeSelecao';
import { MoverCopiar } from '@/components/MoverCopiar';
import { CartaoDaBiblioteca } from '@/components/CartaoDaBiblioteca';
import { PaginaPublica } from '@/components/pop/PaginaPublica';
import { ReferenciasContext } from '@/components/pop/Referencia';
import { ReferenciadoEm } from '@/components/publico/Referencias';
import { PosicaoPasso } from '@/components/pop/PosicaoPasso';
import { PublicarVersao } from '@/components/PublicarVersao';
import { VersoesPublicadas } from '@/components/VersoesPublicadas';
import type { PedidoDePublicacao } from '@/lib/versao';
import { TextoRico } from '@/components/pop/TextoRico';
import { abrirArquivo, comArquivoNasEtapas, etapasDoArquivo, excluirArquivo, semArquivo, type Arquivo } from '@/lib/anexos';
import type { ConteudoPop, Passo } from '@/lib/pop/schema';
import { textoPuro } from '@/lib/pop/texto-rico';
import { moverPassosParaEtapa } from '@/lib/pop/mover-passos';
import { imagemColada, imagemParaPng, type Print } from '@/lib/gravacao/captura';
import { salvarMarcacaoDesenhada, type DonoTela } from '@/lib/gravacoes';
import { SeloStatus } from '@/components/SeloStatus';
import { adicionarTelasDaGravacao, anexarPrint, arquivarPop, definirLinkPublico, excluirPop, excluirTelaDoPop, listarTelasDasGravacoes, obterPop, popArquivado, popForaDaBiblioteca, publicarPop, restaurarPop, salvarPop, urlPdfDaVersao, urlPdf, urlPublica, type Pop, type TelaDoPop } from '@/lib/pops';
import { ROTULO_STATUS, formatarTempo, type StatusGravacao, type TelaDaGravacao } from '@/lib/gravacoes';
import { listarProcessos, type ProcessoResumo } from '@/lib/processos';
import type { ResultadoBusca } from '@/lib/referencias';

const EditorMarcacao = dynamic(() => import('@/components/marcacao/EditorMarcacao'), { ssr: false });

type Status = 'salvo' | 'alterado' | 'salvando' | 'erro';
type Aba = 'conteudo' | 'gravacoes' | 'arquivos' | 'versoes';

const donoDe = (t: TelaDoPop): DonoTela => (t.pop_id ? { pop_id: t.pop_id } : { gravacao_id: t.gravacao_id! });
// Gravação que ainda pode receber mais conteúdo (pausada ou não finalizada).
const EM_ABERTO: StatusGravacao[] = ['pausada', 'gravando', 'interrompida'];

function mover<T>(lista: T[], de: number, para: number) {
  if (para < 0 || para >= lista.length) return lista;
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item);
  return nova;
}

function EditorPop() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const parametros = useSearchParams();
  const abaPedida = parametros.get('aba'); // quem chega de outra tela pedindo uma aba (a leitura de uma versão volta para "versoes")
  const [pop, setPop] = useState<Pop | null | undefined>(undefined);
  const [status, setStatus] = useState<Status>('salvo');
  const [processos, setProcessos] = useState<ProcessoResumo[] | null>(null);
  // Tela sendo marcada: a marcação é da tela, então aparece igual na gravação e em todo POP que usa a tela.
  const [marcando, setMarcando] = useState<{ marcacaoId: string; caminho: string; titulo: string } | null>(null);
  // Passo recebendo um print (capturado, colado ou de arquivo).
  const [anexando, setAnexando] = useState<{ i: number; k: number } | null>(null);
  const [destaque, setDestaque] = useState<string | null>(null); // passo recém-movido, destacado por alguns segundos
  const [etapaAtual, setEtapaAtual] = useState<number | null>(null); // a etapa que está na tela, marcada no índice
  const [movendo, setMovendo] = useState(false);
  const [frequenciaInvalida, setFrequenciaInvalida] = useState<string | null>(null); // o campo do número da frequência, quando o valor não vale (decisão 298)
  const [tentouPublicar, setTentouPublicar] = useState(false); // tentou publicar com campo obrigatório vazio
  const [maisAcoes, setMaisAcoes] = useState(false); // o menu "Mais ações" do cabeçalho (decisão 194)
  const [vendoAcessos, setVendoAcessos] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aba, setAba] = useState<Aba>('conteudo'); // abas do editor (decisões 87, 137, 138 e 141)
  // Arquivos do POP (decisão 141): a janela de anexar ou editar (com as etapas já marcadas) e o arquivo aberto no visualizador.
  const [janelaArquivo, setJanelaArquivo] = useState<{ arquivo?: Arquivo; etapas: number[] } | null>(null);
  const [vendo, setVendo] = useState<string | null>(null);
  const [levando, setLevando] = useState(''); // id da gravação cujas telas estão sendo levadas aos passos
  const [publicando, setPublicando] = useState(false);
  const [janelaDePublicar, setJanelaDePublicar] = useState(false); // a janela que pede o tamanho da alteração e o que mudou (decisão 138)
  const [mudouDesdePublicar, setMudouDesdePublicar] = useState(false); // editado nesta sessão depois de publicar
  const [copiado, setCopiado] = useState(false);
  const [alterandoLink, setAlterandoLink] = useState(false);
  const bloqueado = useRef(false); // arquivado ou sem poder editar: nada é salvo
  const acesso = useAcesso('pop', id);
  const podeEditar = acesso.pode('editar');
  const pendente = useRef<Partial<Pop>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Passos marcados para mover juntos (decisão 239). Cada passo ganha uma chave só da tela, presa ao objeto do passo:
  // a marcação acompanha o passo quando ele muda de lugar, e a edição do texto passa a chave para o objeto novo.
  const chaves = useRef(new WeakMap<Passo, string>());
  const proximaChave = useRef(0);
  const chaveDe = (s: Passo) => {
    let k = chaves.current.get(s);
    if (!k) { k = `p${++proximaChave.current}`; chaves.current.set(s, k); }
    return k;
  };
  const herdarChave = (de: Passo, para: Passo) => { const k = chaves.current.get(de); if (k) chaves.current.set(para, k); return para; };
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set());
  const ultimaMarca = useRef<string | null>(null); // a chave do último passo marcado, para o Shift+clique
  const comShift = useRef(false);
  const [movidos, setMovidos] = useState<Movidos | null>(null);
  const timerMovidos = useRef<ReturnType<typeof setTimeout> | null>(null);
  const limparMarcados = useCallback(() => { setMarcados(new Set()); ultimaMarca.current = null; }, []);
  useEffect(() => () => { if (timerMovidos.current) clearTimeout(timerMovidos.current); }, []);

  // O campo em foco (data-pos): Ctrl+V com uma imagem num passo anexa o print a ele. Fica só na tela.
  const campoEmFoco = useRef<string | null>(null);

  // Comentários de ajuste nos passos (decisão 210). Sem resposta (ou sem a migração), o POP segue sem eles.
  const [comentarios, setComentarios] = useState<ComentariosDoPop | null>(null);
  useEffect(() => { listarComentarios(id).then(setComentarios).catch(() => setComentarios(null)); }, [id]);
  // Aberto por "Minhas tarefas" (?comentario=<id>): vai até o comentário e destaca.
  const comentarioPedido = parametros.get('comentario');
  const [comentarioEmDestaque, setComentarioEmDestaque] = useState<string | null>(null);
  const levouAoComentario = useRef(false);
  useEffect(() => {
    if (!comentarioPedido || !comentarios || !pop || levouAoComentario.current) return;
    levouAoComentario.current = true;
    const t = setTimeout(() => {
      const el = document.getElementById(`comentario-${comentarioPedido}`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setComentarioEmDestaque(comentarioPedido);
      setTimeout(() => setComentarioEmDestaque((x) => (x === comentarioPedido ? null : x)), 4000);
    }, 200);
    return () => clearTimeout(t);
  }, [comentarioPedido, comentarios, pop]);

  useEffect(() => {
    obterPop(id).then((d) => {
      setPop(d);
      // POP sem processo: carrega a lista para poder vinculá-lo.
      if (!d.processo_id) listarProcessos().then(setProcessos).catch(() => setProcessos([]));
    }).catch(() => setPop(null));
  }, [id]);

  // Cada campo fica dentro de um elemento com data-pos; o foco diz onde a pessoa está.
  function aoFocar(e: React.FocusEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-pos]');
    if (el?.dataset.pos) campoEmFoco.current = el.dataset.pos;
  }

  const irParaAba = useCallback((a: Aba) => {
    setAba(a);
    // A aba fica no endereço (#gravacoes, #versoes), para recarregar na mesma; o "?aba=" de quem chegou de outra tela sai.
    try {
      const busca = new URLSearchParams(location.search); busca.delete('aba');
      history.replaceState(null, '', `${location.pathname}${busca.size ? `?${busca}` : ''}${a === 'conteudo' ? '' : `#${a}`}`);
    } catch { /* sem histórico: a aba muda só na tela */ }
  }, []);
  // "#recursos" é o endereço antigo da aba Gravações (antes da decisão 137).
  useEffect(() => {
    if (location.hash === '#gravacoes' || location.hash === '#recursos') setAba('gravacoes');
    if (location.hash === '#versoes') setAba('versoes');
    if (location.hash === '#arquivos') setAba('arquivos');
  }, []);
  useEffect(() => { if (abaPedida === 'versoes' || abaPedida === 'gravacoes' || abaPedida === 'arquivos') irParaAba(abaPedida); }, [abaPedida, irParaAba]);

  // A etapa que está na tela: a última cujo topo já passou de um terço da janela. Marca a etapa no índice.
  const totalDeEtapas = pop?.conteudo.procedimentos.length ?? 0;
  useEffect(() => {
    if (aba !== 'conteudo' || !totalDeEtapas) { setEtapaAtual(null); return; }
    let quadro = 0;
    const medir = () => {
      quadro = 0;
      const linha = window.innerHeight / 3;
      let atual: number | null = null;
      for (let i = 0; i < totalDeEtapas; i++) {
        const r = document.getElementById(`pos-proc-${i}`)?.getBoundingClientRect();
        if (r && r.top <= linha) atual = r.bottom > 0 ? i : null;
      }
      setEtapaAtual(atual);
    };
    const pedir = () => { if (!quadro) quadro = requestAnimationFrame(medir); };
    medir();
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    return () => { window.removeEventListener('scroll', pedir); window.removeEventListener('resize', pedir); if (quadro) cancelAnimationFrame(quadro); };
  }, [aba, totalDeEtapas]);

  // "Definir" na lista de POPs do processo (decisão 78) traz para cá com #identificacao: vai direto ao campo.
  const foiParaIdentificacao = useRef(false);
  useEffect(() => {
    if (!pop || foiParaIdentificacao.current || location.hash !== '#identificacao') return;
    foiParaIdentificacao.current = true;
    const t = setTimeout(() => { const el = document.getElementById('identificacao'); el?.scrollIntoView({ block: 'center' }); el?.focus(); }, 150);
    return () => clearTimeout(t);
  }, [pop]);

  const enviar = useCallback(async () => {
    const dados = pendente.current;
    pendente.current = {};
    if (!Object.keys(dados).length) return;
    setStatus('salvando');
    try {
      await salvarPop(id, dados);
      setStatus(Object.keys(pendente.current).length ? 'alterado' : 'salvo');
    } catch {
      pendente.current = { ...dados, ...pendente.current };
      setStatus('erro');
    }
  }, [id]);

  useEffect(() => { bloqueado.current = !!pop && (popArquivado(pop) || !podeEditar); }, [pop, podeEditar]);

  // Salva automaticamente 1 s depois da última alteração.
  const alterar = useCallback((dados: Partial<Pop>) => {
    if (bloqueado.current) return;
    setPop((p) => (p ? { ...p, ...dados } : p));
    setMudouDesdePublicar(true);
    pendente.current = { ...pendente.current, ...dados };
    setStatus('alterado');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(enviar, 1000);
  }, [enviar]);

  useEffect(() => {
    const aviso = (e: BeforeUnloadEvent) => { if (Object.keys(pendente.current).length) e.preventDefault(); };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, []);

  if (pop === undefined) return <div className="page fundo-pop"><p className="notice">Carregando…</p></div>;
  if (pop === null) return <div className="page fundo-pop"><div className="empty"><h2>POP não encontrado</h2><Link className="btn btn-primary" href="/app/pops">Voltar</Link></div></div>;

  const c = pop.conteudo;
  // Os comentários de cada passo, pela identidade do passo (decisão 210).
  const comentariosDoPasso = (passoId: string | undefined): ComentarioDoPasso[] => (passoId ? (comentarios?.comentarios ?? []).filter((x) => x.passo_id === passoId) : []);
  const trocarComentario = (novo: ComentarioDoPasso) => setComentarios((atual) => atual && { ...atual, comentarios: atual.comentarios.some((x) => x.id === novo.id) ? atual.comentarios.map((x) => (x.id === novo.id ? novo : x)) : [...atual.comentarios, novo] });
  async function comentarNoPasso(i: number, k: number, texto: string) {
    const novo = await comentarPasso(id, { etapa: i, passo: k, passo_id: c.procedimentos[i]?.passos[k]?.id, texto });
    // O passo ganhou a identidade no servidor: a tela passa a conhecê-la, sem contar como alteração do documento.
    const comId = (conteudo: ConteudoPop): ConteudoPop => ({ ...conteudo, procedimentos: conteudo.procedimentos.map((p, j) => (j === i ? { ...p, passos: p.passos.map((s, x) => (x === k && !s.id ? herdarChave(s, { ...s, id: novo.passo_id }) : s)) } : p)) });
    setPop((p) => (p ? { ...p, conteudo: comId(p.conteudo) } : p));
    if (pendente.current.conteudo) pendente.current = { ...pendente.current, conteudo: comId(pendente.current.conteudo) };
    trocarComentario(novo);
  }
  const setConteudo = (novo: Partial<ConteudoPop>) => alterar({ conteudo: { ...c, ...novo } });
  const setProc = (i: number, novo: Partial<ConteudoPop['procedimentos'][number]>) =>
    setConteudo({ procedimentos: c.procedimentos.map((p, j) => (j === i ? { ...p, ...novo } : p)) });
  const setPasso = (i: number, k: number, novo: Partial<Passo>) =>
    setProc(i, { passos: c.procedimentos[i].passos.map((s, j) => (j === k ? herdarChave(s, { ...s, ...novo }) : s)) });
  const moverPassoPara = (i: number, k: number, destino: number) => {
    const passo = c.procedimentos[i].passos[k];
    setConteudo({
      procedimentos: c.procedimentos.map((p, j) =>
        j === i ? { ...p, passos: p.passos.filter((_, x) => x !== k) } : j === destino ? { ...p, passos: [...p.passos, passo] } : p),
    });
  };
  // Marca ou desmarca um passo. Com Shift, marca o intervalo desde o último marcado na mesma etapa.
  const alternarMarca = (i: number, k: number) => {
    const passos = c.procedimentos[i].passos;
    const chave = chaveDe(passos[k]);
    // O último marcado é procurado pela chave: se ele mudou de lugar (ou de etapa) desde então, o intervalo segue certo.
    const ultimo = comShift.current && ultimaMarca.current ? passos.findIndex((s) => chaveDe(s) === ultimaMarca.current) : -1;
    const intervalo = ultimo >= 0 && ultimo !== k ? passos.slice(Math.min(ultimo, k), Math.max(ultimo, k) + 1).map(chaveDe) : null;
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (intervalo) intervalo.forEach((x) => novo.add(x));
      else if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
    ultimaMarca.current = chave;
    comShift.current = false;
  };
  // Leva os marcados para o fim da etapa escolhida, na ordem em que estavam; os que já estão nela ficam onde estão.
  const moverMarcados = (destino: number) => {
    const { etapas, levados } = moverPassosParaEtapa(c.procedimentos, (s) => marcados.has(chaveDe(s)), destino);
    if (!levados) return;
    setConteudo({ procedimentos: etapas });
    limparMarcados();
    setDestaque(`proc-${destino}`);
    setTimeout(() => setDestaque((d) => (d === `proc-${destino}` ? null : d)), 3000);
    setMovidos({ quantos: levados, destino, nome: c.procedimentos[destino].nome });
    if (timerMovidos.current) clearTimeout(timerMovidos.current);
    timerMovidos.current = setTimeout(() => setMovidos(null), 6000);
  };
  // O índice leva à etapa e a destaca por um instante.
  const irParaEtapa = (i: number) => {
    document.getElementById(`pos-proc-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setDestaque(`proc-${i}`);
    setTimeout(() => setDestaque((d) => (d === `proc-${i}` ? null : d)), 3000);
  };
  // Ordem sugerida pela IA e aceita pela pessoa (decisão 237): os passos se movem inteiros e a etapa pisca.
  const aplicarOrdemDosPassos = (i: number, ordem: number[]) => {
    const passos = c.procedimentos[i].passos;
    if (ordem.length !== passos.length) return;
    setProc(i, { passos: ordem.map((j) => passos[j]) });
    setDestaque(`proc-${i}`);
    setTimeout(() => setDestaque((d) => (d === `proc-${i}` ? null : d)), 3000);
  };
  // Digitar a posição no número do passo: vai direto para lá, e a tela acompanha e destaca o passo.
  const moverPassoParaPosicao = (i: number, k: number, destino: number) => {
    setProc(i, { passos: mover(c.procedimentos[i].passos, k, destino) });
    setTimeout(() => {
      document.getElementById(`pos-passo-${i}-${destino}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setDestaque(`passo-${i}-${destino}`);
      setTimeout(() => setDestaque((d) => (d === `passo-${i}-${destino}` ? null : d)), 3000);
    }, 50);
  };

  // O POP só sai em PDF (decisão 79). Salva o que estiver pendente antes, para o PDF ter a última versão.
  async function baixarPdf() {
    if (timer.current) clearTimeout(timer.current);
    await enviar();
    window.location.href = urlPdf(id);
  }

  /** Abre a prévia (decisão 149), já com o que estiver pendente salvo. */
  async function verPrevia() {
    if (timer.current) clearTimeout(timer.current);
    await enviar();
    router.push(`/app/pops/${id}/previa`);
  }

  /** Antes de mover ou copiar: salva o que estiver pendente (o servidor regrava o campo "Área" ao mover e copia o conteúdo salvo). */
  async function abrirMover() {
    if (timer.current) clearTimeout(timer.current);
    await enviar();
    if (Object.keys(pendente.current).length) return avisar('Não foi possível salvar as alterações.', 'Tente de novo antes de mover ou copiar o POP.');
    setMovendo(true);
  }

  /** Mover: recarrega o POP (código, processo e "Área" mudaram). Copiar: abre a cópia. */
  async function aoMoverOuCopiar({ acao, id: novo }: { acao: 'mover' | 'copiar'; id: string }) {
    setMovendo(false);
    if (acao === 'copiar') { router.push(`/app/pops/${novo}`); return; }
    setPop(await obterPop(id));
  }

  // O print vira uma tela do POP (não da gravação) e entra no passo; o anterior, se era do POP, é apagado.
  async function anexarAoPasso(i: number, k: number, p: Print) {
    const anterior = c.procedimentos[i]?.passos[k];
    const tela = await anexarPrint(id, p.blob, p.largura, p.altura);
    setPop((prev) => prev && {
      ...prev,
      imagens: { ...prev.imagens, [tela.imagem_caminho]: tela.url },
      telas: { ...prev.telas, [tela.id]: { gravacao_id: null, pop_id: id, imagem_url: tela.url, largura: p.largura, altura: p.altura, anotacoes: null } },
    });
    setPasso(i, k, { imagem_caminho: tela.imagem_caminho, imagem_largura: p.largura, imagem_altura: p.altura, marcacao_id: tela.id });
    if (anterior?.marcacao_id && pop!.telas[anterior.marcacao_id]?.pop_id) void excluirTelaDoPop(id, anterior.marcacao_id).catch(() => {});
    setAnexando(null);
  }

  // Uma tela marcada numa gravação do POP vira o print do passo (a tela continua sendo da gravação).
  function usarTelaDaGravacao(i: number, k: number, t: TelaDaGravacao) {
    const anterior = c.procedimentos[i]?.passos[k];
    setPop((prev) => prev && {
      ...prev,
      imagens: { ...prev.imagens, [t.imagem_caminho]: t.imagem_anotada_url ?? t.imagem_url ?? '' },
      telas: { ...prev.telas, [t.id]: { gravacao_id: t.gravacao_id, pop_id: null, imagem_url: t.imagem_url, largura: t.largura, altura: t.altura, anotacoes: t.anotacoes } },
    });
    setPasso(i, k, { imagem_caminho: t.imagem_caminho, imagem_largura: t.largura ?? undefined, imagem_altura: t.altura ?? undefined, marcacao_id: t.id });
    if (anterior?.marcacao_id && pop!.telas[anterior.marcacao_id]?.pop_id) void excluirTelaDoPop(id, anterior.marcacao_id).catch(() => {});
    setAnexando(null);
  }

  // As telas marcadas que ainda não estão nos passos entram num procedimento novo, no fim.
  async function levarTelas(gravacaoId: string) {
    if (timer.current) clearTimeout(timer.current);
    await enviar();
    if (Object.keys(pendente.current).length) return avisar('Não foi possível salvar as alterações.', 'Tente de novo antes de levar as telas.');
    setLevando(gravacaoId);
    try { await adicionarTelasDaGravacao(id, gravacaoId); setPop(await obterPop(id)); } catch { void avisar('Não foi possível levar as telas para o POP.', 'Tente de novo em instantes.'); } finally { setLevando(''); }
  }

  // Pede confirmação antes de tirar o print do passo (decisão 158).
  async function removerImagem(i: number, k: number) {
    const s = c.procedimentos[i].passos[k];
    if (!(await confirmar({ titulo: 'Deseja remover a imagem deste passo?', acao: 'Remover', perigo: true }))) return;
    setPasso(i, k, { imagem_caminho: undefined, imagem_largura: undefined, imagem_altura: undefined, marcacao_id: undefined });
    if (s.marcacao_id && pop!.telas[s.marcacao_id]?.pop_id) void excluirTelaDoPop(id, s.marcacao_id).catch(() => {});
  }

  // Ctrl+V com uma imagem copiada, estando num passo: o print entra nele.
  async function aoColar(e: React.ClipboardEvent) {
    const f = imagemColada(e.nativeEvent);
    const m = campoEmFoco.current?.match(/^passo-(\d+)-(\d+)$/);
    if (!f || !m) return;
    const [i, k] = [Number(m[1]), Number(m[2])];
    const s = c.procedimentos[i]?.passos[k];
    if (!s) return;
    e.preventDefault();
    if (s.imagem_caminho && !(await confirmar({ titulo: 'Substituir o print deste passo?', mensagem: 'O passo já tem um print. Ele será trocado pelo que foi colado.', acao: 'Substituir' }))) return;
    imagemParaPng(f).then((p) => anexarAoPasso(i, k, p)).catch(() => avisar('Não foi possível colar a imagem.', 'Copie o print de novo ou use “Anexar print”.'));
  }

  // Arquivos do POP (decisão 141). O cadastro é salvo na hora; em que etapas o arquivo está faz parte do conteúdo.
  const existentes = new Set(pop.arquivos.map((a) => a.id));
  const arquivosDaEtapa = (i: number) => (c.procedimentos[i].arquivos ?? []).filter((x) => existentes.has(x));
  function aoSalvarArquivo(arquivo: Arquivo, etapas: number[]) {
    setPop((p) => p && { ...p, arquivos: p.arquivos.some((a) => a.id === arquivo.id) ? p.arquivos.map((a) => (a.id === arquivo.id ? arquivo : a)) : [...p.arquivos, arquivo] });
    if (etapasDoArquivo(c.procedimentos, arquivo.id).join() !== etapas.join()) setConteudo({ procedimentos: comArquivoNasEtapas(c.procedimentos, arquivo.id, etapas) });
    setMudouDesdePublicar(true); // o arquivo novo só aparece na página pública depois de publicar
    setJanelaArquivo(null);
  }
  async function excluirArquivoDoPop(a: Arquivo) {
    const etapas = etapasDoArquivo(c.procedimentos, a.id);
    const dasEtapas = etapas.length === 0 ? '' : etapas.length === 1 ? ` Ele sai também da Etapa ${etapas[0] + 1}.` : ` Ele sai também das ${etapas.length} etapas em que está.`;
    const daPagina = pop!.status === 'publicado' ? ' Na página pública, some na hora.' : '';
    if (!(await confirmar({ titulo: `Excluir o arquivo "${a.nome}"?`, mensagem: `O arquivo é apagado e não dá para desfazer.${dasEtapas}${daPagina}`, acao: 'Excluir', perigo: true }))) return;
    try {
      await excluirArquivo(id, a.id);
      setPop((p) => p && { ...p, arquivos: p.arquivos.filter((x) => x.id !== a.id) });
      if (etapas.length) setConteudo({ procedimentos: semArquivo(c.procedimentos, a.id) });
      setMudouDesdePublicar(true);
    } catch (e) {
      void avisar('Não foi possível excluir o arquivo.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    }
  }

  // Publicar guarda a versão atual: a página pública mostra só ela até publicar de novo (decisão 32). Cada publicação
  // é uma versão (decisão 138): antes de publicar, a janela mostra o número que vai sair e, a partir da segunda,
  // pede o tamanho da alteração e o que mudou.
  async function abrirPublicar() {
    if (timer.current) clearTimeout(timer.current);
    await enviar();
    if (Object.keys(pendente.current).length) return avisar('Não foi possível salvar as alterações.', 'Tente de novo antes de publicar.');
    // Identificação, executor, tempo e frequência são obrigatórios para publicar (decisões 228, 229 e 232): leva a
    // pessoa até o primeiro que falta, com a mensagem embaixo de cada um.
    const falta = !pop!.identificacao.trim() ? 'identificacao' : !c.executor.trim() ? 'executor' : !textoDoTempo(c.tempo) ? 'tempo-dias' : !textoDaFrequencia(c.frequencia) ? 'frequencia' : frequenciaInvalida;
    if (falta) {
      setTentouPublicar(true);
      const el = document.getElementById(falta);
      el?.scrollIntoView({ block: 'center' });
      el?.focus();
      return;
    }
    setJanelaDePublicar(true);
  }
  async function publicar(pedido: PedidoDePublicacao) {
    setPublicando(true);
    try {
      const r = await publicarPop(id, pedido);
      setPop((p) => p && { ...p, status: 'publicado', publicado_em: r.publicado_em, versao: r.versao, versoes: r.versoes, alteracoes_nao_publicadas: false });
      setMudouDesdePublicar(false);
      setJanelaDePublicar(false);
    } catch (e) {
      void avisar('Não foi possível publicar o POP.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    } finally {
      setPublicando(false);
    }
  }

  // Chave da página pública (decisão 34): muda na hora; se o servidor recusar, volta como estava.
  async function alternarLink() {
    const ativo = !pop!.link_publico_ativo;
    setAlterandoLink(true);
    setPop((p) => p && { ...p, link_publico_ativo: ativo });
    try {
      await definirLinkPublico(id, ativo);
    } catch (e) {
      setPop((p) => p && { ...p, link_publico_ativo: !ativo });
      void avisar(ativo ? 'Não foi possível colocar a página pública no ar.' : 'Não foi possível tirar a página pública do ar.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    } finally {
      setAlterandoLink(false);
    }
  }

  async function copiarLink() {
    const url = urlPublica(pop!.link_publico);
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      void avisar('Copie o link público do POP', url);
    }
  }

  // Arquivar em vez de excluir (decisão 31): só o POP arquivado pode ser excluído, com as gravações dele.
  async function arquivar() {
    if (timer.current) clearTimeout(timer.current);
    await enviar();
    if (!(await confirmar({ titulo: `Arquivar o POP "${pop!.nome}"?`, mensagem: `O POP some das listas e não pode ser editado. Nada é apagado: dá para restaurar depois.${citadoEm}`, acao: 'Arquivar' }))) return;
    setOcupado(true);
    try { await arquivarPop(id); setPop(await obterPop(id)); } catch { void avisar('Não foi possível arquivar o POP.', 'Tente de novo em instantes.'); } finally { setOcupado(false); }
  }

  async function restaurar() {
    setOcupado(true);
    try { await restaurarPop(id); setPop(await obterPop(id)); } catch { void avisar('Não foi possível restaurar o POP.', 'Tente de novo em instantes.'); } finally { setOcupado(false); }
  }

  async function excluirDefinitivo() {
    if (!(await confirmar({ titulo: `Excluir definitivamente o POP "${pop!.nome}"?`, mensagem: `Apaga o POP com as gravações dele. Essa ação não pode ser desfeita.${citadoEm ? `${citadoEm} As referências passam a apontar para um documento excluído.` : ''}`, acao: 'Excluir', perigo: true }))) return;
    setOcupado(true);
    try {
      await excluirPop(id);
      router.push(pop!.processo_id ? `/app/processos/${pop!.processo_id}` : '/app/pops');
    } catch (e) {
      setOcupado(false);
      void avisar('Não foi possível excluir o POP.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
    }
  }

  function vincularProcesso(processoId: string) {
    const pr = processos?.find((x) => x.id === processoId);
    if (!pr) return;
    alterar({ processo_id: pr.id });
    setPop((p) => p && { ...p, processo: { id: pr.id, nome: pr.nome, arquivado_em: null, fora_da_biblioteca_em: pr.fora_da_biblioteca_em, area: pr.area } });
  }

  const onde = pop.processo;
  const documento = { tipo: 'pop' as const, id };
  // Uma referência acabou de entrar no texto: o chip já mostra o nome; a situação vem do servidor na próxima carga.
  function registrarReferencia(r: ResultadoBusca) {
    const k = `${r.tipo}:${r.id}`;
    setPop((p) => p && !p.referencias[k] ? { ...p, referencias: { ...p.referencias, [k]: { tipo: r.tipo, id: r.id, nome: r.nome, identificacao: r.identificacao, codigo: r.codigo, rotulo: r.rotulo, situacao: r.situacao, publico: r.situacao === 'ok', url_app: `/app/${r.tipo === 'pop' ? 'pops' : 'processos'}/${r.id}`, url_publica: null } } } : p);
  }
  const citadoEm = pop.referenciado_em.length ? ` Atenção: este POP é referenciado em ${pop.referenciado_em.length} ${pop.referenciado_em.length === 1 ? 'documento' : 'documentos'}.` : '';

  const textoStatus = { salvo: 'Tudo salvo', alterado: 'Alterações não salvas', salvando: 'Salvando…', erro: 'Erro ao salvar. Tentando de novo ao editar.' }[status];

  const arquivado = popArquivado(pop);
  const semEdicao = arquivado || !podeEditar; // decisão 178: quem só vê não edita (o servidor também recusa)
  // Marcar passos só serve para levá-los a outra etapa: precisa de duas etapas ou mais (decisão 239).
  const podeMarcar = !semEdicao && c.procedimentos.length > 1;
  const estaMarcado = (s: Passo) => podeMarcar && marcados.has(chaveDe(s));
  const quantosMarcados = c.procedimentos.reduce((n, p) => n + p.passos.filter(estaMarcado).length, 0);
  const destinosDosMarcados = c.procedimentos.map((p, j) => ({ indice: j, nome: p.nome }))
    .filter((x) => c.procedimentos.some((p, j) => j !== x.indice && p.passos.some(estaMarcado)));
  const publicado = pop.status === 'publicado';
  const naoPublicadas = publicado && (pop.alteracoes_nao_publicadas || mudouDesdePublicar);
  const versaoAtual = pop.versoes[0]?.versao ?? null; // a versão publicada hoje; nula: nunca publicado com versão
  const publicada = publicado ? { versao: versaoAtual, publicadoEm: pop.publicado_em } : null; // o que os cartões da Biblioteca e da página pública mostram
  const temCartaoDaBiblioteca = pop.fora_da_biblioteca_em !== undefined && !!pop.processo; // sem a migração 0052, ou sem processo, não há o que ligar
  const faltaId = tentouPublicar && !pop.identificacao.trim();
  const faltaExecutor = tentouPublicar && !c.executor.trim();
  const precisamDeAtencao = pop.arquivos.filter((a) => a.situacao !== 'vigente').length;
  const avisoDeArquivos = `${precisamDeAtencao} ${precisamDeAtencao === 1 ? 'arquivo expirado ou perto de vencer' : 'arquivos expirados ou perto de vencer'}`;
  const gereAcessos = acesso.ativo && acesso.pode('acessos');
  const moveOuCopia = !arquivado && acesso.mover; // Gestor ou dono do POP (decisão 230)
  // "Nesta página" (decisão 80): o índice das seções, com a marca de preenchido.
  const totalPassos = c.procedimentos.reduce((n, p) => n + p.passos.length, 0);
  const passosEscritos = c.procedimentos.reduce((n, p) => n + p.passos.filter((x) => textoPuro(x.texto) || x.imagem_caminho).length, 0);
  const indice: { alvo: string; nome: string; feito: boolean; conta?: string }[] = [
    { alvo: 'pos-cabecalho', nome: 'Identificação', feito: !!pop.identificacao.trim() },
    ...(semEdicao && !c.tempo && !c.frequencia ? [] : [{ alvo: 'pos-tempo', nome: 'Tempo e frequência', feito: !frequenciaInvalida && !!textoDoTempo(c.tempo) && !!textoDaFrequencia(c.frequencia) }]),
    { alvo: 'pos-objetivo', nome: 'Objetivo', feito: !!textoPuro(c.objetivo) },
    { alvo: 'pos-envolvidos', nome: 'Envolvidos', feito: c.envolvidos.some((e) => e.area.trim() || e.cargo.trim()), conta: c.envolvidos.length ? String(c.envolvidos.length) : undefined },
    { alvo: 'pos-procedimentos', nome: 'Procedimentos', feito: passosEscritos > 0, conta: `${c.procedimentos.length} ${c.procedimentos.length === 1 ? 'etapa' : 'etapas'}` },
  ];

  return (
    <ReferenciasContext.Provider value={pop.referencias}>
    <div className="page fundo-pop pagina-pop" onFocusCapture={aoFocar} onPaste={aoColar}>
      {/* Voltar um nível (para o processo, na aba POPs) e o caminho até o POP. */}
      <div className="topo-voltar">
      <BotaoVoltar destino={pop.processo_id ? `/app/processos/${pop.processo_id}#pops` : '/app/pops'} rotulo={pop.processo_id ? 'o processo' : 'a lista de POPs'}
        antes={async () => { if (timer.current) clearTimeout(timer.current); await enviar(); }} />
      <Trilha niveis={[
        ...(onde?.area?.organizacao ? [{ tipo: 'organizacao' as const, nome: onde.area.organizacao.nome, href: `/app/organizacoes/${onde.area.organizacao.id}` }] : []),
        ...(onde?.area ? [{ tipo: 'area' as const, nome: onde.area.nome, href: `/app/areas/${onde.area.id}` }] : []),
        onde
          ? { tipo: 'processo' as const, nome: onde.nome, href: `/app/processos/${onde.id}#pops` }
          : { tipo: 'processo' as const, nome: 'Sem processo', conteudo: (
            <select value="" onChange={(e) => vincularProcesso(e.target.value)} aria-label="Vincular a um processo" disabled={processos === null}>
              <option value="">Sem processo · vincular…</option>
              {(processos ?? []).map((pr) => <option key={pr.id} value={pr.id}>{[pr.area?.organizacao?.nome, pr.area?.nome, pr.nome].filter(Boolean).join(' · ')}</option>)}
            </select>
          ) },
        { tipo: 'pop', nome: pop.identificacao || pop.nome },
      ]} />
      </div>

      <div className="page-head proc-cabecalho">
        <div className="proc-titulo">
          <input className="titulo-editavel" value={pop.nome} onChange={(e) => alterar({ nome: e.target.value })} aria-label="Nome do procedimento" readOnly={semEdicao} />
          {/* Os selos e os botões ficam na mesma linha, embaixo do título, que ocupa a largura toda (decisão 149). */}
          <div className="cab-linha">
          <p className="status-linha">
            <SeloDocumento tipo="pop" />
            <SeloStatus status={pop.status} fora={popForaDaBiblioteca(pop)} />
            {versaoAtual && <button type="button" className="chip-versao" onClick={() => irParaAba('versoes')} title="Versão publicada. Clique para ver todas as versões">v{versaoAtual}</button>}
            {naoPublicadas && !arquivado && <span className="chip-nao-publicado" title="A página pública mostra a versão publicada; publique de novo para atualizá-la">Alterações não publicadas</span>}
            {semEdicao && !arquivado && acesso.carregado && <span className="chip-leitura"><Icone nome="cadeado" tamanho={14} />Somente leitura</span>}
            {!semEdicao && (
              <span className={`salvo-auto ${status === 'salvo' ? 'ok' : status === 'erro' ? 'erro' : ''}`} role="status">
                {status === 'salvo' && <Icone nome="check" tamanho={15} />}{textoStatus}
              </span>
            )}
          </p>
            {/* As ações do POP (decisão 194, o mesmo da tela do processo, decisão 192): na linha dos selos, à direita. À vista,
                Ver prévia, Publicar e o PDF; Acessos, Mover ou copiar e Arquivar no menu de três pontos. */}
            <div className="actions proc-acoes">
              {!arquivado && <button className="btn" onClick={() => void verPrevia()} title="Veja como o POP vai ficar ao ser publicado"><Icone nome="olho" tamanho={16} />Ver prévia</button>}
              {!arquivado && acesso.pode('publicar') && (!publicado || naoPublicadas) && (
                <button className="btn btn-primary" onClick={abrirPublicar} disabled={publicando}
                  title={versaoAtual ? 'Publica uma versão nova: você diz o tamanho da alteração e o que mudou' : 'Publica o POP como versão 1.0.0: a página pública passa a mostrar esta versão'}>
                  <Icone nome="enviar" tamanho={16} />{publicando ? 'Publicando…' : publicado ? 'Publicar alterações' : 'Publicar'}
                </button>
              )}
              <button type="button" className="btn btn-icon" onClick={() => void baixarPdf()} aria-label="Baixar PDF" title="Baixar PDF"><Icone nome="baixar" tamanho={18} /></button>
              {(gereAcessos || moveOuCopia || !semEdicao) && (
                <div className="menu">
                  <button type="button" className="btn btn-icon" aria-label="Mais ações" title="Mais ações" aria-haspopup="true" aria-expanded={maisAcoes}
                    onClick={() => setMaisAcoes((x) => !x)} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMaisAcoes(false); }}><Icone nome="mais-acoes" tamanho={20} traco={3} /></button>
                  {maisAcoes && (
                    <div className="menu-list menu-com-icones" role="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMaisAcoes(false); }}>
                      {gereAcessos && <button type="button" role="menuitem" onClick={() => { setMaisAcoes(false); setVendoAcessos(true); }}><Icone nome="escudo" tamanho={18} />Acessos</button>}
                      {moveOuCopia && <button type="button" role="menuitem" onClick={() => { setMaisAcoes(false); void abrirMover(); }}><Icone nome="copiar" tamanho={18} />Mover ou copiar</button>}
                      {!semEdicao && <>{(gereAcessos || moveOuCopia) && <span className="menu-sep" role="separator" />}<button type="button" role="menuitem" className="menu-perigo" onClick={() => { setMaisAcoes(false); void arquivar(); }} disabled={ocupado}><Icone nome="arquivar" tamanho={18} />Arquivar</button></>}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {vendoAcessos && <DialogoDeAcessos recurso="pop" id={pop.id} nome={pop.nome} aoFechar={() => setVendoAcessos(false)} />}
      {pop.arquivado_em && <FaixaArquivado tipo="POP" desde={pop.arquivado_em} aoRestaurar={podeEditar ? restaurar : undefined} aoExcluir={acesso.pode('organizar') ? excluirDefinitivo : undefined} ocupado={ocupado} />}
      {!pop.arquivado_em && pop.processo?.arquivado_em && (
        <div className="aviso arquivado" role="status">
          <Icone nome="arquivar" tamanho={18} />
          <span><b>O processo deste POP está arquivado.</b> Para editar, restaure o processo <Link href={`/app/processos/${pop.processo.id}`}>{pop.processo.nome}</Link>.</span>
        </div>
      )}

      <div className="abas" role="tablist" aria-label="Partes do POP">
        {/* Ícone discreto e o nome, sem contagem (decisão 194, como no processo, decisão 193). O ponto laranja avisa
            de arquivo vencido ou perto de vencer. */}
        <button type="button" role="tab" id="aba-conteudo" aria-controls="painel-conteudo" aria-selected={aba === 'conteudo'} onClick={() => irParaAba('conteudo')}><Icone nome="pop" tamanho={17} traco={1.6} />Conteúdo</button>
        <button type="button" role="tab" id="aba-gravacoes" aria-controls="painel-gravacoes" aria-selected={aba === 'gravacoes'} onClick={() => irParaAba('gravacoes')}><Icone nome="tela" tamanho={17} traco={1.6} />Gravações</button>
        <button type="button" role="tab" id="aba-arquivos" aria-controls="painel-arquivos" aria-selected={aba === 'arquivos'} onClick={() => irParaAba('arquivos')}>
          <Icone nome="clipe" tamanho={17} traco={1.6} />Arquivos
          {precisamDeAtencao > 0 && <i className="aba-sinal sinal-atencao" role="img" aria-label={avisoDeArquivos} title={avisoDeArquivos} />}
        </button>
        <button type="button" role="tab" id="aba-versoes" aria-controls="painel-versoes" aria-selected={aba === 'versoes'} onClick={() => irParaAba('versoes')}><Icone nome="versoes" tamanho={17} traco={1.6} />Versões</button>
      </div>

      <div className="proc-grade pop-grade" role="tabpanel" id="painel-conteudo" aria-labelledby="aba-conteudo" hidden={aba !== 'conteudo'}>
      {/* Arquivado: tudo fica visível, mas nada responde (inert) nem é salvo. */}
      {/* Quem só vê não edita: cada parte fica inerte, menos os comentários dos passos (decisão 210), que são de quem valida. */}
      <div className={`pop-conteudo${arquivado ? ' bloqueado' : ''}`}>
      <section inert={semEdicao} className="cartao pop-sec" id="pos-cabecalho" data-pos="cabecalho">
        <div className="sec-cabeca">
          <h2>Identificação</h2>
          <p>Dados de controle que vão no cabeçalho do PDF. Os campos com <span className="obrigatorio">*</span> são obrigatórios para publicar.</p>
        </div>
        {/* Duas linhas na mesma grade: o que a pessoa preenche em cima, o que vem pronto embaixo, nas mesmas colunas. */}
        <div className="pop-identificacao">
          <label className="field">
            <span>Identificação do POP <span className="obrigatorio" aria-hidden="true">*</span></span>
            <input id="identificacao" className="mono" value={pop.identificacao} required aria-required="true" aria-invalid={faltaId} aria-describedby={faltaId ? 'identificacao-erro' : undefined}
              onChange={(e) => alterar({ identificacao: e.target.value.toUpperCase() })} placeholder="Sigla da área + número (XXXX-001)" />
            {faltaId && <span className="campo-erro" id="identificacao-erro" role="alert">Preencha a identificação para publicar o POP.</span>}
          </label>
          <label className="field">
            <span>Executor do Procedimento <span className="obrigatorio" aria-hidden="true">*</span></span>
            <input id="executor" value={c.executor} required aria-required="true" aria-invalid={faltaExecutor} aria-describedby={faltaExecutor ? 'executor-erro' : undefined}
              onChange={(e) => setConteudo({ executor: e.target.value })} placeholder="Cargo de quem executa" />
            {faltaExecutor && <span className="campo-erro" id="executor-erro" role="alert">Preencha o executor para publicar o POP.</span>}
          </label>
          {/* Preenchidos pelo INCFlow: não se digitam. */}
          <div className="campo-fixo">
            <span className="campo-fixo-rotulo"><Icone nome="cadeado" tamanho={13} />Código do POP<span className="sr-only"> (preenchido automaticamente)</span></span>
            <span className="campo-fixo-valor mono">{pop.codigo}</span>
          </div>
          <div className="campo-fixo">
            <span className="campo-fixo-rotulo"><Icone nome="cadeado" tamanho={13} />Criado em<span className="sr-only"> (preenchido automaticamente)</span></span>
            <span className="campo-fixo-valor">{new Date(pop.criado_em).toLocaleDateString('pt-BR')}</span>
          </div>
        </div>
      </section>

      {/* Tempo e frequência (decisões 212 e 298): a estimativa de quem executa, abaixo da Identificação. */}
      {semEdicao ? <TempoEFrequenciaLeitura tempo={c.tempo} frequencia={c.frequencia} />
        : <TempoEFrequencia tempo={c.tempo} frequencia={c.frequencia} faltaTempo={tentouPublicar && !textoDoTempo(c.tempo)} faltaFrequencia={tentouPublicar && !textoDaFrequencia(c.frequencia)} aoMudar={(novo) => setConteudo(novo)} aoInvalidar={setFrequenciaInvalida} />}

      <section inert={semEdicao} className="cartao pop-sec" id="pos-objetivo" data-pos="objetivo">
        <div className="sec-titulo">
          <div className="sec-cabeca">
            <h2>Objetivo</h2>
            <p>Para que serve este procedimento operacional padrão.</p>
          </div>
          <MelhorarComIa variante="botao" rotulo="Objetivo do POP" vazio={!textoPuro(c.objetivo)}
            pedido={() => ({ campo: 'objetivo', texto: c.objetivo, pop: pop.nome, pop_id: pop.id, processo_id: pop.processo_id ?? undefined })} aoAplicar={(v) => setConteudo({ objetivo: v })} />
        </div>
        <TextoRico valor={c.objetivo} aoMudar={(v) => setConteudo({ objetivo: v })} rotulo="Objetivo do POP" linhas={3} placeholder="Para que serve este procedimento e qual resultado ele garante." documento={documento} aoReferenciar={registrarReferencia} />
      </section>

      <section inert={semEdicao} className="cartao pop-sec" id="pos-envolvidos" data-pos="envolvidos">
        <h2 className="titulo-com-conta">Envolvidos{c.envolvidos.length > 0 && <small>{c.envolvidos.length} {c.envolvidos.length === 1 ? 'área e cargo' : 'áreas e cargos'}</small>}</h2>
        {c.envolvidos.length > 0 && <div className="linha-par linha-par-cab" aria-hidden="true"><span /><span>Área</span><span>Cargo</span><span /></div>}
        {c.envolvidos.map((e, i) => (
          <div key={i} className="linha-par">
            <span className="num">{i + 1}</span>
            <input value={e.area} onChange={(ev) => setConteudo({ envolvidos: c.envolvidos.map((x, j) => (j === i ? { ...x, area: ev.target.value } : x)) })} placeholder="Área" aria-label="Área" />
            <input value={e.cargo} onChange={(ev) => setConteudo({ envolvidos: c.envolvidos.map((x, j) => (j === i ? { ...x, cargo: ev.target.value } : x)) })} placeholder="Cargo" aria-label="Cargo" />
            <button className="btn btn-ghost btn-icon btn-lixo" aria-label="Remover" title="Remover" onClick={() => setConteudo({ envolvidos: c.envolvidos.filter((_, j) => j !== i) })}><Icone nome="lixo" tamanho={16} /></button>
          </div>
        ))}
        <button className="btn btn-tracejado" onClick={() => setConteudo({ envolvidos: [...c.envolvidos, { area: '', cargo: '' }] })}><Icone nome="mais" tamanho={16} />Adicionar envolvido</button>
      </section>

      <section className={`cartao pop-sec${quantosMarcados ? ' com-marca' : ''}`} id="pos-procedimentos">
        <div className="sec-titulo">
          <div className="sec-cabeca">
            <h2>Procedimentos</h2>
            <p>Etapas e passos, na ordem em que acontecem.</p>
          </div>
          <span className="sec-conta">{c.procedimentos.length} {c.procedimentos.length === 1 ? 'etapa' : 'etapas'} · {totalPassos} {totalPassos === 1 ? 'passo' : 'passos'}</span>
        </div>
        {c.procedimentos.map((p, i) => (
          <div key={i} className={`etapa ${destaque === `proc-${i}` ? 'retomado' : ''}`} id={`pos-proc-${i}`} data-pos={`proc-${i}`}>
            {/* A etapa abre com uma faixa escura, como no documento publicado (decisão 140): não se confunde com os passos. */}
            <div className="etapa-topo" inert={semEdicao}>
              <span className="etapa-rotulo">Etapa {i + 1}</span>
              <input className="proc-nome" value={p.nome} onChange={(e) => setProc(i, { nome: e.target.value })} placeholder="Nome da etapa" aria-label={`Nome da etapa ${i + 1}`} />
              <span className="etapa-conta">{p.passos.length} {p.passos.length === 1 ? 'passo' : 'passos'}</span>
              <OrdemDaEtapaComIa etapa={p.nome} numeroEtapa={i + 1} pop={pop.nome} popId={pop.id} processoId={pop.processo_id ?? undefined} passos={p.passos} aoAplicar={(ordem) => aplicarOrdemDosPassos(i, ordem)}
                aoOcultar={(textos) => setProc(i, { passos: p.passos.map((s, k) => (textos[k] !== undefined && textos[k] !== s.texto ? herdarChave(s, { ...s, texto: textos[k] }) : s)) })} />
              <button className="btn btn-ghost btn-icon" aria-label="Subir etapa" title="Subir etapa" disabled={i === 0} onClick={() => setConteudo({ procedimentos: mover(c.procedimentos, i, i - 1) })}><Icone nome="seta-cima" tamanho={16} /></button>
              <button className="btn btn-ghost btn-icon" aria-label="Descer etapa" title="Descer etapa" disabled={i === c.procedimentos.length - 1} onClick={() => setConteudo({ procedimentos: mover(c.procedimentos, i, i + 1) })}><Icone nome="seta-para-baixo" tamanho={16} /></button>
              <button className="btn btn-ghost btn-icon btn-lixo" aria-label="Excluir etapa" title="Excluir etapa" onClick={async () => (await confirmar({ titulo: 'Excluir esta etapa?', mensagem: 'Os passos dela também saem do POP.', acao: 'Excluir', perigo: true })) && setConteudo({ procedimentos: c.procedimentos.filter((_, j) => j !== i) })}><Icone nome="lixo" tamanho={16} /></button>
            </div>
            <div className="so-conteudo" inert={semEdicao}>
            <ArquivosDaEtapa etapa={`Etapa ${i + 1}`} arquivos={pop.arquivos} ids={arquivosDaEtapa(i)} aoVer={(a) => setVendo(a.id)}
              aoMudar={(ids) => { const { arquivos: _a, ...resto } = p; setConteudo({ procedimentos: c.procedimentos.map((q, j) => (j === i ? (ids.length ? { ...resto, arquivos: ids } : resto) : q)) }); }}
              aoAnexarNovo={() => setJanelaArquivo({ etapas: [i] })} />
            </div>
            <div className="etapa-corpo">
            {p.passos.map((s, k) => (
              <div key={k} className={`passo ${destaque === `passo-${i}-${k}` ? 'retomado' : ''}${estaMarcado(s) ? ' marcado' : ''}`} id={`pos-passo-${i}-${k}`} data-pos={`passo-${i}-${k}`}>
                <div className="passo-topo" inert={semEdicao}>
                  <span className="passo-rotulo">
                  {podeMarcar && (
                    <input type="checkbox" className="passo-marca" checked={estaMarcado(s)}
                      aria-label={`Marcar o passo ${i + 1}.${k + 1} para mover junto com outros`}
                      title="Marcar para mover junto com outros passos (Shift+clique marca um intervalo)"
                      onClick={(e) => { comShift.current = e.shiftKey; }} onChange={() => alternarMarca(i, k)} />
                  )}Passo {i + 1}.<PosicaoPasso numero={k + 1} total={p.passos.length} aoMover={(n) => moverPassoParaPosicao(i, k, n - 1)} /></span>
                  <div className="passo-acoes">
                    <MelhorarComIa rotulo={`Passo ${i + 1}.${k + 1}`} vazio={!textoPuro(s.texto)} aoAplicar={(v) => setPasso(i, k, { texto: v })}
                      pedido={() => ({ campo: 'passo', texto: s.texto, processo_id: pop.processo_id ?? undefined, pop_id: pop.id, etapa: i, pop: pop.nome, procedimento: p.nome, numero: k + 1, anterior: p.passos[k - 1]?.texto, seguinte: p.passos[k + 1]?.texto })} />
                    <button className="btn btn-ghost btn-icon" aria-label="Subir passo" title="Subir passo" disabled={k === 0} onClick={() => setProc(i, { passos: mover(p.passos, k, k - 1) })}><Icone nome="seta-cima" tamanho={16} /></button>
                    <button className="btn btn-ghost btn-icon" aria-label="Descer passo" title="Descer passo" disabled={k === p.passos.length - 1} onClick={() => setProc(i, { passos: mover(p.passos, k, k + 1) })}><Icone nome="seta-para-baixo" tamanho={16} /></button>
                    {c.procedimentos.length > 1 && (
                      <select aria-label="Mover para outra etapa" value="" onChange={(e) => e.target.value !== '' && moverPassoPara(i, k, Number(e.target.value))}>
                        <option value="">Mover para…</option>
                        {c.procedimentos.map((q, j) => j !== i && <option key={j} value={j}>Etapa {j + 1}{q.nome ? `: ${q.nome}` : ''}</option>)}
                      </select>
                    )}
                    <button className="btn btn-ghost btn-icon btn-lixo" aria-label="Excluir passo" title="Excluir passo" onClick={() => setProc(i, { passos: p.passos.filter((_, j) => j !== k) })}><Icone nome="lixo" tamanho={16} /></button>
                  </div>
                </div>
                <div className="passo-corpo" inert={semEdicao}>
                  <TextoRico valor={s.texto} aoMudar={(v) => setPasso(i, k, { texto: v })} rotulo={`Passo ${i + 1}.${k + 1}`} placeholder="Descreva o passo: o que fazer e onde clicar." documento={documento} aoReferenciar={registrarReferencia} />
                  {s.imagem_caminho ? (
                    <div className="passo-img">
                      {pop.imagens[s.imagem_caminho] ? <img src={pop.imagens[s.imagem_caminho]} alt={`Tela do passo ${i + 1}.${k + 1}`} /> : <span className="notice">Imagem da gravação</span>}
                      <span className="passo-img-acoes">
                        {s.marcacao_id && pop.telas?.[s.marcacao_id]?.imagem_url && (
                          <button className="btn" onClick={() => setMarcando({ marcacaoId: s.marcacao_id!, caminho: s.imagem_caminho!, titulo: `Passo ${i + 1}.${k + 1}` })}>
                            <Icone nome="marcar" tamanho={15} />Marcar tela
                          </button>
                        )}
                        <button className="btn btn-ghost" onClick={() => setAnexando({ i, k })} title="Captura, cola ou escolhe outro print para este passo"><Icone nome="camera" tamanho={15} />Trocar print</button>
                        <button className="btn btn-ghost btn-excluir" onClick={() => void removerImagem(i, k)}><Icone nome="lixo" tamanho={15} />Remover imagem</button>
                      </span>
                    </div>
                  ) : (
                    <span className="passo-img-acoes sem-imagem">
                      <button className="btn btn-ghost" onClick={() => setAnexando({ i, k })} title="Captura a janela do sistema, cola um print ou escolhe um arquivo"><Icone nome="camera" tamanho={15} />Anexar print</button>
                    </span>
                  )}
                </div>
                {comentarios?.disponivel && !arquivado && (
                  <ComentariosDoPasso rotulo={`Passo ${i + 1}.${k + 1}`} comentarios={comentariosDoPasso(s.id)} podeComentar={comentarios.pode_comentar} podeDarCiencia={comentarios.pode_dar_ciencia} destaque={comentarioEmDestaque}
                    aoComentar={(texto) => comentarNoPasso(i, k, texto)}
                    aoEditar={async (cid, texto) => trocarComentario(await editarComentario(id, cid, texto))}
                    aoEntender={async (cid) => trocarComentario(await marcarEntendido(id, cid))} />
                )}
              </div>
            ))}
            {/* Botão amarelo, em destaque (decisão 144). O print entra pelo "Anexar print" de cada passo. */}
            <button type="button" inert={semEdicao} className="btn btn-adicionar-passo" onClick={() => setProc(i, { passos: [...p.passos, { texto: '' }] })}><Icone nome="mais" tamanho={16} />Adicionar passo</button>
            </div>
          </div>
        ))}
        <button inert={semEdicao} className="btn btn-adicionar-proc" onClick={() => setConteudo({ procedimentos: [...c.procedimentos, { nome: '', passos: [{ texto: '' }] }] })}><Icone nome="mais" tamanho={16} />Adicionar etapa</button>
      </section>

      {pop.referenciado_em.length > 0 && (
        <section inert={semEdicao} className="cartao pop-sec" id="pos-referenciado" aria-labelledby="titulo-referenciado">
          <h2 id="titulo-referenciado">Referenciado em</h2>
          <ReferenciadoEm itens={pop.referenciado_em} href={(x) => x.url_app || null} aviso="Estes documentos citam este POP. Na página pública deles, a referência leva à página pública deste POP." />
        </section>
      )}

      </div>

      <LateralQueAcompanha className="proc-coluna pop-lateral" rotulo={`Responsável, ${temCartaoDaBiblioteca ? 'Biblioteca, ' : ''}página pública e índice`}>
        <ResponsavelDoPop popId={pop.id} publicadoEm={pop.publicado_em} arquivado={arquivado} />
        {/* Sem versão guardada, mesmo marcado como publicado (de antes da decisão 32), o POP não está na Biblioteca. */}
        {temCartaoDaBiblioteca && pop.processo && (
          <CartaoDaBiblioteca tipo="pop" id={pop.id} estado={arquivado ? 'arquivado' : !versaoAtual ? 'rascunho' : pop.processo.fora_da_biblioteca_em ? 'fora-pelo-processo' : pop.fora_da_biblioteca_em ? 'fora' : 'dentro'}
            publicada={versaoAtual ? publicada : null} podeMudar={acesso.pode('publicar')} aoMudar={(dentro) => setPop((p) => p && { ...p, fora_da_biblioteca_em: dentro ? null : new Date().toISOString() })} />
        )}
        <PaginaPublica tipo="pop" estado={arquivado ? 'arquivado' : !publicado ? 'rascunho' : pop.link_publico_ativo ? 'online' : 'offline'} url={`/p/${pop.link_publico}`} publicada={publicada}
          alterando={alterandoLink || !acesso.pode('publicar')} copiado={copiado} aoAlternar={alternarLink} aoCopiar={copiarLink} />

        <nav className="cartao cartao-lateral" aria-labelledby="titulo-nesta-pagina">
          <h3 id="titulo-nesta-pagina">Nesta página</h3>
          <ul className="nesta-pagina">
            {indice.map((x) => (
              <li key={x.alvo}>
                <button type="button" onClick={() => document.getElementById(x.alvo)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                  <span className={`indice-marca${x.feito ? ' feito' : ''}`} title={x.feito ? 'Preenchido' : 'Ainda vazio'}>{x.feito && <Icone nome="check" tamanho={13} />}</span>
                  <span className="indice-nome">{x.nome}</span>
                  {x.conta && <small>{x.conta}</small>}
                </button>
                {/* As etapas, para ir direto a cada uma; a que está na tela fica marcada. */}
                {x.alvo === 'pos-procedimentos' && c.procedimentos.length > 0 && (
                  <ul className="indice-etapas" aria-label="Etapas">
                    {c.procedimentos.map((p, i) => (
                      <li key={i}>
                        <button type="button" onClick={() => irParaEtapa(i)} aria-current={etapaAtual === i ? 'location' : undefined} title={p.nome.trim() || undefined}>
                          <span className="indice-etapa-num">Etapa {i + 1}</span>
                          <span className={`indice-etapa-nome${p.nome.trim() ? '' : ' sem-nome'}`}>{p.nome.trim() || 'Sem nome'}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </LateralQueAcompanha>

      <BarraDeSelecao quantos={quantosMarcados} etapas={destinosDosMarcados} aoMover={moverMarcados} aoLimpar={limparMarcados}
        movidos={movidos} aoVer={(j) => { setMovidos(null); irParaEtapa(j); }} />
      </div>

      {/* Gravações (decisões 87 e 137): as gravações de tela deste POP, que dão os prints dos passos. O fluxograma é do
          processo e fica só na página do processo. */}
      <div className="pop-conteudo pop-recursos" role="tabpanel" id="painel-gravacoes" aria-labelledby="aba-gravacoes" hidden={aba !== 'gravacoes'}>
        <section className="cartao pop-sec" id="pos-gravacoes" data-pos="gravacoes" inert={semEdicao}>
          <div className="sec-titulo">
            <div className="sec-cabeca">
              <h2 className="titulo-com-conta">Gravações de tela{pop.gravacoes.length > 0 && <small>{pop.gravacoes.length}</small>}</h2>
              <p>Grave a execução no sistema e marque as telas importantes: elas viram os prints dos passos.</p>
            </div>
            <Link href={`/app/gravacoes/nova?pop=${id}`} className="btn"><span className="rec-dot" />Gravar tela</Link>
          </div>
          {pop.gravacoes.length === 0
            ? <p className="recursos-vazio">Nenhuma gravação ainda. Clique em “Gravar tela”, faça o passo a passo no sistema narrando o que faz e inclua as telas importantes.</p>
            : (
              <ul className="gravacoes-lista">
                {pop.gravacoes.map((g) => (
                  <li key={g.id}>
                    <div className="gravacao-linha">
                      <span className="gravacao-icone"><Icone nome="play" tamanho={14} /></span>
                      <Link href={`/app/gravacoes/${g.id}`} className="gravacao-texto">
                        <strong>{g.nome}</strong>
                        <small>{g.duracao_ms ? formatarTempo(g.duracao_ms) : '--:--'} · {g.total_marcacoes} {g.total_marcacoes === 1 ? 'tela marcada' : 'telas marcadas'}{EM_ABERTO.includes(g.status) ? ` · ${ROTULO_STATUS[g.status].toLowerCase()}` : ''}</small>
                      </Link>
                      {g.telas_novas > 0 && (
                        <button type="button" className="btn" onClick={() => void levarTelas(g.id)} disabled={levando === g.id} title="As telas marcadas que ainda não estão nos passos entram numa etapa nova, no fim">
                          <Icone nome="pop" tamanho={16} />{levando === g.id ? 'Levando…' : `Levar ${g.telas_novas} ${g.telas_novas === 1 ? 'tela' : 'telas'} para os passos`}
                        </button>
                      )}
                      {EM_ABERTO.includes(g.status) && <Link href={`/app/gravacoes/nova?continuar=${g.id}`} className="btn"><span className="rec-dot" />Continuar</Link>}
                      <Link href={`/app/gravacoes/${g.id}`} className="btn">Abrir</Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>

      {/* Arquivos (decisão 141): documentos, imagens e vídeos do POP, com validade. */}
      <div className="pop-conteudo pop-recursos" role="tabpanel" id="painel-arquivos" aria-labelledby="aba-arquivos" hidden={aba !== 'arquivos'}>
        <ArquivosDoPop arquivos={pop.arquivos} procedimentos={c.procedimentos} bloqueado={semEdicao} aoAnexar={() => setJanelaArquivo({ etapas: [] })} aoVer={(a) => setVendo(a.id)}
          aoEditar={(a) => setJanelaArquivo({ arquivo: a, etapas: etapasDoArquivo(c.procedimentos, a.id) })} aoExcluir={(a) => void excluirArquivoDoPop(a)} />
      </div>

      {/* Versões (decisão 138): o histórico das publicações, que antes era digitado à mão no fim do conteúdo. */}
      <div className="pop-conteudo pop-recursos" role="tabpanel" id="painel-versoes" aria-labelledby="aba-versoes" hidden={aba !== 'versoes'}>
        <VersoesPublicadas documento="pop" versoes={pop.versoes} ver={(v) => `/app/pops/${pop.id}/versoes/${v}`} pdf={(v) => urlPdfDaVersao(pop.id, v)} />
      </div>

      {janelaArquivo && <JanelaDoArquivo popId={id} etapas={c.procedimentos} arquivo={janelaArquivo.arquivo} etapasIniciais={janelaArquivo.etapas} aoSalvar={aoSalvarArquivo} aoFechar={() => setJanelaArquivo(null)} />}
      {vendo && <VisualizadorDeArquivo arquivos={pop.arquivos.filter((a) => a.situacao !== 'expirado')} inicial={vendo} abrir={(arquivoId) => abrirArquivo(id, arquivoId)} aoFechar={() => setVendo(null)} />}

      {janelaDePublicar && <PublicarVersao documento="pop" atual={versaoAtual} publicando={publicando} aoPublicar={(pedido) => void publicar(pedido)} aoFechar={() => setJanelaDePublicar(false)} />}

      {marcando && pop.telas[marcando.marcacaoId]?.imagem_url && (() => {
        const t = pop.telas[marcando.marcacaoId];
        return (
          <EditorMarcacao
            imagemUrl={t.imagem_url!}
            anotacoes={t.anotacoes}
            titulo={marcando.titulo}
            aoFechar={() => setMarcando(null)}
            aoSalvar={async (r) => {
              const url = await salvarMarcacaoDesenhada(donoDe(t), marcando.marcacaoId, r);
              setPop((p) => p && {
                ...p,
                imagens: { ...p.imagens, [marcando.caminho]: url ?? t.imagem_url! },
                telas: { ...p.telas, [marcando.marcacaoId]: { ...t, anotacoes: r?.anotacoes ?? null } },
              });
              setMudouDesdePublicar(true); // a marcação muda o print que vai para a página pública
              setMarcando(null);
            }}
          />
        );
      })()}

      {anexando && c.procedimentos[anexando.i]?.passos[anexando.k] && (
        <AnexarPrint
          titulo={`Passo ${anexando.i + 1}.${anexando.k + 1}`}
          aoFechar={() => setAnexando(null)}
          aoAnexar={(p) => anexarAoPasso(anexando.i, anexando.k, p)}
          telasDaGravacao={pop.gravacoes.length ? () => listarTelasDasGravacoes(id) : undefined}
          aoEscolherTela={(t) => usarTelaDaGravacao(anexando.i, anexando.k, t)}
        />
      )}

      {movendo && <MoverCopiar item={{ tipo: 'pop', id: pop.id, nome: pop.nome, identificacao: pop.identificacao, processo: pop.processo }} aoConcluir={aoMoverOuCopiar} aoFechar={() => setMovendo(false)} />}
    </div>
    </ReferenciasContext.Provider>
  );
}

export default function PaginaPop() {
  return <Suspense><EditorPop /></Suspense>;
}
