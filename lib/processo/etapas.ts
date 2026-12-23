import { z } from 'zod';

// As etapas do processo (decisão 299): como ele acontece, em texto, para quem precisa entender o processo. Cada etapa tem
// quem faz (a equipe ou o cargo, com o setor, nunca o nome de uma pessoa) e um texto curto. A parte feita por outra
// equipe, ou um desvio, vira uma subetapa. Aparecem na página do processo, na página pública e no PDF.

export const LIMITES_DAS_ETAPAS = { etapas: 40, subetapas: 12, nome: 140, equipe: 140, texto: 1200 } as const;
const L = LIMITES_DAS_ETAPAS;

export const PassoSchema = z.object({
  id: z.string().min(1).max(40),
  nome: z.string().trim().min(2, 'Dê um nome à etapa.').max(L.nome),
  equipe: z.string().trim().max(L.equipe),
  texto: z.string().trim().max(L.texto),
  /** Alguém mudou à mão: ao gerar de novo, a Maia mantém como está. */
  editada: z.boolean().optional(),
});
export const EtapaDoProcessoSchema = PassoSchema.extend({ subetapas: z.array(PassoSchema).max(L.subetapas) });
export const ListaDeEtapasSchema = z.array(EtapaDoProcessoSchema).max(L.etapas);

export type Passo = z.infer<typeof PassoSchema>;
export type EtapaDoProcesso = z.infer<typeof EtapaDoProcessoSchema>;
/** O que o processo guarda. `salvo_em` identifica a gravação: quem salva por cima de uma mais nova é avisado. */
export type EtapasGuardadas = { etapas: EtapaDoProcesso[]; salvo_em: string };
/** O que vai para a página pública e o PDF: sem ids nem marcas de edição. */
export type EtapaPublica = { nome: string; equipe: string; texto: string; subetapas: { nome: string; equipe: string; texto: string }[] };

const semMarcas = ({ nome, equipe, texto }: Passo) => ({ nome, equipe, texto });
export const paraPublicar = (etapas: EtapaDoProcesso[] | null | undefined): EtapaPublica[] =>
  (etapas ?? []).map((e) => ({ ...semMarcas(e), subetapas: e.subetapas.map(semMarcas) }));

/** O que o banco tem na coluna, lido com cuidado: fora do formato, é como se não houvesse etapas. */
export function lerEtapas(valor: unknown): EtapasGuardadas | null {
  const r = z.object({ etapas: ListaDeEtapasSchema, salvo_em: z.string() }).safeParse(valor);
  return r.success ? r.data : null;
}

/**
 * Um ponto em que as fontes não concordam: a pessoa escolhe a resposta, e a frase dela entra no texto da etapa.
 * `lacuna` é a marca que guarda o lugar da frase no texto (ver `lacunaDe`); sem ela, a frase entra no fim.
 */
export type Divergencia = { pergunta: string; passo_id: string; lacuna?: string; opcoes: { resposta: string; origem: string; frase: string }[] };
/** O que a Maia devolve para a pessoa conferir. Nada é salvo antes disso. */
export type PropostaDeEtapas = { etapas: EtapaDoProcesso[]; descricao: string; divergencias: Divergencia[]; nomes: string[] };

// O ponto em dúvida fica fora do texto da etapa. No lugar dele, a Maia deixa uma lacuna ({{A}}, {{B}}…), que só existe na
// proposta: ao conferir, ela vira a frase da resposta escolhida ou some. Nunca é salva nem mostrada.
const LACUNAS = /\{\{[A-Z]\}\}/g;
/** A lacuna da divergência de número `i` (a partir de 0) na resposta da Maia. */
export const lacunaDe = (i: number) => (i >= 0 && i < 26 ? `{{${String.fromCharCode(65 + i)}}}` : '');
export const lacunasDe = (t: string) => t.match(LACUNAS) ?? [];
const arrumar = (t: string) => t.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
/** O texto com cada lacuna trocada pelo que `troca` devolver (vazio: a lacuna só sai). */
export const semLacunas = (t: string, troca: (lacuna: string) => string = () => '') => (t.includes('{{') ? arrumar(t.replace(LACUNAS, (l) => ` ${troca(l)} `)) : t);

/** As etapas com as frases escolhidas nas divergências (a posição da opção; -1: não informar). */
export function comRespostas(p: PropostaDeEtapas, respostas: number[]): EtapaDoProcesso[] {
  const passos = p.etapas.flatMap((e) => [e as Passo, ...e.subetapas]);
  const noLugar = new Map<string, string>(), noFim = new Map<string, string[]>();
  p.divergencias.forEach((d, i) => {
    const f = d.opcoes[respostas[i]]?.frase.trim() ?? '';
    const frase = f && !/[.!?…]$/.test(f) ? `${f}.` : f;
    if (d.lacuna && passos.some((x) => x.texto.includes(d.lacuna!))) noLugar.set(d.lacuna, frase);
    else if (frase) noFim.set(d.passo_id, [...(noFim.get(d.passo_id) ?? []), frase]);
  });
  const juntar = <T extends Passo>(x: T): T => {
    const texto = [semLacunas(x.texto, (l) => noLugar.get(l) ?? ''), ...(noFim.get(x.id) ?? [])].filter(Boolean).join(' ').slice(0, L.texto);
    return texto === x.texto ? x : { ...x, texto };
  };
  return p.etapas.map((e) => ({ ...juntar(e), subetapas: e.subetapas.map(juntar) }));
}

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Os nomes de pessoas que aparecem nas etapas: o nome inteiro ou só o primeiro nome, como palavra e com inicial maiúscula. */
export function nomesNasEtapas(etapas: { nome: string; equipe: string; texto: string; subetapas?: { nome: string; equipe: string; texto: string }[] }[], pessoas: string[]) {
  const tudo = etapas.flatMap((e) => [e, ...(e.subetapas ?? [])]).flatMap((x) => [x.nome, x.equipe, x.texto]).join('\n');
  const achados = new Set<string>();
  for (const pessoa of new Set(pessoas.map((p) => p.trim()).filter((p) => p.length >= 3))) {
    const primeiro = pessoa.split(/\s+/)[0];
    for (const n of [pessoa, primeiro]) {
      if (n.length < 3 || !/^\p{Lu}/u.test(n)) continue;
      if (new RegExp(`(?<![\\p{L}\\p{N}])${escapar(n)}(?![\\p{L}\\p{N}])`, 'u').test(tudo)) { achados.add(n); break; }
    }
  }
  return [...achados];
}
