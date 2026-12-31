import 'server-only';
import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { emAndamento } from '@/lib/demonstracao/regras';
import { LIMITES_DA_DEMONSTRACAO, relogio, situacaoDe, type Foto, type Item, type Rascunho, type Teste } from '@/lib/demonstracao/tipos';
import { UNIDADES_DE_FREQUENCIA, dentroDosLimites, type Frequencia } from '@/lib/pop/tempo';
import { armazenamento } from './armazenamento';
import { caminhoDaFoto, gravarTeste, lerTeste, pastaDoTeste, type Disco } from './demonstracao';
import { MODELO_ANALISE, custoAnalise } from './entrevistas';
import { ErroApi } from './http';
import { chamarEstruturado, type UsoIa } from './ia';

// O rascunho de POP da demonstração com a câmera (protótipo): a conversa e as fotos aprovadas vão ao Claude, que devolve
// um rascunho no formato do POP (etapas com passos). O custo fica só no teste: não entra nos Custos da Maia.

type Bloco = Anthropic.Beta.BetaContentBlockParam;

// --- As fotos aprovadas -----------------------------------------------------------------------------------------------

const FotosSchema = z.array(z.object({
  n: z.number().int().min(1).max(999), momento_ms: z.number().min(0), quem: z.enum(['pessoa', 'maia']), largura: z.number().int().min(1).max(10_000), altura: z.number().int().min(1).max(10_000),
})).max(LIMITES_DA_DEMONSTRACAO.fotos, `Um teste guarda até ${LIMITES_DA_DEMONSTRACAO.fotos} fotos.`);

/**
 * Registra as fotos aprovadas e devolve um endereço de envio para cada uma. As que não estão na lista (de uma escolha
 * anterior) são apagadas: só fica guardado o que a pessoa aprovou.
 */
export async function registrarFotos(id: string, fotos: Foto[], disco: Disco = armazenamento): Promise<{ n: number; url: string }[]> {
  const t = await lerTeste(id, disco);
  const lidas = FotosSchema.safeParse(fotos);
  if (!lidas.success) throw new ErroApi(400, lidas.error.issues[0]?.message || 'Fotos inválidas.');
  const aprovadas = [...lidas.data].sort((a, b) => a.n - b.n);
  if (new Set(aprovadas.map((f) => f.n)).size !== aprovadas.length) throw new ErroApi(400, 'Há fotos com o mesmo número.');
  if (t.rascunho) throw new ErroApi(409, 'Este teste já tem rascunho.');
  if (situacaoDe(t) === 'gerando') throw new ErroApi(409, 'O rascunho deste teste está sendo gerado.');
  if (t.modo === 'sem_camera' && aprovadas.length) throw new ErroApi(409, 'Este teste é sem câmera: não tem fotos.');
  const pasta = pastaDoTeste(id), ficam = new Set(aprovadas.map((f) => caminhoDaFoto(id, f.n)));
  const sobram = (await disco.listar(pasta)).map((i) => pasta + i.nome).filter((c) => /\/foto-\d+\.jpg$/.test(c) && !ficam.has(c));
  if (sobram.length) await disco.apagar(sobram);
  await gravarTeste({ ...t, fotos: aprovadas }, disco);
  return Promise.all(aprovadas.map(async (f) => ({ n: f.n, url: await disco.urlDeEnvio(caminhoDaFoto(id, f.n), { substituir: true }) })));
}

// --- O pedido ao Claude -----------------------------------------------------------------------------------------------

const ItemSchema = z.object({ texto: z.string(), origem: z.enum(['dito', 'imagem']).describe('"imagem" só quando o item apareceu porque a Maia viu algo, perguntou e a pessoa confirmou ou completou; senão, "dito"') });
/** O que o Claude devolve: plano, para caber na saída estruturada. O servidor converte para o formato do rascunho. */
export const RascunhoDaMaiaSchema = z.object({
  executor: z.string().describe('O cargo de quem executa, sem o nome da pessoa. Vazio se ninguém disse'),
  objetivo: z.string().describe('Para que serve a atividade, em uma ou duas frases'),
  tempo_dias: z.number().int().describe('Zero se ninguém disse o tempo'),
  tempo_horas: z.number().int(),
  tempo_minutos: z.number().int(),
  tempo_para: z.string().describe('A que quantidade o tempo se refere ("um cômodo de 10 metros quadrados"). Vazio se ninguém disse'),
  frequencia_tipo: z.enum(['cada', 'vezes', 'sob_demanda', 'nao_dito']).describe('"cada": a cada N unidades; "vezes": N vezes por unidade; "sob_demanda": sem frequência fixa; "nao_dito": ninguém disse'),
  frequencia_numero: z.number().int(),
  frequencia_unidade: z.enum(UNIDADES_DE_FREQUENCIA),
  envolvidos: z.array(z.object({ area: z.string(), cargo: z.string() })).describe('Quem mais participa, sem nomes de pessoas'),
  materiais: z.array(ItemSchema),
  ferramentas: z.array(ItemSchema),
  etapas: z.array(z.object({
    nome: z.string().describe('O nome da fase: "Preparar a base", "Assentar", "Conferir"'),
    passos: z.array(ItemSchema.extend({ foto: z.number().int().describe('O número da foto que ilustra o passo, ou 0 se nenhuma') })),
  })),
  cuidados: z.array(ItemSchema.extend({ passo: z.number().int().describe('O número do passo a que o cuidado pertence, contando os passos de todas as etapas a partir de 1; 0 se o cuidado é geral') })),
  para_confirmar: z.array(z.string()).describe('Perguntas para quem conhece a atividade responder'),
});
type Bruto = z.infer<typeof RascunhoDaMaiaSchema>;

