'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { obterCatalogo } from '@/lib/biblioteca/cliente';
import type { Catalogo } from '@/lib/biblioteca/tipos';

// O catálogo da organização escolhida, lido uma vez e partilhado pelas telas da Biblioteca. A escolha fica no navegador.
// Enquanto `estado` é 'carregando', `catalogo` pode ainda ser o da organização anterior (ou nulo): as telas só mostram
// listas e mensagens de vazio com `estado === 'pronto'`.

const CHAVE = 'biblioteca.org';
const lida = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
const guardar = (id: string) => { try { localStorage.setItem(CHAVE, id); } catch { /* navegador sem armazenamento */ } };

type Estado = 'carregando' | 'pronto' | 'erro';
type Valor = {
  catalogo: Catalogo | null;
  estado: Estado;
  /** A organização pedida, já antes de a resposta chegar (o valor do seletor do topo). */
  organizacaoEscolhida: string | null;
  escolherOrganizacao(id: string): void;
  garantirOrganizacao(id: string): void;
  recarregar(): void;
};

const Contexto = createContext<Valor | null>(null);

export function ProvedorDaBiblioteca({ children }: { children: ReactNode }) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [estado, setEstado] = useState<Estado>('carregando');
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const pedida = useRef<string | null>(null);
  const vez = useRef(0); // só a resposta do último pedido vale
  const comecou = useRef(false);
  const visiveis = useRef<string[] | null>(null); // as organizações que a pessoa vê, depois da primeira resposta

  const carregar = useCallback((org: string | null) => {
    const minha = ++vez.current;
    comecou.current = true;
    pedida.current = org;
    setEscolhida(org);
    setEstado('carregando');
    obterCatalogo({ org }).then((c) => {
      if (minha !== vez.current) return;
      pedida.current = c.organizacao?.id ?? null;
      visiveis.current = c.organizacoes.map((o) => o.id);
      setEscolhida(pedida.current);
      setCatalogo(c);
      setEstado('pronto');
    }).catch(() => { if (minha === vez.current) setEstado('erro'); });
  }, []);

  useEffect(() => { carregar(pedida.current ?? lida()); }, [carregar]);

  const escolherOrganizacao = useCallback((id: string) => {
    guardar(id);
    carregar(id);
  }, [carregar]);

  const garantirOrganizacao = useCallback((id: string) => {
    if (id === pedida.current || (visiveis.current && !visiveis.current.includes(id))) return;
    guardar(id);
    if (comecou.current) carregar(id);
    else pedida.current = id;
  }, [carregar]);

  const recarregar = useCallback(() => carregar(pedida.current), [carregar]);

  const valor = useMemo(
    () => ({ catalogo, estado, organizacaoEscolhida: escolhida, escolherOrganizacao, garantirOrganizacao, recarregar }),
    [catalogo, estado, escolhida, escolherOrganizacao, garantirOrganizacao, recarregar],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useBiblioteca() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useBiblioteca precisa estar dentro de ProvedorDaBiblioteca.');
  return v;
}
