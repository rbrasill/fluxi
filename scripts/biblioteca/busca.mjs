// A busca por nome da Biblioteca (lib/biblioteca/busca.ts): nome, código, identificação, processo do POP e área.
import { buscarNoCatalogo, casa, norm, realcar, codigoAchado } from '../../lib/biblioteca/busca.ts';
import { A1, CODIGO_ANTIGO_P1, CODIGO_ANTIGO_Q1, catalogoDeExemplo as c } from './dados.mjs';

export default async function (confere) {
  confere('norm: minúsculas, sem acento', norm('Renegociação ÁGIL') === 'renegociacao agil');
  confere('casa: igual, começo, mesma raiz, um erro, nada', casa('folha', 'folha') === 1 && casa('fol', 'folha') === 0.9 && casa('cadastrar', 'cadastro') === 0.7 && casa('renegociasao', 'renegociacao') === 0.6 && casa('abc', 'xyz') === 0);
  const marcas = (nome, q) => realcar(nome, q).filter((p) => p.marcado).map((p) => p.texto).join('|');
  confere('realcar: a palavra inteira, sem acento e com erro de digitação', marcas('Renegociação de dívidas', 'renegociacao divdas') === 'Renegociação|dívidas' && marcas('Compra de materiais', 'com') === 'Compra', marcas('Renegociação de dívidas', 'renegociacao divdas'));
  confere('realcar: o nome não muda, e o que não casa fica sem marca', realcar('Compra (urgente), v2', 'compra').map((p) => p.texto).join('') === 'Compra (urgente), v2' && marcas('Compra de materiais', 'de xyz') === '');
  const q1 = { tipo: 'pop', ...c.pops[0] };
  confere('código achado: o que a pessoa procurou, quando não foi o nome', codigoAchado(q1, 'comp001') === 'COMP-001' && codigoAchado(q1, CODIGO_ANTIGO_Q1) === CODIGO_ANTIGO_Q1 && codigoAchado(q1, 'compra') === null && codigoAchado(q1, 'compras') === null, [codigoAchado(q1, 'comp001'), codigoAchado(q1, 'compra')]);
  const nomes = (q, f) => buscarNoCatalogo(c, q, f).map((x) => x.nome);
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
  confere('o item traz o tipo', buscarNoCatalogo(c, 'COMP-001')[0].tipo === 'pop' && buscarNoCatalogo(c, 'recebimento')[0].tipo === 'processo');
  confere('texto sem letra nem número: nada encontrado, sem erro', nomes('(+*').length === 0);
}
