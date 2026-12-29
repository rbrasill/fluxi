// Quem acessa cada documento (lib/server/quem-acessa.ts), com um banco de mentira: a lista para a busca, as pessoas de um
// recurso com o papel e o motivo, e as rotas. Cada linha é comparada com o acesso que o servidor aplica àquela pessoa.
import { isDeepStrictEqual } from 'node:util';
import { acessoDe, esquecerAcessos } from '../../lib/server/acesso.ts';
import { regraDe } from '../../lib/server/guarda.ts';
import { detalheDaCasa, documentos, quemAcessa, visaoGeral } from '../../lib/server/quem-acessa.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';

const id = (g, n) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const O1 = id(1, 1), O2 = id(1, 2), A1 = id(2, 1), A2 = id(2, 2), A3 = id(2, 3);
const P1 = id(3, 1), P2 = id(3, 2), P3 = id(3, 3), P4 = id(3, 4), P_ARQ = id(3, 9);
const Q1 = id(4, 1), Q2 = id(4, 2), Q3 = id(4, 3), Q4 = id(4, 4), Q5 = id(4, 5), Q_ARQ = id(4, 8), Q_DO_ARQ = id(4, 9), Q_SOLTO = id(4, 7);
const ADM = id(5, 1), ANA = id(5, 2), BRUNO = id(5, 3), CARLA = id(5, 4), DIEGO = id(5, 5), ELISA = id(5, 6), FABIO = id(5, 7), GABI = id(5, 8);
const G_COMPRAS = id(8, 1), G_LEITORES = id(8, 2), G_PADRAO = id(8, 9);
export const NOMES = { [ADM]: 'Pessoa Admin', [ANA]: 'Pessoa Ana', [BRUNO]: 'Pessoa Bruno', [CARLA]: 'Pessoa Carla', [DIEGO]: 'Pessoa Diego', [ELISA]: 'Pessoa Elisa', [FABIO]: 'Pessoa Fabio', [GABI]: 'Pessoa Gabi' };
export const IDS = { O1, O2, A1, A2, A3, P1, P2, P3, P4, P_ARQ, Q1, Q2, Q3, Q4, Q5, Q_ARQ, Q_DO_ARQ, Q_SOLTO, ADM, ANA, BRUNO, CARLA, DIEGO, ELISA, FABIO, GABI };

