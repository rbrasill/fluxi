import { createHash } from 'node:crypto';
import { gerarPdfDoProcesso, nomeDoPdf } from '@/lib/processo/pdf';
import { baixar } from '@/lib/server/arquivo';
import { ipDoPedido } from '@/lib/server/ip';
import { limitar } from '@/lib/server/login';
import { pdfGuardado } from '@/lib/server/pdf-guardado';
import { etapasPublicasParaPdf } from '@/lib/server/publicacao';

export const dynamic = 'force-dynamic';

const LIMITE: [number, number] = [30, 300]; // PDFs por endereço a cada 5 minutos

/**
 * A descrição e as etapas da versão publicada, em PDF (decisão 299). Só com a página do processo no ar, conferida a cada
 * pedido. Como a rota não tem login, cada endereço tem um limite de pedidos, e o PDF já montado é reaproveitado.
 */
export async function GET(req: Request, { params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  return baixar('pdf', async () => {
    const { versao, ...p } = await etapasPublicasParaPdf(link);
    await limitar(`pdf-processo:${ipDoPedido(req)}`, LIMITE, 'Muitos pedidos de PDF em pouco tempo. Aguarde alguns minutos e tente de novo.');
    const chave = createHash('sha256').update(JSON.stringify([link, versao, p.nome, p.onde])).digest('hex');
    return { arquivo: await pdfGuardado(chave, () => gerarPdfDoProcesso(p)), nomeArquivo: nomeDoPdf(p.nome) };
  }, { publico: true });
}
