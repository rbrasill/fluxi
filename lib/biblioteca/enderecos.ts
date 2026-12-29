// Os endereços das páginas da Biblioteca (decisão 323).
/** Com `ancora`, o endereço abre o documento naquele ponto. */
export const enderecoNaBiblioteca = (tipo: 'processo' | 'pop', id: string, ancora?: string) => `/biblioteca/${tipo}/${id}${ancora ? `#${ancora}` : ''}`;

const ID = '([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})';
const DOCUMENTO = new RegExp(`^/app/(pops|processos)/${ID}(?:/|$)`), AREA = new RegExp(`^/app/areas/${ID}/?$`);
/** O endereço da Biblioteca no lugar de um do INCFlow: o mesmo documento ou área (o id é o mesmo) ou, sem um, o início. */
export function naBibliotecaEmVezDe(caminho: string): string {
  // O id vai em minúsculas, como o banco devolve: a Biblioteca compara letra por letra.
  const doc = DOCUMENTO.exec(caminho), area = AREA.exec(caminho);
  if (doc) return enderecoNaBiblioteca(doc[1] === 'pops' ? 'pop' : 'processo', doc[2].toLowerCase());
  return area ? `/biblioteca/area/${area[1].toLowerCase()}` : '/biblioteca';
}
