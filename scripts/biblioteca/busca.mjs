// A busca da Biblioteca (lib/biblioteca/busca.ts): nome, código, identificação, processo do POP, área e o texto de dentro.
import { buscar, casa, norm, realcar, codigoAchado, trecho } from '../../lib/biblioteca/busca.ts';
import { partesDoPop, partesDoProcesso, chaveDoDocumento } from '../../lib/biblioteca/indice.ts';
import { A1, CODIGO_ANTIGO_P1, CODIGO_ANTIGO_Q1, O1, O2, P1, Q1, catalogoDeExemplo as c, popDeExemplo, processoDeExemplo } from './dados.mjs';

export default async function (confere) {
  confere('norm: minúsculas, sem acento', norm('Renegociação ÁGIL') === 'renegociacao agil');
  confere('casa: igual, começo, mesma raiz, um erro, nada', casa('folha', 'folha') === 1 && casa('fol', 'folha') === 0.9 && casa('cadastrar', 'cadastro') === 0.7 && casa('renegociasao', 'renegociacao') === 0.6 && casa('abc', 'xyz') === 0);
  const marcas = (nome, q) => realcar(nome, q).filter((p) => p.marcado).map((p) => p.texto).join('|');
  confere('realcar: a palavra inteira, sem acento e com erro de digitação', marcas('Renegociação de dívidas', 'renegociacao divdas') === 'Renegociação|dívidas' && marcas('Compra de materiais', 'com') === 'Compra', marcas('Renegociação de dívidas', 'renegociacao divdas'));
  confere('realcar: o nome não muda, e o que não casa fica sem marca', realcar('Compra (urgente), v2', 'compra').map((p) => p.texto).join('') === 'Compra (urgente), v2' && marcas('Compra de materiais', 'de xyz') === '');
  const q1 = { tipo: 'pop', ...c.pops[0] };
  confere('código achado: o que a pessoa procurou, quando não foi o nome', codigoAchado(q1, 'comp001') === 'COMP-001' && codigoAchado(q1, CODIGO_ANTIGO_Q1) === CODIGO_ANTIGO_Q1 && codigoAchado(q1, 'compra') === null && codigoAchado(q1, 'compras') === null, [codigoAchado(q1, 'comp001'), codigoAchado(q1, 'compra')]);
  const nomes = (q, f) => buscar(c, q, f).map((x) => x.item.nome);
  confere('sem acento e com erro de digitação', nomes('recebimento')[0] === 'Recebimento' && nomes('compra de materiais')[0] === 'Compra de materiais' && nomes('conpra materiais')[0] === 'Compra de materiais');
  confere('por código e por identificação, com ou sem traço', nomes('COMP-001')[0] === 'Abrir pedido de compra no sistema' && nomes('comp001')[0] === 'Abrir pedido de compra no sistema' && nomes('PR-AAA-BBB-222')[0] === 'Compra de materiais');
  confere('pelo código que ficou na publicação', nomes(CODIGO_ANTIGO_P1).join('|') === 'Compra de materiais' && nomes(CODIGO_ANTIGO_Q1.toLowerCase()).join('|') === 'Abrir pedido de compra no sistema');
  // Q1 tem os campos PO-EEE-FFF-444, EF56-GH78 e COMP-001: o fim de um com o começo de outro não é código de ninguém.
  confere('código: não junta o fim de um campo com o começo de outro', ['444comp', '444ef56', 'gh78comp', '001ef56'].every((q) => nomes(q).length === 0));
  confere('uma letra só: os nomes com uma palavra que começa por ela', nomes('c').join('|') === 'Compra de materiais|Abrir pedido de compra no sistema|Conferir entrega do fornecedor' && nomes('R').join('|') === 'Recebimento' && nomes('a').join('|') === 'Abrir pedido de compra no sistema' && nomes('z').length === 0);
  confere('por área e pelo nome do processo do POP', nomes('almoxarifado').includes('Recebimento') && nomes('compra').includes('Abrir pedido de compra no sistema'));
  confere('todos os termos precisam casar', nomes('compra xyzxyz').length === 0);
  confere('processo antes de POP no empate, depois o nome', nomes('compra')[0] === 'Compra de materiais');
  confere('sem termo: tudo, em ordem de nome, e os filtros valem', nomes('').length === c.processos.length + c.pops.length && nomes('', { tipo: 'pop' }).length === c.pops.length && nomes('', { area: A1 }).every((n) => !n.startsWith('Receb')));
  confere('só espaços vale como sem termo, em ordem de nome', nomes('   ').join('|') === 'Abrir pedido de compra no sistema|Compra de materiais|Conferir entrega do fornecedor|Recebimento');
  confere('filtros com termo', nomes('compra', { tipo: 'processo' }).join('|') === 'Compra de materiais' && nomes('compra', { tipo: '', area: A1 }).length === 2 && nomes('almoxarifado', { area: A1 }).length === 0);
  confere('o item traz o tipo', buscar(c, 'COMP-001')[0].item.tipo === 'pop' && buscar(c, 'recebimento')[0].item.tipo === 'processo');
  confere('texto sem letra nem número: nada encontrado, sem erro', nomes('(+*').length === 0);

  const indice = { organizacao: O1, documentos: { [chaveDoDocumento('processo', P1)]: partesDoProcesso(processoDeExemplo), [chaveDoDocumento('pop', Q1)]: partesDoPop(popDeExemplo.conteudo) } };
  const achar = (q, f) => buscar(c, q, f, indice);

  // "prazo" só está na etapa 3 do processo; "fornecedor" está nas etapas 2 e 3. A parte é a do primeiro termo.
  confere('texto de dentro: acha pelo que só está numa etapa', achar('prazo fornecedor')[0]?.item.id === P1 && achar('prazo fornecedor')[0].parte.ancora === 'etapa-3');
  confere('texto de dentro: acha pelo passo do POP, com a etapa', achar('informe')[0]?.item.id === Q1 && achar('informe')[0].parte.rotulo === 'Etapa 1: Preencher o pedido' && achar('informe')[0].parte.ancora === 'etapa-1');
  confere('texto de dentro: sem acento, mesma raiz e um erro de digitação', achar('aprovacao')[0]?.item.id === Q1 && achar('escolher')[0]?.item.id === P1 && achar('imforme')[0]?.item.id === Q1);
  confere('achado no nome não mostra parte', achar('compra')[0].item.nome === 'Compra de materiais' && achar('compra')[0].parte === null);
  confere('nome vem antes do texto de dentro', achar('pedido').findIndex((x) => x.parte === null) === 0);
  confere('todos os termos precisam casar, no nome ou no texto', achar('compra fornecedor')[0]?.item.id === P1 && achar('compra xyzxyz').length === 0);
  confere('sem índice: só por nome, como antes', buscar(c, 'informe').length === 0 && buscar(c, 'informe', {}, null).length === 0);
  confere('índice de outra organização é ignorado', buscar(c, 'informe', {}, { ...indice, organizacao: O2 }).length === 0);
  confere('filtro de tipo vale para o achado no texto', achar('informe', { tipo: 'processo' }).length === 0 && achar('informe', { tipo: 'pop' }).length === 1);
  confere('uma letra só não procura no texto', achar('q').every((x) => x.parte === null));

  // Do rótulo, só o nome: a parte fixa ("Etapa 2", "Objetivo") está em quase todo documento.
  confere('rótulo: a parte fixa não é buscável', ['etapa', 'atividade', 'objetivo', 'executa'].every((q) => achar(q).length === 0), ['etapa', 'atividade', 'objetivo', 'executa'].filter((q) => achar(q).length));
  // "valor" só existe no nome de uma atividade, que não tem texto.
  confere('rótulo: o nome da etapa ou atividade é buscável', achar('valor')[0]?.item.id === P1 && achar('valor')[0].parte.rotulo === 'Atividade 2.2: Aprovar o valor');
  const semNome = partesDoPop({ ...popDeExemplo.conteudo, procedimentos: [popDeExemplo.conteudo.procedimentos[0], { nome: '', passos: [{ texto: 'Arquive o comprovante.' }] }] });
  const comSemNome = (q) => buscar(c, q, {}, { organizacao: O1, documentos: { [chaveDoDocumento('pop', Q1)]: semNome } });
  confere('rótulo: etapa de POP sem nome só é achada pelo texto', comSemNome('comprovante')[0]?.parte.rotulo === 'Etapa 2' && comSemNome('etapa').length === 0);

  const longo = 'Escolhe o fornecedor e registra a compra. '.repeat(8);
  const inteiro = (pedacos) => pedacos.map((p) => p.texto).join('');
  const doComeco = trecho(longo, 'registra');
  const corpo = inteiro(doComeco).slice(0, -2);
  confere('trecho: a palavra em destaque, com reticências no fim e sem cortar palavra', doComeco.some((p) => p.marcado && p.texto === 'registra') && inteiro(doComeco).endsWith(' …') && inteiro(doComeco).length <= 180 && longo.startsWith(corpo) && longo[corpo.length] === ' ');
  confere('trecho: no começo do texto não leva reticências na frente', !inteiro(doComeco).startsWith('…') && inteiro(trecho('Confere o saldo do estoque.', 'saldo')) === 'Confere o saldo do estoque.');
  const doMeio = inteiro(trecho(`${'palavra '.repeat(20)}saldo final.`, 'saldo'));
  confere('trecho: no meio do texto, reticências na frente e palavra inteira depois delas', doMeio.startsWith('… palavra ') && doMeio.endsWith('saldo final.'));
  confere('trecho: sem palavra que case, vazio', trecho('Confere o saldo.', 'xyzxyz').length === 0 && trecho('', 'saldo').length === 0);
  // Um endereço comprido colado no texto não pode esticar o trecho nem tirar dele a palavra achada.
  const colado = 'x'.repeat(400);
  confere('trecho: palavra sem espaço por perto não estica o recorte', inteiro(trecho(`${colado} saldo ${colado}`, 'saldo')) === '… saldo …', inteiro(trecho(`${colado} saldo ${colado}`, 'saldo')).length);
}
