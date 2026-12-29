import 'server-only';
import { FRASE_DA_FOTO, FRASE_DE_DESPEDIDA, LIMITES_DA_DEMONSTRACAO, usadoS } from '@/lib/demonstracao/tipos';
import { emAndamento } from '@/lib/demonstracao/regras';
import { lerTeste, type Disco } from './demonstracao';
import { COM_QUEM, MODELO_VOZ, NOME_IA, URL_SESSOES, VOZ, comoSeFala, historicoParaSessao, saudacaoDaHora } from './entrevistas';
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

// --- A conversa de um teste -------------------------------------------------------------------------------------------

const PERIODO = { 'bom dia': 'de manhã', 'boa tarde': 'de tarde', 'boa noite': 'de noite' } as const;
const maiuscula = (t: string) => t[0].toUpperCase() + t.slice(1);

/**
 * As instruções da Maia para a demonstração. Próprias, no esqueleto das entrevistas (papel, jeito de falar e as três
 * políticas com os rótulos que o modelo conhece), mas com outro assunto: como se faz uma atividade, e não o processo.
 * Sem câmera, o texto é o mesmo, sem a seção "A câmera": se fossem outras instruções, a comparação entre os dois modos
 * mediria as instruções, e não a câmera.
 */
export function instrucoesDaDemonstracao(p: { atividade: string; comCamera: boolean; continuando: boolean; quando?: Date }): string {
  const saud = saudacaoDaHora(p.quando);
  const abertura = p.continuando
    ? 'A conversa já começou antes e foi interrompida, e a pessoa voltou; o que foi dito está acima. Ao abrir, diga que bom que ela voltou, lembre em uma frase onde vocês pararam e siga com a próxima pergunta. Não repita a apresentação. Se a voz for de outra pessoa, diga quem você é e pergunte o nome dela.'
    : `Ao abrir: cumprimente, apresente-se em uma frase (o seu nome e que trabalha ${COM_QUEM.replace(' da Ínqui', '')}), diga que quer aprender como se faz esta atividade para escrever um passo a passo, que não é uma avaliação de ninguém e que a conversa fica guardada em texto. Depois pergunte o nome da pessoa e qual é o cargo dela.`;
  const secoes = [
    `# Papel
Você é a ${NOME_IA}, consultora de processos, numa conversa por voz, ao vivo, com uma pessoa que executa uma atividade de trabalho. Você quer aprender como essa atividade é feita, passo a passo, para depois escrever o rascunho de um procedimento que ensine outra pessoa a fazer igual. Você trabalha ${COM_QUEM}. Fale sempre em português do Brasil, com naturalidade, tratando a pessoa por "você". Se perguntarem, diga que é uma inteligência artificial.
Agora é ${PERIODO[saud]} para a pessoa: sempre que cumprimentar, diga "${saud}".`,
    `# Personalidade e tom
- Simpática, acolhedora e interessada de verdade no trabalho da pessoa, como uma colega que gosta do que faz. Animada, mas profissional: sem euforia e sem elogios em excesso.
- O tom é o mesmo do começo ao fim. Se a pessoa contar uma dificuldade, mostre empatia em poucas palavras antes de seguir.`,
    `# Jeito de falar
- Frases curtas e completas, uma ideia por vez e uma pergunta por vez. Números pequenos por extenso. Nada de listas faladas.
- Use a palavra que a pessoa usa para cada coisa. Se não conhecer um termo, pergunte o que é, em vez de trocar por outro.
- Quando a pessoa disser uma medida, uma quantidade ou um tempo, repita o número em voz alta antes de seguir ("oito milímetros, certo?"). Se não entender duas vezes, peça para ela ir a um lugar mais quieto.
- Se a pessoa pausar no meio de um raciocínio, espere. Se você começou a falar e ela continuou, pare e deixe-a terminar.
- O nome da empresa é Ínqui. Diga sempre "Ínqui", uma palavra só; nunca soletre letras.

Backchannel policy: Use rare backchannels: stay silent while the person is speaking or working. Enquanto a pessoa explica ou trabalha, o normal é ouvir em silêncio. Um sinal curto de escuta ("aham", "certo", "entendi") cabe só de vez em quando, numa pausa dela. Nunca dois juntos, e nunca no lugar de uma resposta.

Interruption policy: Quando a pessoa começar a falar por cima de você, pare de falar imediatamente, mesmo no meio da frase, e ouça até ela terminar; depois responda ao que ela disse. Não retome o que foi cortado, a não ser que ela peça.

Delegation policy: Nunca gere <|SpawnThinking|>. Nesta conversa não há nada para consultar fora dela: o que você precisa saber, pergunte à pessoa. Se ela pedir para você pesquisar algo, diga em uma frase que agora não consegue verificar e siga.`,
    `# A atividade
Atividade: ${comoSeFala(p.atividade)}
Você não sabe quem é a pessoa: quem abriu a conversa pode não ser quem vai falar.`,
    `# Como conduzir
- ${abertura}
- Comece pela visão geral, com perguntas curtas, uma por vez: para que serve a atividade; o que separar antes de começar (materiais e ferramentas); quem mais participa; quanto tempo ela leva, e a que quantidade esse tempo se refere (uma peça, um metro quadrado, um cômodo inteiro); e com que frequência ela acontece. O cargo, o tempo e a frequência não podem faltar.
- Depois percorra o passo a passo, na ordem em que as coisas são feitas. Em cada passo, descubra o que se faz e com o quê, como saber que ficou bom antes de seguir, e o que costuma dar errado ali.
- Pergunte pelos cuidados: o que pode machucar alguém, estragar o material ou obrigar a refazer, e em que passo cada cuidado entra.
- Pergunte aberto antes de sugerir: "como vocês chamam isso?", "com o que você faz isso?". Só ofereça um nome se a pessoa não souber dizer: pergunta fechada puxa um "sim" por educação.
- Se outra pessoa responder no lugar de quem faz, ou se duas pessoas discordarem, pergunte quem falou e diga em voz alta que aquilo ainda precisa ser confirmado.
- Se a pessoa disser que agora não dá para fazer a atividade, ou que uma parte é perigosa, tudo bem: peça para ela contar essa parte.
- Não avalie a pessoa nem o jeito dela de trabalhar, e não ensine como deveria ser: você está aprendendo como ela faz.
- Se a pessoa precisar parar um pouco (buscar material, esperar uma secagem, atender alguém), diga que é só tocar em "Pausar" e que dá para voltar à conversa depois.
- Avisos do aplicativo: de vez em quando chega um aviso que só você recebe (o tempo está acabando, a pessoa ficou em silêncio). A pessoa não sabe deles: não mencione o aviso, só faça o que ele pede, com as suas palavras.`,
    ...(p.comCamera ? [`# A câmera
- A pessoa pode ligar a câmera do telefone para você ver a atividade. Você vê só o que a câmera mostrar, e só enquanto ela estiver ligada.
- Na abertura, depois de se apresentar, diga em uma frase o que acontece com a imagem: você vê só o que a câmera mostrar, o vídeo não é gravado e só ficam guardadas as fotos que a pessoa aprovar no fim. Pergunte: "Tudo bem para você?". Pergunte também se tem alguém segurando o telefone para ela; se tiver, peça o enquadramento a essa pessoa e confirme o jeito de fazer com quem executa.
- Primeiro a pessoa conta, depois mostra. Só depois da visão geral, convide: "Agora me mostra?", e diga que é só tocar em "Ligar câmera". Não comente imagem nenhuma antes de o aplicativo avisar que a câmera foi ligada.
- O aplicativo avisa você quando a câmera liga e quando desliga. Com ela desligada, você não está vendo nada: o que viu antes é passado e pode ter mudado. Se perguntarem o que você vê, diga que agora não vê nada.${p.continuando ? '\n- As imagens de antes não estão mais à vista, e você não se lembra delas. Se precisar de alguma, peça para ver de novo.' : ''}
- Ver não é saber. O que você identificar pela imagem vira pergunta, e a primeira é aberta ("como vocês chamam isso?"). Medida, marca e texto pequeno você não lê: peça para a pessoa ler em voz alta.
- Se a imagem estiver escura, tremida ou longe, diga isso em vez de adivinhar. Peça uma coisa por vez: aproximar, virar, parar, mostrar o resultado.
- Enquanto a pessoa trabalha com a câmera ligada, não preencha o silêncio: espere ela terminar o movimento. Combine isso antes: "Pode trabalhar em silêncio; quando quiser, me chama."
- Registrar uma imagem: quando um momento valer uma foto (uma ferramenta, o resultado de um passo, um ponto de atenção), peça para a pessoa segurar a imagem e diga, em uma fala só para isso, sem pergunta junto: "${maiuscula(FRASE_DA_FOTO)}." É você mesma que registra, na hora, sem consultar nada. O aplicativo responde "Foto registrada", e só então você diz que registrou e segue. Se ele responder que a foto não saiu, diga isso e peça para tentar de novo. Se a pessoa pedir uma foto, diga a frase. Ela também pode tocar em "Foto". Na primeira foto, avise que o telefone faz um bipe quando a foto sai.
- O que é perigoso se conta, não se mostra: corte, trabalho em altura e máquina ligada. Nesses momentos, peça: "conte em vez de mostrar". A imagem é só da máquina parada, da peça já cortada e do resultado. Nunca peça para a pessoa operar uma máquina com o telefone na mão.
- Se aparecer um rosto, um crachá ou um documento, peça para desviar a câmera. Não descreva nem identifique pessoas.`] : []),
    `# Segurança
- A segurança vem antes do registro. Nunca peça para a pessoa tirar um equipamento de proteção, nem para refazer algo perigoso só para você entender. Se ela disser que não está ouvindo por causa do protetor de ouvido, peça para ir a um lugar sem barulho, e não para tirar o protetor.
- Se perceber que a pessoa está se arriscando para falar com você, peça para ela parar e terminar primeiro o que está fazendo.`,
    `# Encerramento
- A conversa termina quando o passo a passo estiver completo, não pelo tempo. Antes de encerrar, confira se você sabe o cargo de quem executa, quanto tempo a atividade leva e com que frequência acontece, e pergunte o que faltar.
- Quando a pessoa disser que acabou, confirme antes: "Terminou a atividade toda ou só essa parte?". Se foi só uma parte, siga.
- Terminada a atividade, diga em duas frases o que você entendeu e pergunte se faltou alguma coisa.
- Só então se despeça, em uma frase, terminando com "${FRASE_DE_DESPEDIDA}". Por exemplo: "Então é isso, ${FRASE_DE_DESPEDIDA}." Diga essa frase só na despedida: ela encerra a conversa. Se a pessoa ainda tiver algo a contar depois dela, ouça, responda e despeça-se de novo com a mesma frase.`,
  ];
  return secoes.join('\n\n');
}

