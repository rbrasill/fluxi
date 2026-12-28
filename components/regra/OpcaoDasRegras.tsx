import { Icone } from '@/components/Icone';

/**
 * A opção "Regras de negócio disponíveis" das janelas de gerar as etapas e o fluxograma com a Maia (decisão 319). As
 * disponíveis são as confirmadas sem acesso restrito: só elas vão para a Maia, porque o resultado é visto por todo o
 * processo e pode ser publicado. As de acesso restrito que a pessoa vê são contadas na mesma opção, para ela saber que
 * ficaram de fora.
 */
export function OpcaoDasRegras({ disponiveis, restritas, ajuda, marcada, aoMudar, desligada }: {
  disponiveis: number; restritas: number;
  /** Para que as regras servem nesta geração, em uma frase curta e sem ponto final. */
  ajuda: string;
  marcada: boolean; aoMudar: () => void; desligada: boolean;
}) {
  const indisponivel = !disponiveis;
  const nota = disponiveis
    ? `${disponiveis === 1 ? '1 regra confirmada' : `${disponiveis} regras confirmadas`}. ${ajuda}`
    : restritas
      ? (restritas === 1 ? 'A regra confirmada tem acesso restrito e fica de fora' : 'As regras confirmadas têm acesso restrito e ficam de fora')
      : 'Este processo ainda não tem regra confirmada';
  return (
    <label className={`pessoa-opcao${marcada && !indisponivel ? ' marcada' : ''}${indisponivel ? ' indisponivel' : ''}`}>
      <input type="checkbox" checked={marcada && !indisponivel} disabled={desligada || indisponivel} onChange={aoMudar} />
      <span className="pessoa-opcao-nome">
        <span className="opcao-com-icone"><Icone nome="balanca" tamanho={16} />Regras de negócio disponíveis</span>
        <small>{nota}</small>
        {disponiveis > 0 && restritas > 0 && (
          <small className="opcao-restritas"><Icone nome="cadeado" tamanho={13} traco={2} />{restritas === 1 ? '1 regra com acesso restrito fica de fora' : `${restritas} regras com acesso restrito ficam de fora`}</small>
        )}
      </span>
    </label>
  );
}
