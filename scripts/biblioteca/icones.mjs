// A busca do seletor de ícones (lib/icones), usada no processo e na área.
import { buscarIcones, indexar } from '../../lib/icones/index.ts';
import { catalogo } from '../../lib/server/icones.ts';

export default async function (confere) {
  const todos = catalogo(), indice = indexar(todos);
  const acha = (termo, nome) => buscarIcones(indice, termo, null).some((i) => i[0] === nome);

  // Palavras curtas do nome ("de", "em", "x", "wi fi", "3d", "(2)") não podem esconder o ícone.
  const faltam = todos.icones.filter(([nome, emPortugues]) => !acha(emPortugues, nome)).map((i) => i[1]);
  confere('ícones: todos são achados pelo próprio nome', faltam.length === 0, `${faltam.length} não: ${faltam.slice(0, 5).join(' | ')}`);
  confere('ícones: nome com "de"', acha('carrinho de compras', 'shopping-cart'));
  confere('ícones: com o "de" ainda no fim, enquanto a pessoa digita', acha('carrinho de', 'shopping-cart'));

  // Um catálogo pequeno, para as ligações que o ícone não tem em lugar nenhum.
  const item = (nome, emPortugues, chaves) => [nome, emPortugues, chaves, 0, []];
  const pequeno = indexar({ versao: 't', categorias: ['x'], icones: [item('cart', 'Carrinho', 'loja'), item('tooth', 'Dente', 'saude')] });
  const de = (termo) => buscarIcones(pequeno, termo, null).map((i) => i[0]).join();
  confere('ícones: a ligação que o ícone não tem é ignorada', de('carrinho de loja') === 'cart' && de('carrinho na loja') === 'cart', [de('carrinho de loja'), de('carrinho na loja')]);
  confere('ícones: as outras palavras continuam obrigatórias', de('carrinho de banana') === '' && de('dente de loja') === '');
  confere('ícones: sozinha, a ligação é o começo de uma palavra', de('de') === 'tooth', de('de'));
}
