// A demonstração com a câmera (protótipo): o teste guardado no armazenamento, as contas e as rotas. Sem banco.
import { discoDeMentira, igual, mensagemDe, statusDe } from './dubles/disco-de-mentira.mjs';
import { LIMITES_DA_DEMONSTRACAO, aparelhoDe, chaveDaAtividade, esperaDaFotoMs, limiteDeSilencioS, passosDe, resumoDoTeste, situacaoDe } from '../../lib/demonstracao/tipos.ts';
import { avisoDeTempo, continuaDe, conversaPendente, disseADespedida, ehCortesia, emAndamento, oQueFazerNoSilencio, pausaDe, podeLigar, proximaAcao } from '../../lib/demonstracao/regras.ts';
import { anotar, criarTeste, excluirTeste, guardarConversa, lerTeste, listarTestes, pastaDoTeste } from '../../lib/server/demonstracao.ts';
import { regraDe } from '../../lib/server/guarda.ts';

const PESSOA = { id: 'p0000000-0000-4000-8000-000000000001', tenant_id: 't', nome: 'Pessoa Admin', email: 'admin@exemplo.com', nivel: 'admin', versao_sessao: 0 };
const ligacao = (m = {}) => ({ inicio: '2026-12-29T12:00:00.000Z', duracao_s: 100, camera: [], fim: 'pausa', ...m });
const contagens = (m = {}) => ({ fotos_tiradas: 0, fotos_da_maia: 0, fotos_que_nao_sairam: 0, consultas_recusadas: 0, demora_apos_foto_ms: [], ...m });
const ANOTACOES = { pessoa: 'A', conversa_n: 1, pontos_da_lista: 9, surgidos_certos: null, erros_na_conversa: 0, erros_no_rascunho: null, passos_certos: 4, passos_errados: 0, passos_faltando: 1, fotos_que_ajudam: null, minutos_para_publicar: 12, comparacao: 'melhor', observacoes: 'Som baixo.' };

