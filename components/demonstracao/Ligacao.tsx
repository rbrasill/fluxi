'use client';
import { useEffect, useRef, type RefObject } from 'react';
import { Icone } from '@/components/Icone';
import type { AvisoDaLigacao } from '@/lib/demonstracao/motor';
import { relogio, type Modo } from '@/lib/demonstracao/tipos';

// A tela da ligação (protótipo da demonstração com a câmera). Só mostra: quem cuida da ligação é o motor, na página.
// Quem mostra uma atividade não olha para a tela o tempo todo: o que importa também é dito pela Maia ou tem som.

export type Chamada = {
  fase: 'conectando' | 'conversa' | 'encerrando';
  fala: string;
  camera: boolean;
  microfone: boolean;
  ligacao_s: number;
  resta_s: number;
  avisos: AvisoDaLigacao[];
  fotos: number;
  /** A foto que acabou de sair, mostrada por 2 segundos. */
  ultimaFoto: { n: number; url: string } | null;
  fotoFalhou: string | null;
};
export const CHAMADA_NOVA: Chamada = { fase: 'conectando', fala: '', camera: false, microfone: true, ligacao_s: 0, resta_s: Infinity, avisos: [], fotos: 0, ultimaFoto: null, fotoFalhou: null };

const TEXTO_DO_AVISO: Record<AvisoDaLigacao, string> = {
  mudo: 'A Maia não está ouvindo você. Toque em Pausar e volte à conversa.',
  camera_parou: 'A câmera parou. Toque em Ligar câmera.',
  sinal: 'Sinal fraco. Espere um instante.',
  tela: 'A tela pode apagar. Desligue o modo de economia de energia.',
  silencio: 'Sem fala há um tempo. A conversa pausa em instantes.',
  camera_negada: 'A câmera não foi liberada. A conversa segue por voz. Para usar a câmera, libere-a para este site nas configurações do navegador.',
  camera_falhou: 'A câmera não ligou. Tente de novo.',
};

type Props = {
  modo: Modo;
  chamada: Chamada;
  video: RefObject<HTMLVideoElement | null>;
  aoLigarCamera: () => void;
  aoDesligarCamera: () => void;
  aoFoto: () => void;
  aoMicrofone: () => void;
  aoPausar: () => void;
};

export function Ligacao({ modo, chamada: c, video, aoLigarCamera, aoDesligarCamera, aoFoto, aoMicrofone, aoPausar }: Props) {
  const comCamera = modo === 'com_camera', conversando = c.fase === 'conversa';
  const faltam = Math.ceil(c.resta_s / 60);
  // Quem usa teclado ou leitor de tela chega à ligação pelo título dela.
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titulo.current?.focus(); }, []);
  return (
    <div className="demo-ligacao" data-camera={c.camera || undefined}>
      <h1 ref={titulo} tabIndex={-1} className="sr-only">Conversa com a Maia</h1>
      <div className="demo-topo">
        <div className="demo-estado" role="status">
          {comCamera && <span className="demo-marca" data-ligada={c.camera || undefined}>{c.camera ? 'Câmera ligada' : 'Câmera desligada'}</span>}
          <span className="demo-tempo">{relogio(c.ligacao_s)}</span>
          {c.fotos > 0 && <span>{c.fotos} {c.fotos === 1 ? 'foto' : 'fotos'}</span>}
          {c.resta_s <= 300 && <strong>{faltam <= 1 ? 'Falta 1 min' : `Faltam ${faltam} min`}</strong>}
        </div>
        {c.fase === 'conectando'
          ? <button type="button" className="btn demo-pausar" onClick={aoPausar}>Cancelar</button>
          : <button type="button" className="btn demo-pausar" onClick={aoPausar} disabled={!conversando}><Icone nome="pausa" /> Pausar</button>}
      </div>

      <div className="demo-palco">
        {/* O vídeo existe sempre: é dele que sai a foto. Com a câmera desligada, fica escondido. */}
        <video ref={video} className="demo-video" hidden={!c.camera} muted playsInline autoPlay aria-label="O que a câmera mostra" />
        {!c.camera && <div className="demo-sem-imagem" aria-hidden="true"><Icone nome={comCamera ? 'camera' : 'microfone'} tamanho={40} /></div>}
        {c.ultimaFoto && (
          <div className="demo-clarao" role="status">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.ultimaFoto.url} alt="" />
            <span>Foto {c.ultimaFoto.n} registrada</span>
          </div>
        )}
      </div>

      <p className="demo-fala" aria-live="polite">{c.fase === 'conectando' ? 'Ligando para a Maia…' : c.fase === 'encerrando' ? 'Guardando a conversa…' : c.fala}</p>

      {(c.avisos.length > 0 || c.fotoFalhou || !c.microfone) && (
        <div className="demo-avisos" role="alert">
          {c.fotoFalhou && <p className="aviso erro">A foto não saiu: {c.fotoFalhou}.</p>}
          {!c.microfone && <p className="aviso">O microfone está desligado. A Maia não ouve você.</p>}
          {c.avisos.map((a) => <p key={a} className="aviso">{TEXTO_DO_AVISO[a]}</p>)}
        </div>
      )}

      <div className="demo-botoes">
        <button type="button" className="btn demo-botao" aria-pressed={!c.microfone} onClick={aoMicrofone} disabled={!conversando}>
          <Icone nome={c.microfone ? 'microfone' : 'microfone-desligado'} tamanho={22} />
          {c.microfone ? 'Desligar microfone' : 'Ligar microfone'}
        </button>
        {comCamera && c.camera && (
          <button type="button" className="btn demo-botao" onClick={aoDesligarCamera} disabled={!conversando}><Icone nome="camera" tamanho={22} /> Desligar câmera</button>
        )}
        {comCamera && (c.camera
          ? <button type="button" className="btn btn-primary demo-botao demo-principal" onClick={aoFoto} disabled={!conversando}><Icone nome="imagem" tamanho={26} /> Foto</button>
          : <button type="button" className="btn btn-primary demo-botao demo-principal" onClick={aoLigarCamera} disabled={!conversando}><Icone nome="camera" tamanho={26} /> Ligar câmera</button>)}
      </div>
    </div>
  );
}