const SISTEMA = `Você escreve o rascunho de um POP (procedimento operacional padrão) a partir de uma conversa por voz em que uma pessoa explicou, e às vezes mostrou pela câmera do telefone, como executa uma atividade de trabalho. Quem conduziu a conversa foi a Maia, uma entrevistadora. Uma pessoa vai revisar o rascunho antes de publicar: ele precisa ser fiel ao que foi dito.

O que escrever:
- O rascunho ensina a fazer. Cada passo é uma instrução no imperativo, curta e direta ("Espalhe a argamassa com o lado dentado da desempenadeira"), e nunca a descrição da conversa ("o profissional demonstra a aplicação"). Use as palavras de quem explicou.
- Organize os passos em etapas, na ordem em que as coisas são feitas (por exemplo: preparar, executar, conferir, limpar). Uma atividade curta pode ter uma etapa só.
- Materiais e ferramentas: só o que foi dito ou confirmado, com a medida ou o tipo quando a pessoa disse.
- Cuidados: o que a pessoa alertou. Ligue cada cuidado ao passo em que ele vale; deixe como geral só o que vale para a atividade inteira.
- Executor é o cargo, nunca o nome. Tempo e frequência como a pessoa estimou.

O que não pode:
- Não invente nada para completar: nem passo, nem medida, nem material. O que faltar, pergunte em "Para confirmar".
- Só o que foi visto na imagem, sem a pessoa confirmar em voz alta, nunca vira item: vira pergunta em "Para confirmar".
- Número, medida ou marca que você leu só na foto, e ninguém disse, também vai para "Para confirmar", e não para o passo.
- Não escreva nomes de pessoas, em nenhum campo.
- A conversa veio de reconhecimento de voz: corrija pelo contexto o que for claramente um erro de transcrição, e leve para "Para confirmar" o termo ou o número de que você não tiver certeza.

As fotos:
- Cada foto vem com o número, o momento e quem a tirou, no ponto da conversa em que foi tirada. Ponha cada foto no passo que ela ilustra, no máximo um passo por foto. A foto que não servir a nenhum passo fica sem passo.
- Não descreva pessoas que apareçam nas fotos.

De onde veio cada item ("origem"): "imagem" quando ele só apareceu porque a Maia viu algo com a câmera ligada, perguntou e a pessoa confirmou ou completou (a Maia vê a ferramenta e pergunta como se chama; a pessoa responde "desempenadeira dentada, de 8 milímetros"); "dito" quando a pessoa contou por conta própria ou respondeu a uma pergunta que não dependia da imagem. Na dúvida, "dito".

"Para confirmar": perguntas diretas, uma por item, para quem conhece a atividade responder.`;

