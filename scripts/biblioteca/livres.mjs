// As rotas "livres" do INCFlow (lib/server/guarda.ts) chamadas de verdade, com sessão e banco de mentira: o porteiro deixa
// qualquer pessoa logada passar, e é a própria rota que decide o que cada uma recebe. Também /api/auth/eu.
//
// Todo dado do banco leva a palavra DADOSECRETO, menos o cadastro das três pessoas que chamam:
// - só tem Leitor da biblioteca, pelo acesso padrão: não recebe nada do INCFlow;
// - tem o mesmo e é responsável por um POP: recebe só o que a tarefa dá;
// - tem Leitor na organização: recebe as linhas. É o controle: sem ele, um banco de mentira que não entregasse nada
//   também passaria.
//
// Rota livre nova: ponha em CHAMADAS e diga o que cada pessoa recebe. As da Biblioteca ficam em servidor.mjs.
import { NextRequest } from 'next/server';
import { COOKIE_SESSAO, assinarSessao } from '../../lib/auth/sessao.ts';
import { esquecerAcessos } from '../../lib/server/acesso.ts';
import { REGRAS } from '../../lib/server/guarda.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';
import { proxy } from '../../proxy.ts';

const SEGREDO_DO_LOGIN = 'segredo-de-teste';
const O1 = '10000000-0000-4000-8000-000000000001', O2 = '10000000-0000-4000-8000-000000000002', A1 = '20000000-0000-4000-8000-000000000001', A2 = '20000000-0000-4000-8000-000000000002';
const P1 = '30000000-0000-4000-8000-000000000001', P_ARQUIVADO = '30000000-0000-4000-8000-000000000002';
const Q1 = '40000000-0000-4000-8000-000000000001', Q2 = '40000000-0000-4000-8000-000000000002', Q_ARQUIVADO = '40000000-0000-4000-8000-000000000003';
const SO_CONSULTA = '50000000-0000-4000-8000-000000000001', COM_TAREFA = '50000000-0000-4000-8000-000000000002', LEITOR = '50000000-0000-4000-8000-000000000003', OUTRA = '50000000-0000-4000-8000-000000000004';
const F1 = '60000000-0000-4000-8000-000000000001', G1 = '60000000-0000-4000-8000-000000000002', G2 = '60000000-0000-4000-8000-000000000003', R1 = '60000000-0000-4000-8000-000000000004';
const E_DE_OUTRA = '60000000-0000-4000-8000-000000000005', E_DELA = '60000000-0000-4000-8000-000000000006', E_ARQUIVADA = '60000000-0000-4000-8000-000000000007';
const C1 = '60000000-0000-4000-8000-000000000008', C2 = '60000000-0000-4000-8000-000000000009';
const G_PADRAO = '80000000-0000-4000-8000-000000000001';

// --- O banco de mentira: O1 > A1 > P1 (Q1, da tarefa; Q2) e P_ARQUIVADO; O2 > A2, em que ninguém tem papel ---

