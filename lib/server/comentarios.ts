import 'server-only';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import type { ConteudoPop } from '@/lib/pop/schema';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Comentários de ajuste nos passos do POP (decisão 210). Quem valida o POP comenta num passo para pedir um ajuste a
// quem cria o POP. O comentário fica no passo até quem cria marcar que entendeu; depois some da tela e fica guardado.
// Quem cria não responde: não é um bate-papo. Quem comentou pode editar o que escreveu (enquanto não foi entendido) e
// comentar de novo.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const Texto = z.string().trim().min(1, 'Escreva o comentário.').max(1000, 'O comentário pode ter até 1.000 caracteres.');
export const NovoComentarioSchema = z.object({ etapa: z.number().int().min(0).max(999), passo: z.number().int().min(0).max(999), passo_id: z.string().max(40).optional(), texto: Texto });
export const MudarComentarioSchema = z.union([z.object({ texto: Texto }).strict(), z.object({ ciente: z.literal(true) }).strict()]);

/** Antes da migração 0045 a tabela não existe: o POP segue sem comentários, em vez de falhar. */
const semTabela = (e: { code?: string; message?: string } | null) => !!e && (e.code === 'PGRST205' || e.code === '42P01' || /pop_comentarios/.test(e.message ?? ''));
const FALTA_MIGRACAO = 'Os comentários nos passos ainda não estão disponíveis: falta aplicar a migração 0045 no banco.';

/** Quem está olhando: `valida_pelo_papel` e `edita` vêm do papel dela no POP. */
export type EuNoPop = { id: string; valida_pelo_papel: boolean; edita: boolean; gerencia?: boolean } | null;

type LinhaPop = { id: string; nome: string; arquivado_em: string | null; conteudo: ConteudoPop; responsavel_id: string | null; criado_por_id: string | null; validador_id: string | null };
type Linha = { id: string; pop_id: string; passo_id: string; texto: string; autor_id: string | null; criado_em: string; editado_em: string | null; ciente_em: string | null; ciente_por_id: string | null };
const CAMPOS = 'id, pop_id, passo_id, texto, autor_id, criado_em, editado_em, ciente_em, ciente_por_id';

