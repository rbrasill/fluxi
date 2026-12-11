/**
 * Roda `fn` em cada item, até `limite` ao mesmo tempo. Serve para cópias com muitos arquivos (prints de um POP):
 * um de cada vez, 80 prints levavam um minuto e meio; vários de uma vez, alguns segundos.
 */
export async function emParalelo<T>(itens: readonly T[], limite: number, fn: (item: T) => Promise<void>): Promise<void> {
  let proximo = 0;
  const trabalhador = async () => { while (proximo < itens.length) await fn(itens[proximo++]); };
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
}
