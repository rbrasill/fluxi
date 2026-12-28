'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { avisar, confirmar } from '@/components/Dialogos';
import { MarcaDaOpcao, SeletorDePessoa, type OpcaoDoSeletor } from '@/components/SeletorDePessoa';
import { Icone } from '@/components/Icone';
import type { RegraRestrita } from '@/components/regra/OpcaoDasRegras';
import { ehGestor, podeIniciarSemConvite, useEu } from '@/lib/auth/eu';
import { ROTULO_STATUS, TIPOS_REGRA, rotuloDoTipo, type StatusEntrevista, type TipoRegra } from '@/lib/entrevista/topicos';
import { iniciarEntrevistaAgora } from '@/lib/entrevistas';
import { corDoAvatar, iniciais } from '@/lib/iniciais';
import { listarConvidaveis, type PessoaConvidavel } from '@/lib/pessoas';
import { agirNaRegra, audioDaRegra, criarRegra, definirAcessoDaRegra, definirAcessoDeTodasAsRegras, editarRegra, escolherConfirmador, listarRegras, obterAcessoDaRegra, pedirAjuste, type AcaoDaRegra, type AcessoDaRegra, type DadosDaRegra, type QuemVe, type Regra, type RegrasDoProcesso as Dados } from '@/lib/regras';
import { atualizarRegrasPendentes } from '@/lib/regras-pendentes';

// A aba "Regras do processo" (decisões 89 e 199). A Maia sugere as regras a partir das entrevistas de regras
// de negócio, cada uma com o trecho da fala de onde saiu (dá para ouvir). Nada entra no processo sem confirmação:
// quem confirma é a pessoa escolhida para o processo (pode ser a própria pessoa entrevistada) e os administradores.
// A regra confirmada ganha código (RN-01, RC-01). Quando a regra pode conflitar com outra já confirmada, a Maia
// avisa, e dá para mandar a dúvida para a próxima entrevista.

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const duracao = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);
const mmss = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
type Filtro = 'todas' | TipoRegra;
const ICONE_DO_TIPO: Record<TipoRegra, string> = { negocio: 'maleta', comportamento: 'pessoa', definicao: 'livro' };
const ROTULO_FILTRO: Record<TipoRegra, string> = { negocio: 'Negócio', comportamento: 'Comportamento', definicao: 'Definição' };

