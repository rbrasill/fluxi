import 'server-only';
import { z } from 'zod';
import { INSTRUCAO_DADOS_DE_ACESSO, dadosNoTexto } from '@/lib/pop/dados-de-acesso';
import { textoPuro } from '@/lib/pop/texto-rico';
import { completarJson, type GastoDoTexto } from './ia-texto';
import { ErroApi } from './http';

// "Revisar a ordem" de uma etapa do POP (decisão 237): a IA lê os passos da etapa juntos e, se a sequência
// estiver trocada, sugere outra ordem para os passos inteiros (cada um leva o seu print e os seus comentários).
// Ela não reescreve nada: só devolve a ordem nova e o porquê. A pessoa vê e decide se aplica.
// Também aponta login, senha e outros dados de acesso escritos nos passos (decisão 270): a tela troca por
// asteriscos na hora, sem perguntar, e avisa.

export type PedidoOrdem = {
  pop?: string;
  etapa?: string; // nome da etapa
  passos: { texto: string; print: boolean }[];
};

export const MAX_PASSOS = 60;
const MAX_POR_PASSO = 1500;

const Resposta = z.object({
  ordem: z.array(z.number().int()),
  motivos: z.array(z.string()),
  acessos: z.array(z.object({ passo: z.number().int(), tipo: z.string(), trecho: z.string() })).default([]),
});

const SCHEMA = {
  nome: 'ordem_da_etapa',
  definicao: {
    type: 'object',
    properties: {
      ordem: { type: 'array', items: { type: 'integer' }, description: 'Os números dos passos na ordem sugerida, cada número uma única vez.' },
      motivos: { type: 'array', items: { type: 'string' }, description: 'Por que a ordem mudou, em frases curtas (vazio se a ordem foi mantida).' },
      acessos: {
        type: 'array',
        description: 'Dados de acesso a sistemas escritos nos passos (vazio se não houver).',
        items: {
          type: 'object',
          properties: {
            passo: { type: 'integer', description: 'O número do passo, na ordem original.' },
            tipo: { type: 'string', description: 'senha, login, PIN, token, chave...' },
            trecho: { type: 'string', description: 'Só o valor, copiado exatamente como está no passo.' },
          },
          required: ['passo', 'tipo', 'trecho'],
          additionalProperties: false,
        },
      },
    },
    required: ['ordem', 'motivos', 'acessos'],
    additionalProperties: false,
  },
};

function montarPrompt(p: PedidoOrdem) {
  const passos = p.passos.map((s, i) => {
    const t = textoPuro(s.texto).replace(/\s+/g, ' ').trim();
    const corpo = t ? (t.length > MAX_POR_PASSO ? `${t.slice(0, MAX_POR_PASSO)}…` : t) : '(sem texto)';
    return `Passo ${i + 1}${s.print ? ' [tem print]' : ''}: ${corpo}`;
  }).join('\n');
  return `Você revisa POPs (Procedimentos Operacionais Padrão) de uma empresa brasileira. Abaixo estão os passos de UMA etapa, na ordem em que o autor escreveu. Cada passo costuma acompanhar uma imagem (um print da tela ou uma foto), que você não vê.

Sua tarefa: conferir se a sequência dos passos faz sentido para quem vai executar e, se não fizer, sugerir a ordem certa.
- Pense na ordem real de execução: acessar o sistema ou a tela antes de trabalhar nela; abrir antes de preencher; preencher antes de salvar, enviar ou gerar; conferir antes de aprovar; preparar o material ou o equipamento antes de usar; o resultado de uma ação depois dela.
- Só mude a ordem quando houver um erro claro de sequência, que atrapalharia quem executa. Ordem diferente da que você escreveria, mas que funciona, fica como está. Na dúvida, mantenha.
- Mova passos inteiros. Você não reescreve, não junta, não divide, não cria nem remove passos.
- Itens numerados que continuam de um passo para o outro (um passo termina no item 3 e o seguinte começa no 4) apontam marcas nos prints: esses passos mantêm a ordem entre si.
- Passos "(sem texto)" ou só com print: deixe-os junto do passo que estava antes deles, a não ser que o texto ao redor mostre outro lugar.
- "ordem" traz TODOS os números de 1 a ${p.passos.length}, cada um uma vez. Se a ordem já faz sentido, devolva 1, 2, 3… e "motivos" vazio.
- ${INSTRUCAO_DADOS_DE_ACESSO} Em "passo", o número do passo onde está o valor.
- Em "motivos", até 4 frases curtas dizendo o que foi para antes do quê e por quê (ex.: "O passo 4 (acessar a tela Pedidos) vem antes do passo 2 (preencher a data), porque a data é preenchida nessa tela."). Português do Brasil, sem jargão.
${p.pop ? `\nPOP: ${p.pop}` : ''}${p.etapa ? `\nEtapa: ${p.etapa}` : ''}

Passos:
${passos}`;
}

export async function revisarOrdemDaEtapa(p: PedidoOrdem, aoGastar?: (gasto: GastoDoTexto) => void | Promise<void>) {
  const n = p.passos.length;
  if (n < 2) throw new ErroApi(400, 'A etapa precisa de pelo menos dois passos para revisar a ordem.');
  if (n > MAX_PASSOS) throw new ErroApi(400, `A etapa tem passos demais para revisar de uma vez (até ${MAX_PASSOS}).`);
  if (p.passos.filter((s) => textoPuro(s.texto).trim()).length < 2) throw new ErroApi(400, 'Escreva o texto de pelo menos dois passos antes de revisar a ordem.');
  const { resultado, modelo } = await completarJson(
    { prompt: montarPrompt(p), schema: SCHEMA, esforco: n > 8 ? 'medium' : 'low', maxTokens: 6000, temperatura: 0.2 },
    (bruto) => {
      const r = Resposta.parse(bruto);
      // A ordem tem de ser uma permutação de 1..n: nenhum passo some nem aparece duas vezes.
      const vistos = new Set(r.ordem);
      if (r.ordem.length !== n || vistos.size !== n || r.ordem.some((x) => x < 1 || x > n)) throw new Error('ordem inválida');
      // Só os dados que estão mesmo no passo apontado (decisão 270).
      const acessos = r.acessos.filter((a) => a.passo >= 1 && a.passo <= n)
        .flatMap((a) => dadosNoTexto(p.passos[a.passo - 1].texto, [a]).map((d) => ({ passo: a.passo, ...d })));
      return { ordem: r.ordem, motivos: r.motivos.map((m) => m.trim()).filter(Boolean).slice(0, 5), acessos };
    },
    aoGastar,
  );
  const igual = resultado.ordem.every((x, i) => x === i + 1);
  return { ordem: resultado.ordem, motivos: igual ? [] : resultado.motivos, igual, modelo, acessos: resultado.acessos };
}
