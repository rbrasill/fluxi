// Etapa C (e F): copia os arquivos do Supabase Storage para o Backblaze B2 e confere cada um na hora.
// Copia, nunca move: nada é alterado nem apagado no Supabase. Pode rodar de novo: o que já está copiado e
// conferido é pulado. Uso: node scripts/migracao-storage/copiar.mjs [--so-conferir-lista]
import crypto from 'node:crypto';
import { HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { BALDE_B2, BALDE_SUPABASE, SQL_DO_MANIFESTO, agora, consultar, ehMd5, emParalelo, gravar, insistir, mb, s3, supabase } from './comum.mjs';

const quando = agora();
const origem = supabase().storage.from(BALDE_SUPABASE);
const destino = s3();

const manifesto = await consultar(SQL_DO_MANIFESTO);
const total = manifesto.reduce((a, f) => a + Number(f.tamanho), 0);
console.log(`Manifesto: ${manifesto.length} arquivos, ${total} bytes (${mb(total)})`);

const baixar = async (caminho) => insistir(async () => {
  const { data, error } = await origem.download(caminho);
  if (error || !data) throw new Error(`Supabase não entregou ${caminho}: ${error?.message ?? 'vazio'}`);
  return Buffer.from(await data.arrayBuffer());
});
const hash = (algoritmo, bytes, saida = 'hex') => crypto.createHash(algoritmo).update(bytes).digest(saida);
// O que já está no destino, pela listagem (o Backblaze responde 403, e não 404, ao pedido de um arquivo que não existe).
const jaNoDestino = new Set();
for (let token; ;) {
  const r = await destino.send(new ListObjectsV2Command({ Bucket: BALDE_B2, ContinuationToken: token }));
  for (const f of r.Contents ?? []) jaNoDestino.add(f.Key);
  if (!r.IsTruncated) break;
  token = r.NextContinuationToken;
}
console.log(`Já no Backblaze: ${jaNoDestino.size} arquivos`);
const noDestino = (caminho) => insistir(() => destino.send(new HeadObjectCommand({ Bucket: BALDE_B2, Key: caminho })));
const etagDe = (r) => String(r?.ETag ?? '').replace(/"/g, '');

const registros = [];
const falhas = [];
let copiados = 0, pulados = 0, bytesCopiados = 0;

await emParalelo(manifesto, 6, async (f) => {
  const caminho = f.caminho, tamanho = Number(f.tamanho);
  try {
    // Já copiado e conferido numa rodada anterior? (mesmo tamanho, mesma origem e hash guardado)
    const ja = jaNoDestino.has(caminho) ? await noDestino(caminho) : null;
    if (ja && Number(ja.ContentLength) === tamanho && ja.Metadata?.['etag-original'] === f.etag && ja.Metadata?.sha256 && ja.ContentType === f.tipo) {
      registros.push({ caminho, tamanho, tipo: f.tipo, etag_origem: f.etag, md5: etagDe(ja), sha256: ja.Metadata.sha256, criado_em: f.criado_em, situacao: 'pulado' });
      pulados++;
      return;
    }
    const bytes = await baixar(caminho);
    if (bytes.length !== tamanho) throw new Error(`tamanho baixado (${bytes.length}) difere do manifesto (${tamanho})`);
    const md5 = hash('md5', bytes), sha256 = hash('sha256', bytes);
    // O ETag do Supabase é o MD5 do conteúdo, menos nos envios em partes: nesses, uma segunda leitura confirma a origem.
    if (ehMd5(f.etag)) { if (md5 !== f.etag) throw new Error(`MD5 baixado (${md5}) difere do ETag do Supabase (${f.etag})`); }
    else if (hash('sha256', await baixar(caminho)) !== sha256) throw new Error('duas leituras do Supabase deram conteúdos diferentes');
    // Content-MD5: o próprio Backblaze recusa o envio se os bytes chegarem diferentes.
    await insistir(() => destino.send(new PutObjectCommand({
      Bucket: BALDE_B2, Key: caminho, Body: bytes, ContentType: f.tipo, CacheControl: f.cache || undefined, ContentMD5: hash('md5', bytes, 'base64'),
      Metadata: { sha256, 'etag-original': f.etag, 'criado-em': f.criado_em },
    })));
    const la = await noDestino(caminho);
    if (Number(la.ContentLength) !== tamanho) throw new Error(`tamanho no Backblaze (${la.ContentLength}) difere (${tamanho})`);
    if (etagDe(la) !== md5) throw new Error(`ETag do Backblaze (${etagDe(la)}) difere do MD5 (${md5})`);
    if (la.ContentType !== f.tipo) throw new Error(`tipo no Backblaze (${la.ContentType}) difere (${f.tipo})`);
    registros.push({ caminho, tamanho, tipo: f.tipo, etag_origem: f.etag, md5, sha256, criado_em: f.criado_em, situacao: 'copiado' });
    copiados++; bytesCopiados += tamanho;
    if ((copiados + pulados) % 100 === 0) console.log(`  ${copiados + pulados}/${manifesto.length} (${mb(bytesCopiados)} copiados)`);
  } catch (e) {
    falhas.push({ caminho, erro: String(e?.message ?? e) });
    console.log(`  FALHA ${caminho}: ${e?.message ?? e}`);
  }
});

registros.sort((a, b) => a.caminho.localeCompare(b.caminho));
gravar('manifesto.json.gz', { gerado_em: new Date().toISOString(), origem: `Supabase Storage, balde ${BALDE_SUPABASE}`, destino: `Backblaze B2, balde ${BALDE_B2}`, arquivos: manifesto.length, bytes: total, itens: registros });
gravar(`copia-${quando}.json`, { quando: new Date().toISOString(), arquivos_no_manifesto: manifesto.length, bytes_no_manifesto: total, copiados, pulados, bytes_copiados: bytesCopiados, falhas });
console.log(`Fim: ${copiados} copiados (${mb(bytesCopiados)}), ${pulados} pulados, ${falhas.length} com falha.`);
process.exit(falhas.length ? 1 : 0);
