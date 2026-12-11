// Conferência total da migração (seção 9 do plano): compara o Backblaze B2 com o Supabase Storage, arquivo por
// arquivo, e com os caminhos citados no banco. Só lê: não grava nem apaga nada em nenhum dos dois.
// Uso: node scripts/migracao-storage/conferir.mjs
import crypto from 'node:crypto';
import { GetObjectCommand, HeadObjectCommand, ListObjectVersionsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { BALDE_B2, SQL_DAS_REFERENCIAS, SQL_DO_MANIFESTO, agora, consultar, ehMd5, emParalelo, gravar, insistir, ler, mb, s3 } from './comum.mjs';

const destino = s3();
const quando = agora();
const problemas = [];
const anotar = (tipo, caminho, detalhe) => { problemas.push({ tipo, caminho, detalhe }); if (problemas.length <= 30) console.log(`  PROBLEMA ${tipo}: ${caminho} ${detalhe ?? ''}`); };
const etagDe = (e) => String(e ?? '').replace(/"/g, '');
const pastaDe = (caminho) => caminho.split('/')[2] ?? '(raiz)';

// 1. A origem, agora.
const manifesto = await consultar(SQL_DO_MANIFESTO);
const porCaminho = new Map(manifesto.map((f) => [f.caminho, f]));
const bytesOrigem = manifesto.reduce((a, f) => a + Number(f.tamanho), 0);
console.log(`Supabase: ${manifesto.length} arquivos, ${bytesOrigem} bytes (${mb(bytesOrigem)})`);

// 2. O destino, agora: os arquivos e todas as versões.
const noB2 = new Map();
for (let token; ;) {
  const r = await destino.send(new ListObjectsV2Command({ Bucket: BALDE_B2, ContinuationToken: token }));
  for (const f of r.Contents ?? []) noB2.set(f.Key, { tamanho: Number(f.Size), etag: etagDe(f.ETag) });
  if (!r.IsTruncated) break;
  token = r.NextContinuationToken;
}
let versoes = 0, marcas = 0;
for (let chave, versao; ;) {
  const r = await destino.send(new ListObjectVersionsCommand({ Bucket: BALDE_B2, KeyMarker: chave, VersionIdMarker: versao }));
  versoes += (r.Versions ?? []).length; marcas += (r.DeleteMarkers ?? []).length;
  if (!r.IsTruncated) break;
  chave = r.NextKeyMarker; versao = r.NextVersionIdMarker;
}
const bytesDestino = [...noB2.values()].reduce((a, f) => a + f.tamanho, 0);
console.log(`Backblaze: ${noB2.size} arquivos, ${bytesDestino} bytes (${mb(bytesDestino)}); ${versoes} versões, ${marcas} marcas de exclusão`);

// 3. Quantidade e volume, no total e por pasta.
const porPasta = {};
for (const f of manifesto) { const p = (porPasta[pastaDe(f.caminho)] ??= { origem: 0, bytes_origem: 0, destino: 0, bytes_destino: 0 }); p.origem++; p.bytes_origem += Number(f.tamanho); }
for (const [k, f] of noB2) { const p = (porPasta[pastaDe(k)] ??= { origem: 0, bytes_origem: 0, destino: 0, bytes_destino: 0 }); p.destino++; p.bytes_destino += f.tamanho; }

// 4. Nada a menos e nada a mais.
for (const f of manifesto) if (!noB2.has(f.caminho)) anotar('falta no Backblaze', f.caminho);
const aMais = [...noB2.keys()].filter((k) => !porCaminho.has(k));
// Depois da virada, o que é novo só existe no Backblaze: é esperado, e fica listado no relatório (não é problema).
if (aMais.length) console.log(`Só no Backblaze (criados depois da virada): ${aMais.length}`);

// 5. Arquivo por arquivo: tamanho, hash, tipo, cache e os metadados gravados na cópia.
let comMd5 = 0, emPartes = 0;
const registro = (() => { try { return new Map(ler('manifesto.json.gz').itens.map((i) => [i.caminho, i])); } catch { return new Map(); } })();
await emParalelo(manifesto.filter((f) => noB2.has(f.caminho)), 16, async (f) => {
  const la = noB2.get(f.caminho);
  if (la.tamanho !== Number(f.tamanho)) anotar('tamanho diferente', f.caminho, `${la.tamanho} x ${f.tamanho}`);
  const h = await insistir(() => destino.send(new HeadObjectCommand({ Bucket: BALDE_B2, Key: f.caminho })));
  if (h.ContentType !== f.tipo) anotar('tipo diferente', f.caminho, `${h.ContentType} x ${f.tipo}`);
  if ((h.CacheControl ?? '') !== (f.cache ?? '')) anotar('cache diferente', f.caminho, `${h.CacheControl} x ${f.cache}`);
  if (h.Metadata?.['etag-original'] !== f.etag) anotar('copiado de outra versão da origem', f.caminho, `${h.Metadata?.['etag-original']} x ${f.etag}`);
  if (!/^[0-9a-f]{64}$/.test(h.Metadata?.sha256 ?? '')) anotar('sem SHA-256 guardado', f.caminho);
  if (ehMd5(f.etag)) { comMd5++; if (la.etag !== f.etag) anotar('MD5 diferente', f.caminho, `${la.etag} x ${f.etag}`); }
  else { emPartes++; if (registro.get(f.caminho)?.sha256 !== h.Metadata?.sha256) anotar('SHA-256 diferente do registrado na cópia', f.caminho); }
  la.sha256 = h.Metadata?.sha256;
});

// 6. Releitura independente: baixa do Backblaze e recalcula o hash. Entram 5% dos arquivos, todos os de mais de
// 10 MB, todos os áudios das conversas e os enviados em partes.
const ordenados = manifesto.filter((f) => noB2.has(f.caminho)).map((f) => f.caminho).sort();
const amostra = new Set(ordenados.filter((k, i) => i % 20 === 0 || Number(porCaminho.get(k).tamanho) > 10 * 1048576 || pastaDe(k) === 'entrevistas' || pastaDe(k) === 'audios' || !ehMd5(porCaminho.get(k).etag)));
let relidos = 0, bytesRelidos = 0;
await emParalelo([...amostra], 6, async (k) => {
  const r = await insistir(async () => Buffer.from(await (await destino.send(new GetObjectCommand({ Bucket: BALDE_B2, Key: k }))).Body.transformToByteArray()));
  const f = porCaminho.get(k);
  if (crypto.createHash('sha256').update(r).digest('hex') !== noB2.get(k).sha256) anotar('releitura: SHA-256 diferente', k);
  if (ehMd5(f.etag) && crypto.createHash('md5').update(r).digest('hex') !== f.etag) anotar('releitura: MD5 diferente da origem', k);
  relidos++; bytesRelidos += r.length;
});
console.log(`Releitura: ${relidos} arquivos (${mb(bytesRelidos)})`);

// 7. Os vínculos do banco: todo caminho citado tem de existir no Backblaze (salvo o que já não existia na origem).
const refs = await consultar(SQL_DAS_REFERENCIAS);
const porFonte = {};
for (const r of refs) {
  const f = (porFonte[r.fonte] ??= { referencias: 0, caminhos: 0, sem_arquivo_no_backblaze: 0, ja_sem_arquivo_na_origem: 0 });
  f.referencias += r.vezes; f.caminhos++;
  if (!noB2.has(r.caminho)) {
    if (porCaminho.has(r.caminho)) { f.sem_arquivo_no_backblaze++; anotar('citado no banco e fora do Backblaze', r.caminho, r.fonte); }
    else f.ja_sem_arquivo_na_origem++;
  }
}

const resumo = {
  quando: new Date().toISOString(),
  origem: { arquivos: manifesto.length, bytes: bytesOrigem },
  destino: { arquivos: noB2.size, bytes: bytesDestino, versoes, marcas_de_exclusao: marcas },
  por_pasta: porPasta,
  conferidos_por_md5: comMd5, conferidos_por_sha256: emPartes,
  releitura: { arquivos: relidos, bytes: bytesRelidos },
  banco: { referencias: refs.reduce((a, r) => a + r.vezes, 0), caminhos_distintos: new Set(refs.map((r) => r.caminho)).size, por_fonte: porFonte },
  so_no_backblaze: aMais,
  problemas,
  aprovado: problemas.length === 0 && manifesto.length === noB2.size - aMais.length && marcas === 0,
};
gravar(`conferencia-${quando}.json`, resumo);
console.table(porPasta);
console.table(porFonte);
console.log(`Arquivo por arquivo: ${comMd5} conferidos por MD5 e ${emPartes} por SHA-256. Problemas: ${problemas.length}.`);
console.log(resumo.aprovado ? 'CONFERÊNCIA APROVADA: 100%.' : 'CONFERÊNCIA REPROVADA.');
process.exit(resumo.aprovado ? 0 : 1);
