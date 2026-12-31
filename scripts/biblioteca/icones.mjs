// O catálogo do seletor de ícones e a busca dele (lib/icones), usados no processo e na área. Ao atualizar o Lucide, o que
// faltar traduzir aparece aqui.
import { readFileSync } from 'node:fs';
import { CATEGORIAS_DE_ICONES, ENDERECO_DO_CATALOGO, VERSAO_DO_LUCIDE, buscarIcones, indexar } from '../../lib/icones/index.ts';
import { catalogo } from '../../lib/server/icones.ts';

const ler = (caminho) => JSON.parse(readFileSync(new URL(`../../${caminho}`, import.meta.url), 'utf8'));

export default async function (confere) {
  const todos = catalogo(), indice = indexar(todos);
  const acha = (termo, nome) => buscarIcones(indice, termo, null).some((i) => i[0] === nome);

  // O navegador guarda o catálogo por um dia: a versão no endereço faz a troca valer na hora.
  confere('lucide: a mesma versão no código, no package.json e no pacote instalado',
    ler('package.json').dependencies['lucide-static'] === VERSAO_DO_LUCIDE && ler('node_modules/lucide-static/package.json').version === VERSAO_DO_LUCIDE && todos.versao === VERSAO_DO_LUCIDE && ENDERECO_DO_CATALOGO === `/api/icones?v=${VERSAO_DO_LUCIDE}`);
  const nos = ler('node_modules/lucide-static/icon-nodes.json'), pt = ler('lib/icones/pt.json');
  const semTraducao = Object.keys(nos).filter((n) => !pt[n]), sobrando = Object.keys(pt).filter((n) => !nos[n]);
  confere('tradução: todo ícone tem a sua', semTraducao.length === 0, `${semTraducao.length} sem: ${semTraducao.slice(0, 5).join(', ')}`);
  confere('tradução: nenhuma de ícone que não existe mais', sobrando.length === 0, sobrando);
  const nomes = Object.values(pt).map(([nome]) => nome), repetidos = [...new Set(nomes.filter((n, i) => nomes.indexOf(n) !== i))];
  confere('tradução: nome sem repetição, com palavras de busca e categoria certa', repetidos.length === 0 && Object.values(pt).every((t) => t.length === 3 && t[0].trim() && t[1].trim() && CATEGORIAS_DE_ICONES.includes(t[2])), repetidos);
  // O servidor só deixa passar as marcas e os atributos que conhece: um ícone novo com outra coisa sairia cortado.
  const cortados = todos.icones.filter(([nome, , , , desenho]) => JSON.stringify(desenho) !== JSON.stringify(nos[nome].map(([marca, { key, ...resto }]) => [marca, resto]))).map((i) => i[0]);
  confere('desenho: nenhum ícone é cortado pelo filtro', todos.icones.length === Object.keys(nos).length && cortados.length === 0, `${cortados.length}: ${cortados.slice(0, 5).join(', ')}`);
  // Mudaram de nome na 1.96.0: a busca em português continua achando.
  for (const [termo, nome] of [['bicicleta', 'person-cycling'], ['acessibilidade', 'person-wheelchair-mobility'], ['pessoa em pé', 'person-arms-spread'], ['remover link', 'link-broken']]) confere(`ícones: "${termo}" acha ${nome}`, acha(termo, nome));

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
