import type { ConteudoPop, Passo } from './schema';

type Etapas = ConteudoPop['procedimentos'];

/**
 * Leva os passos marcados para o fim da etapa `destino`, na ordem em que aparecem no POP (decisão 239).
 * Os marcados que já estão na etapa de destino ficam onde estão. Devolve as etapas novas e quantos passos foram levados.
 */
export function moverPassosParaEtapa(etapas: Etapas, marcado: (s: Passo) => boolean, destino: number): { etapas: Etapas; levados: number } {
  if (!etapas[destino]) return { etapas, levados: 0 };
  const levar = etapas.flatMap((p, j) => (j === destino ? [] : p.passos.filter(marcado)));
  if (!levar.length) return { etapas, levados: 0 };
  const saem = new Set(levar);
  return {
    etapas: etapas.map((p, j) => (j === destino ? { ...p, passos: [...p.passos, ...levar] } : { ...p, passos: p.passos.filter((s) => !saem.has(s)) })),
    levados: levar.length,
  };
}
