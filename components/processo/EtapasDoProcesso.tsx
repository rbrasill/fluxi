'use client';
import { useRef, useState } from 'react';
import { confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { IconeIa } from '@/components/IconeIa';
import { LIMITES_DAS_ETAPAS, type EtapaDoProcesso, type EtapasGuardadas, type Passo } from '@/lib/processo/etapas';
import { urlPdfDasEtapas } from '@/lib/processos';
import { Galho } from './Galho';
import { GerarEtapas } from './GerarEtapas';
import { gravarEtapas } from './gravar';
import { useJanela } from './janela';

// "Etapas do processo" na Visão geral (decisão 299): como o processo acontece, em texto. A lista fica recolhida, com o nome
// e quem faz; ao abrir uma etapa aparecem o texto e as subetapas. Quem edita o processo gera com a Maia, corrige, inclui
// e exclui; cada mudança é gravada na hora, e a página pública só muda quando alguém publica o processo.

const L = LIMITES_DAS_ETAPAS;
/** O que o diálogo está editando: uma etapa ou uma subetapa (`mae`), existente ou nova (`passo` nulo). */
type Edicao = { mae: string | null; passo: Passo | null };

const Equipe = ({ nome }: { nome: string }) => (nome ? <small><Icone nome="pessoa" tamanho={13} />{nome}</small> : null);

export function EtapasDoProcesso({ processoId, guardadas, descricao, temFluxograma, pops, leitura, aoMudar, aoMudarDescricao }: {
  processoId: string;
  guardadas: EtapasGuardadas | null;
  descricao: string;
  temFluxograma: boolean;
  /** Quantos POPs ativos o processo tem. */
  pops: number;
  leitura: boolean;
  aoMudar: (g: EtapasGuardadas) => void;
  /** A descrição nova, escolhida ao gerar as etapas. `salva`: o diálogo já gravou. */
  aoMudarDescricao: (html: string, salva: boolean) => void;
}) {
  const etapas = guardadas?.etapas ?? [];
  const [abertas, setAbertas] = useState<string[]>([]);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [gerando, setGerando] = useState(false);
  const todas = etapas.length > 0 && etapas.every((e) => abertas.includes(e.id));

  if (leitura && !etapas.length) return null;
  const alternar = (id: string) => setAbertas((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  /** Grava a lista nova; falso quando a pessoa desistiu por causa do aviso de nome. */
  async function gravar(novas: EtapaDoProcesso[]) {
    const g = await gravarEtapas(processoId, novas, guardadas?.salvo_em ?? null);
    if (g) aoMudar(g);
    return !!g;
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
        <ol className="etapas-lista" role="list">
          {etapas.map((e, i) => {
            const aberta = abertas.includes(e.id);
            const cabecalho = <><span className="etapas-num">{i + 1}</span><span className="etapas-nome"><strong>{e.nome}</strong><Equipe nome={e.equipe} /></span></>;
            // Quem só lê não abre uma etapa que não tem nada dentro.
            if (leitura && !e.texto && !e.subetapas.length) return <li key={e.id}><div className="etapas-linha etapas-linha-fixa">{cabecalho}</div></li>;
            return (
              <li key={e.id}>
                <button type="button" className="etapas-linha" aria-expanded={aberta} aria-controls={`etapa-${e.id}`} onClick={() => alternar(e.id)}>
                  {cabecalho}
                  <Icone nome="seta-baixo" tamanho={18} />
                </button>
                <div className="etapas-corpo" id={`etapa-${e.id}`} hidden={!aberta}>
                  {e.texto && <p>{e.texto}</p>}
                  {!leitura && (
                    <div className="etapas-acoes">
                      <button type="button" onClick={() => setEdicao({ mae: null, passo: e })}><Icone nome="editar" tamanho={14} />Editar etapa</button>
                      {e.subetapas.length < L.subetapas && <button type="button" onClick={() => setEdicao({ mae: e.id, passo: null })}><Icone nome="mais" tamanho={14} />Adicionar subetapa</button>}
                    </div>
                  )}
                  {e.subetapas.map((s) => (
                    <div className="etapas-sub" key={s.id}>
                      <Galho largura={40} acima={10.4} className="etapas-galho" />
                      <span className="etapas-nome"><strong>{s.nome}</strong><Equipe nome={s.equipe} /></span>
                      {s.texto && <p>{s.texto}</p>}
                      {!leitura && <div className="etapas-acoes"><button type="button" onClick={() => setEdicao({ mae: e.id, passo: s })}><Icone nome="editar" tamanho={14} />Editar subetapa</button></div>}
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {((!leitura && etapas.length < L.etapas) || etapas.length > 1) && (
        <div className="etapas-pe">
          {!leitura && etapas.length < L.etapas && <button type="button" className="btn btn-tracejado" onClick={() => setEdicao({ mae: null, passo: null })}><Icone nome="mais" tamanho={16} />Adicionar etapa</button>}
          {etapas.length > 1 && <button type="button" className="etapas-todas" onClick={() => setAbertas(todas ? [] : etapas.map((e) => e.id))}>{todas ? 'Fechar todas' : 'Abrir todas'}</button>}
        </div>
      )}
      {!leitura && <p className="notice">Vai para a página pública quando você publicar o processo.</p>}

      {edicao && <DialogoDaEtapa key={`${edicao.mae ?? ''}:${edicao.passo?.id ?? 'nova'}`} etapas={etapas} edicao={edicao} aoGravar={gravar} aoAbrir={(id) => setAbertas((a) => [...new Set([...a, id])])} aoFechar={() => setEdicao(null)} />}
      {gerando && (
        <GerarEtapas processoId={processoId} guardadas={guardadas} descricao={descricao} temFluxograma={temFluxograma} pops={pops}
          aoSalvar={(g, html, salva) => { aoMudar(g); if (html) aoMudarDescricao(html, salva); setAbertas([]); setGerando(false); }} aoFechar={() => setGerando(false)} />
      )}
    </section>
  );
}

const novoId = () => Math.random().toString(36).slice(2, 10);
const mover = <T,>(lista: T[], de: number, para: number) => { const l = [...lista]; const [x] = l.splice(de, 1); l.splice(para, 0, x); return l; };

/** Editar, incluir ou excluir uma etapa ou uma subetapa. O que a pessoa muda fica marcado: a Maia mantém ao gerar de novo. */
function DialogoDaEtapa({ etapas, edicao, aoGravar, aoAbrir, aoFechar }: {
  etapas: EtapaDoProcesso[]; edicao: Edicao;
  aoGravar: (novas: EtapaDoProcesso[]) => Promise<boolean>; aoAbrir: (etapaId: string) => void; aoFechar: () => void;
}) {
  const { mae, passo } = edicao;
  const tipo = mae ? 'subetapa' : 'etapa';
  const irmas: Passo[] = mae ? etapas.find((e) => e.id === mae)?.subetapas ?? [] : etapas;
  const onde = passo ? irmas.findIndex((x) => x.id === passo.id) : irmas.length;
  const [nome, setNome] = useState(passo?.nome ?? '');
  const [equipe, setEquipe] = useState(passo?.equipe ?? '');
  const [texto, setTexto] = useState(passo?.texto ?? '');
  const [posicao, setPosicao] = useState(onde);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const quantas = passo ? irmas.length : irmas.length + 1;
  const mudouOTexto = nome.trim() !== (passo?.nome ?? '') || equipe.trim() !== (passo?.equipe ?? '') || texto.trim() !== (passo?.texto ?? '');
  const mudou = mudouOTexto || posicao !== onde;

  /** Fechar sem salvar: com algo digitado, pergunta antes (um clique fora da janela não pode levar o texto embora). */
  async function fechar() {
    if (salvando) return;
    if (mudou && !(await confirmar({ titulo: 'Descartar as mudanças?', mensagem: `O que você escreveu nesta ${tipo} não foi salvo.`, acao: 'Descartar', perigo: true }))) return;
    aoFechar();
  }
  const caixa = useJanela<HTMLFormElement>(() => void fechar());
  const fora = useRef(false); // o clique começou fora da janela (selecionar texto e soltar fora não fecha)

  /** Aplica a mudança na lista certa: a das etapas ou a das subetapas da etapa. */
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
    const novo = { id, nome: nome.trim(), equipe: equipe.trim(), texto: texto.trim(), ...(mudouOTexto || passo?.editada ? { editada: true } : {}) };
    void gravar(comIrmas((l) => {
      const completa = mae ? novo : { ...novo, subetapas: (passo as EtapaDoProcesso | null)?.subetapas ?? [] };
      const lista = passo ? l.map((x) => (x.id === id ? completa : x)) : [...l, completa];
      return mover(lista, passo ? onde : lista.length - 1, posicao);
    }), mae ?? id);
  }
  async function excluir() {
    const filhas = mae ? 0 : (passo as EtapaDoProcesso).subetapas.length;
    if (!(await confirmar({ titulo: `Excluir a ${tipo} "${passo!.nome}"?`, mensagem: filhas ? `${filhas === 1 ? 'A subetapa dela também será excluída' : `As ${filhas} subetapas dela também serão excluídas`}.` : undefined, acao: `Excluir ${tipo}`, perigo: true }))) return;
    void gravar(comIrmas((l) => l.filter((x) => x.id !== passo!.id)), null);
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="titulo-da-etapa"
      onMouseDown={(ev) => { fora.current = ev.target === ev.currentTarget; }} onClick={(ev) => { if (fora.current && ev.target === ev.currentTarget) void fechar(); }}>
      <form ref={caixa} tabIndex={-1} className="dialog dialog-lg dialogo-etapa" onSubmit={salvar}>
        <h2 id="titulo-da-etapa">{passo ? `Editar ${tipo}` : `Adicionar ${tipo}`}</h2>
        <label className="field"><span>Nome</span><input value={nome} onChange={(ev) => setNome(ev.target.value)} maxLength={L.nome} required minLength={2} autoFocus data-foco-inicial placeholder="O que é feito. Ex.: Conferir o pedido" disabled={salvando} /></label>
        <label className="field"><span>Quem faz</span><input value={equipe} onChange={(ev) => setEquipe(ev.target.value)} maxLength={L.equipe} placeholder="Equipe ou cargo, com o setor. Ex.: Equipe de compras" disabled={salvando} /></label>
        <label className="field"><span>O que acontece</span><textarea rows={5} value={texto} onChange={(ev) => setTexto(ev.target.value)} maxLength={L.texto} disabled={salvando} /></label>
        {quantas > 1 && (
          <label className="field"><span>Posição</span>
            <select value={posicao} onChange={(ev) => setPosicao(Number(ev.target.value))} disabled={salvando}>
              {Array.from({ length: quantas }, (_, i) => <option key={i} value={i}>{i + 1}ª {tipo}</option>)}
            </select>
          </label>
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
