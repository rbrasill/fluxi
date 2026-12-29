import { anotar, excluirTeste, fotosDoTeste, lerTeste } from '@/lib/server/demonstracao';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Um teste inteiro, com os endereços das fotos aprovadas. Só administradores. */
export const GET = (_req: Request, { params }: Ctx) =>
  responder(async () => { await exigirAdmin(); const teste = await lerTeste((await params).id); return { teste, fotos: await fotosDoTeste(teste) }; });

/** Guarda as anotações do Rafael sobre o teste. */
export const PATCH = (req: Request, { params }: Ctx) =>
  responder(async () => { await exigirAdmin(); return anotar((await params).id, await req.json()); });

/** Exclui o teste, com o texto e as fotos. */
export const DELETE = (_req: Request, { params }: Ctx) =>
  responder(async () => { await exigirAdmin(); await excluirTeste((await params).id); return { ok: true }; });
