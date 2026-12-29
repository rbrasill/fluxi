import type { ReactNode } from 'react';
import { Icone } from '@/components/Icone';

// O cartão da coluna lateral com uma chave que liga e desliga: "Biblioteca" (decisão 332) e "Página pública" (decisões 34
// e 77), na página do processo e na do POP. Mostra a situação, a versão publicada e a data dela, e mais nada.

export type VersaoNoCartao = { versao: string | null; publicadoEm: string | null };

export function CartaoComChave({ rotulo, icone, titulo, situacao, ligada, apagada, nomeDaChave, dica, aviso, publicada, aoAlternar, children }: {
  rotulo: string; // o nome do cartão para leitor de tela
  icone: string;
  titulo: string;
  situacao: string;
  ligada: boolean;
  apagada: boolean;
  nomeDaChave: string;
  dica?: string;
  /** Uma linha antes da versão. */
  aviso?: string;
  /** Nula: o documento ainda não foi publicado. */
  publicada: VersaoNoCartao | null;
  aoAlternar: () => void;
  children?: ReactNode;
}) {
  return (
    <section className="cartao cartao-lateral publica-cartao" aria-label={rotulo}>
      <div className="lateral-topo">
        <span className="lateral-icone"><Icone nome={icone} tamanho={20} /></span>
        <div className="lateral-titulo" aria-live="polite">
          <h3>{titulo}</h3>
          <span className={`estado-publica${ligada ? ' online' : ''}`}>{situacao}</span>
        </div>
        <button type="button" role="switch" aria-checked={ligada} aria-label={nomeDaChave} className={`interruptor${ligada ? ' ligado' : ''}`} onClick={aoAlternar} disabled={apagada} title={dica}>
          <span aria-hidden="true" />
        </button>
      </div>
      {aviso && <p className="lateral-texto">{aviso}</p>}
      {publicada?.publicadoEm && (
        <p className="lateral-texto">
          {publicada.versao && <><b>Versão:</b> {publicada.versao}<br /></>}
          <b>Publicação:</b> {new Date(publicada.publicadoEm).toLocaleDateString('pt-BR')}
        </p>
      )}
      {children && <div className="publica-acoes">{children}</div>}
    </section>
  );
}
