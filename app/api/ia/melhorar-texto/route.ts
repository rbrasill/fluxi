import { z } from 'zod';
import { ErroApi, responder } from '@/lib/server/http';
import { registrarUso } from '@/lib/server/custos';
import { protegerNoPop } from '@/lib/server/dados-de-acesso';
import { usaOIncflow } from '@/lib/server/entrada';
import { melhorarTexto } from '@/lib/server/melhorar-texto';
import { exigirEm, meuAcesso, pessoaLogada } from '@/lib/server/sessao';

const Pedido = z.object({
  campo: z.enum(['passo', 'objetivo', 'descricao', 'atividades']),
  texto: z.string().max(20_000, 'Texto grande demais para revisar de uma vez.'),
  pop: z.string().max(300).optional(),
  processo: z.string().max(300).optional(),
  area: z.string().max(300).optional(),
  organizacao: z.string().max(300).optional(),
  procedimento: z.string().max(300).optional(),
  numero: z.number().int().min(1).max(999).optional(),
  anterior: z.string().max(20_000).optional(),
  seguinte: z.string().max(20_000).optional(),
  processo_id: z.string().uuid().optional(), // só para o painel de custos: em que processo o texto está
  // Onde o texto está no POP (decisão 270): para gravar a troca dos dados de acesso no POP antes de responder.
  pop_id: z.string().uuid().optional(),
  etapa: z.number().int().min(0).max(999).optional(), // a etapa do passo, contada a partir de 0 (o passo é `numero`)
});

export const dynamic = 'force-dynamic';
// Três modelos em cascata (o principal e dois de reserva), até 25 s cada: 75 s no pior caso.
export const maxDuration = 90;

/** Revisa com IA (GPT-6 Luna, com a Groq de reserva) um passo ou o objetivo do POP, ou a descrição do processo. Só sugere: quem decide é a pessoa.
 *  A exceção são os dados de acesso (decisão 270), trocados por asteriscos no POP sem perguntar. */
export const POST = (req: Request) =>
  responder(async () => {
    const p = Pedido.parse(await req.json());
    // "Atividades" é o texto do perfil da própria pessoa: vale para quem alcança o perfil, e quem não tem nada no
    // INCFlow não alcança (decisão 328). Os outros campos são de POP e de processo, e pedem "editar" em algum lugar.
    const acesso = await meuAcesso(), doPerfil = p.campo === 'atividades';
    if (doPerfil ? !(await usaOIncflow(acesso.pessoa, acesso)) : !acesso.temAlgum('editar')) throw new ErroApi(403, 'Você não tem acesso.');
    const { processo_id, pop_id, etapa, ...pedido } = p;
    if (pop_id) await exigirEm('pop', pop_id, 'editar');
    // O texto do perfil não é de processo nenhum: o custo não entra na conta de um.
    const r = await melhorarTexto(pedido, (g) => registrarUso({ recurso: 'texto', processo_id: doPerfil ? undefined : processo_id, ...g }));
    // Login e senha no texto (decisão 270): a troca fica gravada no POP já agora, antes da resposta, e não depende
    // da janela continuar aberta nem de a tela salvar.
    let gravado = false;
    const local = p.campo === 'objetivo' ? { campo: 'objetivo' as const }
      : p.campo === 'passo' && etapa !== undefined && p.numero ? { campo: 'passo' as const, etapa, passo: p.numero - 1 } : null;
    if (pop_id && local && r.acessos.length) {
      gravado = await protegerNoPop(pop_id, [{ local, trechos: r.acessos.map((a) => a.trecho) }], (await pessoaLogada())?.id ?? null)
        .catch((e) => { console.error('dados de acesso: não gravou a troca no POP', e); return false; });
    }
    return { ...r, gravado };
  });
