import 'server-only';
import type { Acesso } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// A entrada depois do login: quem não tem nada no INCFlow e só consulta vai para a Biblioteca. É o único lugar que
// decide "usa o INCFlow"; a entrada (app/page.tsx) e /api/auth/eu só chamam.

/**
 * Vê algo no INCFlow, ou é a convidada de uma conversa com a Maia não arquivada, em qualquer estado: na concluída a
 * pessoa ainda vê o resultado, volta à ligação (decisão 56) e corrige a ficha (decisão 165).
 *
 * Basta ler a conversa: toda outra tarefa de "Minhas tarefas" nasce de algo que `Acesso.usaOIncflow()` já vê (ser
 * responsável por um POP, validar, confirmar regras ou ter um papel que vê o INCFlow). Uma tarefa nova que não nasça
 * de papel, de atribuição nem de conversa precisa entrar aqui.
 */
export async function usaOIncflow(pessoa: Pessoa | null, acesso: Acesso): Promise<boolean> {
  if (acesso.usaOIncflow()) return true; // inclui o desenvolvimento sem login, em que não há pessoa
  const { data, error } = await supabase().from('entrevistas').select('id').eq('tenant_id', TENANT_PADRAO).eq('entrevistado_id', pessoa!.id).is('arquivado_em', null).limit(1);
  if (error) throw error;
  return !!data?.length;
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
