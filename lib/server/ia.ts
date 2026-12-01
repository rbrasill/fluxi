import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { FluxoSchema, type Fluxo } from '@/lib/fluxo/schema';
import { ErroApi } from './http';

// Decisão 7: Claude Sonnet 5.5 via API da Anthropic.
const MODELO = 'claude-sonnet-5-5';

const SISTEMA = `Você é especialista em mapeamento de processos e notação BPMN.
Recebe a descrição de um processo ou a transcrição de uma reunião em que pessoas explicam como trabalham, e devolve a estrutura do fluxograma.

Elementos (Biblioteca de Processos da INC):
- "inicio": gatilho que dá origem ao processo (ação, solicitação ou condição). Texto: o gatilho, em até 6 palavras.
- "inicio_mensagem": o processo só começa quando chega uma mensagem (e-mail, pedido, chamado).
- "inicio_condicional": o processo começa quando uma regra ou condição passa a valer (ex.: data, saldo mínimo).
- "inicio_paralelo": o processo só começa depois que todos os eventos previstos aconteceram (ex.: contrato assinado e pagamento confirmado). Texto: os eventos, em até 6 palavras.
- "fim": encerramento de um caminho. Texto: o resultado, em até 5 palavras. Pode haver mais de um.
- "link_saida": o processo continua em outro processo (texto: nome desse processo). "link_entrada": o fluxo vem de outro processo.
- "tarefa": atividade executada por uma área. Texto: verbo no infinitivo + objeto, até 8 palavras (ex.: "Analisar crédito do cliente").
- "gateway_exclusivo": decisão em que só um caminho é seguido. Texto: pergunta curta terminada em "?"; saídas rotuladas "Sim"/"Não" (ou a condição).
- "gateway_paralelo": todos os caminhos seguem ao mesmo tempo; use um para abrir e outro para juntar. Não é pergunta: deixe o texto vazio.
- "gateway_inclusivo": um ou mais caminhos seguem, conforme as condições atendidas. Texto: pergunta curta; cada saída rotulada com a condição.
- "gateway_evento": o caminho depende de qual evento acontece primeiro; cada saída rotulada com o evento.

Regras:
- Uma raia por área ou papel que executa atividades (ex.: Comercial, Financeiro, Cliente). Use os nomes que aparecem no texto.
- Exatamente um evento de início ("inicio", "inicio_mensagem", "inicio_condicional" ou "inicio_paralelo") e pelo menos um encerramento: "fim" ou, quando o processo continua em outro, "link_saida".
- Rótulos das saídas: no máximo 4 palavras.
- Todo nó, exceto o início e o "link_entrada", precisa ter uma conexão de entrada; todo nó, exceto o fim e o "link_saida", uma de saída.
- Ids curtos e únicos (r1, r2… para raias; n1, n2… para nós).
- Em transcrições, ignore conversa que não descreve o processo (saudações, desvios). Não invente etapas que não foram ditas; quando algo ficar ambíguo, registre uma anotação do tipo "alerta" no nó.
- Escreva tudo em português do Brasil.

Contexto do processo (quando vier o bloco <processo>):
- A área, a descrição e o Mapa de conexões são o que está cadastrado na plataforma. A descrição ajuda a entender o processo e os nomes usados, mas as etapas saem do texto ou das conversas: não desenhe etapa que só aparece na descrição cadastrada.
- Processos anteriores do Mapa de conexões: desenhe um "link_entrada" para cada um (texto: o nome do processo), na raia da primeira etapa, ligado à primeira etapa depois do início. O evento de início continua existindo, com o gatilho.
- Processos posteriores do Mapa de conexões: o caminho principal termina em "link_saida" (texto: o nome do processo) no lugar do "fim". Com mais de um, abra um "gateway_paralelo" depois da última etapa, com um "link_saida" para cada processo. Caminhos de exceção continuam terminando em "fim".
- Com mais de quatro processos de um lado, desenhe os quatro primeiros e registre uma "nota" no primeiro deles com os nomes dos outros.
- Lado marcado como "não possui": não desenhe link daquele lado.`;

let cliente: Anthropic | null = null;
// Chaves sem workspace próprio exigem o id do workspace no cabeçalho (ANTHROPIC_WORKSPACE_ID).
const claude = () =>
  (cliente ??= new Anthropic(
    process.env.ANTHROPIC_WORKSPACE_ID ? { defaultHeaders: { 'anthropic-workspace-id': process.env.ANTHROPIC_WORKSPACE_ID } } : {},
  ));

