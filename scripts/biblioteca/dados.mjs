// Dados fictícios em comum das conferências da Biblioteca. Nenhuma empresa ou pessoa real.
// Quem muda um valor aqui muda o que as outras partes esperam: `catalogoDeExemplo` é escrito à mão, de propósito, para
// conferir `montarCatalogo` sem repetir a conta dele.
import { enderecoNaBiblioteca } from '../../lib/biblioteca/enderecos.ts';

// --- Ids ---

const id = (grupo, n) => `${grupo}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const O1 = id(1, 1), O2 = id(1, 2);
export const A1 = id(2, 1), A2 = id(2, 2), A_VAZIA = id(2, 3), A_DA_O2 = id(2, 4);
export const P1 = id(3, 1), P2 = id(3, 2), P_ARQUIVADO = id(3, 3), P_DA_O2 = id(3, 4);
/** Um processo que não está em `linhas`. */
export const P_FORA = id(3, 99);
export const Q1 = id(4, 1), Q2 = id(4, 2), Q_RASCUNHO = id(4, 3), Q_ARQUIVADO = id(4, 4);

/** Os códigos que P1 e Q1 tinham quando foram publicados: hoje são outros. */
export const CODIGO_ANTIGO_P1 = 'AB12-CD34', CODIGO_ANTIGO_Q1 = 'EF56-GH78';

// --- Catálogo ---

/** O ícone escolhido para `A1`, como fica guardado (o desenho é inventado). As outras áreas estão sem ícone. */
export const ICONE_DE_COMPRAS = { nome: 'shopping-cart', cor: null, nos: [['path', { d: 'M3 3h2' }]] };

/** As linhas do banco (`LinhasDoCatalogo`), fora da ordem alfabética, para a ordenação ser conferida. */
export const linhas = {
  organizacoes: [{ id: O2, nome: 'Outra Empresa' }, { id: O1, nome: 'Empresa Exemplo' }],
  areas: [
    { id: A1, nome: 'Compras', descricao: 'Compra de materiais e serviços.', organizacao_id: O1, icone: ICONE_DE_COMPRAS },
    { id: A2, nome: 'Almoxarifado', descricao: 'Recebimento e guarda de materiais.', organizacao_id: O1 },
    { id: A_VAZIA, nome: 'Jurídico', descricao: 'Contratos e pareceres.', organizacao_id: O1 },
    { id: A_DA_O2, nome: 'Vendas', descricao: 'Atendimento e propostas.', organizacao_id: O2 },
  ],
  processos: [
    { id: P2, codigo: 'PR-CCC-DDD-333', nome: 'Recebimento', area_id: A2, arquivado_em: null, publicacao: null },
    {
      id: P1, codigo: 'PR-AAA-BBB-222', nome: 'RASCUNHO compra', area_id: A1, arquivado_em: null,
      publicacao: { nome: 'Compra de materiais', codigo: CODIGO_ANTIGO_P1, descricao: 'Atende os pedidos de material.', versao: '1.2.0', publicado_em: '2026-12-10T13:00:00.000Z' },
    },
    {
      id: P_ARQUIVADO, codigo: 'PR-EEE-FFF-444', nome: 'Compra por telefone', area_id: A1, arquivado_em: '2026-11-20T13:00:00.000Z',
      publicacao: { nome: 'Compra por telefone', codigo: 'PR-EEE-FFF-444', descricao: 'Forma antiga de comprar.', versao: '1.0.0', publicado_em: '2026-10-05T13:00:00.000Z' },
    },
    {
      id: P_DA_O2, codigo: 'PR-GGG-HHH-555', nome: 'Proposta comercial', area_id: A_DA_O2, arquivado_em: null,
      publicacao: { nome: 'Proposta comercial', codigo: 'PR-GGG-HHH-555', descricao: 'Da consulta do cliente ao envio da proposta.', versao: '1.0.0', publicado_em: '2026-12-01T13:00:00.000Z' },
    },
  ],
  pops: [
    {
      id: Q2, codigo: 'PO-GGG-HHH-555', processo_id: P2, status: 'publicado', arquivado_em: null, versao: '1.0.0',
      publicacao: { nome: 'Conferir entrega do fornecedor', codigo: 'PO-GGG-HHH-555', identificacao: 'ALMX-001', publicado_em: '2026-12-05T13:00:00.000Z', objetivo: 'Conferir se a entrega está de acordo com o pedido.' },
    },
    {
      id: Q1, codigo: 'PO-EEE-FFF-444', processo_id: P1, status: 'publicado', arquivado_em: null, versao: '2.0.0',
      publicacao: { nome: 'Abrir pedido de compra no sistema', codigo: CODIGO_ANTIGO_Q1, identificacao: 'COMP-001', publicado_em: '2026-12-15T13:00:00.000Z', objetivo: 'Registrar o pedido de compra com todos os dados.' },
    },
    { id: Q_RASCUNHO, codigo: 'PO-JJJ-KKK-666', processo_id: P1, status: 'rascunho', arquivado_em: null, versao: '0.1.0', publicacao: null },
    {
      id: Q_ARQUIVADO, codigo: 'PO-LLL-MMM-777', processo_id: P_ARQUIVADO, status: 'publicado', arquivado_em: null, versao: '1.0.0',
      publicacao: { nome: 'Pedir por telefone', codigo: 'PO-LLL-MMM-777', identificacao: 'COMP-002', publicado_em: '2026-10-06T13:00:00.000Z', objetivo: 'Fazer o pedido por telefone.' },
    },
  ],
};

const P_COTACAO = id(3, 11);
const processoExtra = (n, letra, nome, descricao, dia) => ({
  id: id(3, 10 + n), codigo: `PR-${letra.repeat(3)}-${letra.repeat(3)}-222`, nome, area_id: A1, arquivado_em: null,
  publicacao: { nome, codigo: `PR-${letra.repeat(3)}-${letra.repeat(3)}-222`, descricao, versao: '1.0.0', publicado_em: `2026-11-${dia}T13:00:00.000Z` },
});
/** As mesmas linhas, com seis processos publicados em `A1` (o arquivado não conta). */
export const linhasComSeis = {
  ...linhas,
  processos: [
    ...linhas.processos,
    processoExtra(1, 'N', 'Cotação de preços', 'Compara os preços dos fornecedores.', '02'),
    processoExtra(2, 'P', 'Cadastro de fornecedores', 'Inclui e atualiza os fornecedores.', '03'),
    processoExtra(3, 'Q', 'Avaliação de fornecedores', 'Avalia as entregas de cada fornecedor.', '04'),
    processoExtra(4, 'R', 'Devolução ao fornecedor', 'Devolve o material com defeito.', '05'),
    processoExtra(5, 'S', 'Renovação de contratos', 'Acompanha o vencimento dos contratos.', '06'),
  ],
};

const popQ1NoCatalogo = {
  id: Q1, codigo: 'PO-EEE-FFF-444', codigo_publicado: CODIGO_ANTIGO_Q1, identificacao: 'COMP-001', nome: 'Abrir pedido de compra no sistema', processo_id: P1, area_id: A1,
  resumo: 'Registrar o pedido de compra com todos os dados.', versao: '2.0.0', publicado_em: '2026-12-15T13:00:00.000Z',
};
const popQ2NoCatalogo = {
  id: Q2, codigo: 'PO-GGG-HHH-555', codigo_publicado: null, identificacao: 'ALMX-001', nome: 'Conferir entrega do fornecedor', processo_id: P2, area_id: A2,
  resumo: 'Conferir se a entrega está de acordo com o pedido.', versao: '1.0.0', publicado_em: '2026-12-05T13:00:00.000Z',
};
/** O `Catalogo` de `linhas` para quem consulta tudo, sem pedir organização nem área. */
export const catalogoDeExemplo = {
  organizacoes: [{ id: O1, nome: 'Empresa Exemplo' }, { id: O2, nome: 'Outra Empresa' }],
  organizacao: { id: O1, nome: 'Empresa Exemplo' },
  areas: [
    { id: A2, nome: 'Almoxarifado', descricao: 'Recebimento e guarda de materiais.', icone: null },
    { id: A1, nome: 'Compras', descricao: 'Compra de materiais e serviços.', icone: ICONE_DE_COMPRAS },
  ],
  processos: [
    { id: P1, codigo: 'PR-AAA-BBB-222', codigo_publicado: CODIGO_ANTIGO_P1, nome: 'Compra de materiais', area_id: A1, publicado: true, resumo: 'Atende os pedidos de material.', versao: '1.2.0', publicado_em: '2026-12-10T13:00:00.000Z', pops: 1 },
    { id: P2, codigo: 'PR-CCC-DDD-333', codigo_publicado: null, nome: 'Recebimento', area_id: A2, publicado: false, resumo: '', versao: null, publicado_em: null, pops: 1 },
  ],
  pops: [popQ1NoCatalogo, popQ2NoCatalogo],
};

// --- Processos, como a página recebe (`ProcessoDaBiblioteca`) ---

const organizacao = { id: O1, nome: 'Empresa Exemplo' };
const compras = { id: A1, nome: 'Compras' }, almoxarifado = { id: A2, nome: 'Almoxarifado' };
const rotuloQ1 = 'POP COMP-001 · Abrir pedido de compra no sistema';

/** Publicado, com tudo: etapas, atividades, fluxograma, POP, um processo que vem depois e uma referência no texto. */
export const processoDeExemplo = {
  id: P1, nome: 'Compra de materiais', codigo: 'PR-AAA-BBB-222', publicado: true, organizacao, area: compras,
  descricao: `<p>Atende os pedidos de material.</p><p>Para registrar o pedido, veja <a data-ref="pop:${Q1}" data-rel="consulta">${rotuloQ1}</a>.</p>`,
  versao: '1.2.0', publicado_em: '2026-12-10T13:00:00.000Z',
  etapas: [
    { nome: 'Receber o pedido', equipe: 'Comprador', onde: 'Compras', texto: 'Confere se o pedido tem a descrição e a quantidade do material.', subetapas: [] },
    {
      nome: 'Comprar o material', equipe: 'Comprador', onde: 'Compras', texto: 'Escolhe o fornecedor e registra a compra.',
      subetapas: [
        { nome: 'Abrir o pedido de compra', equipe: 'Comprador', texto: 'Registra o pedido no sistema.' },
        { nome: 'Aprovar o valor', equipe: 'Analista financeiro', onde: 'Financeiro', texto: '' },
      ],
    },
    { nome: 'Acompanhar a entrega', equipe: 'Comprador', texto: 'Confirma o prazo com o fornecedor.', subetapas: [] },
  ],
  tem_fluxograma: true, pops: [popQ1NoCatalogo],
  anteriores: [], posteriores: [{ id: P_COTACAO, nome: 'Cotação de preços', area: 'Compras' }],
  referencias: {
    [`pop:${Q1}`]: {
      tipo: 'pop', id: Q1, nome: 'Abrir pedido de compra no sistema', identificacao: 'COMP-001', codigo: 'PO-EEE-FFF-444',
      rotulo: rotuloQ1, situacao: 'ok', publico: true, url_publica: enderecoNaBiblioteca('pop', Q1),
    },
  },
  pode_editar: true,
};

/** Não publicado: só o nome, a área e o POP publicado dele. */
export const processoNaoPublicado = {
  id: P2, nome: 'Recebimento', codigo: 'PR-CCC-DDD-333', publicado: false, organizacao, area: almoxarifado,
  descricao: '', versao: null, publicado_em: null, etapas: [], tem_fluxograma: false, pops: [popQ2NoCatalogo],
  anteriores: [], posteriores: [], referencias: {}, pode_editar: false,
};

/** Publicado antes do versionamento, das etapas e das conexões. */
export const processoAntigo = {
  id: id(3, 5), nome: 'Controle de estoque', codigo: 'PR-TTT-UUU-888', publicado: true, organizacao, area: almoxarifado,
  descricao: 'Mantém o saldo dos materiais em dia.', versao: null, publicado_em: '2026-03-02T13:00:00.000Z', etapas: [], tem_fluxograma: false, pops: [],
  anteriores: [], posteriores: [], referencias: {}, pode_editar: false,
};

// --- POPs, como a página recebe (`PopDaBiblioteca`) ---

const ARQUIVO = id(6, 1);
const TELA_1 = 'exemplo/tela-1.png', TELA_2 = 'exemplo/tela-2.png';

/** Com tudo: duas telas, um arquivo ligado à primeira etapa, tempo e frequência. */
export const popDeExemplo = {
  id: Q1, nome: 'Abrir pedido de compra no sistema', codigo: 'PO-EEE-FFF-444', identificacao: 'COMP-001', versao: '2.0.0', publicado_em: '2026-12-15T13:00:00.000Z',
  organizacao, area: compras, processo: { id: P1, nome: 'Compra de materiais', publicado: true },
  conteudo: {
    area: 'Compras', executor: 'Comprador', objetivo: 'Registrar o pedido de compra com todos os dados.',
    envolvidos: [{ area: 'Compras', cargo: 'Comprador' }, { area: 'Financeiro', cargo: 'Analista financeiro' }],
    procedimentos: [
      {
        nome: 'Preencher o pedido', arquivos: [ARQUIVO],
        passos: [
          { texto: '<p>Abra a tela <strong>Pedidos de compra</strong> e escolha <strong>Novo pedido</strong>.</p>', imagem_caminho: TELA_1, imagem_largura: 1280, imagem_altura: 720 },
          { texto: 'Informe o material, a quantidade e o prazo.', imagem_caminho: TELA_2, imagem_largura: 800, imagem_altura: 1000 },
        ],
      },
      { nome: 'Enviar para aprovação', passos: [{ texto: 'Confira os dados e envie o pedido para aprovação.' }] },
    ],
    tempo: { dias: 0, horas: 0, minutos: 20 }, frequencia: { vezes: 2, por: 'semana' },
  },
  imagens: { [TELA_1]: 'https://imagens.exemplo.test/tela-1.png', [TELA_2]: 'https://imagens.exemplo.test/tela-2.png' },
  arquivos: [{ id: ARQUIVO, nome: 'modelo-de-pedido.pdf', descricao: 'Modelo de pedido de compra', tipo: 'application/pdf', tamanho: 245760, validade: null }],
  outros: [], referencias: {}, pode_editar: false,
};

/** Sem telas nem arquivos, de um processo ainda não publicado. */
export const popSemArquivos = {
  id: Q2, nome: 'Conferir entrega do fornecedor', codigo: 'PO-GGG-HHH-555', identificacao: 'ALMX-001', versao: '1.0.0', publicado_em: '2026-12-05T13:00:00.000Z',
  organizacao, area: almoxarifado, processo: { id: P2, nome: 'Recebimento', publicado: false },
  conteudo: {
    area: 'Almoxarifado', executor: 'Almoxarife', objetivo: 'Conferir se a entrega está de acordo com o pedido.',
    envolvidos: [{ area: 'Almoxarifado', cargo: 'Almoxarife' }],
    procedimentos: [{ nome: 'Conferir a entrega', passos: [{ texto: 'Compare a nota fiscal com o pedido.' }, { texto: 'Conte os volumes e registre o recebimento.' }] }],
  },
  imagens: {}, arquivos: [], outros: [], referencias: {}, pode_editar: false,
};
