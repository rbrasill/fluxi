// De onde vem o acesso de cada pessoa (`Acesso.explicar`, em lib/server/acesso.ts) e a leitura do acesso de todas de uma vez
// (`acessosDeTodos`). A explicação sai da mesma regra que decide: o papel que ela diz é sempre o que `papel` devolve.
import { isDeepStrictEqual } from 'node:util';
import { Acesso, acessoDe, acessosDeTodos, esquecerAcessos } from '../../lib/server/acesso.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';

const O1 = '10000000-0000-4000-8000-000000000001', A1 = '20000000-0000-4000-8000-000000000001', A2 = '20000000-0000-4000-8000-000000000002';
const P1 = '30000000-0000-4000-8000-000000000001', P2 = '30000000-0000-4000-8000-000000000002', P3 = '30000000-0000-4000-8000-000000000003';
const Q1 = '40000000-0000-4000-8000-000000000001', Q2 = '40000000-0000-4000-8000-000000000002', Q3 = '40000000-0000-4000-8000-000000000003';
const EU = '50000000-0000-4000-8000-000000000001', OUTRA = '50000000-0000-4000-8000-000000000002', ADMIN = '50000000-0000-4000-8000-000000000003';
const G1 = '80000000-0000-4000-8000-000000000001', G2 = '80000000-0000-4000-8000-000000000002', G_PADRAO = '80000000-0000-4000-8000-000000000009';
// O1 > A1 > P1 (Q1), P2 restrito (Q2); O1 > A2 restrita > P3 (Q3)
const doPop = (processo_id, m = {}) => ({ processo_id, restrito: false, responsavel: null, validador: null, criador: null, ...m });
const estrutura = (mudar = () => {}) => {
  const e = {
    areas: new Map([[A1, { organizacao_id: O1, restrito: false }], [A2, { organizacao_id: O1, restrito: true }]]),
    processos: new Map([[P1, { area_id: A1, restrito: false, confirmador: null }], [P2, { area_id: A1, restrito: true, confirmador: null }], [P3, { area_id: A2, restrito: false, confirmador: null }]]),
    pops: new Map([[Q1, doPop(P1)], [Q2, doPop(P2)], [Q3, doPop(P3)]]),
    areasDaOrganizacao: new Map([[O1, [A1, A2]]]), processosDaArea: new Map([[A1, [P1, P2]], [A2, [P3]]]), popsDoProcesso: new Map([[P1, [Q1]], [P2, [Q2]], [P3, [Q3]]]), popComoNivel: true,
  };
  mudar(e);
  return e;
};
const pessoa = { id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
const c = (m) => ({ individual: null, grupo: null, padrao: null, ...m });
const com = (concessoes, mudar) => new Acesso(pessoa, true, estrutura(mudar), new Map(concessoes));
const em = (tipo, id) => ({ tipo, id });
const TODOS = [['organizacao', O1], ['area', A1], ['area', A2], ['processo', P1], ['processo', P2], ['processo', P3], ['pop', Q1], ['pop', Q2], ['pop', Q3]];

function conferirCasos(confere) {
  const igual = (nome, veio, esperado) => confere(nome, isDeepStrictEqual(veio, esperado), veio);
  igual('individual na organização: o POP de baixo aponta a organização', com([[`organizacao:${O1}`, c({ individual: 'leitor' })]]).explicar('pop', Q1), { papel: 'leitor', origem: 'individual', onde: em('organizacao', O1), grupos: [] });
  igual('grupo na área e individual no processo: vale o do processo', com([[`area:${A1}`, c({ grupo: 'editor', grupos: [[G1, 'editor']] })], [`processo:${P1}`, c({ individual: 'leitor' })]]).explicar('pop', Q1), { papel: 'leitor', origem: 'individual', onde: em('processo', P1), grupos: [] });
  igual('dois grupos no mesmo lugar: o maior, e só o grupo que o dá', com([[`area:${A1}`, c({ grupo: 'editor', grupos: [[G1, 'leitor'], [G2, 'editor']] })]]).explicar('processo', P1), { papel: 'editor', origem: 'grupo', onde: em('area', A1), grupos: [G2] });
  igual('acesso padrão: diz que é o padrão e onde', com([[`organizacao:${O1}`, c({ padrao: 'leitor_biblioteca' })]]).explicar('pop', Q1), { papel: 'leitor_biblioteca', origem: 'padrao', onde: em('organizacao', O1), grupos: [] });
  const piso = com([[`organizacao:${O1}`, c({ individual: 'gestor', padrao: 'leitor' })], [`area:${A1}`, c({ padrao: 'leitor_biblioteca' })]]);
  igual('o padrão mais específico não rebaixa: a origem é a do papel que venceu', piso.explicar('pop', Q1), { papel: 'gestor', origem: 'individual', onde: em('organizacao', O1), grupos: [] });
  const padraoMaior = com([[`organizacao:${O1}`, c({ grupo: 'leitor', grupos: [[G1, 'leitor']] })], [`area:${A1}`, c({ padrao: 'editor' })]]);
  igual('padrão maior que o papel herdado: vale o padrão, com a origem dele', padraoMaior.explicar('pop', Q1), { papel: 'editor', origem: 'padrao', onde: em('area', A1), grupos: [] });
  // No mesmo lugar: o papel individual vence o padrão, até sendo menor; o do grupo só vence se não for menor.
  const noMesmoLugar = (m) => com([[`area:${A1}`, c({ padrao: 'editor', ...m })]]);
  igual('individual menor que o padrão no mesmo lugar: vale o individual', [noMesmoLugar({ individual: 'leitor' }).explicar('pop', Q1), noMesmoLugar({ individual: 'leitor' }).papel('pop', Q1)], [{ papel: 'leitor', origem: 'individual', onde: em('area', A1), grupos: [] }, 'leitor']);
  igual('grupo menor que o padrão no mesmo lugar: vale o padrão', [noMesmoLugar({ grupo: 'leitor', grupos: [[G1, 'leitor']] }).explicar('pop', Q1), noMesmoLugar({ grupo: 'leitor', grupos: [[G1, 'leitor']] }).papel('pop', Q1)], [{ papel: 'editor', origem: 'padrao', onde: em('area', A1), grupos: [] }, 'editor']);
  igual('grupo igual ao padrão no mesmo lugar: mostra o grupo', noMesmoLugar({ grupo: 'editor', grupos: [[G1, 'editor']] }).explicar('pop', Q1), { papel: 'editor', origem: 'grupo', onde: em('area', A1), grupos: [G1] });
  const daArea = com([[`area:${A1}`, c({ individual: 'editor' })], [`organizacao:${O1}`, c({ individual: 'gestor' })]]);
  confere('processo restrito e área restrita cortam a herança', daArea.explicar('processo', P2) === null && daArea.explicar('pop', Q2) === null && daArea.explicar('area', A2) === null && daArea.explicar('pop', Q3) === null && daArea.explicar('pop', Q1)?.papel === 'editor');
  igual('na lista do restrito: vale o papel dali', com([[`processo:${P2}`, c({ individual: 'leitor' })]]).explicar('pop', Q2), { papel: 'leitor', origem: 'individual', onde: em('processo', P2), grupos: [] });

  const doPopDela = { papel: 'editor', origem: 'atribuicao', onde: em('pop', Q1), grupos: [] };
  igual('responsável pelo POP, sem outro papel', com([], (e) => { e.pops.get(Q1).responsavel = EU; }).explicar('pop', Q1), { ...doPopDela, motivo: 'responsavel' });
  igual('quem valida o POP', com([], (e) => { e.pops.get(Q1).validador = EU; }).explicar('pop', Q1), { ...doPopDela, papel: 'leitor', motivo: 'validador' });
  igual('quem criou o POP e é Colaborador ali', com([[`area:${A1}`, c({ individual: 'colaborador' })]], (e) => { e.pops.get(Q1).criador = EU; }).explicar('pop', Q1), { ...doPopDela, motivo: 'criador' });
  confere('quem criou o POP e só é Leitor: fica Leitor, pelo papel', com([[`area:${A1}`, c({ individual: 'leitor' })]], (e) => { e.pops.get(Q1).criador = EU; }).explicar('pop', Q1)?.origem === 'individual');
  igual('Editor pelo grupo e também responsável: mostra o papel dado', com([[`area:${A1}`, c({ grupo: 'editor', grupos: [[G1, 'editor']] })]], (e) => { e.pops.get(Q1).responsavel = EU; }).explicar('pop', Q1), { papel: 'editor', origem: 'grupo', onde: em('area', A1), grupos: [G1] });
  igual('Leitor pelo padrão e responsável: vale a tarefa, que dá mais', com([[`organizacao:${O1}`, c({ padrao: 'leitor' })]], (e) => { e.pops.get(Q1).responsavel = EU; }).explicar('pop', Q1), { ...doPopDela, motivo: 'responsavel' });
  const confirma = com([], (e) => { e.processos.get(P1).confirmador = EU; });
  igual('quem confirma as regras, sem papel: só no processo, e sem papel', [confirma.explicar('processo', P1), confirma.explicar('pop', Q1), confirma.explicar('area', A1)], [{ papel: null, origem: 'atribuicao', onde: em('processo', P1), grupos: [], motivo: 'confirmador' }, null, null]);
  confere('quem confirma e também tem papel: mostra o papel', com([[`area:${A1}`, c({ individual: 'leitor' })]], (e) => { e.processos.get(P1).confirmador = EU; }).explicar('processo', P1)?.origem === 'individual');
  const desconhecido = com([[`organizacao:${O1}`, c({ individual: 'leitor' })], [`area:${A1}`, c({ barrado: { individual: true } })]]);
  confere('papel que o código não conhece: fecha o lugar, sem herdar', desconhecido.explicar('pop', Q1) === null && desconhecido.papel('pop', Q1) === null && desconhecido.explicar('organizacao', O1)?.papel === 'leitor');
  igual('administrador', new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null).explicar('pop', Q1), { papel: 'gestor', origem: 'admin', onde: null, grupos: [] });
  confere('sem acesso, sem id e modo antigo: nada', com([]).explicar('pop', Q1) === null && com([]).explicar('pop', null) === null && new Acesso(pessoa, false, null, null).explicar('pop', Q1) === null);
}

