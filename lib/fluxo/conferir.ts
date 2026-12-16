import type { Fluxo } from './schema';

const DECISOES = new Set(['gateway_exclusivo', 'gateway_inclusivo', 'gateway_evento']);

/**
 * Decisões que a IA devolveu com um caminho só (decisão 259): a pergunta de cada uma, para avisar quem gerou.
 * O losango sem texto que só junta caminhos (duas ou mais chegadas e uma saída) não é decisão e fica de fora.
 */
export function decisoesDeUmCaminhoSo(fluxo: Pick<Fluxo, 'nos' | 'conexoes'>): string[] {
  const ids = new Set(fluxo.nos.map((n) => n.id));
  const saidas = new Map<string, Set<string>>();
  const chegadas = new Map<string, number>();
  for (const c of fluxo.conexoes) {
    if (!ids.has(c.de) || !ids.has(c.para) || c.de === c.para) continue;
    saidas.set(c.de, (saidas.get(c.de) ?? new Set()).add(c.para));
    chegadas.set(c.para, (chegadas.get(c.para) ?? 0) + 1);
  }
  return fluxo.nos
    .filter((n) => DECISOES.has(n.tipo) && (saidas.get(n.id)?.size ?? 0) < 2)
    .filter((n) => n.texto.trim() || (chegadas.get(n.id) ?? 0) < 2)
    .map((n) => n.texto.trim() || 'Decisão sem pergunta');
}
