import { baixar } from '@/lib/server/arquivo';
import { ipDoPedido } from '@/lib/server/ip';
import { limitar } from '@/lib/server/login';
import { documentoPublico } from '@/lib/server/publicacao';

export const dynamic = 'force-dynamic';
export const maxDuration = 120; // o POP com muitas imagens

const LIMITE: [number, number] = [30, 300]; // PDFs por endereço a cada 5 minutos

/**
 * PDF da versão publicada do POP. Só com a página no ar, conferida a cada pedido. Como a rota não tem login, cada endereço
 * tem um limite de pedidos, e o PDF já montado é reaproveitado (decisão 304).
 */
export async function GET(req: Request, { params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  return baixar('pdf', () => documentoPublico(link, new URL(req.url).origin,
    () => limitar(`pdf-pop:${ipDoPedido(req)}`, LIMITE, 'Muitos pedidos de PDF em pouco tempo. Aguarde alguns minutos e tente de novo.')), { publico: true });
}
