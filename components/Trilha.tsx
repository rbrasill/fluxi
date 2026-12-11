import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icone } from '@/components/Icone';

// A trilha de navegação (decisões 195 e 196): cada nível com o tipo em letra pequena e o nome. O último é onde a
// pessoa está: o nome em preto mais forte, com aria-current. A mesma em todas as telas.

const TIPOS = {
  organizacao: 'Organização',
  area: 'Área',
  processo: 'Processo',
  pop: 'POP',
  versoes: 'Histórico',
  versao: 'Versão',
  gravacao: 'Gravação',
  conversas: 'Laboratório',
  painel: 'Laboratório',
  entrevista: 'Entrevista',
  tarefas: 'Início',
  conta: 'Conta',
} as const;

export type NivelDaTrilha = {
  tipo: keyof typeof TIPOS;
  /** O nome do nível (o da organização, da área, do processo…). */
  nome: string;
  /** Para onde o nível leva; sem ele, o nível é só texto. O último nunca é link. */
  href?: string;
  /** No lugar do nome, um controle (o seletor de processo do POP sem processo). */
  conteudo?: ReactNode;
};

export function Trilha({ niveis }: { niveis: NivelDaTrilha[] }) {
  return (
    <nav className="trilha" aria-label="Caminho">
      <ol>
        {niveis.map((n, i) => {
          const atual = i === niveis.length - 1;
          const corpo = (
            <span className="trilha-texto">
              <small>{TIPOS[n.tipo]}</small>
              {n.conteudo ?? <span className="trilha-nome">{n.nome}</span>}
            </span>
          );
          return (
            <li key={`${n.tipo}-${i}`}>
              {i > 0 && <span className="trilha-sep" aria-hidden="true"><Icone nome="avancar" tamanho={16} /></span>}
              {atual
                ? <span className="trilha-nivel atual" aria-current="page" title={n.conteudo ? undefined : n.nome}>{corpo}</span>
                : n.href
                  ? <Link className="trilha-nivel" href={n.href} title={n.nome}>{corpo}</Link>
                  : <span className="trilha-nivel" title={n.conteudo ? undefined : n.nome}>{corpo}</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
