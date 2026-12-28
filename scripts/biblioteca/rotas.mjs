// As regras das rotas da Biblioteca (lib/server/guarda.ts): cada endereço pede a consulta do documento que está nele.
import { regraDe } from '../../lib/server/guarda.ts';
import { P1, Q1, Q2 } from './dados.mjs';

export default async function (confere) {
  const rotas = [
    ['/api/biblioteca', 'livre', null],
    [`/api/biblioteca/processos/${P1}`, ['processo', 'consultar'], P1],
    [`/api/biblioteca/processos/${P1}/svg`, ['processo', 'consultar'], P1],
    [`/api/biblioteca/processos/${P1}/pdf`, ['processo', 'consultar'], P1],
    [`/api/biblioteca/pops/${Q1}`, ['pop', 'consultar'], Q1],
    [`/api/biblioteca/pops/${Q1}/pdf`, ['pop', 'consultar'], Q1],
    [`/api/biblioteca/pops/${Q1}/arquivos/${Q2}`, ['pop', 'consultar'], Q1], // o id é o do POP, não o do arquivo
  ];
  for (const [caminho, regra, id] of rotas) {
    const achada = regraDe(caminho, 'GET');
    confere(`GET ${caminho}: regra e id`, JSON.stringify(achada.regra) === JSON.stringify(regra) && achada.id === id, achada);
    confere(`POST ${caminho}: sem regra`, regraDe(caminho, 'POST').regra === undefined);
  }
}
