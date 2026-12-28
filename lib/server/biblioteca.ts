import 'server-only';
import { montarCatalogo, type LinhasDoCatalogo } from '@/lib/biblioteca/catalogo';
import { textoPuro } from '@/lib/pop/texto-rico';
import type { Acesso } from './acesso';
import { TENANT_PADRAO, supabase } from './supabase';

// A Biblioteca (decisão 323) no servidor: lê só o que foi publicado. Do cadastro atual vêm os nomes de organização,
// área e do processo ainda não publicado; nunca o conteúdo de trabalho.

const VALIDADE_MS = 30_000; // quanto uma publicação pode demorar para aparecer
const PAGINA = 1000; // o banco devolve no máximo 1.000 linhas por consulta

/** Todas as linhas da tabela, em páginas. */
async function ler<T>(tabela: string, campos: string): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).order('id').range(de, de + PAGINA - 1);
    if (error) throw error;
    linhas.push(...((data ?? []) as unknown as T[]));
    if ((data ?? []).length < PAGINA) return linhas;
  }
}

type Processo = LinhasDoCatalogo['processos'][number];
type Pop = LinhasDoCatalogo['pops'][number];
type LinhaDoProcesso = Omit<Processo, 'publicacao'> & { pub_nome: string | null; pub_descricao: string | null; pub_versao: string | null; pub_em: string | null };
type LinhaDoPop = Omit<Pop, 'publicacao'> & { pub_nome: string | null; pub_identificacao: string | null; pub_em: string | null; pub_objetivo: string | null };

async function buscarLinhas(): Promise<LinhasDoCatalogo> {
  const [organizacoes, areas, processos, pops] = await Promise.all([
    ler<LinhasDoCatalogo['organizacoes'][number]>('organizacoes', 'id, nome'),
    ler<LinhasDoCatalogo['areas'][number]>('areas', 'id, nome, descricao, organizacao_id'),
    ler<LinhaDoProcesso>('processos', 'id, codigo, nome, area_id, arquivado_em, pub_nome:publicacao->>nome, pub_descricao:publicacao->>descricao, pub_versao:publicacao->>versao, pub_em:publicacao->>publicado_em'),
    ler<LinhaDoPop>('pops', 'id, codigo, processo_id, status, arquivado_em, versao, pub_nome:publicacao->>nome, pub_identificacao:publicacao->>identificacao, pub_em:publicacao->>publicado_em, pub_objetivo:publicacao->conteudo->>objetivo'),
  ]);
  return {
    organizacoes,
    areas: areas.map((a) => ({ ...a, descricao: a.descricao ?? '' })),
    processos: processos.map(({ pub_nome, pub_descricao, pub_versao, pub_em, ...p }) => ({
      ...p,
      publicacao: pub_em ? { nome: pub_nome ?? '', descricao: textoPuro(pub_descricao), versao: pub_versao ?? undefined, publicado_em: pub_em } : null,
    })),
    pops: pops.map(({ pub_nome, pub_identificacao, pub_em, pub_objetivo, ...o }) => ({
      ...o,
      publicacao: pub_em ? { nome: pub_nome ?? '', identificacao: pub_identificacao ?? '', publicado_em: pub_em, objetivo: textoPuro(pub_objetivo) } : null,
    })),
  };
}

let guardadas: { em: number; linhas: Promise<LinhasDoCatalogo> } | null = null;

/** As linhas do catálogo, guardadas na memória do servidor por 30 segundos. Leitura que falha não fica guardada. */
export function linhasDoCatalogo(): Promise<LinhasDoCatalogo> {
  if (guardadas && Date.now() - guardadas.em < VALIDADE_MS) return guardadas.linhas;
  const nova = { em: Date.now(), linhas: buscarLinhas() };
  guardadas = nova;
  nova.linhas.catch(() => { if (guardadas === nova) guardadas = null; });
  return nova.linhas;
}

/** O catálogo da pessoa: o que ela pode consultar, na organização pedida. */
export async function catalogo(acesso: Acesso, pedido: { org?: string | null; area?: string | null }) {
  return montarCatalogo(await linhasDoCatalogo(), (t, id) => acesso.consulta(t, id), pedido);
}
