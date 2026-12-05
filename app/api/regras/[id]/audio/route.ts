import { audioDaFala } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { trechoDaRegra } from '@/lib/server/regras';
import { pessoaEm, pessoaNasRegras } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** A gravação e o ponto da fala de onde a regra saiu, para ouvir o trecho (decisão 89). */
export const GET = (_: Request, { params }: Ctx) =>
  responder(async () => {
    const { id } = await params;
    const pessoa = await pessoaEm('regra', id);
    const t = await trechoDaRegra(id, await pessoaNasRegras('regra', id)); // só de regra que a pessoa vê (decisão 190)
    return audioDaFala(t.entrevista_id, t.ms, pessoa);
  });
