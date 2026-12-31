import { baixar } from '@/lib/server/arquivo';
import { pdfDoProcesso } from '@/lib/server/biblioteca';
import { exigirEm } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** A descrição e as etapas publicadas do processo, em PDF, pela Biblioteca (decisão 323). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return baixar('pdf', async () => {
    await exigirEm('processo', id, 'consultar');
    return pdfDoProcesso(id);
  });
}
