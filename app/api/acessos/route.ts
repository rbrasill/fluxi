import { DefinirSchema, RecursoSchema, definir, doRecurso } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { exigirEm, pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Quem tem acesso à organização, à área ou ao processo (decisão 178): só quem gerencia os acessos dali. */
export const GET = (req: Request) => responder(async () => {
  const q = new URL(req.url).searchParams;
  const r = RecursoSchema.parse({ recurso: q.get('recurso'), id: q.get('id') });
  await exigirEm(r.recurso, r.id, 'acessos');
  return doRecurso(r.recurso, r.id);
});

/** Dá, muda ou tira o papel de uma pessoa ou de um grupo no recurso. */
export const PUT = (req: Request) => responder(async () => {
  const d = DefinirSchema.parse(await req.json());
  await exigirEm(d.recurso, d.id, 'acessos');
  return definir(d, await pessoaLogada());
});
