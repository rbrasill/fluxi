'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icone } from '@/components/Icone';
import { IconeIa } from '@/components/IconeIa';
import { mmss } from '@/components/entrevista/Metricas';
import { Etiqueta, Indicador, Indicadores } from '@/components/maia/Indicador';
import { ROTULO_STATUS } from '@/lib/entrevista/topicos';
import { SoAdministradores } from '@/components/SoAdministradores';
import { useAcompanharEntrevistas } from '@/lib/entrevista/acompanhar';
import { ZERO, cotacaoEmReais, dividir, dolares, emDinheiro, emDolar, somar, valor, type Dinheiro } from '@/lib/dinheiro';
import { comparacaoDosRitmos, nomeDoModelo, obterPainelDaMaia, type EntrevistaExcluida, type EntrevistaPainel, type PainelMaia } from '@/lib/maia';

// Painel da Maia (decisão 52, layout da decisão 264), só administradores: os indicadores do período, o resumo por
// mês, o custo de cada entrevista e como a Maia está configurada. Os valores aparecem em reais, pela cotação do
// dólar no dia de cada entrevista. Quem é entrevistado não vê número nenhum: a tela da entrevista é só a ligação
// e o resultado.

const POR_PAGINA = 8;
const PERIODOS = [
  { id: 'tudo', rotulo: 'Todo o período' },
  { id: 'mes', rotulo: 'Este mês' },
  { id: 'anterior', rotulo: 'Mês passado' },
  { id: 'ano', rotulo: 'Este ano' },
] as const;
type Periodo = (typeof PERIODOS)[number]['id'];

