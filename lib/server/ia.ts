import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { arrumarParalelos } from '@/lib/fluxo/conferir';
import { FluxoSchema, type Fluxo } from '@/lib/fluxo/schema';
import { ErroApi } from './http';

// Decisões 7 e 283: Claude Sonnet 5.6 via API da Anthropic.
const MODELO = 'claude-sonnet-5-6';
// O fluxograma (decisões 255 e 283): Opus 5.6 com esforço alto. O padrão do modelo é médio, por isso o esforço vai explícito.
export const MODELO_FLUXO = process.env.INCFLOW_MODELO_FLUXO || 'claude-opus-5-6';

const SISTEMA = `Você é especialista em mapeamento de processos e notação BPMN.
Recebe a descrição de um processo ou a transcrição de uma reunião em que pessoas explicam como trabalham, e devolve a estrutura do fluxograma.
O processo pode ser de qualquer ramo e de qualquer tipo de trabalho (de escritório, de campo, de loja, de fábrica). Os exemplos abaixo só mostram a forma: as etapas, as áreas e as palavras saem sempre do texto recebido.

Elementos (Biblioteca de Processos da INC):
- "inicio": gatilho que dá origem ao processo (ação, solicitação ou condição). Texto: o gatilho, em até 6 palavras.
- "inicio_mensagem": o processo só começa quando chega uma mensagem (e-mail, pedido, chamado).
- "inicio_condicional": o processo começa quando uma regra ou condição passa a valer (ex.: uma data, um limite atingido).
- "inicio_paralelo": o processo só começa depois que todos os eventos previstos aconteceram (ex.: pedido aprovado e material entregue). Texto: os eventos, em até 6 palavras.
- "fim": encerramento de um caminho. Texto: o resultado, em até 5 palavras. Pode haver mais de um.
- "link_saida": o processo continua em outro processo (texto: nome desse processo). "link_entrada": o fluxo vem de outro processo.
- "tarefa": atividade executada por uma área. Texto: verbo no infinitivo + objeto, até 8 palavras (ex.: "Conferir o material recebido").
- "gateway_exclusivo": decisão em que só um caminho é seguido. Texto: pergunta curta terminada em "?". Há duas formas, e elas não se misturam, porque cada uma tem o seu desenho. A condicional, de sim ou não ("Pedido está completo?"): as saídas são "Sim" e "Não", e ela sai desenhada como o losango simples. A escolha entre alternativas ("Como o pedido chegou?"): cada saída leva o nome da alternativa ("Telefone", "Loja"), e ela sai desenhada como o losango com "X". Nunca escreva pergunta de sim ou não com saídas que são alternativas ("Pedido chegou por telefone?" com "Telefone" e "Loja"): quando as saídas são alternativas, a pergunta é aberta. Quando a decisão se resolve com sim ou não, use sempre "Sim" e "Não", e não outras palavras.
- "gateway_paralelo": caminhos que acontecem ao mesmo tempo. Não é pergunta: deixe o texto vazio. Ele tem dois usos: abrir (uma chegada e duas ou mais saídas) e juntar (duas ou mais chegadas e uma saída). Com uma chegada e uma saída, ele não existe. Abra só quando o texto diz que as etapas acontecem ao mesmo tempo ou que uma não espera a outra; "depois" e "em seguida" são sequência. Junte só quando a etapa seguinte precisa que todos os caminhos tenham terminado: se ela depende de um só, continue direto por ele e encerre o outro caminho no próprio "fim". Os caminhos que saem de uma decisão ("Sim" e "Não", por exemplo) nunca se juntam num "gateway_paralelo": ligue cada um direto na etapa em que eles se encontram.
- "gateway_inclusivo": um ou mais caminhos seguem, conforme as condições atendidas. Texto: pergunta curta; cada saída rotulada com a condição.
- "gateway_evento": o caminho depende de qual evento acontece primeiro; cada saída rotulada com o evento.

Regras:
- Uma raia por área ou papel que executa atividades (ex.: Comercial, Manutenção, Cliente). Use os nomes que aparecem no texto.
- Nome de pessoa não entra no desenho, nem na raia nem no texto de um nó ou de um rótulo: use o cargo, o papel ou a área ("Encarregado", e não "Encarregado (João)" nem "João"; "Avisar o encarregado", e não "Avisar o João"). Quando o texto só traz o nome, use o cargo ou a área que ele informa para essa pessoa. Nomes de sistemas e de empresas continuam valendo.
- Toda decisão ("gateway_exclusivo", "gateway_inclusivo" ou "gateway_evento") tem pelo menos duas saídas, cada uma com o seu rótulo: decisão com uma saída só não existe. Quando uma etapa só acontece em parte dos casos, uma saída passa por ela e a outra segue direto para a etapa seguinte. Quando o texto não permite saber para onde vai o outro caminho, não desenhe a decisão: desenhe o caminho descrito como sequência.
- Exatamente um evento de início ("inicio", "inicio_mensagem", "inicio_condicional" ou "inicio_paralelo") e pelo menos um encerramento: "fim" ou, quando o processo continua em outro, "link_saida".
- Rótulos das saídas: no máximo 4 palavras.
- Todo nó, exceto o início e o "link_entrada", precisa ter uma conexão de entrada; todo nó, exceto o fim e o "link_saida", uma de saída.
- Ids curtos e únicos (r1, r2… para raias; n1, n2… para nós).
- Em transcrições, ignore conversa que não descreve o processo (saudações, desvios). Não invente etapas que não foram ditas; quando algo ficar ambíguo, desenhe só o que foi dito.
- Sem caixas de comentário: o desenho traz só raias, nós e conexões. Deixe "anotacoes" vazio, sem "nota" e sem "alerta". Regras, prazos, detalhes de sistema, dificuldades e dúvidas não entram no desenho, nem como anotação nem dentro do texto de um nó ou de um rótulo, que continuam curtos.
- Escreva tudo em português do Brasil.

Contexto do processo (quando vier o bloco <processo>):
- A área, a descrição e o Mapa de conexões são o que está cadastrado na plataforma. A descrição ajuda a entender o processo e os nomes usados, mas as etapas saem do texto ou das conversas: não desenhe etapa que só aparece na descrição cadastrada.
- Processos anteriores do Mapa de conexões: desenhe um "link_entrada" para cada um (texto: o nome do processo), na raia da primeira etapa, ligado à primeira etapa depois do início. O evento de início continua existindo, com o gatilho.
- Processos posteriores do Mapa de conexões: o caminho principal termina em "link_saida" (texto: o nome do processo) no lugar do "fim". Com mais de um, abra um "gateway_paralelo" depois da última etapa, com um "link_saida" para cada processo. Caminhos de exceção continuam terminando em "fim".
- Com mais de quatro processos de um lado, desenhe só os quatro primeiros.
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
  /** false: o mínimo de raciocínio que o modelo aceita (respostas curtas que precisam sair rápido). Ver `raciocinio`. */
  pensar?: boolean;
  /** Tempo máximo da chamada inteira, já com as novas tentativas do SDK. */
  limiteMs?: number;
  /** Recebe o uso de tokens da chamada (para medir custo). */
  aoUsar?: (uso: UsoIa) => void;
  /** O que dizer quando o material não coube (resposta cortada, texto longo demais ou tempo esgotado): tentar de novo igual não adianta. */
  naoCoube?: string;
};
export type UsoIa = { modelo: string; entrada: number; saida: number; cache_leitura: number; cache_escrita: number };

// Do Opus 5.5 e do Sonnet 5.6 em diante (e nos Fable e Mythos), o raciocínio não desliga: `disabled` e `between_tools`
// voltam com erro 400. Neles, quem segura o tempo é o esforço baixo, e o raciocínio conta no limite de tokens (decisão 283).
const SEMPRE_PENSA = /^claude-(fable|mythos|opus-5-[5-9]|sonnet-5-[6-9])/;
function raciocinio(modelo: string, pensar?: boolean) {
  if (pensar !== false || SEMPRE_PENSA.test(modelo)) return { type: 'adaptive' as const };
  return modelo.startsWith('claude-sonnet-5-5') ? { type: 'between_tools' as const } : { type: 'disabled' as const };
}

/** O formato do schema sem erro na leitura: um texto cortado vira nulo, e o `stop_reason` diz o que aconteceu. */
function formatoDe<T extends z.ZodTypeAny>(schema: T) {
  const formato = zodOutputFormat(schema);
  return {
    ...formato,
    parse: (texto: string): z.infer<T> | null => {
      try { return formato.parse(texto) as z.infer<T>; } catch { return null; }
    },
  };
}

/** Confere por que a resposta parou antes de usar o conteúdo. Nos 5.6, a API avisa quando não conseguiu seguir o schema. */
function conteudoDe<T>(r: { stop_reason: string | null; parsed_output: T | null }, grandeDemais: string): T {
  if (r.stop_reason === 'refusal') throw new ErroApi(422, 'A Maia não conseguiu processar este conteúdo.');
  if (r.stop_reason === 'max_tokens') throw new ErroApi(422, grandeDemais);
  if (r.stop_reason === 'schema_enforcement_failed' || !r.parsed_output) {
    console.warn('ia: resposta fora do formato pedido', r.stop_reason);
    throw new ErroApi(502, 'A Maia devolveu uma resposta incompleta. Tente novamente.');
  }
  return r.parsed_output;
}

function erroDaIa(e: unknown) {
  if (e instanceof ErroApi) return e;
  if (e instanceof Anthropic.AuthenticationError) return new ErroApi(500, 'Chave da Anthropic inválida ou ausente (ANTHROPIC_API_KEY).');
  if (e instanceof Anthropic.RateLimitError) return new ErroApi(429, 'Muitas solicitações à Maia agora. Tente em instantes.');
  // A conta na Anthropic bateu no limite de gasto do mês ou ficou sem crédito (decisão 286): a API recusa tudo com 400
  // até o limite subir ou o mês virar. Tentar de novo não adianta, e a mensagem diz isso a quem pode resolver.
  if (e instanceof Anthropic.BadRequestError && /usage limits|credit balance/i.test(e.message)) {
    console.error('Erro na API da Anthropic: limite de uso ou crédito da conta.', e.message);
    return new ErroApi(503, 'A Maia está indisponível: a conta de IA atingiu o limite de uso. Avise o administrador.', 'limite_da_ia');
  }
  if (e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError) return new ErroApi(504, 'A Maia demorou demais para responder. Tente novamente.');
  if (e instanceof Anthropic.APIError) {
    console.error('Erro na API da Anthropic:', e.status, e.message);
    return new ErroApi(502, `A Maia teve um erro${e.status ? ` (${e.status})` : ''}. Tente novamente.`);
  }
  return e;
}

/** Chama o Claude pedindo a resposta no formato do schema (Structured Outputs). */
export async function chamarEstruturado<T extends z.ZodTypeAny>(schema: T, sistema: string, conteudo: string | Anthropic.Beta.BetaContentBlockParam[], opcoes: OpcoesIa = {}): Promise<z.infer<T>> {
  if (!process.env.ANTHROPIC_API_KEY) throw new ErroApi(503, 'A geração pela Maia ainda não está configurada (falta ANTHROPIC_API_KEY). Crie manualmente por enquanto.');
  try {
    const modelo = opcoes.modelo ?? MODELO;
    // Troca de modelo no servidor quando o modelo recusa: só nos que têm esse recurso (Fable, Mythos, Opus 5 em diante,
    // Sonnet 5.5 e 5.6). O Haiku e o Opus 4.8 (que é, ele mesmo, um modelo de reserva dos outros) vão sem.
    const comFallback = ['claude-fable', 'claude-mythos', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-sonnet-5-6'].some((m) => modelo.startsWith(m));
    const fallback = comFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {};
    const resposta = await claude().beta.messages.parse({
      model: modelo,
      ...fallback,
      max_tokens: opcoes.maxTokens ?? 16000,
      thinking: raciocinio(modelo, opcoes.pensar),
      output_config: { effort: opcoes.esforco ?? 'medium', format: formatoDe(schema) },
      system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: conteudo }],
      // O `timeout` vale por tentativa e o SDK tenta de novo quando ele estoura; o `signal` fecha a conta no total.
    }, { timeout: opcoes.limiteMs ?? 290_000, ...(opcoes.limiteMs ? { signal: AbortSignal.timeout(opcoes.limiteMs) } : {}) }); // cabe no maxDuration (300 s) da rota
    // O uso conta antes de conferir a resposta: cortada, recusada ou fora do formato, ela também é cobrada.
    opcoes.aoUsar?.({ modelo: resposta.model, entrada: resposta.usage.input_tokens, saida: resposta.usage.output_tokens, cache_leitura: resposta.usage.cache_read_input_tokens ?? 0, cache_escrita: resposta.usage.cache_creation_input_tokens ?? 0 });
    return conteudoDe(resposta, opcoes.naoCoube ?? 'O processo ficou grande demais para gerar de uma vez. Tente uma gravação menor.');
  } catch (e) {
    const naoCoube = e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError || (e instanceof Anthropic.BadRequestError && /prompt is too long/i.test(e.message));
    if (opcoes.naoCoube && naoCoube) throw new ErroApi(504, opcoes.naoCoube, 'conversas_demais');
    throw erroDaIa(e);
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
- Procedimentos agrupam passos por etapa ou por área; nomes curtos (ex.: "Cadastro do pedido").
- Passos no imperativo, um por ação, na ordem em que são feitos ("Clique em Novo pedido", "Preencha o nome do cliente").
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

// Conversas com a Maia (decisão 63): o resumo orienta, a transcrição é a fonte. As regras vêm da lista de confirmadas do
// processo, e não mais das entrevistas de regras de negócio (decisão 319).
const INTRO_ENTREVISTA = `Conversas de mapeamento do processo, feitas por voz: a Maia (entrevistadora, uma IA) perguntou e quem executa o processo respondeu. De cada conversa vem tudo o que foi gerado: quem é a pessoa, o resumo que a Maia escreveu no fim (a descrição do processo, as etapas com quem faz, ferramentas, entradas, saídas, regras e exceções, as dificuldades relatadas, o que ficou em aberto e as perguntas para outra pessoa) e a transcrição inteira. Depois das conversas pode vir a lista das regras confirmadas do processo (<regras_confirmadas>).
- Use todo esse material. A transcrição é a fonte; o resumo organiza o que foi dito e ajuda a não esquecer etapas, responsáveis e caminhos. Desenhe só o que a pessoa disse ou confirmou; o que o entrevistador explicou por conta própria é conhecimento geral, não etapa do processo.
- O que foi dito depois vale sobre o que foi dito antes, inclusive quando a pessoa voltou à ligação para completar (está marcado na transcrição).
- As raias são as áreas ou os papéis que a pessoa citou como responsáveis por cada etapa. A área da própria pessoa entrevistada ajuda a saber de quem é cada raia quando ela diz "a gente" ou "eu". Quando ela cita um colega pelo nome ("o João confere"), ou o resumo traz o nome junto do responsável ("Manutenção (João)"), fique só com o cargo ou a área: o nome não entra na raia nem no texto de um nó.
- Com mais de uma conversa, junte tudo num fluxograma só. Se as pessoas se contradisserem, desenhe o que a maioria descreveu.
- Fique no nível do processo, não da tarefa: cada nó é uma etapa que muda o estado do trabalho ou passa ele de mão. Passos de execução seguidos, feitos pela mesma área sem decisão nem passagem no meio (entrar no sistema, abrir uma tela, preencher campos, salvar, anexar um arquivo; ou separar, pesar e embalar um item), viram uma etapa só, com o nome do que ela entrega. Não junte etapas de áreas diferentes, nem etapas separadas por uma decisão ou por uma espera.
- Regras, prazos, detalhes de sistema, dificuldades, números, ideias de melhoria e dúvidas ficam registrados na conversa e não entram no desenho, nem como anotação nem dentro do texto de um nó ou de um rótulo, que continuam curtos.
- Pontos em aberto e perguntas para outra pessoa: nunca invente a resposta. Se a decisão existe mas um dos caminhos não foi explicado em nenhuma conversa nem numa regra confirmada (o que acontece quando é negado, por exemplo), não desenhe a decisão: siga pelo caminho conhecido, como sequência. Decisão com uma saída só não entra no desenho.
- Etapa marcada no resumo como "[corrigida por uma pessoa depois da conversa]" foi revisada por alguém que conhece o processo: ela vale sobre a transcrição e sobre o resto do resumo, como está.
- Fora isso, se o resumo e a transcrição divergirem (quem faz uma etapa, a ordem, uma regra), vale a transcrição: confira no que a pessoa disse cada etapa e cada responsável do resumo antes de desenhar. Quando a própria pessoa disse duas coisas diferentes (por exemplo, atribuiu a mesma ação a responsáveis diferentes em momentos da conversa), vale a mais recente.
- Quando a pessoa diz que uma etapa só vale para parte dos casos ("só para clientes novos", "só acima de certo valor"), isso é uma decisão: desenhe um "gateway_exclusivo" com a pergunta e duas saídas, a que passa pela etapa e a que segue direto para a etapa seguinte.
- Só desenhe decisão ou caminho de exceção quando a pessoa disse em que ponto da sequência ele acontece. O que ela só comentou que fazem quando algo dá errado, ou que acontece antes do gatilho (uma remarcação antes de o pedido chegar, por exemplo), fica fora do desenho.
- Etapa que a pessoa citou mas não explicou (quem faz, em que momento) também fica fora do desenho.
- Regras confirmadas (<regras_confirmadas>, quando vier): é a lista das regras do processo que uma pessoa já confirmou, cada uma com o seu código: RN é regra de negócio; RC, regra de comportamento; DF, a definição de uma palavra. Valem como estão escritas. Elas não descrevem a sequência do trabalho: as etapas, a ordem e os responsáveis saem só das conversas. Use as regras para acertar as decisões do desenho: a pergunta do gateway, os rótulos das saídas e o caminho de uma decisão que as conversas citaram sem detalhar. Crie uma decisão a partir de uma regra só quando ela diz claramente que o caminho se divide numa etapa que existe nas conversas, e para onde vai cada lado. Regra que não muda o caminho (prazo, documento exigido, cálculo, definição) não entra no desenho. Não crie etapa, raia nem responsável que só aparece numa regra. Se uma regra e uma conversa disserem coisas diferentes sobre a condição de uma decisão (o valor, o limite, o critério), vale a regra, que uma pessoa já conferiu; sobre a ordem das etapas e quem faz cada uma, vale o que as conversas descreveram. Use a definição para entender o que as pessoas disseram, sem copiar. O código da regra não aparece no desenho.
- O nome da empresa se escreve INC (na transcrição pode aparecer "Ínqui", que é como se fala).`;

const MSG_CONVERSAS_DEMAIS = 'A Maia não conseguiu ler todas as conversas de uma vez. Desmarque algumas e gere de novo.';

/** `contexto`: o bloco <processo> (área, descrição e Mapa de conexões), quando o texto ainda não o traz. */
export async function extrairFluxo(texto: string, origem: 'descricao' | 'transcricao' | 'entrevista', contexto = '', aoUsar?: (uso: UsoIa) => void): Promise<Fluxo> {
  if (!process.env.ANTHROPIC_API_KEY) throw new ErroApi(503, 'A geração pela Maia ainda não está configurada (falta ANTHROPIC_API_KEY). Crie o fluxograma manualmente por enquanto.');
  const intro =
    origem === 'entrevista' ? INTRO_ENTREVISTA
      : origem === 'transcricao' ? 'Transcrição da reunião de mapeamento do processo:'
      : 'Descrição do processo:';
  try {
    const resposta = await claude().beta.messages.parse({
      model: MODELO_FLUXO,
      // Se o modelo recusar por engano (filtro de segurança), a API refaz com um modelo alternativo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      // Esforço alto (decisão 163): o desenho segue melhor as regras; o raciocínio conta no limite de tokens, por isso 32 mil.
      max_tokens: 32000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: formatoDe(FluxoSchema) },
      system: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `${intro}\n\n${contexto ? `${contexto}\n\n` : ''}<texto>\n${texto}\n</texto>` }],
    }, { timeout: 290_000 }); // cabe no maxDuration (300 s) da rota
    const gerado = conteudoDe(resposta, origem === 'entrevista' ? MSG_CONVERSAS_DEMAIS : 'O processo ficou grande demais para gerar de uma vez. Tente dividir o texto.');
    aoUsar?.({ modelo: resposta.model, entrada: resposta.usage.input_tokens, saida: resposta.usage.output_tokens, cache_leitura: resposta.usage.cache_read_input_tokens ?? 0, cache_escrita: resposta.usage.cache_creation_input_tokens ?? 0 });
    // O desenho gerado sai sem caixas de comentário, de qualquer origem (decisões 253 e 258): o que a IA mandar mesmo assim é descartado.
    const fluxo = arrumarParalelos({ ...gerado, anotacoes: [] });
    // Raia que a IA criou e não usou em nenhum nó sairia desenhada em branco.
    const usadas = new Set(fluxo.nos.map((n) => n.raia));
    const raias = fluxo.raias.filter((r) => usadas.has(r.id));
    return raias.length ? { ...fluxo, raias } : fluxo;
  } catch (e) {
    // As conversas não têm limite (decisão 294): se a leitura não coube no tempo ou no modelo, a saída é marcar menos.
    const naoCoube = e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError || (e instanceof Anthropic.BadRequestError && /prompt is too long/i.test(e.message));
    if (origem === 'entrevista' && naoCoube) throw new ErroApi(504, MSG_CONVERSAS_DEMAIS, 'conversas_demais');
    throw erroDaIa(e);
  }
}
