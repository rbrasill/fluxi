// A foto da demonstração: um quadro da câmera, tirado no próprio telefone. O vídeo não é gravado.

/** O tamanho em que o quadro é guardado: o lado maior cai para `ladoMaximo`, na mesma proporção. Sem imagem, nada. */
export function tamanhoDaFoto(largura: number, altura: number, ladoMaximo = 1920): { largura: number; altura: number } | null {
  if (!(largura > 0) || !(altura > 0)) return null;
  const escala = Math.min(1, ladoMaximo / Math.max(largura, altura));
  return { largura: Math.round(largura * escala), altura: Math.round(altura * escala) };
}

/** O quadro que o vídeo mostra agora, em JPEG. `null` enquanto a câmera ainda não entregou imagem. */
export async function quadroEmJpeg(video: HTMLVideoElement, ladoMaximo = 1920, qualidade = 0.85): Promise<{ blob: Blob; largura: number; altura: number } | null> {
  // O tamanho já existe antes do primeiro quadro: sem imagem pronta, a foto sairia preta.
  if (video.readyState < 2) return null;
  const tamanho = tamanhoDaFoto(video.videoWidth, video.videoHeight, ladoMaximo);
  if (!tamanho) return null;
  const tela = document.createElement('canvas');
  tela.width = tamanho.largura;
  tela.height = tamanho.altura;
  const desenho = tela.getContext('2d');
  if (!desenho) return null;
  desenho.drawImage(video, 0, 0, tamanho.largura, tamanho.altura);
  const blob = await new Promise<Blob | null>((pronto) => tela.toBlob(pronto, 'image/jpeg', qualidade));
  return blob ? { blob, ...tamanho } : null;
}
