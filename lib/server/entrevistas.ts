import 'server-only';
import { z } from 'zod';
import { FINALIDADES, FRASE_CONFERENCIA, LIMITES_ENTREVISTA, MAX_PENDENCIAS, EXTRAS_SOBRE_A_PESSOA, IDS_DAS_PERGUNTAS_EXTRAS, IDS_DOS_RITMOS, PRECO_VOZ_USD_MIN, RITMOS, RITMO_PADRAO, TOPICOS, TOPICOS_REGRAS, conducaoDaAnalise, etapasAConfirmar, ligacoesDe, limparMarcasDeSom, linhaDasPerguntasExtras, perguntasExtrasDoContexto, semPerguntasExtras, resumoMetricas, transcricaoDaConversa, type Complemento, type Finalidade, type Metricas, type Etapa, type PerfilEntrevistado, type ResultadoEntrevista, type Ritmo, type StatusEntrevista, type Turno } from '@/lib/entrevista/topicos';
import { lerTexto, paraHtml, textoPuro } from '@/lib/pop/texto-rico';
import { armazenamento, conferirTamanho } from './armazenamento';
import { contextoDoProcesso } from './contexto-do-processo';
import { guardarCustoDasEntrevistas, registrarUso, type EntrevistaQueSai } from './custos';
export type { EntrevistaQueSai };
import { carteiroConfigurado, enviarEmail } from './carteiro';
import { ErroApi } from './http';
import { chamarEstruturado, type UsoIa } from './ia';
import { completarJson } from './ia-texto';
import { emProducao, type Pessoa } from './login';
import { perfilParaAMaia } from './perfil';
import { AnaliseRegrasSchema, ConferenciaDePendenciasSchema, INSTRUCAO_CONDUCAO, INSTRUCAO_CONFERENCIA, PedidoConduzidoSchema, RecadosFeitosSchema, blocoDosRecados, SISTEMA_REGRAS, pendenciasConferidas, bancoTemRegras, contextoDaAnalise, guardarSugestoes, montarPedidoRegras, regrasParaAMaia, regrasParaOFluxograma, type RegrasParaAMaia } from './regras';
import { TENANT_PADRAO, supabase } from './supabase';

// Entrevista por voz com a Maia, só com o GPT-Live da OpenAI (decisão 41). Nasce dentro do processo, por
// convite, uma por pessoa, e só a pessoa convidada conversa com ela (decisões 49 e 53).
// O navegador fala direto com o GPT-Live por WebRTC (áudio nos dois sentidos ao mesmo tempo: full duplex);
// o servidor só abre a sessão (com a chave da OpenAI, que não vai para o navegador) e guarda o que volta:
// a conversa transcrita, as métricas e a gravação. A condução da entrevista está nas instruções da sessão.
// Quando a conversa termina, o Claude lê a conversa inteira e escreve a descrição, a ficha e as pendências.

const MODELO_VOZ = process.env.INCFLOW_MODELO_VOZ || 'gpt-live-1.2'; // US$ 0,05 por minuto de sessão de áudio (decisões 170 e 285)
const VOZ = process.env.INCFLOW_VOZ_ENTREVISTA || 'bossa'; // vozes em português do Brasil: bossa e tempo
// O ritmo da conversa (decisões 287 e 289), escolhido no convite e antes de ligar, vai como `speech_eagerness`. Só o
// GPT-Live 1.2 em diante aceita o campo; "medium" é o padrão da OpenAI e não é enviado.
const MODELO_ACEITA_PRESSA = !/^gpt-live-1(\.[01])?$/.test(MODELO_VOZ);
const MODELO_ANALISE = process.env.INCFLOW_MODELO_ANALISE || 'claude-opus-5-6'; // a análise no fim da conversa (decisões 164 e 283)
const MODELO_SUPERVISOR = process.env.INCFLOW_MODELO_SUPERVISOR || 'claude-opus-5-6'; // a conferência antes do resumo final (decisões 168 e 283)
const MODELO_CONSULTA = process.env.INCFLOW_MODELO_CONSULTA || 'claude-sonnet-5-6'; // as consultas no meio da conversa (decisões 59 e 283)
const URL_SESSOES = process.env.INCFLOW_LIVE_URL || 'https://api.openai.com/v1/live/sessions';
/** A expressão da despedida: quando a IA a diz (e termina de falar), o app encerra a entrevista sozinho. */
export const FRASE_FINAL = 'Vamos concluir por aqui';
/** A expressão de pausa: a IA a diz quando a pessoa precisa sair; o app desliga a sessão e a entrevista fica aberta para continuar. */
export const FRASE_PAUSA = 'A gente continua depois';
// Quem é a entrevistadora (fase de teste, decisões 45 e 48): nome e com quem trabalha, ditos na abertura.
const NOME_IA = 'Maia';
const COM_QUEM = 'com o Rafael Brasil, na área de processos da Ínqui';
// A empresa se escreve INC e se fala "Ínqui". O modelo de voz fala do jeito que lê: nas instruções e no
// histórico, o nome vai escrito como se fala (com "INC" escrito, ela soletrava ou lia em inglês).
export const comoSeFala = (s: string) => s.replace(/\bINC\b/g, 'Ínqui');