// O1 Empresa Exemplo > A1 Compras > P1 (Q1, Q2), P2 restrito (Q3), P_ARQ arquivado; A2 Financeiro, restrita > P3 (Q4)
// O2 Outra Empresa > A3 Vendas > P4 (Q5). Fora de tudo: um POP sem processo.
const linha = (m) => ({ tenant_id: TENANT_PADRAO, ...m });
const processo = (i, nome, area_id, m = {}) => linha({ id: i, nome, codigo: `PR-${i.slice(-1)}`, area_id, restrito: false, confirmador_regras_id: null, arquivado_em: null, ...m });
const pop = (i, nome, processo_id, m = {}) => linha({ id: i, nome, codigo: `PO-${i.slice(-1)}`, identificacao: `IDENT-00${i.slice(-1)}`, processo_id, restrito: false, responsavel_id: null, validador_id: null, criado_por_id: null, arquivado_em: null, ...m });
const acesso = (n, recurso_tipo, recurso_id, quem, papel) => linha({ id: `a${n}`, recurso_tipo, recurso_id, pessoa_id: null, grupo_id: null, ...quem, papel });
export const banco = () => ({
  organizacoes: [linha({ id: O1, nome: 'Empresa Exemplo' }), linha({ id: O2, nome: 'Outra Empresa' })],
  areas: [linha({ id: A1, nome: 'Compras', organizacao_id: O1, restrito: false }), linha({ id: A2, nome: 'Financeiro', organizacao_id: O1, restrito: true }), linha({ id: A3, nome: 'Vendas', organizacao_id: O2, restrito: false })],
  processos: [processo(P1, 'Compra de materiais', A1, { confirmador_regras_id: FABIO }), processo(P2, 'Cotação', A1, { restrito: true }), processo(P3, 'Pagamentos', A2), processo(P4, 'Proposta comercial', A3), processo(P_ARQ, 'Processo antigo', A1, { arquivado_em: '2026-12-01T12:00:00.000Z' })],
  pops: [pop(Q1, 'Abrir pedido de compra', P1, { responsavel_id: ELISA, validador_id: GABI }), pop(Q2, 'Cancelar pedido de compra', P1), pop(Q3, 'Cotar fornecedor', P2), pop(Q4, 'Pagar boleto', P3), pop(Q5, 'Enviar proposta', P4),
    pop(Q_ARQ, 'POP antigo', P1, { arquivado_em: '2026-12-01T12:00:00.000Z' }), pop(Q_DO_ARQ, 'POP do processo antigo', P_ARQ), pop(Q_SOLTO, 'POP sem processo', null, { responsavel_id: CARLA })],
  pessoas: Object.entries(NOMES).map(([i, nome]) => linha({ id: i, nome, email: `${nome.split(' ')[1].toLowerCase()}@exemplo.com`, nivel: i === ADM ? 'admin' : 'comum', versao_sessao: 0 })),
  grupos: [linha({ id: G_COMPRAS, nome: 'Compras', padrao: false }), linha({ id: G_LEITORES, nome: 'Leitores', padrao: false }), linha({ id: G_PADRAO, nome: 'Todas as pessoas', padrao: true })],
  grupo_pessoas: [linha({ grupo_id: G_COMPRAS, pessoa_id: ANA }), linha({ grupo_id: G_COMPRAS, pessoa_id: DIEGO }), linha({ grupo_id: G_LEITORES, pessoa_id: ANA })],
  acessos: [
    acesso(1, 'organizacao', O1, { pessoa_id: BRUNO }, 'gestor'), acesso(2, 'area', A1, { grupo_id: G_COMPRAS }, 'editor'), acesso(3, 'area', A1, { grupo_id: G_LEITORES }, 'leitor'),
    acesso(4, 'processo', P1, { pessoa_id: CARLA }, 'leitor'), acesso(5, 'processo', P2, { pessoa_id: DIEGO }, 'colaborador'),
    acesso(6, 'organizacao', O2, { grupo_id: G_PADRAO }, 'leitor_biblioteca'), acesso(7, 'area', A3, { grupo_id: G_COMPRAS }, 'leitor'), acesso(8, 'area', A3, { grupo_id: G_LEITORES }, 'leitor'),
  ],
  // Convidada para uma conversa com a Maia no P3: não é acesso ao documento.
  entrevistas: [linha({ id: id(9, 1), processo_id: P3, entrevistado_id: FABIO, arquivado_em: null })],
});

/** O banco no lugar da rede: aplica os filtros e as páginas do pedido, e recusa toda escrita. */
export function bancoDeMentira(dados, pedidos = []) {
  const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  const passa = (v, f) => {
    if (f === 'is.null') return v == null;
    if (f.startsWith('eq.')) return String(v) === f.slice(3);
    if (f.startsWith('in.(')) return f.slice(4, -1).replaceAll('"', '').split(',').includes(String(v));
    throw new Error(`filtro que o banco de mentira não conhece: ${f}`);
  };
  return async (alvo, opcoes = {}) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo), q = url.searchParams, tabela = url.pathname.split('/').pop();
    if (url.host !== 'banco.test') throw new Error(`pedido fora do banco de mentira: ${url.host}`);
    if ((opcoes.method ?? 'GET') !== 'GET') throw new Error(`escrita no banco: ${opcoes.method} ${tabela}`);
    pedidos.push({ tabela, filtros: Object.fromEntries([...q].filter(([n]) => !['select', 'order', 'offset', 'limit'].includes(n))), de: Number(q.get('offset') ?? 0) });
    const achadas = (dados[tabela] ?? []).filter((l) => Object.entries(pedidos.at(-1).filtros).every(([n, f]) => passa(l[n], f)));
    const de = pedidos.at(-1).de, fatia = achadas.slice(de, q.has('limit') ? de + Number(q.get('limit')) : undefined);
    if (!new Headers(opcoes.headers).get('accept')?.includes('vnd.pgrst.object')) return json(fatia);
    return fatia.length === 1 ? json(fatia[0]) : json({ code: 'PGRST116', message: 'no rows' }, 406);
  };
}

