// O motor da ligação da demonstração (lib/demonstracao/motor.ts), rodando de verdade com um navegador de mentira: mídia,
// ligação, relógio e servidor são dublês. O que se confere é o que a pessoa encontra: a câmera que para, a foto que sai, a
// despedida que encerra, a conversa que não se perde.
import { MotorDaDemonstracao } from '../../lib/demonstracao/motor.ts';
import { quadroEmJpeg } from '../../lib/demonstracao/foto.ts';
import { LIMITES_DA_DEMONSTRACAO, SEM_CONTAGENS } from '../../lib/demonstracao/tipos.ts';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const TETO_S = LIMITES_DA_DEMONSTRACAO.teste_min * 60;

function mundoDeMentira() {
  const w = { faixas: [], enviados: [], guardadas: [], emCurso: 0, maiorEmCurso: 0, canal: null, atrasoDaMidia: 0, atrasoAoGuardar: 0, negaCamera: false, salto: 0, confirmaOFim: true, aparelho: 'iPhone', ordem: [] };
  const faixa = (kind) => { const f = { kind, readyState: 'live', enabled: true, muted: false, onended: null, stop() { this.readyState = 'ended'; } }; w.faixas.push(f); return f; };
  const fluxo = (o) => {
    const fs = [...(o.audio ? [faixa('audio')] : []), ...(o.video ? [faixa('video')] : [])];
    return { getTracks: () => [...fs], getAudioTracks: () => fs.filter((f) => f.kind === 'audio'), getVideoTracks: () => fs.filter((f) => f.kind === 'video'), removeTrack(x) { fs.splice(fs.indexOf(x), 1); } };
  };
  const antes = { fetch: globalThis.fetch, setInterval: globalThis.setInterval, agora: performance.now, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
  const real = performance.now.bind(performance);
  performance.now = () => real() + w.salto;
  globalThis.setInterval = () => 0; // o tique e o salvamento periódico são chamados pelo teste, na hora que ele quiser
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get userAgent() { return w.aparelho; }, mediaDevices: { getUserMedia: async (o) => { await espera(w.atrasoDaMidia); if (o.video && w.negaCamera) throw new DOMException('recusado', 'NotAllowedError'); if (o.audio) w.ordem.push('microfone'); return fluxo(o); } } } });
  w.ouvintes = {};
  globalThis.window = { addEventListener(nome, f) { w.ouvintes[nome] = f; }, removeEventListener(nome) { delete w.ouvintes[nome]; } };
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {}, createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob(pronto) { pronto(new Blob(['jpeg'])); } }) };
  globalThis.AudioContext = class { constructor() { w.ordem.push('som'); } currentTime = 0; destination = {}; resume() { return Promise.resolve(); } close() { return Promise.resolve(); } createOscillator() { return { frequency: {}, connect: (x) => x, start() {}, stop() {} }; } createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x) => x }; } };
  globalThis.RTCPeerConnection = class {
    iceGatheringState = 'complete'; connectionState = 'connected'; localDescription = null;
    addTrack() {} addEventListener() {}
    addTransceiver() { return { sender: { replaceTrack: async () => {} } }; }
    createDataChannel() { // Como a OpenAI, o canal confirma o fim da sessão logo depois do pedido.
      const canal = { readyState: 'open', onmessage: null, send(t) { const m = JSON.parse(t); w.enviados.push(m); if (m.type === 'session.close' && w.confirmaOFim) setTimeout(() => this.onmessage?.({ data: JSON.stringify({ type: 'session.closed' }) }), 1); }, close() { this.readyState = 'closed'; } }; w.canal = canal; return canal; }
    async createOffer() { return { type: 'offer', sdp: 'v=0 oferta' }; }
    async setLocalDescription(d) { this.localDescription = d; }
    async setRemoteDescription() { setTimeout(() => w.canal.onmessage({ data: JSON.stringify({ type: 'session.started' }) }), 0); }
    close() { this.connectionState = 'closed'; }
  };
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/conversa')) {
      w.emCurso++; w.maiorEmCurso = Math.max(w.maiorEmCurso, w.emCurso);
      const corpo = JSON.parse(init.body);
      await espera(w.atrasoAoGuardar);
      w.guardadas.push(corpo); w.emCurso--;
      return new Response(JSON.stringify({ ok: true }));
    }
    return new Response(JSON.stringify({ sdp: 'v=0 resposta', openai_ms: 1, continuando: false }));
  };
  w.desfazer = () => {
    globalThis.fetch = antes.fetch; globalThis.setInterval = antes.setInterval; performance.now = antes.agora;
    if (antes.navigator) Object.defineProperty(globalThis, 'navigator', antes.navigator); else delete globalThis.navigator;
    for (const nome of ['window', 'document', 'AudioContext', 'RTCPeerConnection']) delete globalThis[nome];
  };
  w.vivas = () => w.faixas.filter((f) => f.readyState === 'live').map((f) => f.kind).sort().join() || 'nenhuma';
  w.chega = (m) => w.canal.onmessage({ data: JSON.stringify(m) });
  w.maia = (delta, m = {}) => w.chega({ type: 'session.output_transcript.delta', delta, ...m });
  w.pessoa = (delta, m = {}) => w.chega({ type: 'session.input_transcript.delta', delta, ...m });
  return w;
}

