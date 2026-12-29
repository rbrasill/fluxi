import 'server-only';
import { MODELO_VOZ, URL_SESSOES, VOZ, type historicoParaSessao } from './entrevistas';
import { ErroApi } from './http';

// A sessão de voz da demonstração com a câmera (protótipo). A mesma chamada das entrevistas (POST /v1/live/sessions com a
// oferta WebRTC do navegador), sem entrevista nenhuma por trás. O vídeo não tem campo próprio no pedido: ele vai na
// oferta, e a câmera só é ligada depois, no navegador (guia "Share video" da OpenAI, lido em 29/12/2026):
// - o navegador pede uma faixa de vídeo só de envio antes de criar a oferta, o que negocia o vídeo (H.264) sem abrir a
//   câmera; uma ligação aberta só com áudio não recebe vídeo depois;
// - a câmera liga e desliga trocando a faixa do mesmo envio, sem oferta nova; desligada, as imagens antigas continuam na
//   conversa, então o app avisa o modelo de cada liga e desliga (`session.thinking.append`, sem delegação);
// - o modelo amostra e reduz os quadros: pode perder um movimento rápido e ler errado um texto pequeno;
// - no modo em que a consulta é do app (`delegation: client`), os quadros da câmera não chegam ao app.

type Historico = ReturnType<typeof historicoParaSessao>;

/** O vídeo ao vivo só existe a partir do GPT-Live 1.2. */
export const modeloAceitaVideo = (modelo: string) => !/^gpt-live-1(\.[01])?$/.test(modelo);

/** O pedido de uma sessão: o que vai em `session` para a OpenAI. Uma ligação religada leva o que já foi conversado. */
export function pedidoDaSessao(p: { instrucoes: string; comVideo: boolean; historico?: Historico }) {
  if (p.comVideo && !modeloAceitaVideo(MODELO_VOZ)) throw new ErroApi(503, 'A câmera precisa do GPT-Live 1.2.');
  return {
    model: MODELO_VOZ,
    instructions: p.instrucoes,
    audio: { output: { voice: VOZ } },
    speech_eagerness: 'low' as const, // quem mostra uma atividade pensa e trabalha entre uma frase e outra
    delegation: { type: 'client' as const }, // as consultas quem atende é o app
    store: false,
    ...(p.historico ? { input: p.historico } : {}),
    // O navegador só pode encerrar a sessão, entregar uma fala e avisar o modelo (a câmera ligou, a foto saiu).
    client: { data_channel: { allowed_client_events: ['session.close', 'session.commentary.append', 'session.thinking.append'] } },
  };
}

type Resposta = { session?: { id?: string }; transport?: { sdp?: string }; error?: { message?: string; param?: string | null } };

/** Abre a sessão na OpenAI com a oferta do navegador e devolve a resposta da ligação. */
export async function abrirNaOpenAI(sessao: ReturnType<typeof pedidoDaSessao>, sdp: string, buscar: typeof fetch = fetch): Promise<{ sdp: string; sessao_id: string | null }> {
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new ErroApi(503, 'A conversa por voz ainda não está configurada (falta OPENAI_API_KEY).');
  const pedir = async (session: Record<string, unknown>) => {
    try {
      const r = await buscar(URL_SESSOES, {
        method: 'POST', signal: AbortSignal.timeout(20_000),
        headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
        body: JSON.stringify({ session, transport: { type: 'webrtc', sdp } }),
      });
      return { r, j: await r.json().catch(() => ({})) as Resposta };
    } catch (e) {
      throw new ErroApi(502, `Sem conexão com a OpenAI (${e instanceof Error ? e.message : e}).`);
    }
  };
  let { r, j } = await pedir(sessao);
  // Se a OpenAI recusar o campo do ritmo, a ligação abre sem ele: perder o ajuste é melhor do que não conversar.
  if (r.status === 400 && /speech_eagerness/.test(`${j.error?.param ?? ''} ${j.error?.message ?? ''}`)) {
    console.error(`[demonstração] a OpenAI recusou o ritmo da conversa: ${j.error?.message ?? ''}`);
    const { speech_eagerness: _, ...semRitmo } = sessao;
    ({ r, j } = await pedir(semRitmo));
  }
  if (r.status === 401) throw new ErroApi(502, 'A OpenAI recusou a chave (OPENAI_API_KEY).');
  if (!r.ok || !j.transport?.sdp) throw new ErroApi(502, `A OpenAI não abriu a sessão de voz (${r.status}${j.error?.message ? `: ${j.error.message}` : ''}).`);
  return { sdp: j.transport.sdp, sessao_id: j.session?.id ?? null };
}

// A prova nos dois telefones: uma conversa mínima, só para responder se a Maia vê a câmera, se o microfone continua
// quando a câmera liga e desliga e se a foto sai nítida. Nada é guardado.
const INSTRUCOES_DA_PROVA = `Teste técnico. Quando perguntarem o que você vê, descreva em uma frase o que aparece na câmera. Se não estiver vendo nada, diga que não vê. Não invente. Se pedirem uma foto, responda só: "Vou registrar essa imagem." Fale sempre em português do Brasil, em frases curtas.`;

export async function abrirSessaoDaProva(sdp: string, buscar: typeof fetch = fetch): Promise<{ sdp: string }> {
  const r = await abrirNaOpenAI(pedidoDaSessao({ instrucoes: INSTRUCOES_DA_PROVA, comVideo: true }), sdp, buscar);
  return { sdp: r.sdp };
}
