// scripts/biblioteca/indice.mjs
import { chaveDoDocumento, partesDoPop, partesDoProcesso } from '../../lib/biblioteca/indice.ts';
import { enderecoNaBiblioteca } from '../../lib/biblioteca/enderecos.ts';
import { P1, popDeExemplo, processoDeExemplo } from './dados.mjs';

export default async function (confere) {
  const pr = partesDoProcesso(processoDeExemplo);
  confere('processo: descrição no topo, sem as marcas do texto', pr[0].ancora === '' && pr[0].rotulo === 'Descrição' && pr[0].texto.startsWith('Atende os pedidos de material.') && !pr[0].texto.includes('<'));
  confere('processo: etapa com o texto e quem executa', pr[1].ancora === 'etapa-1' && pr[1].rotulo === 'Etapa 1: Receber o pedido' && pr[1].texto.includes('Confere se o pedido') && pr[1].texto.includes('Comprador'));
  confere('processo: atividade aponta para a etapa dela', pr.some((x) => x.ancora === 'etapa-2' && x.rotulo === 'Atividade 2.1: Abrir o pedido de compra' && x.texto.includes('Registra o pedido no sistema.')));
  confere('processo: atividade sem texto entra pelo nome e por quem executa', pr.some((x) => x.rotulo === 'Atividade 2.2: Aprovar o valor' && x.texto.includes('Analista financeiro')));
  confere('processo: sem descrição e sem etapas, nenhuma parte', partesDoProcesso({ descricao: '', etapas: [] }).length === 0);

  const po = partesDoPop(popDeExemplo.conteudo);
  confere('POP: objetivo e quem executa no topo', po[0].rotulo === 'Objetivo' && po[0].ancora === '' && po.some((x) => x.rotulo === 'Quem executa' && x.texto === 'Comprador' && x.ancora === ''));
  confere('POP: um passo por parte, com a etapa no rótulo', po.filter((x) => x.ancora === 'etapa-1').length === 2 && po.some((x) => x.rotulo === 'Etapa 2: Enviar para aprovação' && x.texto === 'Confira os dados e envie o pedido para aprovação.'));
  confere('POP: o texto do passo sai sem as marcas', po.some((x) => x.texto === 'Abra a tela Pedidos de compra e escolha Novo pedido.'));
  // A etapa sem passo não aparece na página: a seguinte é a "Etapa 1" lá e aqui.
  const comVazia = partesDoPop({ ...popDeExemplo.conteudo, procedimentos: [{ nome: 'Vazia', passos: [{ texto: '' }] }, { nome: 'Conferir', passos: [{ texto: 'Confira o saldo.' }] }] });
  confere('POP: etapa sem passo não conta na numeração', comVazia.some((x) => x.ancora === 'etapa-1' && x.rotulo === 'Etapa 1: Conferir') && !comVazia.some((x) => x.rotulo.includes('Vazia')));
  confere('POP: passo só com imagem não vira parte vazia', partesDoPop({ ...popDeExemplo.conteudo, objetivo: '', executor: '', procedimentos: [{ nome: 'Ver', passos: [{ texto: '', imagem_caminho: 'x.png' }] }] }).length === 0);
  confere('chave e endereço com âncora', chaveDoDocumento('pop', P1) === `pop:${P1}` && enderecoNaBiblioteca('processo', P1, 'etapa-2') === `/biblioteca/processo/${P1}#etapa-2` && enderecoNaBiblioteca('processo', P1) === `/biblioteca/processo/${P1}`);
}
