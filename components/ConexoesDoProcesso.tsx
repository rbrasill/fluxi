'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { avisar, confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { QuadroDoProcesso } from '@/components/IconeDoProcesso';
import type { IconeDoProcesso } from '@/lib/icones';
import { desvincularProcesso, listarProcessos, vincularProcessos, type ConexoesDoProcesso as Conexoes, type ProcessoResumo, type ProcessoVinculado, type RelacaoEntreProcessos as Relacao } from '@/lib/processos';

// Conexão entre processos (decisão 160): na visão geral do processo, um mapa da cadeia. O processo atual fica no centro,
// os anteriores à esquerda e os posteriores à direita, ligados a ele por curvas com seta (no celular, de cima para
// baixo). O vínculo feito aqui aparece também no outro processo.

const TEXTOS: Record<Relacao, { titulo: string; vazio: string; vincular: string; janela: string; contrario: string }> = {
  anterior: { titulo: 'Processos anteriores', vazio: 'Nenhum processo anterior vinculado', vincular: 'Vincular processo anterior', janela: 'Vincular processos anteriores', contrario: 'Vinculado como posterior' },
  posterior: { titulo: 'Processos posteriores', vazio: 'Nenhum processo posterior vinculado', vincular: 'Vincular processo posterior', janela: 'Vincular processos posteriores', contrario: 'Vinculado como anterior' },
};
const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const onde = (a: ProcessoVinculado['area']) => [a?.organizacao?.nome, a?.nome].filter(Boolean).join(' · ');
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * As curvas do mapa, recalculadas a cada mudança de tamanho. Lado a lado: uma curva de cada processo até o processo
 * atual. Empilhado (tela estreita): uma curva só, do bloco até o processo atual.
 */
function curvas(grade: HTMLElement) {
  const base = grade.getBoundingClientRect();
  const central = grade.querySelector('.mapa-central');
  if (!central) return '';
  const r = (e: Element) => { const x = e.getBoundingClientRect(); return { l: x.left - base.left, r: x.right - base.left, t: x.top - base.top, b: x.bottom - base.top, x: x.left - base.left + x.width / 2, y: x.top - base.top + x.height / 2 }; };
  const c = r(central);
  const hor = (x1: number, y1: number, x2: number, y2: number, cls: string) => { const k = (x2 - x1) / 2; return `<path class="${cls}" marker-end="url(#mapa-ponta)" d="M${x1} ${y1}C${x1 + k} ${y1},${x2 - k} ${y2},${x2} ${y2}"/>`; };
  const ver = (x1: number, y1: number, x2: number, y2: number) => { const k = (y2 - y1) / 2; return `<path marker-end="url(#mapa-ponta)" d="M${x1} ${y1}C${x1} ${y1 + k},${x2} ${y2 - k},${x2} ${y2}"/>`; };
  let d = '';
  for (const antes of [true, false]) {
    const ramo = grade.querySelector(antes ? '.mapa-ramo.anterior' : '.mapa-ramo.posterior');
    const nos = ramo ? [...ramo.querySelectorAll('.mapa-no, .mapa-vazio')] : [];
    if (!ramo || !nos.length) continue;
    const R = r(ramo);
    if (antes ? R.r <= c.l : R.l >= c.r) {
      for (const n of nos) {
        const N = r(n);
        const cls = n.classList.contains('mapa-vazio') ? 'tracejada' : '';
        d += antes ? hor(N.r, N.y, c.l - 16, c.y, cls) : hor(c.r + 16, c.y, N.l - 2, N.y, cls);
      }
    } else {
      // Empilhado: a curva liga o bloco inteiro (do rótulo ao último processo) ao processo atual, sem cruzar o botão.
      d += antes ? ver(R.x, R.b + 4, c.x, c.t - 16) : ver(c.x, c.b + 16, R.x, R.t - 6);
    }
  }
  return d;
}