export type OpcoesIa = {
  modelo?: string;
  maxTokens?: number;
  esforco?: 'low' | 'medium' | 'high';
  /** false: sem raciocínio estendido (respostas curtas que precisam sair rápido). No Sonnet 5.5 vira `between_tools` (ele recusa `disabled`). */
  pensar?: boolean;
  limiteMs?: number;
  /** Recebe o uso de tokens da chamada (para medir custo). */
  aoUsar?: (uso: UsoIa) => void;
};
export type UsoIa = { modelo: string; entrada: number; saida: number; cache_leitura: number; cache_escrita: number };

/** Chama o Claude pedindo a resposta no formato do schema (Structured Outputs). */
export async function chamarEstruturado<T extends z.ZodTypeAny>(schema: T, sistema: string, conteudo: string, opcoes: OpcoesIa = {}): Promise<z.infer<T>> {
  if (!process.env.ANTHROPIC_API_KEY) throw new ErroApi(503, 'A geração por IA ainda não está configurada (falta ANTHROPIC_API_KEY). Crie manualmente por enquanto.');
  try {
    const modelo = opcoes.modelo ?? MODELO;
    // Troca de modelo no servidor quando o modelo recusa: só nos que têm esse recurso (Fable, Mythos, Opus 5 e 5.5,
    // Sonnet 5.5). O Haiku e o Opus 4.8 (que é, ele mesmo, o modelo de reserva dos outros) vão sem.
    const comFallback = ['claude-fable', 'claude-mythos', 'claude-opus-5', 'claude-sonnet-5-5'].some((m) => modelo.startsWith(m));
    const fallback = comFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {};
    const resposta = await claude().beta.messages.parse({
      model: modelo,
      ...fallback,
      max_tokens: opcoes.maxTokens ?? 16000,
      thinking: opcoes.pensar === false ? (modelo.startsWith('claude-sonnet-5-5') ? { type: 'between_tools' } : { type: 'disabled' }) : { type: 'adaptive' },
      output_config: { effort: opcoes.esforco ?? 'medium', format: zodOutputFormat(schema) },
      system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: conteudo }],
    }, { timeout: opcoes.limiteMs ?? 290_000 }); // cabe no maxDuration (300 s) da rota
    if (resposta.stop_reason === 'refusal') throw new ErroApi(422, 'A IA não conseguiu processar este conteúdo.');
    if (resposta.stop_reason === 'max_tokens') throw new ErroApi(422, 'O processo ficou grande demais para gerar de uma vez. Tente uma gravação menor.');
    if (!resposta.parsed_output) throw new ErroApi(502, 'A IA devolveu uma resposta inválida. Tente novamente.');
    opcoes.aoUsar?.({ modelo: resposta.model, entrada: resposta.usage.input_tokens, saida: resposta.usage.output_tokens, cache_leitura: resposta.usage.cache_read_input_tokens ?? 0, cache_escrita: resposta.usage.cache_creation_input_tokens ?? 0 });
    return resposta.parsed_output as z.infer<T>;
  } catch (e) {
    if (e instanceof ErroApi) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ErroApi(500, 'Chave da Anthropic inválida (ANTHROPIC_API_KEY).');
    if (e instanceof Anthropic.RateLimitError) throw new ErroApi(429, 'Muitas solicitações à IA agora. Tente em instantes.');
    if (e instanceof Anthropic.APIError) {
      console.error('Erro na API da Anthropic:', e.status, e.message);
      throw new ErroApi(502, `Erro na IA (${e.status}). Tente novamente.`);
    }
    throw e;
  }
}

// --- Gravação de tela → POP + fluxograma numa única chamada (a transcrição é enviada uma vez só) ---

