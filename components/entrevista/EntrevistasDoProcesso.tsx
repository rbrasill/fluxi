'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';
import { avisar, confirmar } from '@/components/Dialogos';
import { Convidar, type EscolhasDoConvite } from '@/components/entrevista/Convidar';
import { SeloSituacao } from '@/components/entrevista/SeloSituacao';
import { ehGestor, podeIniciarSemConvite, souEu, useEu } from '@/lib/auth/eu';
import { useAcompanharEntrevistas } from '@/lib/entrevista/acompanhar';
import { rotuloDaFinalidade, type Finalidade } from '@/lib/entrevista/topicos';
import { confirmacaoDeExclusao, excluirEntrevista, iniciarEntrevistaAgora, listarEntrevistasDoProcesso, pegarAvisoDeEntrevistas, reenviarConvite, restaurarEntrevista, type EntrevistaDoProcesso, type ResultadoConvite } from '@/lib/entrevistas';
import { corDoAvatar, iniciais } from '@/lib/iniciais';

// A seção "Entrevistas com a Maia" da página do processo (decisão 53): quem foi convidado, em que pé está cada
// conversa e o atalho para o resultado. Gestores e administradores convidam, reenviam e cancelam convites; a pessoa
// convidada liga daqui. Enquanto a pessoa está na ligação, a linha mostra "Em andamento" e ninguém mais abre a
// conversa (decisão 69). Aqui ficam só as entrevistas ativas: arquivar é dentro da entrevista, e as arquivadas
// aparecem numa aba à parte (só para gestores e administradores), de onde dá para restaurar; excluir
// definitivamente, só dentro da entrevista arquivada (decisão 72). Quem pode (por enquanto, administradores) também
// abre daqui a própria entrevista na hora, sem convite nem e-mail (decisão 74).
// Desenho da decisão 282: contadores no topo (o mesmo padrão da aba Regras) e a lista em colunas (pessoa, entrevista,
// resultado e situação), com filtros por situação e busca. Reenviar e cancelar convite ficam no menu de três pontinhos.

