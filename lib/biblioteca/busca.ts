// A busca da Biblioteca (decisão 323): nome, código, identificação, processo do POP, área e, com o índice, o texto de
// dentro. Aceita sem acento e com um erro de digitação. Regras puras, sobre o que a página já tem.
import { NAO_PUBLICADO, SEPARADOR_DE_ONDE } from './catalogo';
import { chaveDoDocumento, nomeDoRotulo } from './indice';
import type { Catalogo, Indice, ItemDoCatalogo, ParteDoIndice } from './tipos';

/** Minúsculas, sem acento. */
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pal = (s: string) => norm(s).match(/[a-z0-9]+/g) ?? [];
const semPontuacao = (s: string) => norm(s).replace(/[^a-z0-9]/g, '');
const VAZIAS = new Set('a o e as os um uma de do da dos das em no na nos nas para pra por com como que qual ao se ser ou meu minha'.split(' '));

/** Uma letra trocada, a mais, a menos, ou duas vizinhas invertidas. */
function umErro(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const resto = (x: number, y: number) => a.slice(i + x) === b.slice(i + y);
  return resto(1, 1) || resto(1, 0) || resto(0, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && resto(2, 2));
}

const SO_NUMERO = /^\d+$/;

/** O quanto o termo casa com a palavra (as duas já sem acento): igual, começo, mesma raiz ("cadastrar" encontra "cadastro") ou um erro. */
export function casa(termo: string, palavra: string): number {
  if (palavra === termo) return 1;
  if (termo.length >= 2 && palavra.startsWith(termo)) return 0.9;
  if (termo.length < 5 || palavra.length < 5) return 0;
  if (SO_NUMERO.test(termo) || SO_NUMERO.test(palavra)) return 0; // o número parecido é outro número
  let i = 0;
  while (i < termo.length && termo[i] === palavra[i]) i++;
  if (i >= 5 && i >= termo.length - 2 && i >= palavra.length - 3) return 0.7;
  return umErro(termo, palavra) ? 0.6 : 0;
}

const melhor = (termo: string, palavras: string[]) => palavras.reduce((m, p) => Math.max(m, casa(termo, p)), 0);
/** As palavras da busca sem as vazias ("de", "para"), a não ser que só haja elas. */
const termos = (q: string) => {
  const todas = pal(q), uteis = todas.filter((t) => !VAZIAS.has(t));
  return uteis.length ? uteis : todas;
};

const porNome = (a: ItemDoCatalogo, b: ItemDoCatalogo) => a.nome.localeCompare(b.nome, 'pt-BR');
const ordemDoTipo = (i: ItemDoCatalogo) => (i.tipo === 'processo' ? 0 : 1);

/** Os códigos do documento, cada um por si: juntos, o fim de um e o começo do outro dariam um achado falso. */
const codigosDe = (i: ItemDoCatalogo) => [i.codigo, i.codigo_publicado ?? '', i.tipo === 'pop' ? i.identificacao : ''];
const temCodigo = (codigo: string, procurado: string) => procurado.length >= 3 && semPontuacao(codigo).includes(procurado);

/** O código que explica o achado; nulo quando as palavras procuradas já estão no nome. */
export function codigoAchado(i: ItemDoCatalogo, q: string): string | null {
  const nome = pal(i.nome);
  if (termos(q).every((t) => melhor(t, nome) > 0)) return null;
  return codigosDe(i).find((c) => temCodigo(c, semPontuacao(q))) ?? null;
}

/**
 * `parte` é onde o texto de dentro casou; nula quando o código, o nome, o processo ou a área já explicam o achado.
 * `dentro` são os termos que só o texto de dentro explica: o trecho parte de um deles.
 */
export type Achado = { item: ItemDoCatalogo; parte: ParteDoIndice | null; dentro: string[] };

type Palavras = { rotulo: string[]; texto: string[] }[];
// A busca roda a cada letra: as palavras de cada documento são separadas uma vez por índice.
const separadas = new WeakMap<Indice, Map<string, Palavras>>();
// Sem as vazias: "para" está em quase todo texto, e quem digita "pa" não procura por ela.
const unicas = (s: string) => [...new Set(pal(s))].filter((p) => !VAZIAS.has(p));