async function popDosComentarios(popId: string): Promise<LinhaPop> {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const { data, error } = await supabase().from('pops').select('id, nome, arquivado_em, conteudo, responsavel_id, criado_por_id, validador_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'POP não encontrado');
  return data as unknown as LinhaPop;
}

/** Quem escreve o POP: a pessoa responsável pela criação; sem responsável, quem criou o POP (como na decisão 183). */
const autorDoPop = (pop: { responsavel_id: string | null; criado_por_id: string | null }) => pop.responsavel_id ?? pop.criado_por_id;

/**
 * Comenta quem valida o POP: a pessoa escolhida para validar ou, sem ninguém escolhido, quem pode validar pelo papel
 * (o escolhido vence, decisão 180). Administradores e Gestores do POP comentam sempre, mesmo com outra pessoa escolhida
 * para validar (decisão 211). Quem escreve o POP não comenta o próprio POP.
 */
function podeComentar(pop: LinhaPop, eu: EuNoPop) {
  if (!eu || pop.arquivado_em || autorDoPop(pop) === eu.id) return false;
  if (eu.gerencia) return true;
  return pop.validador_id ? pop.validador_id === eu.id : eu.valida_pelo_papel;
}

/**
 * Marca que entendeu quem escreve o POP. Num POP sem responsável e sem quem criou (os antigos), quem pode editar o
 * POP, para o comentário não ficar sem saída. Ninguém marca o próprio comentário.
 */
function podeDarCiencia(pop: LinhaPop, eu: EuNoPop) {
  if (!eu || pop.arquivado_em) return false;
  const autor = autorDoPop(pop);
  return autor ? autor === eu.id : eu.edita;
}

async function nomes(ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const { data } = await supabase().from('pessoas').select('id, nome').in('id', unicos);
  return new Map((data ?? []).map((p) => [p.id as string, p.nome as string]));
}

const paraTela = (l: Linha, n: Map<string, string>, eu: EuNoPop) => ({
  id: l.id, passo_id: l.passo_id, texto: l.texto,
  autor: l.autor_id ? n.get(l.autor_id) ?? null : null,
  criado_em: l.criado_em, editado_em: l.editado_em, ciente_em: l.ciente_em,
  ciente_por: l.ciente_por_id ? n.get(l.ciente_por_id) ?? null : null,
  /** Quem está olhando escreveu este comentário: pode editar enquanto ele não foi entendido. */
  meu: !!eu && l.autor_id === eu.id,
});
export type ComentarioDoPasso = ReturnType<typeof paraTela>;

/** Os comentários do POP, dos mais antigos para os mais novos, e o que quem está olhando pode fazer. */
export async function doPop(popId: string, eu: EuNoPop) {
  const pop = await popDosComentarios(popId);
  const { data, error } = await supabase().from('pop_comentarios').select(CAMPOS).eq('tenant_id', TENANT_PADRAO).eq('pop_id', popId).order('criado_em', { ascending: true });
  if (semTabela(error)) return { disponivel: false as const, pode_comentar: false, pode_dar_ciencia: false, comentarios: [] as ComentarioDoPasso[] };
  if (error) throw error;
  const linhas = (data ?? []) as unknown as Linha[];
  const n = await nomes(linhas.flatMap((l) => [l.autor_id, l.ciente_por_id]));
  return { disponivel: true as const, pode_comentar: podeComentar(pop, eu), pode_dar_ciencia: podeDarCiencia(pop, eu), comentarios: linhas.map((l) => paraTela(l, n, eu)) };
}

/**
 * Comenta um passo. O passo é achado pela identidade dele ou, se ainda não tem, pela posição (etapa e passo); nesse
 * caso ele ganha a identidade agora, gravada no conteúdo do POP sem contar como alteração do documento.
 */
export async function comentar(popId: string, c: z.infer<typeof NovoComentarioSchema>, quem: Pessoa | null, eu: EuNoPop) {
  const pop = await popDosComentarios(popId);
  if (!quem || !eu) throw new ErroApi(403, 'Entre no INCFlow para comentar.');
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado.');
  if (!podeComentar(pop, eu)) throw new ErroApi(403, autorDoPop(pop) === eu.id ? 'Quem cria o POP não comenta o próprio POP.' : 'Só quem valida este POP, gestores e administradores comentam os passos.');
  const etapas = pop.conteudo?.procedimentos ?? [];
  // Com identidade, vale ela (o passo pode ter mudado de lugar); se ela não existe mais, o passo saiu do POP.
  const passo = c.passo_id ? etapas.flatMap((e) => e.passos).find((s) => s.id === c.passo_id) : etapas[c.etapa]?.passos[c.passo];
  if (!passo) throw new ErroApi(409, 'Este passo mudou desde que você abriu o POP. Atualize a página e comente de novo.', 'passo_mudou');
  if (!passo.id) {
    passo.id = randomUUID();
    // Só o conteúdo: a data de atualização e quem editou por último não mudam, porque o documento é o mesmo.
    const { error } = await supabase().from('pops').update({ conteudo: pop.conteudo }).eq('tenant_id', TENANT_PADRAO).eq('id', popId);
    if (error) throw error;
  }
  const { data, error } = await supabase().from('pop_comentarios').insert({ tenant_id: TENANT_PADRAO, pop_id: popId, passo_id: passo.id, texto: c.texto, autor_id: quem.id }).select(CAMPOS).single();
  if (semTabela(error)) throw new ErroApi(503, FALTA_MIGRACAO, 'falta_migracao');
  if (error) throw error;
  return paraTela(data as unknown as Linha, new Map([[quem.id, quem.nome]]), eu);
}

/** Edita o texto (quem escreveu, enquanto não foi entendido) ou marca que entendeu (quem cria o POP). */
export async function mudar(popId: string, comentarioId: string, m: z.infer<typeof MudarComentarioSchema>, quem: Pessoa | null, eu: EuNoPop) {
  const pop = await popDosComentarios(popId);
  if (!quem || !eu) throw new ErroApi(403, 'Entre no INCFlow para continuar.');
  if (!UUID.test(comentarioId)) throw new ErroApi(404, 'Comentário não encontrado');
  const db = supabase();
  const { data, error } = await db.from('pop_comentarios').select(CAMPOS).eq('tenant_id', TENANT_PADRAO).eq('pop_id', popId).eq('id', comentarioId).maybeSingle();
  if (semTabela(error)) throw new ErroApi(503, FALTA_MIGRACAO, 'falta_migracao');
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Comentário não encontrado');
  const l = data as unknown as Linha;
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado.');
  let campos: Partial<Linha>;
  if ('texto' in m) {
    if (l.autor_id !== quem.id) throw new ErroApi(403, 'Só quem escreveu o comentário pode editar.');
    if (l.ciente_em) throw new ErroApi(409, 'Este comentário já foi marcado como entendido e não pode mais ser editado.', 'ja_entendido');
    if (m.texto === l.texto) return paraTela(l, await nomes([l.autor_id]), eu);
    campos = { texto: m.texto, editado_em: new Date().toISOString() };
  } else {
    if (l.autor_id === quem.id) throw new ErroApi(403, 'Quem escreveu o comentário não marca o próprio comentário como entendido.');
    if (!podeDarCiencia(pop, eu)) throw new ErroApi(403, 'Só quem cria este POP marca o comentário como entendido.');
    if (l.ciente_em) return paraTela(l, await nomes([l.autor_id, l.ciente_por_id]), eu);
    campos = { ciente_em: new Date().toISOString(), ciente_por_id: quem.id };
  }
  const r = await db.from('pop_comentarios').update(campos).eq('tenant_id', TENANT_PADRAO).eq('id', comentarioId).select(CAMPOS).single();
  if (r.error) throw r.error;
  const nova = r.data as unknown as Linha;
  return paraTela(nova, await nomes([nova.autor_id, nova.ciente_por_id]), eu);
}

/**
 * Ao salvar o POP, os passos comentados continuam com a sua identidade (decisão 210). A tela de quem edita pode ter
 * sido aberta antes do comentário e não conhecer a identidade do passo: nesse caso ela volta para o passo que está na
 * mesma posição. Sem comentários no POP (o caso comum), nada muda e custa uma consulta pequena.
 */
export async function manterPassosComentados(popId: string, novo: ConteudoPop): Promise<ConteudoPop> {
  const { data, error } = await supabase().from('pop_comentarios').select('passo_id').eq('tenant_id', TENANT_PADRAO).eq('pop_id', popId);
  if (error || !data?.length) return novo; // sem a tabela ou sem comentários: o conteúdo vai como veio
  const presentes = new Set(novo.procedimentos.flatMap((e) => e.passos.map((s) => s.id)).filter(Boolean));
  const faltando = new Set((data as { passo_id: string }[]).map((l) => l.passo_id).filter((id) => !presentes.has(id)));
  if (!faltando.size) return novo;
  const { data: atual } = await supabase().from('pops').select('conteudo').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  const antes = (atual?.conteudo as ConteudoPop | undefined)?.procedimentos ?? [];
  // O passo que chegou naquela posição é outro passo que já existia (o comentado foi excluído e o de baixo subiu)?
  // Então a identidade não volta: o comentário perde o passo e some. Só volta se o passo é o mesmo ou foi reescrito.
  type P = ConteudoPop['procedimentos'][number]['passos'][number];
  const igual = (a: P, b: P) => a.texto === b.texto && (a.imagem_caminho ?? '') === (b.imagem_caminho ?? '') && (a.marcacao_id ?? '') === (b.marcacao_id ?? '');
  const outros = (i: number, k: number) => antes.flatMap((e, x) => e.passos.filter((_, y) => x !== i || y !== k));
  return {
    ...novo,
    procedimentos: novo.procedimentos.map((e, i) => ({
      ...e,
      passos: e.passos.map((s, k) => {
        const antigo = antes[i]?.passos[k];
        if (s.id || !antigo?.id || !faltando.has(antigo.id)) return s;
        if (!igual(s, antigo) && outros(i, k).some((o) => igual(s, o))) return s;
        return { ...s, id: antigo.id };
      }),
    })),
  };
}

/** Uma linha de "Minhas tarefas" por comentário que espera a pessoa (ela é quem cria o POP). */
export type ComentarioPendente = { id: string; pop_id: string; pop_nome: string; processo: string | null; area: string | null; rotulo: string; trecho: string; criado_em: string };

/**
 * Os comentários que esperam esta pessoa marcar que entendeu: os dos POPs que ela cria, em passos que ainda existem
 * (se o passo saiu do POP, o comentário não tem mais o que ajustar).
 */
export async function pendentesDe(pessoaId: string): Promise<ComentarioPendente[]> {
  const db = supabase();
  const { data, error } = await db.from('pop_comentarios').select('id, pop_id, passo_id, texto, criado_em').eq('tenant_id', TENANT_PADRAO).is('ciente_em', null).order('criado_em', { ascending: false });
  if (error) { if (semTabela(error)) return []; throw error; }
  const linhas = (data ?? []) as unknown as { id: string; pop_id: string; passo_id: string; texto: string; criado_em: string }[];
  if (!linhas.length) return [];
  const r = await db.from('pops').select('id, nome, conteudo, arquivado_em, responsavel_id, criado_por_id, processo:processos(nome, arquivado_em, area:areas(nome))')
    .eq('tenant_id', TENANT_PADRAO).in('id', [...new Set(linhas.map((l) => l.pop_id))]);
  if (r.error) throw r.error;
  type Pop = { id: string; nome: string; conteudo: ConteudoPop; arquivado_em: string | null; responsavel_id: string | null; criado_por_id: string | null; processo: { nome: string; arquivado_em: string | null; area: { nome: string } | null } | null };
  const pops = new Map(((r.data ?? []) as unknown as Pop[]).map((p) => [p.id, p]));
  const saida: ComentarioPendente[] = [];
  for (const l of linhas) {
    const pop = pops.get(l.pop_id);
    if (!pop || pop.arquivado_em || pop.processo?.arquivado_em || autorDoPop(pop) !== pessoaId) continue;
    const onde = rotuloDoPasso(pop.conteudo, l.passo_id);
    if (!onde) continue;
    saida.push({ id: l.id, pop_id: pop.id, pop_nome: pop.nome, processo: pop.processo?.nome ?? null, area: pop.processo?.area?.nome ?? null, rotulo: onde, trecho: l.texto.length > 140 ? `${l.texto.slice(0, 139).trimEnd()}…` : l.texto, criado_em: l.criado_em });
  }
  return saida;
}

/** "Passo 1.2" do passo com esta identidade, ou `null` se ele não está mais no POP. */
export function rotuloDoPasso(conteudo: ConteudoPop | null | undefined, passoId: string) {
  const etapas = conteudo?.procedimentos ?? [];
  for (let i = 0; i < etapas.length; i++) {
    const k = etapas[i].passos.findIndex((s) => s.id === passoId);
    if (k >= 0) return `Passo ${i + 1}.${k + 1}`;
  }
  return null;
}