const QUANDO = '2026-12-01T12:00:00.000Z';
const comum = { tenant_id: TENANT_PADRAO, criado_em: QUANDO, atualizado_em: QUANDO };
const pessoa = (id, nome, email) => ({ ...comum, id, nome, email, nivel: 'comum', versao_sessao: 0, cargo: '', area_id: null, gestor: '', atividades: '' });
const area = (id, organizacao) => ({ ...comum, id, nome: `DADOSECRETO área ${id.slice(-1)}`, descricao: 'DADOSECRETO descrição da área', organizacao_id: organizacao, restrito: false, organizacao: { id: organizacao, nome: `DADOSECRETO organização ${organizacao.slice(-1)}` }, processos: [{ arquivado_em: null, count: 1 }] });
const naArea = { id: A1, nome: 'DADOSECRETO área 1', organizacao: { id: O1, nome: 'DADOSECRETO organização 1' } };
const processo = (id, arquivado_em) => ({
  ...comum, id, codigo: `PR-DADOSECRETO-${id.slice(-1)}`, nome: `DADOSECRETO processo ${id.slice(-1)}`, descricao: 'DADOSECRETO rascunho', area_id: A1, restrito: false, confirmador_regras_id: null, arquivado_em,
  publicado_em: null, link_publico: 'dadosecreto', link_publico_ativo: false, sem_processo_anterior: true, sem_processo_posterior: true, area: naArea,
  fluxogramas: [{ count: 1 }], gravacoes: [{ count: 2 }], pops: [{ arquivado_em: null }, { arquivado_em: null }],
});
const noProcesso = { id: P1, nome: 'DADOSECRETO processo 1', arquivado_em: null, area: naArea };
const pop = (id, nome, mudancas) => ({
  ...comum, id, codigo: `PO-DADOSECRETO-${id.slice(-1)}`, identificacao: 'DADOSECRETO-001', nome, versao: '0.1.0', status: 'rascunho', autor: 'DADOSECRETO autor', processo_id: P1, restrito: false,
  responsavel_id: null, responsavel_por_id: null, responsavel_em: null, validador_id: null, validado_em: null, validador_em: null, criado_por_id: OUTRA, editado_por_id: null, editado_em: null,
  arquivado_em: null, link_publico: 'dadosecreto', link_publico_ativo: false, publicado_em: null,
  conteudo: { objetivo: 'DADOSECRETO objetivo', procedimentos: [{ nome: 'DADOSECRETO etapa', passos: [{ id: 'passo-1', texto: 'DADOSECRETO passo' }] }] }, processo: noProcesso, ...mudancas,
});
const gravacao = (id, doPop) => ({ ...comum, id, nome: 'DADOSECRETO gravação', status: 'pronta', duracao_ms: 1, processo_id: P1, pop_id: doPop, processo: noProcesso, pop: doPop && { id: doPop, nome: 'DADOSECRETO POP', arquivado_em: null }, marcacoes: [{ count: 0 }] });
const conversa = (id, entrevistado_id, arquivado_em = null) => ({
  ...comum, id, tema: 'DADOSECRETO conversa', status: 'concluida', finalidade: 'mapeamento', turnos: [{ quem: 'maia', texto: 'DADOSECRETO fala' }], metricas: {}, resultado: null, complemento: null, entrevistado_id, convidado_por: null,
  convidado_em: QUANDO, convite_enviado_em: null, iniciada_em: QUANDO, em_ligacao_ate: null, arquivado_em, arquivado_por: null, encerrado_em: QUANDO, processo_id: P1, processo: noProcesso,
});
const comentario = (id, pop_id) => ({ ...comum, id, pop_id, passo_id: 'passo-1', texto: 'DADOSECRETO comentário', ciente_em: null });

