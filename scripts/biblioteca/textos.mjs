// O índice da busca no servidor (lib/server/textos-da-busca.ts e `indice`) com um banco de mentira: só o publicado que a
// pessoa consulta, e quando o texto é relido. A classe `Acesso` é a de verdade.
// Esta parte deixa as memórias do servidor (o acervo e os textos) com a data adiantada. Uma parte nova que rode depois
// dela (a ordem é a alfabética) e use o servidor precisa adiantar o relógio também, senão recebe o banco de mentira daqui.
import { isDeepStrictEqual } from 'node:util';
import { GET as rotaDoIndice } from '../../app/api/biblioteca/indice/route.ts';
import { Acesso } from '../../lib/server/acesso.ts';
import { assinaturaDoCatalogo } from '../../lib/biblioteca/catalogo.ts';
import { catalogo, indice } from '../../lib/server/biblioteca.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';
import { criarTextos } from '../../lib/server/textos-da-busca.ts';
import { A1, A2, A_DA_O2, O1, O2, P1, P2, P_ARQUIVADO, P_DA_O2, Q1, Q2, Q_ARQUIVADO, Q_RASCUNHO, linhas } from './dados.mjs';

const Q_RESTRITO = '40000000-0000-4000-8000-000000000097'; // o mesmo de servidor.mjs, com a mesma data
const HORA = 3_600_000;
// Os pedidos que abrem o documento inteiro. O acervo também lê de dentro do conteúdo (só o objetivo), e não conta aqui.
const DE_TEXTO = /publicacao->(etapas|conteudo)(,|$)/;

/** As tabelas do banco, com um campo de trabalho em toda linha. O teste muda as publicações no meio do caminho. */
function tabelas() {
  const comum = (l) => ({ ...l, tenant_id: TENANT_PADRAO, trabalho: 'TRABALHO' });
  const doc = (l, publicacao) => ({ ...comum(l), descricao: 'TRABALHO', etapas: 'TRABALHO', conteudo: { objetivo: 'TRABALHO', procedimentos: [] }, publicado_em: publicacao?.publicado_em ?? null, publicacao });
  const doPop = (o) => doc(o, o.publicacao && { ...o.publicacao, conteudo: { objetivo: o.publicacao.objetivo, executor: 'Comprador', envolvidos: [], procedimentos: [{ nome: 'Abrir', passos: [{ texto: 'Abra o sistema.' }] }] } });
  const restrito = { id: Q_RESTRITO, codigo: 'PO-RRR-SSS-111', processo_id: P2, status: 'publicado', arquivado_em: null, versao: '1.0.0', publicacao: { nome: 'Apurar avaria', codigo: 'PO-RRR-SSS-111', identificacao: 'ALMX-003', publicado_em: '2026-12-06T13:00:00.000Z', objetivo: 'Assunto reservado.' } };
  return structuredClone({
    organizacoes: linhas.organizacoes.map(comum),
    areas: linhas.areas.map(comum),
    processos: linhas.processos.map((p) => doc(p, p.publicacao && { ...p.publicacao, etapas: [{ nome: 'Receber o pedido', equipe: 'Comprador', texto: '', subetapas: [] }] })),
    pops: [...linhas.pops, restrito].map(doPop),
  });
}

/** Como o de acervo.mjs: só saem os campos pedidos, das linhas que passam no cliente e nos ids. */
function responderDoBanco(banco, alvo, pedidos) {
  const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo), q = url.searchParams, tabela = url.pathname.split('/').pop(), campos = q.get('select') ?? '';
  const ids = q.get('id')?.match(/^in\.\((.*)\)$/)?.[1].replaceAll('"', '').split(',');
  pedidos.push({ tabela, campos, ids, filtros: Object.fromEntries(q) });
  const achadas = (banco[tabela] ?? []).filter((l) => q.get('tenant_id') === `eq.${l.tenant_id}` && (!ids || ids.includes(l.id)));
  const pedido = campos.split(',').map((c) => c.trim());
  return new Response(JSON.stringify(achadas.map((l) => Object.fromEntries(pedido.map((c) => {
    const [apelido, caminho] = c.includes(':') ? c.split(':') : [c, c];
    return [apelido, caminho.startsWith('publicacao->') ? caminho.split(/->>?/).slice(1).reduce((v, k) => v?.[k] ?? null, l.publicacao) : l[caminho] ?? null];
  })))), { status: 200, headers: { 'content-type': 'application/json' } });
}

