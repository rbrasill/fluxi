'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';
import { useEu } from '@/lib/auth/eu';
import { listarPopsParaCriar, listarPopsParaValidar, type PopParaCriar, type PopParaValidar } from '@/lib/pops';

// O aviso do Início (decisão 175): os POPs que a pessoa logada tem para criar. Some quando o POP é publicado.

// Os POPs que a pessoa logada foi escolhida para validar (decisão 177): o aviso aparece na escolha e muda quando
// a criação é concluída (o POP é publicado). Some quando ela valida.
function PopsParaValidar() {
  const [lista, setLista] = useState<PopParaValidar[]>([]);
  useEffect(() => { listarPopsParaValidar().then(setLista).catch(() => setLista([])); }, []);
  if (!lista.length) return null;
  const um = lista.length === 1 ? lista[0] : null;
  const prontos = lista.filter((p) => p.pronto).length;
  return (
    <div className="entrevistas-pendentes pops-para-criar pops-para-validar" role="status">
      <Icone nome="check" tamanho={18} />
      {um ? (
        <>
          {um.pronto
            ? <span>O POP <strong>{um.nome}</strong>{um.processo ? <>, do processo {um.processo},</> : null} está pronto para você validar.</span>
            : <span>Você é responsável por validar o POP <strong>{um.nome}</strong>{um.processo ? <>, do processo {um.processo}</> : null}. A validação começa quando {um.criador ? `${um.criador} concluir a criação` : 'a criação for concluída'}.</span>}
          <Link className={um.pronto ? 'btn btn-primary' : 'btn'} href={`/app/pops/${um.id}`}>Abrir POP</Link>
        </>
      ) : (
        <div className="pops-para-criar-lista">
          <span>Você é responsável por validar <strong>{lista.length} POPs</strong>{prontos ? <> ({prontos === 1 ? '1 pronto' : `${prontos} prontos`} para validar)</> : null}:</span>
          <ul>
            {lista.map((p) => <li key={p.id}><Link href={`/app/pops/${p.id}`}>{p.nome}</Link>{p.processo ? <small> · {p.processo}</small> : null}<small> · {p.pronto ? 'pronto para validar' : 'aguardando a criação'}</small></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

export function PopsParaCriar() {
  const eu = useEu();
  if (!eu?.enabled) return null; // sem login (desenvolvimento) não há "você"
  return <><PopsParaCriarAviso /><PopsParaValidar /></>;
}

function PopsParaCriarAviso() {
  const [lista, setLista] = useState<PopParaCriar[]>([]);
  useEffect(() => { listarPopsParaCriar().then(setLista).catch(() => setLista([])); }, []);
  if (!lista.length) return null;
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
