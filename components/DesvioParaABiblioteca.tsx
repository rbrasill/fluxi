'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { entraNoIncflow, useEu } from '@/lib/auth/eu';

// Quem não tem nada no INCFlow e abre um endereço dele vai para a Biblioteca. `replace`: o "voltar" do navegador não
// traz a pessoa de novo para cá. Não desenha nada.
export function DesvioParaABiblioteca() {
  const entra = entraNoIncflow(useEu());
  const router = useRouter();
  useEffect(() => { if (!entra) router.replace('/biblioteca'); }, [entra, router]);
  return null;
}