// O que a pessoa tem além do papel (`mais`) só entra quando há.
const resumo = (r) => r.pessoas.map((p) => [NOMES[p.id].split(' ')[1], p.alcance, p.papel, p.detalhe, p.onde, ...(p.mais ? [p.mais] : [])]);
const recusa = (f) => f().then(() => 'passou', (e) => `${e.status} ${e.message}`);

async function conferir(confere, pedidos, dados) {
  const igual = (nome, veio, esperado) => confere(nome, isDeepStrictEqual(veio, esperado), veio);
  const ADMIN = ['Admin', 'admin', 'gestor', 'Acessa tudo', ''], BRUNO_GESTOR = ['Bruno', 'total', 'gestor', 'Papel individual', 'na organização Empresa Exemplo'];
  const doGrupo = (n) => [n, 'total', 'editor', 'Grupo Compras', 'na área Compras'];

  const lista = await documentos();
  const porId = Object.fromEntries(lista.map((d) => [d.id, d]));
  confere('documentos: os quatro tipos, sem o arquivado e sem o POP de processo arquivado', lista.length === 15 && [P_ARQ, Q_ARQ, Q_DO_ARQ].every((i) => !porId[i]) && ['organizacao', 'area', 'processo', 'pop'].every((t) => lista.some((d) => d.tipo === t)), lista.map((d) => d.nome));
  igual('documentos: o caminho, o código e a identificação', [porId[O1], porId[A1], porId[P1], porId[Q1]], [
    { tipo: 'organizacao', id: O1, nome: 'Empresa Exemplo', caminho: '', codigo: null, identificacao: null }, { tipo: 'area', id: A1, nome: 'Compras', caminho: 'Empresa Exemplo', codigo: null, identificacao: null },
    { tipo: 'processo', id: P1, nome: 'Compra de materiais', caminho: 'Empresa Exemplo › Compras', codigo: 'PR-1', identificacao: null }, { tipo: 'pop', id: Q1, nome: 'Abrir pedido de compra', caminho: 'Empresa Exemplo › Compras › Compra de materiais', codigo: 'PO-1', identificacao: 'IDENT-001' },
  ]);

  const doPop = await quemAcessa('pop', Q1);
  igual('POP: o documento', doPop.recurso, { tipo: 'pop', id: Q1, nome: 'Abrir pedido de compra', caminho: 'Empresa Exemplo › Compras › Compra de materiais', restrito: false });
  igual('POP: quem acessa, com o papel e de onde vem, do maior para o menor', resumo(doPop), [ADMIN, BRUNO_GESTOR, doGrupo('Ana'), doGrupo('Diego'), ['Elisa', 'total', 'editor', 'Responsável pela criação', 'neste POP'],
    ['Carla', 'total', 'leitor', 'Papel individual', 'no processo Compra de materiais'], ['Gabi', 'total', 'leitor', 'Valida o POP', 'neste POP']]);
  confere('POP: quem edita', doPop.pessoas.filter((p) => p.edita).map((p) => NOMES[p.id].split(' ')[1]).join() === 'Admin,Bruno,Ana,Diego,Elisa' && doPop.pessoas.every((p) => p.email.endsWith('@exemplo.com')));
  igual('POP de processo restrito: só a lista dele', resumo(await quemAcessa('pop', Q3)), [ADMIN, ['Diego', 'total', 'colaborador', 'Papel individual', 'no processo Cotação']]);
  igual('área restrita: só administradores', resumo(await quemAcessa('area', A2)), [ADMIN]);
  igual('processo: quem só tem um POP dele ou confirma as regras entra no fim, como parte', resumo(await quemAcessa('processo', P1)), [ADMIN, BRUNO_GESTOR, doGrupo('Ana'), doGrupo('Diego'), ['Carla', 'total', 'leitor', 'Papel individual', 'neste processo'],
    ['Elisa', 'parte', null, 'Editor em 1 POP', ''], ['Fabio', 'parte', null, 'Confirma as regras', 'neste processo'], ['Gabi', 'parte', null, 'Leitor em 1 POP', '']]);
  igual('área: as partes, sem contar duas vezes', resumo(await quemAcessa('area', A1)), [ADMIN, BRUNO_GESTOR, ['Ana', 'total', 'editor', 'Grupo Compras', 'nesta área'], ['Diego', 'total', 'editor', 'Grupo Compras', 'nesta área'],
    ['Carla', 'parte', null, 'Leitor em 1 processo', ''], ['Elisa', 'parte', null, 'Editor em 1 POP', ''], ['Fabio', 'parte', null, 'Confirma as regras em 1 processo', ''], ['Gabi', 'parte', null, 'Leitor em 1 POP', '']]);
  igual('organização: quem tem a área inteira conta como uma área', resumo(await quemAcessa('organizacao', O1)), [ADMIN, ['Bruno', 'total', 'gestor', 'Papel individual', 'nesta organização'],
    ['Ana', 'parte', null, 'Editor em 1 área', ''], ['Carla', 'parte', null, 'Leitor em 1 processo', ''], ['Diego', 'parte', null, 'Editor em 1 área', ''], ['Elisa', 'parte', null, 'Editor em 1 POP', ''], ['Fabio', 'parte', null, 'Confirma as regras em 1 processo', ''], ['Gabi', 'parte', null, 'Leitor em 1 POP', '']]);
  igual('POP sem processo: é achado, sem caminho, e mostra quem cuida dele', [porId[Q_SOLTO], resumo(await quemAcessa('pop', Q_SOLTO))], [{ tipo: 'pop', id: Q_SOLTO, nome: 'POP sem processo', caminho: '', codigo: 'PO-7', identificacao: 'IDENT-007' }, [ADMIN, ['Carla', 'total', 'editor', 'Responsável pela criação', 'neste POP']]]);
  const padrao = (n) => [n, 'total', 'leitor_biblioteca', 'Acesso padrão', 'na organização Outra Empresa'];
  igual('acesso padrão e dois grupos com o mesmo papel', resumo(await quemAcessa('pop', Q5)), [ADMIN, ['Ana', 'total', 'leitor', 'Grupos Compras e Leitores', 'na área Vendas'], ['Diego', 'total', 'leitor', 'Grupo Compras', 'na área Vendas'],
    ...['Bruno', 'Carla', 'Elisa', 'Fabio', 'Gabi'].map(padrao)]);
  confere('a conversa com a Maia não é lida nem conta', !pedidos.some((p) => p.tabela === 'entrevistas') && !(await quemAcessa('processo', P3)).pessoas.some((p) => p.id === FABIO));
  igual('arquivado e inexistente: não encontrado', [await recusa(() => quemAcessa('pop', Q_ARQ)), await recusa(() => quemAcessa('pop', Q_DO_ARQ)), await recusa(() => quemAcessa('processo', P_ARQ)), await recusa(() => quemAcessa('area', id(2, 99)))],
    ['404 POP não encontrado', '404 POP não encontrado', '404 Processo não encontrado', '404 Área não encontrada']);
  // Fora a sondagem que só pergunta se a tabela de acessos existe (acessosAtivos), sem ler linha de ninguém.
  const semCliente = pedidos.filter((p) => p.filtros.tenant_id !== `eq.${TENANT_PADRAO}`);
  confere('toda consulta filtra o cliente', pedidos.length > 10 && semCliente.every((p) => p.tabela === 'acessos' && !Object.keys(p.filtros).length) && semCliente.length <= 1, semCliente);

  // Cada linha contra o acesso que o servidor aplica àquela pessoa, lida sozinha.
  const errados = [];
  for (const [tipo, alvo] of [['pop', Q1], ['pop', Q3], ['pop', Q5], ['processo', P1], ['processo', P2], ['area', A1], ['area', A2], ['organizacao', O1], ['organizacao', O2]]) {
    const r = await quemAcessa(tipo, alvo), linhas = new Map(r.pessoas.map((p) => [p.id, p]));
    for (const p of dados.pessoas) {
      esquecerAcessos();
      const a = await acessoDe(p), l = linhas.get(p.id), papel = a.papel(tipo, alvo);
      const certo = l ? l.papel === papel && l.edita === a.pode(tipo, alvo, 'editar') && (l.alcance === 'parte') === !papel : !papel;
      if (!certo) errados.push([tipo, alvo.slice(-1), p.nome, l?.papel, papel]);
    }
  }
  confere('cada linha bate com o acesso da pessoa lida sozinha', errados.length === 0, errados);

  // Ler o acesso de todo mundo não pode custar uma consulta por pessoa.
  pedidos.length = 0; esquecerAcessos();
  await quemAcessa('organizacao', O1);
  confere('poucas idas ao banco, sem uma por pessoa', pedidos.length <= 12 && !pedidos.some((p) => p.filtros.pessoa_id || p.filtros.id), pedidos.map((p) => p.tabela));

  const { GET: rotaDeQuem } = await import('../../app/api/acessos/quem/route.ts'), { GET: rotaDosDocumentos } = await import('../../app/api/acessos/documentos/route.ts');
  const chamar = async (q) => { const r = await rotaDeQuem(new Request(`https://x.test/api/acessos/quem${q}`)); return [r.status, await r.json()]; };
  const [status, corpo] = await chamar(`?recurso=pop&id=${Q1}`), daLista = await rotaDosDocumentos(new Request('https://x.test/api/acessos/documentos'));
  confere('rotas: respondem o mesmo que as funções', status === 200 && isDeepStrictEqual(corpo, JSON.parse(JSON.stringify(doPop))) && daLista.status === 200 && (await daLista.json()).length === 15);
  igual('rota: pedido errado é 400 e documento que não existe é 404', [(await chamar('?recurso=gravacao&id=' + Q1))[0], (await chamar('?recurso=pop&id=nao-e-um-id'))[0], (await chamar(''))[0], await chamar(`?recurso=pop&id=${id(4, 77)}`)], [400, 400, 400, [404, { erro: 'POP não encontrado' }]]);
  confere('rotas: só administradores', regraDe('/api/acessos/quem', 'GET').regra === 'admin' && regraDe('/api/acessos/documentos', 'GET').regra === 'admin' && regraDe('/api/acessos/quem', 'PUT').regra === undefined);
}

