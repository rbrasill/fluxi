'use client';
import { useId } from 'react';
import { TRACO_DOS_ICONES } from '@/lib/icones';

// Ícones dos dois botões de IA do POP (decisão 238), em degradê com as cores da plataforma: teal (IA), índigo
// (cor principal) e rosa (Maia). "texto" é o Melhorar com IA (quadro com "AI" e uma estrela); "etapa" é o
// Revisar a ordem da etapa (círculo aberto com três estrelas). Desenho próprio, no traço dos outros ícones.

const DESENHOS = {
  etapa: {
    traco: 'M13.65 2.64A9.5 9.5 0 1 1 10.35 2.64',
    cheio: 'M12.5 4.4Q13.1 8.7 17.4 9.3Q13.1 9.9 12.5 14.2Q11.9 9.9 7.6 9.3Q11.9 8.7 12.5 4.4zM7.8 13Q8.15 15.35 10.5 15.7Q8.15 16.05 7.8 18.4Q7.45 16.05 5.1 15.7Q7.45 15.35 7.8 13zM16 14Q16.28 15.72 18 16Q16.28 16.28 16 18Q15.72 16.28 14 16Q15.72 15.72 16 14z',
  },
  texto: {
    traco: 'M13 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5M6.5 17l2.25-7 2.25 7M7.3 14.6h2.9M13.5 10v7',
    cheio: 'M18.5 1.7Q18.95 5.05 22.3 5.5Q18.95 5.95 18.5 9.3Q18.05 5.95 14.7 5.5Q18.05 5.05 18.5 1.7z',
  },
} as const;

export function IconeIa({ tipo, tamanho = 18 }: { tipo: keyof typeof DESENHOS; tamanho?: number }) {
  const id = `ia-${useId().replace(/[^\w-]/g, '')}`; // o id do React pode trazer sinais que não cabem num url(#…)
  const d = DESENHOS[tipo];
  return (
    <svg className="icone-ia" width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="3" y1="21" x2="21" y2="3">
          <stop offset="0" style={{ stopColor: 'var(--teal-500, #2A9D8F)' }} />
          <stop offset=".5" style={{ stopColor: 'var(--indigo-500, #6366F1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--maia-500, #EC4899)' }} />
        </linearGradient>
      </defs>
      <path d={d.traco} stroke={`url(#${id})`} strokeWidth={TRACO_DOS_ICONES} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d.cheio} fill={`url(#${id})`} />
    </svg>
  );
}
