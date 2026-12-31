'use client';
import { useEffect, useState } from 'react';

// Quem está logado, do lado do navegador (lido de /api/auth/eu uma vez por carregamento da página; só o desvio para a
// Biblioteca pede de novo, com `recarregarEu`).
// `enabled: false` é o modo aberto de desenvolvimento (sem INC_AUTH_SECRET): tudo liberado, inclusive
// o que é só de administrador.

export type Nivel = 'comum' | 'gestor' | 'admin';
/**
 * `papeis`: o controle de acesso por papéis está ligado (decisão 178); aí `gestor` quer dizer "gerencia algo em algum lugar".
 * `incflow`: a pessoa tem algo no INCFlow; sem isso, só consulta a Biblioteca.
 */
export type Eu = { enabled: false } | { enabled: true; name: string; email: string; personId: string; nivel: Nivel; papeis?: boolean; incflow?: boolean };

export { entraNoIncflow } from './incflow';
/** Administrador de verdade, ou o modo aberto de desenvolvimento. Enquanto não carregou (null), não. */
export const ehAdmin = (eu: Eu | null | undefined) => !!eu && (!eu.enabled || eu.nivel === 'admin');
/** Gestor ou administrador (ou o modo aberto de desenvolvimento). */
export const ehGestor = (eu: Eu | null | undefined) => !!eu && (!eu.enabled || eu.nivel !== 'comum');
/** Quem pode abrir a própria entrevista com a Maia na hora, sem convite (decisão 74): por enquanto, só administradores. */
export const podeIniciarSemConvite = (eu: Eu | null | undefined) => ehAdmin(eu);
/** A pessoa logada é esta (ou não há login: desenvolvimento). Sem resposta ainda, não. */
export const souEu = (eu: Eu | null | undefined, personId: string | null | undefined) => !!eu && (!eu.enabled || eu.personId === personId);

const ler = (): Promise<Eu | null> => fetch('/api/auth/eu').then((r) => (r.ok ? (r.json() as Promise<Eu>) : null)).catch(() => null);
let pedido: Promise<Eu | null> | null = null;
export function carregarEu() {
  pedido ??= ler();
  return pedido;
}
/**
 * A resposta de agora: a pessoa pode ter ganhado acesso com a aba aberta. Só toma o lugar da guardada quando chega: uma
 * falha (`null`) não apaga quem está logado.
 */
export function recarregarEu(): Promise<Eu | null> {
  const novo = ler();
  return novo.then((eu) => { if (eu) pedido = novo; return eu; });
}

/** null enquanto carrega ou sem resposta; depois, quem está logado. */
export function useEu() {
  const [eu, setEu] = useState<Eu | null>(null);
  useEffect(() => { void carregarEu().then(setEu); }, []);
  return eu;
}
