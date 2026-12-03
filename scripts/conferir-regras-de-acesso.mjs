// Confere se toda rota de API tem regra de acesso em lib/server/guarda.ts (decisão 178) e se toda regra aponta para
// uma rota que existe. Rota sem regra é recusada pelo porteiro, então isto pega o esquecimento antes de publicar.
// Uso: node scripts/conferir-regras-de-acesso.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const raiz = new URL('..', import.meta.url).pathname;
const api = join(raiz, 'app/api');
// Abertas sem login: o porteiro nem chega a conferir papéis.
const PUBLICAS = [/^auth\//, /^publico\//];

function rotas(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return rotas(caminho);
    return nome === 'route.ts' ? [caminho] : [];
  });
}

const guarda = readFileSync(join(raiz, 'lib/server/guarda.ts'), 'utf8');
const regras = new Map();
for (const m of guarda.matchAll(/^\s*'([^']+)':\s*\{([^}]*)\}/gm)) {
  regras.set(m[1], new Set([...m[2].matchAll(/\b(GET|POST|PUT|PATCH|DELETE):/g)].map((x) => x[1])));
}

let falhas = 0;
const falha = (texto) => { falhas++; console.log(`✗ ${texto}`); };
const vistas = new Set();
for (const arquivo of rotas(api)) {
  const rota = relative(api, arquivo).replace(/\/route\.ts$/, '');
  if (PUBLICAS.some((r) => r.test(rota))) continue;
  vistas.add(rota);
  const codigo = readFileSync(arquivo, 'utf8');
  const metodos = [...codigo.matchAll(/^export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/gm)].map((m) => m[1]);
  const regra = regras.get(rota);
  if (!regra) { falha(`sem regra: ${rota} (${metodos.join(', ')})`); continue; }
  for (const m of metodos) if (!regra.has(m)) falha(`sem regra para ${m}: ${rota}`);
  for (const m of regra) if (!metodos.includes(m)) falha(`regra para ${m} sem rota: ${rota}`);
}
for (const rota of regras.keys()) if (!vistas.has(rota)) falha(`regra sem rota: ${rota}`);

console.log(falhas ? `${falhas} problema(s)` : `tudo certo: ${vistas.size} rotas com regra`);
process.exit(falhas ? 1 : 0);
