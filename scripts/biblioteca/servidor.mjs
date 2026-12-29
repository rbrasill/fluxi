// O servidor da Biblioteca (lib/server/biblioteca.ts) com um banco de mentira: quem consulta o quê, e o que nunca sai.
// O banco responde no lugar da rede (`fetch`), com as linhas fictícias de dados.mjs. A classe `Acesso` é a de verdade.
import { isDeepStrictEqual } from 'node:util';
import { GET as rotaDoSvg } from '../../app/api/biblioteca/processos/[id]/svg/route.ts';
import { Acesso } from '../../lib/server/acesso.ts';
import { popPublico } from '../../lib/server/publicacao.ts';
import { abrirArquivo, catalogo, indice, pdfDoPop, pdfDoProcesso, pop, processo, svgDoProcesso } from '../../lib/server/biblioteca.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';
import {
  A1, A2, A_DA_O2, CODIGO_ANTIGO_P1, CODIGO_ANTIGO_Q1, O1, O2, P1, P2, P_ARQUIVADO, P_DA_O2, P_FORA, Q1, Q2, Q_ARQUIVADO, Q_RASCUNHO, linhas as linhasComuns,
} from './dados.mjs';

const EU = '50000000-0000-4000-8000-000000000001';
const ARQUIVO = '60000000-0000-4000-8000-000000000001';
const ARQUIVO_FORA = '60000000-0000-4000-8000-000000000002';
const POP_DE_OUTRO_CLIENTE = '40000000-0000-4000-8000-000000000098';
const PROCESSO_DE_OUTRO_CLIENTE = '30000000-0000-4000-8000-000000000098';
const OUTRO_CLIENTE = '70000000-0000-4000-8000-000000000001';

// Além das linhas em comum: um processo publicado antes do versionamento e dois POPs de acesso restrito em P2.
const P_ANTIGO = '30000000-0000-4000-8000-000000000097';
const Q_RESTRITO = '40000000-0000-4000-8000-000000000097', Q_RESTRITO_2 = '40000000-0000-4000-8000-000000000096';
const popRestrito = (id, codigo, nome, identificacao) => ({
  id, codigo, processo_id: P2, status: 'publicado', arquivado_em: null, versao: '1.0.0',
  publicacao: { nome, codigo, identificacao, publicado_em: '2026-12-06T13:00:00.000Z', objetivo: 'Assunto reservado.' },
});
const linhas = {
  ...linhasComuns,
  processos: [...linhasComuns.processos, {
    id: P_ANTIGO, codigo: 'PR-TTT-UUU-888', nome: 'RASCUNHO estoque', area_id: A2, arquivado_em: null,
    publicacao: { nome: 'Controle de estoque', codigo: 'TT12-UU34', descricao: 'Mantém o saldo em dia.', publicado_em: '2026-03-02T13:00:00.000Z' },
  }],
  // A ordem por nome é o contrário da ordem por identificação.
  pops: [...linhasComuns.pops, popRestrito(Q_RESTRITO, 'PO-RRR-SSS-111', 'Apurar avaria', 'ALMX-003'), popRestrito(Q_RESTRITO_2, 'PO-RRR-SSS-222', 'Bloquear lote', 'ALMX-002')],
};

// --- As linhas do banco: o publicado e, ao lado, o que está em trabalho e nunca pode sair ---

const DE_TRABALHO = 'TRABALHO';
const NOME_ATUAL = 'NOME ATUAL SECRETO';
const referencia = (tipo, id, rotulo) => `<a data-ref="${tipo}:${id}" data-rel="consulta">${rotulo}</a>`;
const comum = { tenant_id: TENANT_PADRAO, link_publico: 'link', link_publico_ativo: false };