// O1 > A1 > P1, de acesso restrito (Q1); O1 > A2 > P2 (Q2 e o POP restrito); O2 > A_DA_O2 > P_DA_O2
const doPopNaEstrutura = (processo_id, restrito = false) => ({ processo_id, restrito, responsavel: null, validador: null, criador: null });
const estrutura = () => ({
  areas: new Map([[A1, { organizacao_id: O1, restrito: false }], [A2, { organizacao_id: O1, restrito: false }], [A_DA_O2, { organizacao_id: O2, restrito: false }]]),
  processos: new Map([[P1, { area_id: A1, restrito: true, confirmador: null }], [P2, { area_id: A2, restrito: false, confirmador: null }], [P_DA_O2, { area_id: A_DA_O2, restrito: false, confirmador: null }]]),
  pops: new Map([[Q1, doPopNaEstrutura(P1)], [Q2, doPopNaEstrutura(P2)], [Q_RESTRITO, doPopNaEstrutura(P2, true)]]),
  areasDaOrganizacao: new Map([[O1, [A1, A2]], [O2, [A_DA_O2]]]),
  processosDaArea: new Map([[A1, [P1]], [A2, [P2]], [A_DA_O2, [P_DA_O2]]]),
  popsDoProcesso: new Map([[P1, [Q1]], [P2, [Q2, Q_RESTRITO]]]),
  popComoNivel: true,
});
const pessoa = { id: '50000000-0000-4000-8000-000000000001', nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
const leitorEm = (...lugares) => new Acesso(pessoa, true, estrutura(), new Map(lugares.map((l) => [l, { individual: 'leitor', grupo: null, padrao: null }])));

export default async function (confere) {
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INC_AUTH_SECRET: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch, relogio = Date.now, aviso = console.warn;
  // Bem adiante, para o acervo guardado por outra parte já estar vencido.
  let agora = relogio() + HORA;
  const banco = tabelas(), pedidos = [], avisos = [];
  let segurar = null, caido = false;
  try {
    Object.assign(process.env, variaveis);
    Date.now = () => agora;
    console.warn = (...partes) => avisos.push(partes.join(' '));
    globalThis.fetch = async (alvo) => {
      if (caido) return new Response(JSON.stringify({ message: 'fora do ar' }), { status: 400, headers: { 'content-type': 'application/json' } });
      const resposta = responderDoBanco(banco, alvo, pedidos); // a linha é lida agora, mesmo que a resposta demore
      if (segurar) await segurar(pedidos.at(-1));
      return resposta;
    };
    const deTexto = (desde) => pedidos.slice(desde).filter((p) => DE_TEXTO.test(p.campos));

    const semNada = leitorEm();
    const daOrganizacao = leitorEm(`organizacao:${O1}`);
    const naLista = leitorEm(`organizacao:${O1}`, `pop:${Q_RESTRITO}`);
    const admin = new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null);

    const doAdmin = await indice(admin, {});
    confere('índice: só a organização escolhida', doAdmin.organizacao === O1 && !Object.keys(doAdmin.documentos).some((k) => k.includes(P_DA_O2)), doAdmin);
    confere('índice: processo publicado e POP publicado têm partes', doAdmin.documentos[`processo:${P1}`]?.some((p) => p.rotulo === 'Etapa 1: Receber o pedido') && doAdmin.documentos[`pop:${Q1}`]?.some((p) => p.rotulo === 'Objetivo'), doAdmin);
    confere('índice: processo não publicado, rascunho e arquivado ficam de fora', ![P2, P_ARQUIVADO].some((id) => `processo:${id}` in doAdmin.documentos) && ![Q_RASCUNHO, Q_ARQUIVADO].some((id) => `pop:${id}` in doAdmin.documentos), Object.keys(doAdmin.documentos));
    confere('índice: nada de trabalho', !JSON.stringify(doAdmin).includes('TRABALHO'), doAdmin);
    confere('índice: POP restrito só para quem está na lista dele', !(`pop:${Q_RESTRITO}` in (await indice(daOrganizacao, {})).documentos) && `pop:${Q_RESTRITO}` in (await indice(naLista, {})).documentos);
    const semORestrito = await indice(daOrganizacao, {});
    confere('índice: processo restrito e o POP dele ficam de fora', !(`processo:${P1}` in semORestrito.documentos) && !(`pop:${Q1}` in semORestrito.documentos) && `pop:${Q2}` in semORestrito.documentos, Object.keys(semORestrito.documentos));
    confere('índice: sem acesso, vazio', Object.keys((await indice(semNada, {})).documentos).length === 0);
    confere('índice: outra organização, quando pedida', (await indice(admin, { org: O2 })).organizacao === O2);

    const deOutra = await indice(daOrganizacao, { org: O2 });
    confere('índice: a organização que a pessoa não vê dá a dela, e nada da outra', deOutra.organizacao === O1 && isDeepStrictEqual(deOutra, semORestrito) && !JSON.stringify(deOutra).includes(P_DA_O2), deOutra);
    const soDoPop = await indice(leitorEm(`pop:${Q1}`), {});
    confere('índice: quem só tem um POP recebe ele e o processo publicado dele', Object.keys(soDoPop.documentos).sort().join() === [`pop:${Q1}`, `processo:${P1}`].join(), Object.keys(soDoPop.documentos));
    const assinaturaDeAntes = doAdmin.assinatura;
    confere('índice: diz de qual catálogo é', !!assinaturaDeAntes && assinaturaDeAntes === assinaturaDoCatalogo(await catalogo(admin, {})), assinaturaDeAntes);

    // Sem o segredo do login, a rota roda no modo aberto do desenvolvimento.
    const daRota = await (await rotaDoIndice(new Request(`https://x.test/api/biblioteca/indice?org=${O2}`))).json();
    confere('rota do índice: a organização do endereço', daRota.organizacao === O2 && `processo:${P_DA_O2}` in daRota.documentos, daRota);

    // O texto de cada documento é lido uma vez e só de novo quando ele é publicado de novo.
    let desde = pedidos.length; await indice(admin, {});
    confere('índice: segundo pedido não relê texto', deTexto(desde).length === 0, deTexto(desde));

    const q1 = banco.pops.find((o) => o.id === Q1);
    q1.publicado_em = q1.publicacao.publicado_em = '2026-12-20T10:00:00.000Z';
    q1.publicacao.conteudo.procedimentos[0].passos[0].texto = 'Texto novo.';
    agora += 31_000;
    desde = pedidos.length;
    const novo = await indice(admin, {});
    const relidos = deTexto(desde);
    confere('índice: publicação nova aparece, e só ela é relida', relidos.length === 1 && relidos[0].ids.join() === Q1 && novo.documentos[`pop:${Q1}`].some((p) => p.texto === 'Texto novo.'), relidos);

    confere('índice: a assinatura muda com a publicação nova', !!novo.assinatura && novo.assinatura !== assinaturaDeAntes && novo.assinatura === assinaturaDoCatalogo(await catalogo(admin, {})), novo.assinatura);

    const q2 = banco.pops.find((o) => o.id === Q2);
    q2.arquivado_em = '2026-12-20T11:00:00.000Z';
    agora += 31_000;
    const semOArquivado = await indice(admin, {});
    confere('índice: o documento arquivado depois de guardado sai', `pop:${Q2}` in novo.documentos && !(`pop:${Q2}` in semOArquivado.documentos) && `pop:${Q1}` in semOArquivado.documentos, Object.keys(semOArquivado.documentos));
    q2.arquivado_em = null;

    // Uma publicação fora do formato (a etapa sem nome) fica sem texto, e só ela.
    const certa = structuredClone(q2.publicacao);
    q2.publicado_em = q2.publicacao.publicado_em = '2026-12-20T12:00:00.000Z';
    q2.publicacao.conteudo.procedimentos = [{ passos: [{ texto: 'Texto que não vai para o aviso.' }] }];
    agora += 31_000;
    const comUmaRuim = await indice(admin, {}).catch((e) => ({ erro: e.message, documentos: {} }));
    confere('índice: publicação fora do formato fica sem texto e não derruba as outras', comUmaRuim.documentos[`pop:${Q2}`]?.length === 0 && [`pop:${Q1}`, `pop:${Q_RESTRITO}`, `processo:${P1}`].every((k) => comUmaRuim.documentos[k]?.length > 0), comUmaRuim);
    confere('índice: o aviso diz o tipo e o id, sem o texto', avisos.length === 1 && avisos[0].includes('pop') && avisos[0].includes(Q2) && !avisos[0].includes('Texto que'), avisos);
    avisos.length = 0;
    Object.assign(q2, { publicacao: { ...certa, publicado_em: '2026-12-20T13:00:00.000Z' }, publicado_em: '2026-12-20T13:00:00.000Z' });
    agora += 31_000;

    // Daqui em diante, instâncias próprias, para conferir a memória dos textos.
    const doc = (publicado_em) => ({ tipo: 'pop', id: Q1, publicado_em });
    const passo = (mapa) => mapa.get(`pop:${Q1}`)?.at(-1).texto;
    const mudarPasso = (texto) => { q1.publicacao.conteudo.procedimentos[0].passos[0].texto = texto; };

    let textos = criarTextos();
    desde = pedidos.length;
    const juntos = await Promise.all([textos([doc('a')]), textos([doc('a')])]);
    confere('textos: pedidos ao mesmo tempo leem uma vez só', deTexto(desde).length === 1 && juntos.every((m) => passo(m) === 'Texto novo.'), deTexto(desde));

    // A leitura antiga responde depois da nova: não pode ficar guardada por cima.
    textos = criarTextos();
    let soltar; const presa = new Promise((r) => { soltar = r; });
    segurar = () => presa;
    mudarPasso('Versão velha.');
    desde = pedidos.length;
    const velho = textos([doc('a')]);
    while (pedidos.length === desde) await new Promise((r) => setImmediate(r)); // espera a leitura antiga chegar ao banco
    segurar = null; mudarPasso('Versão nova.');
    const recente = await textos([doc('b')]);
    soltar();
    const atrasado = await velho;
    desde = pedidos.length;
    confere('textos: a leitura antiga que demora não passa por cima da nova', passo(atrasado) === 'Versão velha.' && passo(recente) === 'Versão nova.' && passo(await textos([doc('b')])) === 'Versão nova.' && deTexto(desde).length === 0);

    textos = criarTextos();
    caido = true;
    const recusa = await textos([doc('a')]).then(() => 'passou', () => 'falhou');
    caido = false;
    confere('textos: a leitura que falha não fica guardada', recusa === 'falhou' && passo(await textos([doc('a')])) === 'Versão nova.', recusa);

    desde = pedidos.length;
    const muitos = await criarTextos()(Array.from({ length: 101 }, (_, i) => ({ tipo: 'processo', id: `30000000-0000-4000-8000-${String(500 + i).padStart(12, '0')}`, publicado_em: 'a' })));
    confere('textos: em lotes de 100 ids', deTexto(desde).map((p) => p.ids.length).join() === '100,1' && muitos.size === 101, deTexto(desde).map((p) => p.ids.length));

    // Quem deixa de ser pedido (arquivado, fora do ar) sai da memória depois de uma hora.
    textos = criarTextos();
    await textos([doc('a')]);
    agora += HORA - 1000; desde = pedidos.length; await textos([doc('a')]);
    agora += HORA - 1000; await textos([doc('a')]);
    confere('textos: o que continua sendo pedido fica guardado', deTexto(desde).length === 0, deTexto(desde));
    agora += HORA + 1000; await textos([]);
    desde = pedidos.length; await textos([doc('a')]);
    confere('textos: o que fica uma hora sem ser pedido é esquecido', deTexto(desde).length === 1, deTexto(desde));

    confere('índice: sem aviso de tamanho abaixo de 2 MB', avisos.length === 0, avisos);
    const p1 = banco.processos.find((p) => p.id === P1);
    p1.publicado_em = p1.publicacao.publicado_em = '2026-12-21T10:00:00.000Z';
    p1.publicacao.descricao = 'saldo '.repeat(400_000);
    agora += 31_000;
    await indice(admin, {});
    confere('índice: acima de 2 MB, aviso com a organização e o tamanho', avisos.length === 1 && avisos[0].includes(O1) && /\d+(\.\d+)? MB/.test(avisos[0]), avisos);

    confere('toda consulta filtra o cliente', pedidos.filter((p) => p.tabela in banco).every((p) => p.filtros.tenant_id === `eq.${TENANT_PADRAO}`));
  } finally {
    globalThis.fetch = rede; Date.now = relogio; console.warn = aviso;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
  }
}
