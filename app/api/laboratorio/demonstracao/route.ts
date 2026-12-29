import { z } from 'zod';
import { aparelhoDe } from '@/lib/demonstracao/tipos';
import { criarTeste, listarTestes } from '@/lib/server/demonstracao';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Os testes da demonstração com a câmera, os mais novos primeiro. Só administradores. */
export const GET = () => responder(async () => { await exigirAdmin(); return listarTestes(); });

/** Cria um teste. O aparelho é lido do próprio pedido, não do que a tela diz. */
export const POST = (req: Request) =>
  responder(async () => {
    const pessoa = await exigirAdmin();
    const d = z.object({ atividade: z.string().max(500), modo: z.enum(['com_camera', 'sem_camera']) }).parse(await req.json());
    return criarTeste({ ...d, aparelho: aparelhoDe(req.headers.get('user-agent') ?? '') }, pessoa);
  });
