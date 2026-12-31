// O acesso ao microfone e à câmera, pedido uma vez só, ao tocar em "Ligar" (decidido pelo Rafael em 29/12/2026): assim a
// permissão não aparece no meio da demonstração, com as mãos ocupadas. A câmera fica liberada, mas desligada: ela só filma
// quando a pessoa a liga.

export type Acesso = { microfone: MediaStream; camera: boolean; /** Por que a câmera não foi liberada, se foi pedida. */ motivo: string | null };
type Pedir = (o: MediaStreamConstraints) => Promise<MediaStream>;

/** Sem a câmera, a conversa segue por voz. Sem o microfone, não há conversa: o erro sobe para a tela. */
export async function pedirAcesso(o: MediaStreamConstraints, pedir: Pedir = (x) => navigator.mediaDevices.getUserMedia(x)): Promise<Acesso> {
  if (!o.video) return { microfone: await pedir({ audio: o.audio }), camera: false, motivo: null };
  try {
    const junto = await pedir({ audio: o.audio, video: o.video });
    // Só a permissão interessava: a câmera é solta já, e o aparelho apaga a luz dela.
    for (const t of [...junto.getVideoTracks()]) { t.stop(); junto.removeTrack(t); }
    return { microfone: junto, camera: true, motivo: null };
  } catch (e) {
    return { microfone: await pedir({ audio: o.audio }), camera: false, motivo: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}
