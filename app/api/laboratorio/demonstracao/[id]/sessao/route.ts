import { z } from 'zod';
import { abrirSessaoDoTeste } from '@/lib/server/demonstracao-sessao';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';
export const maxDuration = 45; // a abertura pode tentar duas vezes na OpenAI, com até 20 s cada

/** Abre a sessão de voz de um teste: recebe a oferta do navegador e devolve a resposta da ligação. Só administradores. */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => {
    await exigirAdmin();
    const { sdp, ligacoes } = z.object({ sdp: z.string().min(10).max(50_000), ligacoes: z.number().int().min(0).max(999).optional() }).parse(await req.json());
    return abrirSessaoDoTeste((await params).id, sdp, undefined, undefined, ligacoes);
  });
