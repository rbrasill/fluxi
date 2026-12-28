'use client';
import Link from 'next/link';
import { Icone } from '@/components/Icone';
import { enderecoNaBiblioteca } from '@/lib/biblioteca/enderecos';
import type { ItemDoCatalogo } from '@/lib/biblioteca/tipos';
import { useBiblioteca } from './Contexto';

// A lista de processos e POPs da Biblioteca: ícone do tipo, nome, uma segunda linha e um texto à direita. Sem
// `descricao`, a segunda linha diz onde o documento está: a área e, no POP, o processo. O processo ainda não publicado
// é marcado nela.

export function ListaDeDocumentos({ itens, mostrarTipo = true, descricao, direita }: {
  itens: ItemDoCatalogo[];
  mostrarTipo?: boolean;
  descricao?: (i: ItemDoCatalogo) => string;
  direita?: (i: ItemDoCatalogo) => string;
}) {
  const { catalogo } = useBiblioteca();
  const onde = (i: ItemDoCatalogo) => [
    catalogo?.areas.find((a) => a.id === i.area_id)?.nome,
    i.tipo === 'pop' && catalogo?.processos.find((p) => p.id === i.processo_id)?.nome,
    i.tipo === 'processo' && !i.publicado && 'Processo não publicado',
  ].filter(Boolean).join(' · ');

  return (
    <ul className="lst">
      {itens.map((i) => {
        const pop = i.tipo === 'pop';
        const linha = (descricao ?? onde)(i);
        return (
          <li key={`${i.tipo}:${i.id}`}>
            <Link href={enderecoNaBiblioteca(i.tipo, i.id)}>
              <span className={pop ? 'ic po' : 'ic'}><Icone nome={pop ? 'pop' : 'processos'} tamanho={24} /></span>
              <div>
                <div className="nm">{mostrarTipo && <><span className={pop ? 'tag po' : 'tag'}>{pop ? 'POP' : 'Processo'}</span>{' '}</>}{i.nome}</div>
                {linha && <p className="duas">{linha}</p>}
              </div>
              <div className="d">{direita?.(i)}</div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