/** A Visão geral: pessoas por áreas de uma organização, e o detalhe de uma casa. */
async function conferirVisao(confere, pedidos) {
  const igual = (nome, veio, esperado) => confere(nome, isDeepStrictEqual(veio, esperado), veio);
  const casas = (v) => Object.fromEntries(v.pessoas.map((p) => [NOMES[p.id].split(' ')[1], p.casas]));
  pedidos.length = 0; esquecerAcessos();
  const v = await visaoGeral(O1);
  confere('visão: lê cada tabela uma vez, sem uma consulta por pessoa', pedidos.length <= 12 && !pedidos.some((p) => p.filtros.pessoa_id || p.filtros.id), pedidos.map((p) => p.tabela));
  igual('visão: organizações e áreas por nome, e a conta de administradores', [v.organizacoes, v.organizacao, v.areas, v.administradores], [[{ id: O1, nome: 'Empresa Exemplo' }, { id: O2, nome: 'Outra Empresa' }], { id: O1, nome: 'Empresa Exemplo' }, [{ id: A1, nome: 'Compras' }, { id: A2, nome: 'Financeiro' }], 1]);
  const umPop = { parte: { processos: 0, pops: 1 } }, umProcesso = { parte: { processos: 1, pops: 0 } };
  igual('visão: o papel na área ou a parte, e nada na área restrita', casas(v), { Ana: { [A1]: { papel: 'editor' } }, Bruno: { [A1]: { papel: 'gestor' } }, Carla: { [A1]: umProcesso }, Diego: { [A1]: { papel: 'editor' } }, Elisa: { [A1]: umPop }, Fabio: { [A1]: umProcesso }, Gabi: { [A1]: umPop } });
  confere('visão: administrador não vem; os outros vêm por nome, com o e-mail', v.pessoas.map((p) => NOMES[p.id]).join() === 'Pessoa Ana,Pessoa Bruno,Pessoa Carla,Pessoa Diego,Pessoa Elisa,Pessoa Fabio,Pessoa Gabi' && v.pessoas.every((p) => p.email.endsWith('@exemplo.com')));
  const v2 = await visaoGeral(O2);
  igual('visão: outra organização, com o acesso padrão', [v2.organizacao.id, v2.areas, casas(v2).Ana, casas(v2).Bruno, casas(v2).Gabi], [O2, [{ id: A3, nome: 'Vendas' }], { [A3]: { papel: 'leitor' } }, { [A3]: { papel: 'leitor_biblioteca' } }, { [A3]: { papel: 'leitor_biblioteca' } }]);
  confere('visão: sem pedido, ou com organização que não existe ou mal escrita, a primeira por nome', (await visaoGeral()).organizacao.id === O1 && (await visaoGeral(id(1, 77))).organizacao.id === O1 && (await visaoGeral('x')).organizacao.id === O1);
  // Cada casa diz o mesmo que a lista de quem acessa aquela área.
  const errados = [];
  for (const visao of [v, v2]) for (const area of visao.areas) {
    const linhas = new Map((await quemAcessa('area', area.id)).pessoas.map((l) => [l.id, l]));
    for (const p of visao.pessoas) {
      const casa = p.casas[area.id], l = linhas.get(p.id);
      const certo = !casa ? !l : 'papel' in casa ? l?.alcance === 'total' && l.papel === casa.papel : l?.alcance === 'parte';
      if (!certo) errados.push([area.nome, NOMES[p.id], casa, l]);
    }
  }
  confere('visão: cada casa bate com quem acessa a área', errados.length === 0, errados);

  igual('casa: só itens de dentro, com o motivo', await detalheDaCasa(ELISA, A1), { pessoa: { id: ELISA, nome: 'Pessoa Elisa' }, area: { id: A1, nome: 'Compras' }, naArea: null, itens: [{ tipo: 'pop', id: Q1, nome: 'Abrir pedido de compra', papel: 'editor', detalhe: 'Responsável pela criação' }] });
  const deDiego = await detalheDaCasa(DIEGO, A1);
  igual('casa: o papel na área, de onde vem, e a exceção de dentro', [deDiego.naArea, deDiego.itens], [{ papel: 'editor', detalhe: 'Grupo Compras', onde: 'nesta área' }, [{ tipo: 'processo', id: P2, nome: 'Cotação', papel: 'colaborador', detalhe: 'Papel individual' }]]);
  igual('casa: quem confirma as regras', (await detalheDaCasa(FABIO, A1)).itens, [{ tipo: 'processo', id: P1, nome: 'Compra de materiais', papel: null, detalhe: 'Confirma as regras' }]);
  igual('casa: papel herdado da organização, sem itens', [(await detalheDaCasa(BRUNO, A1)).naArea, (await detalheDaCasa(BRUNO, A1)).itens, (await detalheDaCasa(ADM, A1)).naArea], [{ papel: 'gestor', detalhe: 'Papel individual', onde: 'na organização Empresa Exemplo' }, [], { papel: 'gestor', detalhe: 'Acessa tudo', onde: '' }]);
  igual('casa: sem acesso, vazia; pessoa ou área que não existe, 404', [await detalheDaCasa(BRUNO, A2).then((d) => [d.naArea, d.itens]), await recusa(() => detalheDaCasa(id(5, 77), A1)), await recusa(() => detalheDaCasa(ANA, id(2, 77)))], [[null, []], '404 Pessoa não encontrada', '404 Área não encontrada']);

  const { GET: rotaDaVisao } = await import('../../app/api/acessos/visao/route.ts'), { GET: rotaDaCasa } = await import('../../app/api/acessos/visao/casa/route.ts');
  const chamar = async (rota, q) => { const r = await rota(new Request(`https://x.test/api/acessos/visao${q}`)); return [r.status, await r.json()]; };
  const [s1, c1] = await chamar(rotaDaVisao, `?org=${O2}`), [s2, c2] = await chamar(rotaDaCasa, `/casa?pessoa=${DIEGO}&area=${A1}`);
  confere('rotas da visão: respondem o mesmo que as funções', s1 === 200 && isDeepStrictEqual(c1, JSON.parse(JSON.stringify(v2))) && s2 === 200 && isDeepStrictEqual(c2, JSON.parse(JSON.stringify(deDiego))));
  igual('rota da casa: pedido errado é 400, e o que não existe é 404', [(await chamar(rotaDaCasa, '/casa?pessoa=x&area=y'))[0], (await chamar(rotaDaCasa, `/casa?pessoa=${DIEGO}`))[0], (await chamar(rotaDaCasa, `/casa?pessoa=${DIEGO}&area=${id(2, 77)}`))[0]], [400, 400, 404]);
  confere('rotas da visão: só administradores', regraDe('/api/acessos/visao', 'GET').regra === 'admin' && regraDe('/api/acessos/visao/casa', 'GET').regra === 'admin');
}

