'use client';
import { useEffect, useRef, useState } from 'react';
import type { FotoGuardada } from '@/lib/demonstracao/fotos-guardadas';
import { LIMITES_DA_DEMONSTRACAO, relogio } from '@/lib/demonstracao/tipos';

// Depois da conversa: a pessoa escolhe quais fotos entram no rascunho. Até aqui elas estão só no telefone; só as marcadas
// são enviadas e guardadas.

type Props = {
  fotos: FotoGuardada[];
  /** Os números das fotos desmarcadas. Quem guarda é a página: a escolha não se perde ao voltar nem quando o envio falha. */
  fora: number[];
  aoMudar: (fora: number[]) => void;
  erro: string | null;
  aoGerar: (escolhidas: FotoGuardada[]) => void;
  aoVoltar: () => void;
};

export function EscolherFotos({ fotos, fora, aoMudar, erro, aoGerar, aoVoltar }: Props) {
  const [ampliada, setAmpliada] = useState<number | null>(null);
  const titulo = useRef<HTMLParagraphElement>(null);
  const veioDe = useRef<HTMLElement | null>(null);
  useEffect(() => { titulo.current?.focus(); }, []);
  const ampliar = (n: number, e: React.MouseEvent<HTMLElement>) => { veioDe.current = e.currentTarget; setAmpliada(n); };
  const fechar = () => { setAmpliada(null); veioDe.current?.focus(); };
  // Os endereços das imagens nascem e morrem no mesmo efeito: assim o que a tela mostra nunca foi revogado.
  const [urls, setUrls] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    const novas = new Map(fotos.map((f) => [f.n, URL.createObjectURL(f.blob)]));
    setUrls(novas);
    return () => { novas.forEach((u) => URL.revokeObjectURL(u)); };
  }, [fotos]);
  useEffect(() => {
    if (ampliada === null) return;
    // Esc fecha, e o Tab não sai da foto ampliada para o que está atrás dela.
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); else if (e.key === 'Tab') e.preventDefault(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ampliada]);
  const escolhidas = fotos.filter((f) => !fora.includes(f.n));
  const quantas = escolhidas.length, demais = quantas > LIMITES_DA_DEMONSTRACAO.fotos;
  return (
    <div className="demo-escolha">
      <p ref={titulo} tabIndex={-1} className="demo-instrucao">Escolha as fotos do rascunho. As desmarcadas são apagadas.</p>
      <p className="notice">Confira se não aparece rosto, crachá ou documento. Toque na foto para ampliar.</p>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      <ul className="demo-fotos">
        {fotos.map((f) => (
          <li key={f.n} data-fora={fora.includes(f.n) || undefined}>
            <button type="button" className="demo-foto" onClick={(e) => ampliar(f.n, e)} aria-label={`Ampliar a foto ${f.n}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls.get(f.n)} alt={`Foto ${f.n}`} />
            </button>
            <label className="demo-marcar">
              <input type="checkbox" checked={!fora.includes(f.n)} onChange={() => aoMudar(fora.includes(f.n) ? fora.filter((n) => n !== f.n) : [...fora, f.n])} />
              <span>Foto {f.n} · {relogio(f.momento_ms / 1000)}{f.quem === 'maia' ? ' · pela Maia' : ''}</span>
            </label>
            {f.dizia && <p className="notice"><q>{f.dizia}</q></p>}
          </li>
        ))}
      </ul>
      <div className="demo-acoes">
        {demais && <p className="aviso" role="status">Escolha até {LIMITES_DA_DEMONSTRACAO.fotos} fotos.</p>}
        <button type="button" className="btn btn-primary" disabled={demais} onClick={() => aoGerar(escolhidas)}>
          {quantas === 0 ? 'Gerar rascunho sem fotos' : `Gerar rascunho com ${quantas} ${quantas === 1 ? 'foto' : 'fotos'}`}
        </button>
        <button type="button" className="btn" onClick={aoVoltar}>Voltar</button>
      </div>
      {ampliada !== null && (
        <div className="overlay" onClick={fechar}>
          <div className="dialog demo-ampliada" role="dialog" aria-modal="true" aria-label={`Foto ${ampliada}`} onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urls.get(ampliada)} alt={`Foto ${ampliada}`} />
            <div className="dialog-actions"><button type="button" className="btn btn-primary" autoFocus onClick={fechar}>Fechar</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
