'use client';
import { useId, useState } from 'react';
import { Icone } from '@/components/Icone';

/** Uma regra confirmada de acesso restrito que a pessoa vê: o que a escolha mostra. */
export type RegraRestrita = { id: string; codigo: string; texto: string };

/**
 * A opção "Regras de negócio disponíveis" das janelas de gerar as etapas e o fluxograma com a Maia (decisão 319). As
 * disponíveis são as confirmadas sem acesso restrito: só elas vão para a Maia por padrão, porque o resultado é visto por
 * todo o processo e pode ser publicado. As de acesso restrito que a pessoa vê ficam de fora, e a janela avisa. Quem
 * quiser pode incluir algumas, uma a uma, só naquela geração (decisão 320): a lista vem fechada, sem nada marcado, e
 * abre com o aviso de que o conteúdo pode aparecer no resultado.
 */
export function OpcaoDasRegras({ disponiveis, restritas, escolhidas, aoEscolher, ajuda, marcada, aoMudar, desligada }: {
  disponiveis: number; restritas: RegraRestrita[];
  /** Os ids das regras de acesso restrito que a pessoa incluiu. */
  escolhidas: string[]; aoEscolher: (ids: string[]) => void;
  /** Para que as regras servem nesta geração, em uma frase curta e sem ponto final. */
  ajuda: string;
  marcada: boolean; aoMudar: () => void; desligada: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const painel = useId(), aviso = useId();
  const indisponivel = !disponiveis;
  const n = restritas.length, incluidas = restritas.filter((r) => escolhidas.includes(r.id)).length;
  const nota = disponiveis
    ? `${disponiveis === 1 ? '1 regra confirmada' : `${disponiveis} regras confirmadas`}. ${ajuda}`
    : n
      ? (n === 1 ? 'A regra confirmada tem acesso restrito' : 'As regras confirmadas têm acesso restrito')
      : 'Este processo ainda não tem regra confirmada';
  const resumo = incluidas
    ? `${incluidas} de ${n} ${n === 1 ? 'regra' : 'regras'} com acesso restrito ${incluidas === 1 ? 'incluída' : 'incluídas'}`
    : n === 1 ? '1 regra com acesso restrito fica de fora' : `${n} regras com acesso restrito ficam de fora`;
  const alternar = (id: string) => aoEscolher(escolhidas.includes(id) ? escolhidas.filter((x) => x !== id) : [...escolhidas, id]);
  return (
    <>
      <label className={`pessoa-opcao${marcada && !indisponivel ? ' marcada' : ''}${indisponivel ? ' indisponivel' : ''}`}>
        <input type="checkbox" checked={marcada && !indisponivel} disabled={desligada || indisponivel} onChange={aoMudar} />
        <span className="pessoa-opcao-nome">
          <span className="opcao-com-icone"><Icone nome="balanca" tamanho={16} />Regras de negócio disponíveis</span>
          <small>{nota}</small>
        </span>
      </label>
      {n > 0 && (
        <div className="regras-restritas">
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
    </>
  );
}
