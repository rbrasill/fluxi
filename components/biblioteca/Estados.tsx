'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';
import { carregarEu, entraNoIncflow, type Eu } from '@/lib/auth/eu';

// Os estados de uma tela da Biblioteca sem o conteúdo: carregando, não encontrado, falha e sem documentos.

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

/**
 * A Biblioteca sem nenhum documento para a pessoa. Quem não tem nada no INCFlow só consulta: para ela, o que falta é
 * acesso, e quem resolve é quem administra. Para os demais, vale o texto de sempre: nada foi publicado.
 */
export function SemDocumentos() {
  const [eu, setEu] = useState<Eu | null | undefined>(undefined);
  useEffect(() => { void carregarEu().then(setEu); }, []);
  if (eu === undefined) return null; // ainda não se sabe quem é: nenhum dos dois textos
  return (
    <div className="vazio">
      {entraNoIncflow(eu) ? <p>Nenhum documento publicado.</p> : (
        <>
          <p>Você ainda não tem documentos para consultar.</p>
          <p>Peça acesso a quem administra o INCFlow.</p>
        </>
      )}
    </div>
  );
}
