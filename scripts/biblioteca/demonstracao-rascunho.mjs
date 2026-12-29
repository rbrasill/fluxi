// A demonstração com a câmera (protótipo): as fotos aprovadas e o rascunho feito pelo Claude (de mentira aqui).
import { discoDeMentira, igual, mensagemDe, statusDe } from './dubles/disco-de-mentira.mjs';
import { situacaoDe } from '../../lib/demonstracao/tipos.ts';
import { caminhoDaFoto, criarTeste, gravarTeste, guardarConversa, lerTeste, pastaDoTeste } from '../../lib/server/demonstracao.ts';
import { RascunhoDaMaiaSchema, arrumarRascunho, gerarRascunho, pedidoDoRascunho, registrarFotos } from '../../lib/server/demonstracao-rascunho.ts';
import { MODELO_ANALISE } from '../../lib/server/entrevistas.ts';
import { regraDe } from '../../lib/server/guarda.ts';

const foto = (n, m = {}) => ({ n, momento_ms: n * 60_000, quem: 'pessoa', largura: 1080, altura: 1920, ...m });
const turnos = [
  { quem: 'ia', texto: 'Qual é o seu cargo?', inicio_ms: 0, fim_ms: 1500 },
  { quem: 'pessoa', texto: 'Sou azulejista.', inicio_ms: 2000, fim_ms: 3500 },
  { quem: 'ia', texto: 'Como vocês chamam isso?', inicio_ms: 185_000, fim_ms: 186_000 },
  { quem: 'pessoa', texto: 'Desempenadeira dentada, de 8 milímetros.', inicio_ms: 187_000, fim_ms: 190_000 },
];
const CONVERSA = { turnos, ligacoes: [{ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 100, camera: [[20, 90]], fim: 'queda' }, { inicio: '2026-12-29T12:05:00.000Z', duracao_s: 120, camera: [[10, 100]], fim: 'encerrada' }], contagens: { fotos_tiradas: 3, fotos_da_maia: 1, fotos_que_nao_sairam: 0, consultas_recusadas: 0, demora_apos_foto_ms: [] } };
const item = (texto, origem = 'dito') => ({ texto, origem });
const bruto = (m = {}) => ({
  executor: ' Azulejista ', objetivo: 'Assentar o piso do cômodo.', tempo_dias: 0, tempo_horas: 4, tempo_minutos: 0, tempo_para: 'um cômodo de 10 metros quadrados',
  frequencia_tipo: 'vezes', frequencia_numero: 2, frequencia_unidade: 'semana', envolvidos: [{ area: 'Obras', cargo: 'Servente' }],
  materiais: [item('Argamassa')], ferramentas: [item('Desempenadeira dentada de 8 mm', 'imagem')],
  etapas: [{ nome: 'Preparar', passos: [{ ...item('Limpe a base.'), foto: 1 }, { ...item('Misture a argamassa.'), foto: 0 }] }, { nome: 'Assentar', passos: [{ ...item('Espalhe a argamassa com o lado dentado.', 'imagem'), foto: 3 }] }],
  cuidados: [{ ...item('Não pise na peça por 24 horas.'), passo: 3 }, { ...item('Use luvas.'), passo: 0 }], para_confirmar: ['A argamassa é do tipo AC-3?'], ...m,
});
const dePeDois = async (disco, modo = 'com_camera') => { const t = await criarTeste({ atividade: 'Assentar porcelanato', modo, aparelho: 'iPhone' }, null, disco); await guardarConversa(t.id, CONVERSA, disco); return t; };
const sobe = (disco, id, n, bytes = 100) => disco.arquivos.set(caminhoDaFoto(id, n), { bytes: new Uint8Array(bytes), tipo: 'image/jpeg' });
const USO = { modelo: 'claude-opus-5-6', entrada: 10_000, saida: 2_000, cache_leitura: 0, cache_escrita: 0 };