export default async function (confere) {
  const w = mundoDeMentira();
  const VIDEO = { videoWidth: 1080, videoHeight: 1920, readyState: 4, srcObject: null, play: async () => {} };
  const novo = async ({ modo = 'com_camera', ligacoes = [], liga = true } = {}) => {
    w.faixas.length = 0; w.enviados.length = 0; w.guardadas.length = 0; w.maiorEmCurso = 0;
    const eventos = [], relogios = [];
    const m = new MotorDaDemonstracao({ teste: { id: 'a0000000-0000-4000-8000-000000000001', modo, turnos: [], ligacoes, contagens: { ...SEM_CONTAGENS }, fotos: [] }, fotosJaTiradas: 0, video: () => VIDEO, aoEvento: (e) => eventos.push(e) });
    m.depois = (ms, f) => relogios.push({ ms, f }); // os relógios do motor também ficam na mão do teste
    if (liga) await m.iniciar();
    const fim = () => eventos.find((e) => e.tipo === 'fim');
    const passa = (s) => { w.salto += s * 1000; m.tique(); };
    const dispara = async () => { const prontos = [...relogios]; relogios.length = 0; prontos.forEach((r) => r.f()); await espera(15); };
    return { m, eventos, relogios, fim, passa, dispara };
  };
  const ditos = (tipo) => w.enviados.filter((e) => e.type === tipo).map((e) => e.content);
  try {
    // A câmera só filma quando a pessoa liga, e para quando ela desliga ou pausa.
    { const { m } = await novo(); w.atrasoDaMidia = 20;
      const a = m.ligarCamera(), b = m.ligarCamera(); await Promise.all([a, b]);
      confere('câmera: dois toques em "Ligar câmera" abrem uma câmera só', w.faixas.filter((f) => f.kind === 'video' && f.readyState === 'live').length === 1, w.vivas());
      await m.desligarCamera();
      confere('câmera: desligada, nenhuma imagem continua sendo captada', w.vivas() === 'audio', w.vivas());
      await m.encerrar(); w.atrasoDaMidia = 0; }
    { const { m } = await novo(); w.atrasoDaMidia = 30; w.atrasoAoGuardar = 60;
      const abrindo = m.ligarCamera(); await espera(5); await m.encerrar(); await abrindo;
      confere('pausar com a câmera ainda abrindo: nada fica ligado', w.vivas() === 'nenhuma', w.vivas());
      w.atrasoDaMidia = 0; w.atrasoAoGuardar = 0; }
    { const { m } = await novo({ liga: false }); w.atrasoDaMidia = 30;
      const ligando = m.iniciar().catch(() => {}); await espera(5); await m.encerrar('pagina'); await ligando; await espera(20);
      confere('sair da página com a permissão ainda aberta: o microfone não fica ligado', w.vivas() === 'nenhuma', w.vivas());
      w.atrasoDaMidia = 0; }
    { const { m, eventos } = await novo(); w.negaCamera = true;
      await m.ligarCamera();
      confere('câmera que não abre: a tela avisa e a Maia fica sabendo', eventos.some((e) => e.tipo === 'aviso' && e.aviso === 'camera_negada' && e.ativo) && ditos('session.thinking.append').some((c) => /A câmera não abriu/.test(c)), ditos('session.thinking.append'));
      w.negaCamera = false; await m.encerrar(); }

    // A despedida encerra a ligação, mesmo que a pessoa responda por educação.
    { const { m, fim, passa } = await novo();
      w.maia('Então é isso, obrigada pela conversa.'); w.pessoa('Obrigado, tchau!');
      passa(2); confere('despedida: a resposta de cortesia não encerra antes de 3 segundos', !fim());
      passa(2); await espera(20);
      confere('despedida: "obrigado, tchau" não segura a ligação aberta', fim()?.motivo === 'encerrada', fim()?.motivo ?? 'continua aberta');
      await m.encerrar(); }
    { const { m, fim, passa } = await novo();
      w.maia('Então é isso, obrigada pela conversa.'); w.pessoa('Espera, esqueci de falar do rejunte, tem mais uma etapa.');
      passa(5); await espera(5);
      confere('despedida: quem ainda tem o que contar segura a conversa', !fim());
      await m.encerrar(); }

    // A frase da foto, mesmo com um "tá" no meio.
    { const { m, eventos, dispara } = await novo(); await m.ligarCamera();
      w.maia('Segura aí. Vou registrar '); w.pessoa('tá'); w.maia('essa imagem.');
      await dispara();
      confere('foto: um "tá" no meio da frase da Maia não cancela a foto', eventos.filter((e) => e.tipo === 'foto').length === 1, eventos.map((e) => e.tipo).join());
      confere('foto da Maia: a resposta do app faz a Maia falar', ditos('session.commentary.append').some((c) => /Foto registrada/.test(c)), w.enviados.map((e) => `${e.type}: ${e.content}`));
      await m.tirarFoto('pessoa');
      confere('foto pelo botão: a Maia fica sabendo, sem precisar falar', ditos('session.thinking.append').some((c) => /Foto registrada \(foto 2\)/.test(c)));
      await m.desligarCamera(); w.salto += 6000;
      w.maia('Vou registrar essa imagem.'); await dispara();
      confere('foto da Maia que não saiu: ela é avisada de um jeito que a faz dizer', ditos('session.commentary.append').some((c) => /A foto não saiu/.test(c)) && eventos.some((e) => e.tipo === 'foto_falhou'));
      await m.encerrar(); }
    confere('foto: câmera que ainda não entregou o primeiro quadro não vira foto preta', await quadroEmJpeg({ videoWidth: 1080, videoHeight: 1920, readyState: 1 }) === null && (await quadroEmJpeg({ videoWidth: 1080, videoHeight: 1920, readyState: 4 }))?.largura === 1080);

    // O tempo.
    { const { m, passa } = await novo(); w.pessoa('oi');
      passa(15 * 60 + 1); w.pessoa('mais');
      confere('tempo: aos 15 minutos o aviso é só para ela saber', ditos('session.thinking.append').some((c) => /Faltam cerca de 5 minutos/.test(c)));
      passa(4 * 60);
      confere('tempo: aos 19 minutos o aviso faz a Maia se despedir', ditos('session.commentary.append').some((c) => /Falta 1 minuto/.test(c)), ditos('session.commentary.append'));
      await m.encerrar(); }
    { const { fim, passa } = await novo({ ligacoes: [{ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 600, camera: [], fim: 'pausa' }] }); w.pessoa('oi');
      passa(25 * 60); await espera(20); // o telefone ficou suspenso (uma chamada, a tela bloqueada) e a página voltou muito depois
      const soma = fim()?.conversa.ligacoes.reduce((s, l) => s + l.duracao_s, 0);
      confere('volta depois de muito tempo: encerra pelo teto, com uma duração que o servidor aceita', fim()?.motivo === 'teto' && soma <= TETO_S, soma); }

    // Guardar a conversa: nunca dois pedidos ao mesmo tempo, e o último a chegar é o do fim.
    { const { m, fim } = await novo(); w.pessoa('Sou azulejista.'); w.atrasoAoGuardar = 40;
      const periodico = m.salvar().catch(() => {}); await espera(5);
      await m.encerrar(); await periodico;
      confere('guardar: o salvamento do fim espera o que estava a caminho', w.maiorEmCurso === 1 && w.guardadas.at(-1).ligacoes.at(-1).fim === 'pausa' && fim()?.salvou === true, { emCurso: w.maiorEmCurso, fins: w.guardadas.map((g) => g.ligacoes.at(-1).fim) });
      w.atrasoAoGuardar = 0; }

    // Encerrar: a sessão é fechada na OpenAI antes de a conexão cair.
    { const { m } = await novo(); const canal = w.canal; let fechouDepois = null, respondeu = false;
      const recebe = canal.onmessage; canal.onmessage = (ev) => { if (JSON.parse(ev.data).type === 'session.closed') respondeu = true; recebe(ev); };
      const fechar = canal.close.bind(canal); canal.close = () => { fechouDepois = respondeu; fechar(); };
      const inicio = Date.now(); await m.encerrar();
      confere('encerrar: pede o fim da sessão, espera a resposta e só então fecha a conexão, sem demorar', fechouDepois === true && Date.now() - inicio < 1000 && w.vivas() === 'nenhuma', { fechouDepois, ms: Date.now() - inicio }); }
    { const { m } = await novo(); w.confirmaOFim = false;
      const inicio = Date.now(); await m.encerrar(); const levou = Date.now() - inicio;
      confere('encerrar: se a OpenAI não confirma, não fica esperando para sempre', levou >= 1000 && levou < 3000 && w.vivas() === 'nenhuma', levou);
      w.confirmaOFim = true; }
    { const { m, fim } = await novo(); w.pessoa('oi'); w.atrasoAoGuardar = 60_000;
      const antigo = setTimeout; globalThis.setTimeout = (f, ms, ...r) => antigo(f, ms >= 5000 ? 30 : ms, ...r); // o prazo de guardar, encurtado
      try { await m.encerrar(); } finally { globalThis.setTimeout = antigo; }
      confere('pausar com a rede parada: a pessoa não fica presa, e a tela sabe que a conversa não foi guardada', fim()?.motivo === 'pausa' && fim()?.salvou === false && w.vivas() === 'nenhuma', fim());
      w.atrasoAoGuardar = 0; }
    { const { m, eventos } = await novo(); await m.ligarCamera();
      await Promise.all(Array.from({ length: 5 }, () => m.tirarFoto('pessoa')));
      m.fotos = 28; // já perto do limite
      await Promise.all(Array.from({ length: 5 }, () => m.tirarFoto('pessoa')));
      confere('limite: toques rápidos não passam de 30 fotos', m.fotos === 30 && eventos.filter((e) => e.tipo === 'foto_falhou').length === 3, m.fotos);
      await m.encerrar(); }
    { const { m, eventos } = await novo({ liga: false }); w.atrasoDaMidia = 30;
      const ligando = m.iniciar().then(() => 'abriu', (e) => e.constructor.name); await espera(5); await m.encerrar();
      confere('cancelar enquanto liga: nada fica aberto e nenhuma ligação é registrada', await ligando === 'LigacaoCancelada' && w.vivas() === 'nenhuma' && !eventos.some((e) => e.tipo === 'fim') && !w.guardadas.length, await ligando);
      w.atrasoDaMidia = 0; }
    { const { m, eventos } = await novo(); w.pessoa('Primeiro eu limpo a base.'); w.salto += 20_000;
      w.ouvintes.pagehide?.();
      const saida = eventos.find((e) => e.tipo === 'saida');
      confere('sair da página: a tela recebe a conversa, para guardar no telefone se a rede não levar', saida?.conversa.ligacoes.at(-1).fim === 'pagina' && saida.conversa.ligacoes.at(-1).duracao_s >= 20 && saida.conversa.turnos.some((t) => t.quem === 'pessoa'), saida);
      await m.encerrar(); }
    // No Android, o Chrome decide na hora de abrir cada saída de som se ela é "de chamada" ou "de mídia", e só passa a ser de
    // chamada depois que o microfone liga. Som aberto antes fica no volume de mídia, e as teclas mexem no volume de chamada.
    { w.aparelho = 'Android'; w.ordem.length = 0;
      const { m, eventos } = await novo(); await m.ligarCamera(); await m.tirarFoto('pessoa');
      confere('Android: nenhum som é aberto antes de o microfone ligar', w.ordem.join() === 'microfone,som', w.ordem);
      confere('Android: com o som aberto depois, a foto sai e a ligação segue', eventos.some((e) => e.tipo === 'foto') && eventos.some((e) => e.tipo === 'fase' && e.fase === 'conversa'));
      await m.encerrar(); }
    { w.aparelho = 'Android'; w.ordem.length = 0; w.atrasoDaMidia = 30;
      const { m } = await novo({ liga: false });
      const ligando = m.iniciar().then(() => 'abriu', (e) => e.constructor.name); await espera(5); await m.encerrar();
      confere('Android: quem desiste enquanto o telefone pede o microfone não deixa som aberto', await ligando === 'LigacaoCancelada' && !w.ordem.includes('som') && w.vivas() === 'nenhuma', w.ordem);
      w.atrasoDaMidia = 0; }
    { w.aparelho = 'iPhone'; w.ordem.length = 0;
      const { m } = await novo();
      confere('iPhone: o som continua nascendo dentro do toque, antes do pedido do microfone', w.ordem.join() === 'som,microfone', w.ordem);
      await m.encerrar(); }
  } finally {
    w.desfazer();
  }
}
