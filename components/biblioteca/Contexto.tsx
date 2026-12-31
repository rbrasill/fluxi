'use client';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { assinaturaDoCatalogo } from '@/lib/biblioteca/catalogo';
import { obterCatalogo, obterIndice } from '@/lib/biblioteca/cliente';
import * as regra from '@/lib/biblioteca/pedido-do-indice';
import type { Catalogo, Indice } from '@/lib/biblioteca/tipos';

// O catálogo da organização escolhida, lido uma vez e partilhado pelas telas da Biblioteca. A escolha fica no navegador.
// Enquanto `estado` é 'carregando', `catalogo` pode ainda ser o da organização anterior (ou nulo): as telas só mostram
// listas e mensagens de vazio com `estado === 'pronto'`.
// Numa aba que fica aberta, a cópia com mais de um minuto é pedida de novo ao mudar de página ou ao voltar para a aba,
// sem passar por 'carregando'.
// O índice da busca (os textos de dentro) só é pedido quando a busca é usada, e sai quando o catálogo muda de assinatura.
// Quando pedir e o que fazer com a resposta está em lib/biblioteca/pedido-do-indice.ts.

const CHAVE = 'biblioteca.org';
const VALIDADE = 60_000;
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
  /** A tela atual veio de uma navegação dentro do app, e não do carregamento da página. */
  navegou(): boolean;
  /** Os textos de dentro, para a busca; nulo enquanto não chegam. */
  indice: Indice | null;
  /** O índice ainda vai chegar: sem achado, a busca espera em vez de dizer que não encontrou. */
  indiceACaminho: boolean;
  /** Pede o índice, se ainda não há um para este catálogo, e relê o catálogo velho. A busca chama a cada uso. */
  pedirIndice(): void;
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
  const lidoEm = useRef(0); // quando chegou a cópia que está na tela; 0 enquanto não há uma
  const atualizando = useRef(false);
  const tentouReler = useRef(0); // quando foi a última releitura silenciosa, mesmo que tenha falhado
  const rotaDaEscolha = useRef<string | null>(null); // onde a pessoa estava quando escolheu a organização no topo
  const rota = usePathname();
  // O endereço com que o navegador carregou a página.
  const [chegada] = useState(() => {
    if (typeof window === 'undefined') return rota;
    return new URL(performance.getEntriesByType('navigation')[0]?.name ?? location.href).pathname;
  });
  const mudouDeRota = useRef(false);
  if (rota !== chegada) mudouDeRota.current = true;
  const navegou = useCallback(() => mudouDeRota.current, []);

  // Numa ref, para `pedirIndice` ser sempre a mesma função e valer já no efeito da tela que o chama.
  const [indice, setIndice] = useState<Indice | null>(null);
  const [indiceACaminho, setIndiceACaminho] = useState(false);
  const pedido = useRef(regra.inicio);
  const mudarPedido = useCallback((novo: regra.PedidoDoIndice) => {
    pedido.current = novo;
    setIndiceACaminho(regra.indiceACaminho(novo));
  }, []);

  /** Pede o índice do catálogo que está na tela, se for a hora. */
  const pedirSeFalta = useCallback(() => {
    const { assinatura } = pedido.current.catalogo;
    if (assinatura === null || !regra.precisaPedir(pedido.current, Date.now())) return;
    mudarPedido(regra.indicePedido(pedido.current, assinatura));
    obterIndice(pedida.current).then((i) => {
      const { estado: novo, usar } = regra.indiceChegou(pedido.current, assinatura, i.assinatura, Date.now());
      mudarPedido(novo);
      if (usar) setIndice(i);
    }, () => mudarPedido(regra.indiceFalhou(pedido.current, assinatura, Date.now()))); // a busca segue por nome
  }, [mudarPedido]);

  const receber = useCallback((c: Catalogo) => {
    pedida.current = c.organizacao?.id ?? null;
    visiveis.current = c.organizacoes.map((o) => o.id);
    lidoEm.current = Date.now();
    setEscolhida(pedida.current);
    setCatalogo(c);
    setEstado('pronto');
    const assinatura = assinaturaDoCatalogo(c);
    const { estado: novo, soltar } = regra.catalogoPronto(pedido.current, assinatura);
    mudarPedido(novo);
    if (soltar) setIndice(null); // junto com o catálogo novo, para o índice velho nunca aparecer com ele
    pedirSeFalta();
  }, [mudarPedido, pedirSeFalta]);

  const carregar = useCallback((org: string | null) => {
    const minha = ++vez.current;
    comecou.current = true;
    lidoEm.current = 0;
    mudarPedido(regra.catalogoSaiu(pedido.current));
    pedida.current = org;
    setEscolhida(org);
    setEstado('carregando');
    obterCatalogo({ org }).then((c) => { if (minha === vez.current) receber(c); })
      .catch(() => {
        if (minha !== vez.current) return;
        mudarPedido(regra.catalogoFalhou(pedido.current));
        setEstado('erro');
      });
  }, [receber, mudarPedido]);

  // A releitura silenciosa: se falhar, a cópia atual fica.
  const atualizar = useCallback(() => {
    if (atualizando.current || !lidoEm.current || Date.now() - lidoEm.current < VALIDADE) return;
    atualizando.current = true;
    tentouReler.current = Date.now();
    const minha = vez.current; // um pedido novo (outra organização) passa na frente
    obterCatalogo({ org: pedida.current }).then((c) => { if (minha === vez.current) receber(c); })
      .catch(() => { /* fica a que está na tela */ })
      .finally(() => { atualizando.current = false; });
  }, [receber]);

  const pedirIndice = useCallback(() => {
    mudarPedido(regra.usarBusca(pedido.current)); // sem catálogo pronto, `receber` pede quando ele chegar
    pedirSeFalta();
    // Quem fica parado na busca também recebe o que mudou. É chamado a cada letra: a releitura que falha espera um minuto.
    if (Date.now() - tentouReler.current >= VALIDADE) atualizar();
  }, [mudarPedido, pedirSeFalta, atualizar]);

  useEffect(() => {
    if (rotaDaEscolha.current !== location.pathname) rotaDaEscolha.current = null;
    atualizar();
  }, [rota, atualizar]);

  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === 'visible') atualizar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [atualizar]);

  useEffect(() => { carregar(pedida.current ?? lida()); }, [carregar]);

  const escolherOrganizacao = useCallback((id: string) => {
    rotaDaEscolha.current = location.pathname;
    guardar(id);
    carregar(id);
  }, [carregar]);

  const garantirOrganizacao = useCallback((id: string) => {
    // Documento pedido antes da escolha no topo, que respondeu antes de a tela sair dele: a escolha vale.
    if (rotaDaEscolha.current === location.pathname) return;
    if (id === pedida.current || (visiveis.current && !visiveis.current.includes(id))) return;
    guardar(id);
    if (comecou.current) carregar(id);
    else pedida.current = id;
  }, [carregar]);

  const recarregar = useCallback(() => carregar(pedida.current), [carregar]);

  const valor = useMemo(
    () => ({ catalogo, estado, organizacaoEscolhida: escolhida, escolherOrganizacao, garantirOrganizacao, recarregar, navegou, indice, indiceACaminho, pedirIndice }),
    [catalogo, estado, escolhida, escolherOrganizacao, garantirOrganizacao, recarregar, navegou, indice, indiceACaminho, pedirIndice],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useBiblioteca() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useBiblioteca precisa estar dentro de ProvedorDaBiblioteca.');
  return v;
}
