import { processo } from '@/lib/server/biblioteca';
import { responder } from '@/lib/server/http';
import { exigirEm, meuAcesso } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** O processo publicado, para a página dele na Biblioteca (decisão 323). */
export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) => responder(async () => {
  const { id } = await params;
  await exigirEm('processo', id, 'consultar');
  return processo(await meuAcesso(), id);
});
