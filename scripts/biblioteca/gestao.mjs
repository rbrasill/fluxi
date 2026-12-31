// Dar o papel Leitor da biblioteca (lib/server/gestao-de-acessos.ts) e o acesso padrão da organização nova
// (lib/server/organizacoes.ts), antes e depois da migração 0050, com um banco de mentira que também recebe escritas. E o
// papel gravado que o código não conhece (lib/server/acesso.ts).
import { acessoDe, esquecerAcessos } from '../../lib/server/acesso.ts';
import { DefinirSchema, definir } from '../../lib/server/gestao-de-acessos.ts';
import { criar } from '../../lib/server/organizacoes.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';

const O1 = '10000000-0000-4000-8000-000000000001';
const A1 = '20000000-0000-4000-8000-000000000001', P1 = '30000000-0000-4000-8000-000000000001', P2 = '30000000-0000-4000-8000-000000000002';
const Q1 = '40000000-0000-4000-8000-000000000001';
const EU = '50000000-0000-4000-8000-000000000001';
const G_PADRAO = '80000000-0000-4000-8000-000000000001', G_DELA = '80000000-0000-4000-8000-000000000002', G_OUTRO = '80000000-0000-4000-8000-000000000003';

const RECUSA_DO_PAPEL = { code: '23514', message: 'new row for relation "acessos" violates check constraint "acessos_papel_check"' };
const SEM_A_TABELA = { code: 'PGRST205', message: "Could not find the table 'public.grupos' in the schema cache" };
const SEM_A_COLUNA = { code: '42703', message: 'column acessos.x does not exist' };
const OUTRO_ERRO = { code: 'XX000', message: 'falha de teste' };
const FALTA_A_MIGRACAO = '409 O papel Leitor da biblioteca ainda não está disponível. Falta aplicar a migração 0050.';

// --- O banco de mentira ---