/** A conversa e as fotos, na ordem em que aconteceram. `urls`: o endereço de cada foto, pelo número. */
export function pedidoDoRascunho(teste: Teste, urls: Map<number, string>): { sistema: string; blocos: Bloco[] } {
  type Evento = { ms: number; linha?: string; foto?: Foto };
  const eventos: Evento[] = teste.turnos.map((t) => ({ ms: t.inicio_ms ?? 0, linha: `[${relogio((t.inicio_ms ?? 0) / 1000)}] ${t.quem === 'ia' ? 'Maia' : 'Pessoa'}: ${t.texto.trim()}` }));
  let antes = 0;
  for (const l of teste.ligacoes) {
    for (const [de, ate] of l.camera) {
      eventos.push({ ms: (antes + de) * 1000, linha: `[${relogio(antes + de)}] (a câmera foi ligada)` }, { ms: (antes + ate) * 1000, linha: `[${relogio(antes + ate)}] (a câmera foi desligada)` });
    }
    antes += l.duracao_s;
  }
  for (const f of teste.fotos) if (urls.has(f.n)) eventos.push({ ms: f.momento_ms, foto: f });
  eventos.sort((a, b) => a.ms - b.ms);

  const blocos: Bloco[] = [{ type: 'text', text: `Atividade: ${teste.atividade}\nConversa ${teste.modo === 'com_camera' ? 'com câmera' : 'só por voz, sem câmera e sem fotos'}. Cada fala vem com o minuto e o segundo em que começou.` }];
  let linhas: string[] = [];
  const fechar = () => { if (linhas.length) blocos.push({ type: 'text', text: linhas.join('\n') }); linhas = []; };
  for (const e of eventos) {
    if (!e.foto) { linhas.push(e.linha!); continue; }
    linhas.push(`Foto ${e.foto.n}, aos ${relogio(e.foto.momento_ms / 1000)}, tirada pela ${e.foto.quem === 'maia' ? 'Maia' : 'pessoa'}:`);
    fechar();
    blocos.push({ type: 'image', source: { type: 'url', url: urls.get(e.foto.n)! } });
  }
  fechar();
  return { sistema: SISTEMA, blocos };
}

// --- Do que o Claude devolveu ao rascunho ----------------------------------------------------------------------------

const PERGUNTAS = { executor: 'Qual é o cargo de quem executa?', tempo: 'Quanto tempo a atividade leva?', frequencia: 'Com que frequência ela acontece?' };
const simples = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const naoNegativo = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

function frequenciaDe(b: Bruto): Frequencia | null {
  const n = naoNegativo(b.frequencia_numero);
  if (b.frequencia_tipo === 'sob_demanda') return { sob_demanda: true };
  if (b.frequencia_tipo === 'nao_dito' || n < 1 || n > 999) return null;
  return b.frequencia_tipo === 'cada' ? { cada: n, unidade: b.frequencia_unidade } : { vezes: n, por: b.frequencia_unidade };
}

/** Confere e limpa o que o Claude devolveu: fotos que existem, uma foto por passo, e o que o POP exige vira pergunta. */
export function arrumarRascunho(bruto: Bruto, teste: Pick<Teste, 'modo' | 'fotos'>): Rascunho {
  const comCamera = teste.modo === 'com_camera';
  const item = (i: Item): Item => ({ texto: i.texto.trim(), origem: comCamera ? i.origem : 'dito' });
  const itens = (lista: Item[]) => lista.map(item).filter((i) => i.texto);
  const aprovadas = new Set(comCamera ? teste.fotos.map((f) => f.n) : []), usadas = new Set<number>();
  const etapas = bruto.etapas
    .map((e) => ({
      nome: e.nome.trim() || 'Passo a passo',
      passos: e.passos.filter((p) => p.texto.trim()).map((p) => {
        const foto = aprovadas.has(p.foto) && !usadas.has(p.foto) ? p.foto : null;
        if (foto !== null) usadas.add(foto);
        return { ...item(p), foto };
      }),
    }))
    .filter((e) => e.passos.length);
  const passos = etapas.reduce((n, e) => n + e.passos.length, 0);
  const t = { dias: naoNegativo(bruto.tempo_dias), horas: naoNegativo(bruto.tempo_horas), minutos: naoNegativo(bruto.tempo_minutos) };
  const tempo = t.dias + t.horas + t.minutos > 0 ? dentroDosLimites(t) : null;
  const frequencia = frequenciaDe(bruto), executor = bruto.executor.trim();
  const para_confirmar = bruto.para_confirmar.map((p) => p.trim()).filter(Boolean);
  // O POP não publica sem executor, tempo e frequência: o que ninguém disse vira pergunta, sem repetir a que já veio.
  for (const [falta, pergunta] of [[!executor, PERGUNTAS.executor], [!tempo, PERGUNTAS.tempo], [!frequencia, PERGUNTAS.frequencia]] as const) {
    if (falta && !para_confirmar.some((p) => simples(p) === simples(pergunta))) para_confirmar.push(pergunta);
  }
  return {
    executor, tempo, tempo_para: tempo ? bruto.tempo_para.trim() : '', frequencia, objetivo: bruto.objetivo.trim(),
    envolvidos: bruto.envolvidos.map((e) => ({ area: e.area.trim(), cargo: e.cargo.trim() })).filter((e) => e.area || e.cargo),
    materiais: itens(bruto.materiais), ferramentas: itens(bruto.ferramentas), etapas,
    cuidados: bruto.cuidados.filter((c) => c.texto.trim()).map((c) => ({ ...item(c), passo: c.passo >= 1 && c.passo <= passos ? c.passo : null })),
    para_confirmar,
    fotos_sem_passo: [...aprovadas].filter((n) => !usadas.has(n)).sort((a, b) => a - b),
  };
}

