// O ícone da área (decisão 330): as leituras com e sem a coluna da migração 0051, e a escolha, com um banco de mentira.
import { isDeepStrictEqual } from 'node:util';
import { definirIcone, listar, obter } from '../../lib/server/areas.ts';
import { regraDe } from '../../lib/server/guarda.ts';
import { obter as obterOrganizacao } from '../../lib/server/organizacoes.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';
import { A1, A2, A_VAZIA, O1, P1 } from './dados.mjs';

const QUANDO = '2026-12-10T13:00:00.000Z';
const icone = (nome) => ({ nome, cor: null, nos: [['path', { d: 'M3 3h2' }]] });
const area = (id, nome, doIcone) => ({
  id, nome, tenant_id: TENANT_PADRAO, descricao: '', organizacao_id: O1, criado_em: QUANDO, atualizado_em: QUANDO, icone: doIcone,
  organizacao: { id: O1, nome: 'Empresa Exemplo' },
});
const BANCO = {
  organizacoes: [{ id: O1, tenant_id: TENANT_PADRAO, nome: 'Empresa Exemplo', criado_em: QUANDO, atualizado_em: QUANDO }],
  areas: [area(A1, 'Compras', icone('shopping-cart')), area(A2, 'Almoxarifado', null)],
  processos: [{
    id: P1, tenant_id: TENANT_PADRAO, area_id: A1, codigo: 'PR-AAA-BBB-222', nome: 'Compra de materiais', descricao: '', icone: icone('truck'), arquivado_em: null, atualizado_em: QUANDO,
    link_publico_ativo: false, fluxogramas: [{ count: 1 }], gravacoes: [{ count: 0 }], pops: [{ arquivado_em: null }],
  }],
};
/** O nome de cada coluna pedida, sem o que vem de dentro de outra tabela: "a, x:tab(b, c), d" → a, x, d. */
const colunas = (campos) => campos.replace(/\([^)]*\)/g, '').split(',').map((c) => c.trim().split(':')[0]);
const tirar = ({ icone: _, ...resto }) => resto;

