// A tabela de regras das rotas (lib/server/guarda.ts) inteira, com uma pessoa que só tem o papel Leitor da biblioteca:
// nenhuma rota do INCFlow a deixa passar, só as da Biblioteca. E, com uma tarefa, passa só onde a tarefa já a deixaria.
//
// Falhou por causa de uma rota nova? Se ela protege um recurso, a regra dela está deixando passar quem só consulta. Se ela
// é "livre", ponha a rota em LIVRES dizendo como quem só consulta fica de fora, e garanta que o método, no arquivo da
// rota, faz o que a classe promete:
// - filtra: a lista só traz o que a pessoa vê no INCFlow;
// - exige: a rota confere a capacidade no recurso que vem no pedido;
// - propria: só o que é da própria pessoa;
// - aberta: não traz nada de processo nem de POP;
// - biblioteca: é da Biblioteca, e traz só o que a pessoa consulta.
// A rota livre do INCFlow entra também em livres.mjs, que chama o método de verdade e confere o que cada pessoa recebe.
import { readFileSync, readdirSync } from 'node:fs';
import { Acesso, esquecerAcessos } from '../../lib/server/acesso.ts';
import { REGRAS, conferirRegra, guardar, regraDe } from '../../lib/server/guarda.ts';
import { ErroApi } from '../../lib/server/http.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';

