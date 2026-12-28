import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ProvedorDaBiblioteca } from '@/components/biblioteca/Contexto';
import { Topo } from '@/components/biblioteca/Topo';
import './biblioteca.css';

// A casca da Biblioteca (decisão 323): espaço próprio, com topo próprio, fora do menu do INCFlow.

export const metadata: Metadata = { title: 'Biblioteca INCFlow' };

export default function LayoutDaBiblioteca({ children }: { children: ReactNode }) {
  return (
    <div className="bib">
      <a className="pular" href="#conteudo">Pular para o conteúdo</a>
      <ProvedorDaBiblioteca>
        <Topo />
        <main id="conteudo" tabIndex={-1}>{children}</main>
      </ProvedorDaBiblioteca>
    </div>
  );
}
