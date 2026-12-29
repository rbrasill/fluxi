import { z } from 'zod';
import { abrirSessaoDaProva } from '@/lib/server/demonstracao-sessao';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';
export const maxDuration = 45; // a abertura pode tentar duas vezes na OpenAI, com até 20 s cada

/** A prova nos dois telefones: abre uma sessão de voz com vídeo, só para administradores. Nada é guardado. */
export const POST = (req: Request) =>
  responder(async () => {
    await exigirAdmin();
    const { sdp } = z.object({ sdp: z.string().min(10).max(50_000) }).parse(await req.json());
    return abrirSessaoDaProva(sdp);
  });
