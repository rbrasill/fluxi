// As rotas da Biblioteca no porteiro: cada endereço pede a consulta do documento que está nele (lib/server/guarda.ts) e,
// sem login, o PDF aberto no navegador leva à tela de login (proxy.ts).
import { NextRequest } from 'next/server';
import { regraDe } from '../../lib/server/guarda.ts';
import { proxy } from '../../proxy.ts';
import { P1, Q1, Q2 } from './dados.mjs';

export default async function (confere) {
  const rotas = [
    ['/api/biblioteca', 'livre', null],
    ['/api/biblioteca/indice', 'livre', null],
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

  const segredo = process.env.INC_AUTH_SECRET;
  try {
    process.env.INC_AUTH_SECRET = 'segredo-de-teste-com-mais-de-trinta-e-dois-caracteres';
    const semLogin = (caminho, accept) => proxy(new NextRequest(`https://x.test${caminho}`, { headers: { accept } }));
    for (const [caminho, tela] of [[`/api/biblioteca/processos/${P1}/pdf`, `/biblioteca/processo/${P1}`], [`/api/biblioteca/pops/${Q1}/pdf`, `/biblioteca/pop/${Q1}`]]) {
      const destino = new URL((await semLogin(caminho, 'text/html')).headers.get('location') ?? 'https://x.test/nenhum');
      confere(`sem login, ${caminho} no navegador: login e volta para a página`, destino.pathname === '/login' && destino.searchParams.get('next') === tela, destino.href);
      confere(`sem login, ${caminho} pelo app: 401`, (await semLogin(caminho, 'application/json')).status === 401);
    }
  } finally {
    if (segredo === undefined) delete process.env.INC_AUTH_SECRET;
    else process.env.INC_AUTH_SECRET = segredo;
  }
}
