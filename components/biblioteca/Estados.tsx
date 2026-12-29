'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';

// Os três estados de uma tela da Biblioteca antes do conteúdo: carregando, não encontrado e falha.

export function Carregando() {
  return <div className="w sec"><p className="sem" role="status">Carregando…</p></div>;
}

export function NaoEncontrado({ area }: { area?: boolean }) {
  const titulo = area ? 'Área não encontrada' : 'Documento não encontrado';
  useEffect(() => fixarTitulo(`${titulo} · Biblioteca INCFlow`), [titulo]);
  return (
    <div className="w sec">
      <div className="vazio">
        <h1 tabIndex={-1} className="menor">{titulo}</h1>
        <p>{area ? 'Ela pode ter saído do ar ou você não tem acesso.' : 'Ele pode ter saído do ar ou você não tem acesso.'}</p>
        <Link className="btn" href="/biblioteca">Ir para o início</Link>
      </div>
    </div>
  );
}

export function Falha({ aoTentar }: { aoTentar: () => void }) {
  return (
    <div className="w sec">
      <div className="vazio" role="alert">
        <p>Não foi possível carregar agora. Tente de novo em instantes.</p>
        <button type="button" className="btn" onClick={aoTentar}>Tentar de novo</button>
      </div>
    </div>
  );
}
