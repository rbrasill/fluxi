'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';
import { useEu } from '@/lib/auth/eu';
import { listarPopsParaCriar, type PopParaCriar } from '@/lib/pops';

// O aviso do Início (decisão 175): os POPs que a pessoa logada tem para criar. Some quando o POP é publicado.

export function PopsParaCriar() {
  const eu = useEu();
  const [lista, setLista] = useState<PopParaCriar[]>([]);
  useEffect(() => { listarPopsParaCriar().then(setLista).catch(() => setLista([])); }, []);
  if (!eu?.enabled || !lista.length) return null; // sem login (desenvolvimento) não há "você"
  const um = lista.length === 1 ? lista[0] : null;
  return (
    <div className="entrevistas-pendentes pops-para-criar" role="status">
      <Icone nome="pop" tamanho={18} />
      {um ? (
        <>
          <span>Você é responsável por criar o POP <strong>{um.nome}</strong>{um.processo ? <>, do processo {um.processo}</> : null}.</span>
          <Link className="btn btn-primary" href={`/app/pops/${um.id}`}>Abrir POP</Link>
        </>
      ) : (
        <div className="pops-para-criar-lista">
          <span>Você é responsável por criar <strong>{lista.length} POPs</strong>:</span>
          <ul>
            {lista.map((p) => <li key={p.id}><Link href={`/app/pops/${p.id}`}>{p.nome}</Link>{p.processo ? <small> · {p.processo}</small> : null}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
