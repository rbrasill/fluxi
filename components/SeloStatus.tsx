import type { StatusPop } from '@/lib/pops';

const ROTULO: Record<StatusPop, string> = { rascunho: 'Rascunho', publicado: 'Publicado' };

/**
 * Selo do estado do POP ou do processo: rascunho (em elaboração) ou publicado (vigente). Com `fora`, está publicado mas
 * foi removido da Biblioteca (decisão 332). A página pública tem o cartão dela e não muda o selo.
 */
export function SeloStatus({ status, fora = false }: { status: StatusPop; fora?: boolean }) {
  if (status === 'publicado' && fora) return <span className="selo-status selo-fora">Fora da Biblioteca</span>;
  return <span className={`selo-status selo-${status}`}>{ROTULO[status] ?? status}</span>;
}
