'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { avisar, confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { QuadroDoProcesso } from '@/components/IconeDoProcesso';
import type { IconeDoProcesso } from '@/lib/icones';
import { desvincularProcesso, listarProcessos, vincularProcessos, type ConexoesDoProcesso as Conexoes, type ProcessoResumo, type ProcessoVinculado, type RelacaoEntreProcessos as Relacao } from '@/lib/processos';

// Conexão entre processos (decisão 160): na visão geral do processo, a cadeia em três partes: os processos que
// acontecem antes, o processo atual e os que acontecem depois. O vínculo feito aqui aparece também no outro processo.

const TEXTOS: Record<Relacao, { titulo: string; apoio: string; vazio: string; vincular: string; janela: string; contrario: string }> = {
  anterior: { titulo: 'Processos anteriores', apoio: 'Acontecem antes deste processo', vazio: 'Nenhum processo anterior vinculado.', vincular: 'Vincular processo anterior', janela: 'Vincular processos anteriores', contrario: 'Vinculado como posterior' },
  posterior: { titulo: 'Processos posteriores', apoio: 'Acontecem depois deste processo', vazio: 'Nenhum processo posterior vinculado.', vincular: 'Vincular processo posterior', janela: 'Vincular processos posteriores', contrario: 'Vinculado como anterior' },
};
const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const onde = (a: ProcessoVinculado['area']) => [a?.organizacao?.nome, a?.nome].filter(Boolean).join(' · ');

