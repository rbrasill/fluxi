import { etapasForaDoFluxograma, marcarEtapasNoFluxograma } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** As etapas incluídas à mão nas conversas que o fluxograma do processo ainda não tem (decisão 279). */
export const GET = (_: Request, { params }: Ctx) => responder(async () => etapasForaDoFluxograma((await params).id));

/** A pessoa diz que o fluxograma já tem essas etapas (desenhou à mão, por exemplo): o aviso some. Nada é publicado. */
export const POST = (_: Request, { params }: Ctx) => responder(async () => marcarEtapasNoFluxograma((await params).id));
