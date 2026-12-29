// Quando pedir o índice da busca e o que fazer com a resposta. Regras puras, sem React nem rede: Contexto.tsx guarda o
// estado, faz os pedidos e avisa aqui o que aconteceu. Cada catálogo é conhecido pela assinatura (`assinaturaDoCatalogo`).

/** Depois de uma falha, ou de um índice que não é o do catálogo da tela, quanto esperar para tentar de novo. */
export const ESPERA_MS = 20_000;

export type PedidoDoIndice = {
  /** A pessoa já usou a busca: sem isso, nada é pedido. */
  usada: boolean;
  /** O catálogo da tela. `assinatura` nula: ele está sendo carregado ou falhou. */
  catalogo: { assinatura: string | null; carregando: boolean };
  /** O índice em uso: o catálogo para o qual foi pedido, e se é mesmo o dele. */
  guardado: { assinatura: string; atual: boolean } | null;
  /** Os pedidos sem resposta, pela assinatura do catálogo da hora. */
  noAr: string[];
  /** Quando foi, para cada catálogo, a última tentativa que não trouxe o índice dele. */
  semSucesso: Record<string, number>;
};

export const inicio: PedidoDoIndice = { usada: false, catalogo: { assinatura: null, carregando: true }, guardado: null, noAr: [], semSucesso: {} };

export function precisaPedir(e: PedidoDoIndice, agora: number): boolean {
  const { assinatura } = e.catalogo;
  if (!e.usada || assinatura === null || e.noAr.includes(assinatura)) return false;
  if (e.guardado?.atual && e.guardado.assinatura === assinatura) return false;
  const ultima = e.semSucesso[assinatura];
  return ultima === undefined || agora - ultima >= ESPERA_MS;
}

/** Há um índice para chegar: as telas não dizem "nada encontrado" enquanto isso. */
export function indiceACaminho(e: PedidoDoIndice): boolean {
  const { assinatura, carregando } = e.catalogo;
  return e.usada && (assinatura === null ? carregando : e.noAr.includes(assinatura));
}

// --- O que aconteceu ---

export const usarBusca = (e: PedidoDoIndice): PedidoDoIndice => ({ ...e, usada: true });

/** O catálogo da tela vai ser trocado: outra organização, ou carregar de novo. */
export const catalogoSaiu = (e: PedidoDoIndice): PedidoDoIndice => ({ ...e, catalogo: { assinatura: null, carregando: true } });
export const catalogoFalhou = (e: PedidoDoIndice): PedidoDoIndice => ({ ...e, catalogo: { assinatura: null, carregando: false } });

/** `soltar`: o índice em uso é de outro catálogo e sai junto com ele. */
export function catalogoPronto(e: PedidoDoIndice, assinatura: string): { estado: PedidoDoIndice; soltar: boolean } {
  const soltar = !!e.guardado && e.guardado.assinatura !== assinatura;
  return { estado: { ...e, catalogo: { assinatura, carregando: false }, guardado: soltar ? null : e.guardado }, soltar };
}

export const indicePedido = (e: PedidoDoIndice, assinatura: string): PedidoDoIndice => ({ ...e, noAr: [...e.noAr, assinatura] });

const semPedido = (e: PedidoDoIndice, assinatura: string) => e.noAr.filter((a) => a !== assinatura);

/**
 * A resposta de um pedido feito para o catálogo `pedida`; `recebida` é a assinatura que veio nela. Fora do catálogo da
 * tela, é descartada. Quando o servidor montou o índice com outra leitura do acervo (mais velha ou mais nova), ele serve
 * para buscar, mas não é o deste catálogo: o uso da busca depois da espera pede de novo.
 */
export function indiceChegou(e: PedidoDoIndice, pedida: string, recebida: string, agora: number): { estado: PedidoDoIndice; usar: boolean } {
  const estado = { ...e, noAr: semPedido(e, pedida) };
  if (e.catalogo.assinatura !== pedida) return { estado, usar: false };
  const atual = recebida === pedida;
  return {
    estado: { ...estado, guardado: { assinatura: pedida, atual }, semSucesso: atual ? e.semSucesso : { ...e.semSucesso, [pedida]: agora } },
    usar: true,
  };
}

export const indiceFalhou = (e: PedidoDoIndice, pedida: string, agora: number): PedidoDoIndice => ({ ...e, noAr: semPedido(e, pedida), semSucesso: { ...e.semSucesso, [pedida]: agora } });
