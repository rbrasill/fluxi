import 'server-only';
import { comColuna } from './coluna-nova';

// O que foi removido da Biblioteca (decisão 332) tem a data numa coluna da migração 0052, no processo e no POP. Quem muda é
// `definirNaBiblioteca` (na-biblioteca.ts).
export type ForaDaBiblioteca = { fora_da_biblioteca_em?: string | null }; // ausente no banco sem a migração
/** Lê com `fora_da_biblioteca_em` e, no banco que ainda não a tem, sem ela. */
export const comForaDaBiblioteca = <T>(ler: (coluna: string) => Promise<T>) => comColuna('fora_da_biblioteca_em', ler);