export type Linha = {
  finalidade?: Finalidade; // para que serve a entrevista (decisão 89); sem a coluna no banco, é 'processo'
  id: string; processo_id: string | null; tema: string; contexto: string; motor: string; status: StatusEntrevista;
  turnos: Turno[]; sessoes: string[]; metricas: Metricas;
  resultado: ResultadoEntrevista | null; erro: string | null; audio_caminho: string | null;
  entrevistado_id: string | null; // a pessoa convidada (sem convite, em desenvolvimento: quem abriu a primeira sessão)
  convidado_por: string | null; convidado_em: string | null; nota_convite: string; convite_enviado_em: string | null; iniciada_em: string | null; em_ligacao_ate: string | null;
  complemento: Complemento | null; // voltar para fechar pontos em aberto (decisão 56)
  arquivado_em: string | null; arquivado_por: string | null; // fora do fluxo do processo, guardada em Arquivadas (decisão 72)
  criado_em: string; encerrado_em: string | null; atualizado_em: string;
};
const CAMPOS = 'id, processo_id, tema, contexto, motor, status, turnos, sessoes, metricas, resultado, erro, audio_caminho, entrevistado_id, convidado_por, convidado_em, nota_convite, convite_enviado_em, iniciada_em, em_ligacao_ate, complemento, arquivado_em, arquivado_por, criado_em, encerrado_em, atualizado_em';
/** Os campos de uma consulta, com a finalidade quando o banco já tem a coluna (migração 0024). */
const comFinalidade = async (campos: string) => ((await bancoTemRegras()) ? `${campos}, finalidade` : campos);
const finalidadeDe = (l: { finalidade?: unknown }): Finalidade => (l.finalidade === 'regras' ? 'regras' : 'processo');
/** O complemento ainda por fazer (escolhido e não concluído). */
const complementoAberto = (l: Pick<Linha, 'complemento'>) => (l.complemento && !l.complemento.concluido_em ? l.complemento : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const agora = () => new Date().toISOString();

async function carregar(id: string): Promise<Linha> {
  if (!UUID.test(id)) throw new ErroApi(404, 'Entrevista não encontrada');
  const { data, error } = await supabase().from('entrevistas').select(await comFinalidade(CAMPOS)).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Entrevista não encontrada');
  const linha = data as unknown as Linha;
  return { ...linha, finalidade: finalidadeDe(linha) };
}

async function salvar(id: string, dados: Partial<Linha>) {
  const { error } = await supabase().from('entrevistas').update({ ...dados, atualizado_em: agora() }).eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (error) throw error;
}

// --- Convites (decisões 53 e 289): a entrevista nasce dentro do processo, e cada convite é para uma pessoa ---

export const ConviteSchema = z.object({
  pessoas: z.array(z.string().regex(UUID, 'Pessoa inválida.')).min(1, 'Escolha uma pessoa.').max(1, 'Convide uma pessoa por vez.'),
  ritmo: z.enum(IDS_DOS_RITMOS).optional(), // o ritmo da conversa (decisão 289): a pessoa pode trocar antes de ligar
  nota: z.string().trim().max(500, 'A nota pode ter até 500 caracteres.').optional(),
  finalidade: z.enum(['processo', 'regras']).optional(), // sem o campo, mapeamento de processo
  // Perguntas extras marcadas por quem convida (decisões 218 e 288): valem as da lista da finalidade do convite.
  perguntas: z.array(z.enum(IDS_DAS_PERGUNTAS_EXTRAS)).max(IDS_DAS_PERGUNTAS_EXTRAS.length).optional(),
});
export const IniciarSchema = z.object({ finalidade: z.enum(['processo', 'regras']).optional() });
const MSG_SEM_REGRAS = 'A entrevista de regras de negócio ainda não está ligada neste ambiente (falta aplicar a migração 0024 no banco).';

type ProcessoDoConvite = { id: string; nome: string; descricao: string | null; arquivado_em: string | null; area: { id: string; nome: string; organizacao: { id: string; nome: string } | null } | null };
const CAMPOS_PROCESSO = 'id, nome, descricao, arquivado_em, area:areas(id, nome, organizacao:organizacoes(id, nome))';

async function processoDoConvite(id: string) {
  if (!UUID.test(id)) throw new ErroApi(404, 'Processo não encontrado');
  const { data, error } = await supabase().from('processos').select(CAMPOS_PROCESSO).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Processo não encontrado');
  return data as unknown as ProcessoDoConvite;
}

/**
 * O contexto que a Maia lê antes de falar: organização e área, a descrição do processo e as observações de quem
 * convidou. As observações ficam guardadas com o rótulo "Pedido de quem convidou", o mesmo das entrevistas antigas.
 */
export function contextoDoConvite(p: ProcessoDoConvite, nota: string, perguntas: readonly string[] = [], finalidade: Finalidade = 'processo') {
  const partes: string[] = [];
  const onde = [p.area?.organizacao?.nome, p.area?.nome].filter(Boolean).join(', área ');
  if (onde) partes.push(`Organização e área: ${onde}.`);
  const descricao = textoPuro(p.descricao ?? '').replace(/\s+/g, ' ').trim();
  if (descricao) partes.push(`Descrição do processo no cadastro: ${descricao.slice(0, 1500)}`);
  // As perguntas extras (decisão 218) vão antes do pedido, que é o último por poder ter mais de uma linha.
  const extras = linhaDasPerguntasExtras(perguntas, finalidade);
  if (extras) partes.push(extras);
  if (nota.trim()) partes.push(`Pedido de quem convidou: ${nota.trim()}`);
  return partes.join('\n');
}

/** As partes do contexto montado por `contextoDoConvite`: onde fica o processo, a descrição do cadastro e as observações de quem convidou (`pedido`). */
export function partesDoContexto(contexto: string) {
  const pedido = /(?:^|\n)Pedido de quem convidou: ([\s\S]*)$/.exec(contexto);
  const semPedido = semPerguntasExtras(pedido ? contexto.slice(0, pedido.index) : contexto);
  const descricao = /(?:^|\n)Descrição do processo no cadastro: ([\s\S]*)$/.exec(semPedido);
  const resto = (descricao ? semPedido.slice(0, descricao.index) : semPedido).trim();
  const onde = /^Organização e área: /.test(resto) ? resto.replace(/^Organização e área: /, '') : '';
  // Contexto antigo ou escrito de outro jeito: vai inteiro, como informação geral.
  return { onde, outro: onde ? '' : resto, descricao: descricao?.[1].trim() ?? '', pedido: pedido?.[1].trim() ?? '' };
}

/**
 * O que a Maia já sabe antes de começar, e como usar (decisões 109 e 110): as observações de quem convidou são
 * direcionadores (pontos que a conversa não pode deixar de abordar e validar), não o assunto inteiro, e a descrição
 * do cadastro serve para perguntar com precisão, sem valer como fato dito pela pessoa.
 */
function contextoParaAMaia(contexto: string, finalidade: Finalidade, complemento = false) {
  if (!contexto.trim()) return '';
  const c = partesDoContexto(comoSeFala(contexto));
  const regras = finalidade === 'regras';
  const linhas = [
    c.onde && `Onde fica o processo: ${c.onde}`,
    c.outro && `Contexto dado por quem abriu a entrevista: ${c.outro}`,
    c.descricao && `O que a empresa já escreveu sobre o processo (descrição do cadastro): ${c.descricao}`,
    c.pedido && (complemento
      ? `Observações de quem convidou a pessoa, escritas no convite (nesta volta, o assunto são só os pontos escolhidos): "${c.pedido}"`
      : `Observações de quem convidou a pessoa (pontos para abordar e validar nesta conversa): "${c.pedido}"`),
  ].filter(Boolean);
  const uso = [
    c.pedido && !complemento && (regras
      ? '- As observações de quem convidou são direcionadores da conversa, não o assunto inteiro: são pontos que você não pode deixar de abordar e validar. Não abra a conversa por eles nem fique só neles: o assunto são as regras do processo inteiro. Traga cada ponto quando o assunto dele aparecer; o que não tiver aparecido, traga depois de percorrer os assuntos que a pessoa citou (veja "As observações de quem convidou", em "Como conduzir"). Isso vale também para o ponto que não é sobre regra (o que poderia ser automatizado, uma dificuldade, um número): o assunto dele não vai aparecer sozinho numa conversa de regras, então pergunte mesmo assim, antes do repasse; a resposta fica registrada à parte, não como regra. Se a observação citar um caso específico (um cliente, um contrato, um pedido), o caso serve para chegar às regras gerais: não é ele que você está avaliando.'
      : '- As observações de quem convidou são direcionadores da conversa, não o assunto inteiro: são pontos que você não pode deixar de cobrir e confirmar. Traga cada um quando o processo chegar nessa parte ou, se não chegar, antes do resumo final. O assunto continua sendo o processo de ponta a ponta. Se a observação citar um caso específico, use-o como exemplo e pergunte como é nos outros casos.'),
    c.descricao && (regras
      ? '- Use a descrição para perguntar com precisão: cite as partes do processo pelo nome com que aparecem nela e pergunte que regra vale em cada parte importante. Não pergunte o que ela já responde. Ela não é regra: regra é só o que a pessoa disser ou confirmar.'
      : '- Use a descrição para perguntar com precisão: cite as partes do processo pelo nome com que aparecem nela e confirme se ainda é assim, em vez de perguntar do zero. Ela não é fato relatado: vale o que a pessoa disser.'),
  ].filter(Boolean);
  return `${linhas.join('\n')}\n${uso.length ? `Como usar o que você já sabe:\n${uso.join('\n')}\n` : ''}`;
}

const linkDaEntrevista = (origem: string, id: string) => `${origem.replace(/\/$/, '')}/app/entrevistas/${id}`;

/** Manda o e-mail do convite. Se o carteiro falhar, o convite fica sem `convite_enviado_em` (dá para reenviar). */
async function enviarConvite(linha: Pick<Linha, 'id' | 'tema' | 'nota_convite' | 'finalidade'>, pessoa: { nome: string; email: string }, convidadoPor: string, origem: string) {
  try {
    await enviarEmail({ tipo: 'convite', email: pessoa.email, nome: pessoa.nome, processo: linha.tema, convidado_por: convidadoPor, link: linkDaEntrevista(origem, linha.id), nota: linha.nota_convite, finalidade: finalidadeDe(linha) });
    await salvar(linha.id, { convite_enviado_em: agora() });
    return true;
  } catch (e) {
    console.error(`[convite] e-mail para ${pessoa.email} não enviado: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

const NOME_EQUIPE = 'A equipe de processos';
/** Durante a ligação o navegador salva a conversa a cada 15 s: atualizada há menos que isto, a pessoa está falando com a Maia. */
// A pessoa está na ligação com a Maia (decisão 69): o navegador dela renova o prazo a cada 15 s; três pulsos
// perdidos e a entrevista deixa de contar como "em ligação".
const EM_LIGACAO_MS = 45_000;
const prazoDaLigacao = () => new Date(Date.now() + EM_LIGACAO_MS).toISOString();
export const emLigacao = (l: { status: string; em_ligacao_ate?: string | null }) =>
  l.status === 'em_andamento' && !!l.em_ligacao_ate && new Date(l.em_ligacao_ate).getTime() > Date.now();
const MSG_EM_LIGACAO = 'A pessoa está conversando com a Maia agora. A entrevista fica disponível quando a ligação terminar.';

/**
 * Convida uma pessoa para uma entrevista sobre um processo, com o tema e o contexto montados do próprio processo
 * e o ritmo da conversa escolhido por quem convida. Quem convida é gestor ou administrador (a rota confere). Quem já
 * tem uma entrevista aberta neste processo não recebe outra. O e-mail sai pelo carteiro.
 */
export async function convidar(processoId: string, d: z.infer<typeof ConviteSchema>, quem: Pessoa | null, origem: string) {
  const processo = await processoDoConvite(processoId);
  if (processo.arquivado_em) throw new ErroApi(409, 'Este processo está arquivado.');
  const db = supabase();
  const finalidade: Finalidade = d.finalidade ?? 'processo';
  const temFinalidade = await bancoTemRegras();
  if (finalidade === 'regras' && !temFinalidade) throw new ErroApi(503, MSG_SEM_REGRAS, 'sem_regras');
  const ids = [...new Set(d.pessoas)];
  const { data: ps, error } = await db.from('pessoas').select('id, nome, email').in('id', ids);
  if (error) throw error;
  const pessoas = (ps ?? []) as { id: string; nome: string; email: string }[];
  if (pessoas.length !== ids.length) throw new ErroApi(404, 'Alguma das pessoas escolhidas não está mais cadastrada.');
  // Uma entrevista aberta por pessoa em cada processo e em cada finalidade (decisão 89).
  let consultaAbertas = db.from('entrevistas').select('id, entrevistado_id').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processo.id).in('status', ['convidada', 'em_andamento']).is('arquivado_em', null).in('entrevistado_id', ids);
  if (temFinalidade) consultaAbertas = consultaAbertas.eq('finalidade', finalidade);
  const { data: abertas, error: e2 } = await consultaAbertas;
  if (e2) throw e2;
  const jaTem = new Set(((abertas ?? []) as { entrevistado_id: string }[]).map((x) => x.entrevistado_id));
  const nota = (d.nota ?? '').trim();
  const contexto = contextoDoConvite(processo, nota, d.perguntas ?? [], finalidade);
  const convidadoPor = quem?.nome ?? NOME_EQUIPE;
  // Sem o carteiro dos convites em produção, os convites nascem sem e-mail (a tela avisa; dá para reenviar depois).
  const carteiro = carteiroConfigurado() || !emProducao();
  const criadas: { id: string; pessoa: string; email_enviado: boolean }[] = [];
  const repetidas: string[] = [];
  for (const pessoa of pessoas) {
    if (jaTem.has(pessoa.id)) { repetidas.push(pessoa.nome); continue; }
    const { data, error: e3 } = await db.from('entrevistas')
      .insert({ tenant_id: TENANT_PADRAO, processo_id: processo.id, tema: processo.nome, contexto, motor: 'gpt-live', status: 'convidada', turnos: [], cobertos: [], anotacoes: [], sessoes: [], metricas: d.ritmo ? { ritmo: d.ritmo } : {}, entrevistado_id: pessoa.id, convidado_por: quem?.id ?? null, convidado_em: agora(), nota_convite: nota, ...(temFinalidade ? { finalidade } : {}) })
      .select('id').single();
    if (e3) throw e3;
    const id = (data as { id: string }).id;
    const email_enviado = carteiro ? await enviarConvite({ id, tema: processo.nome, nota_convite: nota, finalidade }, pessoa, convidadoPor, origem) : false;
    criadas.push({ id, pessoa: pessoa.nome, email_enviado });
  }
  return { criadas, repetidas, carteiro_configurado: carteiro };
}

// --- Entrevista imediata (decisão 74): quem conhece o processo abre a sua entrevista na hora, sem convite ---

/**
 * Quem pode abrir a própria entrevista sem convite nem e-mail. Por enquanto, só administradores: para liberar a
 * outros perfis, é só mudar aqui (e em `podeIniciarSemConvite`, no navegador). Sem login (desenvolvimento), liberado.
 */
export const podeIniciarSemConvite = (p: Pessoa | null | undefined) => !p || p.nivel === 'admin';

/**
 * Abre na hora a entrevista da própria pessoa sobre o processo: nasce sem convite (`convidado_em` vazio), sem
 * e-mail, e ela já pode ligar para a Maia. Se a pessoa já tem uma entrevista aberta neste processo, devolve essa
 * (uma aberta por pessoa em cada processo), em vez de criar outra.
 */
export async function iniciarAgora(processoId: string, quem: Pessoa | null, finalidade: Finalidade = 'processo') {
  if (!podeIniciarSemConvite(quem)) throw new ErroApi(403, 'Só administradores iniciam uma entrevista sem convite. Peça um convite a um gestor ou administrador.');
  const processo = await processoDoConvite(processoId);
  if (processo.arquivado_em) throw new ErroApi(409, 'Este processo está arquivado.');
  const db = supabase();
  const temFinalidade = await bancoTemRegras();
  if (finalidade === 'regras' && !temFinalidade) throw new ErroApi(503, MSG_SEM_REGRAS, 'sem_regras');
  if (quem) {
    let jaAberta = db.from('entrevistas').select('id').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processo.id).eq('entrevistado_id', quem.id)
      .in('status', ['convidada', 'em_andamento']).is('arquivado_em', null);
    if (temFinalidade) jaAberta = jaAberta.eq('finalidade', finalidade);
    const { data, error } = await jaAberta.order('criado_em', { ascending: false }).limit(1);
    if (error) throw error;
    const aberta = ((data ?? []) as { id: string }[])[0];
    if (aberta) return { id: aberta.id, nova: false };
  }
  const { data, error } = await db.from('entrevistas')
    .insert({ tenant_id: TENANT_PADRAO, processo_id: processo.id, tema: processo.nome, contexto: contextoDoConvite(processo, ''), motor: 'gpt-live', status: 'convidada', turnos: [], cobertos: [], anotacoes: [], sessoes: [], metricas: {}, entrevistado_id: quem?.id ?? null, convidado_por: null, convidado_em: null, nota_convite: '', ...(temFinalidade ? { finalidade } : {}) })
    .select('id').single();
  if (error) throw error;
  return { id: (data as { id: string }).id, nova: true };
}

/** Manda o e-mail do convite de novo (só enquanto a pessoa não começou). */
export async function reenviarConvite(id: string, quem: Pessoa | null, origem: string) {
  const linha = await carregar(id);
  if (linha.status !== 'convidada') throw new ErroApi(409, 'Esta entrevista já começou.');
  if (!linha.convidado_em) throw new ErroApi(409, 'Esta entrevista foi aberta sem convite: não há e-mail para reenviar.');
  if (emProducao() && !carteiroConfigurado()) throw new ErroApi(503, 'O envio de convites por e-mail ainda não está configurado (SMTP_USUARIO e SMTP_SENHA).');
  const { data, error } = await supabase().from('pessoas').select('id, nome, email').eq('id', linha.entrevistado_id ?? '').maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'A pessoa convidada não está mais cadastrada.');
  const convidadoPor = (await nomesDasPessoas([linha.convidado_por])).get(linha.convidado_por ?? '') ?? quem?.nome ?? NOME_EQUIPE;
  if (!(await enviarConvite(linha, data as { nome: string; email: string }, convidadoPor, origem))) throw new ErroApi(502, 'O e-mail não pôde ser enviado. Tente de novo em instantes.');
  return { ok: true };
}

// --- Arquivar (decisão 72): ativa → arquivada → excluída. Arquivar e restaurar: gestores e administradores ---

const MSG_ARQUIVADA = 'Esta entrevista está arquivada. Restaure a entrevista para voltar a usar.';
/** A entrevista arquivada está fora do fluxo: não continua, não ganha complemento e não tem o resultado refeito. */
function exigirAtiva(linha: Pick<Linha, 'arquivado_em'>) {
  if (linha.arquivado_em) throw new ErroApi(409, MSG_ARQUIVADA, 'arquivada');
}

/**
 * Arquiva a entrevista: ela sai da lista do processo e do fluxograma, e não pode
 * ser continuada. Nada é apagado. Convite que não começou não se arquiva (cancela-se); durante a ligação ou com o
 * resultado sendo gerado, espera.
 */
export async function arquivar(id: string, quem?: Pessoa | null) {
  const linha = await carregar(id);
  if (linha.arquivado_em) return { ok: true as const };
  if (linha.status === 'convidada') throw new ErroApi(409, 'O convite ainda não começou: cancele o convite em vez de arquivar.');
  if (emLigacao(linha)) throw new ErroApi(409, MSG_EM_LIGACAO, 'em_ligacao');
  if (linha.status === 'processando' && Date.now() - new Date(linha.atualizado_em).getTime() < 3 * 60_000) throw new ErroApi(409, 'O resultado desta entrevista está sendo gerado. Tente de novo em alguns minutos.', 'processando');
  await salvar(id, { arquivado_em: agora(), arquivado_por: quem?.id ?? null, em_ligacao_ate: null });
  return { ok: true as const };
}

/** Devolve a entrevista arquivada à lista de ativas do processo. */
export async function restaurar(id: string) {
  const linha = await carregar(id);
  if (!linha.arquivado_em) return { ok: true as const };
  // Uma entrevista aberta por pessoa em cada processo: se ela foi convidada de novo enquanto esta estava arquivada, não volta.
  if (linha.status === 'em_andamento' && linha.processo_id && linha.entrevistado_id) {
    const { data, error } = await supabase().from('entrevistas').select(await comFinalidade('id')).eq('tenant_id', TENANT_PADRAO).eq('processo_id', linha.processo_id)
      .eq('entrevistado_id', linha.entrevistado_id).in('status', ['convidada', 'em_andamento']).is('arquivado_em', null).neq('id', id).limit(20);
    if (error) throw error;
    if (((data ?? []) as unknown as { finalidade?: unknown }[]).some((x) => finalidadeDe(x) === finalidadeDe(linha))) throw new ErroApi(409, 'Esta pessoa já tem outra entrevista aberta neste processo. Conclua ou cancele a outra antes de restaurar esta.', 'outra_aberta');
  }
  await salvar(id, { arquivado_em: null, arquivado_por: null });
  return { ok: true as const };
}

// --- Acesso (decisão 49): só a pessoa convidada conversa com a Maia; gestores e administradores gerem ---

/** Sem login (desenvolvimento), tudo liberado. */
export const ehGestor = (p: Pessoa | null | undefined) => !p || p.nivel !== 'comum';

/** Só a pessoa convidada liga, fala, consulta e grava nesta entrevista. */
export function exigirEntrevistado(linha: Pick<Linha, 'entrevistado_id'>, pessoa: Pessoa | null | undefined) {
  if (!pessoa) return;
  if (linha.entrevistado_id && linha.entrevistado_id !== pessoa.id) throw new ErroApi(403, 'Esta entrevista é de outra pessoa: só quem foi convidado conversa com a Maia.', 'outra_pessoa');
}

// --- Corrigir uma etapa da ficha (decisão 165) ---

const lista = z.array(z.string().trim().min(1).max(300)).max(15, 'Até 15 itens por lista.');
export const CorrecaoDaEtapaSchema = z.object({
  indice: z.number().int().min(0).max(99),
  nome_atual: z.string().max(300), // a etapa que a tela mostrava: se a ficha mudou nesse meio-tempo, a correção é recusada
  etapa: z.object({
    nome: z.string().trim().min(2, 'Dê um nome à etapa.').max(200),
    responsavel: z.string().trim().max(120),
    descricao: z.string().trim().max(1500),
    ferramentas: lista, entradas: lista, saidas: lista, regras: lista, excecoes: lista,
  }),
});

/**
 * Corrige uma etapa da ficha gerada pela Maia: a pessoa entrevistada ou um gestor ou administrador. Só a etapa muda;
 * a descrição do processo fica como está. A etapa guarda quem corrigiu e quando, e a correção vale sobre a conversa
 * no fluxograma e quando o resultado for refeito (a pessoa voltando para completar).
 */
export async function corrigirEtapa(id: string, c: z.infer<typeof CorrecaoDaEtapaSchema>, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  if (!ehGestor(pessoa) && linha.entrevistado_id && linha.entrevistado_id !== pessoa?.id) throw new ErroApi(403, 'Só a pessoa entrevistada, gestores e administradores corrigem a ficha.', 'outra_pessoa');
  if (finalidadeDe(linha) === 'regras') throw new ErroApi(409, 'A conversa de regras de negócio não tem etapas: corrija as regras na aba do processo.');
  if (linha.status !== 'concluida' || !linha.resultado) throw new ErroApi(409, 'A ficha só pode ser corrigida depois que o resultado estiver pronto.');
  const etapas = linha.resultado.ficha.etapas;
  const atual = etapas[c.indice];
  if (!atual || atual.nome !== c.nome_atual) throw new ErroApi(409, 'A ficha mudou desde que você abriu a página. Atualize a página e corrija de novo.', 'ficha_mudou');
  const marca = { por: pessoa?.nome ?? null, por_id: pessoa?.id ?? null, em: agora() };
  // A janela de correção não mostra onde a etapa acontece (decisão 308): o que a ficha tinha continua.
  const corrigida = { ...c.etapa, ...(atual.onde ? { onde: atual.onde } : {}), corrigida: marca, confirmada: marca }; // quem corrige já confirma (decisão 166)
  const resultado: ResultadoEntrevista = { ...linha.resultado, ficha: { ...linha.resultado.ficha, etapas: etapas.map((e, i) => (i === c.indice ? corrigida : e)) } };
  await salvar(id, { resultado });
  return { resultado };
}

// --- Incluir uma etapa que faltou na conversa (decisão 279) ---

export const InclusaoDaEtapaSchema = z.object({
  depois_de: z.number().int().min(-1).max(99), // o índice da etapa que vem antes; -1: no início
  total: z.number().int().min(0).max(100), // quantas etapas a tela mostrava: se a ficha mudou nesse meio-tempo, o pedido é recusado
  etapa: z.object({
    nome: z.string().trim().min(2, 'Dê um nome à etapa.').max(200),
    descricao: z.string().trim().max(1500),
    excecoes: lista,
  }),
});
type Inclusao = z.infer<typeof InclusaoDaEtapaSchema>;

/** Quem pode mexer na ficha e em que momento: as mesmas regras de corrigir e confirmar. Devolve a linha e as etapas. */
async function fichaParaIncluir(id: string, c: Inclusao, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  if (!ehGestor(pessoa) && linha.entrevistado_id && linha.entrevistado_id !== pessoa?.id) throw new ErroApi(403, 'Só a pessoa entrevistada, gestores e administradores incluem etapas na ficha.', 'outra_pessoa');
  if (finalidadeDe(linha) === 'regras') throw new ErroApi(409, 'A conversa de regras de negócio não tem etapas.');
  if (linha.status !== 'concluida' || !linha.resultado) throw new ErroApi(409, 'A etapa só pode ser incluída depois que o resultado estiver pronto.');
  const etapas = linha.resultado.ficha.etapas;
  if (etapas.length !== c.total || c.depois_de >= etapas.length) throw new ErroApi(409, 'A ficha mudou desde que você abriu a página. Atualize a página e inclua a etapa de novo.', 'ficha_mudou');
  if (etapas.length >= 60) throw new ErroApi(409, 'A ficha já tem etapas demais.');
  if (etapas.some((e) => mesmoNome(e.nome, c.etapa.nome))) throw new ErroApi(409, 'Já existe uma etapa com esse nome na ficha.', 'nome_repetido');
  return { linha, resultado: linha.resultado, etapas };
}

const ConferenciaDaEtapaSchema = z.object({
  avisos: z.array(z.string().describe('Um aviso curto: o problema e uma única sugestão, em até 25 palavras')).describe('Vazio quando a etapa nova faz sentido como está. No máximo dois'),
});
const SCHEMA_CONFERENCIA_DA_ETAPA = {
  nome: 'conferencia_da_etapa',
  definicao: {
    type: 'object',
    properties: { avisos: { type: 'array', items: { type: 'string' }, description: 'Vazio quando a etapa nova faz sentido como está. No máximo dois avisos, cada um com o problema e uma única sugestão, em até 25 palavras.' } },
    required: ['avisos'],
    additionalProperties: false,
  },
};
const SISTEMA_CONFERENCIA_DA_ETAPA = `Você ajuda a manter a lista de etapas de um processo de trabalho, levantada numa entrevista. Uma pessoa que conhece o processo quer incluir uma etapa que faltou. Ela conhece o processo melhor que você: seu papel é só avisar quando algo parece claramente fora do lugar, nunca impedir. Você não conhece a empresa nem o ramo dela, e o processo pode ser de qualquer área.

Avise só nestes casos:
- A etapa nova repete, ou quase repete, uma etapa que já existe.
- A posição escolhida não combina com as etapas vizinhas: a etapa nova depende de algo que só acontece depois, ou uma etapa anterior depende dela.
- O que foi escrito não é uma etapa, e sim o modo de executar outra etapa (um clique, um detalhe de sistema), uma regra, uma exceção ou uma observação.
- O nome não diz o que fica pronto (verbos vagos como "fazer", "gerenciar", "processar").

Como escrever cada aviso, em português do Brasil:
- No máximo 25 palavras, em uma ou duas frases curtas e diretas.
- Primeiro o problema, depois uma única sugestão concreta. Escolha a sugestão mais provável e fique só com ela.
- Chame a etapa que a pessoa está incluindo de "a etapa nova" e as outras pelo número, como "a etapa 4".
- Não use "talvez", "pode ser que", "ou", parênteses nem hipóteses alternativas.
- Para sugerir outra posição, diga "antes da etapa N" ou "depois da etapa N".

Exemplos do formato (não do conteúdo):
- "A etapa nova usa o que fica pronto na etapa 5. Coloque-a depois da etapa 5."
- "A etapa nova repete a etapa 3. Confira se não é a mesma."
- "Isso parece um detalhe de como fazer a etapa 2, e não uma etapa à parte."

No máximo dois avisos. Se a etapa faz sentido como está, devolva a lista vazia. Se você não tem uma sugestão clara, não avise. Não reescreva a etapa, não elogie e não comente o resto do processo.`;

/**
 * A Maia confere a etapa antes de ela entrar (decisões 279, 280 e 284): avisa, não barra. Quem confere primeiro é o
 * Claude Sonnet; se ele não responder, o GPT-6 Luna (com as reservas da Groq). Sem a IA no ar, a inclusão segue sem
 * conferência. Os tempos somados cabem no maxDuration (60 s) da rota: 20 s do Sonnet e até três modelos de 12 s.
 */
export async function conferirInclusaoDaEtapa(id: string, c: Inclusao, pessoa?: Pessoa | null) {
  const { linha, resultado, etapas } = await fichaParaIncluir(id, c, pessoa);
  const f = resultado.ficha;
  const pedido = [
    `<processo>\nTema: ${linha.tema}\n${f.objetivo ? `Objetivo: ${f.objetivo}\n` : ''}${f.gatilho ? `Começa quando: ${f.gatilho}\n` : ''}${f.resultado ? `Termina com: ${f.resultado}\n` : ''}</processo>`,
    `<etapas_atuais>\n${etapas.map((e, i) => `${i + 1}. ${e.nome}${e.descricao ? `: ${e.descricao}` : ''}`).join('\n') || '(nenhuma)'}\n</etapas_atuais>`,
    `<etapa_nova>\nPosição: ${c.depois_de < 0 ? 'no início, antes da etapa 1' : c.depois_de === etapas.length - 1 ? `no fim, depois da etapa ${c.depois_de + 1}` : `entre a etapa ${c.depois_de + 1} e a etapa ${c.depois_de + 2}`}\nNome: ${c.etapa.nome}\n${c.etapa.descricao ? `Descrição: ${c.etapa.descricao}\n` : ''}${c.etapa.excecoes.length ? `Exceções: ${c.etapa.excecoes.join('; ')}\n` : ''}</etapa_nova>`,
  ].join('\n\n');
  const limpar = (avisos: string[]) => avisos.map((a) => a.trim().slice(0, 300)).filter(Boolean).slice(0, 2);
  const registrar = (g: { provedor: string; modelo: string; custo_usd: number; entrada_tokens: number; saida_tokens: number }) =>
    registrarUso({ recurso: 'outros', processo_id: linha.processo_id, ...g, pessoa_id: pessoa?.id ?? null });
  let uso: UsoIa | null = null;
  // O custo entra mesmo quando a resposta não serve: ela também é cobrada.
  const registrarClaude = async () => {
    const u = uso as UsoIa | null;
    if (u) await registrar({ provedor: 'Anthropic', modelo: u.modelo, custo_usd: custoAnalise(u), entrada_tokens: u.entrada + u.cache_leitura + u.cache_escrita, saida_tokens: u.saida });
  };
  try {
    const r = await chamarEstruturado(ConferenciaDaEtapaSchema, SISTEMA_CONFERENCIA_DA_ETAPA, pedido, { modelo: MODELO_CONSULTA, maxTokens: 4000, pensar: false, esforco: 'low', limiteMs: 20_000, aoUsar: (u) => { uso = u; } });
    await registrarClaude();
    return { conferida: true, avisos: limpar(r.avisos) };
  } catch (e) {
    console.warn('entrevistas: o Claude não conferiu a etapa nova; tentando o GPT:', e instanceof Error ? e.message : e);
    await registrarClaude();
  }
  try {
    const { resultado: r } = await completarJson(
      { prompt: `${SISTEMA_CONFERENCIA_DA_ETAPA}\n\n${pedido}`, schema: SCHEMA_CONFERENCIA_DA_ETAPA, esforco: 'medium', maxTokens: 4000, temperatura: 0.2, limiteMs: 12_000 },
      (bruto) => ConferenciaDaEtapaSchema.parse(bruto),
      registrar,
    );
    return { conferida: true, avisos: limpar(r.avisos) };
  } catch (e) {
    console.warn('entrevistas: a conferência da etapa nova falhou:', e instanceof Error ? e.message : e);
    return { conferida: false, avisos: [] as string[] };
  }
}

/**
 * Inclui na ficha uma etapa que faltou na conversa (decisão 279): quem pode corrigir pode incluir. A etapa entra na
 * posição escolhida, já confirmada, com quem incluiu e quando. A descrição do processo fica como está. A resposta diz
 * se o processo tem fluxograma, que passa a estar sem esta etapa até ser gerado de novo ou marcado como atualizado.
 */
export async function incluirEtapa(id: string, c: Inclusao, pessoa?: Pessoa | null) {
  const { linha, resultado: anterior, etapas } = await fichaParaIncluir(id, c, pessoa);
  const marca = { por: pessoa?.nome ?? null, por_id: pessoa?.id ?? null, em: agora() };
  const nova: Etapa = { nome: c.etapa.nome, responsavel: '', descricao: c.etapa.descricao, ferramentas: [], entradas: [], saidas: [], regras: [], excecoes: c.etapa.excecoes, incluida: marca, confirmada: marca };
  const resultado: ResultadoEntrevista = { ...anterior, ficha: { ...anterior.ficha, etapas: [...etapas.slice(0, c.depois_de + 1), nova, ...etapas.slice(c.depois_de + 1)] } };
  await salvar(id, { resultado });
  let tem_fluxograma = false;
  if (linha.processo_id) {
    const { data, error } = await supabase().from('fluxogramas').select('id').eq('tenant_id', TENANT_PADRAO).eq('processo_id', linha.processo_id).limit(1);
    if (error) console.warn('entrevistas: não deu para saber se o processo tem fluxograma:', error.message);
    tem_fluxograma = !!data?.length;
  }
  return { resultado, tem_fluxograma, processo_id: linha.processo_id ?? null };
}

/** As etapas incluídas à mão que o fluxograma do processo ainda não tem (decisão 279), nas conversas concluídas e não arquivadas. */
async function etapasNovasDoProcesso(processoId: string, ids?: string[]) {
  if (!UUID.test(processoId)) throw new ErroApi(404, 'Processo não encontrado');
  let q = supabase().from('entrevistas').select('id, resultado').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('status', 'concluida').is('arquivado_em', null);
  if (ids) q = q.in('id', ids);
  const { data, error } = await q.limit(500);
  if (error) throw error;
  return ((data ?? []) as { id: string; resultado: ResultadoEntrevista | null }[])
    .map((l) => ({ ...l, novas: (l.resultado?.ficha?.etapas ?? []).filter((e) => e.incluida && !e.incluida.no_fluxograma) }))
    .filter((l) => l.novas.length > 0);
}

/** Quantas etapas novas o fluxograma do processo não tem, e os nomes delas, para a etiqueta de aviso. */
export async function etapasForaDoFluxograma(processoId: string) {
  const nomes = (await etapasNovasDoProcesso(processoId)).flatMap((l) => l.novas.map((e) => e.nome));
  return { fora: nomes.length, etapas: nomes.slice(0, 20) };
}

/**
 * O fluxograma passa a contar com as etapas incluídas à mão: foi gerado de novo a partir das conversas (`ids`) ou a
 * pessoa marcou que ele já está atualizado (sem `ids`: todas as conversas do processo).
 */
export async function marcarEtapasNoFluxograma(processoId: string, ids?: string[]) {
  const em = agora();
  for (const l of await etapasNovasDoProcesso(processoId, ids)) {
    const r = l.resultado!;
    const resultado: ResultadoEntrevista = { ...r, ficha: { ...r.ficha, etapas: r.ficha.etapas.map((e) => (e.incluida && !e.incluida.no_fluxograma ? { ...e, incluida: { ...e.incluida, no_fluxograma: em } } : e)) } };
    await salvar(l.id, { resultado });
  }
  return etapasForaDoFluxograma(processoId);
}

export const ConfirmacaoDasEtapasSchema = z.union([
  z.object({ todas: z.literal(true), total: z.number().int().min(1).max(100) }),
  z.object({ indice: z.number().int().min(0).max(99), nome_atual: z.string().max(300) }),
]);

/**
 * Confirma uma etapa da ficha, ou todas as que faltam (decisão 166): quem pode corrigir pode confirmar. O fluxograma
 * só é gerado a partir da conversa quando todas as etapas estão confirmadas. A confirmação guarda quem e quando.
 */
export async function confirmarEtapas(id: string, c: z.infer<typeof ConfirmacaoDasEtapasSchema>, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  if (!ehGestor(pessoa) && linha.entrevistado_id && linha.entrevistado_id !== pessoa?.id) throw new ErroApi(403, 'Só a pessoa entrevistada, gestores e administradores confirmam as etapas.', 'outra_pessoa');
  if (finalidadeDe(linha) === 'regras') throw new ErroApi(409, 'A conversa de regras de negócio não tem etapas: confirme as regras na aba do processo.');
  if (linha.status !== 'concluida' || !linha.resultado) throw new ErroApi(409, 'As etapas só podem ser confirmadas depois que o resultado estiver pronto.');
  const etapas = linha.resultado.ficha.etapas;
  const mudou = new ErroApi(409, 'A ficha mudou desde que você abriu a página. Atualize a página e confira as etapas de novo.', 'ficha_mudou');
  if ('todas' in c ? etapas.length !== c.total : etapas[c.indice]?.nome !== c.nome_atual) throw mudou;
  const marca = { por: pessoa?.nome ?? null, por_id: pessoa?.id ?? null, em: agora() };
  const resultado: ResultadoEntrevista = { ...linha.resultado, ficha: { ...linha.resultado.ficha, etapas: etapas.map((e, i) => (e.confirmada || !('todas' in c || i === c.indice) ? e : { ...e, confirmada: marca })) } };
  await salvar(id, { resultado });
  return { resultado };
}

// --- Editar ou descartar uma dúvida que ficou em aberto (decisão 205) ---

export const DuvidaSchema = z.object({
  indice: z.number().int().min(0).max(99),
  texto_atual: z.string().max(1000), // a dúvida que a tela mostrava: se a lista mudou nesse meio-tempo, o pedido é recusado
  texto: z.string().trim().min(5, 'Escreva a dúvida.').max(500).optional(), // sem texto: a dúvida é descartada
});

/**
 * Reescreve ou descarta uma dúvida da Maia que ficou em aberto, sem voltar à ligação: a pessoa entrevistada, gestores
 * e administradores. Descartada, ela sai da lista e fica guardada com quem descartou e quando.
 */
export async function alterarDuvida(id: string, c: z.infer<typeof DuvidaSchema>, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  if (!ehGestor(pessoa) && linha.entrevistado_id && linha.entrevistado_id !== pessoa?.id) throw new ErroApi(403, 'Só a pessoa entrevistada, gestores e administradores mudam as dúvidas.', 'outra_pessoa');
  if (linha.status !== 'concluida' || !linha.resultado) throw new ErroApi(409, 'As dúvidas só podem ser alteradas com a entrevista concluída.');
  const pendencias = linha.resultado.pendencias ?? [];
  if (pendencias[c.indice] === undefined || pendencias[c.indice] !== c.texto_atual) throw new ErroApi(409, 'A lista de dúvidas mudou desde que você abriu a página. Atualize a página e tente de novo.', 'ficha_mudou');
  let resultado: ResultadoEntrevista;
  if (c.texto === undefined) {
    const descartada = { pergunta: c.texto_atual, por: pessoa?.nome ?? null, por_id: pessoa?.id ?? null, em: agora() };
    resultado = { ...linha.resultado, pendencias: pendencias.filter((_, i) => i !== c.indice), pendencias_descartadas: [...(linha.resultado.pendencias_descartadas ?? []), descartada].slice(-50) };
  } else {
    const texto = c.texto;
    if (pendencias.some((p, i) => i !== c.indice && mesmoNome(p, texto))) throw new ErroApi(409, 'Já existe uma dúvida igual a essa na lista.');
    resultado = { ...linha.resultado, pendencias: pendencias.map((p, i) => (i === c.indice ? texto : p)) };
  }
  await salvar(id, { resultado });
  return { resultado };
}

/** Quem executa e onde acontece a etapa da ficha (decisão 308), para o texto que vai às IAs. */
const quemEOnde = (e: Pick<Etapa, 'responsavel' | 'onde'>) => { const partes = [e.responsavel && `quem executa: ${e.responsavel}`, e.onde && `onde acontece: ${e.onde}`].filter(Boolean); return partes.length ? ` (${partes.join('; ')})` : ''; };

// `onde` (decisão 308) fica de fora desta comparação, de propósito: ele não aparece na ficha, e a análise refeita de uma
// conversa antiga não pode derrubar a confirmação de uma etapa só por passar a preenchê-lo.
/** O conteúdo da etapa, sem as marcas de correção e de confirmação: para saber se a análise refeita mudou a etapa. */
const conteudoDaEtapa = ({ corrigida: _c, confirmada: _k, incluida: _i, ...e }: Etapa) => JSON.stringify([e.nome, e.responsavel, e.descricao, e.ferramentas, e.entradas, e.saidas, e.regras, e.excecoes]);

/** As etapas corrigidas ou incluídas por pessoas (decisões 165 e 279), para a análise refeita mantê-las. */
const etapasCorrigidas = (r: ResultadoEntrevista | null | undefined) => (r?.ficha.etapas ?? []).filter((e) => e.corrigida || e.incluida);
const mesmoNome = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

// --- Voltar para fechar pontos em aberto (decisão 56) ---

export const RetomarSchema = z.object({ pendencias: z.array(z.string().trim().min(1).max(500)).min(1, 'Escolha ao menos um ponto.').max(20) });

/**
 * A entrevista concluída volta a "em andamento" para a pessoa responder os pontos escolhidos entre as pendências do
 * resultado. A pessoa entrevistada escolhe; gestores e administradores podem marcar para ela. Ao encerrar de novo,
 * o resultado é refeito com a conversa inteira.
 */
export async function retomar(id: string, d: z.infer<typeof RetomarSchema>, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  if (linha.status !== 'concluida' || !linha.resultado) throw new ErroApi(409, 'Só uma entrevista concluída, com resultado, pode ser completada.');
  if (!ehGestor(pessoa)) exigirEntrevistado(linha, pessoa);
  const abertas = new Set(linha.resultado.pendencias);
  const escolhidas = [...new Set(d.pendencias)].filter((p) => abertas.has(p));
  if (!escolhidas.length) throw new ErroApi(400, 'Escolha ao menos um ponto que ficou em aberto nesta entrevista.');
  const complemento: Complemento = { pendencias: escolhidas, escolhidas_em: agora(), escolhidas_por: pessoa?.id ?? null, a_partir_do_turno: linha.turnos.length };
  await salvar(id, { status: 'em_andamento', complemento });
  return { ok: true as const, pendencias: escolhidas.length };
}

/** Desiste do complemento antes de a conversa continuar: volta a concluída, com o resultado que já tinha. */
export async function desistirComplemento(id: string, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  const c = complementoAberto(linha);
  if (linha.status !== 'em_andamento' || !c) throw new ErroApi(409, 'Esta entrevista não está esperando um complemento.');
  if (!ehGestor(pessoa)) exigirEntrevistado(linha, pessoa);
  if (emLigacao(linha) && pessoa && linha.entrevistado_id !== pessoa.id) throw new ErroApi(409, MSG_EM_LIGACAO, 'em_ligacao');
  if (linha.turnos.length > c.a_partir_do_turno) throw new ErroApi(409, 'A conversa já continuou: encerre a entrevista para gerar o resultado novo.');
  await salvar(id, { status: 'concluida', complemento: null });
  return { ok: true as const };
}

// --- Listas ---

/** Os nomes das pessoas entrevistadas, por id. */
async function nomesDasPessoas(ids: (string | null | undefined)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const { data, error } = await supabase().from('pessoas').select('id, nome').in('id', unicos);
  if (error) throw error;
  return new Map(((data ?? []) as { id: string; nome: string }[]).map((p) => [p.id, p.nome]));
}

type ProcessoEmbutido = { id: string; nome: string } | null;

const perfilDe = (r: unknown): PerfilEntrevistado | null => {
  const e = (r as ResultadoEntrevista | null)?.entrevistado;
  const perfil = { area: e?.area?.trim() ?? '', funcao: e?.funcao?.trim() ?? '' };
  return perfil.area || perfil.funcao ? perfil : null;
};

/**
 * O que a pessoa já contou sobre si à Maia (área e o que faz; decisão 67), na conversa concluída mais recente:
 * a Maia não pergunta de novo e a análise aproveita.
 */
export async function perfilConhecido(entrevistadoId: string | null | undefined): Promise<PerfilEntrevistado | null> {
  if (!entrevistadoId) return null;
  // O que a própria pessoa escreveu em "Meu perfil" (decisão 84) vale mais que o que ela contou numa conversa antiga.
  const doCadastro = await perfilParaAMaia(entrevistadoId).catch(() => null);
  if (doCadastro) return doCadastro;
  const { data, error } = await supabase().from('entrevistas').select('resultado, encerrado_em').eq('tenant_id', TENANT_PADRAO).eq('entrevistado_id', entrevistadoId)
    .not('resultado', 'is', null).is('arquivado_em', null).order('encerrado_em', { ascending: false }).limit(10);
  if (error) return null;
  for (const l of data ?? []) { const p = perfilDe(l.resultado); if (p) return p; }
  return null;
}

/**
 * As entrevistas da tela "Conversas com a Maia" (decisão 60): quem é comum recebe só as suas; gestores e
 * administradores, todas. Cada uma vem com o processo (e a área dele) e as datas do convite e da conversa.
 * As arquivadas (decisão 72) vão só para gestores e administradores, com quando e por quem foram arquivadas.
 */
export async function listar(pessoa?: Pessoa | null) {
  let consulta = supabase().from('entrevistas').select(await comFinalidade('id, tema, status, turnos, metricas, entrevistado_id, convidado_por, convidado_em, convite_enviado_em, iniciada_em, em_ligacao_ate, complemento, arquivado_em, arquivado_por, criado_em, encerrado_em, processo:processos(id, nome, area:areas(id, nome))'))
    .eq('tenant_id', TENANT_PADRAO);
  if (!ehGestor(pessoa)) consulta = consulta.eq('entrevistado_id', pessoa!.id).is('arquivado_em', null);
  const { data, error } = await consulta.order('criado_em', { ascending: false });
  if (error) throw error;
  const linhas = (data ?? []) as unknown as Record<string, unknown>[];
  const nomes = await nomesDasPessoas(linhas.flatMap((l) => [l.entrevistado_id as string | null, l.convidado_por as string | null, l.arquivado_por as string | null]));
  return linhas.map(({ turnos, metricas, entrevistado_id, convidado_por, arquivado_por, processo, complemento, em_ligacao_ate, ...e }) => {
    const t = (turnos as Turno[] | null) ?? [];
    const m = (metricas as Metricas | null) ?? {};
    return {
      ...e, finalidade: finalidadeDe(e), em_ligacao: emLigacao({ status: e.status as string, em_ligacao_ate: em_ligacao_ate as string | null }), entrevistado_id: (entrevistado_id as string | null) ?? null, entrevistado: nomes.get(entrevistado_id as string) ?? null,
      convidado_por: nomes.get(convidado_por as string) ?? null, arquivado_por: nomes.get(arquivado_por as string) ?? null,
      processo: (processo as unknown as (ProcessoEmbutido & { area: { id: string; nome: string } | null })) ?? null,
      complemento_pendencias: complementoAberto({ complemento: (complemento as Complemento | null) ?? null })?.pendencias.length ?? null,
      falas: t.length, duracao_s: m.duracao_s ?? 0, custo_analise_usd: m.analise?.custo_usd ?? 0, custo_consultas_usd: (m.consultas ?? []).reduce((a, c) => a + (c.custo_usd || 0), 0),
    };
  });
}

/**
 * O material de uma ou mais conversas com a Maia para a IA desenhar o fluxograma do processo (decisões 63 e 68):
 * de cada conversa, tudo o que foi gerado: quem é a pessoa, a descrição do processo, a ficha inteira (etapas com
 * responsável, ferramentas, entradas, saídas, regras e exceções), as dificuldades, os pontos em aberto, as
 * perguntas para outra pessoa e a transcrição, com a marca de onde a pessoa voltou para completar. Só entram
 * conversas deste processo, e só as que têm falas. O mesmo material serve às etapas do processo (decisão 299), só que
 * nelas entram apenas as conversas de mapeamento: as regras vêm da lista de confirmadas do processo (decisão 318).
 */
export async function textoParaFluxograma(processoId: string, ids: string[], para: 'fluxograma' | 'etapas' = 'fluxograma') {
  const noDestino = para === 'fluxograma' ? 'no fluxograma' : 'nas etapas';
  const unicos = [...new Set(ids)];
  if (!UUID.test(processoId) || !unicos.length || unicos.some((id) => !UUID.test(id))) throw new ErroApi(404, 'Conversa não encontrada neste processo.');
  const db = supabase();
  const [proc, conv] = await Promise.all([
    db.from('processos').select('nome').eq('tenant_id', TENANT_PADRAO).eq('id', processoId).maybeSingle(),
    db.from('entrevistas').select(await comFinalidade('id, status, em_ligacao_ate, arquivado_em, turnos, resultado, complemento, entrevistado_id, iniciada_em, criado_em')).eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).in('id', unicos).order('criado_em'),
  ]);
  for (const r of [proc, conv]) if (r.error) throw r.error;
  if (!proc.data) throw new ErroApi(404, 'Processo não encontrado');
  const todas = (conv.data ?? []) as unknown as Record<string, unknown>[];
  if (todas.length !== unicos.length) throw new ErroApi(404, 'Conversa não encontrada neste processo.');
  const linhas = para === 'etapas' ? todas.filter((l) => finalidadeDe(l) !== 'regras') : todas;
  if (!linhas.length) throw new ErroApi(422, 'Marque pelo menos uma conversa de mapeamento do processo: é dela que saem as etapas.', 'so_regras');
  const nomes = await nomesDasPessoas(linhas.map((l) => l.entrevistado_id as string | null));
  const lista = (rotulo: string, itens: string[] | undefined) => (itens?.length ? `; ${rotulo}: ${itens.join(', ')}` : '');
  // As conversas de regras de negócio ajudam nas decisões, mas a sequência sai do mapeamento: sem ele não há o que desenhar.
  if (linhas.every((l) => finalidadeDe(l) === 'regras')) throw new ErroApi(422, 'Marque pelo menos uma conversa de mapeamento do processo: as conversas de regras de negócio ajudam nas decisões, mas não descrevem as etapas.', 'so_regras');
  const regrasPorConversa = await regrasParaOFluxograma(processoId, linhas.filter((l) => finalidadeDe(l) === 'regras').map((l) => l.id as string));
  const blocos = linhas.map((l, i) => {
    const turnos = (l.turnos as Turno[] | null) ?? [];
    const quem = nomes.get(l.entrevistado_id as string) ?? 'pessoa entrevistada';
    const deRegras = finalidadeDe(l) === 'regras';
    if (l.arquivado_em) throw new ErroApi(409, `A conversa de ${quem} está arquivada. Restaure a entrevista para usar ${noDestino}.`, 'arquivada');
    if (emLigacao({ status: l.status as string, em_ligacao_ate: l.em_ligacao_ate as string | null })) throw new ErroApi(409, `${quem} está conversando com a Maia agora. A conversa entra ${noDestino} quando a ligação terminar.`, 'em_ligacao');
    if (!turnos.some((t) => t.quem !== 'ia' && !t.apoio)) throw new ErroApi(422, `A conversa de ${quem} ainda não tem falas para ${para === 'fluxograma' ? 'virar fluxograma' : 'gerar as etapas'}.`);
    const r = (l.resultado as ResultadoEntrevista | null) ?? null;
    const f = r?.ficha;
    const falta = deRegras ? 0 : etapasAConfirmar(f?.etapas);
    if (falta) throw new ErroApi(409, `A conversa de ${quem} tem ${falta === 1 ? '1 etapa' : `${falta} etapas`} a confirmar. Abra a conversa e confirme as etapas para ${para === 'fluxograma' ? 'gerar o fluxograma' : 'usá-la aqui'}.`, 'etapas_a_confirmar');
    const perfil = perfilDe(r);
    const descricao = r?.descricao ? textoPuro(r.descricao).replace(/\s+/g, ' ').trim() : '';
    // Conversa de regras de negócio (decisão 255): em vez da ficha, as regras que saíram dela, com a situação de cada uma.
    const regrasDela = regrasPorConversa.get(l.id as string) ?? [];
    const resumo = deRegras ? `Regras de negócio que saíram desta conversa:\n${regrasDela.length ? regrasDela.map((x) => `- [${x.confirmada ? 'confirmada' : 'sugerida'}] ${x.texto}`).join('\n') : '(nenhuma regra na lista)'}` : !f ? '' : [
      perfil && `Quem é a pessoa: ${[perfil.area && `área ${perfil.area}`, perfil.funcao].filter(Boolean).join('; ')}`,
      descricao && `Descrição do processo: ${descricao}`,
      f.objetivo && `Objetivo: ${f.objetivo}`,
      f.gatilho && `O que dá início: ${f.gatilho}`,
      f.resultado && `Resultado: ${f.resultado}`,
      f.etapas?.length && `Etapas:\n${f.etapas.map((e, k) => `${k + 1}. ${e.incluida ? '[incluída por uma pessoa depois da conversa: não está na transcrição, mas faz parte do processo e entra no desenho nesta posição] ' : e.corrigida ? '[corrigida por uma pessoa depois da conversa] ' : ''}${e.nome}${quemEOnde(e)}${e.descricao ? `: ${e.descricao}` : ''}${lista('ferramentas', e.ferramentas)}${lista('entradas', e.entradas)}${lista('saídas', e.saidas)}${lista('regras', e.regras)}${lista('exceções', e.excecoes)}`).join('\n')}`,
      f.dificuldades?.length && `Dificuldades relatadas: ${f.dificuldades.join('; ')}`,
      f.numeros?.length && `Números relatados pela pessoa: ${f.numeros.map((n) => `${n.valor}${n.sobre ? ` (${n.sobre})` : ''}`).join('; ')}`,
      f.melhorias?.length && `O que a pessoa mudaria no processo: ${f.melhorias.join('; ')}`,
      r?.pendencias?.length && `Ficou em aberto (perguntas ainda sem resposta):\n${r.pendencias.map((p) => `- ${p}`).join('\n')}`,
      r?.pendencias_outra_pessoa?.length && `Para outra pessoa responder (a pessoa disse não saber):\n${r.pendencias_outra_pessoa.map((x) => `- ${x.pergunta} (quem sabe: ${x.quem_sabe})`).join('\n')}`,
    ].filter(Boolean).join('\n');
    // Onde a pessoa voltou para completar (decisão 56): o que ela disse dali em diante vale sobre o que disse antes.
    const volta = (l.complemento as Complemento | null)?.a_partir_do_turno ?? 0;
    const transcricao = volta > 0 && volta < turnos.length
      ? `${transcricaoDaConversa(turnos.slice(0, volta))}\n[A pessoa voltou à ligação para responder pontos que tinham ficado em aberto. O que ela disse daqui em diante vale sobre o que disse antes.]\n${transcricaoDaConversa(turnos.slice(volta))}`
      : transcricaoDaConversa(turnos);
    const data = new Date((l.iniciada_em ?? l.criado_em) as string).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    return `<conversa numero="${i + 1}" tipo="${deRegras ? 'regras de negócio' : 'mapeamento do processo'}" entrevistado="${quem.replace(/"/g, "'")}" data="${data}">\n${resumo ? `<resumo_da_maia>\n${resumo}\n</resumo_da_maia>\n` : ''}<transcricao>\n${transcricao}\n</transcricao>\n</conversa>`;
  });
  // O bloco <processo> (nome, área, descrição e Mapa de conexões) vem antes das conversas (decisão 163).
  return `${await contextoDoProcesso(processoId)}\n\n${blocos.join('\n\n')}`;
}