const LIVRES = {
  'organizacoes GET': 'filtra', 'areas GET': 'filtra', 'processos GET': 'filtra', 'pops GET': 'filtra', 'fluxogramas GET': 'filtra', 'gravacoes GET': 'filtra', 'referencias GET': 'filtra', 'entrevistas GET': 'filtra',
  'areas POST': 'exige', 'processos POST': 'exige', 'pops POST': 'exige', 'fluxogramas POST': 'exige', 'gravacoes POST': 'exige', 'processos/[id]/conexoes GET': 'filtra',
  'ia/melhorar-texto POST': 'exige', 'ia/ordem-da-etapa POST': 'exige', 'acessos GET': 'exige', 'acessos PUT': 'exige', 'acessos/restrito PUT': 'exige',
  'regras/pendentes GET': 'propria', 'perfil GET': 'propria', 'perfil PATCH': 'propria', 'tarefas GET': 'propria', 'acessos/meu GET': 'propria',
  'icones GET': 'aberta', 'biblioteca GET': 'biblioteca', 'biblioteca/indice GET': 'biblioteca',
};
/** A chamada que o método da rota precisa ter em cada classe. `null`: não há uma chamada certa para procurar. */
const CLASSES = { filtra: /\.visivel\(|\.pode\(|\btemAlgum\(/, exige: /\bexigirEm\(|\.exigir\(/, propria: null, aberta: null, biblioteca: null };

const O1 = '10000000-0000-4000-8000-000000000001', A1 = '20000000-0000-4000-8000-000000000001', P1 = '30000000-0000-4000-8000-000000000001', Q1 = '40000000-0000-4000-8000-000000000001';
const EU = '50000000-0000-4000-8000-000000000001', OUTRA = '50000000-0000-4000-8000-000000000002', QUALQUER = '90000000-0000-4000-8000-000000000009';
const ID = {
  organizacao: O1, area: A1, processo: P1, pop: Q1,
  fluxograma: '60000000-0000-4000-8000-000000000001', gravacao: '60000000-0000-4000-8000-000000000002', entrevista: '60000000-0000-4000-8000-000000000003', regra: '60000000-0000-4000-8000-000000000004',
};
// O1 > A1 > P1 > Q1, sem nenhuma tarefa para ninguém
const estrutura = () => ({
  areas: new Map([[A1, { organizacao_id: O1, restrito: false }]]),
  processos: new Map([[P1, { area_id: A1, restrito: false, confirmador: null }]]),
  pops: new Map([[Q1, { processo_id: P1, restrito: false, responsavel: null, validador: null, criador: null }]]),
  areasDaOrganizacao: new Map([[O1, [A1]]]), processosDaArea: new Map([[A1, [P1]]]), popsDoProcesso: new Map([[P1, [Q1]]]), popComoNivel: true,
});
/** O que o controle de acesso lê para saber a que processo ou POP o recurso pertence. */
const BANCO = {
  fluxogramas: [{ id: ID.fluxograma, processo_id: P1 }],
  gravacoes: [{ id: ID.gravacao, processo_id: P1, pop_id: Q1 }],
  entrevistas: [{ id: ID.entrevista, processo_id: P1, entrevistado_id: OUTRA }],
  regras: [{ id: ID.regra, processo_id: P1 }],
};

const RAIZ = new URL('../../', import.meta.url);
const ler = (caminho) => readFileSync(new URL(caminho, RAIZ), 'utf8');
/** Só o trecho do método, do `export` dele até o próximo: outro método do mesmo arquivo não responde por ele. */
const trechoDo = (metodo, codigo) => codigo.split(/^(?=export\b)/m).find((t) => new RegExp(`^export (?:const|async function|function) ${metodo}\\b`).test(t)) ?? '';
const codigoDe = (pasta) => readdirSync(new URL(`${pasta}/`, RAIZ), { withFileTypes: true }).flatMap((x) =>
  x.isDirectory() ? codigoDe(`${pasta}/${x.name}`) : /\.tsx?$/.test(x.name) ? [`${pasta}/${x.name}`] : []);

export default async function (confere) {
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch;
  let pedidos = 0;
  const pessoa = { id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
  // O acesso é montado à mão: não passa pelo que o controle de acesso guarda por alguns segundos, e o relógio fica como está.
  const com = (padrao) => new Acesso(pessoa, true, estrutura(), new Map([[`organizacao:${O1}`, { individual: null, grupo: null, padrao }]]));
  const status = (promessa) => promessa.then(() => 0, (e) => (e instanceof ErroApi ? e.status : `erro (${e?.message ?? e})`));

  const regras = Object.entries(REGRAS).flatMap(([rota, metodos]) => Object.entries(metodos).map(([metodo, regra]) => ({ rota, metodo, regra })));
  const chave = ({ rota, metodo }) => `${rota} ${metodo}`, pedeConsultar = ({ regra }) => Array.isArray(regra) && regra[1] === 'consultar';
  const consultarFora = regras.filter((r) => pedeConsultar(r) && !r.rota.startsWith('biblioteca/')).map(chave);
  confere('consultar só é exigido nas rotas da Biblioteca', consultarFora.length === 0 && regras.some(pedeConsultar), consultarFora);
  /** Chama a regra de cada rota e método com o acesso dado: `rota método` → 0 (passou), o status da recusa ou "livre". */
  const percorrer = async (acesso) => {
    const veio = new Map();
    for (const { rota, metodo, regra } of regras) {
      let primeiro = true;
      const endereco = '/api/' + rota.replace(/\[[^\]]+\]/g, () => { const id = primeiro && Array.isArray(regra) ? ID[regra[0]] : QUALQUER; primeiro = false; return id; });
      const achada = regraDe(endereco, metodo);
      const r = achada.regra === regra ? await status(conferirRegra(achada.regra, achada.id, acesso, pessoa)) : 'a regra de outra rota';
      veio.set(`${rota} ${metodo}`, regra === 'livre' && r === 0 ? 'livre' : r);
    }
    return veio;
  };
  const diferencas = (veio, esperado) => regras.flatMap(({ rota, metodo, regra }) => {
    const v = veio.get(`${rota} ${metodo}`), e = esperado(regra);
    return v === e ? [] : [`${rota} ${metodo}: veio ${v}, esperado ${e}`];
  });

  try {
    Object.assign(process.env, variaveis);
    globalThis.fetch = async (alvo) => {
      pedidos++;
      const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo), tabela = url.pathname.split('/').pop();
      if (url.host !== 'banco.test' || !BANCO[tabela]) throw new Error(`leitura que o banco de mentira não conhece: ${url.host} ${tabela}`);
      const achadas = BANCO[tabela].filter((l) => url.searchParams.get('id') === `eq.${l.id}` && url.searchParams.get('tenant_id') === `eq.${TENANT_PADRAO}`);
      return new Response(JSON.stringify(achadas), { status: 200, headers: { 'content-type': 'application/json' } });
    };

    // O que a regra responde a quem só consulta.
    const esperado = (regra) => (regra === 'livre' ? 'livre' : regra === 'admin' || 'algum' in regra ? 403 : regra[1] === 'consultar' ? 0 : 404);
    const veio = await percorrer(com('leitor_biblioteca'));
    const falhas = diferencas(veio, esperado);
    confere('toda regra com recurso responde 404, menos consultar', falhas.length === 0, falhas);
    confere('as rotas da Biblioteca passam', ['biblioteca/processos/[id]', 'biblioteca/pops/[id]', 'biblioteca/pops/[id]/pdf'].every((r) => veio.get(`${r} GET`) === 0));
    // Sem isto, um recurso que faltasse no banco de mentira também responderia 404, e o teste passaria sem provar nada.
    const doGestor = diferencas(await percorrer(com('gestor')), (regra) => (regra === 'livre' ? 'livre' : regra === 'admin' ? 403 : 0));
    confere('nos mesmos endereços, quem é Gestor passa em tudo o que não é só de administrador', doGestor.length === 0, doGestor);

    // O papel novo não soma nada a uma tarefa: fora da Biblioteca, a resposta é a de quem tem a mesma tarefa e nenhum papel.
    const TAREFAS = {
      'responsável pelo POP': (e) => { e.pops.get(Q1).responsavel = EU; },
      'valida o POP': (e) => { e.pops.get(Q1).validador = EU; },
      'confirma as regras': (e) => { e.processos.get(P1).confirmador = EU; },
      'convidada para a conversa': () => { BANCO.entrevistas[0].entrevistado_id = EU; },
    };
    for (const [tarefa, dar] of Object.entries(TAREFAS)) {
      const comTarefa = (concessoes) => { const e = estrutura(); dar(e); return new Acesso(pessoa, true, e, new Map(concessoes)); };
      let comPapel, semPapel;
      try {
        comPapel = await percorrer(comTarefa([[`organizacao:${O1}`, { individual: null, grupo: null, padrao: 'leitor_biblioteca' }]]));
        semPapel = await percorrer(comTarefa([]));
      } finally { BANCO.entrevistas[0].entrevistado_id = OUTRA; }
      const doIncflow = regras.filter((r) => !pedeConsultar(r)).map(chave);
      const somadas = doIncflow.filter((r) => comPapel.get(r) !== semPapel.get(r)).map((r) => `${r}: ${comPapel.get(r)}, sem o papel ${semPapel.get(r)}`);
      // A tarefa abre alguma coisa: sem isto, a comparação seria entre duas pessoas sem acesso.
      confere(`leitor da biblioteca, ${tarefa}: passa só onde a tarefa deixa`, somadas.length === 0 && doIncflow.some((r) => comPapel.get(r) === 0), somadas);
    }

    esquecerAcessos(); pedidos = 0;
    const semBanco = [await status(guardar('/api/icones', 'GET', pessoa)), await status(guardar('/api/pessoas', 'GET', pessoa)), await status(guardar('/api/pessoas', 'GET', { ...pessoa, nivel: 'admin' })), await status(guardar('/api/nao-existe', 'GET', pessoa))];
    confere('o porteiro resolve as rotas livres, as de administrador e as sem regra sem ler o banco', semBanco.join() === '0,403,0,403' && pedidos === 0, { semBanco, pedidos });
  } finally {
    globalThis.fetch = rede;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
  }

  const livres = regras.filter((r) => r.regra === 'livre').map((r) => `${r.rota} ${r.metodo}`);
  const semClasse = livres.filter((r) => !Object.hasOwn(CLASSES, LIVRES[r] ?? ''));
  const sobrando = Object.keys(LIVRES).filter((r) => !livres.includes(r));
  confere('toda rota livre diz o que quem só consulta recebe', semClasse.length === 0 && sobrando.length === 0, { semClasse, sobrando });
  const semChamada = livres.filter((r) => {
    const [rota, metodo] = r.split(' '), chamada = CLASSES[LIVRES[r]];
    return chamada && !chamada.test(trechoDo(metodo, ler(`app/api/${rota}/route.ts`)));
  }).map((r) => `${r}: ${LIVRES[r]}`);
  confere('as rotas livres que filtram ou exigem fazem isso no próprio método', semChamada.length === 0, semChamada);

  // Ter papel não é ver no INCFlow: quem só consulta também tem papel. Fora do controle de acesso, o certo é perguntar por
  // `visivel` ou `pode`. Cada uso entra na lista, então um segundo uso no mesmo arquivo também aparece. O segundo uso
  // permitido é o da tela que mostra quem tem papel em cada documento (decisão 334): ela não libera nada.
  const usosDePapel = ['lib', 'app'].flatMap(codigoDe).filter((f) => f !== 'lib/server/acesso.ts').flatMap((f) => [...ler(f).matchAll(/\.papel\(/g)].map(() => f));
  confere('papel() fora do controle de acesso: só a Biblioteca e a consulta de quem acessa', usosDePapel.join() === 'lib/server/biblioteca.ts,lib/server/quem-acessa.ts', usosDePapel);
  // Quem consulta não vê o INCFlow: fora da Biblioteca, `consulta` deixaria passar quem só tem o papel novo.
  const PODEM_CONSULTAR = ['lib/server/acesso.ts', 'lib/server/biblioteca.ts'];
  const usosDeConsulta = ['lib', 'app'].flatMap(codigoDe).filter((f) => /\.consulta\(/.test(ler(f)) && !PODEM_CONSULTAR.includes(f));
  confere('consulta() só no controle de acesso e na Biblioteca', usosDeConsulta.length === 0, usosDeConsulta);
}
