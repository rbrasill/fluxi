// A decisão sobre o pedido do índice da busca (lib/biblioteca/pedido-do-indice.ts): quando pedir, o que fazer com a
// resposta e quando dizer às telas que ele está a caminho.
import { ESPERA_MS, catalogoFalhou, catalogoPronto, catalogoSaiu, indiceACaminho, indiceChegou, indiceFalhou, indicePedido, inicio, precisaPedir, usarBusca } from '../../lib/biblioteca/pedido-do-indice.ts';

export default async function (confere) {
  const T = 1_000_000;
  /** O catálogo de assinatura "a" pronto e a busca já usada. */
  const usada = usarBusca(catalogoPronto(inicio, 'a').estado);
  const noAr = indicePedido(usada, 'a');

  confere('pedido: a espera é de 20 segundos', ESPERA_MS === 20_000);
  confere('pedido: antes de a busca ser usada, nada', !precisaPedir(catalogoPronto(inicio, 'a').estado, T) && !indiceACaminho(inicio) && !indiceACaminho(catalogoPronto(inicio, 'a').estado));
  confere('pedido: com a busca usada antes do catálogo, espera ele chegar', !precisaPedir(usarBusca(inicio), T) && indiceACaminho(usarBusca(inicio)) && precisaPedir(catalogoPronto(usarBusca(inicio), 'a').estado, T));
  confere('pedido: com o catálogo pronto, pede', precisaPedir(usada, T));
  confere('pedido: em andamento, não repete, e está a caminho', !precisaPedir(noAr, T) && !precisaPedir(noAr, T + ESPERA_MS * 9) && indiceACaminho(noAr));

  const certa = indiceChegou(noAr, 'a', 'a', T);
  confere('resposta da mesma assinatura: guarda e não pede mais', certa.usar && !precisaPedir(certa.estado, T + ESPERA_MS * 9) && !indiceACaminho(certa.estado));

  const outra = indiceChegou(noAr, 'a', 'b', T);
  confere('resposta de outro catálogo: usa, mas não vale como atual', outra.usar && !indiceACaminho(outra.estado) && !precisaPedir(outra.estado, T + ESPERA_MS - 1) && precisaPedir(outra.estado, T + ESPERA_MS));
  confere('resposta de outro catálogo: a releitura do mesmo catálogo não tira o índice em uso', !catalogoPronto(outra.estado, 'a').soltar);
  const outraVez = indiceChegou(indicePedido(outra.estado, 'a'), 'a', 'a', T + ESPERA_MS);
  confere('resposta de outro catálogo: a seguinte, certa, vale como atual', outraVez.usar && !precisaPedir(outraVez.estado, T + ESPERA_MS * 9));

  const falhou = indiceFalhou(noAr, 'a', T);
  confere('falha: não está mais a caminho, e só tenta de novo depois da espera', !indiceACaminho(falhou) && !precisaPedir(falhou, T) && !precisaPedir(falhou, T + ESPERA_MS - 1) && precisaPedir(falhou, T + ESPERA_MS));

  const novo = catalogoPronto(certa.estado, 'b');
  confere('publicação nova: solta o índice velho e pede outro', novo.soltar && precisaPedir(novo.estado, T) && indiceACaminho(indicePedido(novo.estado, 'b')));
  confere('mesma assinatura: fica com o índice', !catalogoPronto(certa.estado, 'a').soltar && !precisaPedir(catalogoPronto(certa.estado, 'a').estado, T));
  confere('a espera é por assinatura: não segura o catálogo novo', precisaPedir(catalogoPronto(falhou, 'b').estado, T) && !precisaPedir(catalogoPronto(catalogoPronto(falhou, 'b').estado, 'a').estado, T));

  // O catálogo mudou com o pedido de "a" ainda no ar: ele não segura o de "b", e a resposta dele é descartada.
  const mudou = catalogoPronto(noAr, 'b').estado;
  const doisNoAr = indicePedido(mudou, 'b'), atrasada = indiceChegou(doisNoAr, 'a', 'a', T);
  confere('pedido antigo no ar: não segura o novo', precisaPedir(mudou, T));
  confere('resposta de um pedido antigo: descartada, com o novo ainda a caminho', !atrasada.usar && indiceACaminho(atrasada.estado) && !precisaPedir(atrasada.estado, T));
  confere('resposta de um pedido antigo, mesmo com a assinatura da tela: descartada', !indiceChegou(doisNoAr, 'a', 'b', T).usar);
  confere('falha de um pedido antigo: o novo segue a caminho', indiceACaminho(indiceFalhou(doisNoAr, 'a', T)));

  const trocando = catalogoSaiu(certa.estado);
  confere('trocando de organização: a caminho, sem pedir ainda', indiceACaminho(trocando) && !precisaPedir(trocando, T));
  confere('trocando de organização: a resposta que chega nesse meio é descartada', !indiceChegou(catalogoSaiu(noAr), 'a', 'a', T).usar);
  confere('trocando de organização antes de usar a busca: nada a caminho', !indiceACaminho(catalogoSaiu(catalogoPronto(inicio, 'a').estado)));
  confere('catálogo que falha: não está mais a caminho', !indiceACaminho(catalogoFalhou(trocando)) && !precisaPedir(catalogoFalhou(trocando), T));
}