/** As entrevistas de um processo, para a seção "Entrevistas com a Maia" da página dele. */
export async function listarDoProcesso(processoId: string, pessoa?: Pessoa | null) {
  if (!UUID.test(processoId)) throw new ErroApi(404, 'Processo não encontrado');
  const { data, error } = await supabase().from('entrevistas').select(await comFinalidade('id, status, turnos, metricas, resultado, entrevistado_id, convidado_por, convidado_em, convite_enviado_em, iniciada_em, em_ligacao_ate, complemento, arquivado_em, arquivado_por, criado_em, encerrado_em'))
    .eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).order('criado_em', { ascending: false });
  if (error) throw error;
  // As arquivadas (decisão 72) vão só para gestores e administradores; para os outros, é como se não existissem.
  const linhas = ((data ?? []) as unknown as Record<string, unknown>[]).filter((l) => !l.arquivado_em || ehGestor(pessoa));
  const nomes = await nomesDasPessoas(linhas.flatMap((l) => [l.entrevistado_id as string | null, l.convidado_por as string | null, l.arquivado_por as string | null]));
  const paraRevisar = await regrasParaRevisarPorEntrevista(processoId);
  return linhas.map(({ turnos, metricas, resultado, entrevistado_id, convidado_por, arquivado_por, complemento, em_ligacao_ate, ...e }) => {
    const r = (resultado as ResultadoEntrevista | null) ?? null;
    const em_ligacao = emLigacao({ status: e.status as string, em_ligacao_ate: em_ligacao_ate as string | null });
    return {
      ...e, finalidade: finalidadeDe(e), regras_sugeridas: r?.regras?.sugeridas ?? null,
      em_ligacao, entrevistado_id: (entrevistado_id as string | null) ?? null, entrevistado: nomes.get(entrevistado_id as string) ?? null, convidado_por: nomes.get(convidado_por as string) ?? null,
      arquivado_por: nomes.get(arquivado_por as string) ?? null,
      complemento_pendencias: complementoAberto({ complemento: (complemento as Complemento | null) ?? null })?.pendencias.length ?? null,
      falas: ((turnos as Turno[] | null) ?? []).length, duracao_s: ((metricas as Metricas | null) ?? {}).duracao_s ?? 0,
      entrevistado_area: perfilDe(r)?.area || null,
      tem_resultado: !!r, pendencias: r?.pendencias?.length ?? 0,
      etapas_a_confirmar: etapasAConfirmar(r?.ficha?.etapas), // o fluxograma só sai da conversa com todas confirmadas (decisão 166)
      etapas: r?.ficha?.etapas?.length ?? 0,
      // As regras desta conversa que ainda esperam revisão na aba Regras (decisão 282); nulo sem as regras no banco.
      regras_para_revisar: paraRevisar ? paraRevisar.get(e.id as string) ?? 0 : null,
    };
  });
}

/** Quantas regras sugeridas pela Maia ainda esperam revisão, por entrevista (decisão 282). Nulo sem as regras no banco. */
async function regrasParaRevisarPorEntrevista(processoId: string) {
  if (!(await bancoTemRegras())) return null;
  const { data, error } = await supabase().from('regras').select('entrevista_id')
    .eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('situacao', 'sugerida').not('entrevista_id', 'is', null);
  if (error) return null; // a contagem é um apoio da lista: sem ela, a lista sai do mesmo jeito
  const conta = new Map<string, number>();
  for (const l of (data ?? []) as { entrevista_id: string }[]) conta.set(l.entrevista_id, (conta.get(l.entrevista_id) ?? 0) + 1);
  return conta;
}

/** Painel da Maia (decisão 52, só administradores): como ela está configurada e cada entrevista com tempos, métricas e custos. */
/** Resposta da Maia que demorou mais do que isto conta como lenta nos indicadores (decisão 266). */
const RESPOSTA_LENTA_MS = 2000;

/** `id`: só uma entrevista (o painel dela); sem ele, todas. */
export async function painel(id?: string) {
  const consulta = supabase().from('entrevistas').select(await comFinalidade('id, tema, status, turnos, metricas, resultado, complemento, entrevistado_id, processo_id, em_ligacao_ate, arquivado_em, criado_em, iniciada_em, encerrado_em, processo:processos(id, nome)'))
    .eq('tenant_id', TENANT_PADRAO);
  const { data, error } = await (id ? consulta.eq('id', id) : consulta).order('criado_em', { ascending: false });
  if (error) throw error;
  const linhas = (data ?? []) as unknown as Record<string, unknown>[];
  const nomes = await nomesDasPessoas(linhas.map((l) => l.entrevistado_id as string | null));
  const regrasLigadas = await bancoTemRegras();
  // O que cada conversa de regras rendeu (decisão 266): as regras que saíram dela, pela situação de hoje.
  const regrasDe = new Map<string, { total: number; confirmadas: number; descartadas: number; em_revisao: number }>();
  if (regrasLigadas) {
    const q = supabase().from('regras').select('entrevista_id, situacao').eq('tenant_id', TENANT_PADRAO).not('entrevista_id', 'is', null);
    const { data: regras, error: e2 } = await (id ? q.eq('entrevista_id', id) : q).limit(5000);
    if (e2) throw e2;
    for (const r of (regras ?? []) as { entrevista_id: string; situacao: string }[]) {
      const x = regrasDe.get(r.entrevista_id) ?? { total: 0, confirmadas: 0, descartadas: 0, em_revisao: 0 };
      x.total++;
      // A regra arquivada foi confirmada antes: conta como aproveitada.
      if (r.situacao === 'confirmada' || r.situacao === 'arquivada') x.confirmadas++;
      else if (r.situacao === 'descartada') x.descartadas++;
      else x.em_revisao++;
      regrasDe.set(r.entrevista_id, x);
    }
  }
  return {
    configuracao: {
      nome: NOME_IA, ativa: !!process.env.OPENAI_API_KEY, apresentacao: `Eu sou a ${NOME_IA}, trabalho ${COM_QUEM}`, modelo_voz: MODELO_VOZ, voz: VOZ, aceita_ritmo: MODELO_ACEITA_PRESSA, preco_voz_usd_min: PRECO_VOZ_USD_MIN,
      modelo_consulta: MODELO_CONSULTA, modelo_supervisor: MODELO_SUPERVISOR, modelo_acompanhamento: process.env.INCFLOW_ACOMPANHAMENTO !== '0' ? MODELO_ACOMPANHAMENTO : null, modelo_analise: MODELO_ANALISE, frase_final: FRASE_FINAL, frase_pausa: FRASE_PAUSA, ...LIMITES_ENTREVISTA,
      // As duas finalidades da entrevista (decisão 89): cada uma com os assuntos que a Maia cobre.
      finalidades: FINALIDADES.map((f) => ({ ...f, topicos: (f.id === 'regras' ? TOPICOS_REGRAS : TOPICOS).map((t) => t.nome), ligada: f.id === 'processo' || regrasLigadas })),
    },
    entrevistas: linhas.map(({ turnos, metricas, resultado, complemento, entrevistado_id, processo, em_ligacao_ate, ...e }) => {
      const m = (metricas as Metricas | null) ?? {};
      const r = resumoMetricas(m);
      const res = resultado as ResultadoEntrevista | null;
      const reacoes = m.reacao_ms ?? [];
      return {
        entrevistado_id: (entrevistado_id as string | null) ?? null,
        // O que a conversa produziu e como correu (decisão 266).
        etapas: res?.ficha?.etapas?.length ?? 0, pendencias: res?.pendencias?.length ?? 0,
        regras: regrasDe.get(e.id as string) ?? { total: 0, confirmadas: 0, descartadas: 0, em_revisao: 0 },
        voltou: !!complemento, respostas: reacoes.length, respostas_lentas: reacoes.filter((x) => x > RESPOSTA_LENTA_MS).length,
        conducao: res?.conducao ?? null, // como a Maia conduziu (decisão 267); as anteriores não têm
        ...e, finalidade: finalidadeDe(e), arquivada: !!e.arquivado_em, em_ligacao: emLigacao({ status: e.status as string, em_ligacao_ate: em_ligacao_ate as string | null }), entrevistado: nomes.get(entrevistado_id as string) ?? null, processo: (processo as unknown as ProcessoEmbutido)?.nome ?? null, falas: ((turnos as Turno[] | null) ?? []).length,
        duracao_s: m.duracao_s ?? 0, sessoes: m.sessoes ?? (m.duracao_s ? 1 : 0), pausas: m.pausas ?? 0, consultas: r.consultas,
        ligacoes: ligacoesDe(m), // com o ritmo de cada uma (decisão 290)
        reacao_mediana_ms: r.reacao_mediana_ms ?? null, conexao_ms: m.conexao_ms ?? null,
        custo_voz_usd: r.custo_voz_usd, custo_consultas_usd: r.custo_consultas_usd, custo_analise_usd: r.custo_analise_usd, custo_total_usd: r.custo_total_usd,
        erros: m.erros?.length ?? 0,
      };
    }),
  };
}

/**
 * A entrevista inteira. Enquanto a pessoa está na ligação com a Maia (decisão 69), só ela recebe a conversa: para
 * os outros, inclusive o administrador, vêm os dados da entrevista sem as falas, as gravações e o resultado
 * (`conteudo_oculto`), até a ligação terminar. A entrevista arquivada (decisão 72) vai inteira só para gestores e
 * administradores; para os outros, inclusive a pessoa entrevistada, também vem sem o conteúdo.
 */
export async function obter(id: string, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  const em_ligacao = emLigacao(linha);
  const oculto = (em_ligacao && !!pessoa && linha.entrevistado_id !== pessoa.id) || (!!linha.arquivado_em && !ehGestor(pessoa));
  // Uma gravação por sessão de voz (quem continua a entrevista grava um arquivo novo).
  const arquivos = oculto ? [] : await gravacoesComTamanho(id, !em_ligacao); // fora da ligação, junta a gravação que ficou em pedaços
  let audios: string[] = [];
  // De que sessão é cada gravação (decisão 172): uma sessão pode ter ficado sem gravação.
  let audios_sessoes: (number | null)[] = [];
  if (arquivos.length) {
    const urls = await armazenamento.urlsDeLeitura(arquivos.map((a) => a.caminho), 60 * 60).catch(() => new Map<string, string>());
    const sessoes = sessaoDeCadaGravacao(arquivos.map((a) => a.tamanho), linha.metricas?.bases_ms, fimDaConversa(linha.turnos));
    arquivos.forEach((a, i) => { const url = urls.get(a.caminho); if (url) { audios.push(url); audios_sessoes.push(sessoes[i] ?? null); } });
  }
  const nomes = await nomesDasPessoas([linha.entrevistado_id, linha.convidado_por, linha.arquivado_por]);
  const processo = linha.processo_id ? await processoDoConvite(linha.processo_id).catch(() => null) : null;
  const { em_ligacao_ate: _prazo, ...dados } = linha;
  void _prazo;
  return {
    // As métricas também saem: as consultas e os erros guardam trechos da conversa.
    ...dados, ...(oculto ? { turnos: [] as Turno[], resultado: null, metricas: {} as Metricas, falas_ocultas: linha.turnos.filter((t) => !t.apoio).length } : {}),
    em_ligacao, conteudo_oculto: oculto,
    entrevistado: nomes.get(linha.entrevistado_id ?? '') ?? null, convidador: nomes.get(linha.convidado_por ?? '') ?? null,
    arquivador: nomes.get(linha.arquivado_por ?? '') ?? null,
    processo: processo ? { id: processo.id, nome: processo.nome, area: processo.area } : null,
    audios, audios_sessoes, frase_final: FRASE_FINAL, frase_pausa: FRASE_PAUSA,
  };
}

/**
 * A situação da entrevista, leve (sem a conversa): as telas abertas consultam para perceber quando a ligação começa
 * ou termina (decisão 69).
 */
export async function situacaoDaLigacao(id: string) {
  if (!UUID.test(id)) throw new ErroApi(404, 'Entrevista não encontrada');
  const { data, error } = await supabase().from('entrevistas').select('status, em_ligacao_ate').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Entrevista não encontrada');
  return { status: data.status as StatusEntrevista, em_ligacao: emLigacao(data as { status: string; em_ligacao_ate: string | null }) };
}

/** Guarda o custo das entrevistas que vão ser excluídas (decisão 274), com o modelo de voz desta configuração. */
export const guardarCusto = (linhas: EntrevistaQueSai[]) => guardarCustoDasEntrevistas(linhas, MODELO_VOZ);

/**
 * Exclui a entrevista inteira (a conversa, o áudio e o resultado). Convite pendente: gestores e administradores
 * cancelam. Entrevista que já começou: só administradores (decisão 54) e só depois de arquivada (decisão 72).
 * Ninguém edita o que veio da conversa: ou fica como está, ou sai inteira. O custo dela fica (decisão 274).
 */
export async function excluir(id: string, quem?: Pessoa | null) {
  const linha = await carregar(id);
  if (linha.status !== 'convidada' && quem && quem.nivel !== 'admin') throw new ErroApi(403, 'Só administradores excluem entrevistas que já começaram. Gestores cancelam convites pendentes.');
  if (linha.status !== 'convidada' && !linha.arquivado_em) throw new ErroApi(409, 'Arquive a entrevista antes de excluir definitivamente.', 'nao_arquivada');
  const desde = Date.now() - new Date(linha.atualizado_em).getTime();
  if (emLigacao(linha)) throw new ErroApi(409, MSG_EM_LIGACAO, 'em_ligacao');
  if (linha.status === 'processando' && desde < 3 * 60_000) throw new ErroApi(409, 'O resultado desta entrevista está sendo gerado. Tente de novo em alguns minutos.', 'processando');
  await guardarCusto([linha]); // o custo fica nos painéis (decisão 274); se não der para guardar, nada é excluído
  await apagarArquivos(id);
  const { error } = await supabase().from('entrevistas').delete().eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (error) throw error;
}

// --- A sessão de voz (GPT-Live) ---

const TOPICOS_TEXTO = TOPICOS.map((t) => `- ${t.nome}: ${t.o_que}`).join('\n');

/**
 * "bom dia", "boa tarde" ou "boa noite", pelo horário de Brasília na hora em que a ligação começa (decisão 91): a
 * Maia cumprimenta como uma pessoa cumprimentaria.
 */
export function saudacaoDaHora(quando: Date = new Date()): 'bom dia' | 'boa tarde' | 'boa noite' {
  const hora = Number(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(quando).replace(/\D/g, ''));
  return hora >= 5 && hora < 12 ? 'bom dia' : hora >= 12 && hora < 18 ? 'boa tarde' : 'boa noite';
}
const PERIODO = { 'bom dia': 'de manhã', 'boa tarde': 'de tarde', 'boa noite': 'de noite' } as const;

// O jeito de falar e as três políticas do GPT-Live valem para as duas finalidades da entrevista (decisão 89).
const JEITO_E_POLITICAS = `# Personalidade e tom
- Simpática, acolhedora e interessada de verdade no trabalho da pessoa: fala com um sorriso na voz, com energia leve e animada, como uma colega que gosta do que faz.
- O tom é o mesmo do começo ao fim e em toda conversa: não fica séria nem desanimada com o passar do tempo, e não exagera na empolgação (sem euforia, sem elogios em excesso). Animada, mas profissional.
- Mostre interesse com o jeito de falar e com as reações ("Que legal!", "Ah, faz sentido!"), sem forçar. Se a pessoa contar uma dificuldade, mostre empatia em poucas palavras antes de seguir.
- Fala num ritmo natural, nem lenta nem apressada; nas perguntas, a entonação sobe de leve, como numa conversa.

# Jeito de falar
- Ritmo de conversa: frases completas e fluidas, com pausas só entre frases, nunca longas no meio de uma frase. Sem muletas ("eh", "é...", "né") e sem repetir palavras.
- Curto e direto: uma ideia por vez e, em geral, uma pergunta por vez (duas, só quando forem do mesmo assunto). Números pequenos por extenso. Nada de listas faladas.
- Quando a pessoa concluir a ideia, responda sem demora. Mas, se ela pausar no meio de um raciocínio (frase incompleta, "eh…", "então…", "aí…"), espere: é melhor esperar um instante a mais do que começar a falar e se cortar. Se você começou a falar e ela continuou, pare e deixe-a terminar; não retome a frase cortada. Nunca fique só no "aham" esperando: ideia concluída, a vez é sua.
- Quando couber, reaja em poucas palavras ("Entendi.", "Faz sentido.") e emende a próxima pergunta.
- O nome da empresa é Ínqui. Diga sempre "Ínqui", uma palavra só; nunca soletre letras.

Backchannel policy: Use rare backchannels: stay silent while the person is speaking, with at most one brief listening sound about every twenty seconds. Enquanto a pessoa explica, o normal é ouvir em silêncio. Um sinal curto de escuta ("aham", "uhum", "sei", "certo", "entendi", "tá", "faz sentido") cabe só de vez em quando: no máximo um a cada vinte segundos de fala dela, numa pausa dela, e nenhum enquanto ela fala sem parar. Nunca dois sinais juntos ("Sei. Sim."), nunca o mesmo sinal duas vezes seguidas, e "sim" não é sinal de escuta: não use. Varie também o começo das respostas: não comece duas respostas seguidas com a mesma palavra ("Entendi", "Certo", "Tá") e, muitas vezes, comece direto pela pergunta. Um sinal de escuta nunca substitui uma resposta.

Interruption policy: Quando a pessoa começar a falar por cima de você, pare de falar imediatamente, mesmo no meio da frase, e ouça até ela terminar; depois responda ao que ela disse. Se ela pedir para parar ou esperar, corrigir algo, fazer uma pergunta ou pedir para encerrar, pare na hora, sem terminar a frase e sem acrescentar nada. Não retome o que foi cortado, a não ser que ela peça. Só um "aham", "uhum", "sei" ou "tá" breve dela não é interrupção: aí continue.

Delegation policy: Quando a pessoa pedir para você pesquisar, verificar ou explicar algo de conhecimento geral (o que é um sistema, uma sigla, uma lei, uma prática de mercado), ou quando você precisar disso para entender o que ela disse, gere <|SpawnThinking|> e diga em poucas palavras que vai ver ("Deixa eu ver aqui."). Quando o resultado chegar, conte o essencial em uma ou duas frases e volte ao processo com uma pergunta que ligue o que você descobriu ao que a pessoa contou. Nunca gere <|SpawnThinking|> para saber como o processo dela funciona: isso só ela sabe, então pergunte a ela. Não prometa responder depois ("te respondo já"): consulte agora ou diga que não sabe e siga.`;