export function ConexoesDoProcesso({ processo, conexoes, somenteLeitura, aoMudar }: {
  processo: { id: string; nome: string; icone: IconeDoProcesso | null };
  conexoes: Conexoes;
  somenteLeitura: boolean;
  aoMudar: (c: Conexoes) => void;
}) {
  const [vinculando, setVinculando] = useState<Relacao | null>(null);
  const [removendo, setRemovendo] = useState('');

  async function remover(relacao: Relacao, x: ProcessoVinculado) {
    if (!(await confirmar({ titulo: `Remover o vínculo com "${x.nome}"?`, mensagem: `Ele deixa de aparecer como processo ${relacao} de "${processo.nome}". Os dois processos continuam como estão.`, acao: 'Remover vínculo' }))) return;
    setRemovendo(x.id);
    try { aoMudar(await desvincularProcesso(processo.id, relacao, x.id)); }
    catch (e) { void avisar('Não foi possível remover o vínculo.', e instanceof Error ? e.message : 'Tente de novo em instantes.'); }
    finally { setRemovendo(''); }
  }

  const coluna = (relacao: Relacao, itens: ProcessoVinculado[]) => {
    const t = TEXTOS[relacao];
    return (
      <div className={`conexoes-coluna conexoes-${relacao}`}>
        <div className="conexoes-cab">
          <h4>{t.titulo}{itens.length > 0 && <span className="conexoes-conta">{itens.length}</span>}</h4>
          <p>{t.apoio}</p>
        </div>
        {itens.length > 0 ? (
          <ul className="conexoes-lista">
            {itens.map((x) => (
              <li key={x.id}>
                <Link href={`/app/processos/${x.id}`} className="conexao-item" title={`Abrir o processo ${x.nome}`}>
                  <QuadroDoProcesso id={x.id} icone={x.icone} tamanho={15} />
                  <span className="conexao-texto"><strong>{x.nome}</strong>{x.area?.nome && <span title={onde(x.area)}>{x.area.nome}</span>}</span>
                </Link>
                {!somenteLeitura && (
                  <button type="button" className="conexao-remover" onClick={() => void remover(relacao, x)} disabled={removendo === x.id} title="Remover vínculo" aria-label={`Remover o vínculo com ${x.nome}`}>
                    <Icone nome="fechar" tamanho={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="conexoes-vazio">{t.vazio}</p>}
        {!somenteLeitura && <button type="button" className="conexoes-vincular" onClick={() => setVinculando(relacao)}><Icone nome="mais" tamanho={16} />{t.vincular}</button>}
      </div>
    );
  };

  return (
    <section className="cartao conexoes-processo" aria-labelledby="titulo-conexoes">
      <div className="conexoes-topo">
        <h3 id="titulo-conexoes">Conexões do processo</h3>
        <p>A sequência em que este processo se encaixa: o que acontece antes e o que acontece depois dele.</p>
      </div>
      <div className="conexoes-cadeia">
        {coluna('anterior', conexoes.anteriores)}
        <span className="conexoes-seta" aria-hidden="true"><Icone nome="avancar" tamanho={18} /></span>
        <div className="conexoes-atual">
          <span className="conexoes-atual-rotulo">Processo atual</span>
          <QuadroDoProcesso id={processo.id} icone={processo.icone} tamanho={18} />
          <strong>{processo.nome}</strong>
        </div>
        <span className="conexoes-seta" aria-hidden="true"><Icone nome="avancar" tamanho={18} /></span>
        {coluna('posterior', conexoes.posteriores)}
      </div>
      {vinculando && (
        <VincularProcessos processo={processo} relacao={vinculando} conexoes={conexoes} aoFechar={() => setVinculando(null)}
          aoVincular={(c) => { aoMudar(c); setVinculando(null); }} />
      )}
    </section>
  );
}

/** A janela de seleção: busca por nome ou área e marca um ou mais processos de uma vez. */
function VincularProcessos({ processo, relacao, conexoes, aoVincular, aoFechar }: {
  processo: { id: string; nome: string };
  relacao: Relacao;
  conexoes: Conexoes;
  aoVincular: (c: Conexoes) => void;
  aoFechar: () => void;
}) {
  const t = TEXTOS[relacao];
  const [processos, setProcessos] = useState<ProcessoResumo[] | null>(null);
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    listarProcessos().then((l) => setProcessos(l.filter((x) => x.id !== processo.id))).catch(() => { setProcessos([]); setErro('Não foi possível carregar os processos.'); });
  }, [processo.id]);

  const jaVinculados = useMemo(() => new Set((relacao === 'anterior' ? conexoes.anteriores : conexoes.posteriores).map((x) => x.id)), [conexoes, relacao]);
  const noSentidoContrario = useMemo(() => new Set((relacao === 'anterior' ? conexoes.posteriores : conexoes.anteriores).map((x) => x.id)), [conexoes, relacao]);

  // Agrupados por área (organização · área), em ordem alfabética.
  const grupos = useMemo(() => {
    const termo = semAcento(busca.trim());
    const m = new Map<string, ProcessoResumo[]>();
    for (const x of processos ?? []) {
      const grupo = onde(x.area) || 'Sem área';
      if (termo && !semAcento(`${x.nome} ${grupo}`).includes(termo)) continue;
      m.set(grupo, [...(m.get(grupo) ?? []), x]);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([nome, itens]) => ({ nome, itens: itens.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }));
  }, [processos, busca]);

  const alternar = (id: string) => { setErro(''); setMarcados((l) => l.includes(id) ? l.filter((x) => x !== id) : [...l, id]); };

  async function confirmarVinculo(e: React.FormEvent) {
    e.preventDefault();
    if (!marcados.length) return;
    setEnviando(true);
    setErro('');
    try { aoVincular(await vincularProcessos(processo.id, relacao, marcados)); }
    catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível vincular. Tente de novo.'); setEnviando(false); }
  }

  const n = marcados.length;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="vincular-titulo" onClick={() => !enviando && aoFechar()}>
      <form className="dialog vincular-processos" onClick={(e) => e.stopPropagation()} onSubmit={confirmarVinculo}>
        <div className="vincular-topo">
          <h2 id="vincular-titulo">{t.janela}</h2>
          <p>Selecione os processos que acontecem {relacao === 'anterior' ? 'antes' : 'depois'} de <b>{processo.nome}</b>.</p>
        </div>
        <label className="campo-busca">
          <Icone nome="busca" tamanho={18} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou área" aria-label="Buscar processo por nome ou área" autoFocus />
        </label>
        <div className="vincular-lista" role="group" aria-label="Processos disponíveis">
          {processos === null ? <p className="vincular-aviso">Carregando…</p>
            : processos.length === 0 ? <p className="vincular-aviso">Não há outros processos para vincular.</p>
              : grupos.length === 0 ? <p className="vincular-aviso">Nenhum processo encontrado para “{busca.trim()}”.</p>
                : grupos.map((g) => (
                  <div key={g.nome} className="vincular-grupo">
                    <h3>{g.nome}</h3>
                    {g.itens.map((x) => {
                      const ja = jaVinculados.has(x.id);
                      const contrario = noSentidoContrario.has(x.id);
                      return (
                        <label key={x.id} className={`vincular-opcao${ja || contrario ? ' indisponivel' : ''}`}>
                          <input type="checkbox" checked={ja || marcados.includes(x.id)} disabled={ja || contrario || enviando} onChange={() => alternar(x.id)} />
                          <QuadroDoProcesso id={x.id} icone={x.icone} tamanho={15} />
                          <span className="vincular-nome">{x.nome}</span>
                          {(ja || contrario) && <span className="vincular-estado">{ja ? 'Já vinculado' : t.contrario}</span>}
                        </label>
                      );
                    })}
                  </div>
                ))}
        </div>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions vincular-rodape">
          <span className="vincular-conta" aria-live="polite">{n === 0 ? 'Nenhum processo selecionado' : n === 1 ? '1 processo selecionado' : `${n} processos selecionados`}</span>
          <button type="button" className="btn" onClick={aoFechar} disabled={enviando}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={!n || enviando}>{enviando ? 'Vinculando…' : 'Vincular'}</button>
        </div>
      </form>
    </div>
  );
}
