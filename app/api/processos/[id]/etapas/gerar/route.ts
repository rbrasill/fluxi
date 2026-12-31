import { FontesSchema, gerar } from '@/lib/server/gerar-etapas';
import { responder } from '@/lib/server/http';
import { meuAcesso, pessoaNasRegras } from '@/lib/server/sessao';

export const maxDuration = 300;

/** A Maia monta as etapas a partir das conversas, do fluxograma e dos POPs (decisão 299). Nada é salvo: a pessoa confere antes. */
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) => responder(async () => {
  const [{ id }, fontes, acesso] = [await params, FontesSchema.parse(await req.json()), await meuAcesso()];
  // Só os POPs que a pessoa vê (decisão 179) e, das regras de acesso restrito que ela escolheu, só as que ela vê (decisão 320).
  return gerar(id, fontes, (popId) => acesso.visivel('pop', popId), fontes.regras_restritas.length ? await pessoaNasRegras('processo', id) : null);
});