export function RegrasDoProcesso({ processoId, arquivado, gerencia, atribui, papeis = false, visivel, aoCarregar, aoConvidar }: {
  processoId: string; arquivado: boolean;
  papeis?: boolean; // o controle por papéis está ligado: sem ninguém escolhido, confirma quem pode pelo papel (decisão 180)
  gerencia?: boolean; atribui?: boolean; // convida para a Maia e escolhe quem confirma (decisão 178); sem isso, vale o nível
  visivel: boolean; // a aba está na frente: recarrega ao voltar para ela
  /** `semRestricao`: quantas das confirmadas qualquer pessoa do processo vê, que são as que a Maia usa nas etapas (decisão 318). */
  /** `restritas`: as confirmadas de acesso restrito que a pessoa vê, que ela pode incluir ao gerar (decisão 320). */
  aoCarregar?: (r: { disponivel: boolean; confirmadas: number; semRestricao: number; sugeridas: number; restritas: RegraRestrita[] }) => void;
  aoConvidar: () => void; // abre o convite para a entrevista de regras
}) {
  const eu = useEu();
  const router = useRouter();
  const gestor = gerencia ?? ehGestor(eu);
  const escolhe = atribui ?? ehGestor(eu);
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [ocupada, setOcupada] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [editando, setEditando] = useState<Regra | 'nova' | null>(null);
  const [menu, setMenu] = useState('');
  const [tocando, setTocando] = useState('');
  const [pessoas, setPessoas] = useState<PessoaConvidavel[] | null>(null);
  const [erroDaLista, setErroDaLista] = useState('');
  const [escolhendo, setEscolhendo] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  const [ajuda, setAjuda] = useState(false); // a explicação dos tipos de regra (decisão 91)
  const [ajustando, setAjustando] = useState<Regra | null>(null); // o pedido de ajuste (decisão 108)
  const [quemVe, setQuemVe] = useState<Regra | null>(null); // a janela do cadeado: quem vê a regra (decisão 190)
  const audio = useRef<HTMLAudioElement | null>(null);

  const carregar = () => listarRegras(processoId).then((r) => { setD(r); setErro(''); }).catch((e) => setErro(msg(e)));
  // Depois de confirmar, descartar, editar ou pedir ajuste: o selo do menu e os avisos acompanham.
  const recarregar = async () => { await carregar(); void atualizarRegrasPendentes(); };
  useEffect(() => { if (visivel || d === null) void carregar(); }, [processoId, visivel]); // eslint-disable-line react-hooks/exhaustive-deps
  const sugeridas = (d?.regras ?? []).filter((r) => r.situacao === 'sugerida');
  const confirmadas = (d?.regras ?? []).filter((r) => r.situacao === 'confirmada');
  useEffect(() => { if (d) aoCarregar?.({ disponivel: d.disponivel, confirmadas: confirmadas.length, semRestricao: confirmadas.filter((r) => !r.restrita).length, sugeridas: sugeridas.length, restritas: confirmadas.filter((r) => r.restrita).map((r) => ({ id: r.id, codigo: r.codigo, texto: r.texto })) }); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { audio.current?.pause(); }, []);

  if (erro && !d) return <p className="notice">Não foi possível carregar as regras ({erro}).</p>;
  if (!d) return <p className="notice">Carregando…</p>;
  if (!d.disponivel) return <p className="notice">As regras de negócio ainda não estão ligadas neste ambiente.</p>;

  const pode = d.pode_confirmar;
  const propoe = !pode && !!d.pode_propor; // há outra pessoa escolhida para confirmar: a regra entra em "Para revisar"
  const conflitos = sugeridas.filter((r) => r.conflito).length;
  const visiveis = confirmadas.filter((r) => filtro === 'todas' || r.tipo === filtro);
  const quemConfirma = d.confirmador?.nome ?? (papeis ? 'quem confirma as regras' : 'um administrador');
  const haPropostas = sugeridas.some((r) => r.origem === 'manual');

  async function agir(r: Regra, acao: AcaoDaRegra) {
    if (acao === 'descartar' && !(await confirmar({ titulo: 'Descartar esta sugestão?', mensagem: `“${r.texto}” sai da lista e a Maia não sugere de novo.`, acao: 'Descartar' }))) return;
    if (acao === 'arquivar' && !(await confirmar({ titulo: `Arquivar a regra ${r.codigo}?`, mensagem: 'A regra deixa de valer no processo. O código dela não é reaproveitado.', acao: 'Arquivar' }))) return;
    setOcupada(r.id);
    try { await agirNaRegra(r.id, acao); await recarregar(); } catch (e) { void avisar('Não foi possível concluir.', msg(e)); } finally { setOcupada(''); }
  }

  /** Ouve o trecho: a gravação da conversa, a partir da fala de onde a regra saiu. */
  // O cadeado (decisão 190). Fechar restringe na hora e abre a janela para escolher quem vê; abrir pede confirmação,
  // porque a regra volta a aparecer para todos que veem as regras do processo.
  async function cadeado(r: Regra) {
    if (r.restrita && !(await confirmar({ titulo: `Liberar a regra ${r.codigo}?`, mensagem: 'Ela volta a aparecer para todas as pessoas que veem as regras deste processo.', acao: 'Liberar' }))) return;
    setOcupada(r.id);
    try {
      await definirAcessoDaRegra(r.id, { restrita: !r.restrita });
      await carregar();
      if (!r.restrita) setQuemVe({ ...r, restrita: true });
    } catch (e) { void avisar('Não foi possível mudar o acesso da regra.', msg(e)); } finally { setOcupada(''); }
  }
  async function cadeadoDeTodas(restrita: boolean) {
    setMenu('');
    const ok = await confirmar(restrita
      ? { titulo: 'Restringir todas as regras?', mensagem: 'Todas as regras confirmadas deste processo ficam com acesso restrito.', acao: 'Restringir todas' }
      : { titulo: 'Liberar todas as regras?', mensagem: 'As regras confirmadas voltam a aparecer para todas as pessoas que veem as regras deste processo.', acao: 'Liberar todas' });
    if (!ok) return;
    try { await definirAcessoDeTodasAsRegras(processoId, restrita); await carregar(); }
    catch (e) { void avisar('Não foi possível mudar o acesso das regras.', msg(e)); }
  }

  async function ouvir(r: Regra) {
    const a = audio.current;
    if (!a) return;
    if (tocando === r.id) { a.pause(); setTocando(''); return; }
    a.pause();
    setTocando(r.id);
    try {
      const { url, segundos } = await audioDaRegra(r.id);
      // Vai para o ponto da fala assim que a gravação informa o que tem (antes disso, o navegador não deixa buscar).
      // Insiste até o áudio estar de fato no ponto: conforme o navegador, a primeira tentativa não pega.
      let noPonto = segundos <= 0;
      const posicionar = () => {
        if (noPonto) return;
        try { a.currentTime = segundos; noPonto = a.currentTime >= segundos - 0.25; } catch { /* sem busca: toca do começo */ }
      };
      a.onloadedmetadata = a.oncanplay = posicionar;
      a.onended = a.onpause = () => setTocando((t) => (t === r.id ? '' : t));
      a.src = url;
      await a.play();
      posicionar();
    } catch (e) { setTocando(''); void avisar('Não foi possível tocar o trecho.', msg(e)); }
  }

  async function abrirEscolha() {
    setEscolhendo(true);
    if (!pessoas) { setErroDaLista(''); listarConvidaveis().then(setPessoas).catch(() => setErroDaLista('Não foi possível carregar as pessoas. Cancele e tente de novo.')); }
  }
  async function escolher(id: string) {
    try { await escolherConfirmador(processoId, id || null); setEscolhendo(false); await recarregar(); } catch (e) { void avisar('Não foi possível escolher quem confirma.', msg(e)); }
  }
  async function iniciarAgora() {
    setIniciando(true);
    try { const r = await iniciarEntrevistaAgora(processoId, 'regras'); router.push(`/app/entrevistas/${r.id}?de=regras`); } catch (e) { setIniciando(false); void avisar('Não foi possível iniciar a entrevista.', msg(e)); }
  }

  const chipTipo = (tipo: TipoRegra) => (
    <span className={`chip-regra chip-${tipo}`}><Icone nome={ICONE_DO_TIPO[tipo]} tamanho={13} />{rotuloDoTipo(tipo)}</span>
  );

  return (
    <div className="proc-grade regras-grade">
      <audio ref={audio} preload="none" hidden />
      <div className="proc-coluna">
        <div className="regras-contadores">
          <div className="cartao regra-contador"><span><i className="ponto ponto-maia" />Para revisar</span><strong>{sugeridas.length}</strong></div>
          <div className="cartao regra-contador"><span><i className="ponto ponto-pessego" />Possíveis conflitos</span><strong>{conflitos}</strong></div>
          <div className="cartao regra-contador"><span><i className="ponto ponto-verde" />Confirmadas</span><strong>{confirmadas.length}</strong></div>
        </div>

        {sugeridas.length > 0 && (
          <section className="regras-revisar" aria-labelledby="titulo-revisar">
            <div className="sec-titulo">
              <div className="sec-cabeca">
                <h3 id="titulo-revisar">Para revisar</h3>
                <p>{haPropostas ? 'Regras que a Maia encontrou nas conversas ou que a equipe propôs.' : 'A Maia encontrou estas regras nas conversas.'} Nada entra no processo sem {pode ? 'a sua confirmação' : `a confirmação de ${quemConfirma}`}.</p>
                {pode && <p className="regras-sua-vez"><Icone nome="check" tamanho={15} /><span>Leia cada regra e decida: <b>confirmar</b>, <b>editar</b>{d.pode_pedir_ajuste ? <>, <b>pedir ajuste</b></> : null} ou <b>descartar</b>.</span></p>}
              </div>
              <BotaoAjudaTipos aoAbrir={() => setAjuda(true)} />
            </div>
            {sugeridas.map((r) => (
              <article key={r.id} className={`cartao regra-sugerida${r.conflito ? ' com-conflito' : ''}`} data-regra={r.id}>
                <div className="regra-chips">{r.origem === 'manual'
                    ? <span className="chip-regra chip-proposta"><Icone nome="pessoa" tamanho={13} />Proposta por {r.criado_por ?? 'alguém da equipe'}</span>
                    : <span className="chip-regra chip-maia"><Icone nome="ia" tamanho={13} />Sugerida pela Maia</span>}{chipTipo(r.tipo)}{r.ajuste && <span className="chip-regra chip-ajuste"><Icone nome="alerta" tamanho={13} />Ajuste pedido</span>}</div>
                <p className="regra-texto">{r.texto}</p>
                {r.trecho && (
                  <div className="regra-trecho">
                    {r.trecho_ms !== null && (
                      <button type="button" className="regra-play" onClick={() => void ouvir(r)} aria-label={tocando === r.id ? 'Parar o trecho' : 'Ouvir o trecho'} title={tocando === r.id ? 'Parar' : 'Ouvir o trecho da conversa'}>
                        <Icone nome={tocando === r.id ? 'pausa' : 'play'} tamanho={16} />
                      </button>
                    )}
                    <div>
                      <q>{r.trecho}</q>
                      {r.entrevista && <Link href={`/app/entrevistas/${r.entrevista.id}?de=regras`}>Entrevista com {r.entrevista.entrevistado ?? 'pessoa entrevistada'}{r.trecho_ms !== null ? ` · ${mmss(r.trecho_ms)}` : ''}</Link>}
                    </div>
                  </div>
                )}
                {r.conflito && (
                  <div className="regra-conflito" role="note">
                    <Icone nome="alerta" tamanho={18} />
                    <div><strong>Possível conflito{r.conflito.codigo ? ` com ${r.conflito.codigo}` : ''}</strong><p>{r.conflito.texto}</p></div>
                  </div>
                )}
                {r.ajuste && (
                  <div className="regra-ajuste" role="note">
                    <Icone nome="conversa" tamanho={18} />
                    <div>
                      <strong>Ajuste pedido{r.ajuste.por ? ` por ${r.ajuste.por}` : ''}{r.ajuste.em ? ` em ${data(r.ajuste.em)}` : ''}</strong>
                      <p>{r.ajuste.texto}</p>
                      {pode && <span className="regra-ajuste-dica">Edite a regra para resolver o pedido: ela volta para {d.confirmador ? `${quemConfirma} confirmar` : 'revisão'}.</span>}
                    </div>
                  </div>
                )}
                {r.esclarecimento && (
                  <div className="regra-esclarecimento" role="note">
                    <Icone nome="conversa" tamanho={18} />
                    <div><strong>Resposta{r.esclarecimento.de ? ` de ${r.esclarecimento.de}` : ''} na entrevista seguinte</strong><p>{r.esclarecimento.texto}</p></div>
                  </div>
                )}
                <div className="regra-rodape">
                  <span className="regra-aplica"><Icone nome="pop" tamanho={15} />Aplica-se a: <b>{r.pop?.rotulo ?? 'Processo inteiro'}</b></span>
                  {pode && (
                    <div className="regra-acoes">
                      <button type="button" className="btn btn-ghost" disabled={ocupada === r.id} onClick={() => void agir(r, 'descartar')}>Descartar</button>
                      {(r.conflito || r.perguntar) && (
                        <button type="button" className={`btn btn-ia${r.perguntar ? ' marcado' : ''}`} disabled={ocupada === r.id} aria-pressed={r.perguntar} onClick={() => void agir(r, r.perguntar ? 'nao_perguntar' : 'perguntar')}
                          title={r.perguntar ? 'A Maia vai perguntar na próxima entrevista de regras deste processo. Clique para desmarcar' : 'A Maia esclarece esta dúvida na próxima entrevista de regras deste processo'}>
                          <Icone nome={r.perguntar ? 'check' : 'microfone'} tamanho={16} />{r.perguntar ? 'Vai para a próxima entrevista' : 'Perguntar na próxima entrevista'}
                        </button>
                      )}
                      {d.pode_pedir_ajuste && !r.ajuste && <button type="button" className="btn" disabled={ocupada === r.id} onClick={() => setAjustando(r)} title="Diga o que precisa mudar: a regra continua em revisão e um administrador ajusta">Pedir ajuste</button>}
                      <button type="button" className="btn" disabled={ocupada === r.id} onClick={() => setEditando(r)}>Editar</button>
                      <button type="button" className="btn btn-primary" disabled={ocupada === r.id} onClick={() => void agir(r, 'confirmar')}><Icone nome="check" tamanho={16} />Confirmar regra</button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}

        {/* As regras confirmadas (decisão 199): título e ações numa linha, filtros embaixo; o cadeado aparece uma vez só
            (o selo "Restrita" ou o cadeado aberto) e cada regra tem uma linha de detalhes, sem repetir o tipo. */}
        <section className="cartao lista-pops-cartao regras-confirmadas" aria-labelledby="titulo-regras">
          <div className="regras-topo">
            <div className="regras-topo-linha">
              <h2 id="titulo-regras" className="titulo-com-conta">Regras do processo<small>{plural(confirmadas.length, 'confirmada', 'confirmadas')}</small></h2>
              <div className="regras-topo-acoes">
                {(pode || propoe) && <button type="button" className="btn btn-primary" onClick={() => setEditando('nova')}><Icone nome="mais" tamanho={16} />{pode ? 'Nova regra' : 'Propor regra'}</button>}
                {confirmadas.length > 0 && <a className="btn" href={`/api/processos/${processoId}/regras/pdf`} title="Baixar as regras confirmadas em PDF"><Icone nome="baixar" tamanho={16} />Baixar PDF</a>}
                {d.pode_restringir && confirmadas.length > 0 && (
                  <div className="menu">
                    <button type="button" className="btn btn-icon" aria-label="Mais ações" title="Mais ações" aria-haspopup="true" aria-expanded={menu === 'acesso'}
                      onClick={() => setMenu((m) => (m === 'acesso' ? '' : 'acesso'))} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMenu(''); }}><Icone nome="mais-acoes" tamanho={20} traco={3} /></button>
                    {menu === 'acesso' && (
                      <div className="menu-list menu-com-icones" role="menu" aria-label="Acesso às regras" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(''); }}>
                        <span className="menu-grupo" aria-hidden="true">Acesso às regras</span>
                        <button type="button" role="menuitem" disabled={confirmadas.every((r) => r.restrita)} onClick={() => void cadeadoDeTodas(true)}><Icone nome="cadeado" tamanho={18} />Restringir todas</button>
                        <button type="button" role="menuitem" disabled={confirmadas.every((r) => !r.restrita)} onClick={() => void cadeadoDeTodas(false)}><Icone nome="cadeado-aberto" tamanho={18} />Liberar todas</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            {confirmadas.length > 0 && (
              <div className="segmented filtro-pops regras-filtro" role="tablist" aria-label="Filtrar regras por tipo">
                <button type="button" role="tab" aria-selected={filtro === 'todas'} onClick={() => setFiltro('todas')}>Todas<span className="conta-aba">{confirmadas.length}</span></button>
                {TIPOS_REGRA.map((t) => {
                  const n = confirmadas.filter((r) => r.tipo === t.id).length;
                  return <button key={t.id} type="button" role="tab" aria-selected={filtro === t.id} className={n === 0 ? 'sem-itens' : undefined} onClick={() => setFiltro(t.id)}>{ROTULO_FILTRO[t.id]}<span className="conta-aba">{n}</span></button>;
                })}
              </div>
            )}
          </div>
          {confirmadas.length === 0 && (
            <p className="notice regras-vazio">{sugeridas.length
              ? 'Nenhuma regra confirmada ainda. Revise as sugestões da Maia acima.'
              : 'Nenhuma regra ainda. Convide quem conhece o processo para uma entrevista de regras de negócio: a Maia sugere as regras e você confirma.'}</p>
          )}
          {confirmadas.length > 0 && visiveis.length === 0 && filtro !== 'todas' && (
            <p className="notice regras-vazio">Nenhuma regra de {ROTULO_FILTRO[filtro].toLowerCase()}. Escolha outro tipo no filtro{pode || propoe ? ' ou adicione uma regra' : ''}.</p>
          )}
          {visiveis.length > 0 && (
            <ul className="pops-linhas regras-linhas">
              {visiveis.map((r) => (
                <li key={r.id} className="pop-linha regra-linha" data-regra={r.id}>
                  <span className={`regra-codigo codigo-${r.tipo}`} title={rotuloDoTipo(r.tipo)} aria-label={`${r.codigo}, ${rotuloDoTipo(r.tipo)}`}>{r.codigo}</span>
                  <div className="regra-linha-texto">
                    <p>{r.texto}</p>
                    {/* O separador "·" fica escondido quando o item começa uma linha nova (decisão 282). */}
                    <span className="regra-meta regra-meta-linha"><span className="regra-meta-itens">
                      {r.origem === 'maia'
                        ? (r.entrevista
                          ? <span className="regra-origem" title="Levantada em entrevista com a Maia"><Icone nome="microfone" tamanho={14} /><span className="sr-only">Da entrevista com </span><Link href={`/app/entrevistas/${r.entrevista.id}?de=regras`}>{r.entrevista.entrevistado ?? 'pessoa entrevistada'}</Link></span>
                          : <span>Sugerida pela Maia</span>)
                        : <span className="regra-origem" title="Escrita por uma pessoa"><Icone nome="editar" tamanho={14} /><span className="sr-only">Adicionada por </span>{r.criado_por ?? 'alguém da equipe'}</span>}
                      {r.pop && <span>Aplica-se ao {r.pop.rotulo.startsWith('POP') ? r.pop.rotulo : `POP ${r.pop.rotulo}`}</span>}
                      <span className="regra-confirmada"><Icone nome="check" tamanho={14} />{(r.confirmada_por ?? (r.origem === 'manual' ? r.criado_por : null)) ? `Confirmada por ${r.confirmada_por ?? r.criado_por}` : 'Confirmada'}{r.confirmada_em ? ` em ${data(r.confirmada_em)}` : ''}</span>
                    </span></span>
                  </div>
                  <div className="regra-lado">
                    {d.pode_restringir
                      ? (r.restrita
                        ? <button type="button" className="regra-selo-restrita" onClick={() => setQuemVe(r)} title="Escolher quem vê esta regra" aria-label={`Regra ${r.codigo} restrita. Escolher quem vê`}><Icone nome="cadeado" tamanho={14} traco={2} />Restrita</button>
                        : <button type="button" className="btn btn-ghost btn-icon regra-cadeado" disabled={ocupada === r.id} title="Liberada. Clique para restringir o acesso." aria-label={`Restringir o acesso à regra ${r.codigo}`}
                          onClick={() => void cadeado(r)}><Icone nome="cadeado-aberto" tamanho={18} /></button>)
                      : r.restrita && <span className="regra-selo-restrita"><Icone nome="cadeado" tamanho={14} traco={2} />Restrita</span>}
                    {pode && (
                      <div className="menu">
                        <button type="button" className="btn btn-ghost btn-icon" aria-label={`Mais ações da regra ${r.codigo}`} title="Mais ações" aria-haspopup="true" aria-expanded={menu === r.id}
                          onClick={() => setMenu((m) => (m === r.id ? '' : r.id))} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMenu(''); }}><Icone nome="mais-acoes" tamanho={20} traco={3} /></button>
                        {menu === r.id && (
                          <div className="menu-list menu-com-icones" role="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(''); }}>
                            <button type="button" role="menuitem" onClick={() => { setMenu(''); setEditando(r); }}><Icone nome="editar" tamanho={18} />Editar</button>
                            <span className="menu-sep" role="separator" />
                            <button type="button" role="menuitem" className="menu-perigo" onClick={() => { setMenu(''); void agir(r, 'arquivar'); }}><Icone nome="arquivar" tamanho={18} />Arquivar regra</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="proc-coluna">
        <section className="cartao cartao-lateral" aria-labelledby="titulo-quem-confirma">
          <div className="lateral-topo">
            <span className="lateral-icone icone-verde"><Icone nome="check" tamanho={20} /></span>
            <h3 id="titulo-quem-confirma">Quem confirma as regras</h3>
          </div>
          {d.confirmador
            ? <div className="quem-pessoa"><span className={`avatar avatar-${corDoAvatar(d.confirmador.nome)}`} aria-hidden="true">{iniciais(d.confirmador.nome)}</span><strong>{d.confirmador.nome}</strong></div>
            : <p className="lateral-texto">{papeis ? 'Ninguém escolhido: confirma quem é Colaborador, Editor ou Gestor neste processo.' : 'Ninguém foi escolhido ainda: por enquanto, só administradores confirmam.'}</p>}
          {d.confirmador && <p className="lateral-texto">Revisa as sugestões da Maia e decide o que vale no processo. Administradores também confirmam.</p>}
          {escolhe && !arquivado && !escolhendo && <button type="button" className="btn btn-largo" onClick={() => void abrirEscolha()}><Icone nome="pessoa" tamanho={16} />{d.confirmador ? 'Trocar pessoa' : 'Escolher pessoa'}</button>}
          {escolhendo && (
            <SeletorDePessoa embutido rotulo="Pessoa que confirma as regras" erro={erroDaLista} nenhum={papeis ? 'Ninguém (vale o papel)' : 'Ninguém (só administradores)'}
              pessoas={pessoas && pessoas.map((p) => ({ tipo: 'pessoa' as const, id: p.id, nome: p.nome, detalhe: p.email }))}
              valor={d.confirmador ? { tipo: 'pessoa', id: d.confirmador.id, nome: d.confirmador.nome } : null}
              aoEscolher={(o) => void escolher(o?.id ?? '')} aoCancelar={() => setEscolhendo(false)} />
          )}
        </section>

        <section className="cartao cartao-lateral" aria-labelledby="titulo-como-maia">
          <div className="lateral-topo">
            <span className="lateral-icone icone-maia"><Icone nome="microfone" tamanho={20} /></span>
            <h3 id="titulo-como-maia">Como a Maia encontra regras</h3>
          </div>
          <ol className="dicas-numeradas dicas-maia">
            <li>Conversa com quem conhece o processo, numa entrevista só sobre as regras: o que pode, o que não pode e em que condições.</li>
            <li>Identifica condições, limites, prazos, obrigações e proibições, e como as pessoas devem agir.</li>
            <li>Sugere cada regra com o trecho exato de onde saiu, e avisa quando duas falas não batem.</li>
          </ol>
          {gestor && !arquivado && <button type="button" className="btn btn-maia btn-largo" onClick={aoConvidar}><Icone nome="mais" tamanho={16} />Convidar para entrevista de regras</button>}
          {gestor && !arquivado && podeIniciarSemConvite(eu) && (
            <button type="button" className="btn btn-largo" disabled={iniciando} onClick={() => void iniciarAgora()} title="Você mesmo conversa com a Maia sobre as regras deste processo, agora, sem convite nem e-mail">
              <Icone nome="microfone" tamanho={16} />{iniciando ? 'Abrindo…' : 'Iniciar entrevista agora'}
            </button>
          )}
        </section>

        <section className="cartao cartao-lateral" aria-labelledby="titulo-tipos-regra">
          <div className="sec-titulo">
            <h3 id="titulo-tipos-regra">Tipos de regra</h3>
            <BotaoAjudaTipos aoAbrir={() => setAjuda(true)} />
          </div>
          <ul className="tipos-regra">
            {TIPOS_REGRA.map((t) => (
              <li key={t.id}>
                <span className={`lateral-icone icone-tipo-${t.id}`}><Icone nome={ICONE_DO_TIPO[t.id]} tamanho={18} /></span>
                <div><strong>{t.rotulo} · {t.sigla}</strong><p>{t.o_que}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <section className="cartao cartao-lateral" aria-labelledby="titulo-fontes">
          <h3 id="titulo-fontes">Fontes analisadas</h3>
          {d.fontes.length === 0 && <p className="lateral-texto">Nenhuma entrevista de regras de negócio neste processo ainda.</p>}
          {d.fontes.length > 0 && (
            <ul className="fontes-regras">
              {d.fontes.map((f) => (
                <li key={f.id}>
                  <span className="lateral-icone icone-maia"><Icone nome="microfone" tamanho={18} /></span>
                  <div>
                    <Link href={`/app/entrevistas/${f.id}?de=regras`}>Entrevista com {f.entrevistado ?? 'pessoa convidada'}</Link>
                    <span>{f.status === 'concluida'
                      ? `${data(f.quando)}${f.duracao_s ? ` · ${duracao(f.duracao_s)}` : ''} · ${plural(f.sugestoes, 'sugestão', 'sugestões')}`
                      : f.status === 'convidada' ? 'Convite enviado · ainda não começou' : f.status === 'em_andamento' ? 'Conversa em aberto' : ROTULO_STATUS[f.status as StatusEntrevista]}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>

      {editando && (
        <DialogoRegra regra={editando === 'nova' ? null : editando} proposta={propoe ? quemConfirma : null} pops={d.pops} aoFechar={() => setEditando(null)} aoPedirAjuda={() => setAjuda(true)}
          aoSalvar={async (dados) => {
            if (editando === 'nova') await criarRegra(processoId, dados); else await editarRegra(editando.id, dados);
            setEditando(null);
            await recarregar();
          }} />
      )}
      {ajuda && <AjudaTipos aoFechar={() => setAjuda(false)} />}
      {quemVe && <DialogoQuemVe regra={quemVe} aoMudar={() => void carregar()} aoFechar={() => setQuemVe(null)} />}
      {ajustando && (
        <DialogoAjuste regra={ajustando} aoFechar={() => setAjustando(null)}
          aoEnviar={async (texto) => { await pedirAjuste(ajustando.id, texto); setAjustando(null); await recarregar(); }} />
      )}
    </div>
  );
}

/**
 * A janela do cadeado (decisão 190): quem vê uma regra restrita. Cada mudança é gravada na hora, como no popup Acessos.
 */
function DialogoQuemVe({ regra, aoMudar, aoFechar }: { regra: Regra; aoMudar: () => void; aoFechar: () => void }) {
  const [d, setD] = useState<AcessoDaRegra | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { obterAcessoDaRegra(regra.id).then(setD).catch((e) => setErro(msg(e))); }, [regra.id]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [aoFechar]);
  const opcao = (tipo: 'pessoa' | 'grupo') => (x: QuemVe): OpcaoDoSeletor => ({ tipo, id: x.id, nome: x.nome, detalhe: x.email });
  async function gravar(mudanca: { restrita?: boolean; pessoas?: string[]; grupos?: string[] }, falha: string) {
    if (!d) return;
    setOcupado(true);
    try {
      setD(await definirAcessoDaRegra(regra.id, { restrita: mudanca.restrita ?? d.restrita, pessoas: mudanca.pessoas, grupos: mudanca.grupos }));
      aoMudar();
    } catch (e) { void avisar(falha, msg(e)); } finally { setOcupado(false); }
  }
  const adicionar = (o: OpcaoDoSeletor | null) => {
    if (!o || !d) return;
    void gravar(o.tipo === 'pessoa' ? { pessoas: [...d.pessoas.map((x) => x.id), o.id] } : { grupos: [...d.grupos.map((x) => x.id), o.id] }, 'Não foi possível adicionar.');
  };
  const tirar = (tipo: 'pessoa' | 'grupo', id: string) => {
    if (!d) return;
    void gravar(tipo === 'pessoa' ? { pessoas: d.pessoas.filter((x) => x.id !== id).map((x) => x.id) } : { grupos: d.grupos.filter((x) => x.id !== id).map((x) => x.id) }, 'Não foi possível tirar.');
  };
  const escolhidos = d ? [...d.grupos.map(opcao('grupo')), ...d.pessoas.map(opcao('pessoa'))] : [];
  return createPortal(
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="quem-ve-titulo" onClick={aoFechar}>
      <div className="dialog dialogo-regra dialogo-acessos" onClick={(e) => e.stopPropagation()}>
        <div className="dialogo-topo">
          <span className="lateral-icone icone-indigo"><Icone nome="cadeado" tamanho={20} /></span>
          <div className="dialogo-topo-texto">
            <h2 id="quem-ve-titulo">Quem vê esta regra</h2>
            <p className="acessos-recurso">{regra.codigo}</p>
          </div>
          <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>
        <blockquote className="regra-citada">{regra.texto}</blockquote>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        {!d && !erro && <p className="notice">Carregando…</p>}
        {d && (
          <>
            <div className="acessos-restrito">
              <span className="acessos-restrito-texto">
                <strong id="rotulo-regra-restrita">Acesso restrito</strong>
                <small>{d.restrita ? 'Só as pessoas abaixo veem esta regra.' : 'Todas as pessoas que veem as regras do processo veem esta regra.'}</small>
              </span>
              <button type="button" role="switch" aria-checked={d.restrita} aria-labelledby="rotulo-regra-restrita" className={`interruptor${d.restrita ? ' ligado' : ''}`} disabled={ocupado}
                onClick={() => void gravar({ restrita: !d.restrita }, 'Não foi possível mudar o acesso da regra.')}><span /></button>
            </div>
            {d.restrita && (
              <>
                <div className="campo-seletor">
                  <span className="campo-rotulo">Adicionar pessoa ou grupo</span>
                  <SeletorDePessoa rotulo="Adicionar pessoa ou grupo" pessoas={d.disponiveis.pessoas.map(opcao('pessoa'))} grupos={d.disponiveis.grupos.map(opcao('grupo'))} aoEscolher={adicionar} vazio="Escolher…" desabilitado={ocupado} />
                </div>
                <section aria-labelledby="quem-ve-lista">
                  <h3 id="quem-ve-lista" className="acessos-secao">Escolhidos<small>{escolhidos.length}</small></h3>
                  {escolhidos.length === 0
                    ? <p className="notice">Ninguém escolhido ainda.</p>
                    : (
                      <ul className="acessos-lista">
                        {escolhidos.map((o) => (
                          <li key={`${o.tipo}:${o.id}`}>
                            <MarcaDaOpcao o={o} />
                            <span className="acesso-quem"><strong>{o.nome}</strong><small>{o.tipo === 'grupo' ? 'Grupo' : o.detalhe}</small></span>
                            <button type="button" className="btn btn-ghost btn-icon btn-lixo" disabled={ocupado} aria-label={`Tirar ${o.nome}`} title="Tirar" onClick={() => tirar(o.tipo, o.id)}><Icone nome="lixo" tamanho={18} /></button>
                          </li>
                        ))}
                      </ul>
                    )}
                </section>
              </>
            )}
          </>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn btn-primary" onClick={aoFechar}>Concluir</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** O pedido de ajuste (decisão 108): quem confirma diz o que precisa mudar, e a regra vai para um administrador ajustar. */
function DialogoAjuste({ regra, aoEnviar, aoFechar }: { regra: Regra; aoEnviar: (texto: string) => Promise<void>; aoFechar: () => void }) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro('');
    try { await aoEnviar(texto.trim()); } catch (err) { setErro(msg(err)); setEnviando(false); }
  }
  return createPortal(
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="ajuste-titulo" onClick={() => !enviando && aoFechar()}>
      <form className="dialog dialogo-regra" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h2 id="ajuste-titulo">Pedir ajuste</h2>
        <blockquote className="regra-citada">{regra.texto}</blockquote>
        <label className="field">
          <span>O que precisa ajustar?</span>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} maxLength={500} required minLength={3} autoFocus placeholder="Ex.: o limite é R$ 30 mil, não R$ 50 mil; quem autoriza é o gerente financeiro." />
        </label>
        <p className="notice">A regra continua em revisão e não entra no processo. Um administrador ajusta o texto e ela volta para confirmação.</p>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={aoFechar} disabled={enviando}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={enviando || texto.trim().length < 3}>{enviando ? 'Enviando…' : 'Enviar pedido'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** O botão de ajuda (decisões 91 e 92): só o ícone de informação, discreto, que abre a explicação dos tipos de regra. */
function BotaoAjudaTipos({ aoAbrir }: { aoAbrir: () => void }) {
  return (
    <button type="button" className="btn-ajuda" onClick={aoAbrir} aria-label="Qual é a diferença entre os tipos de regra?" title="Qual é a diferença entre os tipos de regra?">
      <Icone nome="info" tamanho={18} />
    </button>
  );
}

/** A explicação dos tipos de regra, para quem não sabe a diferença: um texto simples para cada tipo, sem exemplos. */
function AjudaTipos({ aoFechar }: { aoFechar: () => void }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);
  return createPortal(
    <div className="overlay sobre-dialogo" role="dialog" aria-modal="true" aria-labelledby="ajuda-tipos-titulo" onClick={aoFechar}>
      <div className="dialog dialog-lg dialogo-ajuda" onClick={(e) => e.stopPropagation()}>
        <div className="dialogo-topo">
          <span className="lateral-icone icone-ajuda"><Icone nome="info" tamanho={22} /></span>
          <div className="dialogo-topo-texto">
            <h2 id="ajuda-tipos-titulo">Regra de negócio, de comportamento ou definição?</h2>
            <p className="notice">Toda regra do processo é de um destes três tipos. Veja o que é cada um.</p>
          </div>
          <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} title="Fechar" aria-label="Fechar" autoFocus><Icone nome="fechar" tamanho={18} /></button>
        </div>
        <ul className="ajuda-tipos">
          {TIPOS_REGRA.map((t) => (
            <li key={t.id} className={`ajuda-tipo ajuda-${t.id}`}>
              <div className="ajuda-tipo-topo">
                <span className={`lateral-icone icone-tipo-${t.id}`}><Icone nome={ICONE_DO_TIPO[t.id]} tamanho={18} /></span>
                <strong>{t.rotulo}</strong><span className={`regra-codigo codigo-${t.id}`}>{t.sigla}</span>
              </div>
              <p className="ajuda-explicacao">{t.explicacao}</p>
            </li>
          ))}
        </ul>
        <div className="ajuda-nao-e">
          <strong>Na dúvida</strong>
          <p>Se fala de uma exigência da empresa, é regra de negócio. Se fala da atitude da pessoa, é regra de comportamento. Se só explica uma palavra, é definição.</p>
          <strong>O que não é regra</strong>
          <p>O passo a passo do trabalho (o que se faz e em que ordem) não é regra: ele fica no fluxograma e no POP. Uma dica ou sugestão também não é regra, a não ser que seja obrigatória.</p>
        </div>
        <div className="dialog-actions"><button type="button" className="btn btn-primary" onClick={aoFechar}>Entendi</button></div>
      </div>
    </div>,
    document.body,
  );
}

/** Escrever uma regra nova (já nasce confirmada) ou editar uma regra: o texto, o tipo e a que se aplica. */
function DialogoRegra({ regra, proposta = null, pops, aoSalvar, aoFechar, aoPedirAjuda }: { regra: Regra | null; proposta?: string | null; /* quem vai confirmar a regra proposta */ pops: { id: string; rotulo: string }[]; aoSalvar: (d: DadosDaRegra) => Promise<void>; aoFechar: () => void; aoPedirAjuda: () => void }) {
  const [texto, setTexto] = useState(regra?.texto ?? '');
  const [tipo, setTipo] = useState<TipoRegra>(regra?.tipo ?? 'negocio');
  const [pop, setPop] = useState(regra?.pop?.id ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    try { await aoSalvar({ texto: texto.trim(), tipo, pop_id: pop || null }); } catch (err) { setErro(msg(err)); setSalvando(false); }
  }
  return createPortal(
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="regra-titulo" onClick={() => !salvando && aoFechar()}>
      <form className="dialog dialogo-regra" onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <h2 id="regra-titulo">{regra ? (regra.codigo ? `Editar a regra ${regra.codigo}` : 'Editar a sugestão') : proposta ? 'Propor regra' : 'Nova regra'}</h2>
        {!regra && <p className="notice">{proposta ? `A regra entra em Para revisar, para ${proposta} confirmar.` : 'A regra escrita aqui já entra confirmada no processo.'}</p>}
        <label className="field">
          <span>Regra</span>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} maxLength={600} required minLength={3} autoFocus placeholder={TIPOS_REGRA.find((t) => t.id === tipo)!.modelo} />
        </label>
        <fieldset className="opcoes-acesso">
          <legend className="legenda-com-ajuda">Tipo<BotaoAjudaTipos aoAbrir={aoPedirAjuda} /></legend>
          {TIPOS_REGRA.map((t) => (
            <label key={t.id} className={`opcao-acesso${tipo === t.id ? ' marcada' : ''}`}>
              <input type="radio" name="tipo-regra" value={t.id} checked={tipo === t.id} onChange={() => setTipo(t.id)} />
              <span><strong>{t.rotulo}</strong><small>{t.o_que}</small></span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>Aplica-se a</span>
          <select value={pop} onChange={(e) => setPop(e.target.value)}>
            <option value="">Processo inteiro</option>
            {pops.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
          </select>
        </label>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={aoFechar} disabled={salvando}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={salvando || texto.trim().length < 3}>{salvando ? 'Salvando…' : regra ? 'Salvar' : 'Adicionar regra'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
