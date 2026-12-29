import type { Eu } from './eu';

// Sem React, para o roteiro de testes poder importar (lib/auth/eu.ts usa os ganchos da tela).

/** Só é falso com a resposta na mão dizendo que não: sem ela, ou sem o campo, ninguém é desviado. */
export const entraNoIncflow = (eu: Eu | null | undefined) => !(eu?.enabled && eu.incflow === false);
