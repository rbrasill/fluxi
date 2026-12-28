'use client';
import { RicoPublico } from '@/components/publico/Referencias';
import type { EtapaDoDocumento } from '@/lib/pop/documento';
import type { ReferenciaPublica } from '@/lib/publico';

// O passo a passo do POP na Biblioteca: as etapas, os passos numerados do começo ao fim e, em cada um, o texto e depois
// a imagem. A linha que liga os números vem do CSS e só atravessa as etapas porque as seções são vizinhas: nada vai entre elas.

export function PassosDoPop({ etapas, imagens, refs, aoAmpliar, aoFalharImagem }: {
  etapas: EtapaDoDocumento[];
  /** Endereço de cada imagem, pelo caminho dela. */
  imagens: Record<string, string>;
  refs: Record<string, ReferenciaPublica>;
  /** Recebe o número do passo cuja imagem foi clicada. */
  aoAmpliar: (passo: number) => void;
  aoFalharImagem: () => void;
}) {
  return etapas.map((e, i) => (
    <section key={e.ordem} className="etapa" id={`etapa-${i + 1}`}>
      <h3><small>Etapa {i + 1} de {etapas.length}</small>{e.nome}</h3>
      <ol className="passos">
        {e.passos.map((s) => {
          const src = s.imagem ? imagens[s.imagem] : undefined;
          return (
            <li key={s.numero}>
              <span className="n"><span className="vh">Passo </span>{s.numero}</span>
              <div>
                {s.texto && <div className="tx rico"><RicoPublico valor={s.texto} refs={refs} de={null} /></div>}
                {src && (
                  <button type="button" className="imagem" onClick={() => aoAmpliar(s.numero)} aria-label={`Ampliar a tela do passo ${s.numero}`} title="Clique para ampliar">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Tela do passo ${s.numero}`} width={s.passo.imagem_largura} height={s.passo.imagem_altura} loading="lazy" onError={aoFalharImagem} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  ));
}
