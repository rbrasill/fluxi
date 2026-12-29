'use client';
import { useEffect, useState } from 'react';
import type { FotoGuardada } from '@/lib/demonstracao/fotos-guardadas';
import { relogio } from '@/lib/demonstracao/tipos';

// Depois da conversa: a pessoa escolhe quais fotos entram no rascunho. Até aqui elas estão só no telefone; só as marcadas
// são enviadas e guardadas.

export function EscolherFotos({ fotos, erro, aoGerar, aoVoltar }: { fotos: FotoGuardada[]; erro: string | null; aoGerar: (escolhidas: FotoGuardada[]) => void; aoVoltar: () => void }) {
  const [fora, setFora] = useState<Set<number>>(new Set());
  const [ampliada, setAmpliada] = useState<number | null>(null);
  // Os endereços das imagens nascem e morrem no mesmo efeito: assim o que a tela mostra nunca foi revogado.
  const [urls, setUrls] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    const novas = new Map(fotos.map((f) => [f.n, URL.createObjectURL(f.blob)]));
    setUrls(novas);
    return () => { novas.forEach((u) => URL.revokeObjectURL(u)); };
  }, [fotos]);
  useEffect(() => {
    if (ampliada === null) return;
    const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape') setAmpliada(null); };
    window.addEventListener('keydown', fechar);
    return () => window.removeEventListener('keydown', fechar);
  }, [ampliada]);
  const escolhidas = fotos.filter((f) => !fora.has(f.n));
  const quantas = escolhidas.length;
  return (
    <div className="demo-escolha">
      <p className="demo-instrucao">Escolha as fotos do rascunho. As desmarcadas são apagadas.</p>
      <p className="notice">Confira se não aparece rosto, crachá ou documento. Toque na foto para ampliar.</p>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      <ul className="demo-fotos">
        {fotos.map((f) => (
          <li key={f.n} data-fora={fora.has(f.n) || undefined}>
            <button type="button" className="demo-foto" onClick={() => setAmpliada(f.n)} aria-label={`Ampliar a foto ${f.n}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls.get(f.n)} alt={`Foto ${f.n}`} />
            </button>
            <label className="demo-marcar">
              <input type="checkbox" checked={!fora.has(f.n)} onChange={() => setFora((antes) => { const novo = new Set(antes); if (novo.has(f.n)) novo.delete(f.n); else novo.add(f.n); return novo; })} />
              <span>Foto {f.n} · {relogio(f.momento_ms / 1000)}{f.quem === 'maia' ? ' · pela Maia' : ''}</span>
            </label>
            {f.dizia && <p className="notice"><q>{f.dizia}</q></p>}
          </li>
        ))}
      </ul>
      <div className="demo-acoes">
        <button type="button" className="btn btn-primary" onClick={() => aoGerar(escolhidas)}>
          {quantas === 0 ? 'Gerar rascunho sem fotos' : `Gerar rascunho com ${quantas} ${quantas === 1 ? 'foto' : 'fotos'}`}
        </button>
        <button type="button" className="btn" onClick={aoVoltar}>Voltar</button>
      </div>
      {ampliada !== null && (
        <div className="overlay" onClick={() => setAmpliada(null)}>
          <div className="dialog demo-ampliada" role="dialog" aria-modal="true" aria-label={`Foto ${ampliada}`} onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urls.get(ampliada)} alt={`Foto ${ampliada}`} />
            <div className="dialog-actions"><button type="button" className="btn btn-primary" autoFocus onClick={() => setAmpliada(null)}>Fechar</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