export function ConexoesDoProcesso({ processo, conexoes, somenteLeitura, aoMudar }: {
  processo: { id: string; nome: string; icone: IconeDoProcesso | null };
  conexoes: Conexoes;
  somenteLeitura: boolean;
  aoMudar: (c: Conexoes) => void;
}) {
  const [vinculando, setVinculando] = useState<Relacao | null>(null);
  const [removendo, setRemovendo] = useState('');
  const grade = useRef<HTMLDivElement>(null);
  const linhas = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    const g = grade.current;
    if (!g) return;
    const desenhar = () => { if (linhas.current) linhas.current.innerHTML = curvas(g); };
    desenhar();
    const obs = new ResizeObserver(desenhar);
    obs.observe(g);
    return () => obs.disconnect();
  }, [conexoes, processo.nome, somenteLeitura]);

  async function remover(relacao: Relacao, x: ProcessoVinculado) {
    if (!(await confirmar({ titulo: `Remover o vínculo com "${x.nome}"?`, mensagem: `Ele deixa de aparecer como processo ${relacao} de "${processo.nome}". Os dois processos continuam como estão.`, acao: 'Remover vínculo' }))) return;
    setRemovendo(x.id);
    try { aoMudar(await desvincularProcesso(processo.id, relacao, x.id)); }
    catch (e) { void avisar('Não foi possível remover o vínculo.', e instanceof Error ? e.message : 'Tente de novo em instantes.'); }
    finally { setRemovendo(''); }
  }

  const ramo = (relacao: Relacao, itens: ProcessoVinculado[]) => {
    const t = TEXTOS[relacao];
    return (
      <div className={`mapa-ramo ${relacao}`}>
        <h4 className="mapa-rotulo">{t.titulo}{itens.length > 0 && <span className="conexoes-conta">{itens.length}</span>}</h4>
        {/* O botão de vincular fica no topo de cada lado. */}
        {!somenteLeitura && <button type="button" className="mapa-vincular" onClick={() => setVinculando(relacao)}><Icone nome="mais" tamanho={16} />{t.vincular}</button>}
        {itens.length > 0 ? (
          <ul className="mapa-lista">
            {itens.map((x) => (
              <li key={x.id} className="mapa-no">
                <Link href={`/app/processos/${x.id}`} className="mapa-no-link" title={`Abrir o processo ${x.nome}`}>
                  <QuadroDoProcesso id={x.id} icone={x.icone} tamanho={15} />
                  <span className="mapa-no-texto"><strong>{x.nome}</strong>{x.area?.nome && <span title={onde(x.area)}>{x.area.nome}</span>}</span>
                </Link>
                {!somenteLeitura && (
                  <button type="button" className="mapa-remover" onClick={() => void remover(relacao, x)} disabled={removendo === x.id} title="Remover vínculo" aria-label={`Remover o vínculo com ${x.nome}`}>
                    <Icone nome="fechar" tamanho={12} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="mapa-vazio">{t.vazio}</p>}
      </div>
    );
  };

  const { anteriores, posteriores } = conexoes;
  return (
    <section className="cartao conexoes-processo" aria-labelledby="titulo-conexoes">
      <div className="conexoes-topo">
        <h3 id="titulo-conexoes">Conexões do processo</h3>
        <p>A sequência em que este processo se encaixa: o que acontece antes e o que acontece depois dele.</p>
      </div>
      <div className="mapa-conexoes">
        <div className="mapa-grade" ref={grade}>
          <svg className="mapa-linhas" aria-hidden="true">
            <defs><marker id="mapa-ponta" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1L9 5L0 9z" /></marker></defs>
            <g ref={linhas} />
          </svg>
          {ramo('anterior', anteriores)}
          <div className="mapa-centro">
            <div className="mapa-central">
              {!somenteLeitura && <button type="button" className="mapa-mais antes" onClick={() => setVinculando('anterior')} title={TEXTOS.anterior.vincular} aria-label={TEXTOS.anterior.vincular}><Icone nome="mais" tamanho={15} /></button>}
              <span className="mapa-central-rotulo">Processo atual</span>
              <span className="mapa-central-nome"><QuadroDoProcesso id={processo.id} icone={processo.icone} tamanho={18} /><strong>{processo.nome}</strong></span>
              <span className="mapa-central-conta">{plural(anteriores.length, 'anterior', 'anteriores')} · {plural(posteriores.length, 'posterior', 'posteriores')}</span>
              {!somenteLeitura && <button type="button" className="mapa-mais depois" onClick={() => setVinculando('posterior')} title={TEXTOS.posterior.vincular} aria-label={TEXTOS.posterior.vincular}><Icone nome="mais" tamanho={15} /></button>}
            </div>
          </div>
          {ramo('posterior', posteriores)}
        </div>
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
