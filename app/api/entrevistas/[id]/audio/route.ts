import { urlDeUploadAudio } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };

/** Uma URL assinada para o navegador da pessoa entrevistada subir a gravação da conversa (`chave`: a da sessão; decisão 173). */
export const POST = (req: Request, { params }: Ctx) => responder(async () => {
  const corpo = await req.json().catch(() => ({})) as { chave?: unknown };
  return urlDeUploadAudio((await params).id, await pessoaLogada(), typeof corpo.chave === 'string' ? corpo.chave : undefined);
});
