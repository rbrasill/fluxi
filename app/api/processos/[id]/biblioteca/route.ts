import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { definirNaBiblioteca } from '@/lib/server/na-biblioteca';

/** Remove da Biblioteca (`dentro: false`) ou põe de volta, sem mexer na versão publicada (decisão 332). */
const Corpo = z.object({ dentro: z.boolean() });
export const PUT = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => definirNaBiblioteca('processo', (await params).id, Corpo.parse(await req.json()).dentro));
