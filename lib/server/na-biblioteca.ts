import 'server-only';
import { comColuna, semColuna } from './coluna-nova';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';

// Remover da Biblioteca e pôr de volta (decisão 332): `fora_da_biblioteca_em` nula, o documento publicado está nela; com
// data, está fora desde então. A versão publicada, o link público e a data de atualização não mudam, e publicar de novo
// não põe de volta. O processo leva os POPs dele junto. Coluna da migração 0052.

export type ForaDaBiblioteca = { fora_da_biblioteca_em?: string | null }; // ausente no banco sem a migração 0052
/** Lê com `fora_da_biblioteca_em` e, no banco que ainda não a tem, sem ela. */
export const comForaDaBiblioteca = <T>(ler: (coluna: string) => Promise<T>) => comColuna('fora_da_biblioteca_em', ler);

const DO_TIPO = {
  processo: { tabela: 'processos', campos: 'arquivado_em, publicado_em', o: 'o processo' },
  pop: { tabela: 'pops', campos: 'arquivado_em, status, processo:processos(arquivado_em)', o: 'o POP' },
} as const;

/** A chave "Biblioteca" da página do processo e do POP. Só entra ou sai o que está publicado, e arquivado não entra. */
export async function definirNaBiblioteca(tipo: keyof typeof DO_TIPO, id: string, dentro: boolean) {
  const { tabela, campos, o } = DO_TIPO[tipo], nome = o.slice(2);
  const { data, error } = await supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, `${nome[0].toUpperCase()}${nome.slice(1)} não encontrado`);
  const d = data as unknown as { arquivado_em: string | null; publicado_em?: string | null; status?: string; processo?: { arquivado_em: string | null } | null };
  if (dentro && (d.arquivado_em || d.processo?.arquivado_em)) throw new ErroApi(409, `O ${nome} está arquivado: restaure-o antes de colocar na Biblioteca.`);
  // Vale nos dois sentidos: removido antes de publicar, o documento não teria como voltar.
  if (!(tipo === 'pop' ? d.status === 'publicado' : d.publicado_em)) throw new ErroApi(409, `Publique ${o} para ele aparecer na Biblioteca.`);
  const fora_da_biblioteca_em = dentro ? null : new Date().toISOString();
  const { error: e2 } = await supabase().from(tabela).update({ fora_da_biblioteca_em }).eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (semColuna(e2)) throw new ErroApi(503, 'Remover da Biblioteca ainda não está disponível: falta aplicar a migração 0052 no banco.', 'falta_migracao');
  if (e2) throw e2;
  return { fora_da_biblioteca_em };
}
