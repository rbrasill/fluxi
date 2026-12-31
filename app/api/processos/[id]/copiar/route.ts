import { z } from 'zod';
import { copiarProcesso } from '@/lib/server/copia';
import { responder } from '@/lib/server/http';
import { exigirEm, meuAcesso, pessoaLogada } from '@/lib/server/sessao';

// O processo copia todos os POPs ativos dele, com os prints: pode passar de um minuto.
export const maxDuration = 300;

const Pedido = z.object({ area_id: z.string().uuid(), nome: z.string().trim().max(200).optional() });

/** Copia o processo para uma área (decisão 36), com a descrição, o fluxograma e cópias dos POPs ativos. */
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => {
    const d = Pedido.parse(await req.json());
    await exigirEm('area', d.area_id, 'organizar');
    const acesso = await meuAcesso();
    return copiarProcesso((await params).id, d, await pessoaLogada(), (popId) => acesso.visivel('pop', popId));
  });
