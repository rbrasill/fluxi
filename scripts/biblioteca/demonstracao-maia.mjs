// A demonstração com a câmera (protótipo): as instruções da Maia e a sessão de voz de um teste. Sem OpenAI de verdade.
import { discoDeMentira, statusDe } from './dubles/disco-de-mentira.mjs';
import { FRASE_DA_FOTO, FRASE_DE_DESPEDIDA } from '../../lib/demonstracao/tipos.ts';
import { criarTeste, gravarTeste, guardarConversa } from '../../lib/server/demonstracao.ts';
import { abrirSessaoDoTeste, instrucoesDaDemonstracao } from '../../lib/server/demonstracao-sessao.ts';
import { regraDe } from '../../lib/server/guarda.ts';

const resposta = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const tem = (texto, ...trechos) => trechos.every((t) => (t instanceof RegExp ? t.test(texto) : texto.toLowerCase().includes(t.toLowerCase())));

export default async function (confere) {
  const quando = new Date('2026-12-29T13:00:00.000Z'); // de manhã em Brasília
  const com = instrucoesDaDemonstracao({ atividade: 'Assentar porcelanato', comCamera: true, continuando: false, quando });
  const sem = instrucoesDaDemonstracao({ atividade: 'Assentar porcelanato', comCamera: false, continuando: false, quando });

  confere('instruções: é a Maia, da Ínqui, falando da atividade certa', tem(com, 'Você é a Maia', 'Ínqui', 'assentar porcelanato') && !/\bINC\b/.test(com));
  confere('instruções: a conversa fica guardada em texto, e não "gravada"', tem(com, 'fica guardada em texto') && !tem(com, 'fica gravada') && !tem(com, 'está sendo gravada'));
  confere('instruções: pergunta o nome e o cargo logo na abertura', tem(com, 'pergunte o nome', 'qual é o cargo') && com.indexOf('qual é o cargo') < com.indexOf('visão geral'));
  confere('instruções: tempo, a que quantidade ele se refere, e frequência, antes do passo a passo', tem(com, 'quanto tempo', 'a que quantidade', 'com que frequência') && com.indexOf('com que frequência') < com.indexOf('passo a passo, na ordem'));
  confere('instruções: diz que não é avaliação', tem(com, 'não é uma avaliação'));
  confere('instruções: procura o que separar, a ordem, como saber que ficou bom, o que dá errado e os cuidados', tem(com, 'o que separar', 'como saber que', 'costuma dar errado', 'cuidados'));
  confere('instruções: repete medidas e quantidades, e usa a palavra da pessoa', tem(com, 'repita', 'medida', 'como vocês chamam', 'a palavra que a pessoa usa'));
  confere('instruções: nunca gera consulta', tem(com, 'Delegation policy:', 'Nunca gere <|SpawnThinking|>') && tem(sem, 'Nunca gere <|SpawnThinking|>'));
  confere('instruções: as outras duas políticas, com os rótulos que o modelo conhece', tem(com, 'Backchannel policy:', 'Interruption policy:'));
  confere('instruções: antes de se despedir, confirma que a atividade toda acabou e resume', tem(com, 'a atividade toda ou só essa parte', 'duas frases') && com.indexOf('a atividade toda ou só essa parte') < com.lastIndexOf(FRASE_DE_DESPEDIDA));
  confere('instruções: a despedida combinada, igual nos dois modos', tem(com, FRASE_DE_DESPEDIDA) && tem(sem, FRASE_DE_DESPEDIDA));
  confere('instruções: a pessoa pode pausar e voltar, e a despedida se repete se a conversa continuar', tem(com, 'tocar em "Pausar"', 'despeça-se de novo com a mesma frase') && tem(sem, 'tocar em "Pausar"'));
  confere('câmera: a Maia avisa do bipe da foto', tem(com, 'faz um bipe') && !tem(sem, 'bipe'));
  confere('instruções: nada das entrevistas de processo', !tem(com, 'anotações') && !tem(com, 'supervisor') && !tem(com, 'Vamos concluir por aqui') && !tem(com, 'resumo final'));

  // A câmera.
  confere('câmera: primeiro conta, depois mostra', tem(com, 'agora me mostra') && com.indexOf('Comece pela visão geral') > 0 && com.indexOf('Comece pela visão geral') < com.indexOf('Agora me mostra?') && tem(com, 'Só depois da visão geral'));
  confere('câmera: a frase da foto, ao pé da letra, sem consulta e em fala separada', tem(com, `"${FRASE_DA_FOTO[0].toUpperCase()}${FRASE_DA_FOTO.slice(1)}."`, 'sem consultar nada', 'em uma fala só para isso'));
  confere('câmera: quem pede a foto recebe a frase', tem(com, /pedir uma foto[^.]*diga a frase/i));
  confere('câmera: só confirma a foto depois do aviso do app, e diz quando ela não saiu', tem(com, 'Foto registrada', 'a foto não saiu'));
  confere('câmera: ver não é saber', tem(com, 'vira pergunta', 'ler em voz alta'));
  confere('câmera: diz o que vê e o que fica guardado, e pergunta se está tudo bem', tem(com, 'só o que a câmera mostrar', 'fotos que a pessoa aprovar', 'tudo bem para você'));
  confere('câmera: pergunta quem segura o telefone', tem(com, 'segurando o telefone'));
  confere('câmera: silêncio é normal', tem(com, 'não preencha o silêncio'));
  confere('câmera: o que é perigoso se conta, não se mostra', tem(com, 'corte', 'altura', 'máquina ligada', 'conte em vez de mostrar'));
  confere('câmera: máquina parada e equipamento de proteção', tem(com, 'máquina parada', 'equipamento de proteção'));
  confere('câmera: rosto e documento, sem descrever pessoas', tem(com, 'rosto', 'documento', 'desviar a câmera', 'não descreva nem identifique pessoas'));
  confere('câmera: imagem ruim, diz em vez de adivinhar', tem(com, 'escura, tremida ou longe'));
  confere('câmera: uma coisa por vez', tem(com, 'uma coisa por vez'));

  // Sem câmera: o mesmo texto, sem a seção da câmera.
  confere('sem câmera: nada de câmera, foto ou imagem', !/c[âa]mera|foto|imagem|mostra/i.test(sem), sem.match(/.{0,40}(c[âa]mera|foto|imagem|mostra).{0,40}/i)?.[0]);
  confere('sem câmera: tirando a seção da câmera, as instruções são as mesmas', com.replace(/# A câmera\n[\s\S]*?\n(?=# )/, '') === sem);
  confere('sem câmera: a segurança continua valendo', tem(sem, 'equipamento de proteção'));

  // Continuando uma conversa.
  const volta = instrucoesDaDemonstracao({ atividade: 'Assentar porcelanato', comCamera: true, continuando: true, quando });
  confere('continuando: retoma sem se apresentar de novo', tem(volta, 'a pessoa voltou', 'onde vocês pararam') && !tem(volta, 'apresente-se em uma frase') && tem(com, 'apresente-se em uma frase'));
  confere('continuando: as imagens de antes não estão mais à vista', tem(volta, 'imagens de antes') && !tem(instrucoesDaDemonstracao({ atividade: 'x', comCamera: false, continuando: true, quando }), 'imagens de antes'));
  confere('instruções: o cumprimento é o da hora', tem(com, '"bom dia"') && tem(instrucoesDaDemonstracao({ atividade: 'x', comCamera: true, continuando: false, quando: new Date('2026-12-29T23:30:00.000Z') }), '"boa noite"'));

  // A sessão de um teste.
  const chaveDeAntes = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'chave-de-teste';
  try {
    const disco = discoDeMentira(), pedidos = [];
    const certo = async (_url, init) => { pedidos.push(JSON.parse(init.body)); return resposta(201, { session: { id: 'live_1' }, transport: { type: 'webrtc', sdp: 'v=0 resposta' } }); };
    const comCamera = await criarTeste({ atividade: 'Assentar porcelanato', modo: 'com_camera', aparelho: 'iPhone' }, null, disco);
    const semCamera = await criarTeste({ atividade: 'Rejuntar', modo: 'sem_camera', aparelho: 'Android' }, null, disco);
    const r = await abrirSessaoDoTeste(comCamera.id, 'v=0 oferta', disco, certo);
    confere('sessão: devolve a resposta da ligação e quanto a OpenAI levou', r.sdp === 'v=0 resposta' && typeof r.openai_ms === 'number' && r.continuando === false, r);
    confere('sessão: as instruções são as do modo do teste', pedidos[0].session.instructions.includes('# A câmera') && pedidos[0].session.instructions.toLowerCase().includes('assentar porcelanato') && !('input' in pedidos[0].session) && pedidos[0].transport.sdp === 'v=0 oferta');
    await abrirSessaoDoTeste(semCamera.id, 'v=0 oferta', disco, certo);
    confere('sessão: o teste sem câmera vai sem a seção da câmera', !pedidos[1].session.instructions.includes('# A câmera') && pedidos[1].session.instructions.toLowerCase().includes('rejuntar'));
    const turnos = [{ quem: 'ia', texto: 'Oi, qual é o seu cargo?', inicio_ms: 0, fim_ms: 900 }, { quem: 'pessoa', texto: 'Sou azulejista.', inicio_ms: 1200, fim_ms: 2500 }];
    await guardarConversa(comCamera.id, { turnos, ligacoes: [{ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 30, camera: [], fim: 'pausa' }], contagens: { fotos_tiradas: 0, fotos_da_maia: 0, fotos_que_nao_sairam: 0, consultas_recusadas: 0, demora_apos_foto_ms: [] } }, disco);
    const religada = await abrirSessaoDoTeste(comCamera.id, 'v=0 oferta', disco, certo);
    confere('sessão: religada leva o que já foi dito e pede a retomada', religada.continuando === true && pedidos[2].session.input.length === 2 && pedidos[2].session.input[1].content[0].text === 'Sou azulejista.' && pedidos[2].session.instructions.includes('a pessoa voltou'));
    await guardarConversa(semCamera.id, { turnos: [turnos[0]], ligacoes: [{ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 5, camera: [], fim: 'queda' }], contagens: { fotos_tiradas: 0, fotos_da_maia: 0, fotos_que_nao_sairam: 0, consultas_recusadas: 0, demora_apos_foto_ms: [] } }, disco);
    confere('sessão: se a pessoa ainda não falou, a conversa começa de novo', (await abrirSessaoDoTeste(semCamera.id, 'v=0 oferta', disco, certo)).continuando === false && !('input' in pedidos[3].session));
    // O telefone diz quantas ligações conhece: se o teste mudou em outro lugar, a ligação nem abre (a conversa nova seria recusada ao guardar).
    const pedidosAntes = pedidos.length;
    const velha = await abrirSessaoDoTeste(comCamera.id, 'v=0 oferta', disco, certo, 0).catch((e) => e);
    confere('sessão: o telefone com o teste desatualizado não liga', velha?.status === 409 && velha.codigo === 'conversa_antiga' && pedidos.length === pedidosAntes, velha);
    confere('sessão: com o teste em dia, liga', (await abrirSessaoDoTeste(comCamera.id, 'v=0 oferta', disco, certo, 1)).continuando === true);
    const aoVivo = await criarTeste({ atividade: 'z', modo: 'sem_camera', aparelho: 'iPhone' }, null, disco);
    await guardarConversa(aoVivo.id, { turnos, ligacoes: [{ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 30, camera: [], fim: null }], contagens: { fotos_tiradas: 0, fotos_da_maia: 0, fotos_que_nao_sairam: 0, consultas_recusadas: 0, demora_apos_foto_ms: [] } }, disco);
    const dupla = await abrirSessaoDoTeste(aoVivo.id, 'v=0 oferta', disco, certo, 1).catch((e) => e);
    confere('sessão: com a conversa em andamento em outro aparelho, não abre uma segunda', dupla?.status === 409 && /em andamento/.test(dupla.message), dupla);
    const antes = pedidos.length;
    const noTeto = await criarTeste({ atividade: 'x', modo: 'com_camera', aparelho: 'Outro' }, null, disco);
    await guardarConversa(noTeto.id, { turnos, ligacoes: [{ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 1200, camera: [], fim: 'teto' }], contagens: { fotos_tiradas: 0, fotos_da_maia: 0, fotos_que_nao_sairam: 0, consultas_recusadas: 0, demora_apos_foto_ms: [] } }, disco);
    const comRascunho = await criarTeste({ atividade: 'y', modo: 'com_camera', aparelho: 'Outro' }, null, disco);
    await gravarTeste({ ...comRascunho, rascunho: { executor: 'x' } }, disco);
    confere('sessão: teste no teto ou com rascunho não liga de novo, e a OpenAI nem é chamada', await statusDe(() => abrirSessaoDoTeste(noTeto.id, 'v=0 oferta', disco, certo)) === 409 && await statusDe(() => abrirSessaoDoTeste(comRascunho.id, 'v=0 oferta', disco, certo)) === 409 && pedidos.length === antes);
    confere('sessão: teste que não existe, não encontra', await statusDe(() => abrirSessaoDoTeste('00000000-0000-4000-8000-000000000000', 'v=0 oferta', disco, certo)) === 404);
  } finally {
    if (chaveDeAntes === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = chaveDeAntes;
  }
  confere('rota da sessão do teste: só administradores', regraDe('/api/laboratorio/demonstracao/00000000-0000-4000-8000-000000000000/sessao', 'POST').regra === 'admin');
}
