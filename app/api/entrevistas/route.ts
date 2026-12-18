import { listar } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { meuAcesso, pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** As entrevistas da tela "Conversas com a Maia": as da pessoa logada; para gestores e administradores, todas (decisão 60). */
export const GET = () => responder(async () => {
  const [p, a] = await Promise.all([pessoaLogada(), meuAcesso()]);
  if (!p || a.total || !a.ativo) return listar(p);
  // Com papéis (decisões 178 e 179): as da própria pessoa e as dos processos em que ela pode ver as conversas
  // (Gestor e Editor). As arquivadas, só para quem gerencia as conversas do processo.
  const lista = await listar({ ...p, nivel: a.temAlgum('conversas') ? 'gestor' : 'comum' });
  return lista.filter((e) => {
    const arquivada = !!(e as { arquivado_em?: string | null }).arquivado_em;
    return a.pode('processo', e.processo?.id, 'entrevistas') || (!arquivada && (e.entrevistado_id === p.id || a.pode('processo', e.processo?.id, 'conversas')));
  });
});
