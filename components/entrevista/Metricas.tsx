'use client';
import { useState } from 'react';
import { Icone } from '@/components/Icone';
import { Etiqueta, Indicador, Indicadores } from '@/components/maia/Indicador';
import { dividir, dolares, emDinheiro, emDolar, valor } from '@/lib/dinheiro';
import { nomeDoModelo } from '@/lib/maia';
import { PRECO_VOZ_USD_MIN, RITMOS, ligacoesDe, resumoMetricas, type Conducao, type Consulta, type Metricas } from '@/lib/entrevista/topicos';

// Indicadores, custos e diagnóstico de uma entrevista (decisão 52): aparecem só no Painel da Maia, para
// administradores. Quem é entrevistado vê a ligação e o resultado, sem número nenhum.

export const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const seg = (ms?: number | null) => (ms === undefined || ms === null ? '—' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);

/** Resposta da Maia que demora mais do que isto conta como lenta. */
const RESPOSTA_LENTA_S = 2;
const tantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O que a conversa produziu, como o Painel da Maia devolve (decisão 266). */
export type ResultadoDaConversa = { finalidade: 'processo' | 'regras'; etapas: number; pendencias: number; regras: { total: number; confirmadas: number; descartadas: number; em_revisao: number } };

/**
 * Os custos da entrevista em cartões (decisão 264), em reais pela cotação do dólar no dia da entrevista, e o que
 * ela produziu (decisão 266): o custo total vem com o custo por resultado e por minuto de conversa.
 */
export function CustosDaEntrevista({ metricas, cotacao, resultado }: { metricas: Metricas; cotacao: number | null; resultado?: ResultadoDaConversa | null }) {
  const r = resumoMetricas(metricas);
  const total = emDinheiro(r.custo_total_usd, cotacao);
  const sessoes = metricas.sessoes ?? 1;
  const a = metricas.analise;
  const minutos = (metricas.duracao_s ?? 0) / 60;
  const apoio = [
    tantos(r.consultas, 'consulta', 'consultas'),
    r.conferencia ? '1 conferência' : '',
    r.acompanhamento ? tantos(r.acompanhamento.recados, 'recado do supervisor', 'recados do supervisor') : '',
  ].filter(Boolean).join(' · ');
  const deRegras = !!resultado && resultado.regras.total > 0;
  // O custo por resultado: por regra confirmada; sem nenhuma confirmada ainda, por regra sugerida; no mapeamento, por etapa.
  const porResultado = !resultado ? null
    : resultado.regras.confirmadas > 0 ? { por: 'por regra confirmada', n: resultado.regras.confirmadas }
    : resultado.regras.total > 0 ? { por: 'por regra sugerida', n: resultado.regras.total }
    : resultado.etapas > 0 ? { por: 'por etapa mapeada', n: resultado.etapas } : null;
  return (
    <>
      <Indicadores colunas={2}>
        <Indicador rotulo="Custo total" icone="moeda" destaque valor={valor(total)}>
          {porResultado && <><b>{valor(dividir(total, porResultado.n))}</b> {porResultado.por} · </>}
          {minutos >= 1 && <>{valor(dividir(total, minutos))} por minuto</>}
          {emDolar(total) && <> · {emDolar(total)}</>}
        </Indicador>
        <Indicador rotulo="Resultado da conversa" icone={deRegras ? 'balanca' : 'fluxo'}
          valor={!resultado ? '—' : deRegras ? <>{resultado.regras.total}<small> {resultado.regras.total === 1 ? 'regra sugerida' : 'regras sugeridas'}</small></> : resultado.etapas > 0 ? <>{resultado.etapas}<small> {resultado.etapas === 1 ? 'etapa mapeada' : 'etapas mapeadas'}</small></> : '—'}>
          {!resultado ? 'Buscando o resultado…'
            : deRegras ? <><b className="pm-ok">{tantos(resultado.regras.confirmadas, 'confirmada', 'confirmadas')}</b> · {tantos(resultado.regras.descartadas, 'descartada', 'descartadas')} · {resultado.regras.em_revisao} em revisão</>
            : resultado.etapas > 0 ? <>{tantos(resultado.pendencias, 'pendência em aberto', 'pendências em aberto')}</>
            : resultado.finalidade === 'regras' ? 'A conversa não sugeriu regras' : 'O resultado ainda não foi gerado'}
        </Indicador>
      </Indicadores>
      <Indicadores colunas={3}>
        <Indicador rotulo="Custo de voz" icone="onda" valor={valor(emDinheiro(r.custo_voz_usd, cotacao))}>
          {mmss(metricas.duracao_s ?? 0)} · {tantos(sessoes, 'sessão', 'sessões')} <Etiqueta>{dolares(PRECO_VOZ_USD_MIN)} / min</Etiqueta>
        </Indicador>
        <Indicador rotulo="Consultas e supervisão" icone="livro" valor={valor(emDinheiro(r.custo_consultas_usd, cotacao))}>
          {apoio}
        </Indicador>
        <Indicador rotulo="Análise ao final" icone="documento" valor={a ? valor(emDinheiro(r.custo_analise_usd, cotacao)) : '—'}>
          {a ? ((a.vezes ?? 1) > 1 ? `${a.vezes} análises` : '1 análise') : 'A análise ainda não rodou'}
        </Indicador>
      </Indicadores>
    </>
  );
}

