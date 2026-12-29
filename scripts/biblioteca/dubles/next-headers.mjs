// No lugar de next/headers, para chamar as rotas fora do Next: o cookie de sessão vem de `globalThis.__cookies`, que a
// parte do roteiro escolhe e apaga no fim. Sem ele, é como quem não fez login. Gravar um cookie não faz nada.
export const cookies = async () => ({
  get: (nome) => (globalThis.__cookies?.[nome] ? { name: nome, value: globalThis.__cookies[nome] } : undefined),
  set() {},
  delete() {},
});
export const headers = async () => new Headers();
