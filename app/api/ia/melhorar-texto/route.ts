import { z } from 'zod';
import { ErroApi, responder } from '@/lib/server/http';
import { registrarUso } from '@/lib/server/custos';
import { melhorarTexto } from '@/lib/server/melhorar-texto';
import { meuAcesso } from '@/lib/server/sessao';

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
});

export const dynamic = 'force-dynamic';
// Três modelos em cascata (o principal e dois de reserva), até 25 s cada: 75 s no pior caso.
export const maxDuration = 90;

/** Revisa com IA (GPT-6 Luna, com a Groq de reserva) um passo ou o objetivo do POP, ou a descrição do processo. Só sugere: quem decide é a pessoa. */
export const POST = (req: Request) =>
  responder(async () => {
    const p = Pedido.parse(await req.json());
    // "Atividades" é o texto do perfil da própria pessoa; os outros campos são de POP e de processo.
    if (p.campo !== 'atividades' && !(await meuAcesso()).temAlgum('editar')) throw new ErroApi(403, 'Você não tem acesso.');
    const { processo_id, ...pedido } = p;
    return melhorarTexto(pedido, (g) => registrarUso({ recurso: 'texto', processo_id, ...g }));
  });
