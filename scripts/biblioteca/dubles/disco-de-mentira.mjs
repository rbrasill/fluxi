// Um armazenamento em memória, com a mesma interface do de verdade (lib/server/armazenamento-motores.ts).
export function discoDeMentira({ apaga = true } = {}) {
  const arquivos = new Map();
  return {
    arquivos,
    async gravar(caminho, bytes, tipo) { arquivos.set(caminho, { bytes, tipo }); },
    async baixar(caminho) { return arquivos.get(caminho)?.bytes ?? null; },
    async listar(pasta) {
      const nomes = new Map();
      for (const [c, a] of arquivos) {
        if (!c.startsWith(pasta)) continue;
        const resto = c.slice(pasta.length), barra = resto.indexOf('/');
        if (barra < 0) nomes.set(resto, { nome: resto, tamanho: a.bytes.length, pasta: false });
        else nomes.set(resto.slice(0, barra), { nome: resto.slice(0, barra), tamanho: 0, pasta: true });
      }
      return [...nomes.values()].sort((a, b) => (a.nome < b.nome ? -1 : 1));
    },
    async apagar(caminhos) { if (apaga) for (const c of caminhos) arquivos.delete(c); },
    async info(caminho) { const a = arquivos.get(caminho); return a ? { tamanho: a.bytes.length, tipo: a.tipo } : null; },
    async urlDeEnvio(caminho) { return `https://envio.test/${caminho}`; },
    async urlsDeLeitura(caminhos) { return new Map(caminhos.filter((c) => arquivos.has(c)).map((c) => [c, `https://leitura.test/${c}`])); },
  };
}
export const statusDe = async (f) => { try { await f(); return null; } catch (e) { return e?.status ?? String(e); } };
export const mensagemDe = async (f) => { try { await f(); return null; } catch (e) { return e?.message ?? String(e); } };
export const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
