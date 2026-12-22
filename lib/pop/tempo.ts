import { z } from 'zod';

// Tempo e frequência do POP (decisão 212): quanto tempo a atividade leva e de quanto em quanto tempo ela acontece,
// na percepção de quem executa. É uma estimativa, sem ferramenta de monitoramento. Vai junto na versão publicada e
// sai no rodapé do documento (decisão 216).

export const UNIDADES_DE_TEMPO = ['minuto', 'hora', 'dia'] as const;
export const UNIDADES_DE_FREQUENCIA = ['hora', 'dia', 'semana', 'mes', 'ano'] as const;
export type UnidadeDeTempo = (typeof UNIDADES_DE_TEMPO)[number];
export type UnidadeDeFrequencia = (typeof UNIDADES_DE_FREQUENCIA)[number];

/**
 * O tempo em três números inteiros: dias, horas e minutos ("1 hora e 50 minutos"). Sem decimal, para ninguém ter de
 * converter (decisão 213). O formato antigo, de um número com unidade ("1,5 hora"), é aceito e convertido.
 */
const inteiro = (max: number) => z.number().int().min(0).max(max);
/** O máximo de cada campo do tempo (decisão 298): 24 horas já são 1 dia, e 60 minutos já são 1 hora. */
export const LIMITES_DO_TEMPO = { dias: 999, horas: 23, minutos: 59 } as const;
/** O mesmo tempo dentro dos limites: 48 horas e 70 minutos viram 2 dias, 1 hora e 10 minutos. */
export function dentroDosLimites(t: { dias: number; horas: number; minutos: number }) {
  const horas = t.horas + Math.floor(t.minutos / 60);
  return { dias: Math.min(LIMITES_DO_TEMPO.dias, t.dias + Math.floor(horas / 24)), horas: horas % 24, minutos: t.minutos % 60 };
}
// Os campos da tela não aceitam valor fora do limite. Aqui ele é convertido, e não recusado: um POP salvo antes da decisão 298
// (com 999 horas, por exemplo) continua abrindo e salvando.
const TempoNovo = z.object({ dias: inteiro(999), horas: inteiro(999), minutos: inteiro(999) }).refine((t) => t.dias + t.horas + t.minutos > 0, 'Informe o tempo.').transform(dentroDosLimites);
export function doFormatoAntigo(t: { valor: number; unidade: UnidadeDeTempo }) {
  const minutos = Math.round(t.valor * (t.unidade === 'minuto' ? 1 : 60 * (t.unidade === 'hora' ? 1 : 24)));
  if (t.unidade === 'dia') return { dias: Math.floor(minutos / 1440), horas: Math.floor((minutos % 1440) / 60), minutos: minutos % 60 };
  return { dias: 0, horas: Math.floor(minutos / 60), minutos: minutos % 60 };
}
export const TempoSchema = z.preprocess((t) => {
  const a = z.object({ valor: z.number().positive().max(9999), unidade: z.enum(UNIDADES_DE_TEMPO) }).safeParse(t);
  return a.success ? doFormatoAntigo(a.data) : t;
}, TempoNovo);
/** A cada quanto tempo: "a cada 1 dia" (diariamente), "a cada 3 meses". Sob demanda: sem frequência fixa. */
export const FrequenciaSchema = z.union([
  z.object({ cada: z.number().int().min(1).max(999), unidade: z.enum(UNIDADES_DE_FREQUENCIA) }),
  /** Quantas vezes dentro de um período: "2 vezes por semana" (decisão 215). */
  z.object({ vezes: z.number().int().min(1).max(999), por: z.enum(UNIDADES_DE_FREQUENCIA) }),
  z.object({ sob_demanda: z.literal(true) }),
]);
export type Tempo = z.infer<typeof TempoSchema>;
export type Frequencia = z.infer<typeof FrequenciaSchema>;

