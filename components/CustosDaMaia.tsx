'use client';
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import { Indicador, Indicadores } from '@/components/maia/Indicador';
import { NOME_DO_RECURSO, obterCustos, type CustosDaMaia as Custos, type NivelDeCusto, type RecursoDeCusto } from '@/lib/custos';
import { cotacaoEmReais, emDolar, valor } from '@/lib/dinheiro';

// Custos da Maia (decisão 257): o mesmo painel nos três níveis. Na organização, a soma de todas as áreas; na área,
// a soma dos processos dela; no processo, só o que foi usado nele. Só administradores abrem. O desenho é o dos
// painéis de custo (decisão 264): o total em destaque e as listas em tabela, com a participação de cada linha no
// total no lugar da barra, que não dizia nada (decisão 266).

const NIVEL: Record<NivelDeCusto, string> = { organizacao: 'Organização', area: 'Área', processo: 'Processo' };
const FILHOS: Record<NivelDeCusto, { titulo: string; rota: string } | null> = {
  organizacao: { titulo: 'Por área', rota: '/app/areas/' },
  area: { titulo: 'Por processo', rota: '/app/processos/' },
  processo: null,
};

const PERIODOS = [
  { id: 'mes', rotulo: 'Este mês' },
  { id: 'anterior', rotulo: 'Mês passado' },
  { id: 'ano', rotulo: 'Este ano' },
  { id: 'tudo', rotulo: 'Tudo' },
] as const;
type Periodo = (typeof PERIODOS)[number]['id'];

const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function datasDe(p: Periodo): { de?: string; ate?: string } {
  const h = new Date();
  if (p === 'mes') return { de: dia(new Date(h.getFullYear(), h.getMonth(), 1)) };
  if (p === 'anterior') return { de: dia(new Date(h.getFullYear(), h.getMonth() - 1, 1)), ate: dia(new Date(h.getFullYear(), h.getMonth(), 0)) };
  if (p === 'ano') return { de: `${h.getFullYear()}-01-01` };
  return {};
}

const ICONE_DO_RECURSO: Record<RecursoDeCusto, string> = { entrevistas: 'conversa', fluxograma: 'fluxo', texto: 'texto', ordem: 'lista', etapas: 'layout', transcricao: 'audio', outros: 'ia' };
/** Quanto do total: a participação em porcentagem diz o que a barra não dizia (decisão 266). */
const parte = (usd: number, total: number) => { if (!total || !usd) return '—'; const p = (usd / total) * 100; return p < 1 ? '< 1%' : `${Math.round(p)}%`; };
const usos = (recurso: string, n: number) => (recurso === 'entrevistas' ? `${n} ${n === 1 ? 'entrevista' : 'entrevistas'}` : `${n} ${n === 1 ? 'uso' : 'usos'}`);