export const AnaliseGravacaoSchema = z.object({
  fluxo: FluxoSchema,
  pop: z.object({
    area: z.string().describe('Área dona do processo'),
    executor: z.string().describe('Cargo que executa o processo'),
    objetivo: z.string().describe('Para que serve o procedimento, em 1 a 3 frases'),
    envolvidos: z.array(z.object({ area: z.string(), cargo: z.string() })),
    procedimentos: z.array(
      z.object({
        nome: z.string(),
        passos: z.array(
          z.object({
            texto: z.string().describe('Instrução no imperativo, curta e objetiva'),
            tela: z.string().optional().describe('id da tela marcada que ilustra este passo, se houver'),
          }),
        ),
      }),
    ),
  }),
  telas: z
    .array(z.object({ id: z.string(), instrucao: z.string().describe('Instrução para a tela, escrita a partir do que foi dito perto do momento em que foi marcada') }))
    .describe('Uma entrada para cada tela marcada, na mesma ordem recebida'),
});
export type AnaliseGravacao = z.infer<typeof AnaliseGravacaoSchema>;

const SISTEMA_GRAVACAO = `${SISTEMA}

Você também vai redigir o POP (Procedimento Operacional Padrão) do mesmo processo.
Recebe a transcrição da narração de uma gravação de tela (com tempo [mm:ss] e falante) e a lista de telas que a pessoa marcou durante a gravação, cada uma com id, momento e, às vezes, uma instrução digitada.

Regras do POP:
- Procedimentos agrupam passos por etapa ou por área; nomes curtos (ex.: "Cadastro da proposta").
- Passos no imperativo, um por ação, na ordem em que são feitos ("Clique em Nova proposta", "Preencha o CPF do cliente").
- Toda tela marcada deve aparecer em exatamente um passo (campo "tela"), no ponto do procedimento correspondente ao momento em que foi marcada.
- Se a pessoa digitou uma instrução para a tela, respeite-a e só melhore a clareza.
- Para telas sem instrução, escreva a instrução a partir do que foi dito nos segundos antes e logo depois do momento marcado.
- Envolvidos: pares área e cargo citados ou claramente implicados.
- Não invente sistemas, campos ou regras que não foram ditos.`;

export async function analisarGravacao(transcricao: string, telas: { id: string; momento: string; instrucao?: string | null }[]) {
  const lista = telas.length
    ? telas.map((t) => `- id ${t.id} · momento ${t.momento}${t.instrucao ? ` · instrução digitada: "${t.instrucao}"` : ' · sem instrução'}`).join('\n')
    : '(nenhuma tela marcada)';
  return chamarEstruturado(
    AnaliseGravacaoSchema,
    SISTEMA_GRAVACAO,
    `<transcricao>\n${transcricao}\n</transcricao>\n\n<telas_marcadas>\n${lista}\n</telas_marcadas>`,
    { maxTokens: 32000 },
  );
}

