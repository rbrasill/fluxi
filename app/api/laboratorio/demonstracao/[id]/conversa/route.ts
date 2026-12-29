import { guardarConversa } from '@/lib/server/demonstracao';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Guarda a conversa transcrita, as ligações e as contagens (durante a ligação e no fim). Só administradores. */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => { await exigirAdmin(); await guardarConversa((await params).id, await req.json()); return { ok: true }; });
