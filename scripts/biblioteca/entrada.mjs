// A entrada depois do login (lib/server/entrada.ts): quem usa o INCFlow e para onde cada pessoa vai. O banco de mentira
// só tem a tabela das conversas com a Maia e aplica os filtros do pedido.
import { Acesso } from '../../lib/server/acesso.ts';
import { destinoDaEntrada, usaOIncflow } from '../../lib/server/entrada.ts';
import { ErroApi } from '../../lib/server/http.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';

const O1 = '10000000-0000-4000-8000-000000000001';
const EU = '50000000-0000-4000-8000-000000000001', OUTRA = '50000000-0000-4000-8000-000000000002';
const CONVERSA = '90000000-0000-4000-8000-000000000001';

const estrutura = () => ({ areas: new Map(), processos: new Map(), pops: new Map(), areasDaOrganizacao: new Map(), processosDaArea: new Map(), popsDoProcesso: new Map(), popComoNivel: true });
const pessoa = { id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
const comPapel = (papel) => new Acesso(pessoa, true, estrutura(), new Map([[`organizacao:${O1}`, { individual: null, grupo: null, padrao: papel }]]));
const conversa = (mudancas) => ({ id: CONVERSA, tenant_id: TENANT_PADRAO, status: 'convidada', entrevistado_id: EU, arquivado_em: null, ...mudancas });

/** Só os filtros que esta leitura usa; outro tipo é erro. */
function passa(valor, filtro) {
  if (filtro === 'is.null') return valor == null;
  if (filtro.startsWith('eq.')) return String(valor) === filtro.slice(3);
  throw new Error(`filtro que o banco de mentira não conhece: ${filtro}`);
}

async function conferir(confere) {
  const pedidos = [], registrados = [];
  let conversas = [], falha = false;
  globalThis.fetch = async (alvo) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo);
    if (url.host !== 'banco.test') throw new Error(`pedido fora do banco de mentira: ${url.host}`);
    const tabela = url.pathname.split('/').pop();
    pedidos.push({ tabela, parametros: Object.fromEntries(url.searchParams) });
    const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
    if (falha) return json({ code: 'XX000', message: 'falha de teste' }, 400);
    if (tabela !== 'entrevistas') return json([]); // a conferência do pedido acusa a leitura a mais
    const filtros = [...url.searchParams].filter(([nome]) => !['select', 'order', 'offset', 'limit'].includes(nome));
    return json(conversas.filter((c) => filtros.every(([nome, filtro]) => passa(c[nome], filtro))).map(({ id }) => ({ id })));
  };
  console.error = (...partes) => registrados.push(partes);

  const soConsulta = comPapel('leitor_biblioteca'), leitor = comPapel('leitor');
  const usaCom = async (...linhas) => { conversas = linhas; return usaOIncflow(pessoa, soConsulta); };
  confere('só consulta e sem conversa: não usa o INCFlow', await usaCom() === false);
  const [{ tabela, parametros } = {}] = pedidos;
  confere('a leitura é uma só: o id de uma conversa da pessoa, não arquivada, do cliente', pedidos.length === 1 && tabela === 'entrevistas'
    && parametros.select === 'id' && parametros.limit === '1' && parametros.tenant_id === `eq.${TENANT_PADRAO}` && parametros.entrevistado_id === `eq.${EU}` && parametros.arquivado_em === 'is.null', pedidos);
  confere('só consulta, convidada para uma conversa com a Maia: usa', await usaCom(conversa({})) === true);
  confere('só consulta, com a conversa em andamento: usa', await usaCom(conversa({ status: 'em_andamento' })) === true);
  confere('só consulta, com a conversa já concluída: usa', await usaCom(conversa({ status: 'concluida' })) === true);
  confere('conversa arquivada não conta', await usaCom(conversa({ arquivado_em: '2026-12-02T12:00:00.000Z' })) === false);
  confere('conversa em que a convidada é outra pessoa não conta', await usaCom(conversa({ entrevistado_id: OUTRA })) === false);
  falha = true;
  confere('erro na leitura sobe como erro', await usaCom().then(() => false, () => true));
  falha = false;

  const antes = pedidos.length;
  confere('quem vê o INCFlow: usa, sem ler o banco', await usaOIncflow(pessoa, leitor) === true && pedidos.length === antes);
  const admin = new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null), semLogin = new Acesso(null, true, null, null);
  confere('administrador e desenvolvimento sem login: usam', await usaOIncflow(admin.pessoa, admin) === true && await usaOIncflow(null, semLogin) === true && pedidos.length === antes);

  confere('destino: Biblioteca para quem não usa, tarefas para quem usa', await destinoDaEntrada(async () => false) === '/biblioteca' && await destinoDaEntrada(async () => true) === '/app/tarefas');
  confere('destino: sessão que caiu vai para o login', await destinoDaEntrada(async () => { throw new ErroApi(401, 'Faça login para continuar.'); }) === '/login' && registrados.length === 0);
  confere('destino: a conferência que falha não prende a pessoa', await destinoDaEntrada(async () => { throw new Error('banco fora do ar'); }) === '/app/tarefas' && registrados.length === 1);
  confere('destino: outro erro da API também não prende', await destinoDaEntrada(async () => { throw new ErroApi(503, 'Indisponível.'); }) === '/app/tarefas');
}

export default async function (confere) {
  // Tudo o que o teste troca volta ao que era no fim.
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch, registro = console.error;
  try {
    Object.assign(process.env, variaveis);
    await conferir(confere);
  } finally {
    globalThis.fetch = rede;
    console.error = registro;
    for (const [nome, valor] of Object.entries(antes)) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
  }
}