const PESO = ['leitor_biblioteca', 'leitor', 'colaborador', 'editor', 'gestor'];
/** O "+N" de cada casa com papel é o número de itens do detalhe que têm um papel maior que o da área ou a confirmação das regras. */
async function conferirOMais(confere, nome) {
  const errados = [];
  for (const org of [O1, O2]) { const v = await visaoGeral(org); for (const area of v.areas) for (const p of v.pessoas) {
    const casa = p.casas[area.id]; if (!casa || !('papel' in casa)) continue;
    const d = await detalheDaCasa(p.id, area.id), explicam = d.itens.filter((i) => PESO.indexOf(i.papel) > PESO.indexOf(casa.papel) || i.detalhe.includes('Confirma as regras')).length;
    if (explicam !== (casa.mais ?? 0) || d.naArea?.papel !== casa.papel) errados.push([NOMES[p.id], area.nome, casa, d.itens]);
  } }
  confere(`${nome}: todo "+N" da casa tem N itens no detalhe que o explicam`, errados.length === 0, errados);
}

/** Com o acesso padrão na organização, todo mundo tem papel em tudo: a linha diz também o que a pessoa tem de maior dentro. */
async function conferirComPadrao(confere) {
  const igual = (nome, veio, esperado) => confere(nome, isDeepStrictEqual(veio, esperado), veio);
  const ADMIN = ['Admin', 'admin', 'gestor', 'Acessa tudo', ''], padrao = (n, onde, mais) => [n, 'total', 'leitor_biblioteca', 'Acesso padrão', onde, ...(mais ? [mais] : [])];
  igual('com padrão, organização: quem tem mais dentro aparece com o que tem', resumo(await quemAcessa('organizacao', O1)), [ADMIN, ['Bruno', 'total', 'gestor', 'Papel individual', 'nesta organização'],
    padrao('Ana', 'nesta organização', 'Editor em 1 área'), padrao('Carla', 'nesta organização', 'Leitor em 1 processo'), padrao('Diego', 'nesta organização', 'Editor em 1 área'), padrao('Elisa', 'nesta organização', 'Editor em 1 POP'), padrao('Fabio', 'nesta organização', 'Confirma as regras em 1 processo'), padrao('Gabi', 'nesta organização', 'Leitor em 1 POP')]);
  const doProcesso = resumo(await quemAcessa('processo', P1)), na = 'na organização Empresa Exemplo';
  igual('com padrão, processo: o POP de quem cuida dele e quem confirma as regras', doProcesso.slice(5), [padrao('Elisa', na, 'Editor em 1 POP'), padrao('Fabio', na, 'Confirma as regras'), padrao('Gabi', na, 'Leitor em 1 POP')]);
  igual('com padrão: quem já tem o papel maior no lugar não repete nada', doProcesso.slice(1, 5), [['Bruno', 'total', 'gestor', 'Papel individual', na], ['Ana', 'total', 'editor', 'Grupo Compras', 'na área Compras'], ['Diego', 'total', 'editor', 'Grupo Compras', 'na área Compras'], ['Carla', 'total', 'leitor', 'Papel individual', 'neste processo']]);
  igual('com padrão: o restrito continua fechado', [resumo(await quemAcessa('area', A2)), resumo(await quemAcessa('processo', P2))], [[ADMIN], [ADMIN, ['Diego', 'total', 'colaborador', 'Papel individual', 'neste processo']]]);
  const casas = Object.fromEntries((await visaoGeral(O1)).pessoas.map((p) => [NOMES[p.id].split(' ')[1], p.casas[A1]])), biblioteca = { papel: 'leitor_biblioteca', mais: 1 };
  igual('com padrão, visão: a casa marca quem tem mais dentro da área', casas, { Ana: { papel: 'editor' }, Bruno: { papel: 'gestor' }, Carla: biblioteca, Diego: { papel: 'editor' }, Elisa: biblioteca, Fabio: biblioteca, Gabi: biblioteca });
  const deFabio = await detalheDaCasa(FABIO, A1);
  igual('com padrão, casa: o detalhe mostra a confirmação das regras que o "+1" promete', [deFabio.naArea, deFabio.itens], [{ papel: 'leitor_biblioteca', detalhe: 'Acesso padrão', onde: 'na organização Empresa Exemplo' }, [{ tipo: 'processo', id: P1, nome: 'Compra de materiais', papel: null, detalhe: 'Confirma as regras' }]]);
  await conferirOMais(confere, 'com padrão');
}

