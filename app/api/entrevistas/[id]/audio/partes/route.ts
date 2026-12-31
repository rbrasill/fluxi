import { PartesDoAudioSchema, apagarPartes, urlsDasPartes } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** URLs assinadas para enviar os próximos pedaços da gravação durante a ligação (decisão 173). */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => urlsDasPartes((await params).id, PartesDoAudioSchema.parse(await req.json()), await pessoaLogada()));
/** A gravação inteira da sessão já foi guardada: apaga os pedaços dela. */
export const DELETE = (req: Request, { params }: Ctx) =>
  responder(async () => apagarPartes((await params).id, new URL(req.url).searchParams.get('chave') ?? '', await pessoaLogada()));
