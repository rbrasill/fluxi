// Nome de campo, botão ou tela que parece escrito errado (decisão 292). A Maia não corrige esses nomes, porque têm de
// ficar iguais aos da tela e ela não vê o print: ela aponta, e a pessoa confere. A frase é montada aqui, sem IA, para
// o aviso ter sempre a mesma redação.

export const TIPOS_DE_TERMO = ['campo', 'botão', 'menu', 'sistema', 'termo', 'tela', 'aba', 'opção'] as const;
export type SuspeitaDeDigitacao = { tipo: (typeof TIPOS_DE_TERMO)[number]; termo: string; comparado: string };

const FEMININOS = ['tela', 'aba', 'opção'];
const MAX_AVISOS = 3;
const limpar = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/^["“”']+|["“”']+$/g, '').trim();
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** O termo inteiro, escrito igual: "DATA" não conta dentro de "DATAS". */
const tem = (texto: string, termo: string) => new RegExp(`(?<![\\p{L}\\d])${escapar(termo)}(?![\\p{L}\\d])`, 'u').test(texto.replace(/\s+/g, ' '));

/**
 * As frases para a pessoa conferir. Só vale o termo que está no texto original e continua igual na sugestão (o que a
 * Maia já corrigiu não precisa de aviso). O outro nome, que mostra o erro, tem de existir no texto ou nos passos
 * vizinhos (`contexto`); sem ele, a frase sai sem a comparação. `ocultos`: dados de acesso, que não aparecem em aviso.
 */
export function avisosDeDigitacao(suspeitas: SuspeitaDeDigitacao[], textos: { original: string; sugestao: string; contexto?: string; ocultos?: string[] }) {
  const vistos = new Set<string>();
  const ocultos = textos.ocultos ?? [];
  const serve = (t: string) => t.length >= 2 && t.length <= 80 && !t.includes('[[') && !ocultos.some((o) => t.includes(o));
  const avisos: string[] = [];
  for (const s of suspeitas) {
    const termo = limpar(s.termo), outro = limpar(s.comparado);
    if (!serve(termo) || vistos.has(termo) || !tem(textos.original, termo) || !tem(textos.sugestao, termo)) continue;
    vistos.add(termo);
    const o = FEMININOS.includes(s.tipo) ? 'a' : 'o';
    const compara = outro !== termo && serve(outro) && (tem(textos.original, outro) || tem(textos.contexto ?? '', outro));
    avisos.push(`${o.toUpperCase()} ${s.tipo} "${termo}" pode conter um erro de digitação. ${compara
      ? `Como existe também ${o} ${s.tipo} "${outro}", confira a informação diretamente na tela antes de prosseguir.`
      : 'Confira a informação diretamente na tela antes de prosseguir.'}`);
  }
  return avisos.slice(0, MAX_AVISOS);
}
