// Valores dos painéis de custo (decisão 264): em reais, pela cotação do dólar no dia de cada uso; em dólar quando
// não há cotação. Os serviços cobram em dólar, e por isso o dólar aparece como apoio.

const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const NUMERO = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Em dólar e em reais; `brl` é nulo quando falta a cotação de algum uso. */
export type Dinheiro = { usd: number; brl: number | null };

export const ZERO: Dinheiro = { usd: 0, brl: 0 };
export const emDinheiro = (usd: number, cotacao: number | null | undefined): Dinheiro => ({ usd, brl: cotacao ? usd * cotacao : usd === 0 ? 0 : null });
export const somar = (a: Dinheiro, b: Dinheiro): Dinheiro => ({ usd: a.usd + b.usd, brl: a.brl === null || b.brl === null ? null : a.brl + b.brl });
export const dividir = (a: Dinheiro, n: number): Dinheiro => ({ usd: n ? a.usd / n : 0, brl: a.brl === null ? null : n ? a.brl / n : 0 });

// Abaixo de um centavo (as consultas custam frações), "< R$ 0,01": zero daria a entender que não custou nada.
const comMinimo = (v: number, formatar: (x: number) => string) => (v > 0 && v < 0.01 ? `< ${formatar(0.01)}` : formatar(v));
export const reais = (v: number) => comMinimo(v, (x) => REAIS.format(x));
export const dolares = (v: number) => comMinimo(v, (x) => `US$ ${NUMERO.format(x)}`);
/** Em reais; sem cotação, em dólar. */
export const valor = (d: Dinheiro) => (d.brl === null ? dolares(d.usd) : reais(d.brl));
/** O mesmo valor em dólar, quando ele já aparece em reais (para ficar como apoio). */
export const emDolar = (d: Dinheiro) => (d.brl === null || d.usd === 0 ? '' : dolares(d.usd));
export const cotacaoEmReais = (brl: number) => REAIS.format(brl);

/** O dia (AAAA-MM-DD, no fuso de Brasília) em que o custo de uma entrevista conta: quando terminou, começou ou foi criada. */
export const diaDoCusto = (e: { criado_em: string; encerrado_em?: string | null; iniciada_em?: string | null }) =>
  new Date(e.encerrado_em ?? e.iniciada_em ?? e.criado_em).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
