import 'server-only';
import { custoDoTexto } from './custos';
import { ErroApi } from './http';

// IA para tarefas rápidas de texto (decisões 30 e 189): o "Melhorar com IA" dos POPs e processos.
// Cascata: GPT-6 Luna (OpenAI); se falhar (limite, fora do ar, demora, resposta inválida, chave ausente ou
// recusada), os modelos da Groq: openai/gpt-oss-120b e depois openai/gpt-oss-20b. As duas APIs seguem o formato
// do Chat Completions da OpenAI. Saída sempre em JSON validado por schema (Structured Outputs, modo estrito).

type Provedor = 'OpenAI' | 'Groq';
type Modelo = { id: string; nome: string; provedor: Provedor; url: string; chave: string };

const MODELOS: Modelo[] = [
  { id: 'gpt-6-luna', nome: 'GPT-6 Luna', provedor: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', chave: 'OPENAI_API_KEY' },
  { id: 'openai/gpt-oss-120b', nome: 'GPT-OSS 120B (reserva)', provedor: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', chave: 'GROQ_API_KEY' },
  { id: 'openai/gpt-oss-20b', nome: 'GPT-OSS 20B (reserva)', provedor: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', chave: 'GROQ_API_KEY' },
];

export type PedidoJson = {
  /** Instruções e conteúdo numa mensagem só (os modelos de raciocínio dispensam system prompt). */
  prompt: string;
  /** JSON Schema da resposta: no modo estrito, todo campo em `required` e `additionalProperties: false`. */
  schema: { nome: string; definicao: Record<string, unknown> };
  esforco?: 'low' | 'medium' | 'high';
  maxTokens?: number;
  /** Só na Groq: os modelos de raciocínio da OpenAI não aceitam temperatura. */
  temperatura?: number;
  /** Tempo máximo de cada modelo (ms). */
  limiteMs?: number;
};

class FalhaModelo extends Error {
  constructor(mensagem: string, readonly status?: number) { super(mensagem); }
}

/** O consumo de um pedido, somando as tentativas que chegaram a responder (o modelo de reserva também é cobrado). */
export type GastoDoTexto = { provedor: string; modelo: string; entrada_tokens: number; saida_tokens: number; custo_usd: number };

async function chamar(m: Modelo, p: PedidoJson, chave: string, aoUsar: (entrada: number, saida: number) => void): Promise<unknown> {
  const proprios = m.provedor === 'Groq'
    ? { temperature: p.temperatura ?? 0.4, include_reasoning: false } // só a resposta (o raciocínio viria em message.reasoning)
    : {};
  let r: Response;
  try {
    r = await fetch(m.url, {
      method: 'POST',
      signal: AbortSignal.timeout(p.limiteMs ?? 25_000),
      headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: m.id,
        messages: [{ role: 'user', content: p.prompt }],
        max_completion_tokens: p.maxTokens ?? 4096, // inclui os tokens de raciocínio
        reasoning_effort: p.esforco ?? 'low',
        response_format: { type: 'json_schema', json_schema: { name: p.schema.nome, strict: true, schema: p.schema.definicao } },
        ...proprios,
      }),
    });
  } catch (e) {
    throw new FalhaModelo(e instanceof Error && e.name === 'TimeoutError' ? 'demorou demais' : `sem conexão (${e instanceof Error ? e.message : e})`);
  }
  const j = await r.json().catch(() => null) as { error?: { message?: string }; usage?: { prompt_tokens?: number; completion_tokens?: number }; choices?: { finish_reason?: string; message?: { content?: string; refusal?: string } }[] } | null;
  if (!r.ok) throw new FalhaModelo(`${r.status} ${j?.error?.message ?? ''}`.trim(), r.status);
  // Resposta cortada, recusada ou fora do formato também foi cobrada: o consumo conta antes de qualquer conferência.
  aoUsar(j?.usage?.prompt_tokens ?? 0, j?.usage?.completion_tokens ?? 0);
  const escolha = j?.choices?.[0];
  if (escolha?.finish_reason === 'length') throw new FalhaModelo('resposta cortada no limite de tokens');
  if (escolha?.message?.refusal) throw new FalhaModelo('o modelo recusou o pedido');
  try {
    return JSON.parse(escolha?.message?.content ?? '');
  } catch {
    throw new FalhaModelo('resposta fora do formato JSON');
  }
}

/**
 * Pede uma resposta em JSON e a valida com `validar`. Tenta os modelos em ordem até um responder bem;
 * se `validar` lançar erro, conta como falha daquele modelo; se todos falharem e algum `validar` lançou ErroApi,
 * é esse o erro devolvido (o motivo serve para a pessoa). Devolve o resultado e o nome do modelo que respondeu.
 * `aoGastar` recebe o consumo do pedido (para o painel de custos), inclusive quando todos os modelos falham.
 */
export async function completarJson<T>(p: PedidoJson, validar: (bruto: unknown) => T, aoGastar?: (gasto: GastoDoTexto) => void | Promise<void>): Promise<{ resultado: T; modelo: string }> {
  const disponiveis = MODELOS.filter((m) => process.env[m.chave]);
  if (!disponiveis.length) throw new ErroApi(503, 'A Maia ainda não está configurada para revisar textos (falta OPENAI_API_KEY).');
  let recusa: ErroApi | undefined; // `validar` recusou a resposta com um motivo para a pessoa
  const chaveRecusada = new Set<Provedor>();
  // O gasto leva o nome do último modelo que respondeu; os tokens e o custo somam todas as tentativas.
  const gasto: GastoDoTexto = { provedor: '', modelo: '', entrada_tokens: 0, saida_tokens: 0, custo_usd: 0 };
  const contar = (m: Modelo) => (entrada: number, saida: number) => {
    gasto.provedor = m.provedor; gasto.modelo = m.id; gasto.entrada_tokens += entrada; gasto.saida_tokens += saida; gasto.custo_usd += custoDoTexto(m.id, entrada, saida);
  };
  const avisar = async () => { if (gasto.custo_usd > 0) await Promise.resolve(aoGastar?.(gasto)).catch(() => {}); };
  for (const [i, m] of disponiveis.entries()) {
    if (chaveRecusada.has(m.provedor)) continue; // a mesma chave já foi recusada: não adianta o outro modelo
    try {
      const resultado = validar(await chamar(m, p, process.env[m.chave]!, contar(m)));
      await avisar();
      return { resultado, modelo: `${m.nome} · ${m.provedor}` };
    } catch (e) {
      if (e instanceof FalhaModelo && (e.status === 401 || e.status === 403)) {
        chaveRecusada.add(m.provedor);
        console.error(`ia-texto: a ${m.provedor} recusou a chave (${m.chave})`);
      }
      if (e instanceof ErroApi) recusa = e;
      const proximo = disponiveis[i + 1];
      console.warn(`ia-texto: ${m.id} falhou (${e instanceof Error ? e.message : e})${proximo ? `; tentando ${proximo.id}` : ''}`);
    }
  }
  await avisar();
  throw recusa ?? new ErroApi(502, 'A Maia não respondeu agora. Tente de novo em instantes.');
}