const tabelas = () => {
  const doCliente = (l) => ({ ...l, tenant_id: TENANT_PADRAO });
  return {
    organizacoes: [doCliente({ id: O1, nome: 'Empresa de teste' })],
    pessoas: [doCliente({ id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' })],
    grupos: [doCliente({ id: G_PADRAO, nome: 'Todas as pessoas', padrao: true })],
    grupo_pessoas: [],
    acessos: [],
  };
};

/** Só os filtros que este teste usa; outro tipo é erro. */
function passa(valor, filtro) {
  if (filtro.startsWith('eq.')) return String(valor) === filtro.slice(3);
  if (filtro.startsWith('in.(')) return filtro.slice(4, -1).replaceAll('"', '').split(',').includes(String(valor));
  throw new Error(`filtro que o banco de mentira não conhece: ${filtro}`);
}

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

/** `erros` ("GET grupos" → corpo do erro) diz o que o banco recusa; cada escrita tentada fica em `escritas`. */
function bancoDeMentira(banco, erros, escritas) {
  let criadas = 0;
  return async (alvo, opcoes = {}) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo);
    if (url.host !== 'banco.test') throw new Error(`pedido fora do banco de mentira: ${url.host}`);
    const tabela = url.pathname.split('/').pop(), metodo = opcoes.method ?? 'GET';
    const corpo = opcoes.body ? JSON.parse(opcoes.body) : undefined;
    const filtros = [...url.searchParams].filter(([nome]) => !['select', 'order', 'offset', 'limit', 'columns'].includes(nome));
    if (metodo !== 'GET' && metodo !== 'HEAD') escritas.push({ tabela, metodo, corpo, filtros: Object.fromEntries(filtros) });
    const erro = erros[`${metodo} ${tabela}`];
    if (erro) return json(erro, 400);
    const linhas = banco[tabela] ?? [];
    let achadas = linhas.filter((l) => filtros.every(([nome, filtro]) => passa(l[nome], filtro)));
    if (metodo === 'POST') {
      achadas = [corpo].flat().map((l) => ({ id: `90000000-0000-4000-8000-${String(++criadas).padStart(12, '0')}`, ...l }));
      linhas.push(...achadas);
    } else if (metodo === 'PATCH') achadas.forEach((l) => Object.assign(l, corpo));
    else if (metodo === 'DELETE') banco[tabela] = linhas.filter((l) => !achadas.includes(l));
    const cabecalhos = new Headers(opcoes.headers);
    if (metodo !== 'GET' && !cabecalhos.get('prefer')?.includes('return=representation')) return new Response(null, { status: metodo === 'POST' ? 201 : 204 });
    return json(cabecalhos.get('accept')?.includes('vnd.pgrst.object') ? achadas[0] : achadas, metodo === 'POST' ? 201 : 200);
  };
}

// --- As conferências ---

const recusa = (chamada) => chamada().then(() => 'passou', (e) => `${e.status ?? e.code} ${e.message}`);

async function conferir(confere) {
  const banco = tabelas(), escritas = [], registrados = [], erros = {};
  globalThis.fetch = bancoDeMentira(banco, erros, escritas);
  console.error = (...partes) => registrados.push(partes);

  /** Zera o que foi escrito e registrado, e escolhe o que o banco recusa, para cada conferência provar a chamada dela. */
  const preparar = (recusas = {}) => {
    escritas.length = 0;
    registrados.length = 0;
    for (const chave of Object.keys(erros)) delete erros[chave];
    Object.assign(erros, recusas);
    banco.acessos = [];
  };
  const noAcesso = (papel, metodo = 'POST') => escritas.find((e) => e.tabela === 'acessos' && e.metodo === metodo && e.corpo.papel === papel);
  const doPadrao = (papel) => ({ recurso: 'organizacao', id: O1, titular: { tipo: 'grupo', id: G_PADRAO }, papel });
  /** A criação nunca falha por causa do acesso padrão. */
  const criada = async (nome) => (await criar({ nome }).catch((e) => ({ nome: e.message }))).nome === nome;

  preparar();
  const org = await criar({ nome: 'Empresa Nova' });
  const dado = noAcesso('leitor_biblioteca')?.corpo;
  confere('organização nova: nasce com o acesso padrão Leitor da biblioteca', org.nome === 'Empresa Nova' && dado?.recurso_tipo === 'organizacao' && dado.recurso_id === org.id && dado.grupo_id === G_PADRAO && dado.tenant_id === TENANT_PADRAO, escritas);

  preparar({ 'POST acessos': RECUSA_DO_PAPEL });
  confere('organização nova, antes da migração 0050: criada sem acesso padrão, sem erro', await criada('Outra Empresa') && !!noAcesso('leitor_biblioteca') && !banco.acessos.length && !registrados.length, registrados);
  preparar({ 'GET grupos': SEM_A_TABELA });
  confere('organização nova, sem as tabelas de acesso: criada, sem tentar o acesso', await criada('Empresa sem Tabelas') && !noAcesso('leitor_biblioteca') && !registrados.length, registrados);
  // O mesmo aviso, como o banco dá quando o pedido chega a ele (42P01): também em silêncio.
  preparar({ 'GET grupos': { code: '42P01', message: 'relation "public.grupos" does not exist' } });
  confere('organização nova, sem as tabelas de acesso (42P01): criada, sem tentar o acesso', await criada('Empresa sem Tabelas no Banco') && !noAcesso('leitor_biblioteca') && !registrados.length, registrados);
  preparar();
  const grupos = banco.grupos;
  banco.grupos = [];
  confere('organização nova, sem grupo padrão: criada, sem tentar o acesso', await criada('Empresa sem Grupo') && !noAcesso('leitor_biblioteca') && !registrados.length, registrados);
  banco.grupos = grupos;
  preparar({ 'POST acessos': OUTRO_ERRO });
  confere('organização nova, com outro erro no acesso: criada, e o erro vai para o registro', await criada('Empresa com Falha') && registrados.length === 1 && JSON.stringify(registrados).includes('falha de teste'), registrados);

  preparar({ 'POST acessos': SEM_A_COLUNA });
  confere('organização nova, com uma coluna faltando: criada, e o erro não some', await criada('Empresa sem Coluna') && registrados.length === 1 && JSON.stringify(registrados).includes('42703'), registrados);

  preparar({ 'POST acessos': RECUSA_DO_PAPEL });
  const antes = await recusa(() => definir(doPadrao('leitor_biblioteca'), null));
  confere('antes da migração 0050: dar o papel responde com a mensagem clara', antes === FALTA_A_MIGRACAO && !banco.acessos.length, antes);
  preparar({ 'PATCH acessos': RECUSA_DO_PAPEL });
  banco.acessos = [{ id: 'a1', tenant_id: TENANT_PADRAO, recurso_tipo: 'organizacao', recurso_id: O1, grupo_id: G_PADRAO, pessoa_id: null, papel: 'leitor' }];
  const naTroca = await recusa(() => definir(doPadrao('leitor_biblioteca'), null));
  confere('antes da migração 0050: trocar o papel responde com a mesma mensagem', naTroca === FALTA_A_MIGRACAO && !!noAcesso('leitor_biblioteca', 'PATCH') && banco.acessos[0].papel === 'leitor', naTroca);
  preparar({ 'POST acessos': RECUSA_DO_PAPEL });
  const outroPapel = await recusa(() => definir(doPadrao('leitor'), null));
  confere('recusa do banco a outro papel continua subindo como veio', outroPapel.startsWith('23514 '), outroPapel);
  preparar({ 'POST acessos': OUTRO_ERRO });
  const outroErro = await recusa(() => definir(doPadrao('leitor_biblioteca'), null));
  confere('outro erro do banco continua subindo como veio', outroErro === 'XX000 falha de teste', outroErro);

  preparar();
  const depois = await definir(doPadrao('leitor_biblioteca'), null).catch((e) => e.message);
  confere('acesso padrão: aceita Leitor da biblioteca', depois.padrao?.papel === 'leitor_biblioteca' && noAcesso('leitor_biblioteca')?.corpo.recurso_id === O1, depois);
  preparar();
  const gestor = await recusa(() => definir(doPadrao('gestor'), null));
  confere('acesso padrão: recusa Gestor, sem gravar', gestor === '409 O acesso padrão só pode ser Leitor da biblioteca, Leitor ou Editor.' && !escritas.length, gestor);
  const paraPessoa = (papel) => DefinirSchema.safeParse({ recurso: 'pop', id: Q1, titular: { tipo: 'pessoa', id: EU }, papel }).success;
  confere('papel dado a uma pessoa: Leitor da biblioteca é aceito, e um nome qualquer não', paraPessoa('leitor_biblioteca') && !paraPessoa('biblioteca'));

  preparar();
  await criar({ nome: 'Última Empresa' });
  await definir(doPadrao('leitor_biblioteca'), null);
  const gravados = escritas.filter((e) => e.tabela === 'acessos' && e.metodo === 'POST');
  confere('os acessos gravados levam o cliente', gravados.length === 2 && gravados.every((e) => e.corpo.tenant_id === TENANT_PADRAO), gravados);

  preparar();
  banco.acessos = [{ id: 'a1', tenant_id: TENANT_PADRAO, recurso_tipo: 'organizacao', recurso_id: O1, grupo_id: G_PADRAO, pessoa_id: null, papel: 'leitor' }];
  await definir(doPadrao('editor'), null);
  await definir(doPadrao(null), null);
  const mudancas = escritas.filter((e) => e.tabela === 'acessos');
  confere('mudar e tirar o acesso: o pedido leva o cliente', mudancas.map((e) => e.metodo).join() === 'PATCH,DELETE' && mudancas.every((e) => e.filtros.tenant_id === `eq.${TENANT_PADRAO}` && e.filtros.id === 'eq.a1') && !banco.acessos.length, mudancas);
}

/** Um papel que uma migração mais nova gravou: a linha é como se não existisse, e o resto do acesso continua valendo. */
async function conferirPapelDesconhecido(confere) {
  const doCliente = (l) => ({ ...l, tenant_id: TENANT_PADRAO });
  const banco = {
    ...tabelas(),
    areas: [doCliente({ id: A1, organizacao_id: O1, restrito: false })],
    processos: [P1, P2].map((id) => doCliente({ id, area_id: A1, restrito: false, confirmador_regras_id: null })),
    pops: [doCliente({ id: Q1, processo_id: P1, restrito: false, responsavel_id: null, validador_id: null, criado_por_id: null })],
    grupo_pessoas: [{ grupo_id: G_DELA, pessoa_id: EU }, { grupo_id: G_OUTRO, pessoa_id: EU }],
  };
  banco.grupos.push(doCliente({ id: G_DELA, nome: 'Grupo de teste', padrao: false }), doCliente({ id: G_OUTRO, nome: 'Outro grupo de teste', padrao: false }));
  const avisos = [];
  console.warn = (...partes) => avisos.push(partes.join(' '));
  globalThis.fetch = bancoDeMentira(banco, {}, []);
  const pessoa = { id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
  const acesso = (dono, tipo, id, papel) => doCliente({ id: `${tipo}-${papel}`, recurso_tipo: tipo, recurso_id: id, pessoa_id: null, grupo_id: null, papel, ...dono });
  /** O que o acesso responde, ou o erro que lançou. */
  const respostas = async (acessos, perguntar) => {
    banco.acessos = acessos; avisos.length = 0; esquecerAcessos();
    try { return perguntar(await acessoDe(pessoa)); } catch (e) { return `lançou: ${e.message}`; }
  };
  const donos = { 'dado à pessoa': { pessoa_id: EU }, 'dado a um grupo dela': { grupo_id: G_DELA }, 'no acesso padrão': { grupo_id: G_PADRAO } };
  for (const [onde, dono] of Object.entries(donos)) for (const papel of ['inventado', 'constructor']) {
    const semAcesso = await respostas([acesso(dono, 'organizacao', O1, papel)], (a) => [a.papel('processo', P1), a.visivel('processo', P1), a.visivel('organizacao', O1), a.consulta('processo', P1), a.pode('processo', P1, 'ver'), a.temAlgum('ver'), a.usaOIncflow()].join());
    confere(`papel desconhecido (${papel}) ${onde}: sem acesso, sem erro e com aviso`, semAcesso === ',false,false,false,false,false,false' && avisos.length === 1 && avisos[0].includes(`1 (${papel})`) && !avisos[0].includes(EU) && !avisos[0].includes(O1), { semAcesso, avisos });
    const comLeitor = await respostas([acesso(dono, 'organizacao', O1, papel), acesso(dono, 'processo', P1, 'leitor')], (a) => [a.papel('processo', P1), a.visivel('processo', P1), a.pode('pop', Q1, 'ver'), a.temAlgum('ver'), a.visivel('processo', P2)].join());
    confere(`papel desconhecido (${papel}) ${onde}: o Leitor do processo continua valendo`, comLeitor === 'leitor,true,true,true,false', comLeitor);
  }
  // O papel desconhecido fecha o lugar: num lugar mais específico, a pessoa não volta a herdar o que vem de cima (o papel
  // novo pode ter vindo para tirar acesso dali, como o Leitor da biblioteca).
  const aPessoa = { pessoa_id: EU }, oGrupo = { grupo_id: G_DELA }, outroGrupo = { grupo_id: G_OUTRO }, oPadrao = { grupo_id: G_PADRAO };
  const noP1 = (a) => [a.papel('processo', P1), a.visivel('processo', P1), a.visivel('pop', Q1), a.pode('pop', Q1, 'editar'), a.papel('processo', P2), a.visivel('organizacao', O1)].join();
  const fechado = ',false,false,false,leitor,true';
  confere('papel desconhecido dado à pessoa no processo, com padrão Leitor na organização: o processo fecha, e o resto segue', await respostas([acesso(oPadrao, 'organizacao', O1, 'leitor'), acesso(aPessoa, 'processo', P1, 'inventado')], noP1) === fechado);
  confere('papel desconhecido de um grupo no processo, com padrão Leitor na organização: o processo fecha', await respostas([acesso(oPadrao, 'organizacao', O1, 'leitor'), acesso(oGrupo, 'processo', P1, 'inventado')], noP1) === fechado);
  confere('papel desconhecido dado à pessoa vence o Editor do grupo no mesmo processo: não edita', await respostas([acesso(oPadrao, 'organizacao', O1, 'leitor'), acesso(oGrupo, 'processo', P1, 'editor'), acesso(aPessoa, 'processo', P1, 'inventado')], noP1) === fechado);
  confere('entre grupos no mesmo lugar, o papel conhecido vale', await respostas([acesso(oGrupo, 'processo', P1, 'inventado'), acesso(outroGrupo, 'processo', P1, 'leitor')], noP1) === 'leitor,true,true,false,,true');
  confere('acesso padrão desconhecido numa área fecha o padrão dali para quem só tem o padrão', await respostas([acesso(oPadrao, 'organizacao', O1, 'leitor'), acesso(oPadrao, 'area', A1, 'inventado')], (a) => [a.papel('organizacao', O1), a.papel('area', A1), a.papel('processo', P1), a.visivel('pop', Q1)].join()) === 'leitor,,,false');
  confere('acesso padrão desconhecido numa área não rebaixa o papel que a pessoa herda de cima', await respostas([acesso(aPessoa, 'organizacao', O1, 'leitor'), acesso(oPadrao, 'area', A1, 'inventado')], noP1) === 'leitor,true,true,false,leitor,true');
  confere('papel desconhecido dado à pessoa na organização vence o Leitor do grupo dali: nada à vista, em lugar nenhum', await respostas([acesso(aPessoa, 'organizacao', O1, 'inventado'), acesso(oGrupo, 'organizacao', O1, 'leitor')], (a) => [a.papel('organizacao', O1), a.visivel('organizacao', O1), a.visivel('processo', P1), a.temAlgum('ver'), a.usaOIncflow(), a.consulta('processo', P1)].join()) === ',false,false,false,false,false');
  await respostas([acesso({ pessoa_id: EU }, 'organizacao', O1, 'leitor')], (a) => a);
  confere('só papéis conhecidos: nenhum aviso', !avisos.length, avisos);
}

export default async function (confere) {
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INCFLOW_ACESSOS: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch, relogio = Date.now, registro = console.error, aviso = console.warn;
  try {
    Object.assign(process.env, variaveis);
    // Uma parte anterior pode ter deixado guardado que o controle de acesso está desligado.
    Date.now = () => relogio() + 120_000;
    esquecerAcessos();
    await conferir(confere);
    await conferirPapelDesconhecido(confere);
  } finally {
    globalThis.fetch = rede; Date.now = relogio; console.error = registro; console.warn = aviso;
    esquecerAcessos(); // o que ficou guardado é do banco de mentira
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
  }
}
