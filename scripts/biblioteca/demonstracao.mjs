// A demonstração com a câmera (protótipo): o pedido da sessão de voz com vídeo, a abertura na OpenAI (de mentira) e as
// rotas. Sem OpenAI de verdade e sem banco.
import { MODELO_VOZ, VOZ } from '../../lib/server/entrevistas.ts';
import { abrirSessaoDaProva, modeloAceitaVideo, pedidoDaSessao } from '../../lib/server/demonstracao-sessao.ts';
import { regraDe } from '../../lib/server/guarda.ts';
import { pedirAcesso } from '../../lib/demonstracao/acesso.ts';
import { tamanhoDaFoto } from '../../lib/demonstracao/foto.ts';
import { FRASE_DA_FOTO, disseQueVaiRegistrar } from '../../lib/demonstracao/frase.ts';
import { PASSOS_DA_PROVA, PERGUNTAS_DA_PROVA, proximoPasso, textoDoResultado, videoNaOferta, videoNaResposta } from '../../lib/demonstracao/prova.ts';

const statusDe = async (f) => { try { await f(); return null; } catch (e) { return e?.status ?? String(e); } };
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const resposta = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

export default async function (confere) {
  const p = pedidoDaSessao({ instrucoes: 'x', comVideo: true });
  confere('sessão: modelo, voz, sem guardar e consulta no app', p.model === MODELO_VOZ && p.audio.output.voice === VOZ && p.store === false && p.delegation.type === 'client');
  confere('sessão: as instruções vão como vieram', p.instructions === 'x');
  confere('sessão: o navegador só encerra, entrega fala e avisa', p.client.data_channel.allowed_client_events.join() === 'session.close,session.commentary.append,session.thinking.append');
  confere('sessão: ritmo calmo', p.speech_eagerness === 'low');
  confere('sessão: religada leva o histórico', pedidoDaSessao({ instrucoes: 'x', comVideo: false, historico: [{ role: 'user', content: [] }] }).input.length === 1 && !('input' in p));
  confere('vídeo: só a partir do GPT-Live 1.2', !modeloAceitaVideo('gpt-live-1') && !modeloAceitaVideo('gpt-live-1.0') && !modeloAceitaVideo('gpt-live-1.1') && modeloAceitaVideo('gpt-live-1.2') && modeloAceitaVideo('gpt-live-2'));
  confere('rota da prova: só administradores', regraDe('/api/laboratorio/demonstracao/prova/sessao', 'POST').regra === 'admin');

  // A abertura da sessão da prova, com a OpenAI de mentira.
  const chaveDeAntes = process.env.OPENAI_API_KEY;
  try {
    delete process.env.OPENAI_API_KEY;
    let chamou = 0;
    confere('prova: sem a chave da OpenAI, 503 e nenhum pedido', await statusDe(() => abrirSessaoDaProva('v=0 oferta', async () => { chamou++; return resposta(201, {}); })) === 503 && chamou === 0);

    process.env.OPENAI_API_KEY = 'chave-de-teste';
    const pedidos = [];
    const certo = async (url, init) => { pedidos.push({ url: String(url), metodo: init.method, corpo: JSON.parse(init.body), chave: init.headers.authorization }); return resposta(201, { session: { id: 'live_1' }, transport: { type: 'webrtc', sdp: 'v=0 resposta' } }); };
    const r = await abrirSessaoDaProva('v=0 oferta', certo);
    confere('prova: devolve só a resposta da ligação', r.sdp === 'v=0 resposta' && Object.keys(r).join() === 'sdp', r);
    const c = pedidos[0]?.corpo;
    confere('prova: um pedido, com a oferta do navegador', pedidos.length === 1 && pedidos[0].metodo === 'POST' && c.transport.type === 'webrtc' && c.transport.sdp === 'v=0 oferta' && pedidos[0].chave === 'Bearer chave-de-teste');
    confere('prova: a sessão é a do teste técnico, sem guardar', c.session.model === MODELO_VOZ && c.session.store === false && /^Teste técnico\./.test(c.session.instructions) && /Não invente\./.test(c.session.instructions) && !('input' in c.session));

    confere('prova: pedida uma foto, a Maia responde com a frase combinada', c.session.instructions.toLowerCase().includes(FRASE_DA_FOTO));
    let vezes = 0;
    const semRitmo = async (_url, init) => {
      vezes++;
      return 'speech_eagerness' in JSON.parse(init.body).session ? resposta(400, { error: { message: 'Unknown parameter', param: 'session.speech_eagerness' } }) : resposta(201, { transport: { sdp: 'v=0 sem ritmo' } });
    };
    const erroDoConsole = console.error;
    console.error = () => {}; // o servidor registra a recusa: aqui ela é esperada
    try { confere('prova: recusado o ritmo, a ligação abre sem ele', (await abrirSessaoDaProva('v=0 oferta', semRitmo)).sdp === 'v=0 sem ritmo' && vezes === 2); }
    finally { console.error = erroDoConsole; }
    confere('prova: outro erro 400 não é tentado de novo', await statusDe(() => abrirSessaoDaProva('v=0 oferta', async () => resposta(400, { error: { message: 'SDP inválido', param: 'transport.sdp' } }))) === 502);
    confere('prova: chave recusada pela OpenAI, 502', await statusDe(() => abrirSessaoDaProva('v=0 oferta', async () => resposta(401, { error: { message: 'no' } }))) === 502);
    confere('prova: resposta sem a ligação, 502', await statusDe(() => abrirSessaoDaProva('v=0 oferta', async () => resposta(201, { session: { id: 'live_2' } }))) === 502);
    confere('prova: OpenAI fora do ar, 502', await statusDe(() => abrirSessaoDaProva('v=0 oferta', async () => { throw new Error('sem rede'); })) === 502);
    let mensagem = '';
    try { await abrirSessaoDaProva('v=0 oferta', async () => resposta(500, { error: { message: 'falhou lá' } })); } catch (e) { mensagem = e.message; }
    confere('prova: o erro diz o que a OpenAI respondeu, sem a chave', /500/.test(mensagem) && /falhou lá/.test(mensagem) && !/chave-de-teste/.test(mensagem), mensagem);
  } finally {
    if (chaveDeAntes === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = chaveDeAntes;
  }

  // O acesso: microfone e câmera pedidos juntos, no começo. A câmera fica liberada, mas desligada.
  {
    const faixa = (kind) => ({ kind, parou: false, stop() { this.parou = true; } });
    const fluxo = (...f) => ({ getAudioTracks: () => f.filter((x) => x.kind === 'audio'), getVideoTracks: () => f.filter((x) => x.kind === 'video'), getTracks: () => f, removeTrack(x) { f.splice(f.indexOf(x), 1); } });
    const erro = (name) => Object.assign(new Error('recusado'), { name });
    const pedidos = [], audio = faixa('audio'), video = faixa('video');
    const a = await pedirAcesso({ audio: { channelCount: 1 }, video: { facingMode: 'environment' } }, async (o) => { pedidos.push(o); return fluxo(audio, video); });
    confere('acesso: um pedido só, com microfone e câmera', pedidos.length === 1 && !!pedidos[0].audio && !!pedidos[0].video, pedidos);
    confere('acesso: a câmera fica liberada e desligada; o microfone segue', a.camera === true && video.parou && !audio.parou && a.microfone.getTracks().length === 1);
    const deNovo = [], sozinho = faixa('audio');
    const b = await pedirAcesso({ audio: true, video: true }, async (o) => { deNovo.push(o); if (o.video) throw erro('NotAllowedError'); return fluxo(sozinho); });
    confere('acesso: câmera negada, a conversa segue só com o microfone', deNovo.length === 2 && !deNovo[1].video && b.camera === false && !sozinho.parou && /NotAllowedError/.test(b.motivo), b.motivo);
    let falhou = '';
    try { await pedirAcesso({ audio: true, video: true }, async () => { throw erro('NotAllowedError'); }); } catch (e) { falhou = e.name; }
    confere('acesso: sem microfone não há conversa', falhou === 'NotAllowedError');
    const soVoz = [];
    const c = await pedirAcesso({ audio: true }, async (o) => { soVoz.push(o); return fluxo(faixa('audio')); });
    confere('acesso: a conversa sem câmera não pede a câmera', soVoz.length === 1 && !('video' in soVoz[0]) && c.camera === false && c.motivo === null);
  }

  // A foto: o tamanho em que o quadro da câmera é guardado.
  confere('foto: o lado maior cai para 1.920, na mesma proporção', igual(tamanhoDaFoto(3840, 2160), { largura: 1920, altura: 1080 }) && igual(tamanhoDaFoto(2160, 3840), { largura: 1080, altura: 1920 }));
  confere('foto: menor que o limite fica como veio', igual(tamanhoDaFoto(1280, 720), { largura: 1280, altura: 720 }) && igual(tamanhoDaFoto(1920, 1080), { largura: 1920, altura: 1080 }));
  confere('foto: o limite pode ser outro', igual(tamanhoDaFoto(4000, 3000, 1000), { largura: 1000, altura: 750 }));
  confere('foto: câmera sem imagem não vira foto', tamanhoDaFoto(0, 0) === null && tamanhoDaFoto(1280, 0) === null);

  // A frase com que a Maia avisa que vai registrar a imagem.
  confere('frase: a combinada', FRASE_DA_FOTO === 'vou registrar essa imagem');
  confere('frase: reconhecida no meio da fala, com maiúsculas, acento e pontuação', disseQueVaiRegistrar('Segura aí. Vou registrar essa imagem, tá?') && disseQueVaiRegistrar('VOU REGISTRAR, ESSA IMAGEM') && disseQueVaiRegistrar('vou  registrar esta imagem'));
  confere('frase: outra fala não tira foto', !disseQueVaiRegistrar('Você quer registrar essa imagem?') && !disseQueVaiRegistrar('vou registrar') && !disseQueVaiRegistrar(''));

  // O que o navegador ofereceu e o que a OpenAI aceitou de vídeo.
  const oferta = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\nm=video 9 UDP/TLS/RTP/SAVPF 96 102\r\na=rtpmap:96 VP8/90000\r\na=rtpmap:102 H264/90000\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  confere('oferta: com vídeo e H.264', igual(videoNaOferta(oferta), { video: true, h264: true }));
  confere('oferta: vídeo sem H.264', igual(videoNaOferta(oferta.replace('a=rtpmap:102 H264/90000\r\n', '')), { video: true, h264: false }));
  confere('oferta: só áudio', igual(videoNaOferta('v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\n'), { video: false, h264: false }));
  confere('resposta: vídeo aceito', videoNaResposta('v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=video 9 UDP/TLS/RTP/SAVPF 102\r\na=recvonly\r\n') === true);
  confere('resposta: vídeo recusado (porta 0 ou inativo) ou ausente', videoNaResposta('v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=video 0 UDP/TLS/RTP/SAVPF 102\r\n') === false && videoNaResposta('v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 102\r\na=inactive\r\n') === false && videoNaResposta('v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n') === false);

  // O resultado que o Rafael copia do telefone.
  const texto = textoDoResultado({
    aparelho: 'Navegador de teste', tela: '390 × 844', quando: '2026-12-29T15:04:05.000Z',
    respostas: { [PERGUNTAS_DA_PROVA[0].id]: 'sim', [PERGUNTAS_DA_PROVA[1].id]: 'nao' },
    registro: [{ s: 0, texto: 'Ligação aberta' }, { s: 75.4, texto: 'Câmera ligada' }],
    conversa: [{ quem: 'ia', texto: 'Oi, estou ouvindo.' }, { quem: 'pessoa', texto: 'O que você vê?' }],
    desconhecidos: ['session.algo.novo'],
  });
  confere('resultado: aparelho, tela e data', /Navegador de teste/.test(texto) && /390 × 844/.test(texto) && /2026-12-29T15:04:05/.test(texto));
  confere('resultado: cada pergunta com a resposta, e a que ficou sem', PERGUNTAS_DA_PROVA.every((q) => texto.includes(q.texto)) && texto.includes(`${PERGUNTAS_DA_PROVA[0].texto} Sim`) && texto.includes(`${PERGUNTAS_DA_PROVA[1].texto} Não`) && texto.includes(`${PERGUNTAS_DA_PROVA[2].texto} Sem resposta`), texto);
  confere('resultado: "não testei" é diferente de "não"', textoDoResultado({ aparelho: 'x', tela: 'y', quando: 'z', respostas: { [PERGUNTAS_DA_PROVA[1].id]: 'nao_testei' }, registro: [], conversa: [], desconhecidos: [] }).includes(`${PERGUNTAS_DA_PROVA[1].texto} Não testei`));
  confere('resultado: o registro com o tempo', texto.includes('00:00 Ligação aberta') && texto.includes('01:15 Câmera ligada'), texto);
  confere('resultado: a conversa dos dois lados', texto.includes('Maia: Oi, estou ouvindo.') && texto.includes('Pessoa: O que você vê?'));
  confere('resultado: eventos que o app não conhece', texto.includes('session.algo.novo'));
  confere('resultado: vazio não deixa "undefined"', !/undefined|null/.test(textoDoResultado({ aparelho: 'x', tela: 'y', quando: 'z', respostas: {}, registro: [], conversa: [], desconhecidos: [] })));
  // O roteiro da prova: a página marca sozinha o que já foi feito e mostra o que falta.
  const ids = PASSOS_DA_PROVA.map((x) => x.id);
  confere('roteiro: começa por ligar e termina por copiar', ids[0] === 'ligar' && ids.at(-1) === 'copiar' && ['ver', 'desligada', 'foto', 'frase', 'volta'].every((i) => ids.includes(i)));
  confere('roteiro: o próximo é o primeiro que falta, mesmo fora de ordem', proximoPasso([]).id === 'ligar' && proximoPasso(['ligar', 'ver']).id === 'desligada' && proximoPasso(['ligar', 'foto', 'frase']).id === 'ver');
  confere('roteiro: tudo feito, nada a mostrar', proximoPasso(ids) === null);
  const comRoteiro = textoDoResultado({ aparelho: 'x', tela: 'y', quando: 'z', respostas: {}, registro: [], conversa: [], desconhecidos: [], passos: ['ligar', 'foto'] });
  confere('resultado: diz o que do roteiro foi feito e o que não foi', comRoteiro.includes(`Feito: ${PASSOS_DA_PROVA[0].texto}`) && comRoteiro.includes(`Não feito: ${PASSOS_DA_PROVA.find((x) => x.id === 'frase').texto}`) && comRoteiro.split('Não feito: ').length === PASSOS_DA_PROVA.length - 1, comRoteiro);
  confere('resultado: uma ligação nova fica separada na conversa', textoDoResultado({ aparelho: 'x', tela: 'y', quando: 'z', respostas: {}, registro: [], conversa: [{ quem: 'ia', texto: 'Oi.' }, { quem: 'marca', texto: 'Nova ligação' }, { quem: 'ia', texto: 'Oi de novo.' }], desconhecidos: [] }).includes('Maia: Oi.\nNova ligação\nMaia: Oi de novo.'));
  confere('prova: as três perguntas do desenho estão entre as da prova', ['A Maia descreveu o que a câmera mostrava?', 'A voz continuou depois de ligar e desligar a câmera?', 'Dá para ler o rótulo na foto?'].every((t) => PERGUNTAS_DA_PROVA.some((q) => q.texto === t)));
}
