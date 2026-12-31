'use client';
import { useEffect, useRef, useState } from 'react';
import { PAGINA_DA_PREVIA } from '@/lib/previa-drawio';

// Mostra o desenho convertido antes de criar o fluxograma, só para ver. O visualizador do draw.io roda num
// quadro isolado (sandbox: sem acesso ao INCFlow nem aos dados da sessão) e recebe o desenho por mensagem.
export function PreviaDoImportado({ xml }: { xml: string }) {
  const quadro = useRef<HTMLIFrameElement>(null);
  const pronta = useRef(false);
  const [estado, setEstado] = useState<'carregando' | 'ok' | 'falhou'>('carregando');

  useEffect(() => {
    const enviar = () => quadro.current?.contentWindow?.postMessage({ xml }, '*');
    function aoReceber(e: MessageEvent) {
      if (e.source !== quadro.current?.contentWindow) return;
      const previa = (e.data as { previa?: string } | null)?.previa;
      if (previa === 'pronta') { pronta.current = true; enviar(); }
      if (previa === 'desenhou') setEstado('ok');
      if (previa === 'falhou') setEstado('falhou');
    }
    window.addEventListener('message', aoReceber);
    // Outro arquivo escolhido com o visualizador já aberto: troca o desenho.
    if (pronta.current) enviar();
    return () => window.removeEventListener('message', aoReceber);
  }, [xml]);

  if (estado === 'falhou') return <p className="notice">A prévia não pôde ser mostrada agora. O desenho foi convertido: importe e confira no editor.</p>;
  return (
    <div className="previa-importado">
      {estado === 'carregando' && <p className="notice previa-importado-espera"><span className="spinner" />Montando a prévia…</p>}
      <iframe ref={quadro} sandbox="allow-scripts" srcDoc={PAGINA_DA_PREVIA} title="Prévia do desenho importado" />
    </div>
  );
}
