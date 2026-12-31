import { z } from 'zod';
import { definirIcone } from '@/lib/server/areas';
import { responder } from '@/lib/server/http';

/** Escolhe (ou tira, com `nome: null`) o ícone da área (decisão 330). O desenho sai do catálogo do servidor; a área não tem cor. */
const Corpo = z.object({ nome: z.string().trim().min(1).max(80).nullable() });
export const PUT = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => definirIcone((await params).id, Corpo.parse(await req.json()).nome));
