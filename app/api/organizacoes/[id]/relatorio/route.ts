import { baixar } from '@/lib/server/arquivo';
import { gerarRelatorio } from '@/lib/server/relatorio-da-organizacao';
import { meuAcesso } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** O relatório da organização em Excel (decisão 272): o estado de hoje das áreas, dos processos e dos POPs que a pessoa vê. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return baixar('xlsx', async () => gerarRelatorio(id, await meuAcesso(), new URL(req.url).origin));
}