function tabelas() {
  const areas = linhas.areas.map((a) => ({ ...a, tenant_id: TENANT_PADRAO, organizacao: linhas.organizacoes.find((o) => o.id === a.organizacao_id) }));

  const processos = linhas.processos.map((p) => ({
    ...comum,
    ...p,
    descricao: DE_TRABALHO,
    publicado_em: p.publicacao?.publicado_em ?? null,
    area: areas.find((a) => a.id === p.area_id),
    publicacao: p.publicacao && {
      ...p.publicacao,
      versao_hash: 'h',
      ...(p.id === P_ANTIGO ? {} : { fluxograma: { nome: 'Fluxo', link_publico: 'link', atualizado_em: p.publicacao.publicado_em } }),
    },
    publicacao_svg: p.publicacao && p.id !== P_ANTIGO ? '<svg/>' : null,
  }));
  const p1 = processos.find((p) => p.id === P1);
  Object.assign(p1.publicacao, {
    descricao: `<p>${referencia('processo', P_DA_O2, 'proposta salva no texto')} ${referencia('pop', Q2, 'entrega salva no texto')}</p>`,
    // O segundo não está publicado: não pode aparecer para ninguém.
    conexoes: { anteriores: [{ id: P_DA_O2, nome: 'nome antigo', area: null, organizacao: null }], posteriores: [{ id: P2, nome: 'nome antigo', area: null, organizacao: null }] },
    etapas: [{ nome: 'Receber o pedido', equipe: 'Comprador', texto: '', subetapas: [] }],
  });

  const pops = linhas.pops.map((o) => ({
    ...comum,
    ...o,
    nome: NOME_ATUAL,
    identificacao: 'SECRETO',
    publicado_em: o.publicacao?.publicado_em ?? null,
    conteudo: { objetivo: DE_TRABALHO, procedimentos: [] },
    processo: processos.find((p) => p.id === o.processo_id),
    publicacao: o.publicacao && {
      ...o.publicacao,
      versao: o.versao, versao_hash: 'h', autor: '', criado_em: '2026-10-01', historico: [],
      arquivos: o.id === Q1 ? [{ id: ARQUIVO, nome: 'tabela.pdf', descricao: 'Tabela de prazos' }] : [],
      conteudo: { objetivo: `<p>${referencia('pop', Q2, 'entrega salva no texto')}</p>`, procedimentos: [{ nome: 'Abrir', passos: [{ texto: 'Abra o sistema.' }] }], envolvidos: [], executor: 'Comprador' },
    },
  }));

  // Documentos publicados de outro cliente, no mesmo banco.
  processos.push({ ...p1, id: PROCESSO_DE_OUTRO_CLIENTE, tenant_id: OUTRO_CLIENTE });
  pops.push({ ...pops.find((o) => o.id === Q1), id: POP_DE_OUTRO_CLIENTE, tenant_id: OUTRO_CLIENTE });

  const organizacoes = linhas.organizacoes.map((o) => ({ ...o, tenant_id: TENANT_PADRAO }));
  return { organizacoes, areas, processos, pops };
}

// --- O banco de mentira ---

const REMOVIDO = 'fora_da_biblioteca_em';

/** Confere um filtro do endereço ("eq.x", "in.(x,y)" ou "is.null"). Outro tipo de filtro é erro: o teste não o conhece. */
function passa(valor, filtro) {
  if (filtro === 'is.null') return valor == null;
  if (filtro.startsWith('eq.')) return String(valor) === filtro.slice(3);
  if (filtro.startsWith('in.(')) return filtro.slice(4, -1).split(',').includes(String(valor));
  throw new Error(`filtro que o banco de mentira não conhece: ${filtro}`);
}

/** Os campos de dentro da publicação ("pub_nome:publicacao->>nome"). A linha volta inteira: se o servidor deixar passar algo, aparece. */
function comApelidos(linha, campos) {
  const saida = { ...linha };
  for (const [, apelido, caminho] of campos.matchAll(/(\w+):publicacao((?:->>?\w+)+)/g)) {
    saida[apelido] = caminho.match(/\w+/g).reduce((v, chave) => v?.[chave] ?? null, linha.publicacao);
  }
  // A marca de removido só vem se foi pedida, na linha e no processo de dentro dela: esquecer de pedir faz falta aqui também.
  const deDentro = campos.match(/processo:processos\((.*)\)/)?.[1] ?? '';
  if (!campos.replace(deDentro, '').includes(REMOVIDO)) delete saida[REMOVIDO];
  if (saida.processo && !deDentro.includes(REMOVIDO)) { saida.processo = { ...saida.processo }; delete saida.processo[REMOVIDO]; }
  return saida;
}

