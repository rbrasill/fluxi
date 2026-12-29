import { baixar } from '@/lib/server/arquivo';
import { pdfDoPop } from '@/lib/server/biblioteca';
import { meuAcesso } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';
export const maxDuration = 120; // o POP com muitas imagens

/** O PDF da versão publicada do POP, pela Biblioteca (decisão 323). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return baixar('pdf', async () => {
    const acesso = await meuAcesso();
    await acesso.exigir('pop', id, 'consultar');
    return pdfDoPop(acesso, id, new URL(req.url).origin);
  });
}
