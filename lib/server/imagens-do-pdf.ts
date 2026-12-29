import 'server-only';
import { armazenamento } from './armazenamento';
import { emParalelo } from './paralelo';

// As imagens dos passos, prontas para o PDF do POP (decisão 325). Uma imagem com problema não pode derrubar o documento:
//  - o armazenamento que falha ou demora é tentado de novo, com um limite de tempo;
//  - o gerador do PDF só aceita PNG e JPEG inteiros: outro formato é convertido, e o arquivo estragado fica de fora;
//  - a transparência sai aqui. O gerador a separa ponto a ponto, e num POP com 82 prints isso levava 5 dos 6 segundos.
// A troca é sem perda: as cores e o tamanho são os mesmos.

const DE_CADA_VEZ = 8;
const TENTATIVAS = 3;

/** `limiteMs`: por tentativa. `totalMs`: para todas as imagens juntas, com folga no tempo que a rota tem (`maxDuration`). */
type Opcoes = { esperaMs?: number; limiteMs?: number; totalMs?: number };

const ehPngOuJpeg = (b: Uint8Array) => (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) || (b[0] === 0xff && b[1] === 0xd8);

let motor: Promise<typeof import('sharp')['default'] | null> | null = null;
/** O conversor de imagens. Se ele não carregar neste servidor, o PDF sai com as imagens como vieram. */
const conversor = () => (motor ??= import('sharp').then((m) => m.default, (e) => { console.error('PDF: o conversor de imagens não carregou.', e); return null; }));

async function preparar(bytes: Uint8Array): Promise<Uint8Array> {
  const sharp = await conversor();
  if (!sharp) {
    if (!ehPngOuJpeg(bytes)) throw new Error('formato que o PDF não aceita');
    return bytes;
  }
  const { format } = await sharp(bytes).metadata();
  return format === 'jpeg' ? bytes : sharp(bytes).flatten({ background: '#ffffff' }).png().toBuffer();
}

async function noPrazo<T>(ms: number, tarefa: Promise<T>): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([tarefa, new Promise<never>((_, recusar) => { relogio = setTimeout(() => recusar(new Error('demorou demais')), ms); })]);
  } finally { clearTimeout(relogio); }
}

/**
 * Baixa e prepara as imagens. Entram em `imagens` só as que o PDF pode usar. `completo` é falso quando faltou alguma por
 * uma falha passageira do armazenamento: o documento sai, mas não deve ficar guardado.
 */
export async function imagensDoPdf(caminhos: string[], baixar = (c: string) => armazenamento.baixar(c), { esperaMs = 400, limiteMs = 15_000, totalMs = 60_000 }: Opcoes = {}) {
  const fim = Date.now() + totalMs;
  const imagens = new Map<string, Uint8Array>();
  let completo = true;
  await emParalelo([...new Set(caminhos)], DE_CADA_VEZ, async (caminho) => {
    let bytes: Uint8Array | null = null;
    for (let vez = 1; ; vez++) {
      const resta = fim - Date.now();
      try {
        if (resta <= 0) throw new Error('acabou o tempo de todas');
        bytes = await noPrazo(Math.min(limiteMs, resta), baixar(caminho));
        break;
      } catch (e) {
        if (vez === TENTATIVAS || resta <= 0) {
          completo = false;
          console.warn(`PDF: a imagem ${caminho} não foi lida (tentativa ${vez}).`, e);
          return;
        }
        await new Promise((ok) => setTimeout(ok, esperaMs * vez));
      }
    }
    if (!bytes) { console.warn(`PDF: a imagem ${caminho} não existe.`); return; }
    try { imagens.set(caminho, await preparar(bytes)); } catch (e) { console.warn(`PDF: a imagem ${caminho} está estragada.`, e); }
  });
  return { imagens, completo };
}
