'use client';
import { RicoPublico } from '@/components/publico/Referencias';
import type { EtapaDoDocumento } from '@/lib/pop/documento';
import type { ReferenciaPublica } from '@/lib/publico';

const ALTURA_MAXIMA = 520; // a das imagens em pé, como na página pública do POP

// O passo a passo do POP na Biblioteca: as etapas, os passos numerados do começo ao fim e, em cada um, o texto e depois
// a imagem. A imagem em pé tem a altura limitada, sem cortar. A linha que liga os números vem do CSS e só atravessa as etapas porque as seções são vizinhas: nada vai entre elas.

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
          const { imagem_largura: largura, imagem_altura: altura } = s.passo;
          const emPe = !!largura && !!altura && altura > largura;
          return (
            <li key={s.numero}>
              <span className="n"><span className="vh">Passo </span>{s.numero}</span>
              <div>
                {s.texto && <div className="tx rico"><RicoPublico valor={s.texto} refs={refs} de={null} /></div>}
                {src && (
                  <button type="button" className={emPe ? 'imagem retrato' : 'imagem'} style={emPe ? { width: `min(100%, ${Math.round((ALTURA_MAXIMA * largura) / altura)}px)` } : undefined} onClick={() => aoAmpliar(s.numero)} aria-label={`Ampliar a tela do passo ${s.numero}`} title="Clique para ampliar">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Tela do passo ${s.numero}`} width={largura} height={altura} loading="lazy" onError={aoFalharImagem} />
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
