import 'server-only';
import { comColuna, semColuna } from './coluna-nova';

// O ícone da área (decisão 330) fica numa coluna da migração 0051.
export const semIconeDaArea = semColuna;
export const comIconeDaArea = <T>(ler: (coluna: string) => Promise<T>) => comColuna('icone', ler);
