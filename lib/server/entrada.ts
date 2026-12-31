import 'server-only';
import type { Acesso } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// A entrada depois do login: quem não tem nada no INCFlow e só consulta vai para a Biblioteca. São duas perguntas, e só
// aqui elas são respondidas: onde a pessoa entra (app/page.tsx) e se ela pode ficar no INCFlow (proxy.ts e /api/auth/eu).
//
// Basta ler a conversa com a Maia: toda outra tarefa de "Minhas tarefas" nasce de algo que `Acesso.usaOIncflow()` já vê
// (ser responsável por um POP, validar, confirmar regras ou ter um papel que vê o INCFlow). Uma tarefa nova que não nasça
// de papel, de atribuição nem de conversa precisa entrar aqui.

/** A pessoa é a convidada de uma conversa com a Maia não arquivada. `soEmAberto`: só as que ainda esperam por ela. */
async function temConversa(pessoa: Pessoa, soEmAberto: boolean): Promise<boolean> {
  const proprias = supabase().from('entrevistas').select('id').eq('tenant_id', TENANT_PADRAO).eq('entrevistado_id', pessoa.id).is('arquivado_em', null);
  const { data, error } = await (soEmAberto ? proprias.in('status', ['convidada', 'em_andamento']) : proprias).limit(1);
  if (error) throw error;
  return !!data?.length;
}

/**
 * Pode ficar no INCFlow (o desvio e o menu): vê algo nele ou tem conversa própria, em qualquer estado. Na concluída a
 * pessoa ainda vê o resultado, volta à ligação (decisão 56) e corrige a ficha (decisão 165).
 */
export async function usaOIncflow(pessoa: Pessoa | null, acesso: Acesso): Promise<boolean> {
  return acesso.usaOIncflow() || temConversa(pessoa!, false); // o primeiro inclui o desenvolvimento sem login, em que não há pessoa
}

/**
 * Entra por "Minhas tarefas": vê algo no INCFlow ou tem conversa em aberto, as que essa tela mostra (tarefas.ts). Só com
 * conversa terminada, a tela viria vazia: a pessoa entra pela Biblioteca.
 */
export async function entraPorTarefas(pessoa: Pessoa | null, acesso: Acesso): Promise<boolean> {
  return acesso.usaOIncflow() || temConversa(pessoa!, true);
}

/** Para onde a entrada leva. A conferência que falha não prende a pessoa: segue para "Minhas tarefas". */
export async function destinoDaEntrada(ler: () => Promise<boolean>): Promise<'/app/tarefas' | '/biblioteca' | '/login'> {
  try {
    return (await ler()) ? '/app/tarefas' : '/biblioteca';
  } catch (e) {
    if (e instanceof ErroApi && e.status === 401) return '/login';
    console.error('Não foi possível conferir a entrada:', e instanceof Error ? e.message : e);
    return '/app/tarefas';
  }
}
