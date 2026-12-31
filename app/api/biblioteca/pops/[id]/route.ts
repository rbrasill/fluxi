import { pop } from '@/lib/server/biblioteca';
import { responder } from '@/lib/server/http';
import { meuAcesso } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** O POP publicado, para a página dele na Biblioteca (decisão 323). */
export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) => responder(async () => {
  const { id } = await params;
  const acesso = await meuAcesso();
  await acesso.exigir('pop', id, 'consultar');
  return pop(acesso, id);
});
