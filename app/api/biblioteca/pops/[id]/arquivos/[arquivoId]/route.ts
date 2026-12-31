import { abrirArquivo } from '@/lib/server/biblioteca';
import { responder } from '@/lib/server/http';
import { exigirEm } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Os endereços (temporários) para abrir um arquivo da versão publicada do POP, pela Biblioteca (decisão 323). */
export const GET = (_: Request, { params }: { params: Promise<{ id: string; arquivoId: string }> }) => responder(async () => {
  const { id, arquivoId } = await params;
  await exigirEm('pop', id, 'consultar');
  return abrirArquivo(id, arquivoId);
});