/** Situações sorteadas, sempre as mesmas (semente fixa): a explicação nunca diz um papel diferente do que vale. */
function conferirSorteadas(confere) {
  let s = 20261229;
  const sorte = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s % n; };
  const PAPEIS = ['gestor', 'editor', 'colaborador', 'leitor', 'leitor_biblioteca'], um = (l) => l[sorte(l.length)], talvez = (em, v) => (sorte(em) === 0 ? v : null);
  const ACIMA = { pop: 'processo', processo: 'area', area: 'organizacao' };
  const diferentes = [], malFormadas = [];
  let comPapel = 0, porOrigem = {};
  for (let n = 0; n < 2000; n++) {
    const quem = um([EU, OUTRA]);
    const e = estrutura((x) => {
      for (const a of x.areas.values()) a.restrito = sorte(5) === 0;
      for (const p of x.processos.values()) { p.restrito = sorte(5) === 0; p.confirmador = talvez(6, um([EU, OUTRA])); }
      for (const o of x.pops.values()) { o.restrito = sorte(6) === 0; o.responsavel = talvez(6, um([EU, OUTRA])); o.validador = talvez(6, um([EU, OUTRA])); o.criador = talvez(4, um([EU, OUTRA])); }
    });
    const concessoes = new Map();
    for (const [tipo, id] of TODOS) {
      if (sorte(3)) continue;
      const doGrupo = talvez(3, um(PAPEIS)), outro = doGrupo && talvez(2, um(PAPEIS)), barrado = sorte(12) === 0 ? { [um(['individual', 'grupo', 'padrao'])]: true } : undefined;
      const grupo = !doGrupo ? null : !outro ? doGrupo : PAPEIS.indexOf(outro) < PAPEIS.indexOf(doGrupo) ? outro : doGrupo; // o maior dos dois
      concessoes.set(`${tipo}:${id}`, { individual: talvez(3, um(PAPEIS)), grupo, padrao: talvez(3, um(PAPEIS)), ...(doGrupo && { grupos: [[G1, doGrupo], ...(outro ? [[G2, outro]] : [])] }), ...(barrado && { barrado }) });
    }
    const a = new Acesso({ ...pessoa, id: quem }, true, e, concessoes);
    const pai = (tipo, id) => (tipo === 'pop' ? e.pops.get(id).processo_id : tipo === 'processo' ? e.processos.get(id).area_id : e.areas.get(id).organizacao_id);
    for (const [tipo, id] of TODOS) {
      const x = a.explicar(tipo, id), papel = a.papel(tipo, id);
      if ((x?.papel ?? null) !== papel) diferentes.push({ n, tipo, x, papel });
      if (!x) continue;
      if (x.papel) comPapel++;
      porOrigem[x.origem] = (porOrigem[x.origem] ?? 0) + 1;
      // O lugar apontado é o próprio recurso ou um de cima; o papel que venceu está mesmo gravado lá; os grupos citados o dão.
      let t = tipo, i = id, achou = false;
      for (;;) { if (t === x.onde?.tipo && i === x.onde.id) { achou = true; break; } if (!ACIMA[t]) break; i = pai(t, i); t = ACIMA[t]; }
      const la = concessoes.get(`${x.onde?.tipo}:${x.onde?.id}`);
      const certo = x.origem === 'atribuicao' ? x.onde.tipo === tipo && x.onde.id === id && !!x.motivo
        : la?.[x.origem] === x.papel && (x.origem === 'grupo' ? x.grupos.length > 0 && x.grupos.every((g) => la.grupos.some(([id2, p]) => id2 === g && p === x.papel)) : x.grupos.length === 0);
      if (!achou || !certo) malFormadas.push({ n, tipo, x, la });
    }
  }
  confere('2.000 situações sorteadas: a explicação diz sempre o papel que vale', diferentes.length === 0 && comPapel > 2000, { comPapel, diferentes: diferentes.slice(0, 3) });
  confere('2.000 situações sorteadas: o lugar e os grupos apontados conferem', malFormadas.length === 0 && ['individual', 'grupo', 'padrao', 'atribuicao'].every((o) => porOrigem[o] > 100), { porOrigem, malFormadas: malFormadas.slice(0, 3) });
}

