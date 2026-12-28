import Link from 'next/link';
import { type ReactNode } from 'react';
import { Icone } from '@/components/Icone';

// A faixa no alto da página do documento: o caminho, o tipo, o nome, para que serve e os dados, cada um com o ícone num
// círculo. No processo, o papel e a textura do PDF; no POP, a faixa verde.

// Os dois ícones do protótipo que não existem em Icone.
const PROPRIOS: Record<string, string> = {
  area: 'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18zM6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4',
  codigo: 'M5 9h15M4 15h15M10 4L8 20M16 4l-2 16',
};

const IconeDoFato = ({ nome }: { nome: string }) => (PROPRIOS[nome] ? (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PROPRIOS[nome]} /></svg>
) : <Icone nome={nome === 'versao' ? 'versoes' : nome} tamanho={18} />);

export function CabecalhoDoDocumento({ tipo, caminho, nome, texto, fatos, pdf, editar }: {
  tipo: 'processo' | 'pop';
  caminho: { nome: string; href: string }[];
  nome: string;
  texto: ReactNode;
  fatos: { icone: string; rotulo: string; valor: string }[];
  pdf?: string;
  editar?: string;
}) {
  const comValor = fatos.filter((f) => f.valor);
  return (
    <div className={`faixa ${tipo === 'pop' ? 'bpo' : 'papel'}`}>
      <nav className="trilha w" aria-label="Caminho">
        <ol>{caminho.map((c) => <li key={c.href}><Link href={c.href}>{c.nome}</Link></li>)}</ol>
      </nav>
      <div className="w">
        <p className="tipo">{tipo === 'pop' ? 'POP · Procedimento Operacional Padrão' : 'Processo'}</p>
        <h1 tabIndex={-1}>{nome}</h1>
        {texto ? <div className="lead rico">{texto}</div> : null}
        {comValor.length > 0 && (
          <dl className={comValor.length > 6 ? 'fatos quatro' : 'fatos'}>
            {comValor.map((f) => (
              <div key={f.rotulo}>
                <span className="bola"><IconeDoFato nome={f.icone} /></span>
                <dt>{f.rotulo}</dt>
                <dd className={f.icone === 'codigo' ? 'cod' : undefined}>{f.valor}</dd>
              </div>
            ))}
          </dl>
        )}
        {(pdf || editar) && (
          <div className="acoes">
            {pdf && <a className="btn" href={pdf} download><Icone nome="baixar" tamanho={20} />Baixar em PDF</a>}
            {editar && <Link className="btn s" href={editar}><Icone nome="editar" tamanho={20} />Abrir no INCFlow</Link>}
          </div>
        )}
      </div>
    </div>
  );
}