const BANCO = {
  pessoas: [pessoa(SO_CONSULTA, 'Pessoa que só consulta', 'consulta@exemplo.com'), pessoa(COM_TAREFA, 'Pessoa com tarefa', 'tarefa@exemplo.com'), pessoa(LEITOR, 'Pessoa leitora', 'leitor@exemplo.com'), pessoa(OUTRA, 'DADOSECRETO outra pessoa', 'outra@exemplo.com')],
  grupos: [{ ...comum, id: G_PADRAO, nome: 'Todas as pessoas', padrao: true }],
  grupo_pessoas: [],
  acessos: [
    { ...comum, id: 'a1', recurso_tipo: 'organizacao', recurso_id: O1, grupo_id: G_PADRAO, pessoa_id: null, papel: 'leitor_biblioteca' },
    { ...comum, id: 'a2', recurso_tipo: 'organizacao', recurso_id: O1, grupo_id: null, pessoa_id: LEITOR, papel: 'leitor' },
  ],
  // Duas organizações com áreas: com uma só, o perfil mostra o nome dela a qualquer pessoa logada.
  organizacoes: [O1, O2].map((id) => ({ ...comum, id, nome: `DADOSECRETO organização ${id.slice(-1)}`, areas: [{ count: 1 }] })),
  areas: [area(A1, O1), area(A2, O2)],
  processos: [processo(P1, null), processo(P_ARQUIVADO, QUANDO)],
  // Quem só consulta criou e alterou por último o Q2, já publicado e com um comentário pendente: sem papel que cria, não é tarefa dela.
  pops: [pop(Q1, 'DADOSECRETO POP da tarefa', { responsavel_id: COM_TAREFA }), pop(Q2, 'DADOSECRETO outro POP', { criado_por_id: SO_CONSULTA, editado_por_id: SO_CONSULTA, editado_em: QUANDO, status: 'publicado', publicado_em: QUANDO }), pop(Q_ARQUIVADO, 'DADOSECRETO POP arquivado', { arquivado_em: QUANDO })],
  fluxogramas: [{ ...comum, id: F1, codigo: 'FL-DADOSECRETO', nome: 'DADOSECRETO fluxograma', origem: 'manual', tipo: 'as_is', processo_id: P1, miniatura: null, link_publico: 'dadosecreto', tem_svg: false, processo: noProcesso }],
  gravacoes: [gravacao(G1, Q1), gravacao(G2, null)],
  entrevistas: [conversa(E_DE_OUTRA, OUTRA), conversa(E_DELA, COM_TAREFA), conversa(E_ARQUIVADA, SO_CONSULTA, QUANDO)],
  regras: [{ ...comum, id: R1, processo_id: P1, situacao: 'sugerida', ajuste: null, texto: 'DADOSECRETO regra', entrevista_id: E_DE_OUTRA, processo: { ...noProcesso, confirmador_regras_id: null } }],
  pop_comentarios: [comentario(C1, Q1), comentario(C2, Q2)],
};

/** Só os filtros que estas rotas usam; outro tipo é erro. */
function passa(linha, nome, filtro) {
  if (nome === 'or') return filtro.slice(1, -1).split(',').some((parte) => { const [, campo, resto] = /^(\w+)\.(.+)$/.exec(parte); return passa(linha, campo, resto); });
  const valor = linha[nome];
  if (filtro === 'is.null') return valor == null;
  if (filtro === 'not.is.null') return valor != null;
  if (filtro.startsWith('eq.')) return String(valor) === filtro.slice(3);
  if (filtro.startsWith('neq.')) return String(valor) !== filtro.slice(4);
  if (filtro.startsWith('in.(')) return filtro.slice(4, -1).replaceAll('"', '').split(',').includes(String(valor));
  throw new Error(`filtro que o banco de mentira não conhece: ${filtro}`);
}

/** Toda escrita é recusada e fica em `escritas`; a leitura de uma tabela em `quebradas` falha. */
function bancoDeMentira(escritas, quebradas, lidas = []) {
  const json = (corpo, status = 200, cabecalhos = {}) => new Response(corpo === null ? null : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...cabecalhos } });
  return async (alvo, opcoes = {}) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo);
    if (url.host !== 'banco.test') throw new Error(`pedido fora do banco de mentira: ${url.host}`);
    const tabela = url.pathname.split('/').pop(), metodo = opcoes.method ?? 'GET';
    if (metodo !== 'GET' && metodo !== 'HEAD') { escritas.push(`${metodo} ${tabela}`); return json({ code: 'XX000', message: 'o banco de mentira não grava' }, 400); }
    lidas.push(tabela);
    if (quebradas.has(tabela)) return json({ code: 'XX000', message: 'falha de teste' }, 400);
    const filtros = [...url.searchParams].filter(([nome]) => !['select', 'order', 'offset', 'limit'].includes(nome));
    const achadas = (BANCO[tabela] ?? []).filter((linha) => filtros.every(([nome, filtro]) => passa(linha, nome, filtro)));
    const contagem = { 'content-range': `0-${Math.max(0, achadas.length - 1)}/${achadas.length}` };
    if (metodo === 'HEAD') return json(null, 200, contagem);
    if (!new Headers(opcoes.headers).get('accept')?.includes('vnd.pgrst.object')) return json(achadas, 200, contagem);
    return achadas.length === 1 ? json(achadas[0]) : json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 406);
  };
}

// --- As chamadas, e o que cada pessoa recebe ---