/** O acesso de todas as pessoas de uma vez, com banco de mentira: igual ao de cada uma, com poucas leituras. */
async function conferirEmLote(confere) {
  const linha = (m) => ({ tenant_id: TENANT_PADRAO, ...m });
  const acesso = (n, recurso_tipo, recurso_id, quem, papel) => linha({ id: `a${String(n).padStart(5, '0')}`, recurso_tipo, recurso_id, pessoa_id: null, grupo_id: null, ...quem, papel });
  const banco = {
    areas: [linha({ id: A1, organizacao_id: O1, restrito: false }), linha({ id: A2, organizacao_id: O1, restrito: true })],
    processos: [linha({ id: P1, area_id: A1, restrito: false, confirmador_regras_id: OUTRA }), linha({ id: P2, area_id: A1, restrito: true, confirmador_regras_id: null }), linha({ id: P3, area_id: A2, restrito: false, confirmador_regras_id: null })],
    pops: [linha({ id: Q1, processo_id: P1, restrito: false, responsavel_id: OUTRA, validador_id: EU, criado_por_id: null }), linha({ id: Q2, processo_id: P2, restrito: false, responsavel_id: null, validador_id: null, criado_por_id: null }), linha({ id: Q3, processo_id: P3, restrito: false, responsavel_id: null, validador_id: null, criado_por_id: null })],
    grupos: [linha({ id: G1, padrao: false }), linha({ id: G2, padrao: false }), linha({ id: G_PADRAO, padrao: true })],
    grupo_pessoas: [linha({ grupo_id: G1, pessoa_id: EU }), linha({ grupo_id: G2, pessoa_id: EU }), linha({ grupo_id: G2, pessoa_id: OUTRA })],
    acessos: [
      acesso(1, 'organizacao', O1, { grupo_id: G_PADRAO }, 'leitor_biblioteca'), acesso(2, 'area', A1, { grupo_id: G1 }, 'leitor'), acesso(3, 'area', A1, { grupo_id: G2 }, 'editor'),
      acesso(4, 'processo', P2, { pessoa_id: OUTRA }, 'gestor'), acesso(5, 'pop', Q3, { pessoa_id: EU }, 'colaborador'), acesso(6, 'area', A2, { grupo_id: G2 }, 'papel_do_futuro'),
      // Linhas de quem não está na lista, para a leitura passar de mil.
      ...Array.from({ length: 2494 }, (_, i) => acesso(100 + i, 'processo', P1, { pessoa_id: `59999999-0000-4000-8000-${String(i).padStart(12, '0')}` }, 'leitor')),
    ],
  };
  const pedidos = [], avisos = [];
  const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (alvo) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo), q = url.searchParams, tabela = url.pathname.split('/').pop();
    if (url.host !== 'banco.test') throw new Error(`pedido fora do banco de mentira: ${url.host}`);
    pedidos.push(`${tabela} ${q.get('offset') ?? 0}`);
    const filtros = [...q].filter(([nome]) => !['select', 'order', 'offset', 'limit'].includes(nome));
    const passa = (v, f) => (f.startsWith('eq.') ? String(v) === f.slice(3) : f.startsWith('in.(') ? f.slice(4, -1).replaceAll('"', '').split(',').includes(String(v)) : (() => { throw new Error(`filtro desconhecido: ${f}`); })());
    const achadas = (banco[tabela] ?? []).filter((l) => filtros.every(([nome, f]) => passa(l[nome], f)));
    const de = Number(q.get('offset') ?? 0), ate = q.has('limit') ? de + Number(q.get('limit')) : undefined;
    return json(achadas.slice(de, ate));
  };
  console.warn = (...partes) => avisos.push(partes.join(' '));
  esquecerAcessos();
  const pessoas = [{ ...pessoa }, { ...pessoa, id: OUTRA, email: 'outra@exemplo.com' }, { ...pessoa, id: ADMIN, email: 'admin@exemplo.com', nivel: 'admin' }];
  const todos = await acessosDeTodos(pessoas), doLote = [...pedidos];
  const contagem = doLote.reduce((m, p) => { const t = p.split(' ')[0]; m[t] = (m[t] ?? 0) + 1; return m; }, {});
  confere('em lote: cada tabela é lida uma vez, em páginas de mil, sem consulta por pessoa', contagem.acessos <= 4 && doLote.filter((p) => p.startsWith('acessos ')).map((p) => p.split(' ')[1]).slice(-3).join() === '0,1000,2000' && contagem.grupo_pessoas === 1 && contagem.grupos === 1 && doLote.length <= 9, doLote);
  const resumo = (a) => TODOS.map(([t, id]) => [a.papel(t, id), a.explicar(t, id)]);
  const diferentes = [];
  for (const p of pessoas) { esquecerAcessos(); if (!isDeepStrictEqual(resumo(todos.get(p.id)), resumo(await acessoDe(p)))) diferentes.push(p.email); }
  confere('em lote: o mesmo papel e a mesma explicação de quem é lido sozinho', diferentes.length === 0 && todos.size === 3, diferentes);
  const eu = todos.get(EU), outra = todos.get(OUTRA);
  confere('em lote: grupos, padrão, individual, tarefa e papel desconhecido', isDeepStrictEqual(eu.explicar('pop', Q1), { papel: 'editor', origem: 'grupo', onde: em('area', A1), grupos: [G2] }) && eu.explicar('pop', Q3)?.origem === 'individual' && eu.explicar('area', A2) === null
    && outra.explicar('pop', Q1)?.origem === 'grupo' && outra.explicar('pop', Q2)?.papel === 'gestor' && outra.explicar('area', A2) === null && todos.get(ADMIN).explicar('pop', Q3).origem === 'admin', [eu.explicar('pop', Q1), eu.explicar('area', A2), outra.explicar('pop', Q2)]);
  confere('em lote: o papel desconhecido é avisado, sem derrubar', avisos.some((a) => a.includes('papel_do_futuro')));
}

export default async function (confere) {
  conferirCasos(confere);
  conferirSorteadas(confere);
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INCFLOW_ACESSOS: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch, aviso = console.warn;
  try { Object.assign(process.env, variaveis); await conferirEmLote(confere); }
  finally {
    globalThis.fetch = rede; console.warn = aviso;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
    esquecerAcessos(); // o que ficou guardado é do banco de mentira
  }
}
