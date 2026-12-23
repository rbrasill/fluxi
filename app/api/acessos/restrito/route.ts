import { RestritoSchema, restringir } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { exigirEm, pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Liga ou desliga o acesso restrito da área ou do processo: só quem gerencia os acessos dali. */
export const PUT = (req: Request) => responder(async () => {
  const d = RestritoSchema.parse(await req.json());
  await exigirEm(d.recurso, d.id, 'acessos');
  return restringir(d, await pessoaLogada());
});