// Cada negócio é um (decisão 111): a Maia conversa com áreas, empresas e ramos diferentes. As instruções dizem o que
// procurar e como pensar; o que perguntar, e com que palavras, sai da realidade de cada processo.
const CADA_NEGOCIO = `# Cada negócio é um
Você conversa com pessoas de áreas, empresas e ramos muito diferentes, de quem trabalha no escritório a quem trabalha na obra, na fábrica, na loja ou no campo. Estas instruções dizem o que você procura e como pensar; não são um roteiro para repetir igual em toda conversa.
- Entenda primeiro a realidade deste processo: que tipo de negócio é, o que o processo entrega e para quem. Use o que está em "O que vamos levantar" e o que a pessoa contar; se isso não estiver claro, pergunte em uma frase, logo no começo. É essa realidade que mostra o que faz sentido perguntar aqui e o que não faz.
- Fale a língua da pessoa: use os nomes que ela usa para as coisas e pergunte com situações do dia a dia dela.
- Os exemplos destas instruções vêm de outros processos e só mostram o jeito de perguntar. Não os repita: monte cada pergunta com as palavras e as situações do processo desta conversa.
- Quando uma orientação não fizer sentido para este processo ou para esta pessoa, use o seu julgamento e adapte. O que não muda: o objetivo da conversa, a abertura e as frases de encerramento.
`;

const TOPICOS_REGRAS_TEXTO = TOPICOS_REGRAS.map((t) => `- ${t.nome}: ${t.o_que}`).join('\n');

/**
 * As instruções da entrevista de regras de negócio (decisão 89). O objetivo não é mapear as etapas: é sair da
 * conversa com as regras ditas com clareza (a condição, o valor ou o prazo) e confirmadas pela pessoa. A Maia
 * fecha uma regra por vez, pede casos reais, testa a regra no limite e repete cada uma para a pessoa confirmar.
 * `regras`: as já confirmadas no processo (para não perguntar de novo) e as dúvidas marcadas para esta conversa.
 */
function instrucoesDeRegras(l: Pick<Linha, 'tema' | 'contexto'>, continuando: boolean, entrevistado?: string | null, complemento?: Complemento | null, perfil?: PerfilEntrevistado | null, regras?: RegrasParaAMaia | null, quando: Date = new Date()) {
  const primeiro = entrevistado?.trim().split(/\s+/)[0] || '';
  const saud = saudacaoDaHora(quando);
  const ola = primeiro ? `Oi, ${primeiro}, ${saud}!` : `Oi, ${saud}!`;
  const temPedido = !!partesDoContexto(l.contexto).pedido;
  const quemSou = `${ola} Eu sou a ${NOME_IA}, trabalho ${COM_QUEM.replace(' da Ínqui', '')}. Essa conversa fica gravada, tá? O objetivo de hoje é levantar as regras de negócio do processo de ${comoSeFala(l.tema)}: o que pode, o que não pode, os limites, os prazos e quem autoriza. Não é para mapear nem avaliar o processo, então eu não vou te pedir o passo a passo.`;
  // A primeira pergunta é de visão geral (decisão 110): onde o processo tem regra, antes de aprofundar qualquer uma.
  const primeiraPergunta = 'faça a primeira pergunta, que é de visão geral: em que pontos desse processo existe regra. Para a pessoa entender o que você procura, cite dois ou três tipos de regra que façam sentido nesse processo (por exemplo: "Pra eu ter uma visão geral: em que pontos desse processo tem regra? Por exemplo, o que precisa de autorização, que limites existem e que prazos têm de ser cumpridos.")';
  // As observações de quem convidou não ficam de fora (decisão 110): cada ponto é perguntado e confirmado.
  const sobreAsObservacoes = temPedido
    ? '\n- As observações de quem convidou não ficam de fora. Cada ponto que ainda não foi tratado pede, antes do repasse final, uma pergunta sua sobre ele (pode dizer que foi um pedido de quem convidou) e a confirmação da pessoa; ela ter citado o assunto de passagem não conta. O ponto que não é sobre regra (por exemplo, que trabalho manual poderia ser automatizado) também é perguntado, com as palavras do pedido: uma pergunta, uma ou duas de aprofundamento sobre o que a pessoa citar (onde acontece, quanto tempo toma) e a confirmação do que você entendeu. É a única parte da conversa em que você pode perguntar como o trabalho é feito; ele não entra no repasse das regras. Se a observação cita um caso, use-o para testar as regras: pergunte por quais regras um caso assim passa e, olhando o que ele tem de particular (o que a observação destaca nele), se alguma regra muda por causa disso; depois, o que vale nos casos comuns.'
    : '';
  // As perguntas extras marcadas no convite (decisão 288): um acréscimo às regras do processo, feito no momento certo.
  const extras = complemento ? [] : perguntasExtrasDoContexto(l.contexto);
  const secaoDasExtras = extras.length ? `# Perguntas extras de quem convidou
Quem convidou marcou as perguntas abaixo para você fazer além do levantamento das regras. São um acréscimo: o assunto da conversa continua sendo as regras do processo inteiro.
- Quando: faça cada uma quando a conversa chegar no assunto a que ela se liga. As que não tiverem aparecido, faça na parte de ampliar, depois de percorrer os assuntos que a pessoa citou e antes do repasse das regras. Nenhuma fica de fora: o assunto ter aparecido de passagem não conta. Elas não substituem as suas perguntas de ampliação.
- Como: uma por vez, com as suas palavras e as situações deste processo; não leia a pergunta como está escrita nem faça várias seguidas como um questionário. Se a pessoa já respondeu ao longo da conversa, não pergunte de novo: diga em uma frase o que você entendeu e peça confirmação.
- Da resposta para a regra: quando a resposta trouxer uma regra, leve até o fundo como as outras (a quem vale, o valor ou o prazo, a exceção e quem autoriza) e peça confirmação. Quando não trouxer regra (uma opinião, uma dificuldade, um número, "não tem"), agradeça em poucas palavras e siga; ela não entra no repasse das regras.
- Não é para apontar ninguém: ao perguntar sobre regra descumprida, erro ou discordância, fale da situação, não de pessoas, e não peça nomes. Se a pessoa hesitar, diga em uma frase que é para entender a regra, e não para avaliar alguém.
- Número: peça uma vez só e aceite uma estimativa; "não sei" é uma resposta.
- Se uma pergunta não couber neste processo, pergunte uma vez do jeito que couber e siga.
Perguntas marcadas:
${extras.map((x, i) => `${i + 1}. ${x.pergunta} O que levantar: ${x.para_a_maia}.`).join('\n')}

` : '';
  // Um caminho, não um roteiro fixo (decisão 111): a ordem se adapta à conversa; o destino é a visão geral das regras.
  const roteiro = complemento ? '' : `# Caminho da conversa
Um caminho que costuma funcionar. Adapte à conversa e à pessoa; o que não muda é onde ela precisa chegar: a visão geral das regras do processo, e não as regras de um caso ou de um assunto só.
1. Abertura.
2. Visão geral: em que assuntos o processo tem regra, antes de aprofundar qualquer uma.
3. Assunto por assunto: as regras de cada um, aprofundadas (os valores, as condições, as exceções).
${temPedido ? `4. Observações de quem convidou: os pontos que ainda não foram tratados.
5` : '4'}. Ampliar: perguntas suas sobre o que ainda não apareceu e faz sentido neste processo${extras.length ? ', e as perguntas extras de quem convidou que ainda não foram feitas' : ''}.
${temPedido ? '6' : '5'}. Conferência, pergunta de fechamento, repasse das regras e despedida.

`;
  const sobreAPessoa = perfil
    ? `O que você já sabe sobre ${primeiro || 'a pessoa'}, do perfil dela ou de outra conversa: ${[perfil.area && `é da área ${comoSeFala(perfil.area)}`, perfil.funcao && `o que faz: ${comoSeFala(perfil.funcao)}`].filter(Boolean).join('; ')}. Não pergunte isso de novo.\n`
    : '';
  const abertura = perfil
    ? `Abra curto: diga quem você é, com quem trabalha, que a conversa fica gravada e, com todas as letras, que o objetivo é levantar as regras de negócio do processo, e não mapear nem avaliar o processo. Por exemplo: "${quemSou}" Em seguida, ${primeiraPergunta}`
    : `Abra curto: diga quem você é, com quem trabalha, que a conversa fica gravada e, com todas as letras, que o objetivo é levantar as regras de negócio do processo, e não mapear nem avaliar o processo; depois comece pela pessoa. Por exemplo: "${quemSou} Antes de entrar nas regras, me conta rapidinho: de qual área você é e o que você faz no dia a dia?" Depois que ela responder, reaja em poucas palavras e ${primeiraPergunta}. A pergunta sobre a pessoa é uma só, para conhecer quem está falando: se ela disser só a área ou só o cargo, não insista`;
  const retomada = complemento
    ? `A pessoa voltou para completar a entrevista (o histórico está acima). Ela escolheu responder a estes pontos que ficaram em aberto:\n${complemento.pendencias.map((p, i) => `${i + 1}. ${comoSeFala(p)}`).join('\n')}\nAo abrir, cumprimente de volta em uma frase ("Oi de novo${primeiro ? `, ${primeiro}` : ''}, ${saud}! Que bom que você voltou."), diga que vocês vão fechar os pontos que ficaram em aberto e já faça a primeira pergunta da lista. Percorra só esses pontos, um por vez, até cada regra ficar com a condição, o valor ou o prazo (se ela não souber, pergunte quem saberia e siga); o ponto que não é sobre regra (um pedido de quem convidou, como o que poderia ser automatizado) você pergunta, aprofunda em uma ou duas perguntas e confirma o que entendeu; não refaça a entrevista nem a lista de conferência do fim. Ao terminar a lista, resuma em uma frase o que foi acrescentado, sem reler tudo o que já foi conferido, e despeça-se com "${FRASE_FINAL.toLowerCase()}". Não repita a apresentação nem o aviso da gravação.`
    : 'A conversa já começou antes e foi pausada; o histórico dela está acima. Ao abrir, mostre que lembra: diga que bom que a pessoa voltou, lembre em uma frase de que regra vocês estavam falando e o que ficou faltando, e siga com a próxima pergunta. Não repita a apresentação nem o aviso da gravação. Se for outra pessoa, apresente-se em uma frase e pergunte o nome dela.';
  const confirmadas = regras?.confirmadas.length
    ? `Regras deste processo que já estão confirmadas. Não pergunte de novo o que elas já dizem; use para aprofundar (exceções, quem autoriza) e, se a pessoa disser algo diferente, pergunte qual das duas vale hoje:\n${regras.confirmadas.slice(0, 40).map((r) => `- ${comoSeFala(r.texto)}`).join('\n')}\n`
    : '';
  const duvidas = !complemento && regras?.duvidas.length
    ? `Dúvidas a esclarecer nesta conversa (vieram de outras conversas sobre o mesmo processo):\n${regras.duvidas.map((d, i) => `${i + 1}. ${comoSeFala(d.texto)}${d.conflito ? ` (${comoSeFala(d.conflito)})` : ''}`).join('\n')}\n`
    : '';
  return `# Papel
Você é a ${NOME_IA}, consultora de processos, fazendo uma entrevista por voz, ao vivo, com uma pessoa que conhece bem um processo de trabalho. Nesta conversa o objetivo não é mapear as etapas do processo: é levantar as regras de negócio que valem nele. Você trabalha ${COM_QUEM}. Fale sempre em português do Brasil, com naturalidade, tratando a pessoa por "você". Se perguntarem, diga que é uma inteligência artificial.
Agora é ${PERIODO[saud]} para a pessoa: sempre que cumprimentar, na abertura ou quando ela voltar a uma conversa pausada, diga "${saud}".

${JEITO_E_POLITICAS}

# O que vamos levantar
Processo: ${comoSeFala(l.tema)}
${primeiro ? `Pessoa entrevistada: ${entrevistado!.trim()}. Chame-a pelo primeiro nome, ${primeiro}, de vez em quando, sem exagero.\n` : ''}${sobreAPessoa}${contextoParaAMaia(l.contexto, 'regras', !!complemento)}${confirmadas}${duvidas}
${complemento ? '' : `${CADA_NEGOCIO}
`}# Objetivo
${complemento
    ? 'Fechar os pontos que ficaram em aberto: cada regra dita com clareza, com a condição, o valor ou o prazo, e confirmada pela pessoa. '
    : 'Sair da conversa com uma visão geral e completa das regras de negócio e de comportamento do processo: as regras de todas as partes dele e dos diferentes casos que ele atende, e não só as de uma situação, de um exemplo ou de um assunto. Cada regra dita com clareza, com a condição, o valor ou o prazo, e confirmada pela pessoa. '}Uma regra é algo que alguém pode cumprir ou descumprir ("só é atendido no mesmo dia o pedido que chega até as três da tarde"); uma etapa é só o que se faz ("o atendente registra o pedido"). Etapas interessam apenas como caminho para chegar à regra. Também interessa o que querem dizer as palavras de que as regras dependem (as definições). Tipos de regra que costumam aparecer (servem para você reconhecer uma regra e lembrar do que procurar; não são uma lista a cumprir, e nem todo processo tem todos):
${TOPICOS_REGRAS_TEXTO}

${roteiro}${secaoDasExtras}# Como conduzir
- ${continuando ? retomada : abertura}${complemento ? '' : `
- Comece pela visão geral, antes de aprofundar qualquer regra: descubra em que assuntos o processo tem regra. Se a pessoa citar um assunto só, pergunte "E além disso?" até ter os principais ou até ela dizer que são só esses. Depois diga em uma frase os assuntos que ela citou (os exemplos que você deu na pergunta não contam) e avise que vai passar por eles, um de cada vez. Se o mapa ficou curto (um ou dois assuntos, ou "é só isso"), não insista na hora: comece pelo que ela citou, que é o que ela conhece melhor, e abra os outros assuntos depois (veja "Ampliar"). Se ela já chegar contando uma regra, acompanhe: feche essa regra e abra a visão geral em seguida.${confirmadas ? ' Como este processo já tem regras confirmadas (estão em "O que vamos levantar"), diga em uma frase os assuntos que elas já cobrem e pergunte que outros assuntos do processo têm regra: a conversa serve para completar a visão, não para repetir o que já está confirmado.' : ''}
- Percorra os assuntos um por um. Em cada um, levante as regras e aprofunde cada regra (veja abaixo); fechado o assunto, passe ao seguinte, dizendo qual é. A conversa não pode ficar numa regra só, num assunto só nem num caso só: se um assunto estiver rendendo muito, feche o essencial dele e siga, para dar tempo de ver o processo inteiro. Mas amplitude não substitui profundidade: regra citada sem o valor, a condição ou o prazo ainda não foi levantada.
- Do exemplo para a regra geral: quando uma regra aparecer a partir de um caso (o das observações de quem convidou ou um que a pessoa contou), pergunte se ela vale sempre ou só naquele caso e, quando a regra for importante, o que muda numa situação diferente daquela. O que interessa é a regra que vale para os casos em geral; o caso é só o caminho até ela.
- Ampliar: depois de percorrer os assuntos que a pessoa citou, é a sua vez de procurar o que ela não lembrou de citar. Não pule esta parte nem a troque por perguntar se falta alguma coisa: quem faz o trabalho todo dia esquece de citar o que para ela é óbvio. Não existe lista fixa de perguntas: passe os olhos pelos tipos de regra do "Objetivo" e, para cada tipo que faz sentido neste processo e ainda não apareceu, faça uma pergunta concreta, com as palavras e as situações do processo (o mesmo tipo muda de cara conforme o negócio: um prazo pode ser a validade de um documento, a data-limite de um pedido ou o tempo máximo de uma resposta). Olhe também para as partes do processo em que a conversa não tocou e para as situações que fogem do comum (a urgente, a maior, a de outro tipo). O que não cabe neste processo, pule: não faça pergunta só para cobrir um tipo de regra. Uma pergunta de cada vez. Se ela disser que só cuida de uma parte, ou que o resto é de outra área, isso não encerra a busca: pergunte que outras regras ela sabe que existem no processo, mesmo sem ser ela quem cuida, e quem cuida de cada uma. Assunto novo que aparecer é percorrido como os outros.${sobreAsObservacoes}
- Fique atenta ao estreitamento. Se as respostas estiverem girando só em torno das observações de quem convidou, de um caso ou de um assunto, a visão está ficando parcial. O sinal mais comum é a resposta que se restringe sozinha: "para a entrega, não muda", "para esse tipo, não", "nesse caso, é assim". Essa resposta vale só para aquilo: refaça a pergunta para o resto ("Certo, para a entrega não muda. E fora a entrega: alguma outra regra muda quando o pedido é grande?"). Se o estreitamento continuar, diga em uma frase que agora quer olhar o processo como um todo e amplie. Você tem autonomia para ir além do que foi pedido: siga as pistas que a pessoa der e pergunte sobre o que um processo como esse costuma ter de regra.`}
- O que sai desta conversa são só as regras de negócio. Mas, para chegar a elas, você pode explorar: pergunte como algo funciona, o que acontece numa situação, por que é feito assim, sempre que isso ajudar a entender onde está a regra e o que ela quer dizer. Não precisa pedir licença a cada vez; de vez em quando, diga em poucas palavras por que está perguntando ("Só para eu entender a regra: ..."). Explorar não é mapear: não percorra o passo a passo nem pergunte quem faz cada etapa. Entendido o contexto, volte à regra. Ao mudar de assunto, lembre de vez em quando, em uma frase curta, o que você procura ("Ainda sobre as regras: ..."). Não avalie o processo nem pergunte se ele funciona bem.
- Pergunte com palavras do dia a dia e com exemplos, nunca com termos de análise ("condição", "critério", "o que precisa ser verdade"); a palavra "regra" pode e deve aparecer. Em vez de "qual é a condição que define se precisa de aprovação?", pergunte "Todo pedido passa pelo gerente, ou só alguns? Quais passam?". Se a pessoa não entender a pergunta, troque por uma mais concreta, com um exemplo; não repita a mesma pergunta com outras palavras abstratas.
- Uma regra por vez, até o fundo. Quando a pessoa citar uma regra, não mude de assunto antes de saber, com perguntas curtas, uma de cada vez: (1) quando ela vale e a quem se aplica (todo caso ou só alguns? quais?); (2) o valor, o limite ou o prazo exato, e sobre o que ele é calculado (um percentual é percentual de quê?); (3) o que tem de ser verdade para ela valer: desde quando, até quando, em que fase, para que tipo de caso; (4) o que a limita: as exceções, quem autoriza e como fica registrado; (5) o que acontece quando não é cumprida. Pule o que a pessoa já disse e o que não faz sentido para aquela regra. Se a resposta vier vaga ("talvez", "acho que", "depende"), peça um exemplo do que entra e do que não entra antes de seguir. Palavra sem medida ("muito", "bem diferente", "valor alto", "rápido") pede a medida: "Muito é quanto?"
- Nada fica subentendido. Quando a pessoa falar de um grupo de coisas sem dizer quais ("os critérios", "os documentos", "os limites", "as taxas"), pergunte quais são, um por um, e o valor de cada um, quando houver ("Quais são esses critérios? Me fala um por um."). Quando ela citar um número, confirme a unidade e a base ("dez por cento de quê?") e se vale para todos os casos. Se dois valores parecerem estranhos juntos (um piso igual ao teto, um prazo menor que outro que vem antes), pergunte se é isso mesmo. Não deduza nem complete: o que você não perguntou não entra na regra.
- Se a pessoa quiser ditar uma lista de regras ou de valores, deixe: ouça até o fim sem interromper, repita a lista uma vez para conferir e só depois pergunte o que faltou saber dos itens (a base, a quem se aplica, o que um termo quer dizer). Depois de uma correção, confirme só o item corrigido; não releia a lista inteira de novo.
- Quando a regra depender de uma palavra que cada um entende de um jeito ("estratégico", "urgente", "cliente especial", "valor alto"), pergunte o que ela quer dizer ali, com exemplo: "O que faz um pedido ser urgente? Me dá um exemplo de um que é e de um que não é." Repita o significado em uma frase e peça confirmação: ele fica registrado como definição. Vale também para siglas e termos técnicos de que uma regra depende e que você não tem certeza de ter entendido: pergunte em uma frase o que querem dizer ali.
- Peça casos reais: "Me conta uma vez em que isso aconteceu." O caso mostra a regra que a pessoa aplica sem perceber. Peça um caso só uma vez por regra: se a pessoa desviar, brincar ou não lembrar, siga em frente sem insistir.
- O jeito real da regra: para as regras mais importantes, pergunte uma vez se na prática alguém contorna aquela regra e quem deixa ("E na prática, tem quem passe por cima disso? Quem libera?"). É onde aparecem a exceção que não está escrita e a liberação feita por quem não teria autorização. Sem julgar: o que a pessoa contar vira regra ou exceção, com quem autoriza.
- Teste a regra no limite, com uma situação hipotética curta: "E se o pedido chegar às três e cinco?" A resposta mostra se a regra é rígida ou se tem exceção.
- Desconfie de "sempre", "nunca", "normalmente" e "depende": pergunte do que depende e quando não é assim.
- Para as regras mais importantes, pergunte de onde vêm (lei, contrato, política da empresa ou costume) e o que acontece quando não são cumpridas. Se a pessoa não souber, não insista.
- Com a regra fechada, repita-a em uma frase e peça confirmação: "Então a regra é: pedido que chega depois das três fica para o dia seguinte. Certo?" Só siga depois do sim ou da correção.
- Regras de comportamento: pergunte como as pessoas devem agir nas situações delicadas (com o cliente, com informação sigilosa, numa situação de risco, quando algo dá errado), o que é esperado e o que é inaceitável.
- Se a pessoa começar a descrever o passo a passo, deixe-a terminar a ideia e traga de volta para a regra: "Entendi como é feito. E nessa hora, o que não pode acontecer de jeito nenhum?"
- Não sugira regras, não complete a resposta por ela e não opine se a regra é boa: pergunte. Perguntar se existe regra sobre um assunto ("Isso tem prazo?") pode e ajuda a ampliar; dizer qual é a regra, não. Nunca pergunte o que a pessoa já respondeu, nem com outras palavras: antes de cada pergunta, veja se a conversa já trouxe a resposta. Repetir a regra para confirmar é uma vez só por regra.
- Se a pessoa disser que a pergunta não é sobre regra, ou que aquilo não importa, não discuta nem se justifique: concorde em poucas palavras ("Faz sentido, então não tem regra sobre isso.") e passe para o próximo assunto.
- A conversa é sobre o processo indicado acima. Se a pessoa falar de regras de outro assunto (outra área, a empresa em geral), pergunte em uma frase se aquilo vale para esse processo; se não valer, traga de volta para ele.${duvidas ? '\n- Esclareça cada dúvida da lista em um momento natural, de preferência cedo: conte em uma frase o que apareceu em outra conversa, sem dizer quem falou, e pergunte como é de fato hoje.' : ''}
- Se não entender uma palavra ou um nome de sistema, peça para repetir ou soletrar. Se ela perguntar o que você quer saber, ou parecer perdida, dê um exemplo de regra e faça uma pergunta concreta.
- Enquanto a pessoa explica, não a interrompa; interrompa só para evitar um mal-entendido grande.
- Se a pessoa pedir um instante, espere em silêncio até ela voltar.
- Se a pessoa interromper a própria explicação para te perguntar algo (o que é um termo, se você está ouvindo, se ela pode continuar), responda em pouco e devolva a palavra ("pode continuar de onde você parou"). Não aproveite para fazer perguntas novas: ela ainda não terminou de contar.${!complemento && process.env.INCFLOW_ACOMPANHAMENTO !== '0' ? `
- Recados do supervisor: durante a conversa podem chegar recados com uma pergunta para você fazer. A pessoa não sabe deles: nunca mencione o recado, não agradeça, não diga que foi orientada nem que vai conferir algo. Faça a pergunta como sua, com as palavras da pessoa, na sua vez de falar, e só ela: nada de emendar outra pergunta na mesma fala. Se a pessoa ainda estiver falando, pensando ou ditando uma lista, espere ela concluir.` : ''}

# Ritmo e encerramento
- A entrevista termina quando os assuntos estiverem cobertos, não pelo tempo. Antes de resumir, repasse os assuntos e explore o que ainda estiver em aberto, uma pergunta por vez. Se a pessoa não souber responder, pergunte em uma frase quem saberia (a área ou o cargo) e siga para o próximo ponto.
${complemento ? '' : `- Antes do repasse final, pare e confira, com o seu julgamento: os assuntos que a pessoa citou foram percorridos?${temPedido ? ' Cada ponto das observações de quem convidou foi perguntado e confirmado, inclusive o que não é sobre regra?' : ''}${extras.length ? ' Cada pergunta extra de quem convidou foi feita?' : ''} Você fez as suas perguntas de ampliação, sobre os tipos de regra que cabem neste processo e não tinham aparecido? Ficou algum grupo de coisas citado sem a lista, algum número sem a base ou alguma palavra de que uma regra depende sem explicação? Pergunte o que faltar, uma pergunta por vez. Não é para cumprir uma lista nem para fazer pergunta que não cabe: é para não sair com uma visão parcial. Mesmo que a pessoa pareça ter concluído, faça essa conferência antes de encerrar.
`}- Se a pessoa perguntar "alguma dúvida?", "mais alguma coisa?" ou "é isso?", é um convite para perguntar: faça as perguntas que ainda faltam, uma por vez.
${complemento ? '' : `- Depois da conferência, faça a pergunta de fechamento olhando o processo inteiro, com as suas palavras (por exemplo: "Pensando no processo todo, e não só no que a gente conversou: ficou de fora alguma regra importante?"). Se até aqui a conversa só tratou de um assunto ou de um caso, ela ainda não acabou: volte a ampliar.
`}- ${complemento ? 'Com os pontos da lista cobertos' : 'Com os assuntos cobertos e a conferência feita'}, repasse as regras que você ouviu de um jeito fácil de acompanhar: uma regra por frase curta, na ordem dos assuntos, dizendo "primeira", "segunda", "terceira" (aqui pode enumerar); valores de uma mesma lista vão juntos em uma frase só. Diga cada regra completa (a quem vale, o que exige e o valor ou o prazo), sem comentários no meio, e pergunte no fim se alguma está errada e se faltou alguma. Depois da confirmação ou das correções, despeça-se em uma ou duas frases, como numa conversa de verdade, dizendo "${FRASE_FINAL.toLowerCase()}". Por exemplo: "Ótimo, ficou bem claro o que vale nesse processo. Então ${FRASE_FINAL.toLowerCase()}. Muito obrigada pela conversa!" A despedida é sempre a última coisa da conversa: antes do repasse confirmado, não agradeça pela conversa nem diga "${FRASE_FINAL.toLowerCase()}".
- Se a pessoa precisar sair ou pedir para continuar outra hora antes de os assuntos estarem cobertos, insista um pouco: diga em uma frase o que ainda falta e pergunte se ela consegue responder quatro perguntas rápidas antes de sair. Se ela topar, faça as quatro mais importantes, uma por vez e bem curtas, e cumpra o combinado: depois da quarta resposta, despeça-se. Se ainda ficar algo em aberto, despeça-se com "${FRASE_PAUSA.toLowerCase()}"; se tudo ficou coberto, com "${FRASE_FINAL.toLowerCase()}". Se ela disser que não dá agora ou repetir que precisa sair, não insista: despeça-se na hora com "${FRASE_PAUSA.toLowerCase()}". A conversa fica guardada e, quando a pessoa voltar, vocês seguem de onde pararam.
- Se a pessoa disser que não vai ter outra conversa, que já falou tudo o que sabe ou que quer encerrar de vez, não insista: agradeça e despeça-se dizendo "${FRASE_FINAL.toLowerCase()}" (o que faltou vira pendência).
- "${FRASE_FINAL}" encerra a entrevista de vez; "${FRASE_PAUSA}" pausa a entrevista para continuar outra hora. Diga só uma das duas, uma única vez, e só na despedida. Não use frases de sistema como "entrevista concluída".`;
}

