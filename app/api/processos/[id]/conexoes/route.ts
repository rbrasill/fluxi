import { z } from 'zod';
import { desvincular, sinalizados, sinalizar, vincular } from '@/lib/server/conexoes';
import { responder } from '@/lib/server/http';
import { meuAcesso, pessoaLogada } from '@/lib/server/sessao';

// Conexão entre processos (decisão 160): vincula e desvincula os processos anteriores e posteriores. As duas rotas
// devolvem as conexões do processo como ficaram.
type Ctx = { params: Promise<{ id: string }> };
const Id = z.string().uuid();
const Relacao = z.enum(['anterior', 'posterior']);
const Vincular = z.object({ relacao: Relacao, processos: z.array(Id).min(1).max(50) });
const Desvincular = z.object({ relacao: Relacao, processo: Id });
const Sinalizar = z.object({ relacao: Relacao, sem: z.boolean() });

export const dynamic = 'force-dynamic';
export const POST = (req: Request, { params }: Ctx) => responder(async () => {
  const id = Id.parse((await params).id);
  const c = Vincular.parse(await req.json());
  const a = await meuAcesso();
  for (const p of c.processos) await a.exigir('processo', p, 'ver'); // só vincula o que a pessoa vê
  return vincular(id, c.relacao, c.processos, (await pessoaLogada())?.id ?? null);
});
export const DELETE = (req: Request, { params }: Ctx) => responder(async () => {
  const id = Id.parse((await params).id);
  const q = new URL(req.url).searchParams;
  const c = Desvincular.parse({ relacao: q.get('relacao'), processo: q.get('processo') });
  return desvincular(id, c.relacao, c.processo);
});
/** "Não possui processo anterior/posterior" (decisão 161): marca ou desmarca. */
export const PATCH = (req: Request, { params }: Ctx) => responder(async () => {
  const id = Id.parse((await params).id);
  const c = Sinalizar.parse(await req.json());
  return sinalizar(id, c.relacao, c.sem);
});
/** Os processos sinalizados como sem anterior ou sem posterior (a janela de vincular os mostra indisponíveis). */
export const GET = () => responder(async () => {
  const [a, s] = await Promise.all([meuAcesso(), sinalizados()]);
  const ve = (id: string) => a.pode('processo', id, 'ver');
  return { sem_anterior: s.sem_anterior.filter(ve), sem_posterior: s.sem_posterior.filter(ve) };
});
