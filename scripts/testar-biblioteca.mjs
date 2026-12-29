// Testa as regras da Biblioteca (lib/biblioteca, lib/server) só com dados fictícios, sem banco.
// Uso: npm run testar:biblioteca            todas as partes de scripts/biblioteca
//      npm run testar:biblioteca -- acesso  só as partes com esses nomes
// Cada parte é um arquivo com `export default async function (confere) { … }`. Os dados em comum ficam em dados.mjs.
import { readdirSync } from 'node:fs';
import { register } from 'node:module';

// O código é TypeScript do Next: o Node lê sem os tipos, mas não conhece o atalho "@/", os imports sem extensão, os
// módulos "next/…" sem ".js" nem o JSON importado sem atributo, que o empacotador do Next resolve. "next/headers" só
// funciona dentro de um pedido do Next: no lugar dele entra um dublê, com o cookie que a parte escolher.
register('data:text/javascript,' + encodeURIComponent(`
import { statSync } from 'node:fs';
const RAIZ = ${JSON.stringify(new URL('../', import.meta.url).href)};
const existe = (u) => { try { return statSync(new URL(u)).isFile(); } catch { return false; } };
export async function resolve(s, c, n) {
  if (s === 'next/headers') return { url: new URL('scripts/biblioteca/dubles/next-headers.mjs', RAIZ).href, shortCircuit: true };
  if (s === 'next/server') return n(s + '.js', c);
  let alvo = s;
  if (s.startsWith('@/')) alvo = new URL(s.slice(2), RAIZ).href;
  else if (/^\\.\\.?(\\/|$)/.test(s) && c.parentURL?.startsWith('file:')) alvo = new URL(s, c.parentURL).href;
  if (alvo.startsWith('file:') && !existe(alvo)) alvo = ['.ts', '.tsx', '/index.ts'].map((fim) => alvo + fim).find(existe) ?? alvo;
  const r = await n(alvo, c);
  return r.url.endsWith('.json') ? { ...r, importAttributes: { ...r.importAttributes, type: 'json' } } : r;
}`));

let falhas = 0, feitos = 0;
function confere(nome, ok, detalhe = '') {
  feitos++;
  if (ok) return;
  falhas++;
  console.log(`✗ ${nome}${detalhe === '' ? '' : ': ' + (typeof detalhe === 'string' ? detalhe : JSON.stringify(detalhe))}`);
}

const pasta = new URL('./biblioteca/', import.meta.url);
const partes = readdirSync(pasta).filter((f) => f.endsWith('.mjs') && f !== 'dados.mjs').map((f) => f.slice(0, -4)).sort();
const pedidas = process.argv.slice(2);
for (const nome of pedidas) if (!partes.includes(nome)) confere(nome, false, `parte não encontrada; existem: ${partes.join(', ')}`);
for (const nome of partes.filter((p) => !pedidas.length || pedidas.includes(p))) {
  // Uma parte com erro conta como falha, e as outras seguem.
  try { await (await import(new URL(`${nome}.mjs`, pasta).href)).default(confere); }
  catch (e) { confere(`parte ${nome}`, false, e?.message ?? String(e)); }
}

if (falhas) { console.log(`\n${falhas} de ${feitos} conferências falharam`); process.exit(1); }
console.log(`tudo certo: ${feitos} conferências`);
