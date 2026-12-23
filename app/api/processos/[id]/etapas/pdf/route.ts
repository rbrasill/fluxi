import { gerarPdfDoProcesso, nomeDoPdf } from '@/lib/processo/pdf';
import { baixar } from '@/lib/server/arquivo';
import { paraPdf } from '@/lib/server/etapas-guardadas';

export const dynamic = 'force-dynamic';

/** A descrição e as etapas do processo em PDF (decisão 299), como estão agora na página dele. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return baixar('pdf', async () => {
    const p = await paraPdf(id);
    return { arquivo: await gerarPdfDoProcesso(p), nomeArquivo: nomeDoPdf(p.nome) };
  });
}
