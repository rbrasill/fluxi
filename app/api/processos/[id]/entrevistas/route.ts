import { origemDoApp } from '@/lib/server/carteiro';
import { ConviteSchema, convidar, listarDoProcesso } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { exigirGestor, meuAcesso, pessoaEm, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** As entrevistas com a Maia deste processo (decisão 53). */
export const GET = (_: Request, { params }: Ctx) => responder(async () => {
    const { id } = await params;
    const [a, lista] = await Promise.all([meuAcesso(), listarDoProcesso(id, await pessoaEm('processo', id))]);
    // As conversas de outras pessoas: só para quem pode vê-las (Gestor e Editor, decisão 179). A própria, sempre.
    if (a.total || !a.ativo || a.pode('processo', id, 'conversas')) return lista;
    return lista.filter((e) => e.entrevistado_id === a.pessoa!.id);
  });

/** Convida até três pessoas para entrevistas sobre este processo (uma por pessoa): gestores e administradores. */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => {
    const quem = await exigirGestor();
    return convidar((await params).id, ConviteSchema.parse(await req.json()), quem, origemDoApp(req));
  });
