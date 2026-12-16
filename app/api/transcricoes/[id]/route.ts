import { responder } from '@/lib/server/http';
import { consultar } from '@/lib/server/transcricao';

export const dynamic = 'force-dynamic';
// `?processo=`: o processo em que o áudio está sendo usado, só para o painel de custos da Maia.
export const GET = (req: Request, { params }: { params: Promise<{ id: string }> }) => responder(async () => consultar((await params).id, new URL(req.url).searchParams.get('processo')));