const PEDIDO: Record<'sim' | 'em_parte' | 'nao', { valor: string; apoio: string }> = {
  sim: { valor: 'Perguntado', apoio: 'A Maia tratou todos os pontos do convite' },
  em_parte: { valor: 'Em parte', apoio: 'A Maia tratou só alguns pontos do convite' },
  nao: { valor: 'Não perguntado', apoio: 'A Maia não tratou os pontos do convite' },
};

/** Como a Maia conduziu (decisão 267): o pedido de quem convidou, a pergunta de comportamento e os recados que ela usou. */
function medidasDaConducao(c: Conducao) {
  const medidas: { rotulo: string; valor: string; apoio?: string; explica: string }[] = [
    { rotulo: 'Pedido de quem convidou', valor: c.pedido ? PEDIDO[c.pedido].valor : 'Sem pedido', apoio: c.pedido ? PEDIDO[c.pedido].apoio : 'O convite não trouxe pontos para abordar', explica: 'Se a Maia perguntou sobre os pontos que quem convidou pediu para abordar' },
  ];
  if (c.comportamento) medidas.push({ rotulo: 'Pergunta de comportamento', valor: c.comportamento === 'sim' ? 'Feita' : 'Não feita', apoio: 'Postura, comunicação, cuidado e sigilo de quem executa', explica: 'Se a Maia perguntou sobre as regras de comportamento do processo' });
  if (c.recados) medidas.push({ rotulo: 'Perguntas do supervisor feitas', valor: `${c.recados.feitos} de ${c.recados.total}`, apoio: 'Das que chegaram à Maia, quantas ela levou à pessoa', explica: 'O supervisor manda perguntas à Maia durante a conversa; aqui, quantas ela de fato fez' });
  return medidas;
}

