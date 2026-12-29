// Os endereços das páginas da Biblioteca (decisão 323).
/** Com `ancora`, o endereço abre o documento naquele ponto. */
export const enderecoNaBiblioteca = (tipo: 'processo' | 'pop', id: string, ancora?: string) => `/biblioteca/${tipo}/${id}${ancora ? `#${ancora}` : ''}`;
