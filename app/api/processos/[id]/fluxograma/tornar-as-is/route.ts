import { tornarAsIs } from '@/lib/server/fluxogramas';
import { responder } from '@/lib/server/http';

/** O fluxograma To Be vira o As Is (decisão 207). Nada é publicado: a página pública só muda quando alguém publicar. */
export const POST = (_: Request, { params }: { params: Promise<{ id: string }> }) => responder(async () => tornarAsIs((await params).id));
