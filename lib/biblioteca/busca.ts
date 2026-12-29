// A busca por nome da Biblioteca (decisão 323): nome, código, identificação, processo do POP e área. Aceita sem acento e
// com um erro de digitação. Regras puras, sobre o catálogo que a página já tem.
import type { Catalogo, ItemDoCatalogo } from './tipos';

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

/** O quanto o termo casa com a palavra (as duas já sem acento): igual, começo, mesma raiz ("cadastrar" encontra "cadastro") ou um erro. */
export function casa(termo: string, palavra: string): number {
  if (palavra === termo) return 1;
  if (termo.length >= 2 && palavra.startsWith(termo)) return 0.9;
  if (termo.length < 5 || palavra.length < 5) return 0;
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

export function buscarNoCatalogo(c: Catalogo, q: string, filtros: { tipo?: 'processo' | 'pop' | ''; area?: string } = {}): ItemDoCatalogo[] {
  const itens = [
    ...c.processos.map((p): ItemDoCatalogo => ({ tipo: 'processo', ...p })),
    ...c.pops.map((p): ItemDoCatalogo => ({ tipo: 'pop', ...p })),
  ].filter((i) => (!filtros.tipo || i.tipo === filtros.tipo) && (!filtros.area || i.area_id === filtros.area));
  if (!q.trim()) return itens.sort(porNome);

  const ts = termos(q), codigo = semPontuacao(q);
  if (!ts.length) return [];
  const areas = new Map(c.areas.map((a) => [a.id, a.nome]));
  const processos = new Map(c.processos.map((p) => [p.id, p.nome]));

  /** Uma letra só, enquanto a pessoa começa a escrever: os nomes com uma palavra que começa por ela. */
  const letra = ts.length === 1 && ts[0].length === 1 ? ts[0] : null;

  /** A nota do item; zero quando algum termo não casa. */
  const nota = (i: ItemDoCatalogo) => {
    if (codigosDe(i).some((c) => temCodigo(c, codigo))) return 60;
    const nome = pal(i.nome);
    if (letra) return nome.some((p) => p.startsWith(letra)) ? 1 : 0;
    const processo = pal((i.tipo === 'pop' && processos.get(i.processo_id)) || ''), area = pal(areas.get(i.area_id) ?? '');
    let soma = 0;
    for (const t of ts) {
      const valor = Math.max(melhor(t, nome) * 10, melhor(t, processo) * 5, melhor(t, area) * 4);
      if (!valor) return 0;
      soma += valor;
    }
    return soma;
  };

  return itens
    .map((item) => ({ item, pontos: nota(item) }))
    .filter((x) => x.pontos)
    .sort((a, b) => b.pontos - a.pontos || ordemDoTipo(a.item) - ordemDoTipo(b.item) || porNome(a.item, b.item))
    .map((x) => x.item);
}

/** O nome em pedaços, com as palavras que a busca encontrou marcadas. */
export function realcar(nome: string, q: string): { texto: string; marcado: boolean }[] {
  const ts = termos(q);
  return nome.split(/([\p{L}\p{N}\p{M}]+)/u).filter(Boolean).map((texto) => ({ texto, marcado: pal(texto).some((p) => ts.some((t) => casa(t, p) > 0)) }));
}
