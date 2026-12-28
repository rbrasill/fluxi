'use client';
import { useId, useState } from 'react';
import { Icone } from '@/components/Icone';

/** Uma regra confirmada de acesso restrito que a pessoa vê: o que a escolha mostra. */
export type RegraRestrita = { id: string; codigo: string; texto: string };

/**
 * O bloco "Regras de negócio disponíveis" das janelas de gerar as etapas e o fluxograma com a Maia (decisões 319 e 321):
 * o título com o ícone das regras e, embaixo, a opção com a quantidade de regras que a Maia lê. As disponíveis são as
 * confirmadas sem acesso restrito: só elas vão para a Maia por padrão, porque o resultado é visto por todo o processo e
 * pode ser publicado. As de acesso restrito que a pessoa vê ficam de fora, e a janela avisa. Quem quiser pode incluir
 * algumas, uma a uma, só naquela geração (decisão 320): a lista vem fechada, sem nada marcado, e abre com o aviso de que
 * o conteúdo pode aparecer no resultado.
 */
export function OpcaoDasRegras({ disponiveis, restritas, escolhidas, aoEscolher, marcada, aoMudar, desligada }: {
  disponiveis: number; restritas: RegraRestrita[];
  /** Os ids das regras de acesso restrito que a pessoa incluiu. */
  escolhidas: string[]; aoEscolher: (ids: string[]) => void;
  marcada: boolean; aoMudar: () => void; desligada: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const titulo = useId(), painel = useId(), aviso = useId();
  const n = restritas.length, incluidas = restritas.filter((r) => escolhidas.includes(r.id)).length;
  const resumo = incluidas
    ? `${incluidas} de ${n} ${n === 1 ? 'regra' : 'regras'} com acesso restrito ${incluidas === 1 ? 'incluída' : 'incluídas'}`
    : n === 1 ? '1 regra com acesso restrito fica de fora' : `${n} regras com acesso restrito ficam de fora`;
  const alternar = (id: string) => aoEscolher(escolhidas.includes(id) ? escolhidas.filter((x) => x !== id) : [...escolhidas, id]);
  return (
    <div className="etapas-bloco bloco-das-regras">
      <h3 id={titulo} className="titulo-com-icone"><Icone nome="balanca" tamanho={16} />Regras de negócio disponíveis</h3>
      {!disponiveis && !n ? <p className="notice">Este processo ainda não tem regra confirmada.</p> : (
        <div className="lista-pessoas fontes-extras" role="group" aria-labelledby={titulo}>
          {disponiveis > 0 && (
            <label className={`pessoa-opcao${marcada ? ' marcada' : ''}`}>
              <input type="checkbox" checked={marcada} disabled={desligada} onChange={aoMudar} />
              <span className="pessoa-opcao-nome">{disponiveis === 1 ? '1 regra confirmada' : `${disponiveis} regras confirmadas`}</span>
            </label>
          )}
          {n > 0 && (
            <div className={`regras-restritas${disponiveis ? '' : ' sozinhas'}`}>
              <div className="regras-restritas-topo">
                <span className="regras-restritas-resumo" aria-live="polite"><Icone nome="cadeado" tamanho={13} traco={2} />{resumo}</span>
                <button type="button" className="regras-restritas-abrir" aria-expanded={aberto} aria-controls={painel} disabled={desligada} onClick={() => setAberto((x) => !x)}>
                  {n === 1 ? 'Escolher regra' : 'Escolher regras'}<Icone nome="seta-baixo" tamanho={14} traco={2} />
                </button>
              </div>
              {aberto && (
                <div id={painel} className="regras-restritas-painel">
                  <p id={aviso} className="aviso regras-restritas-aviso">O conteúdo destas regras pode aparecer nas etapas e no fluxograma.</p>
                  <div className="regras-restritas-lista" role="group" aria-label="Regras com acesso restrito" aria-describedby={aviso}>
                    {restritas.map((r) => {
                      const incluida = escolhidas.includes(r.id);
                      return (
                        <label key={r.id} className={`pessoa-opcao${incluida ? ' marcada' : ''}`}>
                          <input type="checkbox" checked={incluida} disabled={desligada} onChange={() => alternar(r.id)} />
                          <span className="regra-restrita-texto"><b>{r.codigo}</b> {r.texto}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