async function conferir(confere) {
  let coluna = true, falha = false;
  const pedidos = [];
  const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (alvo, opcoes = {}) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo), metodo = opcoes.method ?? 'GET', tabela = url.pathname.split('/').pop();
    if (url.host !== 'banco.test' || !BANCO[tabela] || (metodo !== 'GET' && metodo !== 'PATCH')) throw new Error(`pedido que o banco de mentira não conhece: ${metodo} ${url.host} ${tabela}`);
    const campos = colunas(url.searchParams.get('select') ?? ''), corpo = opcoes.body ? JSON.parse(opcoes.body) : null;
    const filtros = Object.fromEntries([...url.searchParams].filter(([nome]) => !['select', 'order', 'columns'].includes(nome)));
    pedidos.push({ tabela, metodo, filtros, corpo });
    if (tabela === 'areas') {
      if (falha) return json({ code: 'XX000', message: 'falha de teste' }, 400);
      if (!coluna && metodo === 'GET' && campos.includes('icone')) return json({ code: '42703', message: 'column areas.icone does not exist' }, 400);
      if (!coluna && corpo && 'icone' in corpo) return json({ code: 'PGRST204', message: "Could not find the 'icone' column of 'areas' in the schema cache" }, 400);
    }
    // Só saem as colunas pedidas: uma que o servidor esqueceu de pedir faz falta aqui também.
    const achadas = BANCO[tabela].filter((l) => Object.entries(filtros).every(([nome, f]) => f === `eq.${l[nome]}`)).map((l) => {
      const inteira = tabela === 'areas' ? { ...l, processos: campos.includes('processos') && [{ count: 1, arquivado_em: null }] } : l;
      return Object.fromEntries(campos.map((c) => [c, inteira[c]]));
    });
    if (!new Headers(opcoes.headers).get('accept')?.includes('vnd.pgrst.object')) return json(achadas);
    return achadas.length === 1 ? json(achadas[0]) : json({ code: 'PGRST116', details: 'The result contains 0 rows', message: 'JSON object requested, multiple (or no) rows returned' }, 406);
  };

  const LEITURAS = [
    ['lista', listar, (com) => com.map(tirar), (r) => r.find((a) => a.id === A1)],
    ['página', () => obter(A1), tirar, (r) => r],
    ['organização', () => obterOrganizacao(O1), (com) => ({ ...com, areas: com.areas.map(tirar) }), (r) => r.areas.find((a) => a.id === A1)],
  ];
  for (const [nome, ler, semOCampo, aArea] of LEITURAS) {
    const com = await ler();
    confere(`${nome}: traz o ícone da área`, aArea(com).icone?.nome === 'shopping-cart', aArea(com));
    coluna = false;
    const sem = await ler();
    coluna = true;
    confere(`${nome}: sem a coluna, o mesmo de antes e sem o campo`, isDeepStrictEqual(sem, semOCampo(com)) && !('icone' in aArea(sem)), sem);
    falha = true; pedidos.length = 0;
    const erro = await ler().then(() => null, (e) => e);
    falha = false;
    confere(`${nome}: outra falha do banco continua sendo falha`, erro?.code === 'XX000' && pedidos.filter((p) => p.tabela === 'areas').length === 1, { erro, pedidos });
  }
  confere('lista: área sem ícone escolhido vem com ele nulo', (await listar()).find((a) => a.id === A2).icone === null);

  const escolhido = await definirIcone(A1, 'shopping-cart'), gravou = pedidos.at(-1);
  confere('escolher: grava só o ícone, com o desenho do servidor e sem cor',
    Object.keys(gravou.corpo).join() === 'icone' && gravou.corpo.icone.cor === null && gravou.corpo.icone.nos.length > 0 && isDeepStrictEqual(escolhido.icone, gravou.corpo.icone), gravou);
  confere('escolher: só na área pedida', gravou.filtros.id === `eq.${A1}` && gravou.filtros.tenant_id === `eq.${TENANT_PADRAO}`, gravou.filtros);
  confere('ícone padrão: grava nulo', (await definirIcone(A1, null)).icone === null && pedidos.at(-1).corpo.icone === null);

  const recusa = (fazer) => fazer().then(() => 'passou', (e) => [e.status, e.message, e.codigo]);
  pedidos.length = 0;
  confere('nome fora do Lucide: 400, sem ir ao banco', isDeepStrictEqual(await recusa(() => definirIcone(A1, 'nao-existe')), [400, 'Ícone desconhecido.', undefined]) && pedidos.length === 0);
  const semArea = await recusa(() => definirIcone(A_VAZIA, null));
  confere('área que não existe: 404', semArea[0] === 404 && semArea[1] === 'Área não encontrada', semArea);
  coluna = false;
  const semColuna = await recusa(() => definirIcone(A1, 'shopping-cart'));
  coluna = true;
  confere('escolher sem a coluna: 503 com o motivo', isDeepStrictEqual(semColuna, [503, 'A escolha do ícone da área ainda não está disponível: falta aplicar a migração 0051 no banco.', 'falta_migracao']), semColuna);

  const { PUT } = await import('../../app/api/areas/[id]/icone/route.ts');
  const rota = async (corpo) => {
    const r = await PUT(new Request('https://x.test/', { method: 'PUT', body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: A1 }) });
    return { status: r.status, corpo: await r.json() };
  };
  const { corpo: daRota } = await rota({ nome: 'shopping-cart', cor: 3, nos: [['script', {}]] });
  confere('rota: desenho e cor do navegador são ignorados', daRota.icone?.cor === null && !JSON.stringify([daRota, pedidos.at(-1).corpo]).includes('script'), daRota);
  confere('rota: sem nome, com nome vazio ou que não é texto, 400', (await Promise.all([{}, { nome: ' ' }, { nome: 3 }].map(rota))).every((x) => x.status === 400));
  confere('regra: quem organiza a área', regraDe(`/api/areas/${A1}/icone`, 'PUT').regra?.join() === 'area,organizar');
}

export default async function (confere) {
  // Tudo o que esta parte troca volta ao que era no fim. Sem o segredo do login, a rota roda no modo aberto do desenvolvimento.
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INC_AUTH_SECRET: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch;
  try { Object.assign(process.env, variaveis); await conferir(confere); }
  finally {
    globalThis.fetch = rede;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
  }
}
