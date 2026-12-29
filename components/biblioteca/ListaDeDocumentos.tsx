'use client';
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { Icone } from '@/components/Icone';
import { codigoAchado, realcar, realcarOnde } from '@/lib/biblioteca/busca';
import { localizador } from '@/lib/biblioteca/catalogo';
import { enderecoNaBiblioteca } from '@/lib/biblioteca/enderecos';
import type { ItemDoCatalogo } from '@/lib/biblioteca/tipos';
import { useBiblioteca } from './Contexto';

// A lista de processos e POPs da Biblioteca: ícone do tipo, nome, uma segunda linha e um texto à direita. Sem
// `descricao`, a segunda linha diz onde o documento está: a área e, no POP, o processo. O processo ainda não publicado
// é marcado nela. Na busca, `termo` destaca as palavras achadas, `complemento` acrescenta uma linha e `ancora` diz em
// que ponto o documento abre.

/** Os pedaços de `realcar` e `trecho`, com os marcados em <mark>. */
export const destacado = (pedacos: { texto: string; marcado: boolean }[]) => pedacos.map((p, i) => (p.marcado ? <mark key={i}>{p.texto}</mark> : p.texto));

export function ListaDeDocumentos({ itens, mostrarTipo = true, descricao, direita, termo, complemento, ancora }: {
  itens: ItemDoCatalogo[];
  mostrarTipo?: boolean;
  descricao?: (i: ItemDoCatalogo) => string;
  direita?: (i: ItemDoCatalogo) => string;
  termo?: string;
  complemento?: (i: ItemDoCatalogo) => ReactNode;
  ancora?: (i: ItemDoCatalogo) => string;
}) {
  const { catalogo } = useBiblioteca();
  const onde = useMemo(() => localizador(catalogo), [catalogo]);

  return (
    <ul className="lst">
      {itens.map((i) => {
        const pop = i.tipo === 'pop';
        const linha = (descricao ?? onde)(i);
        const extra = complemento?.(i);
        // No achado pelo código, o nome não é o que explica o resultado: fica sem destaque.
        // A linha de onde ele está, também; e o código aparece nela quando não é o que já está à direita.
        const codigo = termo ? codigoAchado(i, termo) : null;
        const nome = termo && !codigo ? destacado(realcar(i.nome, termo)) : i.nome;
        const codigoNaLinha = codigo && codigo !== direita?.(i) ? codigo : null;
        return (
          <li key={`${i.tipo}:${i.id}`}>
            <Link href={enderecoNaBiblioteca(i.tipo, i.id, ancora?.(i))}>
              <span className={pop ? 'ic po' : 'ic'}><Icone nome={pop ? 'pop' : 'processos'} tamanho={24} /></span>
              <div>
                <div className="nm">{mostrarTipo && <><span className={pop ? 'tag po' : 'tag'}>{pop ? 'POP' : 'Processo'}</span>{' '}</>}{nome}</div>
                {(codigoNaLinha || linha) && (
                  <p className="duas">
                    {codigoNaLinha && <><mark>{codigoNaLinha}</mark>{linha && ' · '}</>}
                    {termo && !codigo && !descricao ? destacado(realcarOnde(linha, termo)) : linha}
                  </p>
                )}
                {extra && <p className="achado">{extra}</p>}
              </div>
              <div className="d">{direita?.(i)}</div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