const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** O primeiro e o último dia do período (AAAA-MM-DD); sem limite, vazio. */
function limites(p: Periodo): { de?: string; ate?: string } {
  const h = new Date();
  if (p === 'mes') return { de: dia(new Date(h.getFullYear(), h.getMonth(), 1)) };
  if (p === 'anterior') return { de: dia(new Date(h.getFullYear(), h.getMonth() - 1, 1)), ate: dia(new Date(h.getFullYear(), h.getMonth(), 0)) };
  if (p === 'ano') return { de: `${h.getFullYear()}-01-01` };
  return {};
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const minutos = (s: number) => Math.round(s / 60);
const horasEMinutos = (s: number) => { const m = minutos(s); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m} min`; };
const mesDe = (chave: string) => { const d = new Date(`${chave}-15T12:00:00`); const nome = d.toLocaleDateString('pt-BR', { month: 'long' }); return { nome: nome.charAt(0).toUpperCase() + nome.slice(1), ano: d.getFullYear() }; };
// "Em andamento" é só com a pessoa na ligação (decisão 69); fora dela, a entrevista aberta está pausada.
const situacao = (x: EntrevistaPainel) => (x.status === 'em_andamento' ? (x.em_ligacao ? 'Em andamento' : 'Pausada') : ROTULO_STATUS[x.status]);
const CLASSE_DO_SELO: Record<string, string> = { convidada: 'selo-convidada', em_andamento: 'selo-andamento', processando: 'selo-processando', concluida: 'selo-concluida', erro: 'selo-erro' };

type Totais = {
  /** `n`: as entrevistas que existem; `excluidas`: as que saíram, mas cujo tempo e custo continuam (decisão 274). */
  n: number; excluidas: number; realizadas: number; concluidas: number; voz_s: number; consultas: number; voz: Dinheiro; apoio: Dinheiro; analise: Dinheiro; total: Dinheiro;
  // O que as entrevistas produziram e como correram (decisão 266).
  regras: EntrevistaPainel['regras']; etapas: number; mapeamentos: number; pendencias: number; voltaram: number; emPartes: number;
  pessoas: number; processos: number; custoDasRegras: Dinheiro; custoDosMapeamentos: Dinheiro;
  // Como a Maia conduziu (decisão 267): só as entrevistas analisadas depois que a análise passou a avaliar isso.
  conducao: { avaliadas: number; regras: number; pedido: { sim: number; em_parte: number; nao: number }; comportamento: number; recados: { feitos: number; total: number; conversas: number } };
};
function totaisDe(lista: EntrevistaPainel[], excluidas: EntrevistaExcluida[] = []): Totais {
  const t: Totais = {
    n: lista.length, excluidas: excluidas.length, realizadas: lista.length + excluidas.length, concluidas: 0, voz_s: 0, consultas: 0, voz: ZERO, apoio: ZERO, analise: ZERO, total: ZERO,
    regras: { total: 0, confirmadas: 0, descartadas: 0, em_revisao: 0 }, etapas: 0, mapeamentos: 0, pendencias: 0, voltaram: 0, emPartes: 0,
    pessoas: new Set(lista.map((x) => x.entrevistado_id).filter(Boolean)).size, processos: new Set(lista.map((x) => x.processo_id).filter(Boolean)).size,
    custoDasRegras: ZERO, custoDosMapeamentos: ZERO,
    conducao: { avaliadas: 0, regras: 0, pedido: { sim: 0, em_parte: 0, nao: 0 }, comportamento: 0, recados: { feitos: 0, total: 0, conversas: 0 } },
  };
  for (const x of lista) {
    const custo = emDinheiro(x.custo_total_usd, x.cotacao);
    t.regras = { total: t.regras.total + x.regras.total, confirmadas: t.regras.confirmadas + x.regras.confirmadas, descartadas: t.regras.descartadas + x.regras.descartadas, em_revisao: t.regras.em_revisao + x.regras.em_revisao };
    if (x.finalidade === 'regras') t.custoDasRegras = somar(t.custoDasRegras, custo);
    else if (x.etapas > 0) { t.etapas += x.etapas; t.mapeamentos++; t.custoDosMapeamentos = somar(t.custoDosMapeamentos, custo); }
    t.pendencias += x.pendencias;
    if (x.voltou) t.voltaram++;
    if (x.sessoes > 1) t.emPartes++;
    const c = x.conducao, tc = t.conducao;
    if (c) {
      tc.avaliadas++;
      if (c.pedido) tc.pedido[c.pedido]++;
      if (c.comportamento) { tc.regras++; if (c.comportamento === 'sim') tc.comportamento++; }
      if (c.recados) { tc.recados.feitos += c.recados.feitos; tc.recados.total += c.recados.total; tc.recados.conversas++; }
    }
    if (x.status === 'concluida') t.concluidas++;
    t.voz_s += x.duracao_s;
    t.consultas += x.consultas;
    t.voz = somar(t.voz, emDinheiro(x.custo_voz_usd, x.cotacao));
    t.apoio = somar(t.apoio, emDinheiro(x.custo_consultas_usd, x.cotacao));
    t.analise = somar(t.analise, emDinheiro(x.custo_analise_usd, x.cotacao));
    t.total = somar(t.total, emDinheiro(x.custo_total_usd, x.cotacao));
  }
  // As excluídas entram só no tempo e no custo: o resultado e a condução saíram com a conversa.
  for (const x of excluidas) {
    t.voz_s += x.duracao_s;
    t.consultas += x.consultas;
    t.voz = somar(t.voz, emDinheiro(x.custo_voz_usd, x.cotacao));
    t.apoio = somar(t.apoio, emDinheiro(x.custo_consultas_usd, x.cotacao));
    t.analise = somar(t.analise, emDinheiro(x.custo_analise_usd, x.cotacao));
    t.total = somar(t.total, emDinheiro(x.custo_total_usd, x.cotacao));
  }
  return t;
}

/** Os números de página a mostrar: todos quando são poucos; senão, o começo, o fim e a vizinhança da atual. */
function paginasVisiveis(total: number, atual: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const perto = new Set([1, total, atual - 1, atual, atual + 1].filter((p) => p >= 1 && p <= total));
  const saida: (number | '…')[] = [];
  let anterior = 0;
  for (const p of [...perto].sort((a, b) => a - b)) { if (p - anterior > 1) saida.push('…'); saida.push(p); anterior = p; }
  return saida;
}

export default function PainelMaiaPage() {
  return <SoAdministradores titulo="O Painel da Maia"><ConteudoPainel /></SoAdministradores>;
}

function ConteudoPainel() {
  const [p, setP] = useState<PainelMaia | null>(null);
  const [erro, setErro] = useState('');
  const [periodo, setPeriodo] = useState<Periodo>('tudo');
  const [busca, setBusca] = useState('');
  const [recentesPrimeiro, setRecentesPrimeiro] = useState(true);
  const [pagina, setPagina] = useState(1);
  useEffect(() => { obterPainelDaMaia().then(setP).catch((e) => setErro(e instanceof Error ? e.message : 'O painel não foi carregado. Atualize a página para tentar de novo.')); }, []);
  // A situação de cada entrevista se atualiza sozinha (decisão 69); se a consulta falhar, fica o que já estava.
  useAcompanharEntrevistas(p?.entrevistas ?? null, () => obterPainelDaMaia().then(setP).catch(() => {}));

  const doPeriodo = useMemo(() => {
    const { de, ate } = limites(periodo);
    return (p?.entrevistas ?? []).filter((x) => (!de || x.dia >= de) && (!ate || x.dia <= ate));
  }, [p, periodo]);
  const excluidasDoPeriodo = useMemo(() => {
    const { de, ate } = limites(periodo);
    return (p?.excluidas ?? []).filter((x) => (!de || x.dia >= de) && (!ate || x.dia <= ate));
  }, [p, periodo]);
  const encontradas = useMemo(() => {
    const termo = semAcento(busca.trim());
    const lista = termo ? doPeriodo.filter((x) => semAcento(`${x.tema} ${x.entrevistado ?? ''} ${x.processo ?? ''}`).includes(termo)) : doPeriodo;
    return [...lista].sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1) * (recentesPrimeiro ? 1 : -1));
  }, [doPeriodo, busca, recentesPrimeiro]);
  useEffect(() => { setPagina(1); }, [periodo, busca, recentesPrimeiro]);

  const cabecalho = (ativa?: boolean) => (
    <header className="pm-topo">
      <div>
        <p className="pm-sobrelinha"><IconeIa tipo="etapa" tamanho={16} />Sua assistente de entrevistas</p>
        <h1>Painel da Maia{ativa !== undefined && <span className={`estado-publica${ativa ? ' online' : ''}`}>{ativa ? 'Ativa' : 'Voz não configurada'}</span>}</h1>
        <p className="pm-resumo">Acompanhe as entrevistas e veja quanto cada uma custa.</p>
        <p className="pm-aviso"><Icone nome="escudo" tamanho={16} />Só administradores veem este painel. Quem é entrevistado vê só a ligação e o resultado.</p>
      </div>
      {p && (
        <label className="pm-periodo">
          <span className="sr-only">Período</span>
          <Icone nome="calendario" tamanho={16} />
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
            {PERIODOS.map((x) => <option key={x.id} value={x.id}>{x.rotulo}</option>)}
          </select>
          <Icone nome="seta-baixo" tamanho={14} />
        </label>
      )}
    </header>
  );
  if (erro) return <div className="page pm">{cabecalho()}<div className="aviso erro" role="alert">{erro}</div></div>;
  if (!p) return <div className="page pm">{cabecalho()}<p className="form-etapa" role="status"><span className="spinner" />Carregando…</p></div>;

  const { configuracao: c, cotacao } = p;
  const t = totaisDe(doPeriodo, excluidasDoPeriodo);
  const tExcluidas = totaisDe([], excluidasDoPeriodo);
  // Os meses em que houve entrevista, do mais recente para o mais antigo.
  const doMes = <T extends { dia: string }>(lista: T[], chave: string) => lista.filter((x) => x.dia.slice(0, 7) === chave);
  const meses = [...new Set([...doPeriodo, ...excluidasDoPeriodo].map((x) => x.dia.slice(0, 7)))].sort().reverse()
    .map((chave) => ({ chave, ...mesDe(chave), ...totaisDe(doMes(doPeriodo, chave), doMes(excluidasDoPeriodo, chave)) }));
  const mesAtual = dia(new Date()).slice(0, 7);
  const totalDePaginas = Math.max(1, Math.ceil(encontradas.length / POR_PAGINA));
  const atual = Math.min(pagina, totalDePaginas);
  const daPagina = encontradas.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);
  const noPeriodo = periodo === 'tudo' ? '' : ' no período';

  return (
    <div className="page pm">
      {cabecalho(c.ativa)}

      <Indicadores>
        <Indicador rotulo="Entrevistas realizadas" icone="conversa" valor={t.realizadas}>
          {t.realizadas > 0 && <><Icone nome="check" tamanho={14} /><b className="pm-ok">{plural(t.concluidas, 'concluída', 'concluídas')}</b>{t.excluidas > 0 && <> · {plural(t.excluidas, 'excluída', 'excluídas')}</>}{noPeriodo}</>}
        </Indicador>
        <Indicador rotulo="Tempo de conversa" icone="relogio" valor={<>{minutos(t.voz_s)}<small> min</small></>}>
          {t.realizadas > 0 && <>{horasEMinutos(t.voz_s)} de voz · média de {minutos(t.voz_s / t.realizadas)} min</>}
        </Indicador>
        <Indicador rotulo="Custo de voz" icone="onda" valor={valor(t.voz)}>
          Ligações com a Maia <Etiqueta>{dolares(c.preco_voz_usd_min)} / min</Etiqueta>
        </Indicador>
        <Indicador rotulo="Consultas durante a conversa" icone="livro" valor={t.consultas}>
          {valor(t.apoio)} em consultas e supervisão
        </Indicador>
        <Indicador rotulo="Análises das entrevistas" icone="documento" valor={valor(t.analise)}>
          Resumos e resultados gerados
        </Indicador>
        <Indicador rotulo="Custo total" icone="moeda" destaque valor={valor(t.total)}>
          {t.realizadas > 0 && <><b>{valor(dividir(t.total, t.realizadas))}</b> por entrevista, em média{emDolar(t.total) && <> · {emDolar(t.total)}</>}</>}
        </Indicador>
      </Indicadores>

      {t.n > 0 && (
        <section className="pm-grupo" aria-labelledby="pm-resultado">
          <h2 id="pm-resultado">O que as entrevistas produziram</h2>
          <Indicadores>
            <Indicador rotulo="Regras de negócio sugeridas" icone="balanca" valor={t.regras.total}>
              {t.regras.total > 0 ? <><b className="pm-ok">{plural(t.regras.confirmadas, 'confirmada', 'confirmadas')}</b> · {plural(t.regras.descartadas, 'descartada', 'descartadas')} · {t.regras.em_revisao} em revisão</> : 'Nenhuma conversa de regras no período'}
            </Indicador>
            <Indicador rotulo="Etapas mapeadas" icone="fluxo" valor={t.etapas}>
              {t.mapeamentos > 0 ? <>Média de {Math.round(t.etapas / t.mapeamentos)} por mapeamento · {plural(t.mapeamentos, 'mapeamento', 'mapeamentos')}</> : 'Nenhum mapeamento no período'}
            </Indicador>
            <Indicador rotulo="Custo por regra confirmada" icone="moeda" valor={t.regras.confirmadas > 0 ? valor(dividir(t.custoDasRegras, t.regras.confirmadas)) : '—'}>
              {t.etapas > 0 ? <><b>{valor(dividir(t.custoDosMapeamentos, t.etapas))}</b> por etapa mapeada</> : 'Custo das conversas de regras dividido pelas regras confirmadas'}
            </Indicador>
            <Indicador rotulo="Pendências em aberto" icone="duvida" valor={t.pendencias}>
              {t.voltaram} de {plural(t.n, 'entrevista teve', 'entrevistas tiveram')} retorno para completar
            </Indicador>
            <Indicador rotulo="Conversas em mais de uma sessão" icone="pausa" valor={<>{t.emPartes}<small> de {t.n}</small></>}>
              Por pausa, queda da ligação ou retorno
            </Indicador>
            <Indicador rotulo="Cobertura" icone="pessoas" valor={<>{t.processos}<small> {t.processos === 1 ? 'processo' : 'processos'}</small></>}>
              {plural(t.pessoas, 'pessoa entrevistada', 'pessoas entrevistadas')}
            </Indicador>
          </Indicadores>
        </section>
      )}

      {t.n > 0 && <ConducaoDaMaia c={t.conducao} n={t.n} />}

      {t.n > 0 && c.aceita_ritmo && <RitmoDasConversas lista={doPeriodo} />}

      {meses.length > 0 && (
        <section className="pm-cartao" aria-labelledby="pm-meses">
          <div className="pm-cartao-topo">
            <div>
              <h2 id="pm-meses">Por mês</h2>
              <p>Quanto cada mês consumiu.</p>
            </div>
            <a className="pm-link" href="#pm-configuracao">Entender os custos<Icone nome="seta-direita" tamanho={16} /></a>
          </div>
          <div className="tabela-rolagem">
            <table className="pm-tabela">
              <thead>
                <tr>
                  <th scope="col">Mês</th><th scope="col" className="col-num">Entrevistas</th><th scope="col" className="col-num">Tempo de voz</th>
                  <th scope="col" className="col-num">Voz</th><th scope="col" className="col-num">Consultas</th><th scope="col" className="col-num">Análises</th><th scope="col" className="col-num">Custo total</th>
                </tr>
              </thead>
              <tbody>
                {meses.map((m) => (
                  <tr key={m.chave}>
                    <th scope="row"><span className="pm-mes"><Icone nome="calendario" tamanho={16} />{m.nome} <span className="pm-suave">{m.ano}</span>{m.chave === mesAtual && <Etiqueta tom="indigo">Mês atual</Etiqueta>}</span></th>
                    <td className="col-num">{m.realizadas}</td>
                    <td className="col-num">{minutos(m.voz_s)} min</td>
                    <td className="col-num">{valor(m.voz)}</td>
                    <td className="col-num">{valor(m.apoio)}</td>
                    <td className="col-num">{valor(m.analise)}</td>
                    <td className="col-num"><strong>{valor(m.total)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pm-nota">
            <Icone nome="info" tamanho={15} />
            {cotacao.hoje
              ? <>Valores em reais, pela cotação oficial do dólar (PTAX do Banco Central) no dia de cada entrevista. PTAX de {new Date(`${cotacao.hoje.dia}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}: {cotacaoEmReais(cotacao.hoje.brl)}.{cotacao.indisponivel ? ' A cotação de hoje não está disponível agora.' : ''} Pode haver pequenas diferenças por arredondamento.</>
              : <>A cotação do dólar não está disponível agora, por isso os valores estão em dólar (US$).</>}
          </p>
        </section>
      )}

      <section className="pm-cartao" aria-labelledby="pm-entrevistas">
        <div className="pm-cartao-topo">
          <div>
            <h2 id="pm-entrevistas">Entrevistas<span className="pm-conta">{doPeriodo.length}</span></h2>
            <p>Cada conversa, com o tempo e o custo detalhado.</p>
          </div>
          {doPeriodo.length > 0 && (
            <label className="campo-busca pm-busca">
              <span className="sr-only">Buscar entrevista ou pessoa</span>
              <Icone nome="busca" tamanho={16} />
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar entrevista ou pessoa" />
            </label>
          )}
        </div>
        {doPeriodo.length === 0 ? (
          <p className="pm-vazio">{p.entrevistas.length === 0 ? 'Nenhuma entrevista ainda. Convide alguém a partir de um processo para começar.' : 'Nenhuma entrevista neste período.'}</p>
        ) : encontradas.length === 0 ? (
          <p className="pm-vazio" role="status">Nenhuma entrevista encontrada para “{busca.trim()}”.</p>
        ) : (
          <>
            <div className="tabela-rolagem">
              <table className="pm-tabela pm-tabela-entrevistas">
                <thead>
                  <tr>
                    <th scope="col">Entrevista</th>
                    <th scope="col" aria-sort={recentesPrimeiro ? 'descending' : 'ascending'}>
                      <button type="button" className="pm-ordenar" onClick={() => setRecentesPrimeiro((v) => !v)} title={recentesPrimeiro ? 'Mostrar as mais antigas primeiro' : 'Mostrar as mais recentes primeiro'}>
                        Data<Icone nome={recentesPrimeiro ? 'seta-para-baixo' : 'seta-cima'} tamanho={13} />
                      </button>
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col">Resultado</th>
                    <th scope="col" className="col-num">Duração</th><th scope="col" className="col-num">Voz</th><th scope="col" className="col-num">Consultas</th><th scope="col" className="col-num">Análise</th><th scope="col" className="col-num">Total</th>
                    <th scope="col"><span className="sr-only">Abrir</span></th>
                  </tr>
                </thead>
                <tbody>
                  {daPagina.map((x) => (
                    <tr key={x.id}>
                      <th scope="row">
                        <Link href={`/app/maia/${x.id}`}>{x.tema || 'Entrevista'}</Link>
                        <small>{x.entrevistado ?? 'Sem entrevistado'}{x.processo && x.processo !== x.tema ? ` · ${x.processo}` : ''}{x.finalidade === 'regras' ? ' · Regras de negócio' : ''}</small>
                      </th>
                      <td>{dataCurta(x.criado_em)}<small>{hora(x.criado_em)}</small></td>
                      <td>
                        <span className={`selo-status ${x.em_ligacao ? 'selo-ao-vivo' : CLASSE_DO_SELO[x.status] ?? ''}`}>{situacao(x)}</span>
                        {x.arquivada || x.erros ? <small>{[x.arquivada ? 'Arquivada' : '', x.erros ? plural(x.erros, 'erro', 'erros') : ''].filter(Boolean).join(' · ')}</small> : null}
                      </td>
                      <td>
                        {x.regras.total > 0 ? <>{plural(x.regras.total, 'regra', 'regras')}<small>{plural(x.regras.confirmadas, 'confirmada', 'confirmadas')}</small></>
                          : x.etapas > 0 ? <>{plural(x.etapas, 'etapa', 'etapas')}<small>{plural(x.pendencias, 'pendência', 'pendências')}</small></>
                          : '—'}
                      </td>
                      <td className="col-num">{x.duracao_s ? mmss(x.duracao_s) : '—'}<small>{plural(x.sessoes, 'sessão', 'sessões')}</small></td>
                      <td className="col-num">{valor(emDinheiro(x.custo_voz_usd, x.cotacao))}</td>
                      <td className="col-num">{x.consultas}<small>{valor(emDinheiro(x.custo_consultas_usd, x.cotacao))}</small></td>
                      <td className="col-num">{valor(emDinheiro(x.custo_analise_usd, x.cotacao))}</td>
                      <td className="col-num"><strong>{valor(emDinheiro(x.custo_total_usd, x.cotacao))}</strong></td>
                      <td className="pm-abrir"><Link href={`/app/maia/${x.id}`} aria-label={`Ver os custos de ${x.tema || 'Entrevista'}`}><Icone nome="avancar" tamanho={16} /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pm-paginacao">
              <span role="status">{(atual - 1) * POR_PAGINA + 1}–{Math.min(atual * POR_PAGINA, encontradas.length)} de {plural(encontradas.length, 'entrevista', 'entrevistas')}</span>
              {totalDePaginas > 1 && (
                <nav aria-label="Páginas das entrevistas">
                  <button type="button" onClick={() => setPagina(atual - 1)} disabled={atual === 1} aria-label="Página anterior"><Icone nome="voltar" tamanho={16} /></button>
                  {paginasVisiveis(totalDePaginas, atual).map((n, i) => n === '…'
                    ? <span key={`r${i}`} aria-hidden="true">…</span>
                    : <button key={n} type="button" onClick={() => setPagina(n)} aria-current={n === atual ? 'page' : undefined} aria-label={`Página ${n}`}>{n}</button>)}
                  <button type="button" onClick={() => setPagina(atual + 1)} disabled={atual === totalDePaginas} aria-label="Próxima página"><Icone nome="avancar" tamanho={16} /></button>
                </nav>
              )}
            </div>
          </>
        )}
        {tExcluidas.excluidas > 0 && (
          <p className="pm-nota">
            <Icone nome="info" tamanho={15} />
            {tExcluidas.excluidas === 1 ? 'Mais 1 entrevista excluída' : `Mais ${tExcluidas.excluidas} entrevistas excluídas`}, com {valor(tExcluidas.total)} de custo. Ela{tExcluidas.excluidas === 1 ? ' saiu' : 's saíram'} da lista, mas o custo continua nos totais.
          </p>
        )}
      </section>

      <section className="pm-cartao" id="pm-configuracao" aria-labelledby="pm-config-titulo">
        <div className="pm-cartao-topo">
          <div>
            <h2 id="pm-config-titulo"><IconeIa tipo="etapa" tamanho={20} />Como a Maia está configurada<Etiqueta>Em uso</Etiqueta></h2>
            <p>Os modelos e as regras que orientam cada entrevista.</p>
          </div>
        </div>
        <div className="pm-config">
          <div>
            <h3><Icone nome="microfone" tamanho={18} />Voz e conversa</h3>
            <dl>
              <div><dt>Modelo de voz<Etiqueta>{nomeDoModelo(c.modelo_voz)}</Etiqueta></dt><dd>Voz “{c.voz}”. {dolares(c.preco_voz_usd_min)} por minuto de ligação, cobrado por segundo.{c.aceita_ritmo ? ' O ritmo (calma, equilibrada ou ágil) é escolhido em cada entrevista.' : ''}</dd></div>
              <div><dt>Consultas em tempo real<Etiqueta>{nomeDoModelo(c.modelo_consulta)}</Etiqueta></dt><dd>Tira dúvidas de conhecimento geral quando a Maia diz “deixa eu ver aqui”. Até {c.max_consultas} por sessão.</dd></div>
              {c.modelo_acompanhamento && <div><dt>Acompanhamento da entrevista<Etiqueta>{nomeDoModelo(c.modelo_acompanhamento)}</Etiqueta></dt><dd>Acompanha a conversa e sugere à Maia uma pergunta por vez, sem interromper a pessoa.</dd></div>}
            </dl>
          </div>
          <div>
            <h3><Icone nome="documento" tamanho={18} />Análise e resultado</h3>
            <dl>
              <div><dt>Conferência antes de encerrar<Etiqueta>{nomeDoModelo(c.modelo_supervisor)}</Etiqueta></dt><dd>Verifica se a entrevista cobriu os pontos importantes. Só no mapeamento de processo.</dd></div>
              <div><dt>Análise ao final<Etiqueta>{nomeDoModelo(c.modelo_analise)}</Etiqueta></dt><dd>Organiza o mapeamento do processo ou as regras de negócio e o que ficou em aberto.</dd></div>
            </dl>
            <p className="pm-certo"><Icone nome="check" tamanho={16} />O resultado fica disponível ao concluir a entrevista.</p>
          </div>
        </div>
        <ul className="pm-limites">
          <li><Icone nome="relogio" tamanho={20} /><div><strong>Até {c.sessao_min} minutos por sessão</strong><span>A ligação pausa sozinha depois de {c.inatividade_min} minutos sem ninguém falar. Dá para retomar depois.</span></div></li>
          <li><Icone nome="conversa" tamanho={20} /><div><strong>Encerrar ou pausar por voz</strong><span>Diga “{c.frase_final.toLowerCase()}” para finalizar ou “{c.frase_pausa.toLowerCase()}” para pausar.</span></div></li>
        </ul>
        <details className="pm-mais">
          <summary>Ver apresentação e objetivos da Maia<Icone nome="seta-baixo" tamanho={16} /></summary>
          <dl>
            <div><dt>Apresentação</dt><dd>“{c.apresentacao}.” O nome da empresa é dito como se fala: “Ínqui”.</dd></div>
            {(c.finalidades ?? []).map((f) => (
              <div key={f.id}><dt>{f.rotulo}{f.ligada ? '' : ' (ainda desligada)'}</dt><dd>{f.resumo} A Maia cobre: {f.topicos.join(', ').toLowerCase()}.</dd></div>
            ))}
            <div><dt>Onde mudar</dt><dd>A voz e os modelos mudam por variáveis na Vercel: INCFLOW_VOZ_ENTREVISTA, INCFLOW_MODELO_VOZ, INCFLOW_MODELO_ANALISE, INCFLOW_MODELO_SUPERVISOR, INCFLOW_MODELO_CONSULTA, INCFLOW_MODELO_ACOMPANHAMENTO e INCFLOW_MODELO_FLUXO. O jeito de conversar, os limites e as frases ficam no código.</dd></div>
          </dl>
        </details>
      </section>
    </div>
  );
}

/** Os três ritmos da conversa lado a lado (decisão 290): quanto duram, quanto custam e como a conversa corre em cada um. */
function RitmoDasConversas({ lista }: { lista: EntrevistaPainel[] }) {
  const ritmos = comparacaoDosRitmos(lista);
  const umaCasa = (x: number) => x.toFixed(1).replace('.', ',');
  const comRitmo = lista.filter((x) => x.ligacoes.some((l) => l.ritmo && l.duracao_s > 0)).length;
  return (
    <section className="pm-cartao" aria-labelledby="pm-ritmo">
      <div className="pm-cartao-topo">
        <div>
          <h2 id="pm-ritmo">Ritmo da conversa</h2>
          <p>Médias por entrevista em cada ritmo.</p>
        </div>
      </div>
      {comRitmo === 0 ? <p className="pm-nota">Nenhuma entrevista com ritmo registrado.</p> : (
        <>
          <div className="tabela-rolagem">
            <table className="pm-tabela">
              <thead>
                <tr>
                  <th scope="col">Ritmo</th><th scope="col" className="col-num">Entrevistas</th><th scope="col" className="col-num">Tempo de voz</th><th scope="col" className="col-num">Voz</th>
                  <th scope="col" className="col-num">Demora da Maia</th><th scope="col" className="col-num">Custo da espera</th><th scope="col" className="col-num">Falas por cima</th>
                </tr>
              </thead>
              <tbody>
                {ritmos.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.nome}</th>
                    <td className="col-num">{r.entrevistas}</td>
                    <td className="col-num">{r.entrevistas ? `${umaCasa(r.duracao_s / 60 / r.entrevistas)} min` : '—'}</td>
                    <td className="col-num">{r.entrevistas ? valor(dividir(r.voz, r.entrevistas)) : '—'}</td>
                    <td className="col-num">{r.respostas ? `${umaCasa(r.espera_ms / r.respostas / 1000)} s` : '—'}</td>
                    <td className="col-num">{r.respostas ? valor(dividir(r.espera, r.entrevistas)) : '—'}</td>
                    <td className="col-num">{r.entrevistas ? `${umaCasa(r.sobreposicoes / (r.duracao_s / 60))} por min` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pm-nota">
            <Icone nome="info" tamanho={15} />
            <span>O custo da espera é o tempo até a Maia responder, pelo preço da voz. Quem trocou de ritmo conta em cada um, só com aquela parte.{comRitmo < lista.length && ` ${comRitmo} de ${plural(lista.length, 'entrevista tem', 'entrevistas têm')} ritmo registrado.`}</span>
          </p>
        </>
      )}
    </section>
  );
}

/**
 * Como a Maia conduziu as conversas (decisão 267): se perguntou sobre o pedido de quem convidou, se fez a pergunta
 * de comportamento nas conversas de regras e quantas perguntas do supervisor levou à pessoa. Quem avalia é a análise
 * do fim da conversa; as entrevistas analisadas antes disso ficam de fora da conta.
 */
function ConducaoDaMaia({ c, n }: { c: Totais['conducao']; n: number }) {
  const comPedido = c.pedido.sim + c.pedido.em_parte + c.pedido.nao;
  const de = (x: number, total: number) => (total > 0 ? <>{x}<small> de {total}</small></> : '—');
  return (
    <section className="pm-grupo" aria-labelledby="pm-conducao">
      <h2 id="pm-conducao">Como a Maia conduziu</h2>
      <Indicadores>
        <Indicador rotulo="Pedido de quem convidou perguntado" icone="alvo" valor={de(c.pedido.sim, comPedido)}>
          {comPedido > 0 ? <>{c.pedido.em_parte} em parte · {plural(c.pedido.nao, 'não perguntado', 'não perguntados')}</> : 'Nenhuma conversa avaliada com pedido no convite'}
        </Indicador>
        <Indicador rotulo="Pergunta de comportamento feita" icone="pessoas" valor={de(c.comportamento, c.regras)}>
          {c.regras > 0 ? 'Nas conversas de regras de negócio' : 'Nenhuma conversa de regras avaliada'}
        </Indicador>
        <Indicador rotulo="Perguntas do supervisor feitas" icone="conversa" valor={de(c.recados.feitos, c.recados.total)}>
          {c.recados.conversas > 0 ? <>Em {plural(c.recados.conversas, 'conversa com recado', 'conversas com recado')}</> : 'Nenhum recado nas conversas avaliadas'}
        </Indicador>
      </Indicadores>
      {c.avaliadas < n && (
        <p className="pm-nota pm-nota-solta">
          <Icone nome="info" tamanho={15} />
          {c.avaliadas === 0
            ? 'Estes números começam a aparecer com as próximas entrevistas. As já analisadas não têm essa avaliação.'
            : <>Avaliado em {c.avaliadas} de {plural(n, 'entrevista', 'entrevistas')}. As analisadas antes desta medição ficam de fora.</>}
        </p>
      )}
    </section>
  );
}
