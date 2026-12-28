// Leva de volta ao login quando a sessão acaba no meio do uso (qualquer rota de dados respondendo 401).
// Usado no menu da conta do INCFlow e no topo da Biblioteca.

export function vigiarSessao() {
  const w = window as Window & { __sessaoVigiada?: boolean };
  if (w.__sessaoVigiada) return;
  w.__sessaoVigiada = true;
  const original = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const r = await original(...args);
    if (r.status === 401) {
      const alvo = typeof args[0] === 'string' ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url;
      const u = new URL(alvo, location.origin);
      if (u.origin === location.origin && u.pathname.startsWith('/api/') && !u.pathname.startsWith('/api/auth/')) {
        location.href = `/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
      }
    }
    return r;
  };
}