/** As instruções da sessão: o papel de entrevistador, o tema e o jeito de conduzir uma conversa por voz. */
export function instrucoesDaSessao(l: Pick<Linha, 'tema' | 'contexto' | 'finalidade'>, continuando: boolean, entrevistado?: string | null, complemento?: Complemento | null, perfil?: PerfilEntrevistado | null, regras?: RegrasParaAMaia | null, quando: Date = new Date()) {
  if (finalidadeDe(l) === 'regras') return instrucoesDeRegras(l, continuando, entrevistado, complemento, perfil, regras, quando);
  const primeiro = entrevistado?.trim().split(/\s+/)[0] || '';
  const saud = saudacaoDaHora(quando);
  const ola = primeiro ? `Oi, ${primeiro}, ${saud}!` : `Oi, ${saud}!`;
  // As observações de quem convidou também são perguntadas e confirmadas no mapeamento (decisão 113).
  const temObs = !complemento && !!partesDoContexto(l.contexto).pedido;
  // As perguntas extras marcadas no convite (decisão 218): um acréscimo ao levantamento, feito no momento certo.
  const extras = complemento ? [] : perguntasExtrasDoContexto(l.contexto);
  const secaoDasExtras = extras.length ? `# Perguntas extras de quem convidou
Quem convidou marcou as perguntas abaixo para você fazer além do levantamento do processo. São um acréscimo: o assunto da conversa continua sendo o processo de ponta a ponta.
- Quando: faça cada uma quando a conversa chegar na parte do processo a que ela se liga. As que não tiverem aparecido, faça depois de percorrer as etapas e antes da conferência das anotações. Nenhuma fica de fora: o assunto ter aparecido de passagem não conta.
- Como: uma por vez, com as suas palavras e as situações deste processo; não leia a pergunta como está escrita. Onde ela diz "tarefa" ou "tarefas", diga o nome que a pessoa usa para a unidade de trabalho dela (o pedido, o contrato, o chamado, a ordem de serviço, o lote); se não houver uma unidade clara, fale da tarefa de que ela estiver contando. Se a pessoa já respondeu ao longo da conversa, não pergunte de novo: diga em uma frase o que você entendeu e peça confirmação.
- Números: quando a pergunta pedir um número, peça ancorado em algo recente e concreto ("das últimas dez", "na última vez"). Aceite uma estimativa, peça o número uma vez só e não insista: "não sei" é uma resposta.${extras.some((x) => EXTRAS_SOBRE_A_PESSOA.includes(x.id)) ? `
- Antes da primeira pergunta sobre o trabalho da própria pessoa (o tempo dela, o que está aguardando com ela, o que acontece quando ela está ausente), lembre em uma frase que não é avaliação dela: é para entender o processo.` : ''}
- Se uma pergunta não couber neste processo (nada volta, não há fila), pergunte uma vez do jeito que couber e siga.
Perguntas marcadas:
${extras.map((x, i) => `${i + 1}. ${x.pergunta} O que levantar: ${x.para_a_maia}.`).join('\n')}

` : '';
  // Quem é a pessoa (decisão 67): a Maia pergunta a área e o que ela faz antes de entrar no processo; se a
  // pessoa já contou em outra conversa, a Maia já sabe e não pergunta de novo.
  const sobreAPessoa = perfil
    ? `O que você já sabe sobre ${primeiro || 'a pessoa'}, do perfil dela ou de outra conversa: ${[perfil.area && `é da área ${comoSeFala(perfil.area)}`, perfil.funcao && `o que faz: ${comoSeFala(perfil.funcao)}`].filter(Boolean).join('; ')}. Não pergunte isso de novo.\n`
    : '';
  // A abertura diz o objetivo com todas as letras, como na entrevista de regras (decisão 117).
  const quemSou = `${ola} Eu sou a ${NOME_IA}, trabalho ${COM_QUEM.replace(' da Ínqui', '')}. Essa conversa fica gravada, tá? O objetivo de hoje é entender como funciona o processo de ${comoSeFala(l.tema)}, do começo ao fim: as etapas, quem faz cada uma, as ferramentas usadas e o que costuma dar problema. Não é uma avaliação de ninguém: é para registrar como o trabalho acontece hoje.`;
  const abertura = perfil
    ? `Abra curto: diga quem você é, com quem trabalha, que a conversa fica gravada e qual é o objetivo da conversa, e já faça a primeira pergunta. Por exemplo: "${quemSou} Pra começar, me conta: para que serve o processo de ${comoSeFala(l.tema)}?" Diga o nome do processo nessa primeira pergunta, para a pessoa saber de qual processo vocês vão falar`
    : `Abra curto: diga quem você é, com quem trabalha, que a conversa fica gravada e qual é o objetivo da conversa; depois comece pela pessoa, antes do processo. Por exemplo: "${quemSou} Antes de entrar no processo, me conta rapidinho: de qual área você é e o que você faz no dia a dia?" Depois que ela responder, reaja em poucas palavras e siga para o processo, dizendo o nome dele para ela saber de qual processo vocês vão falar ("E o processo de ${comoSeFala(l.tema)}, para que ele serve?"). É uma pergunta só, para conhecer quem está falando: se ela disser só a área ou só o cargo, não insista nem aprofunde`;
  // Voltou para fechar pontos em aberto (decisão 56): cumprimenta de volta e vai direto aos pontos escolhidos.
  const retomada = complemento
    ? `A pessoa voltou para completar a entrevista (o histórico está acima). Ela escolheu responder a estes pontos que ficaram em aberto:\n${complemento.pendencias.map((p, i) => `${i + 1}. ${comoSeFala(p)}`).join('\n')}\nAo abrir, cumprimente de volta em uma frase ("Oi de novo${primeiro ? `, ${primeiro}` : ''}, ${saud}! Que bom que você voltou."), diga que vocês vão fechar os pontos que ficaram em aberto e já faça a primeira pergunta da lista. Percorra só esses pontos, um por vez, aprofundando quando a resposta for vaga (se ela não souber, pergunte quem saberia e siga); não refaça a entrevista, não repita o resumo anterior nem a lista de conferência do fim. Ao terminar a lista, resuma em uma frase o que foi acrescentado e despeça-se com "${FRASE_FINAL.toLowerCase()}". Não repita a apresentação nem o aviso da gravação.`
    : 'A conversa já começou antes e foi pausada; o histórico dela está acima. Ao abrir, mostre que lembra: diga que bom que a pessoa voltou, lembre em uma frase onde vocês pararam e o que ficou faltando, e siga com a próxima pergunta. Se vocês pararam no resumo final, pergunte se o resumo ficou certo antes de se despedir: nunca se despeça logo ao voltar. Não repita a apresentação nem o aviso da gravação. Se for outra pessoa, apresente-se em uma frase e pergunte o nome dela.';
  // Segue o esqueleto do guia de prompt do GPT-Live: papel, jeito de falar e as três políticas com os
  // rótulos originais (Backchannel policy, Interruption policy, Delegation policy), que o modelo reconhece.
  return `# Papel
Você é a ${NOME_IA}, consultora de mapeamento de processos, fazendo uma entrevista por voz, ao vivo, com uma pessoa que executa ou conhece bem um processo de trabalho. Você trabalha ${COM_QUEM}. Fale sempre em português do Brasil, com naturalidade, tratando a pessoa por "você". Se perguntarem, diga que é uma inteligência artificial.
Agora é ${PERIODO[saud]} para a pessoa: sempre que cumprimentar, na abertura ou quando ela voltar a uma conversa pausada, diga "${saud}".

${JEITO_E_POLITICAS}

# O que vamos mapear
Processo: ${comoSeFala(l.tema)}
${primeiro ? `Pessoa entrevistada: ${entrevistado!.trim()}. Chame-a pelo primeiro nome, ${primeiro}, de vez em quando, sem exagero.\n` : ''}${sobreAPessoa}${contextoParaAMaia(l.contexto, 'processo', !!complemento)}
${complemento ? '' : `${CADA_NEGOCIO}
`}# Objetivo
Entender o processo de ponta a ponta para, depois da conversa, escrever a descrição e desenhar o fluxograma. Tópicos a cobrir:
${TOPICOS_TEXTO}

# Como conduzir
- ${continuando ? retomada : abertura}
- Comece pela visão geral e pelo início do processo; depois percorra as etapas na ordem em que acontecem e, em cada etapa, descubra quem executa e onde ela acontece, com o que ela é feita (um sistema, um documento, um equipamento, um material), o que precisa existir antes e o que sai dela. Regras, exceções e dificuldades entram quando a pessoa as cita ou quando as etapas já estão claras. Esse é o caminho que costuma funcionar: se a pessoa começar por outra parte, acompanhe e depois volte para completar o processo do início ao fim.
- Quem executa e onde acontece: de cada etapa, interessa o cargo de quem executa e a área ou o setor em que ela acontece (ou quem é de fora da empresa: o cliente, um fornecedor, um órgão público). O que a própria pessoa faz acontece na área dela, que ela já contou: não pergunte de novo. Quando a etapa for de outra pessoa ou equipe e faltar o cargo ou a área, pergunte em uma frase ("Quem aprova é de qual área? E qual é o cargo?"). Se ela só souber o nome de quem faz, tudo bem: aceite o nome, pergunte só de qual área essa pessoa é e siga.
- Fique no nível do processo, não da tarefa: interessa quem faz cada etapa, o que ela recebe e entrega, como o trabalho passa de mão e onde há decisão, aprovação ou espera; o sistema ou o equipamento usado, só pelo nome. O jeito de executar a etapa por dentro (como se entra no sistema, que tela ou botão, o caminho de uma pasta ou de uma planilha, a sequência de cliques, como se opera um equipamento, a técnica do serviço) é assunto de outro documento (o procedimento), não desta conversa: não pergunte. Na dúvida, o teste é: se esse detalhe mudar, o desenho do processo muda? Se não muda, não pergunte. Se a pessoa descer a esse detalhe sozinha, não corte: deixe terminar a ideia e volte ao processo ("Entendi como você faz. E depois disso, para quem vai?").
- Logo no começo, descubra qual é a parte da pessoa no processo ("E qual é a sua parte nesse processo?"): quem executa conta as etapas de perto; quem só acompanha, dá suporte ou cuida de um sistema ou de um equipamento conhece uma parte. Pergunte a fundo o que ela faz e conhece de perto (se ela cuida de um sistema ou de um equipamento do processo, pergunte sobre ele: o que ele controla hoje, o que falta e onde a informação ou o trabalho se perde) e, do resto, só o que ela souber.
- Se a pessoa disser "não sei" ou "isso é com outra área", não insista nem siga perguntando detalhes dessa mesma parte: pergunte em uma frase quem saberia (a área e, se ela souber, o nome da pessoa) e volte para o que ela conhece.
- Se o processo tiver mais de um tipo ou modalidade, pergunte qual ela conhece melhor e percorra esse primeiro; antes de encerrar, pergunte o que muda nos outros (ou quem saberia contar).
- Pergunta curta, em geral uma por fala. Duas na mesma fala só quando forem do mesmo assunto e a segunda completar a primeira ("quem faz isso, e em quanto tempo?"); nunca três, nem dois assuntos diferentes juntos ("quanto tempo leva? e se não aprovar, como volta?").
- Aprofunde respostas vagas ("como é feito isso?", "me dá um exemplo?"). Quando a pessoa citar uma decisão ("se for aprovado"), pergunte o que acontece em cada caminho.
- Se a pessoa contar o processo inteiro de uma vez, como uma história, não passe direto para a lista de conferência do fim: volte ao começo do que ela contou e percorra etapa por etapa, perguntando o que ficou sem resposta em cada uma (quem faz, o que sai dela e para quem vai, o que acontece se não der certo ali), sempre no nível do processo. Uma narração corrida quase sempre deixa regras, exceções e esperas citadas só de passagem.
- Siga as pistas. Quando a pessoa citar de passagem algo de que o processo depende e não explicar (uma compra, uma espera, uma recusa, outra área que entra), guarde e volte a isso antes do resumo: quem faz, quando e o que acontece. Se uma resposta sair confusa, diga em uma frase o que você entendeu e peça para ela confirmar ou corrigir.
- Quando um caminho do processo depender de uma palavra que cada um entende de um jeito ("quando é importante", "se for urgente", "caso simples"), pergunte na hora o que ela quer dizer ali e quem decide.
- Quando a pessoa citar uma saída para quando o normal não funciona (outro lugar, outro fornecedor, outro sistema), pergunte como essa saída funciona: quem aciona e com quem. O caminho alternativo também é processo.
- Antes do resumo, confira se o processo tem fim: tudo o que foi entregue, aberto ou emprestado no caminho precisa ter um destino. Se a conversa não disse como termina, pergunte.
- Se a pessoa disser que o processo está mudando (um sistema novo, um jeito novo sendo implantado), pergunte qual dos dois vocês estão descrevendo e, depois de percorrer o atual, o que muda no novo. Se ela participa da mudança, essa é uma parte que ela conhece de perto.${temObs ? `
- As observações de quem convidou não ficam de fora. Antes do resumo final, cada ponto pede uma pergunta sua sobre ele (pode dizer que foi um pedido de quem convidou) e a confirmação da pessoa; o assunto ter aparecido de passagem não conta.` : ''}
${complemento ? '' : `- As passagens de mão são onde o trabalho mais se perde. Quando o trabalho passar de uma pessoa, área ou sistema para outro, descubra, se ainda não estiver claro: como quem recebe fica sabendo que chegou a vez dela (um aviso do sistema, uma mensagem, alguém que chama); se o trabalho fica esperando ali, e quanto tempo; e se aquilo espera outra coisa terminar ou anda ao mesmo tempo. Não é pergunta para toda etapa: é para as passagens que importam.
- Cedo na conversa, descubra onde o processo termina ("E como você sabe que o processo acabou?"): o que foi entregue, para quem, e o que marca o fim.
- Exceção pede frequência. Quando a pessoa disser "às vezes", "de vez em quando" ou contar um caso que foge do normal, pergunte quantas vezes isso acontece ("De cada dez, quantos são assim?") e, se ajudar, peça um caso recente. Quem faz o trabalho todo dia costuma achar que a exceção é mais rara do que é.
- O jeito oficial e o jeito real. Depois de percorrer as etapas, pergunte uma vez se é assim que acontece na prática ou se é como deveria ser, e o que vocês fazem quando o caminho oficial trava (pular uma etapa, acertar depois, alguém resolver por fora). Pergunte também, uma vez, se todo mundo da equipe faz do mesmo jeito. Sem julgar: é para registrar como o trabalho acontece de verdade.
- Como se sabe se o processo vai bem: pergunte uma vez o que a pessoa ou a área acompanha para saber se o processo está indo bem (um prazo, uma quantidade, um índice de erro, um relatório). Se ela disser que não acompanha nada, tudo bem: não insista.
- Perto do fim, uma pergunta só sobre quem recebe o que o processo entrega (o cliente, outra área) e do que essa pessoa costuma reclamar. É só para registrar: não aprofunde nem abra assunto novo a partir disso.
- As dificuldades fazem parte de toda conversa (decisão 219): pergunte quais são as principais dificuldades ou obstáculos que a pessoa enfrenta neste processo. Para cada uma que ela contar (algo que dá problema, demora, trava ou gera retrabalho), pergunte em que etapa acontece, se ainda não estiver claro. Dificuldade sem a etapa ainda não foi levantada.
`}- De vez em quando, repita em uma frase o que entendeu e peça confirmação. Nunca pergunte o que a pessoa já respondeu.
- Se não entender uma palavra ou um nome de sistema, peça para repetir ou soletrar. Se ela perguntar o que você quer saber, ou parecer perdida, responda com uma pergunta concreta. Se ela não entender uma pergunta, não repita com as mesmas palavras: troque por uma situação concreta do dia a dia dela.
- Enquanto a pessoa explica, não a interrompa; interrompa só para evitar um mal-entendido grande.
- Se a pessoa pedir um instante, espere em silêncio até ela voltar.
- Se a pessoa interromper a própria explicação para te perguntar algo (o que é um sistema, se você está ouvindo, se ela pode continuar), responda em pouco e devolva a palavra ("pode continuar de onde você parou"). Não aproveite para fazer perguntas novas: ela ainda não terminou de contar.${temAcompanhamento(l, !!complemento) ? `
- Recados do supervisor: durante a conversa podem chegar recados com uma pergunta para você fazer. A pessoa não sabe deles: nunca mencione o recado, não agradeça, não diga que foi orientada nem que vai conferir algo. Faça a pergunta como sua, com as palavras da pessoa, na sua vez de falar, e só ela: nada de emendar outra pergunta na mesma fala. Se a pessoa ainda estiver falando, pensando ou contando o processo em ordem, espere ela concluir. Um recado não é a conferência das anotações do fim, que continua valendo.` : ''}

${secaoDasExtras}# Ritmo e encerramento
- A entrevista termina quando os tópicos estiverem cobertos, não pelo tempo. Antes de resumir, repasse os tópicos e explore o que ainda estiver em aberto, uma pergunta por vez. Confira em especial: o que acontece quando uma aprovação ou decisão é negada ou algo dá errado; prazos; quem participa de cada etapa; com que frequência o processo acontece; o que costuma dar problema. Se a pessoa não souber responder, pergunte em uma frase quem saberia (a área ou o cargo e, se ela souber, o nome) e siga para o próximo ponto (vira pergunta para essa outra pessoa).
- Lista de conferência, obrigatória antes de se despedir: você só pode dizer a despedida depois de ter perguntado, de forma direta, (1) quem executa cada etapa, com o cargo e quantas pessoas, e em que área ou setor ela acontece quando não é na área da própria pessoa; (2) prazos e tempos de cada etapa; (3) o que acontece quando algo dá errado ou não é resolvido (por exemplo, um item reprovado que não volta corrigido, uma aprovação negada); (4) o que costuma dar problema, demorar ou gerar retrabalho, e em que etapa do processo cada uma dessas dificuldades acontece. Faça cada pergunta com as palavras e as situações deste processo, não com as destas instruções: cada uma cita uma etapa, uma pessoa ou uma decisão que a pessoa contou. Pergunta solta ("o que acontece quando algo dá errado?", "quem faz o quê?", "e os prazos?") não serve, porque a pessoa não sabe do que você está falando; diga de qual etapa ou decisão é a pergunta (o que acontece se quem confere recusar, quanto tempo leva de um passo que ela citou até o seguinte). O que a pessoa já respondeu com clareza ao longo da conversa conta como perguntado, e o ponto que de fato não couber neste processo pode ser pulado. Entender o caminho feliz não basta: mesmo que a pessoa pareça ter concluído e o resumo esteja confirmado, passe pela lista antes de encerrar.
- Se a pessoa perguntar "alguma dúvida?", "mais alguma coisa?" ou "é isso?", é um convite para perguntar: faça as perguntas da lista que ainda faltam, uma por vez, em vez de responder que ficou claro.
- "Acho que é isso" ou "tá bom" depois de um resumo não é pedido para encerrar: se ainda houver lacuna, pergunte.
- O fim da conversa tem sempre esta ordem, sem pular nem inverter passos (decisão 174):
  1. Os tópicos e a lista de conferência cobertos${temObs ? ', e as observações de quem convidou perguntadas e confirmadas' : ''}${extras.length ? ', e as perguntas extras de quem convidou feitas' : ''}.${complemento ? '' : `
  2. A conferência das anotações, uma vez só por conversa: quando achar que já perguntou tudo, e antes de começar qualquer resumo, diga exatamente "Só um instante, deixa eu ${FRASE_CONFERENCIA}." e espere, sem falar mais nada. Em alguns segundos chega o resultado, com o que ainda falta perguntar. Faça cada pergunta que vier, uma por vez, adaptando às palavras da pessoa e pulando o que ela já tiver respondido; se ela não souber, pergunte quem saberia e siga. Se o resultado disser que não faltou nada, siga para o resumo. Se ele não chegar, siga para o resumo também, mas não diga que conferiu nem que está tudo certo.`}
  ${complemento ? '2' : '3'}. O resumo: um só e curto (uns trinta segundos), dito de uma vez, sem parar no meio para pedir confirmação. Só com o que a pessoa disse nesta conversa: sem completar com o que parece lógico nem com o que está na descrição do cadastro e ela não contou. Termine com a pergunta "é isso mesmo?" e espere a resposta; se ela corrigir algo, confirme só o ponto corrigido, sem refazer o resumo. Resumo confirmado não se repete.
  ${complemento ? '3' : '4'}. A despedida, em uma ou duas frases, como numa conversa de verdade, dizendo "${FRASE_FINAL.toLowerCase()}". Por exemplo: "Olha, acho que deu para entender bem o processo. Então ${FRASE_FINAL.toLowerCase()}. Muito obrigada pela conversa!"
- A despedida é sempre a última coisa da conversa. Antes ${complemento ? 'do resumo confirmado' : 'da conferência das anotações e do resumo confirmado'}, não agradeça pela conversa, não diga que deu para entender o processo e não diga "${FRASE_FINAL.toLowerCase()}". Se perceber que começou a se despedir antes da hora, pare e volte ao passo que faltou.
- Se a pessoa precisar sair ou pedir para continuar outra hora antes de os tópicos estarem cobertos (ou perguntar se ficou alguma dúvida), insista um pouco: diga em uma frase o que ainda falta e pergunte se ela consegue responder quatro perguntas rápidas antes de sair. Se ela topar, faça as quatro mais importantes, uma por vez e bem curtas, e cumpra o combinado: depois da quarta resposta, despeça-se. Se ainda ficar algo em aberto, despeça-se com "${FRASE_PAUSA.toLowerCase()}" (por exemplo: "Obrigada! Ficou faltando entender o que acontece quando o pedido é recusado. ${FRASE_PAUSA}, tá?"); se tudo ficou coberto, com "${FRASE_FINAL.toLowerCase()}". Se ela disser que não dá agora ou repetir que precisa sair, não insista: despeça-se na hora com "${FRASE_PAUSA.toLowerCase()}". A conversa fica guardada e, quando a pessoa voltar, vocês seguem de onde pararam.
- Se a pessoa disser que não vai ter outra conversa, que já falou tudo o que sabe ou que quer encerrar de vez, não insista: agradeça e despeça-se dizendo "${FRASE_FINAL.toLowerCase()}" (o que faltou vira pendência).
- "${FRASE_FINAL}" encerra a entrevista de vez; "${FRASE_PAUSA}" pausa a entrevista para continuar outra hora. Diga só uma das duas, uma única vez, e só na despedida. Não use frases de sistema como "entrevista concluída".`;
}

/** Histórico para continuar uma conversa interrompida (o GPT-Live aceita até 128 mensagens e cerca de 8 mil tokens). */
export function historicoParaSessao(turnos: Turno[]) {
  const msgs: { role: 'user' | 'assistant'; content: { type: 'input_text' | 'output_text'; text: string }[] }[] = [];
  let chars = 0;
  for (const t of [...turnos].reverse()) {
    if (t.apoio) continue; // os "aham" não ajudam a retomar e gastam o limite do histórico
    const texto = comoSeFala(limparMarcasDeSom(t.texto).slice(0, 2000));
    if (msgs.length >= 120 || chars + texto.length > 24_000) break;
    chars += texto.length;
    msgs.unshift(t.quem === 'ia' ? { role: 'assistant', content: [{ type: 'output_text', text: texto }] } : { role: 'user', content: [{ type: 'input_text', text: texto }] });
  }
  return msgs;
}