const ids = (lista) => (Array.isArray(lista) ? lista.map((x) => x.id).sort().join() : `não é uma lista: ${JSON.stringify(lista)}`);
const lista = (...esperados) => ({ status: 200, resumo: ids, valor: [...esperados].sort().join() });
const recusa = (status, erro) => ({ status, resumo: (c) => c.erro, valor: erro });
const igual = (valor) => ({ status: 200, resumo: (c) => JSON.stringify(c), valor: JSON.stringify(valor) });
const meu = (mudancas) => igual({ ativo: true, papel: 'leitor_biblioteca', admin: false, pode: ['consultar'], contexto: false, ...mudancas });
/** Do perfil: de quem é, as áreas para escolher, os processos das conversas dela e a organização. */
const perfil = (id, areas, processos) => ({ status: 200, resumo: (c) => JSON.stringify([c.id, c.areas.map((a) => a.id), c.processos.map((p) => p.processo_id), c.organizacao]), valor: JSON.stringify([id, areas, processos, null]) });
const conexoes = (...processos) => igual({ sem_anterior: processos, sem_posterior: processos });
const NADA = lista();
const SEM_PROCESSO = recusa(404, 'Processo não encontrado'), SEM_POP = recusa(404, 'POP não encontrado'), SEM_ACESSO = recusa(403, 'Você não tem acesso.');
const NAO_EDITA = recusa(403, 'Seu acesso não permite editar.'), NAO_CRIA = recusa(403, 'Seu acesso não permite criar POPs aqui.'), NAO_ORGANIZA = recusa(403, 'Seu acesso não permite criar, mover, arquivar ou excluir.'), NAO_GERE = recusa(403, 'Seu acesso não permite gerenciar acessos.');
const pedirMeu = (recurso, id) => `acessos/meu?recurso=${recurso}&id=${id}`;

