import { exigirEm, pessoaNasRegras } from '@/lib/server/sessao';
import { z } from 'zod';
import { gerarXml } from '@/lib/fluxo/gerar-xml';
import { decisoesDeUmCaminhoSo } from '@/lib/fluxo/conferir';
import { custoAnalise, marcarEtapasNoFluxograma, textoParaFluxograma } from '@/lib/server/entrevistas';
import { registrarUso } from '@/lib/server/custos';
import { contextoDoProcesso } from '@/lib/server/contexto-do-processo';
import { BIBLIOTECAS, TIPOS, criar } from '@/lib/server/fluxogramas';
import { blocoDasRegrasConfirmadas } from '@/lib/server/regras';
import { ErroApi, responder } from '@/lib/server/http';
import { extrairFluxo, type UsoIa } from '@/lib/server/ia';

export const maxDuration = 300;

// O fluxograma nasce de um texto (descrição ou transcrição de reunião) ou de conversas com a Maia sobre o
// processo (decisão 63): nesse caso vêm os ids das conversas, e o servidor monta o texto. Com `regras`, a lista das
// regras confirmadas do processo vai junto, sem as de acesso restrito (decisão 319). Das restritas, só as que a pessoa
// escolheu, uma a uma, e que ela vê (decisão 320).
const Pedido = z.object({
  nome: z.string().trim().max(200).optional(),
  texto: z.string().trim().max(400_000).optional(),
  entrevistas: z.array(z.string().uuid()).min(1, 'Escolha pelo menos uma conversa.').optional(), // sem limite de quantidade (decisão 294)
  regras: z.boolean().default(true), // só vale com as conversas; a aba aberta antes da mudança não manda, e as regras entram
  regras_restritas: z.array(z.string().uuid()).max(200).default([]),
  origem: z.enum(['descricao', 'transcricao', 'entrevista']),
  processo_id: z.string().uuid().optional(),
  substituir: z.boolean().optional(), // o processo já tem fluxograma: troca o desenho
  tipo: z.enum(TIPOS).optional(), // As Is (o padrão) ou To Be (decisão 207)
  biblioteca: z.enum(BIBLIOTECAS).optional(), // a do INCFlow (o padrão) ou nenhuma: muda o visual do desenho gerado (decisão 223)
});

export const POST = (req: Request) =>
  responder(async () => {
    const p = Pedido.parse(await req.json());
    // Sem processo, só administradores (como em criar um fluxograma): o desenho ficaria solto, sem ninguém para abrir.
    await exigirEm('processo', p.processo_id, 'editar');
    let texto: string;
    let contexto = ''; // o bloco <processo>; nas conversas com a Maia ele já vem dentro do texto
    if (p.origem === 'entrevista') {
      if (!p.processo_id || !p.entrevistas?.length) throw new ErroApi(400, 'Escolha pelo menos uma conversa com a Maia deste processo.');
      const pessoa = p.regras_restritas.length ? await pessoaNasRegras('processo', p.processo_id) : null;
      const [conversas, regras] = await Promise.all([textoParaFluxograma(p.processo_id, p.entrevistas), blocoDasRegrasConfirmadas(p.processo_id, { disponiveis: p.regras, restritas: p.regras_restritas, pessoa })]);
      texto = [conversas, regras].filter(Boolean).join('\n\n');
    } else {
      if ((p.texto ?? '').length < 30) throw new ErroApi(400, 'Descreva o processo com mais detalhes.');
      texto = p.texto!;
      if (p.processo_id) contexto = await contextoDoProcesso(p.processo_id);
    }
    let uso: UsoIa | null = null;
    const fluxo = await extrairFluxo(texto, p.origem, contexto, (u) => { uso = u; });
    // O custo da geração entra no painel de custos da Maia (decisão 257), mesmo que o desenho não chegue a ser salvo.
    const u = uso as UsoIa | null;
    if (u) await registrarUso({ recurso: 'fluxograma', processo_id: p.processo_id, provedor: 'Anthropic', modelo: u.modelo, custo_usd: custoAnalise(u), entrada_tokens: u.entrada + u.cache_leitura + u.cache_escrita, saida_tokens: u.saida });
    const criado = await criar({ nome: p.nome || fluxo.titulo, xml: gerarXml(fluxo, { biblioteca: p.biblioteca }), origem: 'ia', schema: fluxo, processo_id: p.processo_id, substituir: p.substituir, tipo: p.tipo, biblioteca: p.biblioteca });
    // O As Is gerado das conversas já conta com as etapas incluídas à mão nelas (decisão 279): o aviso some.
    if (p.origem === 'entrevista' && p.processo_id && p.entrevistas && (p.tipo ?? 'as_is') === 'as_is') {
      try { await marcarEtapasNoFluxograma(p.processo_id, p.entrevistas); } catch (e) { console.warn('fluxograma: as etapas novas não foram marcadas:', e instanceof Error ? e.message : e); }
    }
    // Decisão com um caminho só (decisão 259): o desenho é salvo como veio e quem gerou é avisado, para completar no editor.
    return { ...criado, decisoes_incompletas: decisoesDeUmCaminhoSo(fluxo) };
  });