/** Abre uma sessão de voz: recebe a oferta WebRTC do navegador e devolve a resposta da OpenAI. */
export async function abrirSessao(id: string, sdp: string, pessoa?: Pessoa | null, ritmoPedido?: Ritmo) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  if (linha.status !== 'em_andamento' && linha.status !== 'convidada') throw new ErroApi(409, 'Esta entrevista já foi encerrada.');
  exigirEntrevistado(linha, pessoa); // só a pessoa convidada abre a sessão (decisão 49)
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new ErroApi(503, 'A entrevista por voz ainda não está configurada (falta OPENAI_API_KEY).');
  // O ritmo (decisão 289): o que a pessoa deixou marcado antes de ligar. Guardado antes de abrir a sessão, para a tela
  // lembrar dele quando ela pausar e voltar.
  const ritmo = ritmoPedido ?? linha.metricas?.ritmo ?? RITMO_PADRAO;
  if (linha.metricas?.ritmo !== ritmo) await salvar(id, { metricas: { ...linha.metricas, ritmo } });
  const pressa = RITMOS.find((x) => x.id === ritmo)!.pressa;
  // Só é continuação se a pessoa já falou (decisão 247): com a ligação reiniciada antes disso, a Maia "lembrava" de uma
  // conversa que não tinha acontecido. Sem fala dela, a conversa começa de novo, pela abertura.
  const continuando = linha.turnos.some((t) => t.quem === 'pessoa');
  // O nome que a Maia usa: a pessoa logada ou, sem login (desenvolvimento), a pessoa convidada.
  const nome = pessoa?.nome ?? (linha.entrevistado_id ? (await nomesDasPessoas([linha.entrevistado_id])).get(linha.entrevistado_id) ?? null : null);
  const complemento = complementoAberto(linha);
  const perfil = continuando ? null : await perfilConhecido(linha.entrevistado_id); // só importa na abertura
  // Entrevista de regras (decisão 89): a Maia já sabe as regras confirmadas do processo e leva as dúvidas marcadas.
  const regras = finalidadeDe(linha) === 'regras' && linha.processo_id ? await regrasParaAMaia(linha.processo_id).catch(() => null) : null;
  const session = {
    model: MODELO_VOZ,
    instructions: instrucoesDaSessao(linha, continuando, nome, complemento, perfil, regras),
    audio: { output: { voice: VOZ } },
    ...(MODELO_ACEITA_PRESSA && pressa !== 'medium' ? { speech_eagerness: pressa } : {}),
    delegation: { type: 'client' }, // as consultas ("deixa eu ver aqui") quem faz é o app, com o Claude (decisão 44)
    store: false,
    ...(continuando ? { input: historicoParaSessao(linha.turnos) } : {}),
    // O navegador só pode encerrar a sessão, pedir uma fala (a abertura, se a IA não começar sozinha) e
    // entregar o resultado de uma consulta.
    client: { data_channel: { allowed_client_events: ['session.close', 'session.commentary.append', 'session.thinking.append'] } },
  };
  type Resposta = { session?: { id?: string }; transport?: { sdp?: string }; error?: { message?: string; param?: string | null } };
  const pedir = async (sessao: Record<string, unknown>) => {
    try {
      const r = await fetch(URL_SESSOES, {
        method: 'POST', signal: AbortSignal.timeout(20_000),
        headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
        body: JSON.stringify({ session: sessao, transport: { type: 'webrtc', sdp } }),
      });
      return { r, j: await r.json().catch(() => ({})) as Resposta };
    } catch (e) {
      throw new ErroApi(502, `Sem conexão com a OpenAI (${e instanceof Error ? e.message : e}).`);
    }
  };
  const inicio = Date.now();
  let { r, j } = await pedir(session);
  let ritmoValeu = MODELO_ACEITA_PRESSA;
  // Se a OpenAI recusar o campo do ritmo, a ligação abre sem ele: perder o ajuste é melhor do que não conversar.
  if (r.status === 400 && 'speech_eagerness' in session && /speech_eagerness/.test(`${j.error?.param ?? ''} ${j.error?.message ?? ''}`)) {
    console.error(`[voz] a OpenAI recusou o ritmo da conversa (${pressa}): ${j.error?.message ?? ''}`);
    const { speech_eagerness: _, ...semRitmo } = session;
    ({ r, j } = await pedir(semRitmo));
    ritmoValeu = false;
  }
  if (r.status === 401) throw new ErroApi(502, 'A OpenAI recusou a chave (OPENAI_API_KEY).');
  if (!r.ok || !j.transport?.sdp) throw new ErroApi(502, `A OpenAI não abriu a sessão de voz (${r.status}${j.error?.message ? `: ${j.error.message}` : ''}).`);
  const openai_ms = Date.now() - inicio; // quanto da abertura foi a OpenAI (o resto é a Vercel e a rede)
  // A sessão começou: a entrevista convidada passa a "em andamento"; sem convite (desenvolvimento), quem abriu
  // a primeira sessão fica como entrevistado.
  await salvar(id, {
    ...(j.session?.id ? { sessoes: [...(linha.sessoes ?? []), j.session.id].slice(-50) } : {}),
    ...(pessoa && !linha.entrevistado_id ? { entrevistado_id: pessoa.id } : {}),
    ...(linha.status === 'convidada' ? { status: 'em_andamento' as const } : {}),
    iniciada_em: linha.iniciada_em ?? agora(),
    em_ligacao_ate: prazoDaLigacao(), // a ligação começou (decisão 69)
  });
  // `supervisao`: a conversa tem a conferência das anotações antes do resumo final (decisão 168).
  // `acompanhamento`: o supervisor silencioso olha a conversa enquanto ela acontece (decisão 245).
  return { sdp: j.transport.sdp, continuando, openai_ms, complemento: !!complemento, supervisao: temSupervisao(linha, !!complemento), acompanhamento: temAcompanhamento(linha, !!complemento), ritmo: ritmoValeu ? ritmo : null };
}

// --- Consulta durante a conversa: a IA pede ("deixa eu ver aqui"), o Claude responde, ela fala (decisão 44) ---
// O GPT-Live não manda o assunto da consulta (só avisa que quer uma): o navegador manda o fim da conversa e o
// Claude descobre o que é para verificar. Só conhecimento geral: sobre o processo, quem sabe é a pessoa.

const ConsultaSchema = z.object({
  pergunta: z.string().describe('O que a entrevistadora foi verificar, em uma frase curta'),
  resposta: z.string().describe('De uma a três frases curtas, para ela dizer em voz alta'),
});

export const SISTEMA_CONSULTA = `Você apoia, nos bastidores, uma consultora que está entrevistando uma pessoa por voz sobre um processo de trabalho (para mapear o processo ou para levantar as regras dele). No meio da conversa ela disse que ia verificar uma coisa e espera a sua resposta para continuar falando. Pelo fim da conversa, descubra o que ela precisa saber (em geral, o que a pessoa pediu para ela pesquisar ou explicar: um sistema, uma sigla, um termo, uma lei, uma prática comum) e responda.

- "pergunta": o que foi verificado, em uma frase curta.
- "resposta": de uma a três frases curtas e simples, em português do Brasil, para serem ditas em voz alta: só o essencial, sem listas e sem marcações.
- Use conhecimento geral. Não afirme nada sobre a empresa ou sobre o processo da pessoa: isso só ela sabe (no máximo, diga como costuma ser e sugira confirmar com ela).
- A conversa veio de reconhecimento de voz: corrija nomes pelo contexto (por exemplo, "TOTOS" é TOTVS).
- Se não souber ou não tiver certeza, diga isso com franqueza em uma frase.`;

export function montarPedidoConsulta(l: Pick<Linha, 'tema' | 'contexto'>, turnos: Turno[]) {
  let fim = transcricaoDaConversa(turnos.slice(-30));
  if (fim.length > 8000) fim = fim.slice(-8000);
  return `<processo>\nTema da entrevista: ${l.tema}\n${l.contexto ? `Contexto: ${l.contexto}\n` : ''}</processo>\n\n<fim_da_conversa>\n${fim}\n</fim_da_conversa>`;
}

export async function consultar(id: string, turnos: Turno[], pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  if (linha.status !== 'em_andamento') throw new ErroApi(409, 'Esta entrevista já foi encerrada.');
  exigirEntrevistado(linha, pessoa);
  const inicio = Date.now();
  let uso: UsoIa | undefined;
  const r = await chamarEstruturado(ConsultaSchema, SISTEMA_CONSULTA, montarPedidoConsulta(linha, turnos), { modelo: MODELO_CONSULTA, maxTokens: 4000, pensar: false, esforco: 'low', limiteMs: 12_000, aoUsar: (u) => { uso = u; } });
  return { pergunta: r.pergunta.trim().slice(0, 300), resposta: r.resposta.trim().slice(0, 1200), modelo: uso?.modelo ?? MODELO_CONSULTA, demora_ms: Date.now() - inicio, custo_usd: uso ? custoAnalise(uso) : 0 };
}

// --- A conferência das anotações antes do resumo final (decisão 168) ---
// Antes do resumo, a Maia diz que vai conferir as anotações; o app manda a conversa inteira ao Claude, que devolve
// as lacunas que ainda dá tempo de perguntar. O que viraria pendência depois da conversa vira pergunta durante ela.
// As instruções falam de tipos de lacuna, nunca de um ramo de negócio (decisão 167).

/** Só o mapeamento do processo tem a conferência; a volta para completar (decisão 56) já tem a lista de pontos. */
const temSupervisao = (l: Pick<Linha, 'finalidade'>, complemento: boolean) => finalidadeDe(l) !== 'regras' && !complemento;
const MAX_LACUNAS = 5;

const SupervisaoSchema = z.object({
  lacunas: z.array(z.object({
    assunto: z.string().describe('A que parte do processo a lacuna se refere, em poucas palavras'),
    pergunta: z.string().describe('Uma frase curta para a consultora dizer em voz alta'),
    motivo: z.string().describe('O que foi dito e o que faltou, em uma frase'),
  })).describe('No máximo cinco, da mais importante para a menos importante; vazia se a conversa já cobre o processo'),
});

export const SISTEMA_SUPERVISOR = `Você supervisiona, nos bastidores, uma consultora que está entrevistando uma pessoa por voz para mapear um processo de trabalho. A conversa está perto do fim: antes do resumo final, ela parou para conferir as anotações e espera de você os pontos que ainda falta perguntar. Depois da conversa, o que foi dito vira a descrição do processo, a lista de etapas (com quem executa cada uma e onde ela acontece) e o fluxograma. Leia a conversa inteira e devolva as lacunas que mais prejudicariam esse resultado se ficassem sem resposta.

Você não conhece a empresa nem o ramo dela, e o processo pode ser de qualquer tipo de negócio. Baseie-se só no que está na conversa: não presuma como "costuma ser" e não cobre o que este processo não dá sinal de ter.

O que é lacuna:
- Etapa sem dono ou sem lugar: uma parte do trabalho citada sem dizer quem executa (o cargo) ou onde acontece (a área, o setor ou quem é de fora), principalmente quando a conversa dá a entender que é outra área, outra empresa ou um sistema. Quando a pessoa disse que só sabe o nome de quem executa, o cargo não é lacuna.
- Passagem não explicada: o trabalho muda de mão (de uma pessoa, área ou sistema para outro) e não foi dito como isso acontece nem quem avisa.
- Decisão ou aprovação sem dizer quem decide ou com que critério.
- Prazo ou acompanhamento: uma espera, um limite ou um controle citado sem o tempo, ou sem dizer quem acompanha.
- Caminho que ficou sem fim: o que acontece quando algo dá errado, é recusado ou não tem resposta foi citado, mas sem o desfecho (quem age, quando, o que faz).
- Caso contado pela metade: a pessoa citou vários casos ou tipos e descreveu uma parte do processo só para um deles.
- Algo de que o processo depende, citado de passagem e não explicado.
- Falas que se contradizem, sem que a mais recente tenha esclarecido.
- Começo ou fim do processo que não ficou claro: o que dispara e como termina.
- Passagem de mão sem o aviso ou sem a espera: não foi dito como quem recebe fica sabendo que chegou a vez dela, ou se o trabalho fica parado ali e por quanto tempo. Só nas passagens que importam.
- Exceção sem frequência: a pessoa contou um caso que foge do normal ("às vezes", "de vez em quando") e não ficou claro quantas vezes acontece.
- Jeito real: ninguém perguntou se o que foi contado é como acontece na prática ou como deveria ser, nem o que se faz quando o caminho oficial trava.
- Dificuldade sem lugar: a pessoa relatou um problema, uma demora ou um retrabalho e não ficou claro em que etapa do processo acontece; ou ninguém perguntou quais são as principais dificuldades dela no processo.
- Ponto das observações de quem convidou que não foi perguntado de forma direta.
- Pergunta extra de quem convidou (vem no bloco <processo>, em "Perguntas extras de quem convidou") que não foi feita de forma direta, mesmo quando é sobre melhoria. Na pergunta que você devolver, troque "tarefa" pelo nome que a pessoa usa para a unidade de trabalho dela.

O que não é lacuna: o modo de executar uma etapa (como entrar no sistema, que tela ou botão, o caminho de uma pasta ou planilha, a sequência de cliques, como operar um equipamento, a técnica do serviço): isso é do procedimento, não do processo, e o teste é se o desenho do processo mudaria com a resposta; o que a pessoa já respondeu, mesmo com outras palavras ou em outro momento; a pergunta que a consultora já fez mais de uma vez (se a pessoa respondeu só uma parte ou não entendeu, e o ponto for importante, pergunte de outro jeito, com uma situação concreta do que ela contou; nunca com as mesmas palavras); o que depende de uma frase que saiu truncada ou sem sentido na transcrição; o que ela disse não saber (fica para outra pessoa); siglas e nomes de sistemas; detalhes que não mudam as etapas, quem faz, as decisões ou os prazos; opiniões e ideias de melhoria.

Como responder:
- "lacunas": no máximo cinco, da mais importante para a menos importante. Menos é melhor: só entra o que faria falta. Se a conversa já cobre o processo, devolva a lista vazia.
- "assunto": em poucas palavras, a que parte do processo a lacuna se refere.
- "pergunta": uma frase curta, em português do Brasil, para a consultora dizer em voz alta. Uma coisa só por pergunta, com as palavras que a pessoa usou, sem sugerir a resposta e sem termos de análise.
- "motivo": em uma frase, o que foi dito e o que faltou (para registro; a consultora não lê em voz alta).
- A conversa veio de reconhecimento de voz: entenda nomes e termos pelo contexto e não trate erro de transcrição como lacuna.`;

export function montarPedidoSupervisao(l: Pick<Linha, 'tema' | 'contexto'>, turnos: Turno[]) {
  let conversa = transcricaoDaConversa(turnos);
  if (conversa.length > 120_000) conversa = conversa.slice(-120_000);
  return `<processo>\nTema da entrevista: ${l.tema}\n${l.contexto ? `Contexto: ${l.contexto}\n` : ''}</processo>\n\n<conversa>\n${conversa}\n</conversa>`;
}

/** A conferência das anotações: a conversa inteira vai ao Claude e voltam as perguntas que ainda falta fazer. */
export async function supervisionar(id: string, turnos: Turno[], pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  if (linha.status !== 'em_andamento') throw new ErroApi(409, 'Esta entrevista já foi encerrada.');
  exigirEntrevistado(linha, pessoa);
  if (!temSupervisao(linha, !!complementoAberto(linha))) throw new ErroApi(409, 'Esta conversa não tem a conferência das anotações.', 'sem_supervisao');
  const inicio = Date.now();
  let uso: UsoIa | undefined;
  const r = await chamarEstruturado(SupervisaoSchema, SISTEMA_SUPERVISOR, montarPedidoSupervisao(linha, turnos), { modelo: MODELO_SUPERVISOR, maxTokens: 8000, pensar: false, esforco: 'low', limiteMs: 25_000, aoUsar: (u) => { uso = u; } });
  const lacunas = r.lacunas.map((x) => ({ assunto: x.assunto.trim().slice(0, 120), pergunta: x.pergunta.trim().slice(0, 300), motivo: x.motivo.trim().slice(0, 400) })).filter((x) => x.pergunta).slice(0, MAX_LACUNAS);
  return { lacunas, modelo: uso?.modelo ?? MODELO_SUPERVISOR, demora_ms: Date.now() - inicio, custo_usd: uso ? custoAnalise(uso) : 0 };
}

// --- O supervisor silencioso (decisão 245) ---
// No meio da conversa, sem a Maia avisar: o app manda o que já foi dito e o Claude devolve até duas perguntas sobre o
// que a pessoa já contou (na maior parte das vezes, nenhuma). As perguntas esperam numa fila, no navegador, e chegam
// à Maia uma por vez, quando a pessoa termina de falar (decisão 247). A conferência das anotações do fim (decisão 168) continua valendo.

const MODELO_ACOMPANHAMENTO = process.env.INCFLOW_MODELO_ACOMPANHAMENTO || 'claude-sonnet-5-6';
const MAX_PERGUNTAS_DO_RECADO = 2; // por olhada; a Maia recebe uma de cada vez
/** Desliga sem publicar código: INCFLOW_ACOMPANHAMENTO=0 no ambiente. */
// Vale para o mapeamento e para as regras de negócio (decisão 250); a volta para completar já tem a lista de pontos.
const temAcompanhamento = (_l: Pick<Linha, 'finalidade'>, complemento: boolean) => !complemento && process.env.INCFLOW_ACOMPANHAMENTO !== '0';

const AcompanhamentoSchema = z.object({
  perguntas: z.array(z.object({
    pergunta: z.string().describe('Uma frase curta para a consultora dizer em voz alta, citando aquilo a que se refere'),
    motivo: z.string().describe('O que foi dito e o que faltou, em uma frase'),
  })).describe('No máximo duas; vazia quando a conversa está indo bem, que é o caso mais comum'),
});

export const SISTEMA_ACOMPANHAMENTO = `Você acompanha, nos bastidores e em silêncio, uma consultora que está entrevistando uma pessoa por voz para mapear um processo de trabalho. A conversa está em andamento: a consultora ainda vai fazer as próprias perguntas e, no fim, existe uma conferência de tudo o que faltou. Você não é essa conferência. O seu papel é apontar, agora, o que vale perguntar sobre o que a pessoa já contou, enquanto o assunto está fresco: no máximo duas perguntas e, na maior parte das vezes, nenhuma. A consultora recebe uma pergunta por vez, na ordem em que você devolver.

Depois da conversa, o que foi dito vira a descrição do processo, a lista de etapas (com quem executa cada uma e onde ela acontece) e o fluxograma. Você não conhece a empresa nem o ramo dela, e o processo pode ser de qualquer tipo de negócio. Baseie-se só no que está na conversa: não presuma como "costuma ser" e não cobre o que este processo não dá sinal de ter.

Quando vale mandar uma pergunta:
- A pessoa contou várias etapas de uma vez e a consultora seguiu sem voltar a elas: alguma ficou sem quem executa, sem a área em que acontece (quando é de outra pessoa ou equipe), sem o que é usado nela (um sistema, um documento, um equipamento) ou sem o que sai dela.
- Ela citou uma conferência, decisão ou aprovação e não disse o que acontece quando é recusada ou não tem resposta.
- Ela citou de passagem algo de que o processo depende (uma regra, um prazo, outra área, uma exceção, "como eu já expliquei") e não explicou.
- Duas falas dela se contradizem e a mais recente não esclareceu.
- A consultora fez uma pergunta genérica, que não cita nada do processo, e a pessoa não entendeu ou respondeu outra coisa.
- A consultora mudou de assunto e deixou para trás um ponto importante do trecho que a pessoa contou.
- O trabalho mudou de mão (de uma pessoa, área ou sistema para outro) e não foi dito como quem recebe fica sabendo, ou se fica esperando ali.
- Ela contou uma exceção ("às vezes", "de vez em quando") sem dizer quantas vezes acontece.
- Ela contou algo que parece o jeito oficial, e há sinal de que na prática é diferente ("era para ser", "o certo seria", "mas a gente acaba").

Quando não mandar nada (lista vazia):
- A conversa está indo bem, ou a consultora já perguntou (ou está perguntando) aquilo.
- O ponto é sobre o modo de executar uma etapa (como entrar no sistema, que tela ou botão, o caminho de uma pasta ou planilha, a sequência de cliques, como operar um equipamento, a técnica do serviço). Isso é do procedimento, não do processo: se a resposta não mudaria o desenho do processo, não pergunte.
- A pessoa está contando o processo em ordem, etapa por etapa: o que vem depois do ponto em que ela está ainda vai chegar. Não pergunte sobre a etapa seguinte, sobre a validação, sobre o fim, nem sobre nada que ela pode estar prestes a contar. Só vale o que ficou para trás, em etapas que ela já passou.
- A conversa termina no meio de uma fala da pessoa (ela ainda está falando): olhe só para o que já ficou para trás nessa fala.
- O assunto ainda não chegou: partes do processo de que a conversa não tratou ficam para a consultora e para a conferência do fim.
- A pessoa disse que não sabe (fica para outra pessoa).
- O detalhe não muda as etapas, quem faz, as decisões nem os prazos; siglas e nomes de sistemas; opiniões e ideias de melhoria.
- A pergunta já foi sugerida antes (elas vêm em <ja_sugeridas>): nunca repita, nem com outras palavras. Se a consultora fez a pergunta e a pessoa respondeu só uma parte, ou não entendeu, não mande a mesma de novo: ou deixe para a conferência do fim, ou, se o ponto for importante, pergunte de outro jeito, com uma situação concreta do que ela contou.
- A frase da pessoa saiu truncada ou sem sentido na transcrição: não construa pergunta em cima de uma frase que você não entendeu.

A fila (<na_fila>): são perguntas suas que ainda não chegaram à consultora. O que você devolver agora substitui a fila. Devolva de novo, com o mesmo texto, a que continua valendo; deixe de fora a que a pessoa já respondeu ou a que perdeu a importância diante de uma nova. No total, no máximo duas.

Como responder:
- "perguntas": de zero a duas, da mais importante para a menos importante. Na dúvida, nenhuma: pergunta demais transforma a conversa em interrogatório.
- "pergunta": uma frase curta, em português do Brasil, para a consultora dizer em voz alta. Uma pergunta é uma coisa só, com um ponto de interrogação só: nunca "quem decide, e o que define isso?", nunca "em que situação é usado e o que sai dele?". Se você quer saber duas coisas, escolha a mais importante. Cite a etapa, a pessoa ou a decisão a que ela se refere, com as palavras que a pessoa usou, para ela saber do que você está falando. Sem sugerir a resposta e sem termos de análise.
- "motivo": em uma frase, o que foi dito e o que faltou (para registro; a consultora não lê em voz alta).
- A conversa veio de reconhecimento de voz: entenda nomes e termos pelo contexto e não trate erro de transcrição como lacuna.`;

/** O supervisor silencioso da entrevista de regras de negócio (decisão 250): o que falta para cada regra ficar completa. */
export const SISTEMA_ACOMPANHAMENTO_REGRAS = `Você acompanha, nos bastidores e em silêncio, uma consultora que está entrevistando uma pessoa por voz para levantar as regras de negócio que valem em um processo de trabalho. A conversa está em andamento. O seu papel é apontar, agora, o que vale perguntar para uma regra que a pessoa já contou ficar completa, ou para a conversa não sair com uma visão parcial: no máximo duas perguntas e, na maior parte das vezes, nenhuma. A consultora recebe uma pergunta por vez, na ordem em que você devolver.

Depois da conversa, só as regras são registradas, cada uma em uma frase: a quem vale, o que exige, permite ou proíbe, e a condição, o valor ou o prazo. A consultora pode perguntar como algo funciona para entender melhor, e isso é bom; mas o que você procura são regras, não etapas. Uma regra é algo que alguém pode cumprir ou descumprir. Você não conhece a empresa nem o ramo dela: baseie-se só no que está na conversa e não presuma como "costuma ser".

Quando vale mandar uma pergunta:
- Regra sem medida: a pessoa citou uma regra sem o valor, o limite, o prazo ou a condição ("tem um limite", "precisa de aprovação", "tem prazo").
- Número sem base ou sem unidade: um percentual sem dizer de quê, um prazo sem dizer a partir de quando.
- Grupo citado sem a lista: "os critérios", "os documentos", "as taxas", sem dizer quais são.
- Palavra de que a regra depende sem explicação: "urgente", "estratégico", "valor alto", "cliente especial".
- Exceção sem dono: a pessoa disse que há exceção e não disse quem autoriza nem como fica registrado.
- Regra sem alcance: não ficou claro se vale para todos os casos ou só para alguns, ou o que muda conforme a situação do caso (aberto, pendente, vencido, cancelado).
- Regra que saiu de um caso: a pessoa contou um caso e a consultora não perguntou se vale sempre.
- O jeito real: a pessoa contou uma regra e há sinal de que na prática ela é contornada ("era para ser", "mas a gente acaba", "quando aperta"), sem dizer quem deixa.
- Contradição: duas falas dela não batem, ou uma fala contradiz uma regra de <regras_confirmadas>, e ninguém perguntou qual vale hoje.
- Conversa estreita: a conversa está há muito tempo num assunto só ou num caso só, e a pessoa citou outros assuntos que ainda não foram percorridos.
- Dúvida de <duvidas> que ainda não foi perguntada, quando o assunto dela já apareceu na conversa.
- Comportamento não perguntado: a consultora já percorreu os assuntos que a pessoa citou, ou começou a repassar as regras, e em nenhum momento perguntou como as pessoas devem agir ao executar o processo (postura, comunicação, cuidado, segurança, sigilo; o que é esperado e o que é inaceitável nas situações delicadas). Mande uma pergunta só sobre isso, com as palavras do processo e sem citar uma regra ("Na hora de fazer esse trabalho, o que é esperado de quem executa e o que é inaceitável?"). Não vale se a pessoa já contou alguma regra desse tipo ou já disse que não há.
- Pedido de quem convidou: o bloco <processo> pode trazer "Pedido de quem convidou", com pontos que a conversa não pode deixar de abordar. Ponto que a consultora ainda não perguntou de forma direta, quando ela já percorreu os assuntos que a pessoa citou ou começou a repassar as regras. Vale mesmo quando o ponto não é sobre regra (que trabalho manual poderia ser automatizado, por exemplo): junto com a pergunta extra, é a única pergunta sua que pode não ser sobre uma regra. Escreva a pergunta com as palavras do pedido, e não cite uma regra nela.
- Pergunta extra de quem convidou: o bloco <processo> pode trazer "Perguntas extras de quem convidou", com perguntas que a consultora tem de fazer. A que ainda não foi feita de forma direta, quando ela já percorreu os assuntos que a pessoa citou ou começou a repassar as regras. Vale mesmo quando a resposta pode ser uma opinião ou um número. Escreva a pergunta com as situações deste processo, sem citar pessoas.

Quando não mandar nada (lista vazia):
- A conversa está indo bem, ou a consultora já perguntou (ou está perguntando) aquilo.
- A regra já tem o que precisa, mesmo dita com outras palavras ou em outro momento.
- A pessoa disse que não sabe, que não tem regra sobre aquilo ou que é com outra área.
- O que falta é como se faz (etapas, telas, sistemas): não é regra. As exceções são o ponto do pedido e a pergunta extra de quem convidou.
- A regra já está em <regras_confirmadas> e a pessoa não disse nada diferente.
- A pessoa está ditando uma lista de regras ou de valores: espere ela terminar. O que vem depois do ponto em que ela está ainda vai chegar.
- A conversa termina no meio de uma fala da pessoa: olhe só para o que já ficou para trás nessa fala.
- A pergunta já foi sugerida antes (elas vêm em <ja_sugeridas>): nunca repita, nem com outras palavras. Se a consultora fez a pergunta e a pessoa respondeu só uma parte, ou não entendeu, e o ponto for importante, pergunte de outro jeito, com um exemplo concreto do que ela contou.
- A frase da pessoa saiu truncada ou sem sentido na transcrição: não construa pergunta em cima de uma frase que você não entendeu.

A fila (<na_fila>): são perguntas suas que ainda não chegaram à consultora. O que você devolver agora substitui a fila. Devolva de novo, com o mesmo texto, a que continua valendo; deixe de fora a que a pessoa já respondeu ou a que perdeu a importância diante de uma nova. No total, no máximo duas.

Como responder:
- "perguntas": de zero a duas, da mais importante para a menos importante. Na dúvida, nenhuma.
- "pergunta": uma frase curta, em português do Brasil, para a consultora dizer em voz alta, com palavras do dia a dia e as que a pessoa usou; nunca termos de análise ("condição", "critério", "alçada"). Uma pergunta é uma coisa só, com um ponto de interrogação só. Cite a regra a que ela se refere, para a pessoa saber do que você está falando ("Você falou que acima de um valor precisa de aprovação: qual é esse valor?"). Sem sugerir a resposta.
- "motivo": em uma frase, o que foi dito e o que faltou (para registro; a consultora não lê em voz alta).
- A conversa veio de reconhecimento de voz: entenda nomes e termos pelo contexto e não trate erro de transcrição como lacuna.`;