/** [método e endereço, corpo, o que recebe quem só consulta, quem também tem a tarefa e o Leitor] */
const CHAMADAS = [
  ['GET organizacoes', null, NADA, lista(O1), lista(O1)],
  ['GET areas', null, NADA, lista(A1), lista(A1)],
  ['GET processos', null, NADA, lista(P1), lista(P1)],
  ['GET processos?arquivados=1', null, NADA, NADA, lista(P_ARQUIVADO)],
  ['GET pops', null, NADA, lista(Q1), lista(Q1, Q2)],
  ['GET pops?arquivados=1', null, NADA, NADA, lista(Q_ARQUIVADO)],
  // O fluxograma é o contexto de quem tem um POP no processo (decisão 179).
  ['GET fluxogramas', null, NADA, lista(F1), lista(F1)],
  ['GET gravacoes', null, NADA, lista(G1), lista(G1, G2)],
  ['GET referencias', null, NADA, lista(Q1), lista(P1, Q1, Q2)],
  ['GET referencias?q=dadosecreto', null, NADA, lista(Q1), lista(P1, Q1, Q2)],
  [`GET processos/${P1}/conexoes`, null, conexoes(), conexoes(), conexoes(P1, P_ARQUIVADO)],
  // Só as conversas da própria pessoa, sem as arquivadas.
  ['GET entrevistas', null, NADA, lista(E_DELA), NADA],
  ['GET tarefas', null, NADA, lista(C1, Q1), NADA],
  ['GET regras/pendentes', null, NADA, NADA, NADA],
  ['GET perfil', null, perfil(SO_CONSULTA, [], []), perfil(COM_TAREFA, [A1], [P1]), perfil(LEITOR, [A1], [])],
  ['PATCH perfil', { area_id: A1 }, recusa(400, 'Área não encontrada.'), null, null],
  [`GET ${pedirMeu('organizacao', O1)}`, null, meu(), meu(), null],
  [`GET ${pedirMeu('area', A1)}`, null, meu(), meu(), null],
  [`GET ${pedirMeu('processo', P1)}`, null, meu({ regras: false }), meu({ contexto: true, regras: false }), null],
  [`GET ${pedirMeu('pop', Q2)}`, null, meu({ mover: false }), meu({ mover: false }), null],
  [`GET ${pedirMeu('fluxograma', F1)}`, null, meu({ regras: false }), meu({ contexto: true, regras: false }), null],
  [`GET ${pedirMeu('gravacao', G2)}`, null, meu({ regras: false }), meu({ contexto: true, regras: false }), null],
  [`GET ${pedirMeu('entrevista', E_DE_OUTRA)}`, null, meu({ regras: false }), meu({ contexto: true, regras: false }), null],
  [`GET acessos?recurso=processo&id=${P1}`, null, SEM_PROCESSO, NAO_GERE, NAO_GERE],
  ['PUT acessos', { recurso: 'processo', id: P1, titular: { tipo: 'pessoa', id: SO_CONSULTA }, papel: 'gestor' }, SEM_PROCESSO, NAO_GERE, NAO_GERE],
  ['PUT acessos/restrito', { recurso: 'processo', id: P1, restrito: true }, SEM_PROCESSO, NAO_GERE, NAO_GERE],
  ['POST areas', { nome: 'Nova', organizacao_id: O1 }, recusa(404, 'Organização não encontrada'), NAO_ORGANIZA, NAO_ORGANIZA],
  ['POST processos', { nome: 'Novo', area_id: A1 }, recusa(404, 'Área não encontrada'), NAO_ORGANIZA, NAO_ORGANIZA],
  ['POST pops', { nome: 'Novo', processo_id: P1 }, SEM_PROCESSO, NAO_CRIA, NAO_CRIA],
  ['POST pops', { nome: 'Novo' }, SEM_PROCESSO, SEM_PROCESSO, SEM_PROCESSO],
  ['POST fluxogramas', { nome: 'Novo', processo_id: P1 }, SEM_PROCESSO, NAO_EDITA, NAO_EDITA],
  ['POST fluxogramas', { nome: 'Novo' }, SEM_PROCESSO, SEM_PROCESSO, SEM_PROCESSO],
  ['POST gravacoes', { nome: 'Nova', pop_id: Q2 }, SEM_POP, SEM_POP, NAO_EDITA],
  // Quem tem um POP próprio edita em algum lugar, e a rota chamaria a IA: aqui, só as recusas.
  ['POST ia/ordem-da-etapa', { passos: [{ texto: 'a', print: false }, { texto: 'b', print: false }] }, SEM_ACESSO, null, SEM_ACESSO],
  ['POST ia/melhorar-texto', { campo: 'passo', texto: 'abc' }, SEM_ACESSO, null, SEM_ACESSO],
  // O texto do perfil é de quem alcança o perfil: quem só consulta não alcança, e não chama a IA por fora da tela.
  ['POST ia/melhorar-texto', { campo: 'atividades', texto: 'abc' }, SEM_ACESSO, null, null],
  ['POST ia/melhorar-texto', { campo: 'atividades', texto: 'abc', pop_id: Q2 }, SEM_ACESSO, SEM_POP, null],
];
/** A rota de um endereço: "processos/<id>/conexoes?x=1" vira "processos/[id]/conexoes". */
const rotaDe = (endereco) => endereco.split('?')[0].replace(P1, '[id]');

