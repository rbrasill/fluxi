// Remover da Biblioteca e pôr de volta (decisão 332), com um banco de mentira: a chave, as rotas e o estado que a página
// do processo e a do POP recebem, com e sem as colunas da migração 0052. O que some da Biblioteca está em servidor.mjs.
import { isDeepStrictEqual } from 'node:util';
import { obter as obterArea } from '../../lib/server/areas.ts';
import { copiarProcesso } from '../../lib/server/copia.ts';
import { regraDe } from '../../lib/server/guarda.ts';
import { acervo } from '../../lib/server/acervo.ts';
import { definirNaBiblioteca } from '../../lib/server/na-biblioteca.ts';
import { publicar } from '../../lib/server/publicacao.ts';
import * as pops from '../../lib/server/pops.ts';
import * as processos from '../../lib/server/processos.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';
import { A1, P1, P2, P_ARQUIVADO, P_FORA, Q1, Q2, Q_ARQUIVADO, Q_RASCUNHO } from './dados.mjs';

// Uma data que as outras partes não usam: o acervo do servidor é um só, e reabre a publicação quando a data muda.
const QUANDO = '2026-11-03T09:07:00.000Z', FORA = '2026-12-20T13:00:00.000Z', COLUNA = 'fora_da_biblioteca_em';
const comum = { tenant_id: TENANT_PADRAO, link_publico: 'x', link_publico_ativo: false, criado_em: QUANDO, atualizado_em: QUANDO, arquivado_em: null, publicado_em: QUANDO, publicacao: { publicado_em: QUANDO, nome: 'Publicado' }, [COLUNA]: null };
// Publicado sem versão guardada (de antes da decisão 32): não está na Biblioteca. E um POP num processo arquivado.
const Q_SEM_VERSAO = '40000000-0000-4000-8000-000000000091', Q_DO_ARQUIVADO = '40000000-0000-4000-8000-000000000092', NOVO = '40000000-0000-4000-8000-000000000093';
const processo = (id, m = {}) => ({ ...comum, id, codigo: 'PR', nome: 'Processo', descricao: '', icone: null, area_id: A1, area: null, ...m });
const pop = (id, m = {}) => ({ ...comum, id, nome: 'POP', codigo: 'PO', identificacao: 'X-1', versao: '1.0.0', status: 'publicado', autor: '', processo_id: P1, historico: [], conteudo: { objetivo: '', procedimentos: [], envolvidos: [] }, ...m });
const banco = () => {
  const ps = [processo(P1, { [COLUNA]: FORA }), processo(P2, { publicado_em: null, publicacao: null }), processo(P_ARQUIVADO, { arquivado_em: QUANDO })];
  const doProcesso = (id) => { const p = ps.find((x) => x.id === id); return { id: p.id, nome: p.nome, arquivado_em: p.arquivado_em, area: null, [COLUNA]: p[COLUNA] }; };
  return {
    areas: [{ id: A1, tenant_id: TENANT_PADRAO, nome: 'Compras', descricao: '', organizacao_id: 'o', criado_em: QUANDO, atualizado_em: QUANDO, icone: null, organizacao: null }],
    processos: ps.map((p) => ({ ...p, fluxogramas: [{ count: 0 }], gravacoes: [{ count: 0 }], pops: [] })),
    pops: [pop(Q1, { processo: doProcesso(P1) }), pop(Q2, { processo_id: P2, processo: doProcesso(P2), [COLUNA]: FORA }), pop(Q_RASCUNHO, { status: 'rascunho', publicado_em: null, publicacao: null, processo: doProcesso(P2) }), pop(Q_ARQUIVADO, { arquivado_em: QUANDO, processo: doProcesso(P2) }),
      pop(Q_SEM_VERSAO, { publicacao: null, processo: doProcesso(P1) }), pop(Q_DO_ARQUIVADO, { processo_id: P_ARQUIVADO, processo: doProcesso(P_ARQUIVADO) })],
  };
};

