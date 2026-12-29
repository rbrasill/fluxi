import { z } from 'zod';
import { gerarRascunho } from '@/lib/server/demonstracao-rascunho';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // o Claude lê a conversa inteira e as fotos

/** Gera o rascunho do teste. `so_as_que_chegaram`: segue mesmo que alguma foto registrada não tenha sido enviada. Só administradores. */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => {
    await exigirAdmin();
    const { so_as_que_chegaram } = z.object({ so_as_que_chegaram: z.boolean().optional() }).parse(await req.json().catch(() => ({})));
    return gerarRascunho((await params).id, { soAsQueChegaram: so_as_que_chegaram });
  });
