import { z } from 'zod';
import { ErroApi, responder } from '@/lib/server/http';
import { registrarUso } from '@/lib/server/custos';
import { MAX_PASSOS, revisarOrdemDaEtapa } from '@/lib/server/ordem-da-etapa';
import { protegerNoPop } from '@/lib/server/dados-de-acesso';
import { exigirEm, meuAcesso, pessoaLogada } from '@/lib/server/sessao';

const Pedido = z.object({
  pop: z.string().max(300).optional(),
  etapa: z.string().max(300).optional(),
  passos: z.array(z.object({ texto: z.string().max(20_000), print: z.boolean() })).min(2).max(MAX_PASSOS),
  processo_id: z.string().uuid().optional(), // só para o painel de custos: o processo do POP
  // O POP e a etapa (contada a partir de 0), para gravar a troca dos dados de acesso no POP antes de responder (decisão 270).
  pop_id: z.string().uuid().optional(),
  etapa_indice: z.number().int().min(0).max(999).optional(),
});

export const dynamic = 'force-dynamic';
// Três modelos em cascata (o principal e dois de reserva), até 25 s cada: 75 s no pior caso.
export const maxDuration = 90;

/** Sugere com IA a ordem dos passos de uma etapa do POP (decisão 237). Só sugere: quem aplica é a pessoa. */
export const POST = (req: Request) =>
  responder(async () => {
    const p = Pedido.parse(await req.json());
    if (!(await meuAcesso()).temAlgum('editar')) throw new ErroApi(403, 'Você não tem acesso.');
    const { processo_id, pop_id, etapa_indice, ...pedido } = p;
    if (pop_id) await exigirEm('pop', pop_id, 'editar');
    const r = await revisarOrdemDaEtapa(pedido, (g) => registrarUso({ recurso: 'ordem', processo_id, ...g }));
    // Login e senha nos passos (decisão 270): a troca fica gravada no POP já agora, antes da resposta.
    let gravado = false;
    if (pop_id && etapa_indice !== undefined && r.acessos.length) {
      const porPasso = new Map<number, string[]>();
      for (const a of r.acessos) porPasso.set(a.passo, [...(porPasso.get(a.passo) ?? []), a.trecho]);
      const achados = [...porPasso].map(([n, trechos]) => ({ local: { campo: 'passo' as const, etapa: etapa_indice, passo: n - 1 }, trechos }));
      gravado = await protegerNoPop(pop_id, achados, (await pessoaLogada())?.id ?? null)
        .catch((e) => { console.error('dados de acesso: não gravou a troca no POP', e); return false; });
    }
    return { ...r, gravado };
  });
