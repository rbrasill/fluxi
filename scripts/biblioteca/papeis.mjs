import { CAPACIDADES, NOME_DO_PAPEL, PACOTE, PAPEIS, PAPEIS_DO_PADRAO, ehPapel, maiorPapel, pode, veOIncflow } from '../../lib/acesso/papeis.ts';

export default async function (confere) {
  const semConsultar = (p) => PACOTE[p].filter((c) => c !== 'consultar').join();
  confere('leitor da biblioteca: só consulta', PACOTE.leitor_biblioteca.join() === 'consultar' && pode('leitor_biblioteca', 'consultar') && !pode('leitor_biblioteca', 'ver'));
  confere('todo papel consulta', PAPEIS.length === 5 && PAPEIS.every((p) => pode(p.id, 'consultar')));
  confere('os outros papéis ficam como eram', semConsultar('leitor') === 'ver' && semConsultar('colaborador') === 'ver,validar,confirmar,criar'
    && semConsultar('editor') === 'ver,validar,confirmar,criar,editar,publicar,conversas' && semConsultar('gestor') === 'ver,validar,confirmar,criar,editar,publicar,conversas,organizar,entrevistas,atribuir,acessos');
  confere('o maior de dois: o leitor da biblioteca perde de todos', maiorPapel('leitor_biblioteca', 'leitor') === 'leitor' && maiorPapel('leitor', 'leitor_biblioteca') === 'leitor'
    && maiorPapel('leitor_biblioteca', null) === 'leitor_biblioteca' && maiorPapel(null, 'leitor_biblioteca') === 'leitor_biblioteca' && maiorPapel(null, null) === null);
  confere('acesso padrão: leitor da biblioteca, leitor e editor', PAPEIS_DO_PADRAO.join() === 'leitor_biblioteca,leitor,editor');
  confere('nome e reconhecimento', NOME_DO_PAPEL.leitor_biblioteca === 'Leitor da biblioteca' && PAPEIS[4].id === 'leitor_biblioteca' && ehPapel('leitor_biblioteca') && !ehPapel('biblioteca') && !ehPapel('constructor'));
  confere('vê o INCFlow: do leitor para cima', !veOIncflow('leitor_biblioteca') && !veOIncflow(null) && ['leitor', 'colaborador', 'editor', 'gestor'].every((p) => veOIncflow(p)));
  confere('a tabela de capacidades começa por consultar', CAPACIDADES[0].id === 'consultar' && CAPACIDADES[0].nome === 'Consultar o publicado na Biblioteca' && CAPACIDADES.length === 12);
}