function palavrasDe(indice: Indice, chave: string): Palavras {
  let doIndice = separadas.get(indice);
  if (!doIndice) separadas.set(indice, (doIndice = new Map()));
  let palavras = doIndice.get(chave);
  if (!palavras) doIndice.set(chave, (palavras = (indice.documentos[chave] ?? []).map((p) => ({ rotulo: unicas(nomeDoRotulo(p.rotulo)), texto: unicas(p.texto) }))));
  return palavras;
}

/** `melhor` para um termo só, lembrando a nota de cada palavra: elas se repetem muito entre os documentos. */
function comMemoria(termo: string) {
  const notas = new Map<string, number>();
  return (palavras: string[]) => {
    let maior = 0;
    for (const p of palavras) {
      let n = notas.get(p);
      if (n === undefined) notas.set(p, (n = casa(termo, p)));
      if (n > maior) maior = n;
    }
    return maior;
  };
}

export function buscar(c: Catalogo, q: string, filtros: { tipo?: 'processo' | 'pop' | ''; area?: string } = {}, indice?: Indice | null): Achado[] {
  const itens = [
    ...c.processos.map((p): ItemDoCatalogo => ({ tipo: 'processo', ...p })),
    ...c.pops.map((p): ItemDoCatalogo => ({ tipo: 'pop', ...p })),
  ].filter((i) => (!filtros.tipo || i.tipo === filtros.tipo) && (!filtros.area || i.area_id === filtros.area));
  if (!q.trim()) return itens.sort(porNome).map((item) => ({ item, parte: null, dentro: [] }));

  const ts = termos(q), codigo = semPontuacao(q);
  if (!ts.length) return [];
  const areas = new Map(c.areas.map((a) => [a.id, a.nome]));
  const processos = new Map(c.processos.map((p) => [p.id, p.nome]));

  /** Uma letra só, enquanto a pessoa começa a escrever: os nomes com uma palavra que começa por ela. */
  const letra = ts.length === 1 && ts[0].length === 1 ? ts[0] : null;
  /** A palavra que a pessoa acabou de começar: com uma letra só, soma se casar, mas não elimina ninguém. */
  const opcional = ts.length > 1 && ts[ts.length - 1].length === 1 ? ts.length - 1 : -1;
  // O índice de uma organização nunca vale para o catálogo de outra (a troca pode estar no meio do caminho).
  const doTexto = indice && indice.organizacao === c.organizacao?.id ? indice : null;
  const noTexto = ts.map(comMemoria);

  /** A nota do item e a parte do achado; nulo quando algum termo não casa. */
  const nota = (item: ItemDoCatalogo) => {
    if (codigosDe(item).some((c) => temCodigo(c, codigo))) return { item, pontos: 60, parte: null, dentro: [] };
    const nome = pal(item.nome);
    if (letra) return nome.some((p) => p.startsWith(letra)) ? { item, pontos: 1, parte: null, dentro: [] } : null;
    const processo = pal((item.tipo === 'pop' && processos.get(item.processo_id)) || ''), area = pal(areas.get(item.area_id) ?? '');
    const chave = chaveDoDocumento(item.tipo, item.id);
    const palavras = doTexto ? palavrasDe(doTexto, chave) : [];
    let pontos = 0;
    const dentro: string[] = [], casados = palavras.map(() => ({ termos: 0, soma: 0 })); // por parte, só os termos de dentro
    for (const [k, t] of ts.entries()) {
      const fora = Math.max(melhor(t, nome) * 10, melhor(t, processo) * 5, melhor(t, area) * 4);
      let maior = 0;
      for (const [i, p] of palavras.entries()) {
        const valor = Math.max(noTexto[k](p.texto) * 2, noTexto[k](p.rotulo) * 3);
        if (valor > maior) maior = valor;
        if (valor && !fora) { casados[i].termos++; casados[i].soma += valor; }
      }
      const valor = Math.max(fora, maior);
      if (!valor && k !== opcional) return null;
      if (valor && !fora) dentro.push(t);
      pontos += valor;
    }
    // A parte com mais termos de dentro; no empate, a de maior nota; depois, a primeira.
    let melhorParte = 0;
    for (const [i, p] of casados.entries()) {
      const m = casados[melhorParte];
      if (p.termos > m.termos || (p.termos === m.termos && p.soma > m.soma)) melhorParte = i;
    }
    return { item, pontos, parte: dentro.length ? doTexto!.documentos[chave][melhorParte] : null, dentro };
  };

  return itens
    .map(nota)
    .filter((x) => x !== null)
    .sort((a, b) => b.pontos - a.pontos || ordemDoTipo(a.item) - ordemDoTipo(b.item) || porNome(a.item, b.item))
    .map(({ item, parte, dentro }) => ({ item, parte, dentro }));
}