/** Papel dado no processo e também a confirmação das regras dele: o detalhe diz os dois, e a casa conta um item só. */
async function conferirPapelEConfirmacao(confere) {
  const igual = (nome, veio, esperado) => confere(nome, isDeepStrictEqual(veio, esperado), veio);
  igual('papel no processo e confirma as regras: um item, com os dois motivos', [(await visaoGeral(O1)).pessoas.find((p) => p.id === CARLA).casas[A1], (await detalheDaCasa(CARLA, A1)).itens],
    [{ papel: 'leitor_biblioteca', mais: 1 }, [{ tipo: 'processo', id: P1, nome: 'Compra de materiais', papel: 'leitor', detalhe: 'Papel individual · Confirma as regras' }]]);
  await conferirOMais(confere, 'papel e confirmação');
}

/** Quem confirma as regras e também cuida de um POP do processo: as duas coisas aparecem. */
async function conferirConfirmadorComPop(confere) {
  const igual = (nome, veio, esperado) => confere(nome, isDeepStrictEqual(veio, esperado), veio);
  const de = (r) => resumo(r).find((l) => l[0] === 'Fabio');
  igual('confirma as regras e cuida de um POP: no processo, na área e na organização', [de(await quemAcessa('processo', P1)), de(await quemAcessa('area', A1)), de(await quemAcessa('organizacao', O1))],
    [['Fabio', 'parte', null, 'Confirma as regras', 'neste processo', 'Editor em 1 POP'], ['Fabio', 'parte', null, 'Editor em 1 POP, Confirma as regras em 1 processo', ''], ['Fabio', 'parte', null, 'Editor em 1 POP, Confirma as regras em 1 processo', '']]);
  igual('confirma as regras e cuida de um POP: a casa conta os dois, e o detalhe mostra os dois', [(await visaoGeral(O1)).pessoas.find((p) => p.id === FABIO).casas[A1], (await detalheDaCasa(FABIO, A1)).itens.map((i) => [i.tipo, i.papel, i.detalhe])],
    [{ parte: { processos: 1, pops: 1 } }, [['processo', null, 'Confirma as regras'], ['pop', 'editor', 'Responsável pela criação']]]);
}

