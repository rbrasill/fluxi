import { z } from 'zod';
import { ListaDeEtapasSchema } from '@/lib/processo/etapas';
import { salvar } from '@/lib/server/etapas-guardadas';
import { responder } from '@/lib/server/http';

const Pedido = z.object({ etapas: ListaDeEtapasSchema, antes: z.string().max(40).nullable(), com_nomes: z.boolean().optional() });

/** Grava as etapas do processo (decisão 299). Vão para a página pública só quando alguém publicar o processo. */
export const PUT = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => salvar((await params).id, Pedido.parse(await req.json())));
