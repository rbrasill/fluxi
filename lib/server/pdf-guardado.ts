import 'server-only';
import { createHash } from 'node:crypto';

// Os últimos PDFs públicos gerados, na memória do servidor. Montar o PDF custa processamento (o do POP ainda baixa os
// prints), e as rotas públicas não têm login: guardado, o mesmo documento pedido várias vezes seguidas é montado uma vez
// só. A chave leva tudo o que entra no documento, então o que mudou (publicou de novo, um arquivo venceu, uma referência
// saiu do ar) nunca sai da memória antiga. Quem confere se a página está no ar é a rota, a cada pedido, antes de vir aqui.

/** `provisorio`: faltou alguma coisa por uma falha passageira. Sai para quem pediu, mas não fica guardado. */
type Documento = { arquivo: Uint8Array | Buffer; nomeArquivo: string; provisorio?: boolean };
const VALIDADE_MS = 10 * 60_000, MAXIMO = 12, TAMANHO_MAXIMO = 12 * 1024 * 1024, TOTAL_MAXIMO = 48 * 1024 * 1024;
const guardados = new Map<string, { em: number; bytes: number; pdf: Promise<Documento> }>();

/** A chave de um documento: o resumo de tudo o que entra nele. Objetos entram com as chaves em ordem, para o mesmo conteúdo dar a mesma chave. */
export function chaveDoPdf(...partes: unknown[]) {
  const emOrdem = (_: string, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v);
  return createHash('sha256').update(JSON.stringify(partes, emOrdem)).digest('hex');
}

/** O PDF desta chave: o guardado, se ainda vale, ou o que `gerar` montar agora (pedidos simultâneos esperam o mesmo). */
export function pdfGuardado(chave: string, gerar: () => Promise<Documento>): Promise<Documento> {
  const tem = guardados.get(chave);
  if (tem && Date.now() - tem.em < VALIDADE_MS) return tem.pdf;
  const pdf = gerar();
  const item = { em: Date.now(), bytes: 0, pdf };
  guardados.delete(chave);
  guardados.set(chave, item);
  const esquecer = () => { if (guardados.get(chave) === item) guardados.delete(chave); };
  pdf.then((d) => {
    item.bytes = d.arquivo.length;
    if (d.provisorio || item.bytes > TAMANHO_MAXIMO) return esquecer(); // incompleto, ou grande demais para a memória
    // Os mais antigos saem até caber: na quantidade e no total de bytes.
    let total = 0;
    for (const g of guardados.values()) total += g.bytes;
    for (const [k, g] of guardados) { if (guardados.size <= MAXIMO && total <= TOTAL_MAXIMO) break; if (g !== item) { guardados.delete(k); total -= g.bytes; } }
  }, esquecer); // falha não fica guardada
  return pdf;
}
