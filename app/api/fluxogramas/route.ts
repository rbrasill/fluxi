import { exigirEm, meuAcesso } from '@/lib/server/sessao';
import { z } from 'zod';
import { ErroApi, responder } from '@/lib/server/http';
import { BIBLIOTECAS, TIPOS, criar, criarToBeDoAsIs, listar } from '@/lib/server/fluxogramas';

const Novo = z.object({ nome: z.string().trim().min(1).max(200), xml: z.string().max(5_000_000).optional(), origem: z.enum(['manual', 'modelo']).optional(), processo_id: z.string().uuid().optional(),
  tipo: z.enum(TIPOS).optional(), // As Is (o padrão) ou To Be (decisão 207)
  biblioteca: z.enum(BIBLIOTECAS).optional(), // a do INCFlow (o padrão) ou nenhuma (decisão 223)
  copiar_as_is: z.boolean().optional(), // o To Be nasce como cópia do As Is
});

export const GET = () => responder(async () => { const a = await meuAcesso(); return (await listar()).filter((f) => a.visivel('processo', f.processo_id as string | null)); });
export const POST = (req: Request) => responder(async () => {
  const { copiar_as_is, ...d } = Novo.parse(await req.json());
  await exigirEm('processo', d.processo_id, 'editar');
  if (copiar_as_is) {
    if (!d.processo_id || d.tipo !== 'to_be') throw new ErroApi(400, 'A cópia do As Is só vale para o To Be de um processo.');
    return criarToBeDoAsIs(d.processo_id);
  }
  return criar(d);
});