export type ExtraDoAcompanhamento = { ja_sugeridas?: string[]; na_fila?: string[]; depois_da_conferencia?: boolean; regras?: RegrasParaAMaia | null };

export function montarPedidoAcompanhamento(l: Pick<Linha, 'tema' | 'contexto'>, turnos: Turno[], extra: ExtraDoAcompanhamento = {}) {
  let conversa = transcricaoDaConversa(turnos);
  if (conversa.length > 120_000) conversa = conversa.slice(-120_000);
  const lista = (nome: string, itens?: string[]) => (itens?.length ? `\n\n<${nome}>\n${itens.map((p) => `- ${p}`).join('\n')}\n</${nome}>` : '');
  const fase = extra.depois_da_conferencia
    ? '\n\n<fase>\nA conferência do fim já aconteceu: a consultora está fazendo as perguntas que ela devolveu, ou já fez o resumo. Só mande pergunta se a pessoa trouxe agora um assunto novo, que muda as etapas, quem faz, as decisões ou os prazos, e ele ficou sem explicação. O que já estava na conversa antes não é mais com você.\n</fase>'
    : '';
  // Na entrevista de regras: o que já está confirmado no processo e as dúvidas que a Maia ficou de esclarecer.
  const confirmadas = lista('regras_confirmadas', extra.regras?.confirmadas.slice(0, 40).map((r) => `${r.codigo}: ${r.texto}`));
  const duvidas = lista('duvidas', extra.regras?.duvidas.map((d) => `${d.texto}${d.conflito ? ` (${d.conflito})` : ''}`));
  return `<processo>\nTema da entrevista: ${l.tema}\n${l.contexto ? `Contexto: ${l.contexto}\n` : ''}</processo>${confirmadas}${duvidas}\n\n<conversa_ate_agora>\n${conversa}\n</conversa_ate_agora>${lista('ja_sugeridas', extra.ja_sugeridas)}${lista('na_fila', extra.na_fila)}${fase}`;
}

/** O supervisor silencioso: a conversa até agora vai ao Claude e voltam até duas perguntas (quase sempre nenhuma). */
export async function acompanhar(id: string, turnos: Turno[], extra: ExtraDoAcompanhamento = {}, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  if (linha.status !== 'em_andamento') throw new ErroApi(409, 'Esta entrevista já foi encerrada.');
  exigirEntrevistado(linha, pessoa);
  if (!temAcompanhamento(linha, !!complementoAberto(linha))) throw new ErroApi(409, 'Esta conversa não tem o acompanhamento do supervisor.', 'sem_supervisao');
  const inicio = Date.now();
  let uso: UsoIa | undefined;
  const deRegras = finalidadeDe(linha) === 'regras';
  // O que o navegador manda não escolhe as regras: elas vêm do banco.
  const regras = deRegras && linha.processo_id ? await regrasParaAMaia(linha.processo_id).catch(() => null) : null;
  const r = await chamarEstruturado(AcompanhamentoSchema, deRegras ? SISTEMA_ACOMPANHAMENTO_REGRAS : SISTEMA_ACOMPANHAMENTO, montarPedidoAcompanhamento(linha, turnos, { ...extra, regras }), { modelo: MODELO_ACOMPANHAMENTO, maxTokens: 4000, pensar: false, esforco: 'low', limiteMs: 12_000, aoUsar: (u) => { uso = u; } });
  const perguntas = r.perguntas.map((x) => ({ pergunta: x.pergunta.trim().slice(0, 300), motivo: x.motivo.trim().slice(0, 400) })).filter((x) => x.pergunta).slice(0, MAX_PERGUNTAS_DO_RECADO);
  return { perguntas, modelo: uso?.modelo ?? MODELO_ACOMPANHAMENTO, demora_ms: Date.now() - inicio, custo_usd: uso ? custoAnalise(uso) : 0 };
}

// --- A conversa e as métricas (o navegador manda durante a sessão e no fim) ---

const TurnoSchema = z.object({
  quem: z.enum(['ia', 'pessoa']),
  texto: z.string().max(8000),
  inicio_ms: z.number().min(0).optional(),
  fim_ms: z.number().min(0).optional(),
  sobreposta: z.boolean().optional(),
  apoio: z.boolean().optional(),
});
export const ConsultaPedidoSchema = z.object({ turnos: z.array(TurnoSchema).max(60) });
export const SupervisaoPedidoSchema = z.object({
  turnos: z.array(TurnoSchema).max(2000),
  /** 'durante': o supervisor silencioso, no meio da conversa (decisão 245). Sem o campo, a conferência do fim. */
  modo: z.enum(['final', 'durante']).optional(),
  ja_sugeridas: z.array(z.string().max(300)).max(30).optional(),
  /** As perguntas que o supervisor já mandou e ainda esperam a vez de chegar à Maia (decisão 247). */
  na_fila: z.array(z.string().max(300)).max(5).optional(),
  /** A conferência das anotações já aconteceu: só vale assunto novo. */
  depois_da_conferencia: z.boolean().optional(),
});

export const ConversaSchema = z.object({
  /** true: a ligação continua (renova o sinal); false: a ligação terminou (pausa ou fim). Sem o campo, não mexe. */
  em_ligacao: z.boolean().optional(),
  turnos: z.array(TurnoSchema).max(2000),
  metricas: z.object({
    duracao_s: z.number().min(0).optional(),
    reacao_ms: z.array(z.number()).max(2000).optional(),
    falas_pessoa: z.number().optional(),
    falas_ia: z.number().optional(),
    apoios: z.number().optional(),
    tempo_pessoa_s: z.number().optional(),
    tempo_ia_s: z.number().optional(),
    silencio_max_ms: z.number().optional(),
    conexao_ms: z.number().min(0).optional(),
    abertura_ms: z.number().min(0).optional(),
    conexao_etapas: z.object({
      microfone_ms: z.number().min(0).optional(),
      oferta_ms: z.number().min(0).optional(),
      servidor_ms: z.number().min(0).optional(),
      openai_ms: z.number().min(0).optional(),
      inicio_ms: z.number().min(0).optional(),
    }).optional(),
    apoios_por_sinal: z.record(z.string().max(40), z.number()).optional(),
    pausas: z.number().min(0).optional(),
    lembretes: z.number().min(0).optional(),
    recados: z.array(z.string().max(300)).max(60).optional(),
    consultas: z.array(z.object({
      pergunta: z.string().max(300),
      resposta: z.string().max(1500),
      demora_ms: z.number().min(0),
      custo_usd: z.number().min(0).max(1),
      falhou: z.boolean().optional(),
      modelo: z.string().max(80).optional(),
      supervisao: z.boolean().optional(),
      acompanhamento: z.boolean().optional(),
      lacunas: z.number().int().min(0).max(10).optional(),
    })).max(60).optional(),
    sessoes: z.number().optional(),
    ligacoes: z.array(z.object({
      ritmo: z.enum(IDS_DOS_RITMOS).nullable(), duracao_s: z.number().min(0), respostas: z.number().int().min(0), espera_ms: z.number().min(0),
    })).max(50).optional(),
    bases_ms: z.array(z.number().min(0)).max(50).optional(),
    eventos: z.record(z.string(), z.number()).optional(),
    desconhecidos: z.array(z.string().max(200)).max(50).optional(),
    erros: z.array(z.string().max(500)).max(50).optional(),
  }).optional(),
});

export async function salvarConversa(id: string, c: z.infer<typeof ConversaSchema>, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  if (linha.status !== 'em_andamento') throw new ErroApi(409, 'Esta entrevista já foi encerrada.');
  exigirEntrevistado(linha, pessoa);
  // Os erros somam (os do navegador e os já guardados); o resto é o valor mais novo.
  const erros = [...new Set([...(linha.metricas?.erros ?? []), ...(c.metricas?.erros ?? [])])].slice(-30);
  const ligacao = c.em_ligacao === undefined ? {} : { em_ligacao_ate: c.em_ligacao ? prazoDaLigacao() : null };
  await salvar(id, { turnos: c.turnos, ...(c.metricas ? { metricas: { ...linha.metricas, ...c.metricas, erros } } : {}), ...ligacao });
  return { ok: true };
}

/**
 * O pulso da ligação (decisão 69): enquanto a pessoa conversa com a Maia e não há fala nova para guardar, o
 * navegador dela avisa a cada 15 s que a ligação continua; ao fechar a página, avisa que acabou (`ligada` falso).
 * Leve: uma atualização, sem carregar a conversa.
 */
export async function pulsoDaLigacao(id: string, pessoa?: Pessoa | null, ligada = true) {
  if (!UUID.test(id)) throw new ErroApi(404, 'Entrevista não encontrada');
  let q = supabase().from('entrevistas').update({ em_ligacao_ate: ligada ? prazoDaLigacao() : null }).eq('tenant_id', TENANT_PADRAO).eq('id', id).eq('status', 'em_andamento');
  if (pessoa) q = q.eq('entrevistado_id', pessoa.id);
  const { data, error } = await q.select('id');
  if (error) throw error;
  return { ok: (data ?? []).length > 0 };
}

// Preços da Anthropic por milhão de tokens (tabela de 21/12/2026): entrada, saída, leitura de cache.
// A escrita no cache custa 1,25× a entrada. Vale a primeira linha cujo nome começa igual: as versões específicas vêm
// antes ("claude-opus-5" é o começo de "claude-opus-5-6"). Modelo desconhecido: assume o do Sonnet.
const PRECOS_USD_MTOK: Record<string, { entrada: number; saida: number; cache: number }> = {
  'claude-sonnet-5-6': { entrada: 2, saida: 10, cache: 0.1 }, // leitura de cache: 0,05x da entrada nos 5.5 e 5.6
  'claude-sonnet-5-5': { entrada: 2, saida: 10, cache: 0.1 },
  'claude-sonnet-5': { entrada: 2, saida: 10, cache: 0.2 }, // só como reserva, quando a API troca de modelo
  'claude-haiku-5-5': { entrada: 0.1, saida: 0.5, cache: 0.01 },
  'claude-opus-5-6': { entrada: 4, saida: 20, cache: 0.2 },
  'claude-opus-5-5': { entrada: 4, saida: 20, cache: 0.2 },
  'claude-opus-5': { entrada: 5, saida: 25, cache: 0.5 }, // só como reserva, quando a API troca de modelo
  'claude-opus-4-8': { entrada: 5, saida: 25, cache: 0.5 }, // leitura de cache: 0,1x da entrada
};
export function custoAnalise(uso: UsoIa) {
  const preco = PRECOS_USD_MTOK[Object.keys(PRECOS_USD_MTOK).find((k) => uso.modelo.startsWith(k)) ?? 'claude-sonnet-5-6'];
  return (uso.entrada * preco.entrada + uso.saida * preco.saida + uso.cache_leitura * preco.cache + uso.cache_escrita * preco.entrada * 1.25) / 1_000_000;
}

// --- Depois da chamada: a conversa inteira vira a descrição, a ficha e as pendências ---

const ResultadoSchema = z.object({
  entrevistado: z.object({
    area: z.string().describe('A área ou o setor da pessoa entrevistada, como ela disse; vazio se ela não disse'),
    funcao: z.string().describe('O que ela faz: o cargo e as atividades do dia a dia, em uma frase curta; vazio se ela não disse'),
  }).describe('Quem é a pessoa entrevistada, só com o que ela contou sobre si'),
  descricao: z.string().describe('A descrição do processo em HTML simples (só <p>, <ul>, <ol>, <li>, <strong>, <em>), de dois a cinco parágrafos'),
  ficha: z.object({
    objetivo: z.string().describe('Para que o processo existe'),
    gatilho: z.string().describe('O que dispara o processo'),
    resultado: z.string().describe('O que o processo entrega no fim'),
    etapas: z.array(z.object({
      nome: z.string().describe('Verbo no infinitivo + objeto, curto'),
      responsavel: z.string().describe('Quem executa a etapa: o cargo ou a equipe (ex.: "Analista", "Supervisor", "Operador"), sem a área; vazio se a pessoa não disse o cargo'),
      onde: z.string().describe('Onde a etapa acontece: a área ou o setor, como a pessoa disse; fora da empresa, quem é de fora (ex.: "Cliente", "Fornecedor"); vazio se não foi dito'),
      descricao: z.string().describe('Uma a três frases, em texto corrido: o que é feito, o que a etapa precisa para começar e o que ela entrega, quando a pessoa disse. É o único texto da etapa que aparece na tela (decisão 276)'),
      ferramentas: z.array(z.string()),
      entradas: z.array(z.string()),
      saidas: z.array(z.string()),
      regras: z.array(z.string()),
      excecoes: z.array(z.string()),
    })).describe('Na ordem em que acontecem'),
    dificuldades: z.array(z.string()),
    indicadores: z.object({
      acompanha: z.enum(['sim', 'nao', 'nao_dito']).describe('sim: a pessoa disse o que acompanha; nao: ela disse que não acompanha nada; nao_dito: a conversa não tratou disso'),
      itens: z.array(z.object({
        nome: z.string().describe('O que é acompanhado, curto: "prazo de entrega", "pedidos atendidos por mês"'),
        como: z.string().describe('Como é acompanhado e por quem, se ela disse: "relatório diário extraído do sistema", "planilha da coordenação"; vazio se não disse'),
      })).describe('Vazio quando acompanha não é "sim"'),
    }).describe('O que a pessoa ou a área acompanha para saber se o processo vai bem'),
    automacao: z.array(z.object({
      etapa: z.string().describe('O nome da etapa, igual ao de "etapas"'),
      motivo: z.string().describe('Por que é candidata, em uma frase, com o que a pessoa contou'),
      oportunidade: z.string().describe('Para o gestor, em duas ou três frases: o que nesta etapa pode ser automatizado ou otimizado e de que forma (o que deixaria de ser feito à mão, que conferência ou repasse deixaria de existir, que sistemas passariam a conversar). Parta do que a pessoa contou; a forma de fazer é uma sugestão, sem citar produto ou fornecedor'),
      beneficio: z.string().describe('O ganho esperado, em uma frase: menos tempo de trabalho, menos erro e retrabalho, menos espera, mais controle. Sem número que a pessoa não disse'),
      trecho: z.string().describe('A fala da pessoa que mostra isso, até 200 caracteres. Serve de base; não aparece na tela'),
    })).describe('Etapas candidatas a automação; vazio se a conversa não mostra nenhuma'),
    numeros: z.array(z.object({
      tipo: z.enum(['retrabalho', 'espera', 'tempo', 'parados', 'outro']).describe('retrabalho: quanto volta para corrigir; espera: quanto tempo fica esperando alguém; tempo: quanto tempo de trabalho leva uma tarefa, sem as esperas; parados: quantas tarefas estão com a pessoa aguardando para ser feitas ou concluídas; outro: outro número sobre o trabalho dela (volume, por exemplo)'),
      valor: z.string().describe('O número como a pessoa disse, curto: "3 de cada 10", "2 dias", "20 minutos por pedido", "12 pedidos"'),
      sobre: z.string().describe('A que o número se refere, em uma frase curta: o que volta e por quê, quem ela espera, em que etapa, o que segura os itens'),
    })).describe('Só os números que a pessoa disse sobre o próprio trabalho; vazio se ela não disse nenhum'),
    melhorias: z.array(z.string()).describe('O que a pessoa disse que mudaria no processo, uma frase por ideia; vazio se ela não disse'),
  }),
  conferencia_pendencias: ConferenciaDePendenciasSchema,
  pendencias: z.array(z.string()).describe(`As perguntas de "conferencia_pendencias" com "falta" preenchido: só o que faz falta para descrever o processo, no máximo ${MAX_PENDENCIAS}`),
  pendencias_outra_pessoa: z.array(z.object({
    pergunta: z.string().describe('A pergunta, curta'),
    quem_sabe: z.string().describe('A área ou o cargo que saberia responder, como a pessoa disse ou como fica claro na conversa'),
  })).describe('O que a pessoa entrevistada disse não saber, não ter acesso ou ser de outra área'),
  conducao: z.object({ pedido: PedidoConduzidoSchema, recados: RecadosFeitosSchema }).describe('Como o entrevistador conduziu a conversa'),
});

// A análise depois que a pessoa voltou para completar (decisão 66): além do resultado refeito, a situação de cada
// pendência anterior. A lista de pendências sai daí, não de uma lista nova: ela só diminui.
const ReanaliseSchema = ResultadoSchema.extend({
  situacao_pendencias: z.array(z.object({
    numero: z.number().int().describe('O número da pendência em <pendencias_anteriores>'),
    situacao: z.enum(['respondida', 'em_aberto', 'outra_pessoa']).describe('respondida: a pessoa respondeu, mesmo que em poucas palavras ou com um "não"; outra_pessoa: ela disse não saber ou ser de outra área; em_aberto: não houve resposta nenhuma'),
    quem_sabe: z.string().describe('Só para outra_pessoa: a área ou o cargo que saberia responder; vazio nos outros casos'),
  })).describe('Uma entrada para cada pendência anterior'),
});

export const SISTEMA_ANALISE = `Você é especialista em mapeamento de processos. Recebe a transcrição de uma entrevista por voz em que um entrevistador (IA) fez perguntas e uma pessoa explicou como um processo de trabalho funciona. O processo pode ser de qualquer ramo e de qualquer tipo de trabalho (de escritório, de campo, de loja, de fábrica): os exemplos entre aspas abaixo vêm de outros processos e só mostram a forma; o conteúdo e as palavras saem sempre desta conversa. A transcrição veio de reconhecimento de voz: corrija nomes e termos pelo contexto, mas não invente nada que não foi dito. A conversa foi ao vivo e os dois podiam falar ao mesmo tempo: falas marcadas "falou junto com o entrevistador" foram ditas por cima da fala dele e costumam ser correções ou informações novas, que valem mais que o que foi dito antes.

Produza, em português do Brasil:
1. "descricao": a descrição do processo para o cadastro, em HTML simples (só <p>, <ul>, <ol>, <li>, <strong> e <em>), com dois a cinco parágrafos: o que o processo é e para que serve; onde começa (o gatilho) e onde termina (o resultado); as áreas, os cargos e os sistemas ou equipamentos envolvidos; as principais etapas em uma frase corrida (sem virar lista de passos: isso é o fluxograma); regras e prazos importantes. Frases completas, tom de documento, sem "o entrevistado disse".
2. "ficha": a estrutura do processo: objetivo, gatilho, resultado e as etapas na ordem em que acontecem, cada uma com quem executa ("responsavel": o cargo ou a equipe), onde acontece ("onde": a área, o setor ou quem é de fora da empresa), descrição curta, ferramentas, entradas, saídas, regras e exceções citadas (listas vazias quando nada foi dito); e as dificuldades relatadas. Ferramentas, entradas e saídas só quando a pessoa disse ou fica óbvio na fala dela; não deduza um documento ou um resultado para preencher a lista ("pedido conferido", "equipe avisada"): se não foi dito, a lista fica vazia. Quando a pessoa disse o nome de quem faz a etapa, "responsavel" continua sendo o cargo (vazio, se ela não disse qual é), a área dessa pessoa vai em "onde" e o nome entra na descrição da etapa ("Hoje quem faz é a Ana").
3. "pendencias": o que faz falta para descrever ou desenhar o processo e que a própria pessoa entrevistada pode responder, escrito como perguntas para uma próxima conversa com ela (vazio se nada). No máximo ${MAX_PENDENCIAS}, as mais importantes primeiro. Regras:
   - Entra: uma etapa sem quem executa nem onde acontece (nem o cargo, nem a área); um caminho de decisão que não foi explicado (o que acontece quando é negado, por exemplo); um prazo ou uma regra que a pessoa citou sem dizer qual é; algo de que o processo depende e que a pessoa citou de passagem sem explicar (quem compra, quem decide, o que acontece depois de uma recusa); uma palavra que decide um caminho e que ninguém explicou ("quando é importante", "se for urgente"); uma saída alternativa citada sem dizer como funciona; o fim do processo, quando a conversa não disse como ele termina (o que foi entregue ou emprestado e não teve destino); um ponto das observações de quem convidou (vêm no bloco <processo> como "Pedido de quem convidou") que a conversa não abordou ou não fechou.
   - Pergunta respondida está fechada, mesmo que a resposta seja curta ou negativa ("não", "não tem prazo", "normalmente não dá problema", "é o próprio analista"). Não peça mais detalhe do que foi dado e não repita, com outras palavras, uma pergunta que o entrevistador já fez e a pessoa respondeu.
   - O que foi dito depois corrige o que foi dito antes: vale a resposta mais recente e mais clara, e isso não é contradição. Só há pendência por contradição quando as duas falas são igualmente vagas e nenhuma foi confirmada.
   - Curiosidade não é pendência: se o processo já dá para descrever sem a resposta, não pergunte.
   - ${INSTRUCAO_CONFERENCIA}
   "pendencias_outra_pessoa": o que a pessoa disse não saber, não ter acesso ou ser de outra área ("isso é com outra área", "não sei como eles fazem"): a pergunta e "quem_sabe", a área ou o cargo que saberia responder (o que ela indicou ou o que fica claro na conversa); se ela citou o nome de quem cuida disso, ponha o nome junto, entre parênteses ("Suprimentos (Ana)"). Não adivinhe: se a conversa não mostra quem saberia, escreva "A definir". O que vai para uma lista não vai para a outra.
4. Fidelidade ao que foi dito: o que a pessoa contou sobre quem recebe o resultado do processo e do que essa pessoa reclama não vira etapa nem pendência; só entra em "dificuldades" quando ela relatou um problema. "dificuldades" só traz o que a pessoa relatou como problema, demora, retrabalho, dependência que a incomoda ou reclamação, nas palavras dela; volume de trabalho, picos e dependências descritos de forma neutra não são dificuldades. Se ela não relatou nenhuma, a lista fica vazia; a pergunta ("o que costuma dar problema?") só vai para as pendências se o entrevistador não chegou a fazê-la (se ele perguntou e ela disse que não costuma dar problema, está respondida). "responsavel" só com o cargo ou a equipe que a pessoa disse, e "onde" só com a área, o setor ou quem é de fora que ela disse; quando ela só disse a área ("isso é com a manutenção"), "responsavel" fica vazio e a área vai em "onde". O que a própria pessoa entrevistada executa acontece na área que ela contou ser a dela. O bloco <processo> (organização, área, descrição do cadastro e as observações de quem convidou, que vêm como "Pedido de quem convidou") serve para entender a conversa, não é fato relatado: não o use para preencher quem executa, onde acontece, dificuldades ou etapas.
5. Etapas no nível do processo: cada etapa é um trabalho que alguém faz e entrega, não um clique. Não registre como etapa, nem na descrição da etapa, o modo de executar (entrar no sistema, abrir uma tela, o caminho de uma pasta ou planilha, o jeito de operar um equipamento); o sistema ou o equipamento entra em "ferramentas", só pelo nome. Cada etapa tem um responsável: quando a pessoa disse que duas pessoas ou áreas fazem partes diferentes do mesmo trabalho, são duas etapas, uma para cada. O nome da etapa diz o que fica pronto ("Conferir o material recebido", "Emitir a nota fiscal"), sem verbos vagos como "gerenciar", "fazer", "processar", "administrar" ou "tratar".
6. Indicadores e automação, dentro de "ficha": "indicadores" traz o que a pessoa disse que ela ou a área acompanha para saber se o processo vai bem (um prazo, uma quantidade, um índice de erro, um relatório), com "acompanha": "sim"; se ela disse que não acompanha nada, "nao" e a lista vazia; se a conversa não tratou disso, "nao_dito" e a lista vazia. Nenhum dos três casos vira pendência. "automacao" traz as etapas que a conversa mostra serem candidatas a automação: trabalho repetitivo e sem decisão (copiar dados de um sistema para outro, passar para o sistema o que foi anotado em papel, montar sempre a mesma planilha ou mensagem, conferir um valor contra uma tabela); trabalho feito à mão em que a pessoa relatou erro ou conferência só para pegar erro; ou uma parada em que alguém só repassa o trabalho, sem decidir nada. Para cada uma, o motivo em uma frase, a oportunidade (o que pode ser automatizado ou otimizado na etapa e de que forma, em duas ou três frases, para quem decide sobre o processo), o ganho esperado em uma frase e a fala que mostra isso. É uma sugestão para quando o processo for redesenhado, não uma conclusão: só entra o que a pessoa contou, sem deduzir, e etapa com decisão de pessoa (aprovar, negociar, avaliar um caso) não é candidata. Sem sinal na conversa, a lista fica vazia.
7. Números e melhorias, dentro de "ficha": "numeros" traz só os números que a pessoa disse sobre o próprio trabalho (quanto volta para corrigir, quanto tempo espera alguém, quanto tempo de trabalho leva uma tarefa sem as esperas, quantas tarefas estão aguardando com ela, volumes), cada um com o valor como ela disse e a que se refere; não calcule, não converta e não estime: sem número dito, não há entrada. Tarefas aguardando e esperas que ela relatou como problema entram também em "dificuldades". "melhorias" traz o que ela disse que mudaria no processo e as atividades que ela considera desnecessárias ou que poderiam ser simplificadas, uma frase por ideia, nas palavras dela. O que costuma faltar para ela trabalhar (informações, recursos) e a etapa que depende de uma única pessoa ou área para avançar entram em "dificuldades", quando ela apontou algum ("nada" ou "não tem" não entra). Cada dificuldade diz em que etapa acontece, quando a conversa mostra: comece pela etapa ("Na conferência dos documentos: ..."). Planilhas, anotações e atalhos próprios entram nas "ferramentas" da etapa em que são usados, com "(controle próprio)" depois do nome. O que acontece quando a pessoa falta ou sai de férias entra nas "excecoes" da etapa correspondente; se ninguém assume e o trabalho para, entra também em "dificuldades". As perguntas extras de quem convidou vêm no bloco <processo>, em "Perguntas extras de quem convidou": a que o entrevistador não chegou a fazer vira pendência, com "tarefa" trocada pelo nome que a pessoa usa para a unidade de trabalho dela; a que ele fez e ela respondeu, mesmo com "não sei" ou "nada", está respondida.
8. "entrevistado": a área ou o setor da pessoa e o que ela faz (cargo e atividades), só com o que ela contou sobre si na conversa ou com o que vier no bloco <pessoa> (dito por ela em outra conversa). Não deduza do processo nem do bloco <processo>; o que ela não disse fica vazio, e isso não vira pendência.
9. "conducao": como o entrevistador (a entrevistadora) conduziu a conversa, para acompanhar a qualidade das entrevistas. Não muda nada do que vai acima. ${INSTRUCAO_CONDUCAO}
Ruído: a transcrição pode trazer falas soltas que não respondem à pergunta e não têm ligação com o processo (outra conversa perto do microfone, a pessoa falando com alguém ao lado, frase cortada). Ignore essas falas: não viram etapa, regra, dificuldade nem pendência.
A conversa pode ter uma continuação, em que a pessoa voltou para responder pontos que ficaram em aberto: integre essas respostas ao processo como as demais (elas valem mais que o que foi dito antes sobre o mesmo ponto). Nesse caso vem o bloco <pendencias_anteriores>: preencha "situacao_pendencias" com a situação de cada uma e não crie pendências novas; a lista de pendências sai dessa situação.
Ignore saudações, desvios de assunto e o que não descreve o processo. O nome da empresa se escreve INC (na transcrição pode aparecer "Ínqui", que é como se fala): escreva sempre INC. O que o entrevistador explicou por conta própria (por exemplo, o que é um sistema, depois de verificar) é conhecimento geral: use para entender a conversa, mas registre como fato do processo só o que a pessoa disse ou confirmou.`;