async function conferir(confere) {
  let coluna = true, falha = false, dados = banco();
  const pedidos = [], json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  /** Tira a coluna da linha e do que vem de dentro dela, como um banco que não a tem ou um pedido que não a citou. */
  const semColuna = (v) => (Array.isArray(v) ? v.map(semColuna) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== COLUNA).map(([k, x]) => [k, semColuna(x)])) : v);
  globalThis.fetch = async (alvo, opcoes = {}) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo), metodo = opcoes.method ?? 'GET', tabela = url.pathname.split('/').pop(), corpo = opcoes.body ? JSON.parse(opcoes.body) : null;
    if (url.host !== 'banco.test') throw new Error(`pedido fora do banco de mentira: ${url.host}`);
    const campos = url.searchParams.get('select') ?? '', pede = campos.includes(COLUNA) || (corpo && COLUNA in corpo);
    const filtros = Object.fromEntries([...url.searchParams].filter(([nome]) => !['select', 'order', 'columns', 'offset', 'limit', 'or'].includes(nome)));
    pedidos.push({ tabela, metodo, filtros, corpo, pede });
    if (falha && ['processos', 'pops'].includes(tabela)) return json({ code: 'XX000', message: 'falha de teste' }, 400);
    if (!coluna && pede) return json(metodo === 'GET' ? { code: '42703', message: `column ${tabela}.${COLUNA} does not exist` } : { code: 'PGRST204', message: `Could not find the '${COLUNA}' column of '${tabela}' in the schema cache` }, 400);
    const achadas = (dados[tabela] ?? []).filter((l) => Object.entries(filtros).every(([nome, f]) => (f === 'is.null' ? l[nome] == null : f === 'not.is.null' ? l[nome] != null : !f.startsWith('eq.') || f === `eq.${l[nome]}`)));
    // Só vem a coluna que foi pedida, na linha e no processo de dentro dela: esquecer um dos dois faz falta aqui também.
    const deDentro = campos.match(/processo:processos\((.*)\)/)?.[1] ?? '', naLinha = campos.replace(deDentro, '').includes(COLUNA);
    if (metodo === 'POST') (dados[tabela] ??= []).push({ ...corpo, id: NOVO });
    const saem = (metodo === 'POST' ? [dados[tabela].at(-1)] : achadas).map((l) => {
      const { [COLUNA]: marca, processo: p, ...resto } = l;
      const apelidos = Object.fromEntries([...campos.matchAll(/(\w+):publicacao->>(\w+)/g)].map(([, a, c]) => [a, l.publicacao?.[c] ?? null]));
      return { ...semColuna(resto), ...apelidos, ...(naLinha && COLUNA in l ? { [COLUNA]: marca } : {}), ...(p !== undefined ? { processo: deDentro.includes(COLUNA) ? p : semColuna(p) } : {}), ...(l.pops ? { pops: l.pops } : {}) };
    });
    if (!new Headers(opcoes.headers).get('accept')?.includes('vnd.pgrst.object')) return json(saem);
    return saem.length === 1 ? json(saem[0]) : json({ code: 'PGRST116', details: 'The result contains 0 rows', message: 'no rows' }, 406);
  };
  const recusa = (fazer) => fazer().then(() => 'passou', (e) => [e.status, e.message, e.codigo]);

  const CASOS = {
    processo: { tabela: 'processos', publicado: P1, rascunho: P2, arquivado: P_ARQUIVADO, naoPublicado: 'Publique o processo para ele aparecer na Biblioteca.', oArquivado: 'O processo está arquivado: restaure-o antes de colocar na Biblioteca.', naoAchado: 'Processo não encontrado' },
    pop: { tabela: 'pops', publicado: Q1, rascunho: Q_RASCUNHO, arquivado: Q_ARQUIVADO, naoPublicado: 'Publique o POP para ele aparecer na Biblioteca.', oArquivado: 'O POP está arquivado: restaure-o antes de colocar na Biblioteca.', naoAchado: 'POP não encontrado' },
  };
  for (const [tipo, c] of Object.entries(CASOS)) {
    await acervo();
    const antes = Date.now(), fora = await definirNaBiblioteca(tipo, c.publicado, false), gravou = pedidos.at(-1), quando = Date.parse(gravou.corpo?.[COLUNA]);
    confere(`${tipo}: remover grava só a data de agora, no documento certo`, gravou.metodo === 'PATCH' && gravou.tabela === c.tabela && Object.keys(gravou.corpo).join() === COLUNA && quando >= antes && quando <= Date.now()
      && gravou.filtros.id === `eq.${c.publicado}` && gravou.filtros.tenant_id === `eq.${TENANT_PADRAO}` && fora[COLUNA] === gravou.corpo[COLUNA], gravou);
    pedidos.length = 0; await acervo();
    confere(`${tipo}: a Biblioteca relê o acervo na hora, sem esperar os 30 segundos`, pedidos.some((p) => p.tabela === c.tabela && p.metodo === 'GET'), pedidos);
    const dentro = await definirNaBiblioteca(tipo, c.publicado, true);
    confere(`${tipo}: pôr de volta grava nulo`, dentro[COLUNA] === null && pedidos.at(-1).metodo === 'PATCH' && isDeepStrictEqual(pedidos.at(-1).corpo, { [COLUNA]: null }));
    pedidos.length = 0;
    const recusas = [await recusa(() => definirNaBiblioteca(tipo, c.rascunho, true)), await recusa(() => definirNaBiblioteca(tipo, c.rascunho, false)), await recusa(() => definirNaBiblioteca(tipo, c.arquivado, true)), await recusa(() => definirNaBiblioteca(tipo, P_FORA, false))];
    confere(`${tipo}: não publicado, arquivado e inexistente são recusados sem gravar`, isDeepStrictEqual(recusas, [[409, c.naoPublicado, undefined], [409, c.naoPublicado, undefined], [409, c.oArquivado, undefined], [404, c.naoAchado, undefined]]) && !pedidos.some((p) => p.metodo !== 'GET'), recusas);
    if (tipo === 'pop') {
      const maisRecusas = [await recusa(() => definirNaBiblioteca('pop', Q_SEM_VERSAO, true)), await recusa(() => definirNaBiblioteca('pop', Q_SEM_VERSAO, false)), await recusa(() => definirNaBiblioteca('pop', Q_DO_ARQUIVADO, true))];
      confere('pop: publicado sem versão guardada, e POP de processo arquivado, são recusados', isDeepStrictEqual(maisRecusas, [[409, c.naoPublicado, undefined], [409, c.naoPublicado, undefined], [409, c.oArquivado, undefined]]), maisRecusas);
    }
    coluna = false;
    const semMigracao = await recusa(() => definirNaBiblioteca(tipo, c.publicado, false));
    coluna = true;
    confere(`${tipo}: sem a migração, 503 com o motivo`, isDeepStrictEqual(semMigracao, [503, 'Remover da Biblioteca ainda não está disponível: falta aplicar a migração 0052 no banco.', 'falta_migracao']), semMigracao);

    const { PUT } = await import(`../../app/api/${c.tabela}/[id]/biblioteca/route.ts`);
    const rota = async (corpo) => { const r = await PUT(new Request('https://x.test/', { method: 'PUT', body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: c.publicado }) }); return { status: r.status, corpo: await r.json() }; };
    const daRota = await rota({ dentro: false });
    confere(`${tipo}: a rota remove`, daRota.status === 200 && !!daRota.corpo[COLUNA] && pedidos.at(-1).tabela === c.tabela, daRota);
    confere(`${tipo}: corpo sem "dentro" ou que não é sim ou não, 400`, (await Promise.all([{}, { dentro: 'não' }].map(rota))).every((r) => r.status === 400));
    confere(`${tipo}: só quem publica`, regraDe(`/api/${c.tabela}/${c.publicado}/biblioteca`, 'PUT').regra?.join() === `${tipo},publicar`);
  }

  // Publicar de novo não põe de volta, arquivar e restaurar não mexem, e a cópia nasce sem a marca: nenhuma gravação leva a coluna.
  const completo = { objetivo: 'Abrir.', executor: 'Comprador', tempo: { dias: 0, horas: 1, minutos: 0 }, frequencia: { vezes: 1, por: 'dia' }, envolvidos: [], procedimentos: [{ nome: 'Abrir', passos: [{ texto: 'Abra o sistema.' }] }] };
  dados = banco(); Object.assign(dados.pops.find((o) => o.id === Q2), { conteudo: completo });
  for (const [nome, fazer] of [['publicar o POP', () => publicar(Q2)], ['arquivar o POP', () => pops.arquivar(Q2, true)], ['restaurar o POP', () => pops.arquivar(Q2, false)], ['copiar o POP', () => pops.copiar(Q2, { processo_id: P2 })],
    ['arquivar o processo', () => processos.arquivar(P1, true)], ['restaurar o processo', () => processos.arquivar(P1, false)], ['copiar o processo', () => copiarProcesso(P1, { area_id: A1 })]]) {
    pedidos.length = 0;
    const erro = await fazer().then(() => null, (e) => `${e.status ?? ''} ${e.message}`), gravou = pedidos.filter((p) => p.metodo !== 'GET' && ['pops', 'processos'].includes(p.tabela));
    confere(`${nome}: grava, e sem a marca de removido`, !erro && gravou.length > 0 && !gravou.some((p) => p.corpo && COLUNA in p.corpo), [erro, gravou]);
  }

  dados = banco();
  // O estado que as telas recebem: a página do processo e a do POP, as listas e as pastas da área.
  const LEITURAS = [
    ['página do processo', () => processos.obter(P1), (r) => r[COLUNA] === FORA && r.pops[0]?.[COLUNA] === null],
    ['lista de processos', () => processos.listar(), (r) => r.find((p) => p.id === P1)[COLUNA] === FORA && r.find((p) => p.id === P2)[COLUNA] === null],
    ['pastas da área', () => obterArea(A1), (r) => r.processos.find((p) => p.id === P1)[COLUNA] === FORA && r.processos.find((p) => p.id === P1).publicado_em === QUANDO],
    ['página do POP', () => pops.obter(Q1), (r) => r[COLUNA] === null && r.processo[COLUNA] === FORA],
    ['lista de POPs', () => pops.listar(), (r) => r.find((o) => o.id === Q2)[COLUNA] === FORA && r.find((o) => o.id === Q1).processo[COLUNA] === FORA],
  ];
  for (const [nome, ler, certo] of LEITURAS) {
    dados = banco();
    const com = await ler();
    confere(`${nome}: diz o que está fora da Biblioteca`, certo(com), com);
    coluna = false;
    const sem = await ler().catch((e) => e);
    coluna = true;
    confere(`${nome}: sem a migração, igual e sem o campo`, isDeepStrictEqual(sem, semColuna(com)), sem);
    falha = true;
    const erro = await ler().then(() => null, (e) => e);
    falha = false;
    confere(`${nome}: outra falha do banco continua sendo falha`, erro?.code === 'XX000', erro);
  }
}

export default async function (confere) {
  // Tudo o que esta parte troca volta ao que era no fim. Sem o segredo do login, a rota roda no modo aberto do desenvolvimento.
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INC_AUTH_SECRET: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch;
  try { Object.assign(process.env, variaveis); await conferir(confere); }
  finally {
    acervo.esquecer();
    globalThis.fetch = rede;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
  }
}
