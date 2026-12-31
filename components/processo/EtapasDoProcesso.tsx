'use client';
import { useRef, useState } from 'react';
import { confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { IconeIa } from '@/components/IconeIa';
import type { RegraRestrita } from '@/components/regra/OpcaoDasRegras';
import { LIMITES_DAS_ETAPAS, equipeDaAtividade, ondeDaAtividade, type EtapaDoProcesso, type EtapasGuardadas, type Passo } from '@/lib/processo/etapas';
import { urlPdfDasEtapas } from '@/lib/processos';
import { Galho } from './Galho';
import { GerarEtapas } from './GerarEtapas';
import { gravarEtapas } from './gravar';
import { useJanela } from './janela';

// "Etapas do processo" na Visão geral (decisão 299): como o processo acontece, em texto. A lista fica recolhida, com o nome
// quem executa e onde acontece (decisão 308); ao abrir uma etapa aparecem o texto e as atividades dela (decisão 307), numeradas e ligadas pela linha de pontos
// do PDF (decisão 306). Quem edita o processo gera com a Maia, corrige, inclui e exclui; cada mudança é gravada na hora, e a
// página pública só muda quando alguém publica o processo. No código e no banco, a lista de atividades se chama `subetapas`.

const L = LIMITES_DAS_ETAPAS;
/** O que o diálogo está editando: uma etapa ou uma atividade dela (`mae`), existente ou nova (`passo` nulo). */
type Edicao = { mae: string | null; passo: Passo | null };

/** Quem executa e onde acontece, lado a lado (decisão 308). O rótulo de cada um vai só para o leitor de tela: na tela, o ícone basta. */
const Quem = ({ equipe, onde }: { equipe: string; onde?: string }) => (equipe || onde ? (
  <span className="etapas-meta">
    {equipe && <small><Icone nome="pessoa" tamanho={13} /><span><span className="sr-only">Quem executa: </span>{equipe}</span></small>}
    {onde && <small><Icone nome="local" tamanho={13} /><span><span className="sr-only">Onde acontece: </span>{onde}</span></small>}
  </span>
) : null);

export function EtapasDoProcesso({ processoId, guardadas, descricao, temFluxograma, pops, regras, regrasRestritas, leitura, aoMudar, aoMudarDescricao }: {
  processoId: string;
  guardadas: EtapasGuardadas | null;
  descricao: string;
  temFluxograma: boolean;
  /** Quantos POPs ativos o processo tem. */
  pops: number;
  /** Quantas regras confirmadas, sem acesso restrito, o processo tem. */
  regras: number;
  /** As regras confirmadas de acesso restrito que a pessoa vê (decisões 319 e 320). */
  regrasRestritas: RegraRestrita[];
  leitura: boolean;
  aoMudar: (g: EtapasGuardadas) => void;
  /** A descrição nova, escolhida ao gerar as etapas. `salva`: o diálogo já gravou. */
  aoMudarDescricao: (html: string, salva: boolean) => void;
}) {
  const etapas = guardadas?.etapas ?? [];
  const [abertas, setAbertas] = useState<string[]>([]);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [gerando, setGerando] = useState(false);
  const [movendo, setMovendo] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState(''); // para o leitor de tela: onde a etapa foi parar
  const lista = useRef<HTMLOListElement>(null);
  const todas = etapas.length > 0 && etapas.every((e) => abertas.includes(e.id));

  if (leitura && !etapas.length) return null;
  const alternar = (id: string) => setAbertas((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  /** Grava a lista nova; falso quando a pessoa desistiu por causa do aviso de nome. */
  async function gravar(novas: EtapaDoProcesso[]) {
    const g = await gravarEtapas(processoId, novas, guardadas?.salvo_em ?? null);
    if (g) aoMudar(g);
    return !!g;
  }

  /** As setas do rodapé da etapa: troca de lugar com a vizinha e grava na hora. */
  async function moverEtapa(de: number, para: number) {
    if (movendo) return;
    const { id, nome } = etapas[de];
    setErro('');
    setMovendo(true);
    try {
      if (await gravar(mover(etapas, de, para))) {
        setAviso(`${nome} agora é a etapa ${para + 1}.`);
        // O foco continua na seta; se a etapa chegou à ponta e a seta se desligou, vai para a outra.
        requestAnimationFrame(() => {
          const setas = [...(lista.current?.querySelectorAll<HTMLButtonElement>(`[data-etapa="${CSS.escape(id)}"] .etapas-ordem button`) ?? [])];
          const [sobe, desce] = setas;
          const usada = para < de ? sobe : desce;
          (usada?.disabled ? setas.find((b) => !b.disabled) : usada)?.focus();
        });
      }
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível mudar a ordem. Tente de novo.'); }
    setMovendo(false);
  }

  return (
    <section className="cartao etapas-proc" id="etapas" aria-labelledby="titulo-etapas">
      <div className="sec-titulo">
        <h3 id="titulo-etapas">Etapas do processo</h3>
        <div className="sec-titulo-acoes">
          {etapas.length > 0 && <a className="btn btn-ghost" href={urlPdfDasEtapas(processoId)} download><Icone nome="baixar" tamanho={16} />Baixar PDF</a>}
          {!leitura && <button type="button" className="btn btn-ghost btn-ia btn-ia-grad" onClick={() => setGerando(true)}><IconeIa tipo="texto" />{etapas.length ? 'Gerar de novo' : 'Gerar com a Maia'}</button>}
        </div>
      </div>

      {etapas.length === 0 && <p className="notice etapas-vazio">Nenhuma etapa cadastrada.</p>}
      {etapas.length > 0 && (
        <ol className="etapas-lista" role="list" ref={lista}>
          {etapas.map((e, i) => {
            const aberta = abertas.includes(e.id);
            const numero = <span className="etapas-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>;
            const cabecalho = <><strong><span className="sr-only">Etapa {i + 1}: </span>{e.nome}</strong><Quem equipe={e.equipe} onde={e.onde} /></>;
            // Quem só lê não abre uma etapa que não tem nada dentro.
            if (leitura && !e.texto && !e.subetapas.length) return <li key={e.id}>{numero}<div className="etapas-linha etapas-linha-fixa">{cabecalho}</div></li>;
            return (
              <li key={e.id} data-etapa={e.id} className={aberta ? 'aberta' : undefined}>
                {numero}
                <div className="etapas-lado">
                  <div className="etapas-antes">
                    {aberta && e.subetapas.length > 0 && <span className="etapas-trilho etapas-trilho-topo" aria-hidden="true" />}
                    <div className="etapas-topo">
                      <button type="button" className="etapas-linha" aria-expanded={aberta} onClick={() => alternar(e.id)}>{cabecalho}</button>
                      {aberta && !leitura && <button type="button" className="etapas-editar" aria-label="Editar etapa" onClick={() => setEdicao({ mae: null, passo: e })}><Icone nome="editar" tamanho={16} /><span>Editar etapa</span></button>}
                      {/* A seta repete o botão do nome, para quem usa o mouse: fica fora do Tab e do leitor de tela. */}
                      <button type="button" className="etapas-seta" tabIndex={-1} aria-hidden="true" onClick={() => alternar(e.id)}><Icone nome="seta-baixo" tamanho={18} /></button>
                    </div>
                    {aberta && e.texto && <p>{e.texto}</p>}
                    {aberta && e.subetapas.length > 0 && <div className="etapas-rotulo"><Icone nome="bifurcacao" tamanho={16} /><span>Atividades</span><b>{e.subetapas.length}</b></div>}
                  </div>
                  {aberta && e.subetapas.length > 0 && (
                    <ol className="etapas-subs" role="list">
                      {e.subetapas.map((s, k) => {
                        // Quem executa e onde acontece só aparecem na atividade quando não são os da etapa, que já estão no título.
                        const quem = equipeDaAtividade(e, s), onde = ondeDaAtividade(e, s);
                        return (
                        <li className={quem || onde || s.texto ? 'etapas-sub' : 'etapas-sub etapas-sub-so-nome'} key={s.id}>
                          {k < e.subetapas.length - 1 && <span className="etapas-trilho" aria-hidden="true" />}
                          <Galho largura={46.4} raio={4.2} className="etapas-galho" />
                          <Galho largura={37.4} raio={4.2} className="etapas-galho etapas-galho-celular" />
                          <div className="etapas-sub-topo">
                            <span className="etapas-chip">{i + 1}.{k + 1}</span>
                            <strong>{s.nome}</strong>
                            {!leitura && <button type="button" className="etapas-lapis" aria-label={`Editar atividade: ${s.nome}`} title="Editar atividade" onClick={() => setEdicao({ mae: e.id, passo: s })}><Icone nome="editar" tamanho={17} /></button>}
                          </div>
                          <Quem equipe={quem} onde={onde} />
                          {s.texto && <p>{s.texto}</p>}
                        </li>
                        );
                      })}
                    </ol>
                  )}
                  {aberta && !leitura && (
                    <div className="etapas-rodape">
                      {e.subetapas.length < L.subetapas && <button type="button" className="etapas-mais" onClick={() => setEdicao({ mae: e.id, passo: null })}><Icone nome="mais" tamanho={15} />Adicionar atividade</button>}
                      {etapas.length > 1 && (
                        <span className="etapas-ordem" aria-busy={movendo}>
                          <button type="button" aria-label="Subir etapa" title="Subir etapa" disabled={i === 0} onClick={() => void moverEtapa(i, i - 1)}><Icone nome="seta-cima" tamanho={17} /></button>
                          <button type="button" aria-label="Descer etapa" title="Descer etapa" disabled={i === etapas.length - 1} onClick={() => void moverEtapa(i, i + 1)}><Icone nome="seta-para-baixo" tamanho={17} /></button>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {erro && <p className="form-erro" role="alert">{erro}</p>}
      <span className="sr-only" role="status">{aviso}</span>
      {((!leitura && etapas.length < L.etapas) || etapas.length > 1) && (
        <div className="etapas-pe">
          {!leitura && etapas.length < L.etapas && <button type="button" className="btn btn-tracejado" onClick={() => setEdicao({ mae: null, passo: null })}><Icone nome="mais" tamanho={16} />Adicionar etapa</button>}
          {etapas.length > 1 && <button type="button" className="etapas-todas" onClick={() => setAbertas(todas ? [] : etapas.map((e) => e.id))}>{todas ? 'Fechar todas' : 'Abrir todas'}</button>}
        </div>
      )}
      {!leitura && <p className="notice">Vai para a página pública quando você publicar o processo.</p>}

      {edicao && <DialogoDaEtapa key={`${edicao.mae ?? ''}:${edicao.passo?.id ?? 'nova'}`} etapas={etapas} edicao={edicao} aoGravar={gravar} aoAbrir={(id) => setAbertas((a) => [...new Set([...a, id])])} aoFechar={() => setEdicao(null)} />}
      {gerando && (
        <GerarEtapas processoId={processoId} guardadas={guardadas} descricao={descricao} temFluxograma={temFluxograma} pops={pops} regras={regras} regrasRestritas={regrasRestritas}
          aoSalvar={(g, html, salva) => { aoMudar(g); if (html) aoMudarDescricao(html, salva); setAbertas([]); setGerando(false); }} aoFechar={() => setGerando(false)} />
      )}
    </section>
  );
}

const novoId = () => Math.random().toString(36).slice(2, 10);
const mover = <T,>(lista: T[], de: number, para: number) => { const l = [...lista]; const [x] = l.splice(de, 1); l.splice(para, 0, x); return l; };

/** Um campo da janela, com o ícone dentro dele, à esquerda. */
const Campo = ({ rotulo, icone, children }: { rotulo: string; icone: string; children: React.ReactNode }) => (
  <label className="field"><span>{rotulo}</span><span className="campo-com-icone"><Icone nome={icone} />{children}</span></label>
);

/** Editar, incluir ou excluir uma etapa ou uma atividade. A faixa do topo diz qual das duas é: azul, a cor da tag "Processo",
    na etapa, e índigo, a cor do número na lista, na atividade (decisão 322). O que a pessoa muda fica marcado: a Maia mantém ao gerar de novo. */
function DialogoDaEtapa({ etapas, edicao, aoGravar, aoAbrir, aoFechar }: {
  etapas: EtapaDoProcesso[]; edicao: Edicao;
  aoGravar: (novas: EtapaDoProcesso[]) => Promise<boolean>; aoAbrir: (etapaId: string) => void; aoFechar: () => void;
}) {
  const { mae, passo } = edicao;
  const tipo = mae ? 'atividade' : 'etapa';
  const irmas: Passo[] = mae ? etapas.find((e) => e.id === mae)?.subetapas ?? [] : etapas;
  const onde = passo ? irmas.findIndex((x) => x.id === passo.id) : irmas.length;
  const [nome, setNome] = useState(passo?.nome ?? '');
  const [equipe, setEquipe] = useState(passo?.equipe ?? '');
  const [lugar, setLugar] = useState(passo?.onde ?? ''); // onde acontece (`onde`, logo acima, é a posição na lista)
  const [texto, setTexto] = useState(passo?.texto ?? '');
  const [posicao, setPosicao] = useState(onde);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const quantas = passo ? irmas.length : irmas.length + 1;
  // O número de quem está sendo editado, como na lista: "05" ou "5.1". Quem está sendo incluído ainda não tem.
  const numero = !passo ? '' : mae ? `${etapas.findIndex((e) => e.id === mae) + 1}.${onde + 1}` : String(onde + 1).padStart(2, '0');
  const mudouOTexto = nome.trim() !== (passo?.nome ?? '') || equipe.trim() !== (passo?.equipe ?? '') || lugar.trim() !== (passo?.onde ?? '') || texto.trim() !== (passo?.texto ?? '');
  const mudou = mudouOTexto || posicao !== onde;

  /** Fechar sem salvar: com algo digitado, pergunta antes (um clique fora da janela não pode levar o texto embora). */
  async function fechar() {
    if (salvando) return;
    if (mudou && !(await confirmar({ titulo: 'Descartar as mudanças?', mensagem: `O que você escreveu nesta ${tipo} não foi salvo.`, acao: 'Descartar', perigo: true }))) return;
    aoFechar();
  }
  const caixa = useJanela<HTMLFormElement>(() => void fechar());
  const fora = useRef(false); // o clique começou fora da janela (selecionar texto e soltar fora não fecha)

  /** Aplica a mudança na lista certa: a das etapas ou a das atividades da etapa. */
  const comIrmas = (f: (l: Passo[]) => Passo[]): EtapaDoProcesso[] => (mae
    ? etapas.map((e) => (e.id === mae ? { ...e, subetapas: f(e.subetapas) } : e))
    : f(etapas) as EtapaDoProcesso[]);
  async function gravar(novas: EtapaDoProcesso[], abrir: string | null) {
    setErro('');
    setSalvando(true);
    try {
      if (await aoGravar(novas)) { if (abrir) aoAbrir(abrir); return aoFechar(); }
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar. Tente de novo.'); }
    setSalvando(false);
  }
  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    if (passo && !mudou) return aoFechar(); // nada mudou: não grava nem marca a etapa como editada
    const id = passo?.id ?? novoId();
    // Só o texto escrito por uma pessoa fica marcado para a Maia manter. Mudar a posição não marca.
    const novo = { id, nome: nome.trim(), equipe: equipe.trim(), ...(lugar.trim() ? { onde: lugar.trim() } : {}), texto: texto.trim(), ...(mudouOTexto || passo?.editada ? { editada: true } : {}) };
    void gravar(comIrmas((l) => {
      const completa = mae ? novo : { ...novo, subetapas: (passo as EtapaDoProcesso | null)?.subetapas ?? [] };
      const lista = passo ? l.map((x) => (x.id === id ? completa : x)) : [...l, completa];
      return mover(lista, passo ? onde : lista.length - 1, posicao);
    }), mae ?? id);
  }
  async function excluir() {
    const filhas = mae ? 0 : (passo as EtapaDoProcesso).subetapas.length;
    if (!(await confirmar({ titulo: `Excluir a ${tipo} "${passo!.nome}"?`, mensagem: filhas ? `${filhas === 1 ? 'A atividade dela também será excluída' : `As ${filhas} atividades dela também serão excluídas`}.` : undefined, acao: `Excluir ${tipo}`, perigo: true }))) return;
    void gravar(comIrmas((l) => l.filter((x) => x.id !== passo!.id)), null);
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby={numero ? 'titulo-da-etapa numero-da-etapa' : 'titulo-da-etapa'}
      onMouseDown={(ev) => { fora.current = ev.target === ev.currentTarget; }} onClick={(ev) => { if (fora.current && ev.target === ev.currentTarget) void fechar(); }}>
      <form ref={caixa} tabIndex={-1} className={`dialog dialog-lg dialogo-etapa janela-do-passo passo-${tipo}`} onSubmit={salvar}>
        <div className="passo-faixa">
          <span className="passo-quadro"><Icone nome={mae ? 'bifurcacao' : 'lista-numerada'} tamanho={21} /></span>
          <h2 id="titulo-da-etapa">{passo ? `Editar ${tipo}` : `Adicionar ${tipo}`}</h2>
          {numero && <span className="passo-numero" id="numero-da-etapa">{numero}</span>}
        </div>
        <Campo rotulo={`Nome da ${tipo}`} icone="texto"><input value={nome} onChange={(ev) => setNome(ev.target.value)} maxLength={L.nome} required minLength={2} autoFocus data-foco-inicial placeholder="O que é feito. Ex.: Conferir o pedido" disabled={salvando} /></Campo>
        <Campo rotulo="Quem executa" icone="pessoa"><input value={equipe} onChange={(ev) => setEquipe(ev.target.value)} maxLength={L.equipe} placeholder={mae ? 'Só quando é outro cargo ou outra equipe' : 'Cargo ou equipe. Ex.: Analista, Equipe de atendentes'} disabled={salvando} /></Campo>
        <Campo rotulo="Onde acontece" icone="local"><input value={lugar} onChange={(ev) => setLugar(ev.target.value)} maxLength={L.onde} placeholder={mae ? 'Só quando é em outro lugar' : 'Área, setor ou quem é de fora. Ex.: Financeiro, Cliente'} disabled={salvando} /></Campo>
        <label className="field"><span>O que acontece</span><textarea rows={mae ? 3 : 5} value={texto} onChange={(ev) => setTexto(ev.target.value)} maxLength={L.texto} disabled={salvando} /></label>
        {quantas > 1 && (
          <Campo rotulo="Posição" icone="ordem">
            <select value={posicao} onChange={(ev) => setPosicao(Number(ev.target.value))} disabled={salvando}>
              {Array.from({ length: quantas }, (_, i) => <option key={i} value={i}>{i + 1}ª {tipo}</option>)}
            </select>
          </Campo>
        )}
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions">
          {passo && <button type="button" className="btn btn-ghost etapas-excluir" onClick={() => void excluir()} disabled={salvando}><Icone nome="lixo" tamanho={16} />Excluir</button>}
          <button type="button" className="btn" onClick={() => void fechar()} disabled={salvando}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={salvando || nome.trim().length < 2}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </div>
  );
}
