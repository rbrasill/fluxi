import 'server-only';
import { gerarCodigo, type TipoDoCodigo } from '@/lib/codigo';
import { ErroApi } from './http';

// Inserir um documento com código novo (decisão 271). Sorteia de novo se o código já existe (chance desprezível) e,
// enquanto a migração 0048 não foi aplicada (o banco ainda exige o formato antigo), usa o código de antes.

type ErroDoBanco = { code?: string } | null | undefined;
const repetido = (e: ErroDoBanco) => e?.code === '23505';
const formatoRecusado = (e: ErroDoBanco) => e?.code === '23514'; // check_violation

/**
 * `inserir` recebe o código e devolve o erro do banco (ou lança). `antigo` dá o código do formato de antes, usado só
 * se o banco recusar o formato novo.
 */
export async function comCodigoNovo<T>(tipo: TipoDoCodigo, inserir: (codigo: string) => Promise<{ data: T | null; error: ErroDoBanco }>, antigo: () => string | Promise<string>): Promise<T> {
  for (let i = 0; i < 4; i++) {
    const r = await inserir(gerarCodigo(tipo));
    if (formatoRecusado(r.error)) break;
    if (repetido(r.error)) continue;
    if (r.error) throw r.error;
    return r.data as T;
  }
  for (let i = 0; i < 3; i++) {
    const r = await inserir(await antigo());
    if (repetido(r.error)) continue;
    if (r.error) throw r.error;
    return r.data as T;
  }
  throw new ErroApi(500, 'Não foi possível gerar um código único. Tente de novo.');
}

/** O código já está no formato novo (a migração 0048 foi aplicada para ele)? */
export const codigoNovo = (codigo: string | null | undefined) => /^(PR|PO|FL)-/.test(codigo ?? '');