// Conversas com a Maia (decisão 63): o resumo orienta, a transcrição é a fonte.
const INTRO_ENTREVISTA = `Conversas de mapeamento do processo, feitas por voz: a Maia (entrevistadora, uma IA) perguntou e quem executa o processo respondeu. De cada conversa vem tudo o que foi gerado: quem é a pessoa, o resumo que a Maia escreveu no fim (a descrição do processo, as etapas com quem faz, ferramentas, entradas, saídas, regras e exceções, as dificuldades relatadas, o que ficou em aberto e as perguntas para outra pessoa) e a transcrição inteira.
- Use todo esse material. A transcrição é a fonte; o resumo organiza o que foi dito e ajuda a não esquecer etapas, responsáveis e caminhos. Desenhe só o que a pessoa disse ou confirmou; o que o entrevistador explicou por conta própria é conhecimento geral, não etapa do processo.
- O que foi dito depois vale sobre o que foi dito antes, inclusive quando a pessoa voltou à ligação para completar (está marcado na transcrição).
- As raias são as áreas ou os papéis que a pessoa citou como responsáveis por cada etapa. A área da própria pessoa entrevistada ajuda a saber de quem é cada raia quando ela diz "a gente" ou "eu".
- Com mais de uma conversa, junte tudo num fluxograma só. Se as pessoas se contradisserem, desenhe o que a maioria descreveu e registre um "alerta" no nó, dizendo a diferença.
- Pontos em aberto e perguntas para outra pessoa: nunca invente a resposta. Quando o ponto é sobre uma etapa ou uma decisão do desenho, registre um "alerta" no nó a que ele se refere, com a pergunta em poucas palavras. Se a decisão existe mas um dos caminhos não foi explicado (o que acontece quando é negado, por exemplo), desenhe a decisão com o caminho conhecido e o alerta nela. Ponto em aberto que não muda o desenho não vira anotação.
- Dificuldades relatadas viram "nota" curta no nó em que acontecem.
- Etapa marcada no resumo como "[corrigida por uma pessoa depois da conversa]" foi revisada por alguém que conhece o processo: ela vale sobre a transcrição e sobre o resto do resumo, sem alerta de divergência.
- Fora isso, se o resumo e a transcrição divergirem (quem faz uma etapa, a ordem, uma regra), vale a transcrição: confira no que a pessoa disse cada etapa e cada responsável do resumo antes de desenhar. Quando a própria pessoa disse duas coisas diferentes (por exemplo, atribuiu a mesma ação a responsáveis diferentes em momentos da conversa), vale a mais recente. Nos dois casos, o "alerta" no nó é obrigatório, com a divergência em poucas palavras, para alguém confirmar.
- Quando a pessoa diz que uma etapa só vale para parte dos casos ("só nos setores administrativos", "só acima de certo valor"), isso é uma decisão: desenhe um "gateway_exclusivo" com a pergunta e o caminho conhecido, e ponha no gateway o "alerta" sobre o caminho que não foi explicado. Não deixe a restrição só como anotação.
- Só desenhe decisão ou caminho de exceção quando a pessoa disse em que ponto da sequência ele acontece. O que ela só comentou que fazem quando algo dá errado, ou que acontece antes do gatilho (um reagendamento antes do primeiro dia, por exemplo), fica como "nota" no nó mais próximo, sem criar caminho.
- Ponto em aberto sobre uma etapa que a pessoa citou mas não explicou (quem faz, em que momento) também vira "alerta", no nó mais próximo de onde essa etapa aconteceria.
- No máximo um "alerta" e uma "nota" por nó. Cada anotação vai no nó a que o assunto pertence; se dois pontos caírem no mesmo nó, junte num texto só, curto.
- O nome da empresa se escreve INC (na transcrição pode aparecer "Ínqui", que é como se fala).`;

/** `contexto`: o bloco <processo> (área, descrição e Mapa de conexões), quando o texto ainda não o traz. */
export async function extrairFluxo(texto: string, origem: 'descricao' | 'transcricao' | 'entrevista', contexto = ''): Promise<Fluxo> {
  if (!process.env.ANTHROPIC_API_KEY) throw new ErroApi(503, 'A geração por IA ainda não está configurada (falta ANTHROPIC_API_KEY). Crie o fluxograma manualmente por enquanto.');
  const intro =
    origem === 'entrevista' ? INTRO_ENTREVISTA
      : origem === 'transcricao' ? 'Transcrição da reunião de mapeamento do processo:'
      : 'Descrição do processo:';
  try {
    const resposta = await claude().beta.messages.parse({
      model: MODELO,
      // Se o modelo recusar por engano (filtro de segurança), a API refaz com um modelo alternativo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      // Esforço alto (decisão 163): o desenho segue melhor as regras; o raciocínio conta no limite de tokens, por isso 32 mil.
      max_tokens: 32000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: zodOutputFormat(FluxoSchema) },
      system: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `${intro}\n\n${contexto ? `${contexto}\n\n` : ''}<texto>\n${texto}\n</texto>` }],
    }, { timeout: 290_000 }); // cabe no maxDuration (300 s) da rota
    if (resposta.stop_reason === 'refusal') throw new ErroApi(422, 'A IA não conseguiu processar este texto.');
    if (resposta.stop_reason === 'max_tokens') throw new ErroApi(422, 'O processo ficou grande demais para gerar de uma vez. Tente dividir o texto.');
    if (!resposta.parsed_output) throw new ErroApi(502, 'A IA devolveu uma resposta inválida. Tente novamente.');
    return resposta.parsed_output;
  } catch (e) {
    if (e instanceof ErroApi) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ErroApi(500, 'Chave da Anthropic inválida ou ausente (ANTHROPIC_API_KEY).');
    if (e instanceof Anthropic.RateLimitError) throw new ErroApi(429, 'Muitas solicitações à IA agora. Tente em instantes.');
    if (e instanceof Anthropic.APIError) {
      console.error('Erro na API da Anthropic:', e.status, e.message);
      throw new ErroApi(502, `Erro na IA (${e.status}). Tente novamente.`);
    }
    throw e;
  }
}