async function conferir(confere) {
  const escritas = [], quebradas = new Set(), registrados = [], lidas = [];
  globalThis.fetch = bancoDeMentira(escritas, quebradas, lidas);
  console.error = (...partes) => registrados.push(partes);
  const relogio = Date.now;
  let salto = 0;
  /** Passa a ser outra pessoa logada. O relógio anda: o que o servidor guardou da anterior, ou de outra parte, já venceu. */
  const entrar = async (email) => {
    salto += 120_000;
    Date.now = () => relogio() + salto;
    esquecerAcessos();
    globalThis.__cookies = { [COOKIE_SESSAO]: await assinarSessao(email, 0, SEGREDO_DO_LOGIN, Date.now()) };
  };
  const chamar = async (metodo, endereco, corpo) => {
    const rota = await import(`../../app/api/${rotaDe(endereco)}/route.ts`);
    const pedido = new Request(`https://x.test/api/${endereco}`, { method: metodo, ...(corpo && { body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } }) });
    const r = await rota[metodo](pedido, { params: Promise.resolve({ id: P1 }) });
    return { status: r.status, corpo: await r.json() };
  };

  const pessoas = [['só consulta', 'consulta@exemplo.com'], ['só consulta e tem uma tarefa', 'tarefa@exemplo.com'], ['Leitor', 'leitor@exemplo.com']];
  for (const [n, [quem, email]] of pessoas.entries()) {
    await entrar(email);
    for (const [chamada, corpo, ...esperados] of CHAMADAS) {
      const esperado = esperados[n], [metodo, endereco] = chamada.split(' ');
      if (!esperado) continue;
      let veio;
      try {
        const r = await chamar(metodo, endereco, corpo);
        // Quem só consulta não pode receber nenhuma linha do INCFlow, nem num campo que o resumo não olha.
        veio = n === 0 && /DADOSECRETO/i.test(JSON.stringify(r.corpo)) ? `dado do INCFlow: ${JSON.stringify(r.corpo).slice(0, 200)}` : `${r.status} ${esperado.resumo(r.corpo)}`;
      } catch (e) { veio = `lançou: ${e?.message ?? e}`; }
      confere(`${quem}: ${chamada}${corpo ? ` ${JSON.stringify(corpo)}` : ''}`, veio === `${esperado.status} ${esperado.valor}`, `veio ${veio}; esperado ${esperado.status} ${esperado.valor}`);
    }
  }
  confere('nenhuma chamada grava nem falha por dentro', !escritas.length && !registrados.length, { escritas, registrados });

  const icones = await chamar('GET', 'icones');
  confere('ícones: só o catálogo, sem nada do banco', icones.status === 200 && !/DADOSECRETO/i.test(JSON.stringify(icones.corpo)));

  // Só conta a chamada que diz o que quem só consulta recebe.
  const chamadas = new Set([...CHAMADAS.filter(([, , soConsulta]) => soConsulta).map(([chamada]) => { const [metodo, endereco] = chamada.split(' '); return `${rotaDe(endereco)} ${metodo}`; }), 'icones GET']);
  const livres = Object.entries(REGRAS).flatMap(([rota, metodos]) => Object.entries(metodos).filter(([, regra]) => regra === 'livre').map(([metodo]) => `${rota} ${metodo}`));
  const semChamada = livres.filter((r) => !/^biblioteca[/ ]/.test(r) && !chamadas.has(r));
  confere('toda rota livre do INCFlow é chamada aqui', semChamada.length === 0, semChamada);

  // As páginas do INCFlow, no porteiro: quem só consulta é mandado para a Biblioteca antes de a tela sair do servidor.
  const pagina = async (caminho, cabecalhos = { 'sec-fetch-mode': 'navigate' }) => {
    const r = await proxy(new NextRequest(`https://x.test${caminho}`, { headers: { cookie: `${COOKIE_SESSAO}=${globalThis.__cookies[COOKIE_SESSAO]}`, ...cabecalhos } }));
    return r.headers.get('x-middleware-next') === '1' ? 'abre' : `${r.status} ${r.headers.get('location')?.replace('https://x.test', '')} ${r.headers.get('cache-control')}`;
  };
  const DOCUMENTOS = { '/app/tarefas': '/biblioteca', '/app': '/biblioteca', '/app/inicio': '/biblioteca', '/app/perfil?x=1': '/biblioteca', [`/app/pops/${Q1}/previa`]: `/biblioteca/pop/${Q1}`, [`/app/processos/${P1}`]: `/biblioteca/processo/${P1}`, [`/app/areas/${A1}`]: `/biblioteca/area/${A1}` };
  await entrar('consulta@exemplo.com');
  for (const [de, para] of Object.entries(DOCUMENTOS)) { const veio = await pagina(de); confere(`página ${de}: quem só consulta vai para ${para}, pelo servidor`, veio === `307 ${para} no-store`, veio); }
  confere('página: navegador que não diz o tipo do pedido também é desviado', await pagina('/app/tarefas', { accept: 'text/html,*/*' }) === '307 /biblioteca no-store');
  lidas.length = 0;
  confere('página: a Biblioteca e o pedido feito pela própria tela passam, sem ler o banco', await pagina('/biblioteca') === 'abre' && await pagina('/app/tarefas', { 'sec-fetch-mode': 'cors', accept: '*/*' }) === 'abre' && await pagina('/apps') === 'abre' && !lidas.length, lidas);
  for (const email of ['tarefa@exemplo.com', 'leitor@exemplo.com']) { await entrar(email); const veio = [await pagina('/app/tarefas'), await pagina(`/app/pops/${Q1}`)]; confere(`página: ${email} abre o INCFlow`, veio.join() === 'abre,abre', veio); }
  // Sessão que deixou de valer (nível mudado, saiu, foi removida): a página não abre presa em "Carregando…".
  await entrar('leitor@exemplo.com');
  const valendo = globalThis.__cookies[COOKIE_SESSAO];
  globalThis.__cookies[COOKIE_SESSAO] = await assinarSessao('leitor@exemplo.com', -1, process.env.INC_AUTH_SECRET);
  const caida = [await pagina('/app/laboratorio/demonstracao/prova?x=1'), await pagina('/app/tarefas', { accept: 'text/html,*/*' }), await pagina('/login')];
  confere('página: sessão que não vale mais vai para o login e volta depois', caida.join('|') === '307 /login?next=%2Fapp%2Flaboratorio%2Fdemonstracao%2Fprova%3Fx%3D1 no-store|307 /login?next=%2Fapp%2Ftarefas no-store|abre', caida);
  globalThis.__cookies[COOKIE_SESSAO] = await assinarSessao('removida@exemplo.com', 0, process.env.INC_AUTH_SECRET);
  confere('página: quem saiu do cadastro também vai para o login', await pagina('/app/tarefas') === '307 /login?next=%2Fapp%2Ftarefas no-store');
  globalThis.__cookies[COOKIE_SESSAO] = valendo;
  confere('página: com a sessão valendo, abre', await pagina('/app/tarefas') === 'abre');
  await entrar('consulta@exemplo.com'); registrados.length = 0; quebradas.add('entrevistas');
  const semSaber = await pagina('/app/tarefas');
  confere('página: a conferência que falha não prende a pessoa, e o erro vai para o registro', semSaber === 'abre' && registrados.length === 1, { semSaber, registrados });
  quebradas.clear();

  // Quem está logado, para o desvio e o menu da Biblioteca.
  const euDe = async (email) => { await entrar(email); return chamar('GET', 'auth/eu'); };
  const incflow = async (email) => { const { status, corpo } = await euDe(email); return `${status} ${corpo.enabled} ${corpo.incflow}`; };
  confere('auth/eu: quem só consulta não usa o INCFlow', await incflow('consulta@exemplo.com') === '200 true false');
  confere('auth/eu: quem tem tarefa e o Leitor usam', await incflow('tarefa@exemplo.com') === '200 true true' && await incflow('leitor@exemplo.com') === '200 true true');
  registrados.length = 0;
  quebradas.add('entrevistas');
  const semConferir = await incflow('consulta@exemplo.com');
  confere('auth/eu: sem conseguir ler as conversas, responde que usa, e o erro vai para o registro', semConferir === '200 true true' && registrados.length === 1 && JSON.stringify(registrados).includes('falha de teste'), { semConferir, registrados });
}

export default async function (confere) {
  // Tudo o que esta parte troca volta ao que era no fim.
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INC_AUTH_SECRET: SEGREDO_DO_LOGIN, INCFLOW_ACESSOS: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch, relogio = Date.now, registro = console.error, cookies = globalThis.__cookies;
  try {
    Object.assign(process.env, variaveis);
    await conferir(confere);
  } finally {
    globalThis.fetch = rede; Date.now = relogio; console.error = registro;
    if (cookies === undefined) delete globalThis.__cookies; else globalThis.__cookies = cookies;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
    esquecerAcessos(); // o que ficou guardado é do banco de mentira
  }
}