export default async function (confere) {
  // Registrar as fotos aprovadas.
  const disco = discoDeMentira();
  const t = await dePeDois(disco);
  sobe(disco, t.id, 2); // de uma escolha anterior, que não vale mais
  const envios = await registrarFotos(t.id, [foto(3, { quem: 'maia' }), foto(1)], disco);
  confere('fotos: um endereço de envio por foto, na ordem', envios.map((e) => e.n).join() === '1,3' && envios[0].url.endsWith('/foto-01.jpg') && envios[1].url.endsWith('/foto-03.jpg'), envios);
  confere('fotos: a lista do teste passa a ser a das aprovadas', (await lerTeste(t.id, disco)).fotos.map((f) => `${f.n}${f.quem}`).join() === '1pessoa,3maia');
  confere('fotos: a que ficou de fora é apagada do armazenamento', !disco.arquivos.has(caminhoDaFoto(t.id, 2)) && disco.arquivos.has(`${pastaDoTeste(t.id)}teste.json`));
  confere('fotos: mais de 30, número repetido ou fora do formato são recusados', await statusDe(() => registrarFotos(t.id, Array.from({ length: 31 }, (_, i) => foto(i + 1)), disco)) === 400 && await statusDe(() => registrarFotos(t.id, [foto(1), foto(1)], disco)) === 400 && await statusDe(() => registrarFotos(t.id, [foto(0)], disco)) === 400 && await statusDe(() => registrarFotos(t.id, [foto(1, { quem: 'outro' })], disco)) === 400);
  confere('fotos: nenhuma foto também vale', igual(await registrarFotos((await dePeDois(disco)).id, [], disco), []));
  const semCamera = await dePeDois(disco, 'sem_camera');
  confere('fotos: o teste sem câmera não recebe fotos', await statusDe(() => registrarFotos(semCamera.id, [foto(1)], disco)) === 409);

  // O pedido ao Claude.
  const teste = await lerTeste(t.id, disco);
  const urls = new Map([[1, 'https://leitura.test/1.jpg'], [3, 'https://leitura.test/3.jpg']]);
  const p = pedidoDoRascunho(teste, urls);
  const texto = p.blocos.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  const imagens = p.blocos.filter((b) => b.type === 'image');
  confere('pedido: a atividade e cada fala com o tempo', texto.includes('Assentar porcelanato') && texto.includes('[00:02] Pessoa: Sou azulejista.') && texto.includes('[03:05] Maia: Como vocês chamam isso?'));
  confere('pedido: cada foto com o número, o momento e quem tirou, seguida da imagem', texto.includes('Foto 1, aos 01:00, tirada pela pessoa') && texto.includes('Foto 3, aos 03:00, tirada pela Maia') && imagens.length === 2 && imagens[0].source.type === 'url' && imagens[0].source.url === 'https://leitura.test/1.jpg');
  const ordem = p.blocos.map((b) => (b.type === 'image' ? 'imagem' : /Foto \d/.test(b.text) ? 'legenda' : 'fala'));
  confere('pedido: a foto entra no ponto da conversa em que foi tirada', ordem.join() === 'fala,legenda,imagem,legenda,imagem,fala', ordem);
  confere('pedido: diz quando a câmera ligou e desligou, somando as ligações', texto.includes('[00:20] (a câmera foi ligada)') && texto.includes('[01:30] (a câmera foi desligada)') && texto.includes('[01:50] (a câmera foi ligada)'));
  confere('pedido: as regras do rascunho', ['ensina a fazer', 'nunca a descrição da conversa', 'Só o que foi visto', 'nomes de pessoas', 'Não invente', 'Para confirmar', 'etapas', 'só na foto'].every((x) => p.sistema.includes(x)), p.sistema);
  const semFotos = pedidoDoRascunho({ ...teste, fotos: [] }, new Map());
  confere('pedido: sem fotos, nenhuma imagem', !semFotos.blocos.some((b) => b.type === 'image'));
  confere('pedido: foto sem endereço fica de fora', pedidoDoRascunho(teste, new Map([[1, 'https://leitura.test/1.jpg']])).blocos.filter((b) => b.type === 'image').length === 1);
  confere('pedido: o que o Claude devolve cabe no formato', RascunhoDaMaiaSchema.safeParse(bruto()).success && !RascunhoDaMaiaSchema.safeParse({ ...bruto(), frequencia_tipo: 'sempre' }).success);

  // Arrumar o que o Claude devolveu.
  const r = arrumarRascunho(bruto(), teste);
  confere('arrumar: executor, tempo, a que ele se refere e frequência', r.executor === 'Azulejista' && igual(r.tempo, { dias: 0, horas: 4, minutos: 0 }) && r.tempo_para === 'um cômodo de 10 metros quadrados' && igual(r.frequencia, { vezes: 2, por: 'semana' }), r);
  confere('arrumar: etapas com os passos e as fotos', r.etapas.length === 2 && r.etapas[0].passos[0].foto === 1 && r.etapas[0].passos[1].foto === null && r.etapas[1].passos[0].foto === 3 && r.etapas[1].passos[0].origem === 'imagem');
  confere('arrumar: o cuidado aponta o passo, ou fica geral', r.cuidados[0].passo === 3 && r.cuidados[1].passo === null);
  confere('arrumar: nada a confirmar além do que veio', igual(r.para_confirmar, ['A argamassa é do tipo AC-3?']) && igual(r.fotos_sem_passo, []));
  const torto = arrumarRascunho(bruto({
    executor: '  ', tempo_horas: 0, frequencia_tipo: 'nao_dito', para_confirmar: ['Qual é o cargo de quem executa?'],
    etapas: [{ nome: '', passos: [{ ...item('Limpe a base.'), foto: 1 }, { ...item('Confira o nível.'), foto: 1 }, { ...item('   '), foto: 3 }, { ...item('Misture.'), foto: 9 }] }, { nome: 'Vazia', passos: [] }],
    cuidados: [{ ...item('Use luvas.'), passo: 7 }],
  }), teste);
  confere('arrumar: sem cargo, tempo ou frequência, vira pergunta, sem repetir a que já estava', igual(torto.para_confirmar, ['Qual é o cargo de quem executa?', 'Quanto tempo a atividade leva?', 'Com que frequência ela acontece?']) && torto.executor === '' && torto.tempo === null && torto.frequencia === null, torto.para_confirmar);
  confere('arrumar: a mesma foto fica só no primeiro passo, e a que não existe sai', torto.etapas[0].passos.map((x) => x.foto).join() === '1,,' , torto.etapas[0].passos);
  confere('arrumar: passo vazio e etapa vazia saem; etapa sem nome ganha um', torto.etapas.length === 1 && torto.etapas[0].passos.length === 3 && torto.etapas[0].nome === 'Passo a passo');
  confere('arrumar: foto aprovada que não ficou em nenhum passo vai para o fim', igual(torto.fotos_sem_passo, [3]));
  confere('arrumar: cuidado de um passo que não existe fica geral', torto.cuidados[0].passo === null);
  confere('arrumar: frequência "a cada" e "sob demanda"', igual(arrumarRascunho(bruto({ frequencia_tipo: 'cada', frequencia_numero: 2, frequencia_unidade: 'semana' }), teste).frequencia, { cada: 2, unidade: 'semana' }) && igual(arrumarRascunho(bruto({ frequencia_tipo: 'sob_demanda' }), teste).frequencia, { sob_demanda: true }) && arrumarRascunho(bruto({ frequencia_tipo: 'cada', frequencia_numero: 0 }), teste).frequencia === null);
  confere('arrumar: tempo fora dos limites é convertido', igual(arrumarRascunho(bruto({ tempo_horas: 26, tempo_minutos: 70 }), teste).tempo, { dias: 1, horas: 3, minutos: 10 }));
  const voz = arrumarRascunho(bruto(), { ...teste, modo: 'sem_camera', fotos: [] });
  confere('arrumar: no teste sem câmera, tudo é "dito" e sem foto', [...voz.materiais, ...voz.ferramentas, ...voz.cuidados, ...voz.etapas.flatMap((e) => e.passos)].every((i) => i.origem === 'dito') && voz.etapas.flatMap((e) => e.passos).every((x) => x.foto === null) && igual(voz.fotos_sem_passo, []));

  // Gerar.
  sobe(disco, t.id, 1); sobe(disco, t.id, 3);
  const chamadas = [];
  const chamar = async (schema, sistema, conteudo, opcoes) => { chamadas.push({ sistema, conteudo, opcoes }); opcoes.aoUsar?.(USO); return bruto(); };
  const pronto = await gerarRascunho(t.id, { disco, chamar });
  confere('gerar: guarda o rascunho, o custo e o modelo', pronto.rascunho?.executor === 'Azulejista' && pronto.custo_analise_usd > 0 && pronto.modelo_analise === 'claude-opus-5-6' && pronto.erro === null && pronto.gerando_desde === null && situacaoDe(await lerTeste(t.id, disco)) === 'com_rascunho', pronto);
  confere('gerar: uma chamada, com o modelo da análise, esforço médio e as imagens por endereço', chamadas.length === 1 && chamadas[0].opcoes.modelo === MODELO_ANALISE && chamadas[0].opcoes.esforco === 'medium' && chamadas[0].conteudo.filter((b) => b.type === 'image').every((b) => b.source.url.startsWith('https://leitura.test/')) && chamadas[0].conteudo.filter((b) => b.type === 'image').length === 2);
  confere('gerar: quem já tem rascunho não gera outro', await statusDe(() => gerarRascunho(t.id, { disco, chamar })) === 409 && chamadas.length === 1);

  const falta = await dePeDois(disco);
  await registrarFotos(falta.id, [foto(1), foto(2), foto(3)], disco);
  sobe(disco, falta.id, 2);
  confere('gerar: foto registrada que não chegou segura o rascunho, dizendo quantas', await statusDe(() => gerarRascunho(falta.id, { disco, chamar })) === 409 && await mensagemDe(() => gerarRascunho(falta.id, { disco, chamar })) === 'Faltou enviar 2 fotos. Tente de novo.' && chamadas.length === 1);
  let codigo = ''; try { await gerarRascunho(falta.id, { disco, chamar }); } catch (e) { codigo = e.codigo; }
  confere('gerar: a recusa por foto faltando vem com código, para a tela oferecer a saída', codigo === 'faltam_fotos');
  const parcial = await gerarRascunho(falta.id, { disco, chamar, soAsQueChegaram: true });
  confere('gerar: "só com as que chegaram" segue com as fotos que existem', parcial.fotos.map((f) => f.n).join() === '2' && !!parcial.rascunho && chamadas.at(-1).conteudo.filter((b) => b.type === 'image').length === 1);

  const grande = await dePeDois(disco);
  await registrarFotos(grande.id, [foto(1)], disco);
  sobe(disco, grande.id, 1, 5 * 1024 * 1024 + 1);
  confere('gerar: foto acima de 5 MB é apagada e recusada', await statusDe(() => gerarRascunho(grande.id, { disco, chamar })) === 413 && !disco.arquivos.has(caminhoDaFoto(grande.id, 1)));

  const ruim = await dePeDois(disco);
  await registrarFotos(ruim.id, [], disco);
  let estadoDurante = '';
  const falha = async () => { estadoDurante = situacaoDe(await lerTeste(ruim.id, disco)); throw Object.assign(new Error('A Maia teve um erro (500). Tente novamente.'), { status: 502 }); };
  confere('gerar: quando o Claude falha, o erro sobe', await statusDe(() => gerarRascunho(ruim.id, { disco, chamar: falha })) === 502);
  const comErro = await lerTeste(ruim.id, disco);
  confere('gerar: durante a chamada o teste aparece como "gerando"; depois da falha, como erro', estadoDurante === 'gerando' && situacaoDe(comErro) === 'erro' && /A Maia teve um erro/.test(comErro.erro) && comErro.gerando_desde === null);
  const deNovo = await gerarRascunho(ruim.id, { disco, chamar });
  confere('gerar: tentar de novo funciona e limpa o erro', !!deNovo.rascunho && deNovo.erro === null && situacaoDe(deNovo) === 'com_rascunho');
  const vazio = await criarTeste({ atividade: 'x', modo: 'sem_camera', aparelho: 'Outro' }, null, disco);
  confere('gerar: sem conversa, não há o que gerar', await statusDe(() => gerarRascunho(vazio.id, { disco, chamar })) === 409);
  // Dois aparelhos, ou um pedido repetido: enquanto um rascunho é gerado, nada mais mexe no teste.
  const ocupado = await dePeDois(disco);
  await gravarTeste({ ...(await lerTeste(ocupado.id, disco)), gerando_desde: new Date().toISOString() }, disco);
  const antesDe = chamadas.length;
  confere('gerando: outro pedido de rascunho é recusado, sem chamar o Claude de novo', await statusDe(() => gerarRascunho(ocupado.id, { disco, chamar })) === 409 && chamadas.length === antesDe);
  confere('gerando: as fotos não mudam enquanto o Claude as lê', await statusDe(() => registrarFotos(ocupado.id, [foto(1)], disco)) === 409);
  // A conversa ainda acontece em outro aparelho: gerar agora cortaria o resto dela.
  const aoVivo = await criarTeste({ atividade: 'Ao vivo', modo: 'sem_camera', aparelho: 'iPhone' }, null, disco);
  await guardarConversa(aoVivo.id, { ...CONVERSA, ligacoes: [{ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 100, camera: [], fim: null }] }, disco);
  confere('gerar: com a ligação aberta e guardada há pouco, recusa', await statusDe(() => gerarRascunho(aoVivo.id, { disco, chamar })) === 409 && await mensagemDe(() => gerarRascunho(aoVivo.id, { disco, chamar })) === 'A conversa ainda está em andamento em outro aparelho.' && chamadas.length === antesDe);
  await gravarTeste({ ...(await lerTeste(aoVivo.id, disco)), salvo_em: new Date(Date.now() - 5 * 60_000).toISOString() }, disco);
  confere('gerar: ligação que ficou aberta há minutos (a página fechou) não segura o rascunho', !!(await gerarRascunho(aoVivo.id, { disco, chamar })).rascunho);

  confere('rotas das fotos e do rascunho: só administradores', regraDe(`/api/laboratorio/demonstracao/${t.id}/fotos`, 'PUT').regra === 'admin' && regraDe(`/api/laboratorio/demonstracao/${t.id}/rascunho`, 'POST').regra === 'admin');
}