/** O nome em pedaços, com as palavras que a busca encontrou marcadas. */
export function realcar(nome: string, q: string): { texto: string; marcado: boolean }[] {
  const ts = termos(q);
  return nome.split(/([\p{L}\p{N}\p{M}]+)/u).filter(Boolean).map((texto) => ({ texto, marcado: pal(texto).some((p) => ts.some((t) => casa(t, p) > 0)) }));
}

/**
 * A linha de onde o documento está (`localizador`, em catalogo.ts) em pedaços, com destaque só na área e no processo,
 * que a busca olha: a marca fixa "Processo não publicado" não é buscável e fica sem destaque.
 */
export function realcarOnde(linha: string, q: string): { texto: string; marcado: boolean }[] {
  return linha.split(SEPARADOR_DE_ONDE).flatMap((parte, i) => [
    ...(i ? [{ texto: SEPARADOR_DE_ONDE, marcado: false }] : []),
    ...(parte === NAO_PUBLICADO ? [{ texto: parte, marcado: false }] : realcar(parte, q)),
  ]);
}

/**
 * Um pedaço do texto em volta de uma palavra que casa, com todas as que casam marcadas; vazio quando nenhuma casa. A
 * palavra é a que melhor casa com os termos `dentro` (os que explicam o achado); sem eles, a primeira que casa.
 */
export function trecho(texto: string, q: string, dentro: string[] = []): { texto: string; marcado: boolean }[] {
  const ts = termos(q), corrido = texto.replace(/\s+/g, ' ').trim();
  const todas = [...corrido.matchAll(/[\p{L}\p{N}\p{M}]+/gu)];
  const uteis = todas.filter((p) => !pal(p[0]).every((w) => VAZIAS.has(w)));
  const casaCom = (p: RegExpExecArray) => pal(p[0]).some((w) => ts.some((t) => casa(t, w) > 0));
  let achada: RegExpExecArray | undefined, maior = 0;
  for (const p of dentro.length ? uteis : []) {
    const nota = Math.max(...dentro.map((t) => melhor(t, pal(p[0]))));
    if (nota > maior) { maior = nota; achada = p; }
  }
  achada ??= uteis.find(casaCom) ?? todas.find(casaCom);
  if (!achada) return [];
  const depois = achada.index + achada[0].length;
  let inicio = Math.max(0, achada.index - 60), fim = Math.min(corrido.length, achada.index + 110);
  // Os cortes caem num espaço, para dentro do recorte e sem tirar dele a palavra achada.
  if (inicio) {
    const espaco = corrido.indexOf(' ', inicio);
    inicio = espaco >= 0 && espaco < achada.index ? espaco + 1 : achada.index;
  }
  if (fim < corrido.length) {
    const espaco = corrido.lastIndexOf(' ', fim);
    fim = espaco >= depois ? espaco : depois;
  }
  return [
    ...(inicio ? [{ texto: '… ', marcado: false }] : []),
    ...realcar(corrido.slice(inicio, fim), q),
    ...(fim < corrido.length ? [{ texto: ' …', marcado: false }] : []),
  ];
}
