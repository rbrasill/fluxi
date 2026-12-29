'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { entraNoIncflow, recarregarEu, useEu } from '@/lib/auth/eu';
import { naBibliotecaEmVezDe } from '@/lib/biblioteca/enderecos';

// Quem não tem nada no INCFlow e abre um endereço dele vai para a Biblioteca, no mesmo documento quando há um.
// `replace`: o "voltar" do navegador não traz a pessoa de novo para cá. Refeito a cada endereço: um clique no menu
// enquanto a Biblioteca carrega toma o lugar do `replace`. Não desenha nada.
export function DesvioParaABiblioteca() {
  const entra = entraNoIncflow(useEu());
  const router = useRouter();
  const caminho = usePathname();
  useEffect(() => {
    if (entra) return;
    let vale = true;
    // A resposta guardada pode ser de antes de a pessoa ganhar acesso: confere de novo antes de tirar daqui.
    void recarregarEu().then((eu) => { if (vale && !entraNoIncflow(eu)) router.replace(naBibliotecaEmVezDe(caminho ?? '')); });
    return () => { vale = false; };
  }, [entra, router, caminho]);
  return null;
}
