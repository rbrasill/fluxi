// Cliente das "Minhas tarefas" (decisão 187): o que espera a pessoa logada. A lista vem pronta do servidor.
import { ErroCliente } from './fluxogramas';

export type TipoDeTarefa = 'ajustar_pop' | 'validar_pop' | 'regras' | 'conversa' | 'criar_pop' | 'rascunho' | 'alteracoes';
export type Tarefa = {
  tipo: TipoDeTarefa; id: string; titulo: string; processo: string | null; area: string | null;
  atualizado: string | null; aguardando: boolean; href: string;
  /** Nos comentários de ajuste (decisão 210): o passo e o começo do comentário. */
  detalhe?: string;
};

export async function listarTarefas(): Promise<Tarefa[]> {
  const r = await fetch('/api/tarefas');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return Array.isArray(j) ? (j as Tarefa[]) : [];
}
