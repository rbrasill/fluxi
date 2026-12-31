import { NextResponse } from 'next/server';
import { svgDoProcesso } from '@/lib/server/biblioteca';
import { ErroApi } from '@/lib/server/http';
import { exigirEm } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/**
 * A imagem do fluxograma publicado, na Biblioteca (decisão 323). Como no SVG público, a política de segurança deixa
 * passar só estilos e imagens embutidas: nenhum script roda. Sem cache: o endereço não muda quando o processo é
 * publicado de novo, e o acesso é conferido a cada pedido.
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await exigirEm('processo', id, 'consultar');
    return new NextResponse(await svgDoProcesso(id), {
      headers: {
        'content-type': 'image/svg+xml; charset=utf-8',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:",
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, no-cache',
      },
    });
  } catch (e) {
    const status = e instanceof ErroApi ? e.status : 500;
    if (status >= 500) console.error(e);
    return new NextResponse(null, { status });
  }
}
