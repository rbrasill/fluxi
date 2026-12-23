/**
 * O caminho até uma subetapa, como no PDF (decisões 300, 303 e 305): uma curva de pontos redondos e um círculo vazio na
 * ponta, ao lado do nome. `largura` é a do desenho inteiro; o círculo fica a 11px do topo. `acima`: quantos px de linha
 * descem antes da curva, para fora do desenho (quando o caminho não sai de uma linha que já passa ali).
 */
export const Galho = ({ largura, acima = 0, className }: { largura: number; acima?: number; className: string }) => (
  <svg className={className} width={largura} height="16" viewBox={`0 0 ${largura} 16`} aria-hidden="true" focusable="false">
    <path d={`M1.5 ${-acima} V0 C1.5 7 6 11 14 11 H${largura - 12}`} fill="none" stroke="#C6C8DA" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="0 5.2" />
    <circle cx={largura - 5} cy="11" r="3.3" fill="none" stroke="#A9ADC9" strokeWidth="1.4" />
  </svg>
);
