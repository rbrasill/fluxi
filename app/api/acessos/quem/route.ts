import { RecursoSchema } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { quemAcessa } from '@/lib/server/quem-acessa';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Quem tem acesso a um POP, processo, área ou organização, e por quê (decisão 334): só administradores. */
export const GET = (req: Request) => responder(async () => {
  await exigirAdmin();
  const q = new URL(req.url).searchParams;
  const r = RecursoSchema.parse({ recurso: q.get('recurso'), id: q.get('id') });
  return quemAcessa(r.recurso, r.id);
});