export default async function (confere) {
  const disco = discoDeMentira();
  const t1 = await criarTeste({ atividade: '  Assentar porcelanato ', modo: 'com_camera', aparelho: 'iPhone' }, PESSOA, disco);
  confere('criar: nasce sem conversa, sem rascunho e com quem criou', /^[0-9a-f-]{36}$/.test(t1.id) && t1.atividade === 'Assentar porcelanato' && t1.modo === 'com_camera' && t1.aparelho === 'iPhone' && t1.criado_por === PESSOA.id && !t1.turnos.length && !t1.ligacoes.length && !t1.fotos.length && t1.rascunho === null && t1.anotacoes === null && situacaoDe(t1) === 'sem_rascunho', t1);
  confere('criar: fica numa pasta própria do cliente', pastaDoTeste(t1.id).startsWith('tenants/') && pastaDoTeste(t1.id).endsWith(`/laboratorio/demonstracao/${t1.id}/`) && disco.arquivos.has(`${pastaDoTeste(t1.id)}teste.json`));
  confere('criar: atividade vazia ou longa demais é recusada', await statusDe(() => criarTeste({ atividade: '   ', modo: 'com_camera', aparelho: 'Outro' }, PESSOA, disco)) === 400 && await statusDe(() => criarTeste({ atividade: 'x'.repeat(121), modo: 'com_camera', aparelho: 'Outro' }, PESSOA, disco)) === 400 && await statusDe(() => criarTeste({ atividade: 'x'.repeat(120), modo: 'sem_camera', aparelho: 'Outro' }, null, discoDeMentira())) === null);
  confere('ler: o que foi criado', igual(await lerTeste(t1.id, disco), t1));
  confere('ler: id que não é um identificador, ou que não existe, não encontra', await statusDe(() => lerTeste('../../outro', disco)) === 404 && await statusDe(() => lerTeste('00000000-0000-4000-8000-000000000000', disco)) === 404 && await mensagemDe(() => lerTeste('x', disco)) === 'Teste não encontrado');

  // A conversa: troca turnos, ligações e contagens, e nada mais.
  const turnos = [{ quem: 'ia', texto: 'Oi.', inicio_ms: 0, fim_ms: 500 }, { quem: 'pessoa', texto: 'Oi, tudo bem.', inicio_ms: 900, fim_ms: 2000 }];
  await guardarConversa(t1.id, { turnos, ligacoes: [ligacao({ camera: [[10, 70]] })], contagens: contagens({ fotos_tiradas: 2 }) }, disco);
  const depois = await lerTeste(t1.id, disco);
  confere('conversa: guarda turnos, ligações e contagens', igual(depois.turnos, turnos) && depois.ligacoes[0].camera[0][1] === 70 && depois.contagens.fotos_tiradas === 2);
  confere('conversa: não mexe no resto', depois.atividade === t1.atividade && depois.criado_em === t1.criado_em && depois.rascunho === null && depois.anotacoes === null && igual(depois.fotos, []));
  const folga = LIMITES_DA_DEMONSTRACAO.teste_min * 60 + 60;
  const outroDisco = discoDeMentira(), longo = await criarTeste({ atividade: 'Longo', modo: 'com_camera', aparelho: 'iPhone' }, PESSOA, outroDisco);
  confere('conversa: até o teto mais um minuto de folga passa; acima, não', await statusDe(() => guardarConversa(longo.id, { turnos, ligacoes: [ligacao({ duracao_s: folga })], contagens: contagens() }, outroDisco)) === null && await statusDe(() => guardarConversa(longo.id, { turnos, ligacoes: [ligacao({ duracao_s: folga }), ligacao({ duracao_s: 1 })], contagens: contagens() }, outroDisco)) === 409);
  confere('conversa: dado fora do formato é recusado', await statusDe(() => guardarConversa(t1.id, { turnos: [{ quem: 'outro', texto: 'x' }], ligacoes: [], contagens: contagens() }, disco)) === 400 && await statusDe(() => guardarConversa(t1.id, { turnos, ligacoes: [ligacao({ fim: 'sumiu' })], contagens: contagens() }, disco)) === 400 && await statusDe(() => guardarConversa(t1.id, { turnos, ligacoes: [], contagens: { fotos_tiradas: -1 } }, disco)) === 400);

  // Um salvamento antigo, que chega atrasado, não passa por cima do mais novo.
  confere('conversa: uma versão mais curta do que a guardada é recusada', await statusDe(() => guardarConversa(t1.id, { turnos: [turnos[0]], ligacoes: [ligacao({ duracao_s: 40 })], contagens: contagens() }, disco)) === 409 && (await lerTeste(t1.id, disco)).turnos.length === 2);
  confere('conversa: outra aba, com uma versão velha do teste, não apaga a ligação que ela não conhece', await statusDe(() => guardarConversa(t1.id, { turnos, ligacoes: [ligacao({ inicio: '2026-12-29T13:00:00.000Z', duracao_s: 500 })], contagens: contagens() }, disco)) === 409 && await statusDe(() => guardarConversa(t1.id, { turnos, ligacoes: [ligacao({ camera: [[10, 70]] }), ligacao({ inicio: '2026-12-29T13:00:00.000Z', duracao_s: 5 })], contagens: contagens({ fotos_tiradas: 2 }) }, disco)) === null);
  {
    const { gravarTeste } = await import('../../lib/server/demonstracao.ts');
    const comErro = await criarTeste({ atividade: 'Com erro', modo: 'com_camera', aparelho: 'iPhone' }, PESSOA, discoDeMentira());
    const d = discoDeMentira();
    await gravarTeste({ ...comErro, erro: 'A Maia teve um erro (500).' }, d);
    await guardarConversa(comErro.id, { turnos, ligacoes: [ligacao()], contagens: contagens() }, d);
    const guardado = await lerTeste(comErro.id, d);
    confere('conversa: conversa nova limpa o erro da geração anterior e anota a hora', guardado.erro === null && !Number.isNaN(Date.parse(guardado.salvo_em)), guardado);
    await gravarTeste({ ...guardado, gerando_desde: new Date().toISOString() }, d);
    confere('conversa: enquanto o rascunho é gerado, a conversa não muda', await statusDe(() => guardarConversa(comErro.id, { turnos, ligacoes: [ligacao(), ligacao()], contagens: contagens() }, d)) === 409);
  }

  // A lista: mais novos primeiro, com a situação e o resumo.
  const t2 = await criarTeste({ atividade: 'Assentar porcelanato', modo: 'sem_camera', aparelho: 'Android' }, PESSOA, disco, new Date(Date.parse(t1.criado_em) + 60_000));
  const lista = await listarTestes(disco);
  confere('lista: os mais novos primeiro', lista.map((x) => x.id).join() === [t2.id, t1.id].join(), lista.map((x) => x.id));
  confere('lista: cada linha com a situação, o resumo e sem a conversa', lista[1].situacao === 'sem_rascunho' && lista[1].resumo.duracao_s === 105 && lista[1].resumo.camera_s === 60 && !('turnos' in lista[1]) && lista[1].atividade === 'Assentar porcelanato' && lista[0].modo === 'sem_camera');
  disco.arquivos.set(`${pastaDoTeste('11111111-1111-4111-8111-111111111111')}teste.json`, { bytes: new TextEncoder().encode('{ isto não é json'), tipo: 'application/json' });
  confere('lista: um arquivo estragado não derruba a lista', (await listarTestes(disco)).length === 2);

  // As anotações.
  const anotado = await anotar(t1.id, ANOTACOES, disco);
  confere('anotações: guardadas, com campos vazios aceitos', igual(anotado.anotacoes, ANOTACOES) && igual((await lerTeste(t1.id, disco)).anotacoes, ANOTACOES) && (await listarTestes(disco)).find((x) => x.id === t1.id).anotacoes.comparacao === 'melhor');
  confere('anotações: fora do formato é recusado', await statusDe(() => anotar(t1.id, { ...ANOTACOES, comparacao: 'ótimo' }, disco)) === 400 && await statusDe(() => anotar(t1.id, { ...ANOTACOES, passos_certos: -2 }, disco)) === 400 && await statusDe(() => anotar(t1.id, { ...ANOTACOES, observacoes: 'x'.repeat(4001) }, disco)) === 400);

  // Excluir: o texto e as fotos, conferindo que a pasta ficou vazia.
  disco.arquivos.set(`${pastaDoTeste(t2.id)}foto-01.jpg`, { bytes: new Uint8Array(10), tipo: 'image/jpeg' });
  await excluirTeste(t2.id, disco);
  confere('excluir: apaga o texto e as fotos, e só as daquele teste', ![...disco.arquivos.keys()].some((c) => c.startsWith(pastaDoTeste(t2.id))) && disco.arquivos.has(`${pastaDoTeste(t1.id)}teste.json`) && await statusDe(() => lerTeste(t2.id, disco)) === 404);
  confere('excluir: o que não existe, não encontra', await statusDe(() => excluirTeste(t2.id, disco)) === 404);
  const teimoso = discoDeMentira({ apaga: false });
  const t3 = await criarTeste({ atividade: 'Outra', modo: 'com_camera', aparelho: 'Outro' }, PESSOA, teimoso);
  confere('excluir: se o armazenamento não apagou, o erro aparece', await statusDe(() => excluirTeste(t3.id, teimoso)) === 500 && await mensagemDe(() => excluirTeste(t3.id, teimoso)) === 'Não foi possível excluir tudo. Tente de novo.');

  // As contas.
  const item = (texto, origem = 'dito') => ({ texto, origem });
  const cheio = {
    ...t1,
    ligacoes: [ligacao({ duracao_s: 200, camera: [[10, 70]], fim: 'queda' }), ligacao({ duracao_s: 100, camera: [[0, 30]], fim: 'encerrada' })],
    contagens: contagens({ fotos_tiradas: 3, fotos_da_maia: 1, fotos_que_nao_sairam: 1, consultas_recusadas: 2, demora_apos_foto_ms: [900, 300, 2000] }),
    fotos: [{ n: 1, momento_ms: 1000, quem: 'pessoa', largura: 1080, altura: 1920 }, { n: 3, momento_ms: 9000, quem: 'maia', largura: 1080, altura: 1920 }],
    rascunho: {
      executor: 'Azulejista', tempo: { dias: 0, horas: 4, minutos: 0 }, tempo_para: '10 metros quadrados', frequencia: { sob_demanda: true }, objetivo: 'x', envolvidos: [],
      materiais: [item('Argamassa', 'imagem')], ferramentas: [item('Desempenadeira dentada de 8 mm', 'imagem'), item('Nível')],
      etapas: [{ nome: 'Preparar', passos: [{ ...item('Limpe a base'), foto: 1 }, { ...item('Misture a argamassa'), foto: null }] }, { nome: 'Assentar', passos: [{ ...item('Espalhe a argamassa', 'imagem'), foto: 3 }, { ...item('Assente a peça'), foto: null }] }],
      cuidados: [{ ...item('Não pise na peça por 24 horas'), passo: 4 }], para_confirmar: [], fotos_sem_passo: [],
    },
    custo_analise_usd: 0.12,
  };
  const r = resumoDoTeste(cheio);
  confere('resumo: duração, câmera, quedas e religadas', r.duracao_s === 300 && r.camera_s === 90 && r.quedas === 1 && r.religadas === 1, r);
  confere('resumo: fotos tiradas, da Maia, que não saíram e aprovadas', r.fotos_tiradas === 3 && r.fotos_da_maia === 1 && r.fotos_que_nao_sairam === 1 && r.fotos_aprovadas === 2 && r.consultas_recusadas === 2, r);
  confere('resumo: passos, passos com foto e o que surgiu da imagem', r.passos === 4 && r.passos_com_foto === 2 && r.surgiram_da_imagem === 3, r);
  confere('resumo: a demora depois da foto é a mediana', r.demora_apos_foto_ms === 900 && resumoDoTeste(t1).demora_apos_foto_ms === null);
  confere('resumo: custo da voz e total', r.custo_voz_usd === 0.28 && r.custo_total_usd === 0.4, r);
  confere('passos: numeração corrida pelas etapas', passosDe(cheio.rascunho).map((p) => `${p.numero} ${p.etapa} ${p.texto}`).join('|') === '1 Preparar Limpe a base|2 Preparar Misture a argamassa|3 Assentar Espalhe a argamassa|4 Assentar Assente a peça');
  const agora = Date.parse('2026-12-29T12:10:00.000Z');
  confere('situação: sem rascunho, gerando, com rascunho e erro', situacaoDe(t1) === 'sem_rascunho' && situacaoDe({ ...t1, gerando_desde: '2026-12-29T12:08:00.000Z' }, agora) === 'gerando' && situacaoDe(cheio) === 'com_rascunho' && situacaoDe({ ...t1, erro: 'falhou' }) === 'erro');
  confere('situação: "gerando" que passou de 5 minutos não fica preso', situacaoDe({ ...t1, gerando_desde: '2026-12-29T12:04:59.000Z' }, agora) === 'sem_rascunho' && situacaoDe({ ...t1, erro: 'falhou', gerando_desde: '2026-12-29T12:09:00.000Z' }, agora) === 'gerando');
  confere('aparelho: iPhone, Android e o resto', aparelhoDe('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari/604.1') === 'iPhone' && aparelhoDe('Mozilla/5.0 (Linux; Android 10; K) Chrome/161.0.0.0 Mobile Safari/537.36') === 'Android' && aparelhoDe('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/161.0') === 'Outro' && aparelhoDe('') === 'Outro');
  confere('silêncio: 5 minutos no teste com câmera, 2 no sem câmera', limiteDeSilencioS('com_camera') === 300 && limiteDeSilencioS('sem_camera') === 120);
  confere('foto: sai 1 segundo depois do fim do som da frase', esperaDaFotoMs(59_000, 59_300) === 1300 && esperaDaFotoMs(59_000, 58_000) === 1000 && esperaDaFotoMs(59_000) === 1000 && esperaDaFotoMs(59_000, 90_000) === 3000);
  confere('atividade: agrupa sem diferenciar maiúsculas, acentos e espaços', chaveDaAtividade('  Assentar  Porcelanato ') === chaveDaAtividade('assentar porcelanáto') && chaveDaAtividade('Assentar piso') !== chaveDaAtividade('Assentar porcelanato'));

  // As regras da ligação.
  confere('despedida: reconhecida na fala da Maia, com pontuação e maiúsculas', disseADespedida('Então é isso, obrigada pela conversa!') && disseADespedida('OBRIGADA, pela conversa.') && !disseADespedida('Obrigada por me contar isso.') && !disseADespedida(''));
  const sil = (m) => oQueFazerNoSilencio({ semFalaS: 0, limiteS: 300, perguntouHaS: null, ...m });
  confere('silêncio: nada até 30 segundos antes do limite; aí a Maia pergunta', sil({ semFalaS: 269 }) === 'nada' && sil({ semFalaS: 270 }) === 'perguntar' && sil({ semFalaS: 400 }) === 'perguntar');
  confere('silêncio: perguntou e ninguém respondeu em 40 segundos, encerra', sil({ semFalaS: 280, perguntouHaS: 10 }) === 'nada' && sil({ semFalaS: 5, perguntouHaS: 39 }) === 'nada' && sil({ semFalaS: 5, perguntouHaS: 40 }) === 'encerrar');
  confere('tempo: a Maia é avisada aos 15 e aos 19 minutos, uma vez cada', avisoDeTempo(899, []) === null && avisoDeTempo(900, []) === 15 && avisoDeTempo(1000, [15]) === null && avisoDeTempo(1140, [15]) === 19 && avisoDeTempo(1199, [15, 19]) === null && avisoDeTempo(1150, []) === 19);
  const base = { ...t1, ligacoes: [], rascunho: null };
  confere('ligar: só no telefone, com tempo sobrando e sem rascunho', podeLigar(base, 'iPhone') && podeLigar(base, 'Android') && !podeLigar(base, 'Outro') && !podeLigar({ ...base, ligacoes: [ligacao({ duracao_s: 1200 })] }, 'iPhone') && !podeLigar({ ...base, rascunho: {} }, 'iPhone'));
  const acao = (m, fotosNoTelefone = 0) => proximaAcao({ ...base, ...m }, fotosNoTelefone);
  confere('depois da ligação: com fotos no telefone, escolher; sem fotos ou sem câmera, gerar', acao({ turnos }, 3) === 'escolher_fotos' && acao({ turnos }, 0) === 'gerar' && acao({ turnos, modo: 'sem_camera' }, 0) === 'gerar');
  confere('depois da ligação: sem conversa nenhuma, só resta ligar', acao({ turnos: [] }, 0) === 'nada' && acao({ turnos: [{ quem: 'ia', texto: 'Oi.' }] }, 2) === 'nada');
  confere('depois da ligação: fotos já registradas que o telefone não tem mais pedem a saída de gerar com as que chegaram', acao({ turnos, fotos: [{ n: 1, momento_ms: 0, quem: 'pessoa', largura: 1, altura: 1 }] }, 0) === 'gerar_com_as_que_chegaram');

  confere('despedida: resposta curta é cortesia; quem tem mais a dizer, não', ehCortesia('Obrigado, tchau!') && ehCortesia('valeu') && ehCortesia('') && !ehCortesia('Espera, esqueci de falar do rejunte, tem mais uma etapa.'));
  const comFotos = { ...base, turnos, contagens: contagens({ fotos_tiradas: 3 }) };
  confere('depois da ligação: fotos tiradas que não estão neste aparelho não viram "gerar sem fotos"', proximaAcao(comFotos, 0) === 'fotos_em_outro_aparelho' && proximaAcao(comFotos, 3) === 'escolher_fotos' && proximaAcao({ ...comFotos, contagens: contagens() }, 0) === 'gerar');
  const agoraMs = Date.parse('2026-12-29T12:10:00.000Z');
  const aberta = { ligacoes: [ligacao({ fim: null })], salvo_em: '2026-12-29T12:09:40.000Z' };
  confere('em andamento: ligação aberta e guardada há pouco', emAndamento(aberta, agoraMs) && !emAndamento({ ...aberta, salvo_em: '2026-12-29T12:08:00.000Z' }, agoraMs) && !emAndamento({ ligacoes: [ligacao()], salvo_em: '2026-12-29T12:09:59.000Z' }, agoraMs) && !emAndamento({ ligacoes: [], salvo_em: null }, agoraMs));

  // A conversa só cresce: a mesma regra no servidor e no telefone.
  const l1 = ligacao(), l2 = ligacao({ inicio: '2026-12-29T12:05:00.000Z', duracao_s: 30, fim: null });
  confere('continuação: as ligações guardadas continuam lá e a última não encolhe', continuaDe([], [l1]) && continuaDe([l1], [l1]) && continuaDe([l1], [l1, l2]) && continuaDe([l1, l2], [l1, { ...l2, duracao_s: 40 }])
    && !continuaDe([l1, l2], [l1]) && !continuaDe([l1, l2], [l1, { ...l2, duracao_s: 20 }]) && !continuaDe([l1], [l2]));
  const noServidor = { turnos: [turnos[0]], ligacoes: [l1, l2] };
  const local = (m = {}) => ({ turnos, ligacoes: [l1, { ...l2, duracao_s: 55, fim: 'queda' }], contagens: contagens(), ...m });
  confere('conversa no telefone: vale quando continua a do servidor e tem mais do que ela', conversaPendente(noServidor, local()) !== null && conversaPendente(noServidor, null) === null);
  confere('conversa no telefone: igual à do servidor ou mais velha do que ela, não vale', conversaPendente({ turnos, ligacoes: local().ligacoes }, local()) === null && conversaPendente(noServidor, local({ ligacoes: [l1] })) === null && conversaPendente({ ...noServidor, rascunho: {} }, local()) === null);

  // A tela depois da ligação: o que fica em destaque.
  const parado = (m = {}, o = {}) => pausaDe({ teste: { ...base, turnos, ligacoes: [ligacao()], salvo_em: null, erro: null, gerando_desde: null, ...m }, aparelho: 'iPhone', fotosNoTelefone: 0, agora: agoraMs, ...o });
  const v = (p) => [p.principal, p.outros.join('+'), p.recado, p.confirmar].join(' | ');
  confere('pausa: quem pausou volta à conversa; gerar fica em segundo plano e pede confirmação', v(parado()) === 'voltar | gerar |  | true', v(parado()));
  confere('pausa: queda, silêncio e página interrompida também voltam à conversa', ['queda', 'silencio', 'pagina', null].every((fim) => parado({ ligacoes: [ligacao({ fim })] }).principal === 'voltar'));
  confere('pausa: depois da despedida, o destaque é o passo seguinte, sem confirmação', v(parado({ ligacoes: [ligacao({ fim: 'encerrada' })] }, { fotosNoTelefone: 2 })) === 'escolher_fotos | voltar |  | false', v(parado({ ligacoes: [ligacao({ fim: 'encerrada' })] }, { fotosNoTelefone: 2 })));
  confere('pausa: acabou o tempo, só resta o passo seguinte', v(parado({ ligacoes: [ligacao({ duracao_s: 1200, fim: 'teto' })] })) === 'gerar |  |  | false', v(parado({ ligacoes: [ligacao({ duracao_s: 1200, fim: 'teto' })] })));
  confere('pausa: no computador não liga; gera, avisando que a conversa acaba ali', v(parado({}, { aparelho: 'Outro' })) === 'gerar |  | no_telefone | true', v(parado({}, { aparelho: 'Outro' })));
  confere('pausa: no computador, com as fotos no telefone, não oferece gerar', v(parado({ contagens: contagens({ fotos_tiradas: 3 }) }, { aparelho: 'Outro' })) === ' |  | fotos_em_outro_aparelho | true', v(parado({ contagens: contagens({ fotos_tiradas: 3 }) }, { aparelho: 'Outro' })));
  confere('pausa: no telefone sem as fotos, gerar sem elas é secundário', v(parado({ contagens: contagens({ fotos_tiradas: 3 }) })) === 'voltar | gerar_sem_as_fotos | fotos_em_outro_aparelho | true', v(parado({ contagens: contagens({ fotos_tiradas: 3 }) })));
  confere('pausa: a geração falhou, o destaque é tentar de novo pelo passo seguinte', v(parado({ erro: 'A Maia não respondeu.' }, { fotosNoTelefone: 2 })) === 'escolher_fotos | voltar |  | true' && parado({ erro: 'x' }).principal === 'gerar', v(parado({ erro: 'A Maia não respondeu.' }, { fotosNoTelefone: 2 })));
  confere('pausa: conversa em andamento em outro aparelho, nada a fazer aqui', v(parado({ ligacoes: [ligacao({ fim: null })], salvo_em: '2026-12-29T12:09:40.000Z' })) === ' |  | em_andamento | false', v(parado({ ligacoes: [ligacao({ fim: null })], salvo_em: '2026-12-29T12:09:40.000Z' })));
  confere('pausa: sem fala da pessoa, só voltar', v(parado({ turnos: [] })) === 'voltar |  |  | false', v(parado({ turnos: [] })));

  // O que fica guardado no telefone: a conversa que a rede não levou e as fotos desmarcadas.
  { const { apagarConversaDoTelefone, guardarConversaNoTelefone, guardarFora, lerConversaDoTelefone, lerFora } = await import('../../lib/demonstracao/no-telefone.ts');
    const caixa = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
    globalThis.localStorage = caixa(); globalThis.sessionStorage = caixa();
    try {
      const c = { turnos, ligacoes: [ligacao()], contagens: contagens() };
      guardarConversaNoTelefone('t-1', c);
      confere('no telefone: a conversa guardada volta inteira, só para o teste dela', JSON.stringify(lerConversaDoTelefone('t-1')) === JSON.stringify(c) && lerConversaDoTelefone('t-2') === null);
      apagarConversaDoTelefone('t-1');
      localStorage.setItem('incflow-demo-conversa-t-3', '{"turnos": "quebrado"');
      localStorage.setItem('incflow-demo-conversa-t-4', '{"turnos": 3}');
      confere('no telefone: apagada, não volta; conteúdo estragado não derruba a tela', lerConversaDoTelefone('t-1') === null && lerConversaDoTelefone('t-3') === null && lerConversaDoTelefone('t-4') === null);
      guardarFora('t-1', [2, 5]);
      confere('no telefone: as fotos desmarcadas ficam guardadas enquanto a aba vive', lerFora('t-1').join() === '2,5' && lerFora('t-2').length === 0);
      globalThis.localStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() { throw new Error('bloqueado'); } };
      guardarConversaNoTelefone('t-1', c); apagarConversaDoTelefone('t-1');
      confere('no telefone: navegador que não deixa guardar não derruba a tela', lerConversaDoTelefone('t-1') === null);
    } finally { delete globalThis.localStorage; delete globalThis.sessionStorage; } }

  // As rotas: só administradores.
  const rotas = [['/api/laboratorio/demonstracao', 'GET'], ['/api/laboratorio/demonstracao', 'POST'], [`/api/laboratorio/demonstracao/${t1.id}`, 'GET'], [`/api/laboratorio/demonstracao/${t1.id}`, 'PATCH'], [`/api/laboratorio/demonstracao/${t1.id}`, 'DELETE'], [`/api/laboratorio/demonstracao/${t1.id}/conversa`, 'PUT']];
  confere('rotas do teste: só administradores', rotas.every(([c, m]) => regraDe(c, m).regra === 'admin'), rotas.filter(([c, m]) => regraDe(c, m).regra !== 'admin'));
}
