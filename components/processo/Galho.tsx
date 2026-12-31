/**
 * O caminho até uma atividade da etapa, como no PDF (decisões 300, 303 e 306): uma curva de pontos redondos e um círculo vazio na
 * ponta. `largura` vai da linha que desce até o fim do círculo, que tem o centro a 11px do topo.
 */
export const Galho = ({ largura, raio = 3.3, className }: { largura: number; raio?: number; className: string }) => {
  const centro = largura - raio - 1.7;
  return (
    <svg className={className} width={largura} height="16" viewBox={`0 0 ${largura} 16`} aria-hidden="true" focusable="false">
      <path d={`M1.5 0 C1.5 7 6 11 14 11 H${centro - raio - 3.7}`} fill="none" stroke="#C6C8DA" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="0 5.2" />
      <circle cx={centro} cy="11" r={raio} fill="#fff" stroke="#A9ADC9" strokeWidth="1.5" />
    </svg>
  );
};
