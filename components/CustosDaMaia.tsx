'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import { Indicador, Indicadores } from '@/components/maia/Indicador';
import { NOME_DO_RECURSO, obterCustos, type CustosDaMaia as Custos, type NivelDeCusto } from '@/lib/custos';
import { cotacaoEmReais, emDolar, valor } from '@/lib/dinheiro';

// Custos da Maia (decisão 257): o mesmo painel nos três níveis. Na organização, a soma de todas as áreas; na área,
// a soma dos processos dela; no processo, só o que foi usado nele. Só administradores abrem. O desenho é o dos
// painéis de custo (decisão 264): o total em destaque e as listas em cartões.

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
  const maior = c ? Math.max(0, ...c.recursos.map((r) => r.usd)) : 0;
  const maiorFilho = c ? Math.max(0, ...c.filhos.map((f) => f.usd)) : 0;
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
                <h3 id="custos-recursos">Por recurso</h3>
                <ul className="custos-lista">
                  {c.recursos.map((r) => (
                    <li key={r.recurso}>
                      <div className="custos-linha">
                        <span className="custos-nome">{NOME_DO_RECURSO[r.recurso]}<small>{usos(r.recurso, r.usos)}</small></span>
                        <b>{valor(r)}</b>
                      </div>
                      <span className="custos-barra" aria-hidden="true"><i style={{ width: `${maior ? Math.max(2, (r.usd / maior) * 100) : 0}%` }} /></span>
                      {r.partes && (
                        <p className="custos-partes">Voz {valor(r.partes.voz)} · Análise {valor(r.partes.analise)} · Consultas e supervisão {valor(r.partes.apoio)}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {filhos && (c.filhos.length > 0 || c.sem_processo) && (
              <section className="pm-cartao" aria-labelledby="custos-filhos">
                <h3 id="custos-filhos">{filhos.titulo}</h3>
                <ul className="custos-lista">
                  {c.filhos.map((f) => (
                    <li key={f.id}>
                      <div className="custos-linha">
                        <Link className="custos-nome" href={`${filhos.rota}${f.id}`} onClick={aoFechar}>{f.nome}</Link>
                        <b>{valor(f)}</b>
                      </div>
                      <span className="custos-barra" aria-hidden="true"><i style={{ width: `${maiorFilho ? Math.max(2, (f.usd / maiorFilho) * 100) : 0}%` }} /></span>
                    </li>
                  ))}
                  {c.sem_processo && (
                    <li>
                      <div className="custos-linha"><span className="custos-nome">Sem processo</span><b>{valor(c.sem_processo)}</b></div>
                    </li>
                  )}
                </ul>
              </section>
            )}

            <p className="pm-nota pm-nota-solta">
              <Icone nome="info" tamanho={15} />
              <span>
              Estimativa pelo consumo de cada serviço{c.cotacao.hoje ? `, em reais pela cotação do dólar no dia de cada uso. Dólar em ${new Date(`${c.cotacao.hoje.dia}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}: ${cotacaoEmReais(c.cotacao.hoje.brl)}.` : '. A cotação do dólar não está disponível agora: os valores estão em dólar.'}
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
