import { Etiqueta, Indicador, Indicadores } from '@/components/maia/Indicador';
import { dolares, emDinheiro, emDolar, valor } from '@/lib/dinheiro';
import { PRECO_VOZ_USD_MIN, resumoMetricas, type Consulta, type Metricas } from '@/lib/entrevista/topicos';

// Indicadores, custos e diagnóstico de uma entrevista (decisão 52): aparecem só no Painel da Maia, para
// administradores. Quem é entrevistado vê a ligação e o resultado, sem número nenhum.

export const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const seg = (ms?: number | null) => (ms === undefined || ms === null ? '—' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);

const mil = (n: number) => `${(n / 1000).toFixed(1).replace('.', ',')} mil`;
const tantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Os custos da entrevista em cartões (decisão 264): em reais, pela cotação do dólar no dia da entrevista. */
export function CustosDaEntrevista({ metricas, cotacao }: { metricas: Metricas; cotacao: number | null }) {
  const r = resumoMetricas(metricas);
  const total = emDinheiro(r.custo_total_usd, cotacao);
  const sessoes = metricas.sessoes ?? 1;
  const a = metricas.analise;
  const apoio = [
    tantos(r.consultas, 'consulta', 'consultas'),
    r.conferencia ? '1 conferência' : '',
    r.acompanhamento ? tantos(r.acompanhamento.recados, 'recado do supervisor', 'recados do supervisor') : '',
  ].filter(Boolean).join(' · ');
  return (
    <Indicadores colunas={2}>
      <Indicador rotulo="Custo total" icone="moeda" destaque valor={valor(total)}>
        Voz, consultas e análise{emDolar(total) && <> · {emDolar(total)}</>}
      </Indicador>
      <Indicador rotulo="Custo de voz" icone="onda" valor={valor(emDinheiro(r.custo_voz_usd, cotacao))}>
        {mmss(metricas.duracao_s ?? 0)} · {tantos(sessoes, 'sessão', 'sessões')} <Etiqueta>{dolares(PRECO_VOZ_USD_MIN)} / min</Etiqueta>
      </Indicador>
      <Indicador rotulo="Consultas e supervisão" icone="livro" valor={valor(emDinheiro(r.custo_consultas_usd, cotacao))}>
        {apoio}
      </Indicador>
      <Indicador rotulo="Análise ao final" icone="documento" valor={a ? valor(emDinheiro(r.custo_analise_usd, cotacao)) : '—'}>
        {a ? <>{(a.vezes ?? 1) > 1 ? `${a.vezes} análises · ` : ''}{mil(a.entrada_tokens)} de entrada e {mil(a.saida_tokens)} de saída, em tokens</> : 'A análise ainda não rodou'}
      </Indicador>
    </Indicadores>
  );
}

/** Como a conversa correu (os indicadores da especificação de voz full duplex): tempos, falas e apoio do supervisor. */
export function IndicadoresDaConversa({ metricas }: { metricas: Metricas }) {
  const r = resumoMetricas(metricas);
  const pct = (x?: number) => (x === undefined ? '—' : `${Math.round(x * 100)}%`);
  const medidas: { rotulo: string; valor: string; apoio?: string; explica: string }[] = [
    { rotulo: 'Reação da Maia', valor: seg(r.reacao_mediana_ms), apoio: r.reacao_max_ms !== undefined ? `Maior espera: ${seg(r.reacao_max_ms)}` : undefined, explica: 'Do fim da fala da pessoa ao início da resposta da Maia (mediana)' },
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

/** Os detalhes em prosa: a análise, as sessões, as etapas da conexão e os sinais de escuta. */
export function DetalhesMetricas({ m }: { m: Metricas }) {
  const a = m.analise;
  const c = m.conexao_etapas;
  const sinais = Object.entries(m.apoios_por_sinal ?? {}).sort((x, y) => y[1] - x[1]);
  const sessoes = m.sessoes ?? 1;
  const fechadas = m.eventos?.['session.closed'];
  return (
    <p className="notice">
      {a ? `Análise com ${a.modelo}: ${a.entrada_tokens.toLocaleString('pt-BR')} tokens de entrada, ${a.saida_tokens.toLocaleString('pt-BR')} de saída${(a.vezes ?? 1) > 1 ? `, somando ${a.vezes} análises (o resultado foi refeito ao completar a entrevista; a última levou ${Math.round((a.demora_ms ?? 0) / 1000)} s)` : a.demora_ms ? `, em ${Math.round(a.demora_ms / 1000)} s` : ''}. ` : ''}
      {sessoes > 1 ? `A conversa teve ${sessoes} sessões de voz${m.pausas ? ` (${m.pausas} ${m.pausas === 1 ? 'pausa' : 'pausas'})` : ''}. ` : ''}
      {fechadas !== undefined ? `Sessões desligadas com confirmação da OpenAI: ${fechadas} de ${sessoes}. ` : ''}
      {m.conexao_ms !== undefined ? `Abertura${sessoes > 1 ? ' (última sessão)' : ''}: a voz conectou ${seg(m.conexao_ms)} depois do clique${c ? ` (microfone ${seg(c.microfone_ms)}, conexão ${seg(c.oferta_ms)}, servidor ${seg(c.servidor_ms)}${c.openai_ms !== undefined ? `, dos quais OpenAI ${seg(c.openai_ms)}` : ''}, início da sessão ${seg(c.inicio_ms)})` : ''}${m.abertura_ms !== undefined ? ` e a Maia começou a falar ${seg(m.abertura_ms)} depois` : ''}. ` : ''}
      {sinais.length ? `Sinais de escuta: ${sinais.map(([k, n]) => `"${k}" ${n}`).join(', ')}. ` : ''}
      Reação: do fim da fala da pessoa ao início da resposta da Maia, sem contar os sinais de escuta.
    </p>
  );
}

/** O que a Maia foi verificar durante a conversa, a resposta que recebeu e quanto a pessoa esperou. */
export function Consultas({ lista, aberto = false, cotacao = null }: { lista: Consulta[]; aberto?: boolean; cotacao?: number | null }) {
  return (
    <details className="diagnostico" open={aberto}><summary>Consultas da Maia e recados do supervisor ({lista.length})</summary>
      <ul className="ficha-lista">
        {lista.map((c, i) => (
          <li key={i}>{c.falhou ? <><strong>{c.acompanhamento ? 'Supervisor sem resposta:' : 'Não deu certo:'}</strong> {c.resposta}</> : <><strong>{c.pergunta}</strong> {c.resposta}</>} <small>({seg(c.demora_ms)}{c.falhou ? '' : ` · ${valor(emDinheiro(c.custo_usd, cotacao))}`})</small></li>
        ))}
      </ul>
    </details>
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
