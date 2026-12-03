import { responder } from '@/lib/server/http';
import { convidaveis } from '@/lib/server/pessoas';
import { exigirGestor } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Quem pode ser convidado para uma entrevista com a Maia (nome e e-mail): gestores e administradores. */
const Id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Com `?processo=` ou `?pop=`, só quem tem acesso àquele processo (para escolher responsáveis, decisão 178). */
export const GET = (req: Request) => responder(async () => {
  await exigirGestor();
  const q = new URL(req.url).searchParams;
  const id = (nome: string) => { const v = q.get(nome); return v && Id.test(v) ? v : null; };
  return convidaveis({ processo: id('processo'), pop: id('pop') });
});
