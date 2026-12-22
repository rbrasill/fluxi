import type { Fluxo } from './schema';

/**
 * Tira do desenho da IA o losango paralelo que não faz nada ou que está no lugar errado (decisão 295):
 *  - com uma chegada e uma saída, ele não abre nem junta caminhos;
 *  - juntando caminhos que nenhum paralelo ou inclusivo abriu antes (as saídas "Sim" e "Não" de uma decisão, por
 *    exemplo), o processo ficaria parado, à espera de um caminho que não vem.
 * Quem chegava nele passa a ligar direto na etapa seguinte, com o mesmo rótulo.
 */
export function arrumarParalelos<T extends Pick<Fluxo, 'nos' | 'conexoes'>>(fluxo: T): T {
  let { nos, conexoes } = fluxo;
  const tipo = new Map(nos.map((n) => [n.id, n.tipo]));
  const chegam = (id: string) => conexoes.filter((c) => c.para === id && c.de !== id);
  const saem = (id: string) => conexoes.filter((c) => c.de === id && c.para !== id);
  const abertoAntes = (id: string) => {
    const vistos = new Set<string>([id]), fila = [id];
    while (fila.length) {
      for (const c of chegam(fila.pop()!)) {
        if (vistos.has(c.de)) continue;
        vistos.add(c.de);
        if (['gateway_paralelo', 'gateway_inclusivo'].includes(tipo.get(c.de) ?? '') && new Set(saem(c.de).map((s) => s.para)).size > 1) return true;
        fila.push(c.de);
      }
    }
    return false;
  };
  for (;;) {
    const sobra = nos.find((n) => n.tipo === 'gateway_paralelo' && saem(n.id).length === 1 && chegam(n.id).length > 0 && (chegam(n.id).length === 1 || !abertoAntes(n.id)));
    if (!sobra) return { ...fluxo, nos, conexoes };
    const destino = saem(sobra.id)[0].para;
    const religadas = chegam(sobra.id).map((c) => ({ ...c, para: destino })).filter((c) => c.de !== destino);
    nos = nos.filter((n) => n.id !== sobra.id);
    conexoes = [...conexoes.filter((c) => c.de !== sobra.id && c.para !== sobra.id), ...religadas];
  }
}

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
