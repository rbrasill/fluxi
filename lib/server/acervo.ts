import 'server-only';
import { indexar, type Acervo, type LinhasDoCatalogo } from '@/lib/biblioteca/catalogo';
import { textoPuro } from '@/lib/pop/texto-rico';
import { comIconeDaArea } from './icone-da-area';
import { comForaDaBiblioteca } from './fora-da-biblioteca';
import { TENANT_PADRAO, supabase } from './supabase';

// O acervo da Biblioteca (decisões 323 e 325): as organizações, as áreas e o que cada processo e POP publicado mostra
// numa lista, na memória do servidor. O acesso de cada pessoa é conferido depois, a cada pedido.
//
// A publicação guarda o documento inteiro, e abrir todas só para saber o nome e o resumo pesa no banco. Ela só muda quando
// alguém publica, e a publicação grava sempre a coluna `publicado_em` junto. Por isso, a cada 30 segundos são lidas as
// colunas simples de tudo, e só a publicação do que tem uma data nova é aberta de novo.

const VALIDADE_MS = 30_000; // quanto uma publicação pode demorar para aparecer
const PAGINA = 1000; // o banco devolve no máximo 1.000 linhas por consulta
const LOTE = 100; // ids por consulta, para o endereço não ficar grande demais

type Processo = LinhasDoCatalogo['processos'][number];
type Pop = LinhasDoCatalogo['pops'][number];
type Datada = { id: string; publicado_em: string | null };

/** As linhas da tabela, em páginas; com `ids`, só as deles. */
async function ler<T>(tabela: string, campos: string, ids?: string[]): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    let consulta = supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO);
    if (ids) consulta = consulta.in('id', ids);
    const { data, error } = await consulta.order('id').range(de, de + PAGINA - 1);
    if (error) throw error;
    linhas.push(...((data ?? []) as unknown as T[]));
    if ((data ?? []).length < PAGINA) return linhas;
  }
}

/** Lê uma tabela de documentos: as colunas simples sempre, e a publicação só do que ainda não conhece. */
function leitor<Linha extends Datada, Crua, Publicacao>(tabela: string, colunas: string, daPublicacao: string, montar: (l: Crua) => Publicacao | null) {
  const conhecidas = new Map<string, { em: string | null; publicacao: Publicacao | null }>();
  const aprender = (linhas: (Linha & Crua)[]) => { for (const l of linhas) conhecidas.set(l.id, { em: l.publicado_em, publicacao: montar(l) }); };
  // `fora_da_biblioteca_em` é da migração 0052: no banco sem ela, a linha vem sem o campo, e nada está fora.
  const lerTudo = <T>(mais = '') => comForaDaBiblioteca((fora) => ler<T>(tabela, `${colunas}${fora}${mais}`));
  return async () => {
    let linhas: Linha[];
    if (!conhecidas.size) {
      const completas = await lerTudo<Linha & Crua>(`, ${daPublicacao}`);
      aprender(completas);
      linhas = completas;
    } else {
      linhas = await lerTudo<Linha>();
      const novas = linhas.filter((l) => (conhecidas.get(l.id)?.em ?? null) !== l.publicado_em).map((l) => l.id);
      const lotes = Array.from({ length: Math.ceil(novas.length / LOTE) }, (_, i) => novas.slice(i * LOTE, (i + 1) * LOTE));
      for (const lote of lotes) aprender(await ler<Linha & Crua>(tabela, `id, publicado_em, ${daPublicacao}`, lote));
      const existem = new Set(linhas.map((l) => l.id));
      for (const id of conhecidas.keys()) if (!existem.has(id)) conhecidas.delete(id);
    }
    return linhas.map((l) => ({ ...l, publicacao: conhecidas.get(l.id)?.publicacao ?? null }));
  };
}

type ProcessoCru = { pub_nome: string | null; pub_codigo: string | null; pub_descricao: string | null; pub_versao: string | null; pub_em: string | null };
type PopCru = { pub_nome: string | null; pub_codigo: string | null; pub_identificacao: string | null; pub_em: string | null; pub_objetivo: string | null };

/** Um acervo com a memória dele: `esquecer` faz a próxima leitura ir ao banco. O servidor usa um só (`acervo`); os testes criam os seus. */
export function criarAcervo(): (() => Promise<Acervo>) & { esquecer(): void } {
  // Do que está em trabalho, só o que identifica o documento: o nome da organização, da área e do processo ainda não
  // publicado, e o código (as publicações antigas guardam o da época); nunca o conteúdo.
  const processos = leitor<Omit<Processo, 'publicacao'> & Datada, ProcessoCru, NonNullable<Processo['publicacao']>>('processos',
    'id, codigo, nome, area_id, arquivado_em, publicado_em',
    'pub_nome:publicacao->>nome, pub_codigo:publicacao->>codigo, pub_descricao:publicacao->>descricao, pub_versao:publicacao->>versao, pub_em:publicacao->>publicado_em',
    (p) => (p.pub_em ? { nome: p.pub_nome ?? '', codigo: p.pub_codigo, descricao: textoPuro(p.pub_descricao), versao: p.pub_versao ?? undefined, publicado_em: p.pub_em } : null));
  const pops = leitor<Omit<Pop, 'publicacao'> & Datada, PopCru, NonNullable<Pop['publicacao']>>('pops',
    'id, codigo, processo_id, status, arquivado_em, versao, publicado_em',
    'pub_nome:publicacao->>nome, pub_codigo:publicacao->>codigo, pub_identificacao:publicacao->>identificacao, pub_em:publicacao->>publicado_em, pub_objetivo:publicacao->conteudo->>objetivo',
    (o) => (o.pub_em ? { nome: o.pub_nome ?? '', codigo: o.pub_codigo, identificacao: o.pub_identificacao ?? '', publicado_em: o.pub_em, objetivo: textoPuro(o.pub_objetivo) } : null));

  const buscar = async () => {
    const [organizacoes, areas, dosProcessos, dosPops] = await Promise.all([
      ler<LinhasDoCatalogo['organizacoes'][number]>('organizacoes', 'id, nome'),
      comIconeDaArea((icone) => ler<Omit<LinhasDoCatalogo['areas'][number], 'descricao'> & { descricao: string | null }>('areas', `id, nome, descricao, organizacao_id${icone}`)),
      processos(), pops(),
    ]);
    return indexar({ organizacoes, areas: areas.map((a) => ({ ...a, descricao: a.descricao ?? '' })), processos: dosProcessos, pops: dosPops });
  };

  let guardado: { em: number; acervo: Promise<Acervo> } | null = null;
  return Object.assign(() => {
    if (guardado && Date.now() - guardado.em < VALIDADE_MS) return guardado.acervo;
    const novo = { em: Date.now(), acervo: buscar() };
    guardado = novo;
    novo.acervo.catch(() => { if (guardado === novo) guardado = null; }); // leitura que falha não fica guardada
    return novo.acervo;
  }, { esquecer: () => { guardado = null; } });
}

export const acervo = criarAcervo();
