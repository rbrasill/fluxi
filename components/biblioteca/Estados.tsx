'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';

// Os três estados de uma tela da Biblioteca antes do conteúdo: carregando, não encontrado e falha.

export function Carregando() {
  return <div className="w sec"><p className="sem" role="status">Carregando…</p></div>;
}

export function NaoEncontrado() {
  useEffect(() => fixarTitulo('Documento não encontrado · Biblioteca INCFlow'), []);
  return (
    <div className="w sec">
      <div className="vazio">
        <h1 tabIndex={-1} className="menor">Documento não encontrado</h1>
        <p>Ele pode ter saído do ar ou você não tem acesso.</p>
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
