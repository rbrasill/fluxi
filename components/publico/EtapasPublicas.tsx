import { Icone } from '@/components/Icone';
import type { EtapaPublica } from '@/lib/processo/etapas';

// As etapas do processo para leitura (decisão 299), com o mesmo desenho do PDF (decisões 300 e 303): o número num círculo,
// o título num cartão, quem faz em azul, a linha de pontos que desce até a próxima etapa e a subetapa saindo dela numa
// curva, até um círculo vazio. Usadas na página pública, na prévia e nas versões publicadas do processo.

const Equipe = ({ nome }: { nome: string }) => (nome ? <span className="etapas-equipe"><Icone nome="pessoa" tamanho={15} />{nome}</span> : null);

/** O caminho da linha até a subetapa: a curva em pontos redondos e o círculo vazio ao lado do nome. */
const Galho = () => (
  <svg className="etapas-pub-galho" width="56" height="16" viewBox="0 0 56 16" aria-hidden="true" focusable="false">
    <path d="M1.5 0 C1.5 7 6 11 14 11 H44" fill="none" stroke="#C6C8DA" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="0 5.2" />
    <circle cx="51" cy="11" r="3.3" fill="none" stroke="#A9ADC9" strokeWidth="1.4" />
  </svg>
);

export function EtapasPublicas({ etapas, pdf }: { etapas: EtapaPublica[] | undefined; pdf?: string }) {
  if (!etapas?.length) return null;
  return (
    <section className="pub-secao" id="etapas">
      <div className="pub-secao-topo">
        <h2>Etapas do processo</h2>
        {pdf && <a className="btn btn-ghost" href={pdf} download><Icone nome="baixar" tamanho={16} />Baixar PDF</a>}
      </div>
      <ol className="etapas-pub" role="list">
        {etapas.map((e, i) => {
          const ultima = i === etapas.length - 1;
          return (
            <li key={i}>
              <span className="etapas-pub-num" aria-hidden="true">{i + 1}</span>
              <div className="etapas-pub-blocos">
                <div className="etapas-pub-bloco">
                  {(!ultima || e.subetapas.length > 0) && <span className="etapas-pub-linha" aria-hidden="true" />}
                  <h3><span className="sr-only">Etapa {i + 1}: </span>{e.nome}</h3>
                  <Equipe nome={e.equipe} />
                  {e.texto && <p>{e.texto}</p>}
                </div>
                {e.subetapas.map((s, k) => (
                  <div className="etapas-pub-bloco etapas-pub-sub" key={k}>
                    {(!ultima || k < e.subetapas.length - 1) && <span className="etapas-pub-linha" aria-hidden="true" />}
                    <Galho />
                    <h4>{s.nome}</h4>
                    <Equipe nome={s.equipe} />
                    {s.texto && <p>{s.texto}</p>}
                  </div>
                ))}
              </div>
              {!ultima && <span className="etapas-pub-seta" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
