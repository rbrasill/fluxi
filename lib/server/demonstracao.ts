import 'server-only';
import { z } from 'zod';
import { FINS_DA_LIGACAO, LIMITES_DA_DEMONSTRACAO, SEM_CONTAGENS, resumoDoTeste, situacaoDe, usadoS, type Anotacoes, type Aparelho, type Modo, type Teste, type TesteNaLista } from '@/lib/demonstracao/tipos';
import { continuaDe } from '@/lib/demonstracao/regras';
import { armazenamento } from './armazenamento';
import type { Motor } from './armazenamento-motores';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO } from './supabase';

// Os testes da demonstração com a câmera (protótipo, só administradores). Sem banco e sem migração: cada teste é uma pasta
// no armazenamento, com `teste.json` e as fotos aprovadas (`foto-01.jpg`…). Quem grava é sempre o servidor; o navegador só
// envia as fotos, por endereço assinado.

export type Disco = Pick<Motor, 'gravar' | 'baixar' | 'listar' | 'apagar' | 'info' | 'urlDeEnvio' | 'urlsDeLeitura'>;
const RAIZ = `tenants/${TENANT_PADRAO}/laboratorio/demonstracao/`;
export const pastaDoTeste = (id: string) => `${RAIZ}${id}/`;
export const caminhoDaFoto = (id: string, n: number) => `${pastaDoTeste(id)}foto-${String(n).padStart(2, '0')}.jpg`;
const arquivo = (id: string) => `${pastaDoTeste(id)}teste.json`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const naoEncontrado = () => new ErroApi(404, 'Teste não encontrado');

/** Lê com zod e, se não servir, responde 400 com o primeiro problema. */
function conferir<T extends z.ZodTypeAny>(schema: T, dado: unknown): z.infer<T> {
  const r = schema.safeParse(dado);
  if (!r.success) throw new ErroApi(400, r.error.issues[0]?.message || 'Dados inválidos.');
  return r.data;
}

export async function gravarTeste(t: Teste, disco: Disco = armazenamento) {
  await disco.gravar(arquivo(t.id), new TextEncoder().encode(JSON.stringify(t)), 'application/json');
}

const NovoTeste = z.object({
  atividade: z.string().trim().min(1, 'Diga qual é a atividade.').max(LIMITES_DA_DEMONSTRACAO.atividade_max, `A atividade pode ter até ${LIMITES_DA_DEMONSTRACAO.atividade_max} caracteres.`),
  modo: z.enum(['com_camera', 'sem_camera']),
});
export async function criarTeste(p: { atividade: string; modo: Modo; aparelho: Aparelho }, pessoa: Pick<Pessoa, 'id'> | null, disco: Disco = armazenamento, quando = new Date()): Promise<Teste> {
  const d = conferir(NovoTeste, p);
  const t: Teste = {
    id: crypto.randomUUID(), atividade: d.atividade, modo: d.modo, aparelho: p.aparelho, criado_em: quando.toISOString(), criado_por: pessoa?.id ?? null,
    turnos: [], ligacoes: [], contagens: { ...SEM_CONTAGENS }, fotos: [], rascunho: null, erro: null, gerando_desde: null, salvo_em: null, custo_analise_usd: 0, modelo_analise: null, anotacoes: null,
  };
  await gravarTeste(t, disco);
  return t;
}

export async function lerTeste(id: string, disco: Disco = armazenamento): Promise<Teste> {
  if (!UUID.test(id)) throw naoEncontrado();
  const bytes = await disco.baixar(arquivo(id));
  if (!bytes) throw naoEncontrado();
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as Teste;
  } catch {
    throw naoEncontrado();
  }
}

/** Todos os testes, os mais novos primeiro. Um arquivo que não abre fica de fora, sem derrubar a lista. */
export async function listarTestes(disco: Disco = armazenamento): Promise<TesteNaLista[]> {
  const pastas = (await disco.listar(RAIZ)).filter((i) => i.pasta && UUID.test(i.nome));
  const testes = (await Promise.all(pastas.map((p) => lerTeste(p.nome, disco).catch(() => null)))).filter((t): t is Teste => !!t);
  return testes
    .sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1))
    .map((t) => ({ id: t.id, atividade: t.atividade, modo: t.modo, aparelho: t.aparelho, criado_em: t.criado_em, anotacoes: t.anotacoes, situacao: situacaoDe(t), resumo: resumoDoTeste(t) }));
}

