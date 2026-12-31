'use client';
import { useRef } from 'react';
import { CartaoComChave, type VersaoNoCartao } from '@/components/CartaoComChave';
import { avisar, confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { enderecoNaBiblioteca } from '@/lib/biblioteca/enderecos';
import { definirPopNaBiblioteca } from '@/lib/pops';
import { definirProcessoNaBiblioteca } from '@/lib/processos';

// Cartão "Biblioteca" do processo e do POP (decisão 332): a chave diz se o documento publicado está nela, tira e põe de
// volta. Remover pede confirmação; pôr de volta, não. Muda na hora e volta como estava se o servidor recusar.

/** `fora-pelo-processo` (só POP): quem saiu foi o processo dele, e é por lá que ele volta. */
export type EstadoNaBiblioteca = 'rascunho' | 'dentro' | 'fora' | 'fora-pelo-processo' | 'arquivado';

export function CartaoDaBiblioteca({ tipo, id, estado, publicada, podeMudar, aoMudar }: {
  tipo: 'processo' | 'pop';
  id: string;
  estado: EstadoNaBiblioteca;
  publicada: VersaoNoCartao | null;
  podeMudar: boolean;
  aoMudar: (dentro: boolean) => void;
}) {
  const mudando = useRef(false); // o clique durante um pedido não conta, e a chave não perde o foco
  const dentro = estado === 'dentro', nome = tipo === 'processo' ? 'processo' : 'POP';
  async function alternar() {
    if (mudando.current) return;
    mudando.current = true;
    try {
      if (dentro && !(await confirmar({ titulo: 'Remover da Biblioteca', mensagem: `Deseja realmente remover este ${nome} da biblioteca? Ele não ficará disponível para consultas.`, acao: 'Remover da Biblioteca' }))) return;
      aoMudar(!dentro);
      try { await (tipo === 'processo' ? definirProcessoNaBiblioteca : definirPopNaBiblioteca)(id, !dentro); } catch (e) {
        aoMudar(dentro);
        void avisar(dentro ? 'Não foi possível remover da Biblioteca.' : 'Não foi possível colocar na Biblioteca.', e instanceof Error ? e.message : 'Tente de novo em instantes.');
      }
    } finally { mudando.current = false; }
  }
  const dica = {
    rascunho: `Publique o ${nome} para ele aparecer na Biblioteca`,
    dentro: 'Remover da Biblioteca',
    fora: 'Colocar na Biblioteca',
    'fora-pelo-processo': 'O processo deste POP está fora da Biblioteca',
    arquivado: `${tipo === 'processo' ? 'Processo' : 'POP'} arquivado`,
  }[estado];
  return (
    <CartaoComChave rotulo="Biblioteca" icone="livro" titulo="Biblioteca" situacao={dentro ? 'Disponível' : estado === 'rascunho' ? 'Não publicado' : 'Fora da Biblioteca'}
      ligada={dentro} apagada={!podeMudar || (estado !== 'dentro' && estado !== 'fora')} nomeDaChave="Disponível na Biblioteca" dica={podeMudar || (estado !== 'dentro' && estado !== 'fora') ? dica : undefined} publicada={publicada} aoAlternar={() => void alternar()}>
      {dentro && <a className="btn" href={enderecoNaBiblioteca(tipo, id)} target="_blank" rel="noopener"><Icone nome="externo" tamanho={16} />Abrir na Biblioteca</a>}
    </CartaoComChave>
  );
}
