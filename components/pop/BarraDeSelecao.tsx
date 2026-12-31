'use client';
import { useEffect } from 'react';
import { Icone } from '@/components/Icone';

// Barra que aparece no pé da tela quando há passos marcados no editor do POP (decisão 239): diz quantos são,
// leva todos de uma vez para outra etapa e limpa a marcação. Depois de mover, mostra por alguns segundos
// para onde foram, com um atalho para ver.

export type Movidos = { quantos: number; destino: number; nome: string };

export function BarraDeSelecao({ quantos, etapas, aoMover, aoLimpar, movidos, aoVer }: {
  quantos: number;
  /** As etapas para onde dá para mover (as outras ficam de fora: todos os marcados já estão nelas). */
  etapas: { indice: number; nome: string }[];
  aoMover: (destino: number) => void;
  aoLimpar: () => void;
  movidos: Movidos | null;
  aoVer: (destino: number) => void;
}) {
  // Esc limpa a marcação, a não ser que a tecla seja de um campo, de um menu ou de uma janela aberta.
  useEffect(() => {
    if (!quantos) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      aoLimpar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [quantos, aoLimpar]);

  if (!quantos && !movidos) return null;

  if (!quantos && movidos) {
    return (
      <div className="barra-selecao" role="status">
        <Icone nome="check" tamanho={16} />
        <span>{movidos.quantos === 1 ? '1 passo movido' : `${movidos.quantos} passos movidos`} para a Etapa {movidos.destino + 1}{movidos.nome ? `: ${movidos.nome}` : ''}</span>
        <button type="button" className="btn btn-ghost barra-selecao-ver" onClick={() => aoVer(movidos.destino)}>Ver</button>
      </div>
    );
  }

  return (
    <div className="barra-selecao" role="region" aria-label="Passos marcados">
      <span className="barra-selecao-conta" aria-live="polite"><b>{quantos}</b> {quantos === 1 ? 'passo marcado' : 'passos marcados'}</span>
      {etapas.length > 0 && (
        <select aria-label="Mover os passos marcados para a etapa" value="" onChange={(e) => e.target.value !== '' && aoMover(Number(e.target.value))}>
          <option value="">Mover para…</option>
          {etapas.map((x) => <option key={x.indice} value={x.indice}>Etapa {x.indice + 1}{x.nome ? `: ${x.nome}` : ''}</option>)}
        </select>
      )}
      <button type="button" className="btn btn-ghost btn-icon" onClick={aoLimpar} aria-label="Desmarcar todos (Esc)" title="Desmarcar todos (Esc)">
        <Icone nome="fechar" tamanho={16} />
      </button>
    </div>
  );
}
