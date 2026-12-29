import 'server-only';

// Uma coluna de migração que o banco ainda pode não ter: o código funciona antes e depois dela, em qualquer ordem.

/** O banco ainda sem a coluna: 42703 ao ler, PGRST204 ao gravar. */
export const semColuna = (e: unknown) => ['42703', 'PGRST204'].includes((e as { code?: string } | null)?.code ?? '');

/**
 * Lê com a coluna e, no banco que ainda não a tem, de novo sem ela: a linha vem sem o campo. `ler` recebe o pedaço a mais
 * da lista de campos e lança o erro do banco. Nada fica guardado: aplicada a migração, a leitura seguinte já traz a coluna.
 */
export async function comColuna<T>(coluna: string, ler: (pedaco: string) => Promise<T>): Promise<T> {
  try { return await ler(`, ${coluna}`); } catch (e) {
    if (!semColuna(e)) throw e;
    return ler('');
  }
}
