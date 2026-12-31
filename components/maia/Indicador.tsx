import type { ReactNode } from 'react';
import { Icone } from '@/components/Icone';

// Os cartões de indicador dos painéis de custo (decisão 264): o Painel da Maia, o painel de uma entrevista e os
// Custos da Maia de uma organização, área ou processo. Um rótulo, um número grande e uma linha de apoio.

/** A grade dos cartões: uma lista de definições, para o leitor de tela ler rótulo e valor juntos. */
export function Indicadores({ children, colunas = 3 }: { children: ReactNode; colunas?: 1 | 2 | 3 }) {
  return <dl className={`pm-indicadores pm-colunas-${colunas}`}>{children}</dl>;
}

export function Indicador({ rotulo, valor, icone, destaque = false, children }: { rotulo: string; valor: ReactNode; icone: string; destaque?: boolean; children?: ReactNode }) {
  return (
    <div className={`pm-indicador${destaque ? ' pm-destaque' : ''}`}>
      <dt>
        <span>{rotulo}</span>
        <span className="pm-indicador-icone"><Icone nome={icone} tamanho={18} /></span>
      </dt>
      <dd>
        <strong>{valor}</strong>
        {children ? <span className="pm-indicador-apoio">{children}</span> : null}
      </dd>
    </div>
  );
}

/** A etiqueta pequena e neutra: o preço por minuto, o modelo em uso, o mês atual. */
export const Etiqueta = ({ children, tom = 'neutro' }: { children: ReactNode; tom?: 'neutro' | 'indigo' | 'verde' }) => <span className={`pm-etiqueta pm-etiqueta-${tom}`}>{children}</span>;
