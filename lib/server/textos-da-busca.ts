import 'server-only';
import { chaveDoDocumento, partesDoPop, partesDoProcesso } from '@/lib/biblioteca/indice';
import type { ParteDoIndice } from '@/lib/biblioteca/tipos';
import type { ConteudoPop } from '@/lib/pop/schema';
import type { EtapaPublica } from '@/lib/processo/etapas';
import { TENANT_PADRAO, supabase } from './supabase';

// Os textos da busca da Biblioteca: as partes buscáveis de cada documento publicado, na memória do servidor. O acesso
// não é conferido aqui: quem chama pede só o que a pessoa consulta (`indice`, em biblioteca.ts).
//
// Como no acervo, a publicação só é aberta de novo quando o documento tem uma `publicado_em` diferente.

const LOTE = 100; // ids por consulta, para o endereço não ficar grande demais
const ESQUECER_MS = 3_600_000; // o que ninguém pede (arquivado, fora do ar) não ocupa memória para sempre

type Tipo = 'processo' | 'pop';
type Pedido = { tipo: Tipo; id: string; publicado_em: string };
type Lido = Map<string, ParteDoIndice[]>;
type ProcessoCru = { id: string; descricao: string | null; etapas: EtapaPublica[] | null };
type PopCru = { id: string; conteudo: ConteudoPop | null };

/** As partes de um documento. A publicação fora do formato fica sem texto, para não derrubar o índice da organização. */
function partesDe(tipo: Tipo, l: ProcessoCru & PopCru): ParteDoIndice[] {
  try {
    if (tipo === 'processo') return partesDoProcesso({ descricao: l.descricao ?? '', etapas: l.etapas ?? [] });
    return l.conteudo ? partesDoPop(l.conteudo) : []; // sem conteúdo: saiu do ar depois da leitura do acervo
  } catch {
    console.warn(`Índice da busca: a publicação do ${tipo} ${l.id} está fora do formato e ficou sem texto.`);
    return [];
  }
}

/** Só o que foi publicado: nenhum campo de trabalho é pedido. */
async function ler(tipo: Tipo, ids: string[]): Promise<Lido> {
  const [tabela, campos] = tipo === 'processo'
    ? ['processos', 'id, descricao:publicacao->>descricao, etapas:publicacao->etapas']
    : ['pops', 'id, conteudo:publicacao->conteudo'];
  const { data, error } = await supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).in('id', ids);
  if (error) throw error;
  const linhas = (data ?? []) as unknown as (ProcessoCru & PopCru)[];
  return new Map(linhas.map((l) => [l.id, partesDe(tipo, l)]));
}

/** Os textos com a memória deles. O servidor usa um só (`textosDaBusca`); os testes criam os seus. */
export function criarTextos() {
  // Guarda a promessa, gravada antes de a leitura terminar: pedidos ao mesmo tempo leem uma vez só, e a leitura antiga
  // que demora não grava por cima da nova.
  const guardados = new Map<string, { em: string; usado: number; partes: Promise<ParteDoIndice[]> }>();

  return async (docs: Pedido[]): Promise<Lido> => {
    const agora = Date.now();
    for (const [chave, g] of guardados) if (agora - g.usado > ESQUECER_MS) guardados.delete(chave);

    const pedidas = new Map<string, Promise<ParteDoIndice[]>>();
    const faltam: Record<Tipo, Pedido[]> = { processo: [], pop: [] };
    for (const d of docs) {
      const chave = chaveDoDocumento(d.tipo, d.id);
      const g = guardados.get(chave);
      if (g?.em === d.publicado_em) { g.usado = agora; pedidas.set(chave, g.partes); } else faltam[d.tipo].push(d);
    }

    for (const tipo of ['processo', 'pop'] as const) {
      let anterior: Promise<unknown> = Promise.resolve(); // um lote depois do outro
      for (let de = 0; de < faltam[tipo].length; de += LOTE) {
        const lote = faltam[tipo].slice(de, de + LOTE);
        const lido = anterior.then(() => ler(tipo, lote.map((d) => d.id)));
        anterior = lido;
        for (const d of lote) {
          const chave = chaveDoDocumento(tipo, d.id);
          const nova = { em: d.publicado_em, usado: agora, partes: lido.then((m) => m.get(d.id) ?? []) };
          guardados.set(chave, nova);
          pedidas.set(chave, nova.partes);
          nova.partes.catch(() => { if (guardados.get(chave) === nova) guardados.delete(chave); }); // leitura que falha não fica guardada
        }
      }
    }

    return new Map(await Promise.all([...pedidas].map(async ([chave, partes]) => [chave, await partes] as const)));
  };
}

export const textosDaBusca = criarTextos();
