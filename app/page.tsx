import { redirect } from 'next/navigation';
import { destinoDaEntrada, entraPorTarefas } from '@/lib/server/entrada';
import { meuAcesso } from '@/lib/server/sessao';

// Depende de quem está logado: nunca é gerada na construção do projeto.
export const dynamic = 'force-dynamic';

// A entrada da plataforma (e o destino depois do login) é "Minhas tarefas" (decisão 187). Quem não vê nada no
// INCFlow nem tem conversa com a Maia em aberto entra pela Biblioteca.
export default async function Home() {
  const destino = await destinoDaEntrada(async () => {
    const acesso = await meuAcesso();
    return entraPorTarefas(acesso.pessoa, acesso);
  });
  redirect(destino); // fora de qualquer try: o redirect funciona lançando um erro próprio do Next
}