const NOMES: Record<UnidadeDeTempo | UnidadeDeFrequencia, [string, string]> = {
  minuto: ['minuto', 'minutos'], hora: ['hora', 'horas'], dia: ['dia', 'dias'], semana: ['semana', 'semanas'], mes: ['mês', 'meses'], ano: ['ano', 'anos'],
};
/** O nome da unidade: no plural a partir de 2 ("1,5 hora", "2 horas"), como pede a norma. */
export const nomeDaUnidade = (u: UnidadeDeTempo | UnidadeDeFrequencia, n: number) => NOMES[u][n >= 2 ? 1 : 0];
const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** "2 dias, 1 hora e 50 minutos"; só o que foi informado. */
export function textoDoTempo(valor: Tempo | null | undefined) {
  // Aceita o formato antigo (decisão 213) e ignora o que não for um tempo válido.
  const lido = valor ? TempoSchema.safeParse(valor) : null;
  if (!lido?.success) return '';
  const t = lido.data;
  const partes = ([['dia', t.dias], ['hora', t.horas], ['minuto', t.minutos]] as const).filter(([, n]) => n > 0).map(([u, n]) => `${numero(n)} ${nomeDaUnidade(u, n)}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0] ?? '';
}

/** Por que o campo do tempo não aceitou o valor, com a conta feita; vazio se o valor cabe no campo. */
export function avisoDoLimite(campo: 'horas' | 'minutos', n: number) {
  if (n <= LIMITES_DO_TEMPO[campo]) return '';
  const certo = textoDoTempo({ dias: 0, horas: 0, minutos: 0, [campo]: n });
  return `${campo === 'horas' ? 'Horas' : 'Minutos'} vão até ${LIMITES_DO_TEMPO[campo]}. ${n} ${campo} são ${certo}.`;
}

/** As frequências mais comuns, com o nome que as pessoas usam. O que não está aqui vira "A cada N …". */
export const FREQUENCIAS_COMUNS: { cada: number; unidade: UnidadeDeFrequencia; nome: string }[] = [
  { cada: 1, unidade: 'hora', nome: 'De hora em hora' },
  { cada: 1, unidade: 'dia', nome: 'Diariamente' },
  { cada: 1, unidade: 'semana', nome: 'Semanalmente' },
  { cada: 2, unidade: 'semana', nome: 'Quinzenalmente' },
  { cada: 1, unidade: 'mes', nome: 'Mensalmente' },
  { cada: 3, unidade: 'mes', nome: 'Trimestralmente' },
  { cada: 6, unidade: 'mes', nome: 'Semestralmente' },
  { cada: 1, unidade: 'ano', nome: 'Anualmente' },
];
export const frequenciaComum = (f: Frequencia | null | undefined) => (f && 'cada' in f ? FREQUENCIAS_COMUNS.find((x) => x.cada === f.cada && x.unidade === f.unidade) ?? null : null);

export function textoDaFrequencia(valor: Frequencia | null | undefined) {
  const lido = valor ? FrequenciaSchema.safeParse(valor) : null;
  if (!lido?.success) return '';
  const f = lido.data;
  if ('sob_demanda' in f) return 'Sob demanda';
  if ('vezes' in f) return `${f.vezes} ${f.vezes >= 2 ? 'vezes' : 'vez'} por ${nomeDaUnidade(f.por, 1)}`;
  return frequenciaComum(f)?.nome ?? `A cada ${f.cada} ${nomeDaUnidade(f.unidade, f.cada)}`;
}

/** "Tempo de execução: 2 horas · Frequência: 3 vezes por semana", só com o que foi informado; vazio se nada foi. */
export function linhaDeTempoEFrequencia(c: { tempo?: Tempo; frequencia?: Frequencia }) {
  const partes = [];
  const t = textoDoTempo(c.tempo), f = textoDaFrequencia(c.frequencia);
  if (t) partes.push(`Tempo de execução: ${t}`);
  if (f) partes.push(`Frequência: ${f}`);
  return partes.join(' · ');
}
