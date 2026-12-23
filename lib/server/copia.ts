import 'server-only';
import { garantir as garantirArea } from './areas';
import * as etapasGuardadas from './etapas-guardadas';
import * as fluxogramas from './fluxogramas';
import type { IconeDoProcesso } from '@/lib/icones';
import * as pops from './pops';
import * as processos from './processos';
import * as referencias from './referencias';

// Cópia de processo (decisão 36): processo novo na área escolhida, com a descrição, o fluxograma e
// cópias dos POPs ativos (como rascunho, com os prints). Gravações de tela e páginas públicas não
// vão: a cópia tem links próprios.

/** `pessoa` é quem copia: fica como quem criou o processo novo e os POPs dele (decisão 149). */
/** `vePop`: o POP que quem copia não vê (acesso restrito) não vai na cópia. */
export async function copiarProcesso(id: string, p: { area_id: string; nome?: string }, pessoa: { id: string } | null = null, vePop: (popId: string) => boolean = () => true) {
  const origem = await processos.obter(id);
  const area = await garantirArea(p.area_id);
  const nome = p.nome?.trim() || (origem.area_id === area.id ? `${origem.nome} (cópia)` : origem.nome);
  const descricao = (origem.descricao as string | null) ?? '';
  const novo = await processos.criar({ nome, area_id: area.id, descricao, icone: (origem as { icone?: IconeDoProcesso | null }).icone ?? null }, pessoa?.id ?? null); // a cópia leva o ícone
  if (descricao) await referencias.indexar({ tipo: 'processo', id: novo.id as string }, [{ campo: 'descricao', valor: descricao }]);

  // As etapas vão junto (decisão 299): são o conteúdo do processo, como a descrição.
  if (origem.etapas?.etapas.length) await etapasGuardadas.salvar(novo.id as string, { etapas: origem.etapas.etapas, antes: null, com_nomes: true });

  let fluxograma = false;
  if (origem.fluxograma) {
    const f = await fluxogramas.obter(origem.fluxograma.id as string);
    const nf = await fluxogramas.criar({ nome: f.nome as string, xml: (f.xml as string) ?? '', origem: f.origem as fluxogramas.Origem, schema: f.schema, processo_id: novo.id as string, ...(f.biblioteca === 'nenhuma' ? { biblioteca: f.biblioteca } : {}) });
    // A miniatura e o SVG publicado vão junto: a página pública da cópia já abre com o desenho.
    const imagens = await fluxogramas.imagensDe(f.id as string);
    if (imagens.miniatura || imagens.svg) await fluxogramas.atualizar(nf.id as string, imagens);
    fluxograma = true;
  }
  // O To Be vai junto na cópia (decisão 207).
  const toBe = (origem as { fluxograma_to_be?: { id: string } | null }).fluxograma_to_be;
  if (toBe) {
    const f = await fluxogramas.obter(toBe.id);
    const nf = await fluxogramas.criar({ nome: f.nome, xml: f.xml ?? '', origem: f.origem, schema: f.schema, processo_id: novo.id as string, tipo: 'to_be' });
    const imagens = await fluxogramas.imagensDe(f.id);
    if (imagens.miniatura || imagens.svg) await fluxogramas.atualizar(nf.id, imagens);
  }

  const ativos = origem.pops.filter((o) => !o.arquivado_em && vePop(o.id as string));
  for (const o of ativos) await pops.copiar(o.id as string, { processo_id: novo.id as string, nome: o.nome as string }, '', pessoa?.id ?? null);
  return { id: novo.id as string, pops: ativos.length, fluxograma };
}
