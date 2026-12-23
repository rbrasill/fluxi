import 'server-only';

// Os últimos PDFs públicos gerados, na memória do servidor. Montar o PDF custa processamento, e a rota pública não tem
// login: guardado, o mesmo documento pedido várias vezes seguidas é montado uma vez só. A chave leva tudo o que muda o
// documento, então o que foi publicado de novo nunca sai da memória antiga. Quem confere se a página está no ar é a rota,
// a cada pedido, antes de vir aqui.

const VALIDADE_MS = 10 * 60_000, MAXIMO = 12, TAMANHO_MAXIMO = 2 * 1024 * 1024;
const guardados = new Map<string, { em: number; pdf: Promise<Buffer> }>();

/** O PDF desta chave: o guardado, se ainda vale, ou o que `gerar` montar agora (pedidos simultâneos esperam o mesmo). */
export function pdfGuardado(chave: string, gerar: () => Promise<Buffer>): Promise<Buffer> {
  const tem = guardados.get(chave);
  if (tem && Date.now() - tem.em < VALIDADE_MS) return tem.pdf;
  const pdf = gerar();
  guardados.delete(chave);
  guardados.set(chave, { em: Date.now(), pdf });
  // Falha não fica guardada, nem documento grande demais para a memória.
  pdf.then((b) => { if (b.length > TAMANHO_MAXIMO && guardados.get(chave)?.pdf === pdf) guardados.delete(chave); }, () => { if (guardados.get(chave)?.pdf === pdf) guardados.delete(chave); });
  for (const k of guardados.keys()) { if (guardados.size <= MAXIMO) break; guardados.delete(k); } // os mais antigos saem
  return pdf;
}
