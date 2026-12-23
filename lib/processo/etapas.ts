import { z } from 'zod';

// As etapas do processo (decisão 299): como ele acontece, em texto, para quem precisa entender o processo. Cada etapa tem
// quem executa (`equipe`: o cargo ou a equipe, nunca o nome de uma pessoa), onde acontece (`onde`: a área, o setor ou
// quem é de fora, decisão 308), um texto curto e as atividades: as ações feitas dentro dela, na ordem (decisão 307). A
// atividade pode ter só o nome; quem executa e onde acontece só são preenchidos nela quando são outros.
// No que o banco guarda, a lista de atividades continua com o nome antigo, `subetapas`: trocar mudaria o que já está
// salvo e publicado. Aparecem na página do processo, na página pública e no PDF.

export const LIMITES_DAS_ETAPAS = { etapas: 40, subetapas: 12, nome: 140, equipe: 140, onde: 140, texto: 1200 } as const;
const L = LIMITES_DAS_ETAPAS;

export const PassoSchema = z.object({
  id: z.string().min(1).max(40),
  nome: z.string().trim().min(2, 'Dê um nome à etapa.').max(L.nome),
  equipe: z.string().trim().max(L.equipe),
  /** Onde acontece (decisão 308). Opcional: o que foi salvo antes não tem, e vazio é o mesmo que não ter. */
  onde: z.string().trim().max(L.onde).optional(),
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
export type PassoPublico = { nome: string; equipe: string; texto: string; onde?: string };
export type EtapaPublica = PassoPublico & { subetapas: PassoPublico[] };

// `onde` só entra quando existe: assim o que já estava publicado continua com a mesma impressão digital (decisão 308).
const semMarcas = ({ nome, equipe, texto, onde }: Passo): PassoPublico => ({ nome, equipe, texto, ...(onde ? { onde } : {}) });
const semCaixa = (t: string) => t.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
/** Quem executa a atividade, para mostrar: vazio quando é o mesmo da etapa, que já aparece no título dela (decisão 307). */
export const equipeDaAtividade = (etapa: { equipe: string }, atividade: { equipe: string }) => (semCaixa(atividade.equipe) === semCaixa(etapa.equipe) ? '' : atividade.equipe.trim());
/** Onde a atividade acontece, para mostrar: vazio quando é no mesmo lugar da etapa (decisão 308). */
export const ondeDaAtividade = (etapa: { onde?: string }, atividade: { onde?: string }) => (semCaixa(atividade.onde ?? '') === semCaixa(etapa.onde ?? '') ? '' : (atividade.onde ?? '').trim());
/** A atividade que só repete o nome da etapa, sem dizer mais nada. */
export const repeteAEtapa = (etapa: { nome: string }, atividade: { nome: string; texto: string }) => !atividade.texto.trim() && semCaixa(atividade.nome) === semCaixa(etapa.nome);
export const paraPublicar = (etapas: EtapaDoProcesso[] | null | undefined): EtapaPublica[] =>
  (etapas ?? []).map((e) => ({ ...semMarcas(e), subetapas: e.subetapas.map(semMarcas) }));

/** O que o banco tem na coluna, lido com cuidado: fora do formato, é como se não houvesse etapas. */
export function lerEtapas(valor: unknown): EtapasGuardadas | null {
  const r = z.object({ etapas: ListaDeEtapasSchema, salvo_em: z.string() }).safeParse(valor);
  return r.success ? r.data : null;
}

/**
 * Uma resposta possível num ponto em que as fontes não concordam, com o que ajuda a decidir (decisão 313): quem disse
 * (`origem`, pelo cargo; vazio quando a resposta só está no texto editado) e quando (`quando`, a data da conversa).
 * `atual` marca a opção que diz o que o texto editado já traz: escolhê-la não muda o texto. `frase` é o que entra no
 * texto se a pessoa escolher esta resposta. A tela não usa etiquetas nem mostra falas das conversas: quem explica a
 * diferença é o texto (`contexto`, na divergência).
 */
export type OpcaoDaDivergencia = { resposta: string; origem: string; frase: string; quando?: string; atual?: boolean };
/**
 * Um ponto em que as fontes não concordam: a pessoa escolhe a resposta, e a frase dela entra no texto da etapa.
 * `lacuna` é a marca que guarda o lugar da frase no texto (ver `lacunaDe`); sem ela, a frase entra no fim. `contexto`
 * explica a diferença para quem decide. `no_texto` é a frase de um texto editado à mão que traz a informação em dúvida:
 * escolher outra resposta troca essa frase, e "Não informar" a tira (decisão 313).
 */
export type Divergencia = { pergunta: string; passo_id: string; lacuna?: string; contexto?: string; no_texto?: string; opcoes: OpcaoDaDivergencia[] };
/** O que a Maia devolve para a pessoa conferir. Nada é salvo antes disso. */
export type PropostaDeEtapas = {
  etapas: EtapaDoProcesso[]; descricao: string; divergencias: Divergencia[]; nomes: string[];
  /** A gravação das etapas de que a proposta partiu (`salvo_em`; nula: não havia etapas). É o `antes` de quem salva a proposta. */
  base: string | null;
};

// O ponto em dúvida fica fora do texto da etapa. No lugar dele, a Maia deixa uma lacuna ({{A}}, {{B}}…), que só existe na
// proposta: ao conferir, ela vira a frase da resposta escolhida ou some. Nunca é salva nem mostrada.
const LACUNA = /\s*(\{\{[A-Z]\}\})\s*/g;
/** A lacuna da divergência de número `i` (a partir de 0) na resposta da Maia. */
export const lacunaDe = (i: number) => (i >= 0 && i < 26 ? `{{${String.fromCharCode(65 + i)}}}` : '');
export const lacunasDe = (t: string) => [...t.matchAll(LACUNA)].map((m) => m[1]);
/** O texto com cada lacuna trocada pelo que `troca` devolver (vazio: a lacuna só sai). Só mexe em volta dela. */
export function semLacunas(t: string, troca: (lacuna: string) => string = () => '') {
  const novo = t.replace(LACUNA, (_, l: string) => { const f = troca(l); return f ? ` ${f} ` : ' '; });
  return novo === t ? t : novo.trim();
}
/** A lacuna só vale entre duas frases, no começo ou no fim do texto: no meio de uma frase, a resposta não faria sentido ali. */
export const lacunasNoLugar = (t: string) => [...t.matchAll(LACUNA)].every((m) => /(^|[.!?…])$/.test(semLacunas(t.slice(0, m.index)).trimEnd()));

/**
 * O texto sem uma frase dele. O resto fica como a pessoa escreveu, com as quebras de linha: se a frase estava sozinha na
 * linha, a linha sai; se estava no meio, o que vinha antes e depois fica separado por um espaço só.
 */
function semAFrase(texto: string, frase: string) {
  const onde = texto.indexOf(frase);
  if (onde < 0) return texto;
  const antes = texto.slice(0, onde).replace(/[ \t]+$/, ''), depois = texto.slice(onde + frase.length).replace(/^[ \t]+/, '');
  const comecoDeLinha = !antes || antes.endsWith('\n'), fimDeLinha = !depois || depois.startsWith('\n');
  if (comecoDeLinha && fimDeLinha) return (antes + depois.replace(/^\n/, '')).trim();
  return (antes + (comecoDeLinha || fimDeLinha ? '' : ' ') + depois).trim();
}

/**
 * As etapas com as frases escolhidas nas divergências (a posição da opção; -1: não informar; nula: ainda sem resposta).
 * Sem resposta, o texto editado à mão fica como está: a frase dele só sai quando a pessoa escolhe "Não informar".
 */
export function comRespostas(p: PropostaDeEtapas, respostas: (number | null)[]): EtapaDoProcesso[] {
  const passos = p.etapas.flatMap((e) => [e as Passo, ...e.subetapas]);
  const noLugar = new Map<string, string>(), noFim = new Map<string, string[]>(), trocas = new Map<string, [string, string][]>();
  p.divergencias.forEach((d, i) => {
    const escolha = respostas[i] ?? null;
    const opcao = escolha === null ? undefined : d.opcoes[escolha];
    const f = opcao?.frase.trim() ?? '';
    const frase = f && !/[.!?…]$/.test(f) ? `${f}.` : f;
    if (d.lacuna && passos.some((x) => x.texto.includes(d.lacuna!))) { noLugar.set(d.lacuna, frase); return; }
    // O texto editado à mão já traz a informação em dúvida numa frase: a resposta escolhida entra no lugar dela, e "Não
    // informar" a tira. Manter o que o texto diz não muda nada. Sem achar a frase no texto, vale a regra de antes.
    const alvo = passos.find((x) => x.id === d.passo_id);
    if (d.no_texto && alvo?.texto.includes(d.no_texto)) {
      if (escolha === null || opcao?.atual || (opcao && !frase)) return;
      trocas.set(d.passo_id, [...(trocas.get(d.passo_id) ?? []), [d.no_texto, frase]]);
      return;
    }
    if (frase) noFim.set(d.passo_id, [...(noFim.get(d.passo_id) ?? []), frase]);
  });
  // Se o texto passar do limite, o corte é no fim de uma palavra.
  const noLimite = (t: string) => (t.length <= L.texto ? t : t.slice(0, L.texto + 1).replace(/\s+\S*$/, ''));
  const juntar = <T extends Passo>(x: T): T => {
    // A troca mexe só na frase em dúvida: o resto do texto, com as quebras de linha que a pessoa pôs, fica como está.
    const trocado = (trocas.get(x.id) ?? []).reduce((t, [de, para]) => (para ? t.replace(de, () => para) : semAFrase(t, de)), x.texto);
    const texto = noLimite([semLacunas(trocado, (l) => noLugar.get(l) ?? ''), ...(noFim.get(x.id) ?? [])].filter(Boolean).join(' '));
    return texto === x.texto ? x : { ...x, texto };
  };
  return p.etapas.map((e) => ({ ...juntar(e), subetapas: e.subetapas.map(juntar) }));
}

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * Os nomes de pessoas que aparecem nas etapas: o nome inteiro, escrito de qualquer jeito, ou só o primeiro nome, como
 * palavra e com inicial maiúscula (assim "Rosa" não se confunde com "rosa"). Não depende de como o nome foi cadastrado:
 * "JOÃO SOUZA" e "joão souza" também acham "João".
 */
export function nomesNasEtapas(etapas: { nome: string; equipe: string; texto: string; onde?: string; subetapas?: { nome: string; equipe: string; texto: string; onde?: string }[] }[], pessoas: string[]) {
  const tudo = etapas.flatMap((e) => [e, ...(e.subetapas ?? [])]).flatMap((x) => [x.nome, x.equipe, x.onde ?? '', x.texto]).join('\n');
  const tem = (n: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapar(n).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, flags).test(tudo);
  const achados = new Set<string>();
  for (const pessoa of new Set(pessoas.map((p) => p.trim().replace(/\s+/g, ' ')).filter((p) => p.length >= 3))) {
    const palavra = pessoa.split(' ')[0];
    const primeiro = palavra.charAt(0).toLocaleUpperCase('pt-BR') + palavra.slice(1).toLocaleLowerCase('pt-BR');
    if (pessoa.includes(' ') && tem(pessoa, 'iu')) achados.add(pessoa);
    else if (primeiro.length >= 3 && /^\p{Lu}/u.test(primeiro) && tem(primeiro, 'u')) achados.add(primeiro);
  }
  return [...achados];
}