const inteiro = (max: number) => z.number().int().min(0).max(max);
const Conversa = z.object({
  turnos: z.array(z.object({ quem: z.enum(['ia', 'pessoa']), texto: z.string().max(20_000), inicio_ms: z.number().optional(), fim_ms: z.number().optional(), sobreposta: z.boolean().optional(), apoio: z.boolean().optional() })).max(3000),
  ligacoes: z.array(z.object({ inicio: z.string().max(40), duracao_s: z.number().min(0).max(7200), camera: z.array(z.tuple([z.number().min(0), z.number().min(0)])).max(200), fim: z.enum(FINS_DA_LIGACAO).nullable() })).max(60),
  contagens: z.object({ fotos_tiradas: inteiro(999), fotos_da_maia: inteiro(999), fotos_que_nao_sairam: inteiro(999), consultas_recusadas: inteiro(999), demora_apos_foto_ms: z.array(z.number().min(0)).max(200) }),
});
/** Guarda a conversa (durante a ligação e no fim). Só turnos, ligações e contagens: o resto do teste não muda por aqui. */
export async function guardarConversa(id: string, p: Pick<Teste, 'turnos' | 'ligacoes' | 'contagens'>, disco: Disco = armazenamento): Promise<void> {
  const t = await lerTeste(id, disco);
  const d = conferir(Conversa, p) as Pick<Teste, 'turnos' | 'ligacoes' | 'contagens'>;
  if (t.rascunho) throw new ErroApi(409, 'Este teste já tem rascunho.');
  if (situacaoDe(t) === 'gerando') throw new ErroApi(409, 'O rascunho deste teste está sendo gerado.');
  // Um minuto de folga: o relógio do telefone e o do servidor não batem ao segundo.
  if (usadoS(d) > LIMITES_DA_DEMONSTRACAO.teste_min * 60 + 60) throw new ErroApi(409, `O teste passou dos ${LIMITES_DA_DEMONSTRACAO.teste_min} minutos.`);
  // A conversa só cresce. Um salvamento antigo que chega atrasado, ou outra aba com uma versão velha do teste, não passa
  // por cima do que já está guardado: as ligações guardadas têm de continuar lá, e a última não pode encolher.
  if (!continuaDe(t.ligacoes, d.ligacoes)) throw new ErroApi(409, 'Este teste mudou em outro lugar. Recarregue a página.', 'conversa_antiga');
  // Conversa nova: o erro de uma geração anterior deixa de valer.
  await gravarTeste({ ...t, ...d, erro: null, salvo_em: new Date().toISOString() }, disco);
}

const contado = inteiro(999).nullable();
const AnotacoesSchema = z.object({
  pessoa: z.enum(['A', 'B', 'C']).nullable(), conversa_n: z.union([z.literal(1), z.literal(2)]).nullable(),
  pontos_da_lista: contado, surgidos_certos: contado, erros_na_conversa: contado, erros_no_rascunho: contado, passos_certos: contado, passos_errados: contado,
  passos_faltando: contado, fotos_que_ajudam: contado, minutos_para_publicar: contado,
  comparacao: z.enum(['melhor', 'igual', 'pior']).nullable(), observacoes: z.string().max(4000),
});
export async function anotar(id: string, a: Anotacoes, disco: Disco = armazenamento): Promise<Teste> {
  const t = await lerTeste(id, disco);
  const novo = { ...t, anotacoes: conferir(AnotacoesSchema, a) as Anotacoes };
  await gravarTeste(novo, disco);
  return novo;
}

/** Apaga o texto e as fotos. Confere que a pasta ficou vazia: uma falha ao apagar no armazenamento só gera um aviso. */
export async function excluirTeste(id: string, disco: Disco = armazenamento): Promise<void> {
  await lerTeste(id, disco);
  const pasta = pastaDoTeste(id);
  await disco.apagar((await disco.listar(pasta)).map((i) => pasta + i.nome));
  if ((await disco.listar(pasta)).length) throw new ErroApi(500, 'Não foi possível excluir tudo. Tente de novo.');
}

/** Endereços para a tela mostrar as fotos aprovadas (valem 1 hora). */
export async function fotosDoTeste(t: Pick<Teste, 'id' | 'fotos'>, disco: Disco = armazenamento): Promise<{ n: number; url: string }[]> {
  const urls = await disco.urlsDeLeitura(t.fotos.map((f) => caminhoDaFoto(t.id, f.n)), 3600);
  return t.fotos.flatMap((f) => { const url = urls.get(caminhoDaFoto(t.id, f.n)); return url ? [{ n: f.n, url }] : []; });
}
