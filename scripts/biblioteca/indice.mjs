// scripts/biblioteca/indice.mjs
import { isDeepStrictEqual } from 'node:util';
import { chaveDoDocumento, nomeDoRotulo, partesDoPop, partesDoProcesso } from '../../lib/biblioteca/indice.ts';
import { enderecoNaBiblioteca } from '../../lib/biblioteca/enderecos.ts';
import { etapasDoDocumento } from '../../lib/pop/documento.ts';
import { P1, popDeExemplo, processoDeExemplo } from './dados.mjs';

export default async function (confere) {
  const pr = partesDoProcesso(processoDeExemplo);
  confere('processo: descrição no topo, sem as marcas do texto', pr[0].ancora === '' && pr[0].rotulo === 'Descrição' && pr[0].texto.startsWith('Atende os pedidos de material.') && !pr[0].texto.includes('<'));
  confere('processo: etapa com o texto numa parte e quem executa em outra', pr[1].ancora === 'etapa-1' && pr[1].rotulo === 'Etapa 1: Receber o pedido' && pr[1].texto === 'Confere se o pedido tem a descrição e a quantidade do material.' && !('executor' in pr[1])
    && pr[2].ancora === 'etapa-1' && pr[2].rotulo === pr[1].rotulo && pr[2].executor === true && pr[2].texto === 'Comprador', pr.slice(1, 3));
  confere('processo: atividade aponta para a etapa dela', pr.some((x) => x.ancora === 'etapa-2' && x.rotulo === 'Atividade 2.1: Abrir o pedido de compra' && x.texto === 'Registra o pedido no sistema.'));
  confere('processo: atividade sem texto entra pelo nome e por quem executa', (() => { const a = pr.filter((x) => x.rotulo === 'Atividade 2.2: Aprovar o valor'); return a.length === 2 && a[0].texto === '' && !a[0].executor && a[1].executor === true && a[1].texto === 'Analista financeiro' && a.every((x) => x.ancora === 'etapa-2'); })());
  confere('processo: etapa sem quem executa dá uma parte só', partesDoProcesso({ descricao: '', etapas: [{ nome: 'Abrir', equipe: '', texto: '', subetapas: [] }] }).length === 1);
  confere('processo: sem descrição e sem etapas, nenhuma parte', partesDoProcesso({ descricao: '', etapas: [] }).length === 0);

  const po = partesDoPop(popDeExemplo.conteudo);
  confere('POP: objetivo e quem executa no topo', po[0].rotulo === 'Objetivo' && po[0].ancora === '' && po.some((x) => x.rotulo === 'Quem executa' && x.texto === 'Comprador' && x.ancora === ''));
  confere('POP: um passo por parte, com a etapa no rótulo', po.filter((x) => x.ancora === 'etapa-1').length === 2 && po.some((x) => x.rotulo === 'Etapa 2: Enviar para aprovação' && x.texto === 'Confira os dados e envie o pedido para aprovação.'));
  confere('POP: o texto do passo sai sem as marcas', po.some((x) => x.texto === 'Abra a tela Pedidos de compra e escolha Novo pedido.'));
  // A etapa sem passo não aparece na página: a seguinte é a "Etapa 1" lá e aqui.
  const comVazia = partesDoPop({ ...popDeExemplo.conteudo, procedimentos: [{ nome: 'Vazia', passos: [{ texto: '' }] }, { nome: 'Conferir', passos: [{ texto: 'Confira o saldo.' }] }] });
  confere('POP: etapa sem passo não conta na numeração', comVazia.some((x) => x.ancora === 'etapa-1' && x.rotulo === 'Etapa 1: Conferir') && !comVazia.some((x) => x.rotulo.includes('Vazia')));
  const imagem = { texto: '', imagem_caminho: 'x.png' };
  const soEtapas = (...procedimentos) => partesDoPop({ ...popDeExemplo.conteudo, objetivo: '', executor: '', procedimentos });
  confere('POP: etapa só com imagem entra pelo nome; sem nome, não entra', isDeepStrictEqual(soEtapas({ nome: 'Ver', passos: [imagem, imagem] }), [{ ancora: 'etapa-1', rotulo: 'Etapa 1: Ver', texto: '' }]) && soEtapas({ nome: '', passos: [imagem] }).length === 0, soEtapas({ nome: 'Ver', passos: [imagem, imagem] }));
  confere('POP: na etapa com texto, o passo só com imagem não vira parte vazia', soEtapas({ nome: 'Ver', passos: [imagem, { texto: 'Confira.' }] }).map((x) => x.texto).join('|') === 'Confira.');
  // A página numera as etapas por esta lista: a mesma etapa tem de ter a mesma âncora.
  const variadas = [{ nome: 'Sem passo', passos: [] }, { nome: '  ', passos: [{ texto: 'Abra o sistema.' }] }, { nome: 'Ver', passos: [imagem] }, { nome: 'Arquivar', passos: [{ texto: 'Arquive o comprovante.' }] }];
  const naPagina = etapasDoDocumento(variadas, () => true).map((e, i) => `etapa-${i + 1}|${e.nome}`), noIndice = soEtapas(...variadas).map((x) => `${x.ancora}|${nomeDoRotulo(x.rotulo)}`);
  confere('POP: as âncoras são as da página', naPagina.length === 3 && isDeepStrictEqual(noIndice, naPagina), { naPagina, noIndice });
  confere('chave e endereço com âncora', chaveDoDocumento('pop', P1) === `pop:${P1}` && enderecoNaBiblioteca('processo', P1, 'etapa-2') === `/biblioteca/processo/${P1}#etapa-2` && enderecoNaBiblioteca('processo', P1) === `/biblioteca/processo/${P1}`);
}
