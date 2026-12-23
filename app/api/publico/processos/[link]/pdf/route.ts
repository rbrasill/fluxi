import { gerarPdfDoProcesso, nomeDoPdf } from '@/lib/processo/pdf';
import { baixar } from '@/lib/server/arquivo';
import { etapasPublicasParaPdf } from '@/lib/server/publicacao';

export const dynamic = 'force-dynamic';

/** A descrição e as etapas da versão publicada, em PDF (decisão 299). Só com a página do processo no ar. */
export async function GET(_: Request, { params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  return baixar('pdf', async () => {
    const p = await etapasPublicasParaPdf(link);
    return { arquivo: await gerarPdfDoProcesso(p), nomeArquivo: nomeDoPdf(p.nome) };
  }, { publico: true });
}
