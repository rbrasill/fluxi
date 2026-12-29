import { NOME_DO_PAPEL, type Papel } from '@/lib/acesso/papeis';

// O papel de uma pessoa num lugar, em Controle de acesso (decisão 334). Do mais forte ao mais leve, a cor fica mais clara;
// o nome vai sempre escrito, para a cor não ser a única pista.

/** Além dos papéis: quem é administrador e quem só alcança uma parte do lugar. */
export type MarcaDoPapel = Papel | 'admin' | 'parte';
const NOME: Record<MarcaDoPapel, string> = { ...NOME_DO_PAPEL, admin: 'Administrador', parte: 'Só parte' };

/** `curto`: "Biblioteca" no lugar de "Leitor da biblioteca", para as casas da Visão geral. */
export function ChipDoPapel({ papel, curto = false }: { papel: MarcaDoPapel; curto?: boolean }) {
  return <span className={`chip-papel chip-papel-${papel}`}>{curto && papel === 'leitor_biblioteca' ? 'Biblioteca' : NOME[papel]}</span>;
}
