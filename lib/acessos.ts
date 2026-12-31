'use client';
// Cliente do controle de acesso por papéis (decisões 178 e 179). A tela usa `useAcesso` só para mostrar ou esconder ações:
// quem decide de verdade é o servidor, em toda chamada.
import { useEffect, useLayoutEffect, useState } from 'react';
import type { Capacidade, MeuAcesso, Papel, TipoDeRecurso } from './acesso/papeis';
import { ErroCliente } from './fluxogramas';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

// --- O acesso de quem está logado -------------------------------------------------------------------------------------

export type RecursoDaTela = TipoDeRecurso | 'pop' | 'fluxograma' | 'gravacao' | 'entrevista';
const guardados = new Map<string, MeuAcesso>();
const CHAVE = 'incflow:papeis-ativos';
// Sem papéis (antes da migração 0039), quem entra já edita: a tela não espera a resposta para mostrar as ações.
const ANTES_DOS_PAPEIS: Capacidade[] = ['ver', 'criar', 'editar', 'publicar', 'conversas', 'organizar'];

/** O que a pessoa logada pode fazer no recurso. Enquanto carrega, com papéis ligados, nada além de ver. */
export function useAcesso(recurso: RecursoDaTela, id: string | null | undefined) {
  const chave = id ? `${recurso}:${id}` : '';
  const [a, setA] = useState<MeuAcesso | null>(null);
  const [papeisLigados, setPapeisLigados] = useState(false);
  useLayoutEffect(() => {
    try { setPapeisLigados(localStorage.getItem(CHAVE) === '1'); } catch { /* sem armazenamento: segue */ }
    setA(chave ? guardados.get(chave) ?? null : null);
  }, [chave]);
  useEffect(() => {
    if (!chave) return;
    let vivo = true;
    api<MeuAcesso>(`/api/acessos/meu?recurso=${recurso}&id=${id}`).then((x) => {
      if (!x || !Array.isArray(x.pode)) return; // resposta inesperada: fica como está
      guardados.set(chave, x);
      try { localStorage.setItem(CHAVE, x.ativo ? '1' : '0'); } catch { /* idem */ }
      if (vivo) { setA(x); setPapeisLigados(x.ativo); }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [chave, recurso, id]);
  return {
    carregado: !!a,
    /** O controle por papéis está ligado. */
    ativo: a?.ativo ?? papeisLigados,
    admin: a?.admin ?? false,
    papel: (a?.papel ?? null) as Papel | null,
    pode: (cap: Capacidade) => (a ? a.pode.includes(cap) : !papeisLigados && ANTES_DOS_PAPEIS.includes(cap)),
    /** Sem ver o processo no INCFlow (sem papel, ou só Leitor da biblioteca), mas com algo dentro dele: vê a descrição e o fluxograma, para ter contexto. */
    contexto: !!a?.contexto,
    /** Vê as regras de negócio do processo. Enquanto carrega, com papéis ligados, não. */
    regras: a ? a.regras !== false : !papeisLigados,
    /** POP: pode mover e copiar (Gestor ou dono do POP). Enquanto carrega, com papéis ligados, não. */
    mover: a ? !!a.mover : !papeisLigados,
  };
}
export type AcessoNaTela = ReturnType<typeof useAcesso>;

// --- Grupos ---------------------------------------------------------------------------------------------------------

export type Grupo = { id: string; nome: string; descricao: string; padrao: boolean; pessoas: string[]; total_pessoas: number; total_acessos: number };
export const listarGrupos = () => api<{ ativo: boolean; grupos: Grupo[] }>('/api/grupos');
export const criarGrupo = (d: { nome: string; descricao?: string }) => api<{ id: string }>('/api/grupos', { method: 'POST', body: JSON.stringify(d) });
export const alterarGrupo = (id: string, d: { nome?: string; descricao?: string; pessoas?: string[] }) => api(`/api/grupos/${id}`, { method: 'PATCH', body: JSON.stringify(d) });
export const excluirGrupo = (id: string) => api(`/api/grupos/${id}`, { method: 'DELETE' });

// --- Acessos de um recurso ------------------------------------------------------------------------------------------

export type Titular = { tipo: 'pessoa' | 'grupo'; id: string; nome: string; email?: string; padrao?: boolean; total_pessoas?: number };
export type AcessosDoRecurso = {
  recurso: { tipo: TipoDeRecurso; id: string; nome: string; restrito: boolean };
  acima: { tipo: TipoDeRecurso; nome: string }[];
  /** O acesso padrão: o que toda pessoa cadastrada recebe aqui (dado neste nível, ou herdado de cima). */
  padrao: { grupo_id: string; papel: Papel | null; herdado: { papel: Papel; origem: { tipo: TipoDeRecurso; nome: string } } | null } | null;
  /** Quem tem acesso por atribuição (responsável pela criação, quem valida, quem confirma as regras). */
  atribuidos: { titular: Titular; papel: Papel | null; motivo: string }[];
  diretos: { titular: Titular; papel: Papel }[];
  herdados: { titular: Titular; papel: Papel; origem: { tipo: TipoDeRecurso; nome: string } }[];
  administradores: number;
  disponiveis: { grupos: Titular[]; pessoas: Titular[] };
};
export const obterAcessos = (recurso: TipoDeRecurso, id: string) => api<AcessosDoRecurso>(`/api/acessos?recurso=${recurso}&id=${id}`);
/** Dá, muda ou tira (com `papel: null`) o papel de uma pessoa ou de um grupo. */
export const definirAcesso = (recurso: TipoDeRecurso, id: string, titular: { tipo: 'pessoa' | 'grupo'; id: string }, papel: Papel | null) =>
  api<AcessosDoRecurso>('/api/acessos', { method: 'PUT', body: JSON.stringify({ recurso, id, titular, papel }) });
export const restringirAcesso = (recurso: 'area' | 'processo' | 'pop', id: string, restrito: boolean) =>
  api<AcessosDoRecurso>('/api/acessos/restrito', { method: 'PUT', body: JSON.stringify({ recurso, id, restrito }) });

// --- Visão do administrador -----------------------------------------------------------------------------------------

export type ResumoDasPessoas = { ativo: boolean; pessoas: Record<string, { grupos: string[]; acessos: number }>; padrao_com_acesso?: boolean; por_grupo?: Record<string, boolean> };
export const resumoDasPessoas = () => api<ResumoDasPessoas>('/api/acessos/resumo');
/** Por que a pessoa tem acesso: tudo o que dá acesso a ela, com a origem. */
export type AcessosDaPessoa = {
  pessoa: { id: string; nome: string; email: string; admin: boolean };
  grupos: string[];
  fontes: { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; papel: Papel | null; origem: 'individual' | 'grupo' | 'padrao' | 'atribuicao'; detalhe: string; restrito: boolean }[];
};
export const acessosDaPessoa = (id: string) => api<AcessosDaPessoa>(`/api/acessos/pessoa/${id}`);

// --- Quem acessa cada documento (decisão 334) -----------------------------------------------------------------------

export type DocumentoParaBusca = { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; codigo: string | null; identificacao: string | null };
/** `parte`: sem papel no recurso, só em algo de dentro dele. `detalhe` e `onde` já vêm escritos ("Grupo Compras", "na área Compras"). */
export type LinhaDeQuemAcessa = { id: string; nome: string; email: string; papel: Papel | null; alcance: 'admin' | 'total' | 'parte'; edita: boolean; detalhe: string; onde: string; mais: string };
export type QuemAcessaORecurso = { recurso: { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; restrito: boolean }; pessoas: LinhaDeQuemAcessa[] };
export const listarDocumentos = () => api<DocumentoParaBusca[]>('/api/acessos/documentos');
type Ref = { id: string; nome: string };
/** O que a pessoa tem numa área: o papel que vale nela ou, sem papel, os itens de dentro que ela alcança. */
export type Casa = { papel: Papel; mais?: number } | { parte: { processos: number; pops: number } };
export type VisaoGeral = { organizacoes: Ref[]; organizacao: Ref | null; areas: Ref[]; pessoas: { id: string; nome: string; email: string; casas: Record<string, Casa> }[]; administradores: number };
export type DetalheDaCasa = { pessoa: Ref; area: Ref; naArea: { papel: Papel; detalhe: string; onde: string } | null; itens: { tipo: 'processo' | 'pop'; id: string; nome: string; papel: Papel | null; detalhe: string }[] };
export const visaoGeral = (org?: string | null) => api<VisaoGeral>(`/api/acessos/visao${org ? `?org=${org}` : ''}`);
export const detalheDaCasa = (pessoa: string, area: string) => api<DetalheDaCasa>(`/api/acessos/visao/casa?pessoa=${pessoa}&area=${area}`);
export const quemAcessa = (recurso: TipoDeRecurso, id: string) => api<QuemAcessaORecurso>(`/api/acessos/quem?recurso=${recurso}&id=${id}`);
