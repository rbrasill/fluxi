import 'server-only';

// O ícone da área (decisão 330) fica numa coluna da migração 0051. O código funciona antes e depois dela.

/** O banco ainda sem a coluna: 42703 ao ler, PGRST204 ao gravar. */
export const semIconeDaArea = (e: unknown) => ['42703', 'PGRST204'].includes((e as { code?: string } | null)?.code ?? '');

/**
 * Lê áreas com a coluna do ícone e, no banco que ainda não a tem, de novo sem ela: a linha vem sem o campo `icone`.
 * `ler` recebe o pedaço a mais da lista de campos e lança o erro do banco. Nada fica guardado: aplicada a migração, a
 * leitura seguinte já traz o ícone.
 */
export async function comIconeDaArea<T>(ler: (coluna: string) => Promise<T>): Promise<T> {
  try { return await ler(', icone'); } catch (e) {
    if (!semIconeDaArea(e)) throw e;
    return ler('');
  }
}