/** Como a conversa correu (os indicadores da especificação de voz full duplex): tempos, falas e apoio do supervisor. */
export function IndicadoresDaConversa({ metricas, voltou = false, conducao = null }: { metricas: Metricas; voltou?: boolean; conducao?: Conducao | null }) {
  const r = resumoMetricas(metricas);
  const pct = (x?: number) => (x === undefined ? '—' : `${Math.round(x * 100)}%`);
  const reacoes = metricas.reacao_ms ?? [];
  const lentas = reacoes.filter((x) => x > RESPOSTA_LENTA_S * 1000).length;
  const sessoes = metricas.sessoes ?? 1;
  const medidas: { rotulo: string; valor: string; apoio?: string; explica: string }[] = [
    ...(conducao ? medidasDaConducao(conducao) : []),
    // A mediana da reação dá zero em quase toda conversa: o que informa é quantas respostas demoraram (decisão 266).
    { rotulo: 'Respostas lentas da Maia', valor: reacoes.length ? `${lentas} de ${reacoes.length}` : '—', apoio: r.reacao_max_ms !== undefined ? `Acima de ${RESPOSTA_LENTA_S} s · maior espera: ${seg(r.reacao_max_ms)}` : undefined, explica: 'Do fim da fala da pessoa ao início da resposta da Maia, sem contar os sinais de escuta' },
    { rotulo: 'Sessões de voz', valor: String(sessoes), apoio: [metricas.pausas ? tantos(metricas.pausas, 'pausa', 'pausas') : '', voltou ? 'voltou para completar' : '', sessoes > 1 && !metricas.pausas && !voltou ? 'a ligação caiu ou foi retomada' : '', sessoes <= 1 ? 'sem pausa nem queda' : ''].filter(Boolean).join(' · '), explica: 'Quantas ligações a conversa teve: mais de uma quando houve pausa, queda ou retorno para completar' },
    { rotulo: 'Falas por cima da Maia', valor: `${r.sobreposicoes} de ${r.falas_pessoa}`, apoio: tantos(r.falas_ia, 'resposta da Maia', 'respostas da Maia'), explica: 'Vezes em que a pessoa falou enquanto a Maia falava ou numa pausa curta dela' },
    { rotulo: 'Tempo de fala da pessoa', valor: pct(r.participacao_pessoa), apoio: `${mmss(metricas.tempo_pessoa_s ?? 0)} da pessoa · ${mmss(metricas.tempo_ia_s ?? 0)} da Maia`, explica: 'Quanto do tempo falado foi da pessoa' },
    { rotulo: 'Sinais de escuta', valor: String(r.apoios), apoio: `Maior silêncio: ${seg(r.silencio_max_ms)}`, explica: 'O “aham”, “sei”, “certo” da Maia enquanto a pessoa explicava' },
    { rotulo: 'Consultas da Maia', valor: String(r.consultas), apoio: r.consultas > 0 ? `Espera de ${seg(r.consulta_mediana_ms)} em cada uma` : undefined, explica: 'Vezes em que a Maia foi verificar algo (“deixa eu ver aqui”)' },
  ];
  if (r.conferencia) medidas.push({ rotulo: 'Conferência das anotações', valor: r.conferencia.falhou ? 'Não ficou pronta' : tantos(r.conferencia.lacunas, 'pergunta', 'perguntas'), apoio: `Espera de ${seg(r.conferencia.demora_ms)}`, explica: 'Antes do resumo final, o Claude lê a conversa inteira e devolve à Maia o que ainda falta perguntar' });
  if (r.acompanhamento) medidas.push({ rotulo: 'Recados do supervisor', valor: tantos(r.acompanhamento.recados, 'recado', 'recados'), apoio: `${tantos(r.acompanhamento.vezes, 'olhada', 'olhadas')} na conversa${r.acompanhamento.falhas ? ` · ${tantos(r.acompanhamento.falhas, 'falha', 'falhas')}` : ''}`, explica: 'Durante a conversa, o Claude olha o que já foi dito e, quando vale, manda uma pergunta à Maia, sem a pessoa perceber' });
  return (
    <dl className="pm-medidas">
      {medidas.map((m) => (
        <div key={m.rotulo} title={m.explica}>
          <dt>{m.rotulo}</dt>
          <dd><strong>{m.valor}</strong>{m.apoio ? <span>{m.apoio}</span> : null}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Os detalhes técnicos em linhas (decisão 266): a análise com os tokens, as sessões de voz, a abertura da ligação
 * etapa por etapa e os sinais de escuta. Antes era um parágrafo só.
 */
export function DetalhesTecnicos({ m }: { m: Metricas }) {
  const a = m.analise;
  const c = m.conexao_etapas;
  const sinais = Object.entries(m.apoios_por_sinal ?? {}).sort((x, y) => y[1] - x[1]);
  const sessoes = m.sessoes ?? 1;
  const fechadas = m.eventos?.['session.closed'];
  // Os ritmos das ligações, na ordem, sem repetir o que não mudou de uma para a outra.
  const ritmos = ligacoesDe(m).map((l) => l.ritmo).filter((r) => r !== null).filter((r, i, lista) => r !== lista[i - 1]);
  const numero = (n: number) => n.toLocaleString('pt-BR');
  const etapas = c ? [['Microfone', c.microfone_ms], ['Conexão', c.oferta_ms], ['Servidor', c.servidor_ms], ['OpenAI', c.openai_ms], ['Início da sessão', c.inicio_ms]].filter((x): x is [string, number] => typeof x[1] === 'number') : [];
  if (!a && m.conexao_ms === undefined && !sinais.length) return null;
  return (
    <dl className="pm-tecnicos">
      {a && (
        <div>
          <dt>Análise ao final</dt>
          <dd>
            <span className="pm-chips"><Etiqueta>{nomeDoModelo(a.modelo)}</Etiqueta></span>
            <span><b>{numero(a.entrada_tokens)}</b> tokens de entrada · <b>{numero(a.saida_tokens)}</b> de saída{a.demora_ms ? <> · pronta em {Math.round(a.demora_ms / 1000)} s</> : null}</span>
            {(a.vezes ?? 1) > 1 && <small>Soma de {a.vezes} análises: o resultado foi refeito quando a entrevista foi completada. O tempo é o da última.</small>}
          </dd>
        </div>
      )}
      <div>
        <dt>Sessões de voz</dt>
        <dd>
          <span><b>{sessoes}</b> {sessoes === 1 ? 'sessão' : 'sessões'}{m.pausas ? <> · {tantos(m.pausas, 'pausa', 'pausas')}</> : null}</span>
          {fechadas !== undefined && <small>{fechadas} de {sessoes} desligadas com confirmação da OpenAI</small>}
        </dd>
      </div>
      {ritmos.length > 0 && (
        <div>
          <dt>Ritmo da conversa</dt>
          <dd><span>{ritmos.map((r) => RITMOS.find((x) => x.id === r)?.nome ?? r).join(', depois ')}</span></dd>
        </div>
      )}
      {m.conexao_ms !== undefined && (
        <div>
          <dt>Abertura da ligação{sessoes > 1 ? ' (última sessão)' : ''}</dt>
          <dd>
            <span>A voz conectou <b>{seg(m.conexao_ms)}</b> depois do clique{m.abertura_ms !== undefined ? <> e a Maia começou a falar <b>{seg(m.abertura_ms)}</b> depois</> : null}</span>
            {etapas.length > 0 && <span className="pm-chips">{etapas.map(([nome, ms]) => <Etiqueta key={nome}>{nome} {seg(ms)}</Etiqueta>)}</span>}
          </dd>
        </div>
      )}
      {sinais.length > 0 && (
        <div>
          <dt>Sinais de escuta</dt>
          <dd><span className="pm-chips">{sinais.map(([k, n]) => <Etiqueta key={k}>“{k}” {n}</Etiqueta>)}</span></dd>
        </div>
      )}
    </dl>
  );
}

/**
 * As perguntas de um recado ou da conferência vêm numa frase só, numeradas ("1. ... 2. ..."): aqui viram uma lista.
 * Só separa quando os números estão em sequência, para não cortar um "2." que faça parte da pergunta.
 */
export function perguntasDoRecado(texto: string): string[] {
  const t = texto.trim();
  if (!/^1\.\s/.test(t)) return t ? [t] : [];
  const partes: string[] = [];
  let resto = t.slice(2).trim();
  for (let n = 2; ; n++) {
    const i = resto.indexOf(` ${n}. `);
    if (i < 0) break;
    partes.push(resto.slice(0, i).trim());
    resto = resto.slice(i + ` ${n}. `.length).trim();
  }
  partes.push(resto);
  return partes.filter(Boolean);
}

type TipoDeApoio = 'consulta' | 'recado' | 'conferencia';
const ROTULO_DO_APOIO: Record<TipoDeApoio, string> = { consulta: 'Consulta', recado: 'Recado', conferencia: 'Conferência' };
const FILTROS = [{ id: 'tudo', rotulo: 'Tudo' }, { id: 'consulta', rotulo: 'Consultas' }, { id: 'recado', rotulo: 'Recados' }] as const;

/**
 * O apoio que a Maia teve durante a conversa (decisão 265), um item por vez e na ordem em que aconteceu: o que ela
 * foi verificar e a resposta que recebeu; as perguntas que o supervisor mandou; e a conferência das anotações.
 * As vezes em que o supervisor olhou a conversa e não mandou nada viram uma linha só, no fim.
 */
export function ConsultasERecados({ lista, cotacao = null }: { lista: Consulta[]; cotacao?: number | null }) {
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]['id']>('tudo');
  const tipoDe = (c: Consulta): TipoDeApoio => (c.supervisao ? 'conferencia' : c.acompanhamento ? 'recado' : 'consulta');
  // Olhada sem recado: o supervisor leu a conversa e não tinha o que perguntar.
  const semRecado = lista.filter((c) => c.acompanhamento && !c.falhou && !(c.lacunas ?? 0));
  const itens = lista.filter((c) => !semRecado.includes(c));
  const consultas = itens.filter((c) => tipoDe(c) === 'consulta').length;
  const recados = itens.filter((c) => tipoDe(c) === 'recado').length;
  const visiveis = itens.filter((c) => filtro === 'tudo' || tipoDe(c) === filtro);
  const custo = (c: Consulta) => valor(emDinheiro(c.custo_usd, cotacao));
  return (
    <section className="pm-cartao" aria-labelledby="pm-apoio">
      <div className="pm-cartao-topo">
        <div>
          <h2 id="pm-apoio">Consultas e recados<span className="pm-conta">{itens.length}</span></h2>
          <p>O que a Maia foi verificar e as perguntas que o supervisor mandou, na ordem da conversa.</p>
        </div>
        {consultas > 0 && recados > 0 && (
          <div className="segmented pm-filtro" role="tablist" aria-label="Mostrar">
            {FILTROS.map((f) => <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.rotulo}</button>)}
          </div>
        )}
      </div>
      {visiveis.length === 0 ? <p className="pm-vazio">Nada para mostrar aqui.</p> : (
        <ol className="pm-apoios">
          {visiveis.map((c, i) => {
            const tipo = tipoDe(c);
            const perguntas = tipo === 'consulta' || c.falhou ? [] : perguntasDoRecado(c.resposta);
            return (
              <li key={i} className={c.falhou ? 'pm-falhou' : undefined}>
                <span className={`pm-etiqueta pm-apoio-${tipo}`}>{ROTULO_DO_APOIO[tipo]}</span>
                <div className="pm-apoio-corpo">
                  {c.falhou ? (
                    <>
                      <strong>{tipo === 'consulta' ? 'A consulta não deu certo' : tipo === 'recado' ? 'O supervisor não respondeu' : 'A conferência não ficou pronta'}</strong>
                      <p>{c.resposta}</p>
                    </>
                  ) : tipo === 'consulta' ? (
                    <>
                      <strong>{c.pergunta}</strong>
                      <p>{c.resposta}</p>
                    </>
                  ) : (
                    <>
                      <strong>{tipo === 'recado' ? (perguntas.length === 1 ? 'Pergunta enviada à Maia' : 'Perguntas enviadas à Maia') : (c.lacunas ? 'O que ainda faltava perguntar' : 'Não faltou nada')}</strong>
                      {perguntas.length > 0 && (c.lacunas ?? 0) > 0 ? <ul>{perguntas.map((q, j) => <li key={j}>{q}</li>)}</ul> : null}
                    </>
                  )}
                </div>
                <span className="pm-apoio-meta">
                  <span title={tipo === 'consulta' ? 'Quanto a pessoa esperou pela resposta' : 'Quanto tempo o Claude levou'}>{seg(c.demora_ms)}</span>
                  {!c.falhou && <span>{custo(c)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {semRecado.length > 0 && filtro !== 'consulta' && (
        <p className="pm-nota">
          <Icone nome="info" tamanho={15} />
          O supervisor olhou a conversa mais {tantos(semRecado.length, 'vez', 'vezes')} e não mandou pergunta ({valor(emDinheiro(semRecado.reduce((a, c) => a + (c.custo_usd || 0), 0), cotacao))}).
        </p>
      )}
    </section>
  );
}

/** Erros, eventos não tratados, a contagem de eventos do GPT-Live e os ids das sessões (para conferir na OpenAI). */
export function Diagnostico({ m, sessoes = [] }: { m: Metricas; sessoes?: string[] }) {
  const eventos = Object.entries(m.eventos ?? {}).sort((x, y) => y[1] - x[1]);
  if (!m.erros?.length && !m.desconhecidos?.length && !eventos.length && !sessoes.length) return null;
  return (
    <details className="cartao diagnostico" open={!!m.erros?.length}>
      <summary>Diagnóstico da sessão de voz</summary>
      {m.erros?.length ? <><span className="ficha-rotulo">Erros</span><ul className="ficha-lista">{m.erros.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
      {m.desconhecidos?.length ? <><span className="ficha-rotulo">Eventos não tratados</span><p className="notice">{m.desconhecidos.join(', ')}</p></> : null}
      {eventos.length ? <><span className="ficha-rotulo">Eventos do GPT-Live</span><p className="notice">{eventos.map(([k, n]) => `${k} ${n}`).join(' · ')}</p></> : null}
      {sessoes.length ? <><span className="ficha-rotulo">Sessões (ids na OpenAI)</span><p className="notice">{sessoes.join(', ')}</p></> : null}
    </details>
  );
}