export function CustosDaMaia({ nivel, id, nome, aoFechar }: { nivel: NivelDeCusto; id: string; nome: string; aoFechar: () => void }) {
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [estado, setEstado] = useState<{ fase: 'carregando' } | { fase: 'erro'; mensagem: string } | { fase: 'pronto'; custos: Custos }>({ fase: 'carregando' });
  const [vez, setVez] = useState(0); // "Tentar de novo"
  const fechar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let vivo = true;
    setEstado({ fase: 'carregando' });
    obterCustos(nivel, id, datasDe(periodo))
      .then((custos) => { if (vivo) setEstado({ fase: 'pronto', custos }); })
      .catch((e) => { if (vivo) setEstado({ fase: 'erro', mensagem: e instanceof Error ? e.message : 'Os custos não foram carregados.' }); });
    return () => { vivo = false; };
  }, [nivel, id, periodo, vez]);

  useEffect(() => { fechar.current?.focus(); }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);

  const c = estado.fase === 'pronto' ? estado.custos : null;
  const filhos = FILHOS[nivel];

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="custos-titulo" onClick={aoFechar}>
      <div className="dialog dialog-lg custos" onClick={(e) => e.stopPropagation()}>
        <div className="custos-topo">
          <div>
            <h2 id="custos-titulo">Custos da Maia</h2>
            <p className="custos-onde">{NIVEL[nivel]} · {nome}</p>
          </div>
          <button type="button" ref={fechar} className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>

        <div className="segmented" role="tablist" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={periodo === p.id} onClick={() => setPeriodo(p.id)}>{p.rotulo}</button>
          ))}
        </div>

        {estado.fase === 'carregando' && <p className="form-etapa" role="status"><span className="spinner" />Carregando…</p>}
        {estado.fase === 'erro' && (
          <div className="aviso erro" role="alert">{estado.mensagem}<button type="button" className="btn" onClick={() => setVez((v) => v + 1)}>Tentar de novo</button></div>
        )}

        {c && (
          <>
            <Indicadores colunas={1}>
              <Indicador rotulo="Custo total" icone="moeda" destaque valor={<span className="custos-total">{valor(c.total)}</span>}>
                {c.total.usd === 0 ? 'Nenhum uso da Maia no período' : <>{PERIODOS.find((x) => x.id === periodo)?.rotulo}{emDolar(c.total) && <> · {emDolar(c.total)}</>}</>}
              </Indicador>
            </Indicadores>

            {c.recursos.length > 0 && (
              <section className="pm-cartao" aria-labelledby="custos-recursos">
                <table className="pm-tabela custos-tabela">
                  <thead>
                    <tr><th scope="col" id="custos-recursos">Por recurso</th><th scope="col" className="col-num">Participação</th><th scope="col" className="col-num">Valor</th></tr>
                  </thead>
                  <tbody>
                    {c.recursos.map((r) => (
                      <Fragment key={r.recurso}>
                        <tr>
                          <th scope="row"><span className="custos-recurso"><span className="pm-indicador-icone"><Icone nome={ICONE_DO_RECURSO[r.recurso]} tamanho={16} /></span><span>{NOME_DO_RECURSO[r.recurso]}<small>{usos(r.recurso, r.usos)}</small></span></span></th>
                          <td className="col-num">{parte(r.usd, c.total.usd)}</td>
                          <td className="col-num"><strong>{valor(r)}</strong></td>
                        </tr>
                        {r.partes && ([['Voz', r.partes.voz], ['Análise ao final', r.partes.analise], ['Consultas e supervisão', r.partes.apoio]] as const).filter(([, v]) => v.usd > 0).map(([nome, v]) => (
                          <tr key={nome} className="custos-sub">
                            <th scope="row">{nome}</th>
                            <td className="col-num">{parte(v.usd, c.total.usd)}</td>
                            <td className="col-num">{valor(v)}</td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {filhos && (c.filhos.length > 0 || c.sem_processo) && (
              <section className="pm-cartao" aria-labelledby="custos-filhos">
                <table className="pm-tabela custos-tabela">
                  <thead>
                    <tr><th scope="col" id="custos-filhos">{filhos.titulo}</th><th scope="col" className="col-num">Participação</th><th scope="col" className="col-num">Valor</th></tr>
                  </thead>
                  <tbody>
                    {c.filhos.map((f) => (
                      <tr key={f.id}>
                        <th scope="row"><Link className="custos-nome" href={`${filhos.rota}${f.id}`} onClick={aoFechar}>{f.nome}<Icone nome="avancar" tamanho={14} /></Link></th>
                        <td className="col-num">{parte(f.usd, c.total.usd)}</td>
                        <td className="col-num"><strong>{valor(f)}</strong></td>
                      </tr>
                    ))}
                    {c.sem_processo && (
                      <tr>
                        <th scope="row">Sem processo<small>Usos fora de um processo, como o texto do perfil e os de processos excluídos</small></th>
                        <td className="col-num">{parte(c.sem_processo.usd, c.total.usd)}</td>
                        <td className="col-num"><strong>{valor(c.sem_processo)}</strong></td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>
            )}

            <p className="pm-nota pm-nota-solta">
              <Icone nome="info" tamanho={15} />
              <span>
              Estimativa pelo consumo de cada serviço{c.cotacao.hoje ? `, em reais pela cotação oficial do dólar (PTAX do Banco Central) no dia de cada uso. PTAX de ${new Date(`${c.cotacao.hoje.dia}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}: ${cotacaoEmReais(c.cotacao.hoje.brl)}.` : '. A cotação do dólar não está disponível agora: os valores estão em dólar.'}
              {c.cotacao.hoje && c.cotacao.indisponivel ? ' A cotação de hoje não está disponível agora.' : ''}
              {!c.registro ? ' Por enquanto entram só as entrevistas: os outros usos passam a contar quando a migração 0047 for aplicada no banco.' : ''}
              </span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
