'use client';
import { useBiblioteca } from '@/components/biblioteca/Contexto';
import { Carregando, Falha } from '@/components/biblioteca/Estados';

// Página provisória do início da Biblioteca: só confere a casca.

export default function InicioDaBiblioteca() {
  const { catalogo, estado, recarregar } = useBiblioteca();
  if (estado === 'erro') return <Falha aoTentar={recarregar} />;
  if (estado === 'carregando') return <Carregando />;
  return <div className="w sec"><h1 tabIndex={-1}>{catalogo?.organizacao?.nome ?? 'Biblioteca'}</h1></div>;
}