export default async function (confere) {
  // Sem o segredo do login, a rota roda no modo aberto do desenvolvimento.
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INC_AUTH_SECRET: '', INCFLOW_ACESSOS: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch, pedidos = [], dados = banco();
  try {
    Object.assign(process.env, variaveis);
    globalThis.fetch = bancoDeMentira(dados, pedidos); esquecerAcessos();
    await conferir(confere, pedidos, dados);
    await conferirVisao(confere, pedidos);
    await conferirOMais(confere, 'sem padrão');
    const outro = (mudar) => { const d = banco(); mudar(d); globalThis.fetch = bancoDeMentira(d); esquecerAcessos(); };
    outro((d) => d.acessos.push(acesso(9, 'organizacao', O1, { grupo_id: G_PADRAO }, 'leitor_biblioteca')));
    await conferirComPadrao(confere);
    outro((d) => { d.acessos.push(acesso(9, 'organizacao', O1, { grupo_id: G_PADRAO }, 'leitor_biblioteca')); d.processos.find((x) => x.id === P1).confirmador_regras_id = CARLA; });
    await conferirPapelEConfirmacao(confere);
    outro((d) => { d.pops.find((q) => q.id === Q2).responsavel_id = FABIO; });
    await conferirConfirmadorComPop(confere);
    await conferirOMais(confere, 'confirmador com POP');
    // Sem organizações cadastradas, a visão vem vazia, sem quebrar.
    globalThis.fetch = bancoDeMentira({ ...banco(), organizacoes: [], areas: [], processos: [], pops: [], acessos: [] }); esquecerAcessos();
    const vazia = await visaoGeral();
    confere('visão: sem organizações, tudo vazio', isDeepStrictEqual([vazia.organizacoes, vazia.organizacao, vazia.areas, vazia.pessoas], [[], null, [], []]), vazia);
  } finally {
    globalThis.fetch = rede;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
    esquecerAcessos(); // o que ficou guardado é do banco de mentira
  }
}
