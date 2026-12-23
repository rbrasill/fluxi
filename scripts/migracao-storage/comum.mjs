// Peças comuns da migração dos arquivos (Supabase Storage → Backblaze B2). Ver docs/migracao-storage.md.
// As chaves vêm do .env (fora do git) ou do ambiente; nada daqui imprime chave.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { S3Client } from '@aws-sdk/client-s3';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const PASTA = path.join(RAIZ, 'docs/migracao-storage');
export const BALDE_SUPABASE = 'gravacoes';

if (fs.existsSync(path.join(RAIZ, '.env'))) {
  for (const l of fs.readFileSync(path.join(RAIZ, '.env'), 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const E = process.env;
const exigir = (...nomes) => { for (const n of nomes) if (!E[n]) throw new Error(`Falta ${n} no .env`); };

export const BALDE_B2 = E.S3_BUCKET_PRIVATE;
export const PROJETO = (/^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(E.SUPABASE_URL ?? '') ?? [])[1];

export function supabase() {
  exigir('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY');
  return createClient(E.SUPABASE_URL, E.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

export function s3() {
  exigir('S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET_PRIVATE', 'S3_ACCESS_KEY', 'S3_SECRET_KEY');
  return new S3Client({
    endpoint: E.S3_ENDPOINT, region: E.S3_REGION, credentials: { accessKeyId: E.S3_ACCESS_KEY, secretAccessKey: E.S3_SECRET_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED', maxAttempts: 4,
  });
}

/** Consulta só de leitura no banco do Supabase, pela API de gestão. */
export async function consultar(sql) {
  exigir('SUPABASE_ACCESS_TOKEN');
  const r = await fetch(`https://api.supabase.com/v1/projects/${PROJETO}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${E.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql, read_only: true }),
  });
  if (!r.ok) throw new Error(`Consulta recusada (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

/** A lista completa dos arquivos da origem, com o que o Supabase registra de cada um. */
export const SQL_DO_MANIFESTO = `
  select name as caminho, id, version as versao, created_at as criado_em, updated_at as atualizado_em,
    (metadata->>'size')::bigint as tamanho, metadata->>'mimetype' as tipo, metadata->>'cacheControl' as cache,
    trim(both '"' from metadata->>'eTag') as etag
  from storage.objects where bucket_id = '${BALDE_SUPABASE}' order by name`;

export const ehMd5 = (etag) => /^[0-9a-f]{32}$/.test(etag ?? '');
export const agora = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
// Os registros da migração ficam em docs/migracao-storage; os que terminam em .gz são gravados compactados.
export const ler = (arquivo) => { const b = fs.readFileSync(path.join(PASTA, arquivo)); return JSON.parse(arquivo.endsWith('.gz') ? zlib.gunzipSync(b).toString('utf8') : b.toString('utf8')); };
export const gravar = (arquivo, dados) => {
  fs.mkdirSync(PASTA, { recursive: true });
  const texto = JSON.stringify(dados, null, 1) + '\n';
  fs.writeFileSync(path.join(PASTA, arquivo), arquivo.endsWith('.gz') ? zlib.gzipSync(texto) : texto);
};
export const mb = (bytes) => (bytes / 1048576).toFixed(1) + ' MB';

/** Roda as tarefas com um limite de simultâneas. */
export async function emParalelo(itens, limite, tarefa) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, async () => { while (i < itens.length) { const n = i++; await tarefa(itens[n], n); } }));
}

/** Tenta de novo, com espera crescente, quando a rede falha. */
export async function insistir(tarefa, tentativas = 4) {
  for (let t = 1; ; t++) {
    try { return await tarefa(); } catch (e) {
      if (t >= tentativas) throw e;
      await new Promise((r) => setTimeout(r, 1500 * 2 ** (t - 1)));
    }
  }
}

/** Todo caminho de arquivo citado no banco, por fonte (colunas de caminho e os JSON de conteúdo, publicação e cópias). */
export const SQL_DAS_REFERENCIAS = `
  with refs as (
    select 'gravacao_segmentos.caminho' as fonte, caminho from gravacao_segmentos where caminho is not null
    union all select 'gravacao_marcacoes.imagem_caminho', imagem_caminho from gravacao_marcacoes where imagem_caminho is not null
    union all select 'gravacao_marcacoes.imagem_anotada_caminho', imagem_anotada_caminho from gravacao_marcacoes where imagem_anotada_caminho is not null
    union all select 'pop_arquivos.caminho', caminho from pop_arquivos where caminho is not null
    union all select 'entrevistas.audio_caminho', audio_caminho from entrevistas where audio_caminho is not null
    union all select 'pops.conteudo', m[1] from pops, regexp_matches(conteudo::text, '"(tenants/[^"]+)"', 'g') m
    union all select 'pops.publicacao', m[1] from pops, regexp_matches(publicacao::text, '"(tenants/[^"]+)"', 'g') m
    union all select 'pop_versoes.publicacao', m[1] from pop_versoes, regexp_matches(publicacao::text, '"(tenants/[^"]+)"', 'g') m
    union all select 'pop_versoes.copias', m[1] from pop_versoes, regexp_matches(copias::text, '"(tenants/[^"]+)"', 'g') m
  )
  select fonte, caminho, count(*)::int as vezes from refs group by 1, 2 order by 1, 2`;
