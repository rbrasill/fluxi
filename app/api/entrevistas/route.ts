import { listar } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { meuAcesso, pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** As entrevistas da tela "Conversas com a Maia": as da pessoa logada; para gestores e administradores, todas (decisão 60). */
export const GET = () => responder(async () => {
  const [p, a] = await Promise.all([pessoaLogada(), meuAcesso()]);
  if (!p || a.total || !a.ativo) return listar(p);
  // Com papéis (decisão 178): as da própria pessoa e as dos processos em que ela gerencia as conversas.
  const lista = await listar({ ...p, nivel: a.temAlgum('entrevistas') ? 'gestor' : 'comum' });
  return lista.filter((e) => a.pode('processo', e.processo?.id, 'entrevistas') || (e.entrevistado_id === p.id && !(e as { arquivado_em?: string | null }).arquivado_em));
});
