'use client';
// O que a página guarda no próprio telefone, fora das fotos: a conversa que a rede não levou ao servidor (para ela não se
// perder se a página recarregar) e as fotos que a pessoa desmarcou (para a escolha não se perder num envio que falha).
// Nada disso sai do telefone por aqui. Navegador que não deixa guardar: a tela segue, só sem essa rede de segurança.
import type { Teste } from './tipos';

type Conversa = Pick<Teste, 'turnos' | 'ligacoes' | 'contagens'>;
const daConversa = (id: string) => `incflow-demo-conversa-${id}`;
const dasDesmarcadas = (id: string) => `incflow-demo-fora-${id}`;

export function guardarConversaNoTelefone(id: string, c: Conversa): void {
  try { localStorage.setItem(daConversa(id), JSON.stringify({ turnos: c.turnos, ligacoes: c.ligacoes, contagens: c.contagens })); } catch { /* sem espaço ou bloqueado */ }
}
export function lerConversaDoTelefone(id: string): Conversa | null {
  try {
    const c = JSON.parse(localStorage.getItem(daConversa(id)) ?? 'null');
    return c && Array.isArray(c.turnos) && Array.isArray(c.ligacoes) && c.contagens && typeof c.contagens === 'object' ? c : null;
  } catch { return null; }
}
export function apagarConversaDoTelefone(id: string): void {
  try { localStorage.removeItem(daConversa(id)); } catch { /* bloqueado */ }
}

/** Os números das fotos desmarcadas na escolha. */
export function lerFora(id: string): number[] {
  try {
    const f = JSON.parse(sessionStorage.getItem(dasDesmarcadas(id)) ?? '[]');
    return Array.isArray(f) ? f.filter((n) => Number.isInteger(n)) : [];
  } catch { return []; }
}
export function guardarFora(id: string, fora: number[]): void {
  try { sessionStorage.setItem(dasDesmarcadas(id), JSON.stringify(fora)); } catch { /* bloqueado */ }
}