const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const duracao = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** O tempo somado das conversas, para o contador: "45 min", "1 h 30 min". */
const tempoTotal = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}` : `${m}`; };
const pendenteDe = (x: EntrevistaDoProcesso) => (x.status === 'concluida' ? (x.regras_para_revisar ?? 0) + x.etapas_a_confirmar : 0);
type Filtro = 'todas' | 'revisar' | 'concluidas' | 'convites' | 'arquivadas';
const FILTROS: { id: Filtro; rotulo: string; de: (x: EntrevistaDoProcesso) => boolean }[] = [
  { id: 'todas', rotulo: 'Todas', de: (x) => !x.arquivado_em },
  { id: 'revisar', rotulo: 'Para revisar', de: (x) => !x.arquivado_em && pendenteDe(x) > 0 },
  { id: 'concluidas', rotulo: 'Concluídas', de: (x) => !x.arquivado_em && x.status === 'concluida' },
  { id: 'convites', rotulo: 'Convites', de: (x) => !x.arquivado_em && x.status === 'convidada' },
  { id: 'arquivadas', rotulo: 'Arquivadas', de: (x) => !!x.arquivado_em },
];
/** A busca aparece quando a lista passa disto. */
const BUSCA_A_PARTIR_DE = 6;
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');

export function EntrevistasDoProcesso({ processoId, processoNome, arquivado, gerencia, pedidoDeConvite = 0, finalidadeDoPedido = 'processo', regrasDisponiveis = false, aoContar, aoChamarAtencao }: {
  processoId: string; processoNome: string; arquivado: boolean;
  gerencia?: boolean; // gerencia as conversas deste processo (decisão 178); sem isso, vale o nível da pessoa
  pedidoDeConvite?: number; // muda a cada clique em "Convidar pessoa" fora daqui (o cartão da visão geral, a aba de regras): abre o diálogo
  finalidadeDoPedido?: Finalidade; // a finalidade com que o diálogo abre nesse pedido (decisão 89)
  regrasDisponiveis?: boolean; // o ambiente já tem a entrevista de regras de negócio
  aoContar?: (ativas: number) => void; // quantas entrevistas ativas há (a contagem da aba)
  aoChamarAtencao?: () => void; // há um aviso para mostrar aqui: a página traz esta aba para a frente
}) {
  const eu = useEu();
  const router = useRouter();
  const gestor = gerencia ?? ehGestor(eu);
  const [iniciando, setIniciando] = useState(false);
  const [lista, setLista] = useState<EntrevistaDoProcesso[] | null>(null);
  const [convidando, setConvidando] = useState<false | { finalidade?: Finalidade; escolhas?: EscolhasDoConvite }>(false);
  // As escolhas do convite que acabou de sair, para convidar outra pessoa sem marcar tudo de novo (decisão 289).
  const [ultimoConvite, setUltimoConvite] = useState<{ aviso: string; escolhas: EscolhasDoConvite } | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [termo, setTermo] = useState('');
  const [menu, setMenu] = useState('');

  const carregar = () => listarEntrevistasDoProcesso(processoId).then(setLista).catch(() => setLista([]));
  useEffect(() => { void carregar(); }, [processoId]); // eslint-disable-line react-hooks/exhaustive-deps
  // O aviso deixado pela tela da entrevista: "arquivada", "excluída definitivamente".
  useEffect(() => {
    const deixado = pegarAvisoDeEntrevistas(processoId);
    if (!deixado) return;
    setAviso(deixado.texto);
    aoChamarAtencao?.();
    if (deixado.aba) setFiltro(deixado.aba === 'arquivadas' ? 'arquivadas' : 'todas');
  }, [processoId]);
  useEffect(() => { if (pedidoDeConvite > 0) setConvidando({ finalidade: finalidadeDoPedido }); }, [pedidoDeConvite]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalAtivas = lista ? lista.filter((x) => !x.arquivado_em).length : null;
  useEffect(() => { if (totalAtivas !== null) aoContar?.(totalAtivas); }, [totalAtivas]); // eslint-disable-line react-hooks/exhaustive-deps
  useAcompanharEntrevistas(lista, () => listarEntrevistasDoProcesso(processoId).then(setLista).catch(() => {})); // se falhar, fica a lista que já estava

  function convidou(r: ResultadoConvite, escolhas: EscolhasDoConvite) {
    setConvidando(false);
    void carregar();
    const semEmail = r.criadas.filter((c) => !c.email_enviado).map((c) => c.pessoa);
    const partes: string[] = [];
    if (r.criadas.length) partes.push(`Convite enviado para ${r.criadas.map((c) => c.pessoa).join(', ')}.`);
    if (!r.carteiro_configurado && r.criadas.length) partes.push('O envio de convites por e-mail ainda não está configurado (SMTP_USUARIO e SMTP_SENHA na Vercel): avise a pessoa por outro meio ou configure e use "Reenviar convite".');
    else if (semEmail.length) partes.push(`O e-mail de ${semEmail.join(', ')} não pôde ser enviado: use "Reenviar convite".`);
    if (r.repetidas.length) partes.push(`${r.repetidas.join(', ')} já ${r.repetidas.length === 1 ? 'tinha' : 'tinham'} entrevista aberta neste processo.`);
    setAviso(partes.join(' '));
    setUltimoConvite(r.criadas.length ? { aviso: partes.join(' '), escolhas } : null);
    aoChamarAtencao?.();
  }

  async function reenviar(x: EntrevistaDoProcesso) {
    setOcupado(x.id);
    try { await reenviarConvite(x.id); setAviso(`Convite reenviado para ${x.entrevistado ?? 'a pessoa'}.`); await carregar(); } catch (e) { void avisar('Não foi possível reenviar o convite.', msg(e)); } finally { setOcupado(''); }
  }

  async function cancelar(x: EntrevistaDoProcesso) {
    if (!(await confirmar(confirmacaoDeExclusao(x)))) return;
    setOcupado(x.id);
    try { await excluirEntrevista(x.id); setAviso(x.convidado_em ? `Convite de ${x.entrevistado ?? 'a pessoa'} cancelado.` : `Entrevista de ${x.entrevistado ?? 'a pessoa'} cancelada.`); await carregar(); } catch (e) { void avisar('Não foi possível cancelar.', msg(e)); } finally { setOcupado(''); }
  }

  /** Entrevista imediata (decisão 74): abre a entrevista de quem está logado e leva direto para a tela de ligar. */
  async function iniciarAgora() {
    setIniciando(true);
    try { const r = await iniciarEntrevistaAgora(processoId); router.push(`/app/entrevistas/${r.id}?de=processo`); } catch (e) { setIniciando(false); void avisar('Não foi possível iniciar a entrevista.', msg(e)); }
  }

  async function restaurar(x: EntrevistaDoProcesso) {
    setOcupado(x.id);
    try { await restaurarEntrevista(x.id); setAviso(`Entrevista de ${x.entrevistado ?? 'a pessoa'} restaurada: voltou para a lista de entrevistas ativas do processo.`); await carregar(); } catch (e) { void avisar('Não foi possível restaurar a entrevista.', msg(e)); } finally { setOcupado(''); }
  }

  // Só as ativas contam no processo: as arquivadas ficam num filtro à parte (que só existe quando há alguma).
  const todas = lista ?? [];
  const ativas = todas.filter((x) => !x.arquivado_em);
  const arquivadas = gestor ? todas.filter((x) => !!x.arquivado_em) : [];
  const filtros = FILTROS.filter((f) => f.id !== 'arquivadas' || arquivadas.length > 0);
  const filtroAtual = filtros.some((f) => f.id === filtro) ? filtro : 'todas';
  const busca = termo.trim().toLocaleLowerCase('pt-BR');
  const daLista = (x: EntrevistaDoProcesso) => gestor || !x.arquivado_em;
  const visiveis = todas.filter(daLista).filter(FILTROS.find((f) => f.id === filtroAtual)!.de)
    .filter((x) => !busca || (x.entrevistado ?? '').toLocaleLowerCase('pt-BR').includes(busca) || (x.entrevistado_area ?? '').toLocaleLowerCase('pt-BR').includes(busca));
  const abertas = ativas.filter((x) => (x.status === 'convidada' || x.status === 'em_andamento') && !!x.entrevistado_id).map((x) => ({ id: x.entrevistado_id!, finalidade: x.finalidade }));
  // Os contadores só aparecem para quem vê as conversas de outras pessoas: para quem vê só a própria, seriam ruído.
  const veOutras = ativas.some((x) => !souEu(eu, x.entrevistado_id));
  const concluidas = ativas.filter((x) => x.status === 'concluida');
  const comPendencia = ativas.filter((x) => pendenteDe(x) > 0);
  const totalPendente = comPendencia.reduce((s, x) => s + pendenteDe(x), 0);
  const segundos = ativas.reduce((s, x) => s + (x.duracao_s || 0), 0);
  const nenhuma = lista !== null && ativas.length === 0 && arquivadas.length === 0;

  function filtrar(f: Filtro) { setFiltro(f); setMenu(''); setAviso(''); }

  /** Quando e quanto: a data da conversa e a duração, ou o convite. */
  function quando(x: EntrevistaDoProcesso) {
    if (x.arquivado_em) return <><span className="ent-principal">{data(x.iniciada_em ?? x.criado_em)}</span><span className="ent-secundario">Arquivada em {data(x.arquivado_em)}{x.arquivado_por ? ` por ${x.arquivado_por}` : ''}</span></>;
    if (x.status === 'convidada') {
      return x.convidado_em
        ? <><span className="ent-principal">Convite em {data(x.convidado_em)}</span>{x.convidado_por && <span className="ent-secundario">por {x.convidado_por}</span>}</>
        : <span className="ent-principal">Aberta em {data(x.criado_em)}</span>;
    }
    const tempo = x.em_ligacao
      ? <span className="ent-secundario"><Icone nome="microfone" tamanho={14} />Conversando agora</span>
      : x.duracao_s ? <span className="ent-secundario"><Icone nome="relogio" tamanho={14} />{duracao(x.duracao_s)}</span> : null;
    return <><span className="ent-principal">{data(x.iniciada_em ?? x.criado_em)}</span>{tempo}</>;
  }

  /** O que a conversa rendeu: regras sugeridas ou etapas, e o que ainda falta revisar ou confirmar. */
  function resultado(x: EntrevistaDoProcesso) {
    if (x.status !== 'concluida' || !x.tem_resultado) {
      return <span className="ent-vazio">{x.em_ligacao ? 'Sai quando a conversa terminar' : x.status === 'processando' ? 'Sendo gerado' : 'Ainda sem resultado'}</span>;
    }
    if (x.finalidade === 'regras') {
      const n = x.regras_sugeridas ?? 0;
      return (
        <>
          <span className="ent-principal">{n ? plural(n, 'regra sugerida', 'regras sugeridas') : 'Nenhuma regra sugerida'}</span>
          {x.regras_para_revisar ? <span className="ent-secundario ent-revisar">{x.regras_para_revisar} para revisar</span>
            : n > 0 && x.regras_para_revisar === 0 ? <span className="ent-secundario ent-em-dia"><Icone nome="check" tamanho={14} />Todas revisadas</span> : null}
        </>
      );
    }
    return (
      <>
        <span className="ent-principal">{x.etapas ? plural(x.etapas, 'etapa', 'etapas') : 'Nenhuma etapa'}</span>
        {x.etapas_a_confirmar ? <span className="ent-secundario ent-revisar">{plural(x.etapas_a_confirmar, 'etapa a confirmar', 'etapas a confirmar')}</span>
          : x.etapas > 0 ? <span className="ent-secundario ent-em-dia"><Icone nome="check" tamanho={14} />Todas confirmadas</span> : null}
      </>
    );
  }

  function acao(x: EntrevistaDoProcesso) {
    const link = (rotulo: string) => <Link className="ent-link" href={`/app/entrevistas/${x.id}?de=processo`}>{rotulo}<Icone nome="avancar" tamanho={16} traco={2} /></Link>;
    if (x.arquivado_em) {
      return <>{!arquivado && <button type="button" className="btn btn-ghost" disabled={ocupado === x.id} onClick={() => void restaurar(x)} title="Devolve a entrevista à lista de ativas do processo"><Icone nome="desfazer" tamanho={16} />Restaurar</button>}{link('Abrir')}</>;
    }
    const minha = souEu(eu, x.entrevistado_id);
    const pendente = x.status === 'convidada';
    const aberta = pendente || x.status === 'em_andamento';
    if (x.em_ligacao && !minha) return <span className="nota-ao-vivo ent-nota">Abre quando a ligação terminar</span>; // só a pessoa entra na conversa
    const principal = aberta && minha
      ? <Link className="btn btn-primary" href={`/app/entrevistas/${x.id}?de=processo`}><Icone nome="microfone" tamanho={16} />{x.falas > 0 ? 'Continuar' : 'Ligar para a Maia'}</Link>
      : link(x.tem_resultado ? 'Ver resultado' : 'Abrir');
    if (!(gestor && pendente)) return principal;
    return (
      <>
        {principal}
        <div className="menu">
          <button type="button" className="btn btn-ghost btn-icon" aria-label={`Mais ações ${x.convidado_em ? 'do convite' : 'da entrevista'} de ${x.entrevistado ?? 'pessoa'}`} title="Mais ações" aria-haspopup="true" aria-expanded={menu === x.id}
            disabled={ocupado === x.id} onClick={() => setMenu((m) => (m === x.id ? '' : x.id))}
            onKeyDown={(e) => { if (e.key === 'Escape') setMenu(''); }}
            onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMenu(''); }}><Icone nome="mais-acoes" tamanho={20} traco={3} /></button>
          {menu === x.id && (
            <div className="menu-list menu-com-icones" role="menu" onKeyDown={(e) => { if (e.key === 'Escape') setMenu(''); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(''); }}>
              {x.convidado_em && <button type="button" role="menuitem" onClick={() => { setMenu(''); void reenviar(x); }}><Icone nome="refazer" tamanho={18} />Reenviar convite</button>}
              <button type="button" role="menuitem" className="menu-perigo" onClick={() => { setMenu(''); void cancelar(x); }}><Icone nome="lixo" tamanho={18} />{x.convidado_em ? 'Cancelar convite' : 'Cancelar entrevista'}</button>
            </div>
          )}
        </div>
      </>
    );
  }

  const vazioDoFiltro = busca ? `Nenhuma entrevista encontrada para "${termo.trim()}".`
    : filtroAtual === 'revisar' ? 'Nada para revisar.'
    : filtroAtual === 'convites' ? 'Nenhum convite em aberto.'
    : filtroAtual === 'concluidas' ? 'Nenhuma entrevista concluída.'
    : filtroAtual === 'arquivadas' ? 'Nenhuma entrevista arquivada.'
    : 'Nenhuma entrevista ativa neste processo.';

  return (
    <section className="secao-processo secao-entrevistas ent-secao" aria-labelledby="titulo-entrevistas">
      {veOutras && ativas.length > 0 && (
        <div className="ent-contadores">
          <div className="cartao regra-contador ent-contador">
            <span><i className="ponto ponto-maia" />Para revisar</span><strong>{totalPendente}</strong>
            {comPendencia.length > 0 && <button type="button" className="ent-contador-acao" onClick={() => filtrar('revisar')}>{comPendencia.length === 1 ? 'Em 1 entrevista' : `Em ${comPendencia.length} entrevistas`}<Icone nome="avancar" tamanho={14} traco={2} /></button>}
          </div>
          <div className="cartao regra-contador ent-contador"><span><i className="ponto ponto-verde" />Concluídas</span><strong>{concluidas.length}</strong></div>
          <div className="cartao regra-contador ent-contador"><span><i className="ponto ponto-convite" />Convites em aberto</span><strong>{ativas.filter((x) => x.status === 'convidada').length}</strong></div>
          <div className="cartao regra-contador ent-contador"><span><i className="ponto ponto-neutro" />Tempo de conversa</span><strong>{tempoTotal(segundos)}<small>min</small></strong></div>
        </div>
      )}
      {aviso && (
        <div className="aviso retomar" role="status">
          <span>{aviso}</span>
          {arquivadas.length > 0 && filtroAtual !== 'arquivadas' && /arquivada/i.test(aviso) && !/restaurada/i.test(aviso) && <button type="button" className="btn" onClick={() => filtrar('arquivadas')}>Ver arquivadas</button>}
          {ultimoConvite?.aviso === aviso && gestor && !arquivado && <button type="button" className="btn" onClick={() => setConvidando({ finalidade: ultimoConvite.escolhas.finalidade, escolhas: ultimoConvite.escolhas })}>Convidar outra pessoa</button>}
        </div>
      )}
      <div className="cartao lista-pops-cartao ent-cartao">
        <div className="lista-pops-topo ent-topo">
          <h2 id="titulo-entrevistas" className="titulo-com-conta">Entrevistas com a Maia{ativas.length > 0 && <small>{plural(ativas.length, 'entrevista', 'entrevistas')}</small>}</h2>
          {gestor && !arquivado && (
            <div className="secao-acoes">
              {podeIniciarSemConvite(eu) && (
                <button type="button" className="btn" disabled={iniciando} onClick={() => void iniciarAgora()} title="Você mesmo conversa com a Maia sobre este processo, agora, sem convite nem e-mail">
                  <Icone nome="microfone" tamanho={16} />{iniciando ? 'Abrindo…' : 'Iniciar entrevista agora'}
                </button>
              )}
              <button type="button" className="btn btn-maia" onClick={() => setConvidando({})}><Icone nome="mais" />Convidar para entrevista</button>
            </div>
          )}
        </div>
        {lista === null && <p className="lista-pops-vazia">Carregando…</p>}
        {nenhuma && <p className="lista-pops-vazia">{gestor && !arquivado ? 'Nenhuma entrevista registrada. Convide quem executa ou conhece o processo.' : 'Nenhuma entrevista registrada.'}</p>}
        {lista !== null && !nenhuma && (
          <>
            <div className="lista-pops-filtros ent-filtros">
              <div className="segmented filtro-pops ent-filtro" role="tablist" aria-label="Filtrar entrevistas">
                {filtros.map((f) => (
                  <button key={f.id} type="button" role="tab" aria-selected={filtroAtual === f.id} onClick={() => filtrar(f.id)}>{f.rotulo}<span className="conta-aba">{todas.filter(daLista).filter(f.de).length}</span></button>
                ))}
              </div>
              {todas.filter(daLista).length >= BUSCA_A_PARTIR_DE && (
                <label className="campo-busca busca-pops">
                  <Icone nome="busca" tamanho={18} />
                  <span className="sr-only">Buscar pessoa</span>
                  <input type="search" value={termo} placeholder="Buscar pessoa" onChange={(e) => setTermo(e.target.value)} />
                </label>
              )}
            </div>
            {visiveis.length === 0 ? <p className="lista-pops-vazia">{vazioDoFiltro}</p> : (
              <>
                {/* As linhas dividem as mesmas colunas (subgrid): o cabeçalho é a primeira, escondido dos leitores de tela. */}
                <ul className="ent-linhas">
                  <li className="ent-cabecalho" aria-hidden="true"><span>Pessoa</span><span>Entrevista</span><span>Resultado</span><span>Situação</span><span /></li>
                  {visiveis.map((x) => {
                    const nome = x.entrevistado ?? 'Sem entrevistado';
                    return (
                      <li key={x.id} className={`ent-linha${x.arquivado_em ? ' arquivada' : ''}`} data-status={x.status} data-em-ligacao={x.em_ligacao ? 'sim' : undefined} data-arquivada={x.arquivado_em ? 'sim' : undefined}>
                        <div className="ent-pessoa">
                          <span className={`avatar avatar-${corDoAvatar(nome)}`} aria-hidden="true">{iniciais(nome)}</span>
                          <div className="ent-pessoa-texto">
                            <strong>{nome}{souEu(eu, x.entrevistado_id) && <em> (você)</em>}</strong>
                            {x.entrevistado_area && <span className="ent-area">{x.entrevistado_area}</span>}
                            <span className={`ent-finalidade ent-finalidade-${x.finalidade}`}><Icone nome={x.finalidade === 'regras' ? 'balanca' : 'fluxo'} tamanho={13} />{rotuloDaFinalidade(x.finalidade)}</span>
                          </div>
                        </div>
                        <div className="ent-celula ent-quando">{quando(x)}</div>
                        <div className="ent-celula ent-resultado">{resultado(x)}</div>
                        <div className="ent-celula ent-situacao"><SeloSituacao entrevista={x} /></div>
                        <div className="ent-acao">{acao(x)}</div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )}
      </div>
      {convidando && (
        <Convidar processoId={processoId} processoNome={processoNome} indisponiveis={abertas} finalidadeInicial={convidando.finalidade} escolhasIniciais={convidando.escolhas} regrasDisponiveis={regrasDisponiveis} aoConvidar={convidou} aoFechar={() => setConvidando(false)} />
      )}
    </section>
  );
}
