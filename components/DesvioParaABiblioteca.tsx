'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { entraNoIncflow, recarregarEu, useEu } from '@/lib/auth/eu';
import { naBibliotecaEmVezDe } from '@/lib/biblioteca/enderecos';

// Quem não tem nada no INCFlow e abre um endereço dele vai para a Biblioteca, no mesmo documento quando há um.
// A saída troca a página inteira (`location.replace`): um clique no menu no meio do caminho não toma o lugar dela, e o
// "voltar" do navegador não traz a pessoa de novo para cá. Não desenha nada.
export function DesvioParaABiblioteca() {
  const entra = entraNoIncflow(useEu());
  const caminho = usePathname();
  // A conferência nova disse que a pessoa entra (ganhou acesso com a aba aberta): não confere de novo a cada tela.
  const [liberada, setLiberada] = useState(false);
  useEffect(() => {
    if (entra || liberada) return;
    let vale = true;
    // A resposta guardada pode ser de antes de a pessoa ganhar acesso: confere de novo antes de tirar daqui. Se a
    // conferência falha, ninguém é desviado, e a próxima tela confere outra vez.
    void recarregarEu().then((eu) => {
      if (!vale || !eu) return;
      if (entraNoIncflow(eu)) setLiberada(true);
      else window.location.replace(naBibliotecaEmVezDe(caminho ?? ''));
    });
    return () => { vale = false; };
  }, [entra, liberada, caminho]);
  return null;
}
