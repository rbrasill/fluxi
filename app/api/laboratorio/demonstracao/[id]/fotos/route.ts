import { z } from 'zod';
import { registrarFotos } from '@/lib/server/demonstracao-rascunho';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Registra as fotos aprovadas e devolve um endereço de envio para cada uma. Só administradores. */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => {
    await exigirAdmin();
    const { fotos } = z.object({ fotos: z.array(z.unknown()).max(100) }).parse(await req.json());
    return registrarFotos((await params).id, fotos as Parameters<typeof registrarFotos>[1]);
  });