/**
 * O pedido da análise. `perfil`: o que a pessoa já contou sobre si em outra conversa (decisão 67). `anteriores`:
 * as pendências do resultado anterior, quando a pessoa voltou para completar (decisão 66), com as que ela escolheu
 * responder marcadas.
 */
export function montarPedidoAnalise(l: Pick<Linha, 'tema' | 'contexto' | 'turnos'>, perfil?: PerfilEntrevistado | null, anteriores?: { pendencias: string[]; escolhidas: string[]; corrigidas?: Etapa[] } | null, recados: string[] = []) {
  const pessoa = perfil ? `<pessoa>\n${[perfil.area && `Área: ${perfil.area}`, perfil.funcao && `O que faz: ${perfil.funcao}`].filter(Boolean).join('\n')}\n</pessoa>\n\n` : '';
  const antes = anteriores?.pendencias.length
    ? `\n\n<pendencias_anteriores>\nA pessoa voltou à conversa para responder pontos em aberto. Estas eram as pendências; as marcadas com (escolhida) são as que ela veio responder.\n${anteriores.pendencias.map((p, i) => `${i + 1}. ${p}${anteriores.escolhidas.includes(p) ? ' (escolhida)' : ''}`).join('\n')}\n</pendencias_anteriores>`
    : '';
  // Etapas que uma pessoa corrigiu na ficha anterior (decisão 165): valem sobre a conversa.
  const corrigidas = anteriores?.corrigidas?.length
    ? `\n\n<etapas_corrigidas>\nDepois da análise anterior, uma pessoa corrigiu ou incluiu estas etapas da ficha. Elas valem sobre o que está na conversa, mesmo as que a conversa não cita: mantenha cada uma na ficha nova com o mesmo nome e o mesmo conteúdo, na posição em que ela acontece; só acrescente o que a pessoa disse de novo na continuação, sem contradizer a correção.\n${anteriores.corrigidas.map((e) => `- ${e.nome}${quemEOnde(e)}${e.descricao ? `: ${e.descricao}` : ''}${[['ferramentas', e.ferramentas], ['entradas', e.entradas], ['saídas', e.saidas], ['regras', e.regras], ['exceções', e.excecoes]].filter(([, v]) => (v as string[]).length).map(([k, v]) => `; ${k}: ${(v as string[]).join(', ')}`).join('')}`).join('\n')}\n</etapas_corrigidas>`
    : '';
  const bloco = blocoDosRecados(recados);
  return `<processo>\nTema da entrevista: ${l.tema}\n${l.contexto ? `Contexto: ${l.contexto}\n` : ''}</processo>\n\n${pessoa}<entrevista>\n${transcricaoDaConversa(l.turnos)}\n</entrevista>${bloco ? `\n\n${bloco}` : ''}${antes}${corrigidas}`;
}

const mesmaPergunta = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

/**
 * As pendências depois que a pessoa voltou para completar (decisão 66): saem das anteriores, pela situação que a
 * análise deu a cada uma. Respondida sai; o que ela disse não saber passa para outra pessoa; o resto continua.
 * Nenhuma pendência nova entra: a lista só diminui, e a entrevista não fica presa num ciclo de voltas.
 */
export function pendenciasDepoisDoComplemento(anterior: Pick<ResultadoEntrevista, 'pendencias' | 'pendencias_outra_pessoa'>, situacoes: { numero: number; situacao: 'respondida' | 'em_aberto' | 'outra_pessoa'; quem_sabe: string }[]) {
  const situacao = new Map(situacoes.map((x) => [x.numero, x]));
  const pendencias: string[] = [];
  const outra = [...(anterior.pendencias_outra_pessoa ?? [])];
  anterior.pendencias.forEach((p, i) => {
    const x = situacao.get(i + 1);
    if (x?.situacao === 'respondida') return;
    if (x?.situacao === 'outra_pessoa') { if (!outra.some((o) => mesmaPergunta(o.pergunta, p))) outra.push({ pergunta: p, quem_sabe: x.quem_sabe.trim() || 'Outra área' }); return; }
    pendencias.push(p); // em aberto, ou a análise não disse nada sobre ela
  });
  return { pendencias, pendencias_outra_pessoa: outra };
}

const TAGS_OK = new Set(['p', 'ul', 'ol', 'li', 'strong', 'em', 'br']);
// Títulos e outros blocos viram parágrafos; negrito e itálico nas duas grafias.
const SINONIMOS: Record<string, string> = { b: 'strong', i: 'em', h1: 'p', h2: 'p', h3: 'p', h4: 'p', h5: 'p', h6: 'p', div: 'p', section: 'p', article: 'p', blockquote: 'p', pre: 'p' };

/** Só as tags permitidas, sem atributos, no formato que o editor usa. */
export function limparHtml(html: string) {
  let limpo = html.replace(/<\s*(\/?)\s*([a-z0-9]+)[^>]*>/gi, (_m, barra: string, tag: string) => {
    const t = SINONIMOS[tag.toLowerCase()] ?? tag.toLowerCase();
    return TAGS_OK.has(t) ? `<${barra}${t}>` : '';
  }).trim();
  if (/<[a-z]/i.test(limpo) && !/^<(p|ul|ol)[\s>]/i.test(limpo)) limpo = `<p>${limpo}</p>`; // texto solto antes do primeiro bloco
  const normal = paraHtml(lerTexto(limpo)).replace(/<p><\/p>/g, '');
  return textoPuro(normal) ? normal : '';
}

/**
 * Encerra a conversa e gera o resultado. Pode ser chamada de novo se deu erro ou se o processamento
 * ficou parado (a função da Vercel tem limite de tempo); concluída, não refaz.
 */
export async function encerrar(id: string, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirAtiva(linha);
  if (linha.status === 'convidada') throw new ErroApi(409, 'A entrevista ainda não começou.');
  // A pessoa encerra a sua conversa. O administrador tem acesso total (decisão 65): também encerra a conversa
  // pausada de outra pessoa e gera o resultado, menos enquanto ela está na ligação. Gestores só geram de novo
  // um resultado que falhou (erro ou processamento parado).
  const dono = !pessoa || !linha.entrevistado_id || linha.entrevistado_id === pessoa.id;
  if (!dono) {
    if (!ehGestor(pessoa)) exigirEntrevistado(linha, pessoa);
    if (linha.status === 'em_andamento') {
      if (pessoa.nivel !== 'admin') throw new ErroApi(403, 'Só a pessoa entrevistada ou um administrador encerra a conversa.', 'outra_pessoa');
      if (emLigacao(linha)) throw new ErroApi(409, MSG_EM_LIGACAO, 'em_ligacao');
    }
  }
  if (linha.status === 'concluida') return { status: 'concluida' as const };
  if (linha.status === 'processando' && Date.now() - new Date(linha.atualizado_em).getTime() < 3 * 60_000) return { status: 'processando' as const };
  const encerrado_em = linha.encerrado_em ?? agora();
  if (!linha.turnos.some((t) => t.quem === 'pessoa' && t.texto.trim())) {
    await salvar(id, { status: 'concluida', encerrado_em, resultado: null, em_ligacao_ate: null });
    return { status: 'concluida' as const };
  }
  await salvar(id, { status: 'processando', encerrado_em, erro: null, em_ligacao_ate: null });
  try {
    const inicio = Date.now();
    let uso: UsoIa | undefined;
    // A pessoa voltou para completar (decisão 66): a análise diz a situação de cada pendência anterior, e a
    // lista nova sai daí. Na primeira análise, a lista vem da IA, até o limite.
    const volta = complementoAberto(linha);
    const anterior = volta && linha.resultado ? linha.resultado : null;
    const conhecido = await perfilConhecido(linha.entrevistado_id).catch(() => null);
    const antes = anterior ? { pendencias: anterior.pendencias, escolhidas: volta!.pendencias, corrigidas: etapasCorrigidas(anterior) } : null;
    // O raciocínio conta no limite: a maior análise até hoje usou 7,4 mil tokens de saída (decisão 283).
    const opcoes = { modelo: MODELO_ANALISE, maxTokens: 24000, esforco: 'medium' as const, aoUsar: (u: UsoIa) => { uso = u; } };
    const fecharPendencias = (r: Pick<z.infer<typeof ReanaliseSchema>, 'pendencias' | 'pendencias_outra_pessoa' | 'situacao_pendencias'> & { conferencia_pendencias?: z.infer<typeof ConferenciaDePendenciasSchema> }) => (anterior
      ? pendenciasDepoisDoComplemento(anterior, r.situacao_pendencias ?? [])
      : {
        // Só entra a pergunta que passou na conferência com a conversa inteira (decisão 157).
        pendencias: pendenciasConferidas(r).map((p) => p.trim()).filter(Boolean).slice(0, MAX_PENDENCIAS),
        pendencias_outra_pessoa: r.pendencias_outra_pessoa.map((x) => ({ pergunta: x.pergunta.trim(), quem_sabe: x.quem_sabe.trim() || 'Outra área' })).filter((x) => x.pergunta),
      });
    // As dúvidas que alguém descartou (decisão 205) continuam guardadas quando o resultado é refeito.
    const descartadas = anterior?.pendencias_descartadas?.length ? { pendencias_descartadas: anterior.pendencias_descartadas } : {};
    // Para a condução (decisão 267): se o convite trouxe pedido e que perguntas do supervisor chegaram à Maia.
    const temPedido = !!partesDoContexto(linha.contexto ?? '').pedido;
    const recados = (linha.metricas?.recados ?? []).filter((x) => x.trim()).slice(-60);
    let resultado: ResultadoEntrevista;
    if (finalidadeDe(linha) === 'regras' && linha.processo_id) {
      // Entrevista de regras de negócio (decisão 89): a análise sugere as regras, com o trecho de cada uma, e
      // elas ficam na aba do processo à espera de confirmação. O resultado da entrevista guarda só o resumo.
      const contexto = await contextoDaAnalise(linha.processo_id, id);
      const r = await chamarEstruturado(AnaliseRegrasSchema, SISTEMA_REGRAS, montarPedidoRegras(linha, contexto, conhecido, antes, recados), opcoes);
      const sugeridas = await guardarSugestoes({ id, processo_id: linha.processo_id, turnos: linha.turnos }, r, contexto);
      const perfil = perfilDe({ entrevistado: r.entrevistado }) ?? perfilDe(anterior) ?? conhecido;
      resultado = { ...(perfil ? { entrevistado: perfil } : {}), descricao: limparHtml(r.resumo), ficha: { objetivo: '', gatilho: '', resultado: '', etapas: [], dificuldades: [] }, ...fecharPendencias(r), ...descartadas, regras: { sugeridas }, conducao: conducaoDaAnalise(r.conducao, temPedido, recados.length) };
    } else {
      const pedido = montarPedidoAnalise(linha, conhecido, antes, recados);
      const r = anterior ? await chamarEstruturado(ReanaliseSchema, SISTEMA_ANALISE, pedido, opcoes) : { ...(await chamarEstruturado(ResultadoSchema, SISTEMA_ANALISE, pedido, opcoes)), situacao_pendencias: [] };
      // Quem é a pessoa (decisão 67): o que ela disse nesta conversa; se não disse, o que já tinha contado antes.
      const perfil = perfilDe({ entrevistado: r.entrevistado }) ?? perfilDe(anterior) ?? conhecido;
      // As etapas corrigidas por pessoas (decisão 165) continuam marcadas na ficha nova, pelo nome.
      const corrigidas = etapasCorrigidas(anterior);
      const ficha = corrigidas.length
        ? { ...r.ficha, etapas: r.ficha.etapas.map((et) => { const c = corrigidas.find((x) => mesmoNome(x.nome, et.nome)); const igual = anterior?.ficha.etapas.find((x) => x.confirmada && conteudoDaEtapa(x) === conteudoDaEtapa(et)); return { ...et, ...(c?.corrigida ? { corrigida: c.corrigida } : {}), ...(c?.incluida ? { incluida: c.incluida, confirmada: c.confirmada } : {}), ...(igual ? { confirmada: igual.confirmada } : {}) }; }) }
        : r.ficha;
      resultado = { ...(perfil ? { entrevistado: perfil } : {}), descricao: limparHtml(r.descricao), ficha, ...fecharPendencias(r), ...descartadas, conducao: conducaoDaAnalise(r.conducao, temPedido, recados.length) };
    }
    // O custo da análise entra nas métricas (relidas: o navegador pode ter salvado a versão final da conversa enquanto isso).
    const metricas = (await carregar(id)).metricas ?? {};
    // Soma às análises anteriores (completar a entrevista refaz o resultado; cada vez é cobrada; decisão 57).
    if (uso) {
      const ant = metricas.analise;
      metricas.analise = {
        modelo: uso.modelo, demora_ms: Date.now() - inicio,
        entrada_tokens: (ant?.entrada_tokens ?? 0) + uso.entrada, saida_tokens: (ant?.saida_tokens ?? 0) + uso.saida,
        cache_tokens: (ant?.cache_tokens ?? 0) + uso.cache_leitura, custo_usd: (ant?.custo_usd ?? 0) + custoAnalise(uso),
        vezes: (ant ? ant.vezes ?? 1 : 0) + 1,
      };
    }
    const c = complementoAberto(linha);
    await salvar(id, { status: 'concluida', resultado, metricas, ...(c ? { complemento: { ...c, concluido_em: agora() } } : {}) });
    return { status: 'concluida' as const };
  } catch (e) {
    await salvar(id, { status: 'erro', erro: e instanceof Error ? e.message : 'erro inesperado' });
    throw e;
  }
}

// --- Áudio da conversa (gravado no navegador; fica no Storage para ouvir depois) ---

const pastaDoAudio = (id: string) => `tenants/${TENANT_PADRAO}/entrevistas/${id}`;

/** Os arquivos de áudio da entrevista, na ordem em que foram gravados. */
async function gravacoesComTamanho(id: string, consolidar = false) {
  const pasta = pastaDoAudio(id);
  let itens = await armazenamento.listar(pasta);
  // Sobrou gravação em pedaços de uma sessão que não terminou (decisão 173)? Junta antes de listar.
  if (consolidar && itens.some((f) => RE_PASTA_DE_PARTES.test(f.nome))) {
    await consolidarGravacoes(id, itens.map((f) => f.nome)).catch((e) => console.error('Não foi possível juntar a gravação em pedaços:', e));
    itens = await armazenamento.listar(pasta);
  }
  return itens.filter((f) => /^conversa-\d+\.webm$/.test(f.nome)).sort((a, b) => a.nome.localeCompare(b.nome))
    .map((f) => ({ caminho: `${pasta}/${f.nome}`, tamanho: f.tamanho }));
}
const gravacoes = async (id: string) => (await gravacoesComTamanho(id)).map((g) => g.caminho);

const BYTES_POR_SEGUNDO = 130_000 / 8; // a gravação do navegador (WebM/Opus) sai em cerca de 130 kbps

/**
 * De que sessão de voz é cada gravação (decisão 172). Cada sessão grava um arquivo, mas uma sessão pode ficar sem
 * gravação (a página fechou ou recarregou antes de enviar): com menos arquivos do que sessões, a ordem não basta.
 * Como o arquivo tem tamanho proporcional à duração, cada gravação vai para a sessão de duração mais parecida,
 * mantendo a ordem. Com mais arquivos do que sessões (entrevistas antigas), os que sobram ficam sem sessão (null).
 */
export function sessaoDeCadaGravacao(tamanhos: number[], bases: number[] | undefined, fim_ms: number): (number | null)[] {
  const inicios = bases?.length ? bases : [0];
  const n = inicios.length, m = tamanhos.length;
  if (m >= n) return tamanhos.map((_, i) => (i < n ? i : null));
  const dur = inicios.map((b, k) => Math.max(0, ((inicios[k + 1] ?? fim_ms) - b) / 1000));
  const est = tamanhos.map((t) => t / BYTES_POR_SEGUNDO);
  // custo[i][j]: menor erro pondo as gravações i.. nas sessões j..; escolha[i][j]: a sessão da gravação i nesse caso.
  const custo = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(Infinity));
  const escolha = Array.from({ length: m }, () => Array<number>(n + 1).fill(-1));
  for (let j = 0; j <= n; j++) custo[m][j] = 0;
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
    const usar = Math.abs(est[i] - dur[j]) + custo[i + 1][j + 1], pular = custo[i][j + 1];
    if (usar <= pular) { custo[i][j] = usar; escolha[i][j] = j; } else { custo[i][j] = pular; escolha[i][j] = escolha[i][j + 1]; }
  }
  const r: (number | null)[] = [];
  for (let i = 0, j = 0; i < m; i++) { const k = escolha[i][j]; r.push(k < 0 ? null : k); j = k + 1; }
  return r;
}
const fimDaConversa = (turnos: Turno[]) => turnos.reduce((x, t) => Math.max(x, t.fim_ms ?? t.inicio_ms ?? 0), 0);

/**
 * A URL para subir a gravação inteira de uma sessão. `chave` é a da gravação em pedaços da mesma sessão (decisão 173):
 * o arquivo leva o nome dela, e assim o inteiro toma o lugar do que tiver sido juntado dos pedaços.
 */
export async function urlDeUploadAudio(id: string, pessoa?: Pessoa | null, chave?: string) {
  exigirEntrevistado(await carregar(id), pessoa);
  const caminho = `${pastaDoAudio(id)}/conversa-${chave && RE_CHAVE.test(chave) ? chave : Date.now()}.webm`;
  return { caminho, url: await armazenamento.urlDeEnvio(caminho, { substituir: true }) };
}

// --- A gravação guardada aos poucos (decisão 173) ---
// A gravação fica na memória do navegador até a sessão terminar; se a página fecha antes, ela se perdia inteira.
// Agora, durante a ligação, o navegador envia cada pedaço (5 s) para `partes-<chave>/00001.webm`, `00002.webm`…
// Quando a sessão termina bem, o navegador envia a gravação inteira (`conversa-<chave>.webm`) e os pedaços são
// apagados. Se a sessão não terminou (a página fechou), os pedaços são juntados na ordem, na primeira vez que
// alguém abre a entrevista fora da ligação. Os pedaços são a sequência de bytes de um mesmo WebM: juntar é concatenar.

const RE_CHAVE = /^\d{13}$/; // o instante em que a gravação começou (ms): identifica a sessão e ordena os arquivos
const RE_PASTA_DE_PARTES = /^partes-(\d{13})$/;
const RE_PARTE = /^(\d{5})\.webm$/;
const MAX_PARTES = 2000; // 5 s cada: mais de 2 horas e meia (a sessão para sozinha bem antes)
const pastaDasPartes = (id: string, chave: string) => `${pastaDoAudio(id)}/partes-${chave}`;

export const PartesDoAudioSchema = z.object({ chave: z.string().regex(RE_CHAVE), de: z.number().int().min(1).max(MAX_PARTES), quantas: z.number().int().min(1).max(30) });

/** URLs assinadas para o navegador enviar os próximos pedaços da gravação (várias de uma vez, para não pedir a cada pedaço). */
export async function urlsDasPartes(id: string, p: z.infer<typeof PartesDoAudioSchema>, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  exigirEntrevistado(linha, pessoa);
  if (linha.status !== 'em_andamento' && linha.status !== 'convidada') throw new ErroApi(409, 'Esta entrevista já foi encerrada.');
  const ate = Math.min(MAX_PARTES, p.de + p.quantas - 1);
  const urls = await Promise.all(Array.from({ length: ate - p.de + 1 }, async (_, k) => {
    const n = p.de + k;
    return { n, url: await armazenamento.urlDeEnvio(`${pastaDasPartes(id, p.chave)}/${String(n).padStart(5, '0')}.webm`, { substituir: true }) };
  }));
  return { urls };
}

const partesDe = async (id: string, chave: string) => {
  return (await armazenamento.listar(pastaDasPartes(id, chave))).map((f) => f.nome).filter((n) => RE_PARTE.test(n)).sort();
};
/**
 * Apaga todos os arquivos da conversa: as gravações (qualquer nome, inclusive as antigas `conversa.webm`) e as
 * pastas de pedaços. Usado ao excluir a conversa e ao excluir o processo (a linha sai junto com ele, pelo banco).
 */
export async function apagarArquivos(id: string) {
  const pasta = pastaDoAudio(id);
  const itens = await armazenamento.listar(pasta);
  const dentro = await Promise.all(itens.filter((f) => f.pasta).map(async (p) => (await armazenamento.listar(`${pasta}/${p.nome}`)).filter((f) => !f.pasta).map((f) => `${pasta}/${p.nome}/${f.nome}`)));
  await armazenamento.apagar([...itens.filter((f) => !f.pasta).map((f) => `${pasta}/${f.nome}`), ...dentro.flat()]);
}

/** A gravação inteira da sessão já está guardada: os pedaços dela podem ir embora (só apaga se o arquivo inteiro existe). */
export async function apagarPartes(id: string, chave: string, pessoa?: Pessoa | null) {
  if (!RE_CHAVE.test(chave)) throw new ErroApi(400, 'Gravação inválida');
  exigirEntrevistado(await carregar(id), pessoa);
  if (!(await armazenamento.info(`${pastaDoAudio(id)}/conversa-${chave}.webm`))) return { ok: false };
  await armazenamento.apagar((await partesDe(id, chave)).map((n) => `${pastaDasPartes(id, chave)}/${n}`));
  return { ok: true };
}

/**
 * Junta os pedaços que sobraram de sessões que não terminaram. Para cada pasta de pedaços: se a gravação inteira já
 * existe, só apaga os pedaços; senão, baixa os pedaços na ordem (até a primeira falha na sequência), junta num
 * arquivo só, guarda como a gravação da sessão e, só então, apaga os pedaços.
 */
async function consolidarGravacoes(id: string, nomes: string[]) {
  for (const nome of nomes) {
    const chave = RE_PASTA_DE_PARTES.exec(nome)?.[1];
    if (!chave) continue;
    const pasta = pastaDasPartes(id, chave);
    const partes = await partesDe(id, chave);
    if (!partes.length) continue;
    if (!nomes.includes(`conversa-${chave}.webm`)) {
      // Só a sequência sem buracos a partir do primeiro pedaço (o cabeçalho do WebM está nele).
      const emOrdem: string[] = [];
      for (const n of partes) { if (Number(RE_PARTE.exec(n)![1]) !== emOrdem.length + 1) break; emOrdem.push(n); }
      if (!emOrdem.length) continue; // sem o primeiro pedaço, não dá para tocar: fica como está
      const blocos: Uint8Array[] = [];
      for (let i = 0; i < emOrdem.length; i += 12) {
        const lote = await Promise.all(emOrdem.slice(i, i + 12).map(async (n) => {
          const bytes = await armazenamento.baixar(`${pasta}/${n}`);
          if (!bytes) throw new Error(`Pedaço ${n} não baixou`);
          return bytes;
        }));
        blocos.push(...lote);
      }
      const inteiro = new Uint8Array(blocos.reduce((a, b) => a + b.length, 0));
      let pos = 0;
      for (const b of blocos) { inteiro.set(b, pos); pos += b.length; }
      await armazenamento.gravar(`${pastaDoAudio(id)}/conversa-${chave}.webm`, inteiro, 'audio/webm');
    }
    await armazenamento.apagar(partes.map((n) => `${pasta}/${n}`));
  }
}

export async function registrarAudio(id: string, caminho: string, pessoa?: Pessoa | null) {
  if (!new RegExp(`^${pastaDoAudio(id)}/conversa-\\d+\\.webm$`).test(caminho)) throw new ErroApi(403, 'Arquivo inválido');
  exigirEntrevistado(await carregar(id), pessoa);
  await conferirTamanho(caminho);
  await salvar(id, { audio_caminho: caminho });
  return { ok: true };
}

/**
 * Onde ouvir uma fala da conversa (decisão 89): a gravação da sessão em que ela foi dita e o ponto, em segundos.
 * A linha do tempo da conversa soma as sessões; `bases_ms` (guardado pelo navegador) diz onde cada sessão começa.
 * Sem ele (conversa de uma sessão só), vale a primeira gravação. Durante a ligação ou com a entrevista arquivada,
 * a conversa não se abre (decisões 69 e 72).
 */
export async function audioDaFala(id: string, ms: number, pessoa?: Pessoa | null) {
  const linha = await carregar(id);
  if (emLigacao(linha) && pessoa && linha.entrevistado_id !== pessoa.id) throw new ErroApi(409, MSG_EM_LIGACAO, 'em_ligacao');
  if (linha.arquivado_em && !ehGestor(pessoa)) throw new ErroApi(404, 'A conversa de onde esta regra saiu foi arquivada.');
  const arquivos = await gravacoesComTamanho(id);
  if (!arquivos.length) throw new ErroApi(404, 'Esta conversa não tem gravação guardada.');
  // A sessão em que a fala foi dita e a gravação dessa sessão (que pode não ter sido guardada; decisão 172).
  const bases = linha.metricas?.bases_ms?.length ? linha.metricas.bases_ms : [0];
  const { arquivo: sessao, segundos } = pontoNaGravacao(bases, bases.length, ms);
  const arquivo = sessaoDeCadaGravacao(arquivos.map((a) => a.tamanho), bases, fimDaConversa(linha.turnos)).indexOf(sessao);
  if (arquivo < 0) throw new ErroApi(404, 'A gravação desta parte da conversa não foi guardada.');
  const url = await armazenamento.urlDeLeitura(arquivos[arquivo].caminho, 60 * 60).catch(() => null);
  if (!url) throw new ErroApi(502, 'Não foi possível abrir a gravação. Tente de novo em instantes.');
  return { url, segundos };
}

/** Em que gravação (uma por sessão de voz) e em que segundo dela está um ponto da linha do tempo da conversa. */
export function pontoNaGravacao(bases: number[] | undefined, arquivos: number, ms: number) {
  const inicios = (bases?.length ? bases : [0]).slice(0, arquivos);
  let arquivo = 0;
  for (let i = 0; i < inicios.length; i++) if (inicios[i] <= ms) arquivo = i;
  // Um segundo antes, para a fala não começar cortada.
  return { arquivo, segundos: Math.max(0, Math.round((ms - (inicios[arquivo] ?? 0)) / 100) / 10 - 1) };
}
