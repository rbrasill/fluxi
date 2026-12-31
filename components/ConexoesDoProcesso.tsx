'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { avisar, confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { QuadroDoProcesso } from '@/components/IconeDoProcesso';
import { listarAreas, type AreaResumo } from '@/lib/areas';
import { baixarMapa, curvasDoMapa, noDoMapa, type DadosDoMapa } from '@/lib/mapa-de-conexoes';
import { VisualizadorDoMapa } from '@/components/VisualizadorDoMapa';
import type { IconeDoProcesso } from '@/lib/icones';
import { desvincularProcesso, listarProcessos, processosSinalizados, sinalizarSemProcesso, vincularProcessos, type ConexoesDoProcesso as Conexoes, type ProcessoResumo, type ProcessoVinculado, type RelacaoEntreProcessos as Relacao } from '@/lib/processos';

// Conexão entre processos (decisão 160): na visão geral do processo, um mapa da cadeia. O processo atual fica no centro,
// os anteriores à esquerda e os posteriores à direita, ligados a ele por curvas com seta (no celular, de cima para
// baixo). O vínculo feito aqui aparece também no outro processo.

const TEXTOS: Record<Relacao, { titulo: string; vazio: string; vincular: string; janela: string; contrario: string; nao_possui: string; fim: string; sinalizado: string }> = {
  anterior: { titulo: 'Processos anteriores', vazio: 'Nenhum processo anterior vinculado', vincular: 'Vincular processo anterior', janela: 'Vincular processos anteriores', contrario: 'Vinculado como posterior', nao_possui: 'Não possui processo anterior', fim: 'Este processo inicia a sequência.', sinalizado: 'Sem processo posterior' },
  posterior: { titulo: 'Processos posteriores', vazio: 'Nenhum processo posterior vinculado', vincular: 'Vincular processo posterior', janela: 'Vincular processos posteriores', contrario: 'Vinculado como anterior', nao_possui: 'Não possui processo posterior', fim: 'Este processo encerra a sequência.', sinalizado: 'Sem processo anterior' },
};
const onde = (a: ProcessoVinculado['area']) => [a?.organizacao?.nome, a?.nome].filter(Boolean).join(' · ');
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function ConexoesDoProcesso({ processo, local, conexoes, somenteLeitura, aoMudar }: {
  processo: { id: string; nome: string; icone: IconeDoProcesso | null; area_id: string | null };
  /** Organização e área do processo, para o cabeçalho da imagem. */
  local: string;
  conexoes: Conexoes;
  somenteLeitura: boolean;
  aoMudar: (c: Conexoes) => void;
}) {
  const [vinculando, setVinculando] = useState<Relacao | null>(null);
  const [removendo, setRemovendo] = useState('');
  const [realce, setRealce] = useState('');
  const [baixando, setBaixando] = useState(false);
  const [ampliado, setAmpliado] = useState(false);
  const [sinalizando, setSinalizando] = useState<Relacao | null>(null);
  const grade = useRef<HTMLDivElement>(null);
  const linhas = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    const g = grade.current;
    if (!g) return;
    const desenhar = () => { if (linhas.current) linhas.current.innerHTML = curvasDoMapa(g, realce); };
    desenhar();
    const obs = new ResizeObserver(desenhar);
    obs.observe(g);
    return () => obs.disconnect();
  }, [conexoes, processo.nome, somenteLeitura, realce]);

  const { id: pid, nome: pnome, icone: picone } = processo;
  const dadosDoMapa = useMemo<DadosDoMapa>(() => ({
    processo: noDoMapa({ id: pid, nome: pnome, icone: picone }), local,
    anteriores: conexoes.anteriores.map(noDoMapa), posteriores: conexoes.posteriores.map(noDoMapa),
    semAnterior: conexoes.sem_anterior, semPosterior: conexoes.sem_posterior,
  }), [pid, pnome, picone, local, conexoes]);

  // "Não possui processo anterior/posterior" (decisão 161): só com aquele lado sem vínculos.
  async function sinalizar(relacao: Relacao, sem: boolean) {
    setSinalizando(relacao);
    try { aoMudar(await sinalizarSemProcesso(processo.id, relacao, sem)); }
    catch (e) { void avisar('Não foi possível salvar.', e instanceof Error ? e.message : 'Tente de novo em instantes.'); }
    finally { setSinalizando(null); }
  }

  // A imagem é desenhada à parte, no tamanho certo para impressão e apresentações (decisão 160).
  async function baixar() {
    setBaixando(true);
    try { await baixarMapa(dadosDoMapa); }
    catch { void avisar('Não foi possível gerar a imagem.', 'Tente de novo em instantes.'); }
    finally { setBaixando(false); }
  }

  async function remover(relacao: Relacao, x: ProcessoVinculado) {
    if (!(await confirmar({ titulo: 'Remover vínculo?', mensagem: `"${x.nome}" deixará de ser vinculado como processo de "${processo.nome}".`, acao: 'Remover vínculo' }))) return;
    setRemovendo(x.id);
    try { aoMudar(await desvincularProcesso(processo.id, relacao, x.id)); }
    catch (e) { void avisar('Não foi possível remover o vínculo.', e instanceof Error ? e.message : 'Tente de novo em instantes.'); }
    finally { setRemovendo(''); }
  }

  const ramo = (relacao: Relacao, itens: ProcessoVinculado[]) => {
    const t = TEXTOS[relacao];
    const sem = relacao === 'anterior' ? conexoes.sem_anterior : conexoes.sem_posterior;
    return (
      <div className={`mapa-ramo ${relacao}`}>
        <h4 className="mapa-rotulo">{t.titulo}{itens.length > 0 && <span className="conexoes-conta">{itens.length}</span>}</h4>
        {/* O botão de vincular fica no topo de cada lado; some quando o processo sinalizou que não há processo deste lado. */}
        {!somenteLeitura && !sem && <button type="button" className="mapa-vincular" onClick={() => setVinculando(relacao)}><Icone nome="mais" tamanho={16} />{t.vincular}</button>}
        {itens.length > 0 ? (
          <ul className="mapa-lista">
            {itens.map((x) => (
              <li key={x.id} className="mapa-no" data-id={x.id} onMouseEnter={() => setRealce(x.id)} onMouseLeave={() => setRealce('')} onFocus={() => setRealce(x.id)} onBlur={() => setRealce('')}>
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
        ) : sem ? (
          <p className="mapa-fim"><Icone nome="check" tamanho={16} /><span><strong>{t.nao_possui}</strong>{t.fim}</span></p>
        ) : <p className="mapa-vazio">{t.vazio}</p>}
        {!itens.length && conexoes.sinalizar && !somenteLeitura && (
          <label className="mapa-sinal">
            {/* Enquanto salva, a caixa já mostra a escolha nova. */}
            <input type="checkbox" checked={sinalizando === relacao ? !sem : sem} disabled={sinalizando === relacao} onChange={(e) => void sinalizar(relacao, e.target.checked)} />
            {t.nao_possui}
          </label>
        )}
      </div>
    );
  };

  const { anteriores, posteriores } = conexoes;
  return (
    <section className="cartao conexoes-processo" aria-labelledby="titulo-conexoes">
      <div className="conexoes-topo">
        <div className="conexoes-titulo">
          <h3 id="titulo-conexoes">Mapa de conexões</h3>
          <p>A sequência em que este processo se encaixa: o que acontece antes e o que acontece depois dele.</p>
        </div>
        <div className="conexoes-acoes">
          <button type="button" className="btn" onClick={() => setAmpliado(true)} title="Abre o mapa em tela cheia, com zoom"><Icone nome="expandir" tamanho={16} />Ampliar</button>
          <button type="button" className="btn" onClick={() => void baixar()} disabled={baixando} title="Baixa o mapa como imagem PNG em alta resolução">
            <Icone nome="baixar" tamanho={16} />{baixando ? 'Gerando imagem…' : 'Baixar imagem'}
          </button>
        </div>
      </div>
      <div className="mapa-conexoes">
        <div className="mapa-grade" ref={grade}>
          <svg className="mapa-linhas" aria-hidden="true">
            <defs><marker id="mapa-ponta" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M2.5 2.2 10 6l-7.5 3.8a1 1 0 0 1-1.4-1.1L2.2 6 1.1 3.3a1 1 0 0 1 1.4-1.1Z" /></marker></defs>
            <g ref={linhas} />
          </svg>
          {ramo('anterior', anteriores)}
          <div className="mapa-centro">
            <div className="mapa-central">
              <span className="mapa-central-rotulo">Processo atual</span>
              <span className="mapa-central-nome"><QuadroDoProcesso id={processo.id} icone={processo.icone} tamanho={18} /><strong>{processo.nome}</strong></span>
              <span className="mapa-central-conta">{conexoes.sem_anterior ? 'Sem anterior' : plural(anteriores.length, 'anterior', 'anteriores')} · {conexoes.sem_posterior ? 'sem posterior' : plural(posteriores.length, 'posterior', 'posteriores')}</span>
            </div>
          </div>
          {ramo('posterior', posteriores)}
        </div>
      </div>
      {ampliado && <VisualizadorDoMapa dados={dadosDoMapa} aoFechar={() => setAmpliado(false)} />}
      {vinculando && (
        <VincularProcessos processo={processo} relacao={vinculando} conexoes={conexoes} aoFechar={() => setVinculando(null)}
          aoVincular={(c) => { aoMudar(c); setVinculando(null); }} />
      )}
    </section>
  );
}

/**
 * A janela de seleção. O processo se escolhe em etapas, com a mesma lógica do "Mover ou copiar" (decisão 103):
 * organização, área e, por fim, os processos daquela área, cada etapa só com o que pertence à escolha anterior. Dá para
 * marcar processos de áreas diferentes: trocar de área mantém o que já foi marcado.
 */
function VincularProcessos({ processo, relacao, conexoes, aoVincular, aoFechar }: {
  processo: { id: string; nome: string; area_id: string | null };
  relacao: Relacao;
  conexoes: Conexoes;
  aoVincular: (c: Conexoes) => void;
  aoFechar: () => void;
}) {
  const t = TEXTOS[relacao];
  const [areas, setAreas] = useState<AreaResumo[] | null>(null);
  const [processos, setProcessos] = useState<ProcessoResumo[] | null>(null);
  const [sinalizados, setSinalizados] = useState<Set<string>>(new Set());
  const [orgId, setOrgId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [marcados, setMarcados] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    // Os processos sinalizados como "não possui" (decisão 161) aparecem indisponíveis; se a lista não vier, o servidor recusa.
    const vazio = { sem_anterior: [] as string[], sem_posterior: [] as string[] };
    Promise.all([listarAreas(), listarProcessos(), processosSinalizados(processo.id).catch(() => vazio)])
      .then(([a, l, sinal]) => { setAreas(a); setProcessos(l.filter((x) => x.id !== processo.id)); setSinalizados(new Set(relacao === 'anterior' ? sinal.sem_posterior : sinal.sem_anterior)); })
      .catch(() => { setAreas([]); setProcessos([]); setErro('Não foi possível carregar os processos.'); });
  }, [processo.id, relacao]);

  const carregando = areas === null || processos === null;
  const SEM_ORG = '_sem';
  const orgDaArea = (a: AreaResumo) => a.organizacao?.id ?? SEM_ORG;
  const organizacoes = useMemo(() => {
    const m = new Map<string, { id: string; nome: string }>();
    for (const a of areas ?? []) m.set(orgDaArea(a), { id: orgDaArea(a), nome: a.organizacao?.nome ?? 'Sem organização' });
    return [...m.values()].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
  }, [areas]);
  const areasDaOrg = useMemo(() => (areas ?? []).filter((a) => orgDaArea(a) === orgId).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')), [areas, orgId]);
  const processosDaArea = useMemo(() => (processos ?? []).filter((x) => x.area_id === areaId).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')), [processos, areaId]);
  const areaAtual = (areas ?? []).find((a) => a.id === processo.area_id);
  const orgAtual = areaAtual ? orgDaArea(areaAtual) : null;

  const jaVinculados = useMemo(() => new Set((relacao === 'anterior' ? conexoes.anteriores : conexoes.posteriores).map((x) => x.id)), [conexoes, relacao]);
  const noSentidoContrario = useMemo(() => new Set((relacao === 'anterior' ? conexoes.posteriores : conexoes.anteriores).map((x) => x.id)), [conexoes, relacao]);

  function escolherOrg(id: string) { setOrgId(id); setAreaId(''); setErro(''); }
  function escolherArea(id: string) { setAreaId(id); setErro(''); }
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
  const foraDaArea = marcados.filter((id) => !processosDaArea.some((x) => x.id === id)).length;
  const nomeDaArea = areasDaOrg.find((a) => a.id === areaId)?.nome ?? '';
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="vincular-titulo" onClick={() => !enviando && aoFechar()}>
      <form className="dialog vincular-processos" onClick={(e) => e.stopPropagation()} onSubmit={confirmarVinculo}>
        <div className="vincular-topo">
          <h2 id="vincular-titulo">{t.janela}</h2>
          <p>Selecione os processos que acontecem {relacao === 'anterior' ? 'antes' : 'depois'} de <b>{processo.nome}</b>.</p>
        </div>
        <fieldset className="mover-campos">
          <legend className="sr-only">Onde está o processo</legend>
          <div className="mover-campo">
            <label htmlFor="vp-org" className="mover-passo-cab"><span className={`mover-num${orgId ? ' feito' : ''}`}>{orgId ? '✓' : 1}</span>Organização</label>
            <select id="vp-org" value={orgId} onChange={(e) => escolherOrg(e.target.value)} disabled={carregando || enviando} autoFocus>
              <option value="">{carregando ? 'Carregando…' : 'Escolha a organização…'}</option>
              {organizacoes.map((o) => <option key={o.id} value={o.id}>{o.nome}{o.id === orgAtual ? ' (atual)' : ''}</option>)}
            </select>
          </div>
          <div className="mover-campo">
            <label htmlFor="vp-area" className="mover-passo-cab"><span className={`mover-num${areaId ? ' feito' : orgId ? '' : ' espera'}`}>{areaId ? '✓' : 2}</span>Área</label>
            <select id="vp-area" value={areaId} onChange={(e) => escolherArea(e.target.value)} disabled={!orgId || enviando}>
              <option value="">{orgId ? 'Escolha a área…' : 'Escolha a organização primeiro'}</option>
              {areasDaOrg.map((a) => <option key={a.id} value={a.id}>{a.nome}{a.id === processo.area_id ? ' (atual)' : ''}</option>)}
            </select>
          </div>
          <div className="mover-campo">
            <span className="mover-passo-cab" id="vp-proc"><span className={`mover-num${n ? ' feito' : areaId ? '' : ' espera'}`}>{n ? '✓' : 3}</span>Processos</span>
            <div className="vincular-lista" role="group" aria-labelledby="vp-proc">
              {!areaId ? <p className="vincular-aviso">{orgId ? 'Escolha a área para ver os processos.' : 'Escolha a organização e a área para ver os processos.'}</p>
                : processosDaArea.length === 0 ? <p className="vincular-aviso">Esta área não tem outros processos.</p>
                  : (
                    <div className="vincular-grupo">
                      <h3>{nomeDaArea}</h3>
                      {processosDaArea.map((x) => {
                        const ja = jaVinculados.has(x.id);
                        const contrario = noSentidoContrario.has(x.id);
                        const sinalizado = !ja && !contrario && sinalizados.has(x.id);
                        return (
                          <label key={x.id} className={`vincular-opcao${ja || contrario || sinalizado ? ' indisponivel' : ''}`} title={sinalizado ? `Este processo está sinalizado como "${t.sinalizado.replace('Sem', 'Não possui')}".` : undefined}>
                            <input type="checkbox" checked={ja || marcados.includes(x.id)} disabled={ja || contrario || sinalizado || enviando} onChange={() => alternar(x.id)} />
                            <QuadroDoProcesso id={x.id} icone={x.icone} tamanho={15} />
                            <span className="vincular-nome">{x.nome}</span>
                            {(ja || contrario || sinalizado) && <span className="vincular-estado">{ja ? 'Já vinculado' : contrario ? t.contrario : t.sinalizado}</span>}
                          </label>
                        );
                      })}
                    </div>
                  )}
            </div>
          </div>
        </fieldset>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions vincular-rodape">
          <span className="vincular-conta" aria-live="polite">
            {n === 0 ? 'Nenhum processo selecionado' : n === 1 ? '1 processo selecionado' : `${n} processos selecionados`}
            {foraDaArea > 0 && areaId ? <> ({foraDaArea} em outra área)</> : null}
          </span>
          <button type="button" className="btn" onClick={aoFechar} disabled={enviando}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={!n || enviando}>{enviando ? 'Vinculando…' : 'Vincular'}</button>
        </div>
      </form>
    </div>
  );
}
