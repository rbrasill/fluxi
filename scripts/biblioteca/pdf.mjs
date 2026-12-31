// O PDF do POP com imagens que faltam, falham ou vêm estragadas (lib/server/imagens-do-pdf.ts e lib/pop/pdf.ts): sai sempre.
import sharp from 'sharp';
import { gerarPdf } from '../../lib/pop/pdf.ts';
import { imagensDoPdf } from '../../lib/server/imagens-do-pdf.ts';
import { chaveDoPdf, pdfGuardado } from '../../lib/server/pdf-guardado.ts';

const SEM_ESPERA = { esperaMs: 1, limiteMs: 60 };

export default async function (confere) {
  const cor = sharp({ create: { width: 320, height: 180, channels: 4, background: { r: 90, g: 120, b: 200, alpha: 0.5 } } });
  const png = await cor.clone().png().toBuffer(), jpeg = await cor.clone().flatten().jpeg().toBuffer();
  const arquivos = {
    png, jpeg, webp: await cor.clone().webp().toBuffer(), gif: await cor.clone().gif().toBuffer(),
    cortada: png.subarray(0, png.length >> 1), vazia: Buffer.alloc(0), texto: Buffer.from('<html>erro</html>'),
  };
  const avisos = console.warn, vistos = [];
  console.warn = (...a) => vistos.push(a.join(' '));
  try {
    const todas = await imagensDoPdf([...Object.keys(arquivos), 'naoExiste'], async (c) => arquivos[c] ?? null, SEM_ESPERA);
    confere('PDF, imagens: as boas entram, inclusive em formato que o PDF não aceita', [...todas.imagens.keys()].sort().join() === 'gif,jpeg,png,webp', [...todas.imagens.keys()]);
    const prontas = await Promise.all([...todas.imagens.values()].map((b) => sharp(b).metadata()));
    confere('PDF, imagens: só PNG ou JPEG, sem transparência e no tamanho original', prontas.every((m) => ['png', 'jpeg'].includes(m.format) && !m.hasAlpha && m.width === 320 && m.height === 180), prontas.map((m) => [m.format, m.hasAlpha, m.width]));
    confere('PDF, imagens: a estragada e a que não existe não são falha passageira', todas.completo === true);
    confere('PDF, imagens: a cor não muda (o que não é transparente)', await (async () => { const s = await sharp({ create: { width: 4, height: 4, channels: 4, background: { r: 12, g: 200, b: 77, alpha: 1 } } }).png().toBuffer(); const [r, g, b] = await sharp((await imagensDoPdf(['a'], async () => s, SEM_ESPERA)).imagens.get('a')).raw().toBuffer(); return r === 12 && g === 200 && b === 77; })());

    let vezes = 0;
    const naTerceira = await imagensDoPdf(['a'], async () => { if (++vezes < 3) throw new Error('rede'); return png; }, SEM_ESPERA);
    confere('PDF, imagens: tenta de novo quando o armazenamento falha', vezes === 3 && naTerceira.imagens.has('a') && naTerceira.completo);
    const nunca = await imagensDoPdf(['a', 'b'], async (c) => { if (c === 'a') throw new Error('rede'); return png; }, SEM_ESPERA);
    confere('PDF, imagens: falha até o fim avisa que está incompleto, sem derrubar as outras', !nunca.completo && !nunca.imagens.has('a') && nunca.imagens.has('b'));
    const inicio = Date.now(), presa = await imagensDoPdf(['a'], () => new Promise(() => {}), SEM_ESPERA);
    confere('PDF, imagens: o armazenamento que não responde não prende o PDF', !presa.completo && Date.now() - inicio < 2000);
    const quando = Date.now(), fora = await imagensDoPdf(Array.from({ length: 80 }, (_, i) => `i${i}`), () => new Promise(() => {}), { esperaMs: 1, limiteMs: 60, totalMs: 200 });
    confere('PDF, imagens: com o armazenamento fora do ar, desiste no limite total', !fora.completo && fora.imagens.size === 0 && Date.now() - quando < 1000, Date.now() - quando);
  } finally { console.warn = avisos; }
  confere('PDF, imagens: cada problema fica no registro do servidor', vistos.length >= 4, vistos.length);

  const passo = (imagem) => ({ texto: '', imagem_caminho: imagem, imagem_largura: 320, imagem_altura: 180 });
  const dados = {
    nome: 'Abrir pedido', codigo: 'PO-1', identificacao: 'COMP-001', versao: '1.0.0', autor: '', criado_em: '2026-12-01T00:00:00Z', historico: [], organizacao: 'Empresa Exemplo', link_fluxograma: null, arquivos: [], referencias: {},
    area: 'Compras', executor: 'Comprador', objetivo: 'Registrar o pedido.', envolvidos: [], procedimentos: [{ nome: 'Abrir', passos: [passo('png'), { ...passo('sumiu'), texto: 'Confira os dados.' }, passo('sumiu')] }],
  };
  const pdf = await gerarPdf(dados, new Map([['png', jpeg]])).catch((e) => e);
  confere('PDF do POP: sai mesmo sem uma imagem, com o passo que só tem ela', Buffer.isBuffer(pdf) && pdf.subarray(0, 4).toString() === '%PDF', String(pdf).slice(0, 120));

  // O documento a que faltou uma imagem por falha passageira não fica guardado: o próximo pedido tenta o completo.
  let montados = 0;
  const montar = (provisorio) => async () => { montados++; return { arquivo: Buffer.from('%PDF'), nomeArquivo: 'x.pdf', provisorio }; };
  const chave = chaveDoPdf('teste', Math.random());
  await pdfGuardado(chave, montar(true)); await pdfGuardado(chave, montar(false)); await pdfGuardado(chave, montar(false));
  confere('PDF guardado: o incompleto não fica, o completo fica', montados === 2, montados);
}
