'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * O voltar e o avançar para um endereço com a #seção digitada à mão. Quem cria essa entrada do histórico é o navegador, sem
 * o estado que o Next guarda nas dele, e o Next ignora o voltar para uma entrada assim: o endereço muda e a tela não.
 * Aqui a tela acompanha o endereço, e a entrada passa a ser do Next.
 */
export function useVoltarComSecao() {
  const router = useRouter();
  const caminho = usePathname();
  const naTela = useRef(caminho);
  useEffect(() => { naTela.current = caminho; }, [caminho]);
  useEffect(() => {
    const aoVoltar = (e: PopStateEvent) => {
      if (e.state || location.pathname === naTela.current) return; // é do Next, ou só mudou a #seção da mesma página
      router.replace(location.pathname + location.search + location.hash);
    };
    addEventListener('popstate', aoVoltar);
    return () => removeEventListener('popstate', aoVoltar);
  }, [router]);
}
