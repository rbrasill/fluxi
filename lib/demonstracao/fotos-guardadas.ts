'use client';
// As fotos tiradas ficam guardadas no próprio navegador (IndexedDB) até a pessoa escolher quais entram no rascunho: se a
// página recarregar ou o telefone bloquear, elas não se perdem. Nada sai do telefone por aqui. Quando o rascunho sai, ou o
// teste é excluído, são apagadas. Se o navegador não deixar guardar (modo privado, sem espaço), ficam só na memória.
import type { Foto } from './tipos';

export type FotoGuardada = Foto & { blob: Blob; dizia: string };
type Linha = FotoGuardada & { teste: string };

const BANCO = 'incflow-demonstracao', LOJA = 'fotos';
const naMemoria = new Map<string, FotoGuardada[]>();

function abrir(): Promise<IDBDatabase> {
  return new Promise((certo, errado) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => { pedido.result.createObjectStore(LOJA, { keyPath: ['teste', 'n'] }).createIndex('teste', 'teste'); };
    pedido.onsuccess = () => certo(pedido.result);
    pedido.onerror = () => errado(pedido.error);
  });
}
async function usar<T>(modo: IDBTransactionMode, f: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const banco = await abrir();
  try {
    return await new Promise<T>((certo, errado) => {
      const t = banco.transaction(LOJA, modo), pedido = f(t.objectStore(LOJA));
      t.oncomplete = () => certo(pedido.result);
      t.onerror = t.onabort = () => errado(t.error ?? pedido.error);
    });
  } finally {
    banco.close();
  }
}

export async function guardarFoto(teste: string, foto: FotoGuardada): Promise<void> {
  naMemoria.set(teste, [...(naMemoria.get(teste) ?? []).filter((f) => f.n !== foto.n), foto]);
  try { await usar('readwrite', (loja) => loja.put({ ...foto, teste } satisfies Linha)); } catch { /* fica na memória */ }
}

/** As fotos do teste, na ordem em que foram tiradas. */
export async function lerFotos(teste: string): Promise<FotoGuardada[]> {
  let fotos = naMemoria.get(teste) ?? [];
  try {
    const linhas = await usar<Linha[]>('readonly', (loja) => loja.index('teste').getAll(teste));
    if (linhas.length >= fotos.length) fotos = linhas.map(({ teste: _, ...f }) => f);
  } catch { /* só as da memória */ }
  return [...fotos].sort((a, b) => a.n - b.n);
}

export async function apagarFotos(teste: string): Promise<void> {
  naMemoria.delete(teste);
  try {
    const chaves = await usar<IDBValidKey[]>('readonly', (loja) => loja.index('teste').getAllKeys(teste));
    for (const chave of chaves) await usar('readwrite', (loja) => loja.delete(chave));
  } catch { /* nada guardado */ }
}
