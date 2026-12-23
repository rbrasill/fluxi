import { Icone } from '@/components/Icone';
import { Galho } from '@/components/processo/Galho';
import { equipeDaAtividade, type EtapaPublica } from '@/lib/processo/etapas';

// As etapas do processo para leitura (decisão 299), com o mesmo desenho do PDF (decisões 300 e 303): o número num círculo,
// o título num cartão, quem faz em azul, a linha de pontos que desce até a próxima etapa e cada atividade da etapa
// (decisão 307) saindo dela numa curva, até um círculo vazio. A equipe da atividade só aparece quando não é a da etapa.
// Usadas na página pública, na prévia e nas versões publicadas do processo.

const Equipe = ({ nome }: { nome: string }) => (nome ? <span className="etapas-equipe"><Icone nome="pessoa" tamanho={15} />{nome}</span> : null);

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
                    <Galho largura={56} className="etapas-pub-galho" />
                    <h4><span className="etapas-pub-sub-num">{i + 1}.{k + 1}</span> {s.nome}</h4>
                    <Equipe nome={equipeDaAtividade(e, s)} />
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
