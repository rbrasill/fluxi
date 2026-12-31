// Códigos dos documentos (decisão 271): PR-XXX-XXX-XXX para processo, PO-XXX-XXX-XXX para POP e FL-XXX-XXX-XXX para o
// fluxograma "como deve ser" (o "como é" usa o código do processo). Oito caracteres sorteados e um de conferência, sem
// os que se confundem (0/O, 1/I/L): 31^8 = 852 bilhões de combinações por tipo. O código é único na plataforma inteira
// (não só na organização) e nunca muda, nem quando o POP vai para outro processo.
//
// O último caractere confere os oito anteriores (como o dígito do CPF): soma ponderada (pesos 1 a 8) módulo 31. Como 31
// é primo e os pesos são diferentes, ele acusa qualquer caractere trocado e quaisquer dois vizinhos invertidos.
// A mesma conta está na migração 0048, em SQL, para gerar os códigos novos dos documentos que já existiam.
export const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const PREFIXOS = { processo: 'PR', pop: 'PO', fluxograma: 'FL' } as const;
export type TipoDoCodigo = keyof typeof PREFIXOS;

/** O caractere de conferência dos oito sorteados. */
export function conferencia(oito: string): string {
  let soma = 0;
  for (let i = 0; i < 8; i++) soma += (i + 1) * ALFABETO.indexOf(oito[i]);
  return ALFABETO[soma % ALFABETO.length];
}

export function gerarCodigo(tipo: TipoDoCodigo): string {
  const bytes = new Uint32Array(8);
  crypto.getRandomValues(bytes);
  const oito = Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
  const c = oito + conferencia(oito);
  return `${PREFIXOS[tipo]}-${c.slice(0, 3)}-${c.slice(3, 6)}-${c.slice(6)}`;
}

/** O formato antigo (XXXX-XXXX), só para quando a migração 0048 ainda não foi aplicada no banco. */
export function gerarCodigoAntigo(): string {
  const bytes = new Uint32Array(8);
  crypto.getRandomValues(bytes);
  const c = Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

const NOVO = new RegExp(`^(PR|PO|FL)-([${ALFABETO}]{3})-([${ALFABETO}]{3})-([${ALFABETO}]{3})$`);

/**
 * O que a pessoa digitou, do jeito guardado: maiúsculas, sem espaços, com os hífens no lugar ("pr k7m q2x 9tb" e
 * "PRK7MQ2X9TB" viram "PR-K7M-Q2X-9TB"). O que não parece um código novo volta só em maiúsculas e sem espaços nas pontas.
 */
export function normalizarCodigo(texto: string): string {
  const limpo = texto.toUpperCase().replace(/[\s-]/g, '');
  if (/^(PR|PO|FL)[0-9A-Z]{9}$/.test(limpo)) return `${limpo.slice(0, 2)}-${limpo.slice(2, 5)}-${limpo.slice(5, 8)}-${limpo.slice(8)}`;
  return texto.trim().toUpperCase();
}

/** É um código novo e o caractere de conferência bate? */
export function codigoValido(texto: string): boolean {
  const m = NOVO.exec(normalizarCodigo(texto));
  if (!m) return false;
  const nove = m[2] + m[3] + m[4];
  return conferencia(nove.slice(0, 8)) === nove[8];
}

/** O código bate com o que a pessoa digitou, com ou sem hífens e espaços ("prk7m" acha "PR-K7M-Q2X-9TB")? */
export function codigoContem(codigo: string | null | undefined, busca: string): boolean {
  const q = busca.toUpperCase().replace(/[\s-]/g, '');
  return !!q && (codigo ?? '').toUpperCase().replace(/-/g, '').includes(q);
}