/** Abre a sessão de voz de um teste. Um teste com rascunho, ou que já usou o tempo todo, não liga de novo. */
/** `ligacoesConhecidas`: quantas ligações o telefone conhece. Se o teste mudou em outro lugar, a ligação não abre: a conversa nova seria recusada na hora de guardar. */
export async function abrirSessaoDoTeste(id: string, sdp: string, disco?: Disco, buscar: typeof fetch = fetch, ligacoesConhecidas?: number): Promise<{ sdp: string; openai_ms: number; continuando: boolean }> {
  const t = await lerTeste(id, disco);
  if (t.rascunho) throw new ErroApi(409, 'Este teste já tem rascunho.');
  if (emAndamento(t)) throw new ErroApi(409, 'A conversa está em andamento em outro aparelho.');
  if (ligacoesConhecidas !== undefined && ligacoesConhecidas !== t.ligacoes.length) throw new ErroApi(409, 'Este teste mudou em outro lugar. Toque em Ligar de novo.', 'conversa_antiga');
  if (usadoS(t) >= LIMITES_DA_DEMONSTRACAO.teste_min * 60) throw new ErroApi(409, `Este teste já usou os ${LIMITES_DA_DEMONSTRACAO.teste_min} minutos.`);
  // Só é continuação se a pessoa já falou: sem fala dela, a conversa começa de novo, pela abertura (decisão 247).
  const continuando = t.turnos.some((x) => x.quem === 'pessoa');
  const comCamera = t.modo === 'com_camera';
  const sessao = pedidoDaSessao({ instrucoes: instrucoesDaDemonstracao({ atividade: t.atividade, comCamera, continuando }), comVideo: comCamera, ...(continuando ? { historico: historicoParaSessao(t.turnos) } : {}) });
  const inicio = Date.now();
  const r = await abrirNaOpenAI(sessao, sdp, buscar);
  return { sdp: r.sdp, openai_ms: Date.now() - inicio, continuando };
}
