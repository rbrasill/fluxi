import 'server-only';
import { acervo } from './acervo';
import { semColuna } from './coluna-nova';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';

// Remover da Biblioteca e pôr de volta (decisão 332): `fora_da_biblioteca_em` nula, o documento publicado está nela; com
// data, está fora desde então. A versão publicada, o link público e a data de atualização não mudam, e publicar de novo
// não põe de volta. O processo leva os POPs dele junto. Coluna da migração 0052.

const DO_TIPO = {
  processo: { tabela: 'processos', campos: 'arquivado_em, versao_de:publicacao->>publicado_em', o: 'o processo' },
  pop: { tabela: 'pops', campos: 'arquivado_em, status, versao_de:publicacao->>publicado_em, processo:processos(arquivado_em)', o: 'o POP' },
} as const;

/** A chave "Biblioteca" da página do processo e do POP. Só entra ou sai o que está publicado, e arquivado não entra. */
export async function definirNaBiblioteca(tipo: keyof typeof DO_TIPO, id: string, dentro: boolean) {
  const { tabela, campos, o } = DO_TIPO[tipo], nome = o.slice(2);
  const { data, error } = await supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, `${nome[0].toUpperCase()}${nome.slice(1)} não encontrado`);
  const d = data as unknown as { arquivado_em: string | null; versao_de: string | null; status?: string; processo?: { arquivado_em: string | null } | null };
  if (dentro && (d.arquivado_em || d.processo?.arquivado_em)) throw new ErroApi(409, `O ${nome} está arquivado: restaure-o antes de colocar na Biblioteca.`);
  // Vale nos dois sentidos: removido antes de publicar, o documento não teria como voltar.
  // Há POP marcado como publicado sem a versão guardada, de antes da decisão 32: a Biblioteca não tem o que mostrar dele.
  if (!d.versao_de || (tipo === 'pop' && d.status !== 'publicado')) throw new ErroApi(409, `Publique ${o} para ele aparecer na Biblioteca.`);
  const fora_da_biblioteca_em = dentro ? null : new Date().toISOString();
  const { error: e2 } = await supabase().from(tabela).update({ fora_da_biblioteca_em }).eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (semColuna(e2)) throw new ErroApi(503, 'Remover da Biblioteca ainda não está disponível: falta aplicar a migração 0052 no banco.', 'falta_migracao');
  if (e2) throw e2;
  acervo.esquecer(); // nesta instância do servidor, as listas da Biblioteca já mudam na próxima leitura
  return { fora_da_biblioteca_em };
}