function bancoDeMentira(pedidos, dados = tabelas(), estado = {}) {
  return async (alvo) => {
    const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo);
    if (url.host !== 'banco.test') throw new Error(`pedido fora do banco de mentira: ${url.host}`);
    const tabela = url.pathname.split('/').pop();
    const campos = url.searchParams.get('select') ?? '';
    const filtros = [...url.searchParams].filter(([nome]) => !['select', 'order', 'offset', 'limit'].includes(nome));
    pedidos.push({ tabela, campos, filtros: Object.fromEntries(filtros) });
    if (estado.semColuna && campos.includes(REMOVIDO)) return new Response(JSON.stringify({ code: '42703', message: `column ${tabela}.${REMOVIDO} does not exist` }), { status: 400, headers: { 'content-type': 'application/json' } });
    if (estado.caido && ['processos', 'pops'].includes(tabela)) return new Response(JSON.stringify({ code: 'XX000', message: 'falha de teste' }), { status: 400, headers: { 'content-type': 'application/json' } });
    const achadas = (dados[tabela] ?? []).filter((linha) => filtros.every(([nome, filtro]) => passa(linha[nome], filtro)));
    return new Response(JSON.stringify(achadas.map((linha) => comApelidos(linha, campos))), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

// --- As pessoas ---

// O1 > A1 > P1, de acesso restrito (Q1); O1 > A2 > P2 (Q2 e os dois POPs de acesso restrito) e P_ANTIGO; O2 > A_DA_O2 > P_DA_O2
const doPop = (processo_id, restrito = false) => ({ processo_id, restrito, responsavel: null, validador: null, criador: null });
const estrutura = () => ({
  areas: new Map([[A1, { organizacao_id: O1, restrito: false }], [A2, { organizacao_id: O1, restrito: false }], [A_DA_O2, { organizacao_id: O2, restrito: false }]]),
  processos: new Map([[P1, { area_id: A1, restrito: true, confirmador: null }], [P2, { area_id: A2, restrito: false, confirmador: null }], [P_ANTIGO, { area_id: A2, restrito: false, confirmador: null }], [P_DA_O2, { area_id: A_DA_O2, restrito: false, confirmador: null }]]),
  pops: new Map([[Q1, doPop(P1)], [Q2, doPop(P2)], [Q_RESTRITO, doPop(P2, true)], [Q_RESTRITO_2, doPop(P2, true)]]),
  areasDaOrganizacao: new Map([[O1, [A1, A2]], [O2, [A_DA_O2]]]),
  processosDaArea: new Map([[A1, [P1]], [A2, [P2, P_ANTIGO]], [A_DA_O2, [P_DA_O2]]]),
  popsDoProcesso: new Map([[P1, [Q1]], [P2, [Q2, Q_RESTRITO, Q_RESTRITO_2]]]),
  popComoNivel: true,
});
const pessoa = { id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
/** Uma pessoa com o papel dado em cada lugar, recebido de uma das formas (individual, grupo ou padrão). */
const comPapelEm = (papel, forma, lugares) => new Acesso(pessoa, true, estrutura(), new Map(lugares.map((l) => [l, { individual: null, grupo: null, padrao: null, [forma]: papel }])));
/** Uma pessoa com o papel Leitor em cada lugar dado. */
const leitorEm = (...lugares) => comPapelEm('leitor', 'individual', lugares);

/** "404 POP não encontrado" quando recusa; "passou" quando não. */
const resposta = (chamada) => chamada().then(() => 'passou', (e) => `${e.status} ${e.message}`);
const SEM_PROCESSO = '404 Processo não encontrado';
const SEM_POP = '404 POP não encontrado';
const SEM_ARQUIVO = '404 Arquivo não encontrado.';
/** Nada do que está em trabalho aparece na resposta. */
const soPublicado = (dados) => !/TRABALHO|SECRETO|RASCUNHO|url_app/.test(JSON.stringify(dados));

async function conferir(confere, pedidos) {
  const semNada = leitorEm();
  const soDoPop = leitorEm(`pop:${Q1}`);
  const daOrganizacao = leitorEm(`organizacao:${O1}`);
  const deTudo = leitorEm(`organizacao:${O1}`, `organizacao:${O2}`, `processo:${P1}`);
  const admin = new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null);
  const modoAntigo = new Acesso(pessoa, false, null, null); // antes dos papéis: todo mundo consulta tudo

  // Quem não consulta recebe "não encontrado", igual ao que não existe.
  confere('sem acesso: processo', await resposta(() => processo(semNada, P1)) === SEM_PROCESSO);
  confere('sem acesso: POP', await resposta(() => pop(semNada, Q1)) === SEM_POP);
  confere('sem acesso: PDF do POP', await resposta(() => pdfDoPop(semNada, Q1, 'https://x.test')) === SEM_POP);
  confere('processo restrito: papel na organização não basta', await resposta(() => processo(daOrganizacao, P1)) === SEM_PROCESSO);
  confere('processo restrito: nem para o POP dele', await resposta(() => pop(daOrganizacao, Q1)) === SEM_POP);
  confere('só um POP: não abre outro processo nem outro POP', await resposta(() => processo(soDoPop, P2)) === SEM_PROCESSO && await resposta(() => pop(soDoPop, Q2)) === SEM_POP);

  // Nem o administrador abre o que não existe, está arquivado, é rascunho ou é de outro cliente.
  for (const id of [P_FORA, P_ARQUIVADO, PROCESSO_DE_OUTRO_CLIENTE, 'nao-e-um-id']) {
    confere(`administrador, processo ${id}`, await resposta(() => processo(admin, id)) === SEM_PROCESSO);
    confere(`fluxograma e PDF do processo ${id}`, await resposta(() => svgDoProcesso(id)) === SEM_PROCESSO && await resposta(() => pdfDoProcesso(id)) === SEM_PROCESSO);
  }
  for (const id of [Q_RASCUNHO, Q_ARQUIVADO, POP_DE_OUTRO_CLIENTE, 'nao-e-um-id']) {
    confere(`administrador, POP ${id}`, await resposta(() => pop(admin, id)) === SEM_POP);
    confere(`arquivo do POP ${id}`, await resposta(() => abrirArquivo(id, ARQUIVO)) === SEM_POP);
  }

  // Quem tem papel: tudo o que foi publicado, inclusive ligações com outra organização que a pessoa consulta.
  const completo = await processo(deTudo, P1);
  confere('processo: o publicado', completo.publicado && completo.nome === 'Compra de materiais' && completo.etapas.length === 1 && completo.pops.length === 1 && !completo.pode_editar, completo);
  confere('processo: o código de hoje, não o da publicação', completo.codigo === 'PR-AAA-BBB-222' && completo.pops[0].codigo === 'PO-EEE-FFF-444', completo);
  confere('processo: nada de trabalho', soPublicado(completo), completo);
  confere('processo: vizinho publicado de outra organização, com a área', completo.anteriores.length === 1 && completo.anteriores[0].id === P_DA_O2 && completo.anteriores[0].area === 'Vendas', completo.anteriores);
  confere('processo: vizinho não publicado não aparece', completo.posteriores.length === 0, completo.posteriores);
  confere('processo: referências com o endereço da Biblioteca', completo.referencias[`processo:${P_DA_O2}`]?.url_publica === `/biblioteca/processo/${P_DA_O2}` && completo.referencias[`pop:${Q2}`]?.nome === 'Conferir entrega do fornecedor', completo.referencias);

  // Quem só tem um POP de um processo restrito: o POP e o contexto do processo, sem os vizinhos.
  const contexto = await processo(soDoPop, P1);
  confere('só um POP: o processo dele abre, com esse POP', contexto.publicado && contexto.pops.length === 1 && contexto.pops[0].id === Q1, contexto);
  confere('só um POP: sem processos vizinhos', contexto.anteriores.length === 0 && contexto.posteriores.length === 0, contexto);
  // Aqui a pessoa consulta o vizinho, mas não tem papel no processo: a ligação entre os dois continua fora.
  const comOVizinho = await processo(leitorEm(`pop:${Q1}`, `organizacao:${O2}`), P1);
  confere('só um POP: sem vizinhos, mesmo consultando o vizinho', !!comOVizinho.referencias[`processo:${P_DA_O2}`] && comOVizinho.anteriores.length === 0, comOVizinho.anteriores);
  confere('só um POP: sem referências ao que não consulta, nem o nome delas', Object.keys(contexto.referencias).length === 0 && !JSON.stringify(contexto).includes('Proposta comercial'), contexto);
  confere('só um POP: nada de trabalho no processo', soPublicado(contexto), contexto);
  const oPop = await pop(soDoPop, Q1);
  confere('só um POP: abre com a página pública desligada', oPop.nome === 'Abrir pedido de compra no sistema' && oPop.processo.nome === 'Compra de materiais' && oPop.processo.publicado, oPop);
  confere('POP: o código de hoje, não o da publicação', oPop.codigo === 'PO-EEE-FFF-444', oPop.codigo);
  confere('POP: referência ao que não consulta sai', Object.keys(oPop.referencias).length === 0 && !JSON.stringify(oPop).includes('Conferir entrega'), oPop.referencias);
  confere('POP: nada de trabalho', soPublicado(oPop), oPop);
  const comReferencia = await pop(deTudo, Q1);
  confere('POP: quem consulta o destino recebe o nome publicado', comReferencia.referencias[`pop:${Q2}`]?.nome === 'Conferir entrega do fornecedor' && soPublicado(comReferencia), comReferencia.referencias);

  // POP de acesso restrito: quem não está na lista dele não o encontra, nem na lista nem pelo endereço.
  const ids = (itens) => itens.map((i) => i.id).sort().join();
  const doProcesso2 = (c) => c.processos.find((p) => p.id === P2);
  const semORestrito = await catalogo(daOrganizacao, {});
  confere('POP restrito: fora do catálogo e da contagem do processo', ids(semORestrito.pops) === Q2 && doProcesso2(semORestrito).pops === 1 && !JSON.stringify(semORestrito).includes('Apurar avaria'), semORestrito);
  confere('POP restrito: 404 pelo endereço', await resposta(() => pop(daOrganizacao, Q_RESTRITO)) === SEM_POP && await resposta(() => pdfDoPop(daOrganizacao, Q_RESTRITO, 'https://x.test')) === SEM_POP);
  confere('POP restrito: fora dos outros POPs do processo', (await pop(daOrganizacao, Q2)).outros.length === 0);
  const naLista = leitorEm(`organizacao:${O1}`, `pop:${Q_RESTRITO}`);
  const comORestrito = await catalogo(naLista, {});
  confere('POP restrito: quem está na lista vê esse, e só esse', ids(comORestrito.pops) === ids([{ id: Q2 }, { id: Q_RESTRITO }]) && doProcesso2(comORestrito).pops === 2, comORestrito);
  confere('POP restrito: quem está na lista abre', (await pop(naLista, Q_RESTRITO)).nome === 'Apurar avaria');

  // O catálogo inteiro, com o acesso de verdade.
  confere('catálogo: processo restrito fora, os outros da organização dentro', ids(semORestrito.processos) === ids([{ id: P2 }, { id: P_ANTIGO }]) && ids(semORestrito.organizacoes) === O1, semORestrito);
  const comPapelNoProcesso = await catalogo(leitorEm(`processo:${P2}`), {});
  confere('catálogo: papel só num processo', ids(comPapelNoProcesso.processos) === P2 && ids(comPapelNoProcesso.pops) === Q2 && ids(comPapelNoProcesso.areas) === A2 && doProcesso2(comPapelNoProcesso).pops === 1, comPapelNoProcesso);
  confere('catálogo: sem acesso, vazio', (await catalogo(semNada, {})).organizacao === null);
  const doAdmin = await catalogo(admin, {});
  confere('catálogo: administrador vê tudo o que está publicado', ids(doAdmin.processos) === ids([{ id: P1 }, { id: P2 }, { id: P_ANTIGO }]) && ids(doAdmin.pops) === ids([{ id: Q1 }, { id: Q2 }, { id: Q_RESTRITO }, { id: Q_RESTRITO_2 }]) && doAdmin.organizacoes.length === 2 && doProcesso2(doAdmin).pops === 3, doAdmin);
  confere('catálogo: nada de trabalho', soPublicado(doAdmin), doAdmin);
  confere('catálogo: o código de hoje e o da publicação', doAdmin.processos.find((p) => p.id === P1).codigo_publicado === CODIGO_ANTIGO_P1 && doAdmin.pops.find((o) => o.id === Q1).codigo_publicado === CODIGO_ANTIGO_Q1 && doAdmin.pops.find((o) => o.id === Q2).codigo_publicado === null, doAdmin);
  confere('modo antigo de acesso: o mesmo catálogo do administrador', isDeepStrictEqual(await catalogo(modoAntigo, {}), doAdmin));
  confere('modo antigo de acesso: processo com os vizinhos, e POP', (await processo(modoAntigo, P1)).anteriores[0]?.id === P_DA_O2 && (await pop(modoAntigo, Q_RESTRITO)).id === Q_RESTRITO);

  // Os POPs de um processo vêm pela identificação, não pelo nome.
  const emOrdem = (itens) => itens.map((o) => o.identificacao).join();
  confere('POPs do processo, por identificação', emOrdem((await processo(admin, P2)).pops) === 'ALMX-001,ALMX-002,ALMX-003');
  confere('outros POPs, por identificação', emOrdem((await pop(admin, Q2)).outros) === 'ALMX-002,ALMX-003');

  // Publicação antiga: sem versão, etapas, conexões nem fluxograma.
  const antigo = await processo(daOrganizacao, P_ANTIGO);
  confere('publicação antiga: abre sem o que não existia', antigo.publicado && antigo.nome === 'Controle de estoque' && antigo.codigo === 'PR-TTT-UUU-888' && antigo.versao === null && antigo.publicado_em === '2026-03-02T13:00:00.000Z' && !antigo.tem_fluxograma && [antigo.etapas, antigo.anteriores, antigo.posteriores, antigo.pops].every((l) => l.length === 0), antigo);
  confere('publicação antiga: sem fluxograma e sem etapas para o PDF', await resposta(() => svgDoProcesso(P_ANTIGO)) === SEM_PROCESSO && await resposta(() => pdfDoProcesso(P_ANTIGO)) === '409 Este processo ainda não tem etapas para baixar.');

  // Processo sem publicação: só o caminho até os POPs.
  const semPublicacao = await processo(daOrganizacao, P2);
  confere('processo não publicado: só nome e POPs', !semPublicacao.publicado && semPublicacao.nome === 'Recebimento' && semPublicacao.descricao === '' && semPublicacao.etapas.length === 0 && !semPublicacao.tem_fluxograma && semPublicacao.pops.length === 1 && soPublicado(semPublicacao), semPublicacao);
  confere('processo não publicado: sem fluxograma e sem PDF', await resposta(() => svgDoProcesso(P2)) === SEM_PROCESSO && await resposta(() => pdfDoProcesso(P2)) === SEM_PROCESSO);
  confere('processo publicado: a imagem guardada', await svgDoProcesso(P1) === '<svg/>');
  const imagem = await rotaDoSvg(new Request('https://x.test'), { params: Promise.resolve({ id: P1 }) });
  confere('fluxograma: sem cache, para a publicação nova aparecer logo', imagem.status === 200 && imagem.headers.get('cache-control') === 'private, no-cache' && imagem.headers.get('content-security-policy').startsWith("default-src 'none'"), imagem.status);

  // Arquivo: só o que está na versão publicada, e só se ainda existir (aqui não há cadastro de arquivos).
  confere('arquivo fora da publicação', await resposta(() => abrirArquivo(Q1, ARQUIVO_FORA)) === SEM_ARQUIVO);
  const antes = pedidos.length;
  await resposta(() => abrirArquivo(Q1, ARQUIVO_FORA));
  confere('arquivo fora da publicação: nem procura o cadastro', !pedidos.slice(antes).some((p) => p.tabela === 'pop_arquivos'));
  confere('arquivo publicado que foi excluído', await resposta(() => abrirArquivo(Q1, ARQUIVO)) === SEM_ARQUIVO);

  // PDF: os endereços ficam legíveis no arquivo. A mesma chamada, para pessoas diferentes, dá documentos diferentes.
  const pdf = async (acesso) => Buffer.from((await pdfDoPop(acesso, Q1, 'https://x.test')).arquivo).toString('latin1');
  const doLeitor = await pdf(deTudo);
  const deQuemSoTemOPop = await pdf(soDoPop);
  const linkDaReferencia = `https://x.test/biblioteca/pop/${Q2}`;
  confere('PDF do POP: é um PDF e leva ao fluxograma na Biblioteca', doLeitor.startsWith('%PDF') && doLeitor.includes(`https://x.test/biblioteca/processo/${P1}#fluxograma`));
  confere('PDF do POP: link da referência só para quem consulta o destino', doLeitor.includes(linkDaReferencia) && !deQuemSoTemOPop.includes(linkDaReferencia));
  confere('PDF do POP: nenhum link para as páginas públicas', !doLeitor.includes('https://x.test/p/') && !deQuemSoTemOPop.includes('https://x.test/p/'));
  // O código impresso no documento é o de hoje, o mesmo da página e das listas, e não o do dia da publicação.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const folhas = await getDocument({ data: new Uint8Array((await pdfDoPop(deTudo, Q1, 'https://x.test')).arquivo), useSystemFonts: true }).promise;
  let escrito = '';
  for (let n = 1; n <= folhas.numPages; n++) escrito += (await (await folhas.getPage(n)).getTextContent()).items.map((i) => i.str).join(' ');
  confere('PDF do POP: o código de hoje, não o da publicação', escrito.includes('PO-EEE-FFF-444') && !escrito.includes(CODIGO_ANTIGO_Q1), escrito.slice(0, 300));
  const pdfDasEtapas = await pdfDoProcesso(P1);
  confere('PDF do processo: com o nome publicado', Buffer.from(pdfDasEtapas.arquivo).toString('latin1').startsWith('%PDF') && pdfDasEtapas.nomeArquivo === 'Etapas do processo - Compra de materiais.pdf', pdfDasEtapas.nomeArquivo);

  // As consultas: todas do cliente, e nenhuma por id pede campo de trabalho.
  confere('toda consulta filtra o cliente', pedidos.filter((p) => p.tabela in { pops: 1, processos: 1, areas: 1, organizacoes: 1 }).every((p) => p.filtros.tenant_id === `eq.${TENANT_PADRAO}`));
  const porId = pedidos.filter((p) => ['pops', 'processos'].includes(p.tabela) && p.filtros.id?.startsWith('eq.'));
  confere('consulta por id não pede descrição nem conteúdo de trabalho', porId.length > 0 && porId.every((p) => !/(^|,)(descricao|conteudo|etapas)(,|$)/.test(p.campos)));
}

// Com Leitor da biblioteca num lugar, a pessoa lê na Biblioteca o mesmo que leria com Leitor ali, e nada do INCFlow.
const LUGARES = [
  [], [`organizacao:${O1}`], [`organizacao:${O1}`, `organizacao:${O2}`], [`organizacao:${O1}`, `organizacao:${O2}`, `processo:${P1}`], [`area:${A2}`], [`processo:${P1}`], [`processo:${P2}`],
  [`pop:${Q1}`], [`organizacao:${O1}`, `pop:${Q_RESTRITO}`], [`processo:${P1}`, `organizacao:${O2}`],
];
/** Tudo o que a Biblioteca entrega à pessoa, com a recusa no lugar do que não abre. */
async function oQueLe(acesso) {
  const ou = (chamada) => chamada.catch((e) => `${e.status} ${e.message}`), veio = {};
  for (const org of [null, O1, O2]) { veio[`catálogo ${org}`] = await ou(catalogo(acesso, { org })); veio[`índice ${org}`] = await ou(indice(acesso, { org })); }
  for (const id of [P1, P2, P_ANTIGO, P_DA_O2, P_ARQUIVADO, P_FORA]) veio[`processo ${id}`] = await ou(processo(acesso, id));
  for (const id of [Q1, Q2, Q_RESTRITO, Q_RESTRITO_2, Q_RASCUNHO, Q_ARQUIVADO]) veio[`pop ${id}`] = await ou(pop(acesso, id));
  return veio;
}
async function conferirPapelNovo(confere) {
  const doIncflow = [['organizacao', O1], ['organizacao', O2], ['area', A1], ['area', A2], ['area', A_DA_O2], ['processo', P1], ['processo', P2], ['processo', P_DA_O2], ['pop', Q1], ['pop', Q2], ['pop', Q_RESTRITO]];
  const diferentes = [], editaveis = [], aVista = [];
  let abertos = 0, comVizinhos = 0;
  for (const forma of ['individual', 'grupo', 'padrao']) for (const lugares of LUGARES) {
    const novo = comPapelEm('leitor_biblioteca', forma, lugares), onde = `${forma} ${lugares.join(' + ') || 'nada'}`;
    const doLeitor = await oQueLe(comPapelEm('leitor', forma, lugares)), doNovo = await oQueLe(novo);
    for (const [o, veio] of Object.entries(doNovo)) {
      if (!isDeepStrictEqual(veio, doLeitor[o])) diferentes.push(`${onde}: ${o}`);
      if (typeof veio !== 'object' || !/^(processo|pop) /.test(o)) continue;
      abertos++;
      if (veio.anteriores?.length) comVizinhos++;
      if (veio.pode_editar !== false) editaveis.push(`${onde}: ${o}`);
    }
    aVista.push(...doIncflow.filter(([tipo, id]) => novo.visivel(tipo, id)).map(([tipo, id]) => `${onde}: ${tipo} ${id}`));
  }
  // Sem documentos abertos nem processos vizinhos, a comparação não provaria nada.
  confere('leitor da biblioteca: lê o mesmo que o Leitor nos mesmos lugares', diferentes.length === 0 && abertos > 0 && comVizinhos > 0, { diferentes, abertos, comVizinhos });
  confere('leitor da biblioteca: nenhum documento diz que pode editar', editaveis.length === 0, editaveis);
  confere('leitor da biblioteca: nada à vista no INCFlow', aVista.length === 0, aVista);
}

// Removido da Biblioteca (decisão 332): some das listas e não abre, nem para o administrador e nem com o acervo ainda na memória.
async function conferirRemovidos(confere) {
  const admin = new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null), relogio = Date.now, dados = tabelas(), estado = {}, pedidos = [];
  const mudar = (tabela, id, m) => Object.assign(dados[tabela].find((l) => l.id === id), m);
  const doProcesso = () => ({ página: resposta(() => processo(admin, P1)), imagem: resposta(() => svgDoProcesso(P1)), pdf: resposta(() => pdfDoProcesso(P1)) });
  const doPop = (id) => ({ página: resposta(() => pop(admin, id)), pdf: resposta(() => pdfDoPop(admin, id, 'https://x.test')), arquivo: resposta(() => abrirArquivo(id, ARQUIVO)) });
  const veio = async (rotas) => Object.fromEntries(await Promise.all(Object.entries(rotas).map(async ([k, v]) => [k, await v])));
  const todas = (r, texto) => Object.values(r).every((v) => v === texto);
  let agora = relogio() + 10 * 60_000; // depois do que as outras partes deixaram na memória, e antes de textos.mjs (1 hora)
  try {
    Date.now = () => agora;
    globalThis.fetch = bancoDeMentira(pedidos, dados, estado);
    const antes = await catalogo(admin, {});
    const abertos = [await veio(doProcesso()), await veio(doPop(Q1))];
    confere('removidos: antes, tudo abre', todas(abertos[0], 'passou') && abertos[1].página === 'passou' && abertos[1].pdf === 'passou' && abertos[1].arquivo === SEM_ARQUIVO, abertos);

    // O POP sai sozinho. O acervo ainda é o de antes: a página não espera por ele.
    mudar('pops', Q2, { [REMOVIDO]: '2026-12-20T13:00:00.000Z' });
    confere('POP removido: página, PDF e arquivo, 404 na hora', todas(await veio(doPop(Q2)), SEM_POP), await veio(doPop(Q2)));
    agora += 31_000;
    const semQ2 = await catalogo(admin, {}), indiceSemQ2 = await indice(admin, {});
    confere('POP removido: fora do catálogo, do índice e da contagem', !semQ2.pops.some((o) => o.id === Q2) && semQ2.pops.length === antes.pops.length - 1 && !(`pop:${Q2}` in indiceSemQ2.documentos) && `pop:${Q1}` in indiceSemQ2.documentos, Object.keys(indiceSemQ2.documentos));
    const citando = await processo(admin, P1), popCitando = await pop(admin, Q1);
    confere('POP removido: citado em outro documento, sem link e sem o nome atual', !citando.referencias[`pop:${Q2}`] && !popCitando.referencias[`pop:${Q2}`] && !JSON.stringify([citando, popCitando]).includes('Conferir entrega'), [citando.referencias, popCitando.referencias]);
    confere('POP removido: fora da página do processo e dos outros POPs', !(await processo(admin, P2)).pops.some((o) => o.id === Q2) && !(await pop(admin, Q_RESTRITO)).outros.some((o) => o.id === Q2));

    // O processo leva os POPs dele. O link público não depende da Biblioteca.
    mudar('processos', P1, { [REMOVIDO]: '2026-12-20T13:00:00.000Z' });
    mudar('pops', Q1, { link_publico: 'link-do-q1', link_publico_ativo: true });
    confere('processo removido: página, imagem e PDF, 404 na hora', todas(await veio(doProcesso()), SEM_PROCESSO), await veio(doProcesso()));
    confere('processo removido: os POPs dele também não abrem', todas(await veio(doPop(Q1)), SEM_POP), await veio(doPop(Q1)));
    agora += 31_000;
    const semP1 = await catalogo(admin, {});
    confere('processo removido: fora do catálogo, com os POPs e a área dele', !semP1.processos.some((p) => p.id === P1) && !semP1.pops.some((o) => o.id === Q1) && !semP1.areas.some((a) => a.id === A1), semP1);
    confere('processo removido: o link público do POP continua no ar', (await popPublico('link-do-q1').catch((e) => e)).nome === 'Abrir pedido de compra no sistema');

    // De volta: quem abre na hora já vê o documento completo, sem esperar o acervo da memória, que ainda é o de antes. É o que
    // acontece noutra instância do servidor, que não soube da mudança.
    mudar('processos', P1, { [REMOVIDO]: null });
    confere('processo de volta: abre na hora com os POPs dele', (await processo(admin, P1)).pops.map((o) => o.id).join() === Q1);
    mudar('pops', Q2, { [REMOVIDO]: null });
    const deVolta = await pop(admin, Q2);
    confere('POP de volta: abre na hora com os outros POPs e no processo', deVolta.id === Q2 && deVolta.outros.length === 2 && (await processo(admin, P2)).pops.some((o) => o.id === Q2), deVolta.outros);
    const lidos = pedidos.length; await processo(admin, P1); await pop(admin, Q2);
    confere('de volta: com o acervo novo na memória, ele não é lido outra vez', !pedidos.slice(lidos).some((p) => p.tabela === 'organizacoes'));
    confere('de volta: o mesmo catálogo de antes, e tudo abre', isDeepStrictEqual(await catalogo(admin, {}), antes) && todas(await veio(doProcesso()), 'passou') && (await veio(doPop(Q1))).página === 'passou');

    // Sem a migração 0052, a Biblioteca é a de hoje; outra falha do banco não vira "não encontrado".
    estado.semColuna = true; agora += 31_000;
    confere('sem a coluna: o mesmo catálogo, e tudo abre', isDeepStrictEqual(await catalogo(admin, {}), antes) && todas(await veio(doProcesso()), 'passou') && (await veio(doPop(Q1))).página === 'passou');
    estado.semColuna = false; estado.caido = true;
    const falhas = await Promise.all([() => svgDoProcesso(P1), () => abrirArquivo(Q1, ARQUIVO)].map((f) => f().then(() => null, (e) => e.code)));
    confere('outra falha do banco continua sendo falha', falhas.every((c) => c === 'XX000'), falhas);
  } finally { Date.now = relogio; }
}

export default async function (confere) {
  // Sem o segredo do login, a rota roda no modo aberto do desenvolvimento.
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', INC_AUTH_SECRET: '' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const redeDeVerdade = globalThis.fetch;
  const pedidos = [];
  try {
    Object.assign(process.env, variaveis);
    globalThis.fetch = bancoDeMentira(pedidos);
    await conferir(confere, pedidos);
    await conferirPapelNovo(confere);
    await conferirRemovidos(confere);
  } finally {
    globalThis.fetch = redeDeVerdade;
    for (const [nome, valor] of Object.entries(antes)) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
  }
}