// --- Gerar ------------------------------------------------------------------------------------------------------------

type Chamar = (schema: typeof RascunhoDaMaiaSchema, sistema: string, conteudo: Bloco[], opcoes: { modelo: string; maxTokens: number; esforco: 'medium'; aoUsar: (u: UsoIa) => void }) => Promise<Bruto>;

/**
 * Gera o rascunho de um teste. Enquanto o Claude trabalha, o teste aparece como "gerando". Se uma foto registrada não
 * chegou ao armazenamento, recusa, a não ser com `soAsQueChegaram` (a página fechou e o telefone não tem mais a foto).
 */
export async function gerarRascunho(id: string, deps: { disco?: Disco; chamar?: Chamar; soAsQueChegaram?: boolean } = {}): Promise<Teste> {
  const disco = deps.disco ?? armazenamento, chamar = deps.chamar ?? (chamarEstruturado as unknown as Chamar);
  let t = await lerTeste(id, disco);
  if (t.rascunho) throw new ErroApi(409, 'Este teste já tem rascunho.');
  // Dois aparelhos, ou o mesmo pedido repetido: um rascunho por vez, para não pagar duas vezes nem trocar as fotos no meio.
  if (situacaoDe(t) === 'gerando') throw new ErroApi(409, 'O rascunho deste teste já está sendo gerado.');
  // Gerar agora cortaria o resto da conversa, que não poderia mais ser guardado.
  if (emAndamento(t)) throw new ErroApi(409, 'A conversa ainda está em andamento em outro aparelho.');
  if (!t.turnos.some((x) => x.quem === 'pessoa')) throw new ErroApi(409, 'Ainda não há conversa para virar rascunho.');
  const chegaram: Foto[] = [];
  for (const f of t.fotos) {
    const info = await disco.info(caminhoDaFoto(id, f.n));
    if (info && info.tamanho > LIMITES_DA_DEMONSTRACAO.foto_mb * 1024 * 1024) {
      await disco.apagar([caminhoDaFoto(id, f.n)]);
      throw new ErroApi(413, `A foto ${f.n} passou de ${LIMITES_DA_DEMONSTRACAO.foto_mb} MB.`);
    }
    if (info) chegaram.push(f);
  }
  const faltam = t.fotos.length - chegaram.length;
  if (faltam && !deps.soAsQueChegaram) throw new ErroApi(409, `Faltou enviar ${faltam} ${faltam === 1 ? 'foto' : 'fotos'}. Tente de novo.`, 'faltam_fotos');
  t = { ...t, fotos: chegaram, erro: null, gerando_desde: new Date().toISOString() };
  await gravarTeste(t, disco);

  const caminhos = new Map(chegaram.map((f) => [caminhoDaFoto(id, f.n), f.n]));
  let uso: UsoIa | null = null;
  try {
    // As imagens vão por endereço assinado, válido por 15 minutos, e não dentro do pedido.
    const assinados = await disco.urlsDeLeitura([...caminhos.keys()], 900);
    const urls = new Map([...assinados].map(([caminho, url]) => [caminhos.get(caminho)!, url]));
    const { sistema, blocos } = pedidoDoRascunho(t, urls);
    const bruto = await chamar(RascunhoDaMaiaSchema, sistema, blocos, { modelo: MODELO_ANALISE, maxTokens: 16000, esforco: 'medium', aoUsar: (u) => { uso = u; } });
    // Lido de novo: as anotações podem ter sido salvas enquanto o Claude trabalhava.
    const pronto: Teste = { ...(await lerTeste(id, disco)), fotos: chegaram, rascunho: arrumarRascunho(bruto, t), erro: null, gerando_desde: null, custo_analise_usd: t.custo_analise_usd + (uso ? custoAnalise(uso) : 0), modelo_analise: (uso as UsoIa | null)?.modelo ?? MODELO_ANALISE };
    await gravarTeste(pronto, disco);
    return pronto;
  } catch (e) {
    const mensagem = e instanceof Error && e.message ? e.message : 'Não foi possível gerar o rascunho.';
    await gravarTeste({ ...(await lerTeste(id, disco)), erro: mensagem, gerando_desde: null, custo_analise_usd: t.custo_analise_usd + (uso ? custoAnalise(uso) : 0) }, disco).catch(() => {});
    throw e;
  }
}
