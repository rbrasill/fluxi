import {
  CopyObjectCommand, DeleteObjectsCommand, GetObjectCommand, HeadObjectCommand, ListObjectVersionsCommand, ListObjectsV2Command, PutObjectCommand, type S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { SupabaseClient } from '@supabase/supabase-js';

// Os motores do armazenamento: Supabase Storage, S3 (Backblaze B2) e o S3 com o Supabase de reserva (a troca).
// Recebem os clientes já prontos e não leem chave nem variável de ambiente: quem monta é ./armazenamento.ts, e só
// ele é usado pelo resto do servidor. Este arquivo não importa nada do projeto, de propósito: assim os motores são
// testados direto, fora do Next (scripts/migracao-storage/testar-camada.mjs).

const BALDE_SUPABASE = 'gravacoes';
const VALIDADE_DO_ENVIO_S = 60 * 60 * 2;

export type Item = { nome: string; tamanho: number; pasta: boolean };
export type Info = { tamanho: number; tipo: string };
export type Leitura = { baixarComo?: string };

export type Motor = {
  /** Endereço assinado para o navegador enviar o arquivo com PUT. `substituir`: o arquivo pode já existir. */
  urlDeEnvio(caminho: string, o?: { substituir?: boolean }): Promise<string>;
  /** Endereço assinado para ler um arquivo; `null` se não deu para assinar. */
  urlDeLeitura(caminho: string, validadeS: number, o?: Leitura): Promise<string | null>;
  /** Endereços assinados de vários arquivos de uma vez (só entram os que deu para assinar). */
  urlsDeLeitura(caminhos: string[], validadeS: number): Promise<Map<string, string>>;
  /** O que há direto na pasta (arquivos e subpastas), em ordem de nome. */
  listar(pasta: string): Promise<Item[]>;
  info(caminho: string): Promise<Info | null>;
  baixar(caminho: string): Promise<Uint8Array | null>;
  /** Grava (ou substitui) um arquivo a partir do servidor. */
  gravar(caminho: string, bytes: Uint8Array, tipo: string): Promise<void>;
  copiar(de: string, para: string): Promise<void>;
  apagar(caminhos: string[]): Promise<void>;
};
/** O motor do S3 também responde, com certeza, quais arquivos estão nele (a reserva decide por aí). */
export type MotorS3 = Motor & { presentes(caminhos: string[]): Promise<Set<string>> };

async function emParalelo<T>(itens: T[], limite: number, tarefa: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, async () => { while (i < itens.length) await tarefa(itens[i++]); }));
}
const porNome = (a: Item, b: Item) => (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0);
const pastaDe = (caminho: string) => caminho.slice(0, caminho.lastIndexOf('/') + 1);

// --- Supabase Storage ---

export function motorSupabase(cliente: () => SupabaseClient): Motor {
  const balde = () => cliente().storage.from(BALDE_SUPABASE);
  return {
    async urlDeEnvio(caminho, o) {
      const { data, error } = await balde().createSignedUploadUrl(caminho, o?.substituir ? { upsert: true } : undefined);
      if (error) throw error;
      return data.signedUrl;
    },
    async urlDeLeitura(caminho, validadeS, o) {
      const { data, error } = await balde().createSignedUrl(caminho, validadeS, o?.baixarComo ? { download: o.baixarComo } : undefined);
      return error || !data?.signedUrl ? null : data.signedUrl;
    },
    async urlsDeLeitura(caminhos, validadeS) {
      if (!caminhos.length) return new Map();
      const { data, error } = await balde().createSignedUrls(caminhos, validadeS);
      if (error) throw error;
      return new Map(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl]));
    },
    async listar(pasta) {
      const itens: Item[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await balde().list(pasta, { limit: 1000, offset: de, sortBy: { column: 'name', order: 'asc' } });
        if (error) { console.warn(`armazenamento: a pasta ${pasta} não foi listada (${error.message})`); break; }
        for (const f of data ?? []) itens.push({ nome: f.name, tamanho: Number((f.metadata as { size?: number } | null)?.size) || 0, pasta: !f.id });
        if ((data ?? []).length < 1000) break;
      }
      return itens.sort(porNome);
    },
    async info(caminho) {
      const { data, error } = await balde().info(caminho);
      return error || !data ? null : { tamanho: Number(data.size) || 0, tipo: data.contentType ?? '' };
    },
    async baixar(caminho) {
      const { data, error } = await balde().download(caminho);
      return error || !data ? null : new Uint8Array(await data.arrayBuffer());
    },
    async gravar(caminho, bytes, tipo) {
      const { error } = await balde().upload(caminho, bytes, { upsert: true, contentType: tipo });
      if (error) throw error;
    },
    async copiar(de, para) {
      const { error } = await balde().copy(de, para);
      if (error) throw error;
    },
    async apagar(caminhos) {
      for (let i = 0; i < caminhos.length; i += 200) {
        const { error } = await balde().remove(caminhos.slice(i, i + 200));
        if (error) console.warn(`armazenamento: arquivos não foram apagados do Supabase (${error.message})`);
      }
    },
  };
}

// --- S3 (Backblaze B2) ---

/** O nome do download, com os acentos (RFC 5987) e uma versão simples para quem não entende a outra. */
const comoAnexo = (nome: string) => {
  const simples = nome.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '').trim() || 'arquivo';
  return `attachment; filename="${simples}"; filename*=UTF-8''${encodeURIComponent(nome).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
};

export function motorS3(cliente: () => { s3: S3Client; balde: string }): MotorS3 {
  // O que já se sabe que está no S3. Só o "está" fica guardado: o que falta pode chegar a qualquer momento.
  const vistos = new Map<string, number>();
  const LEMBRAR_POR_MS = 10 * 60_000;
  const lembrar = (caminho: string) => { if (vistos.size > 20_000) vistos.clear(); vistos.set(caminho, Date.now() + LEMBRAR_POR_MS); };
  const lembrado = (caminho: string) => (vistos.get(caminho) ?? 0) > Date.now();

  /** O arquivo está no S3? Pela listagem: ela responde com certeza, e uma chave errada dá erro em vez de "não está". */
  async function existe(caminho: string) {
    const { s3, balde } = cliente();
    const r = await s3.send(new ListObjectsV2Command({ Bucket: balde, Prefix: caminho, MaxKeys: 1 }));
    return r.Contents?.[0]?.Key === caminho;
  }
  /** O erro é só "o arquivo não existe"? O Backblaze responde 403 (e não 404) ao pedido de um arquivo que não existe. */
  async function naoExiste(e: unknown, caminho: string) {
    const status = (e as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
    return (status === 403 || status === 404) && !(await existe(caminho));
  }
  /** Os arquivos que estão direto na pasta (`prefixo` termina em "/"). */
  async function arquivosDa(prefixo: string, cada: (chave: string, tamanho: number) => void, subpasta?: (prefixo: string) => void) {
    const { s3, balde } = cliente();
    let token: string | undefined;
    do {
      const r = await s3.send(new ListObjectsV2Command({ Bucket: balde, Prefix: prefixo, Delimiter: '/', ContinuationToken: token }));
      for (const f of r.Contents ?? []) if (f.Key) cada(f.Key, Number(f.Size) || 0);
      for (const p of r.CommonPrefixes ?? []) if (p.Prefix) subpasta?.(p.Prefix);
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
  }
  /** Todas as versões (e marcas de exclusão) dos caminhos pedidos: com versões ligadas, apagar sem isso só esconde. */
  async function versoesDe(caminhos: string[]) {
    const { s3, balde } = cliente();
    const pedidos = new Set(caminhos);
    const achadas: { Key: string; VersionId: string }[] = [];
    const varrer = async (prefixo: string) => {
      let chave: string | undefined, versao: string | undefined;
      do {
        const r = await s3.send(new ListObjectVersionsCommand({ Bucket: balde, Prefix: prefixo, KeyMarker: chave, VersionIdMarker: versao }));
        for (const v of [...(r.Versions ?? []), ...(r.DeleteMarkers ?? [])]) if (v.Key && v.VersionId && pedidos.has(v.Key)) achadas.push({ Key: v.Key, VersionId: v.VersionId });
        chave = r.IsTruncated ? r.NextKeyMarker : undefined;
        versao = r.IsTruncated ? r.NextVersionIdMarker : undefined;
      } while (chave);
    };
    // Muitos arquivos da mesma pasta: uma varredura da pasta sai mais barata do que uma consulta por arquivo.
    const porPasta = new Map<string, string[]>();
    for (const k of pedidos) porPasta.set(pastaDe(k), [...(porPasta.get(pastaDe(k)) ?? []), k]);
    await emParalelo([...porPasta].flatMap(([pasta, itens]) => (itens.length >= 4 ? [pasta] : itens)), 8, varrer);
    return achadas;
  }

  const motor: MotorS3 = {
    async urlDeEnvio(caminho) {
      const { s3, balde } = cliente();
      return getSignedUrl(s3, new PutObjectCommand({ Bucket: balde, Key: caminho }), { expiresIn: VALIDADE_DO_ENVIO_S });
    },
    async urlDeLeitura(caminho, validadeS, o) {
      const { s3, balde } = cliente();
      return getSignedUrl(s3, new GetObjectCommand({
        Bucket: balde, Key: caminho, ResponseCacheControl: 'no-cache', ...(o?.baixarComo ? { ResponseContentDisposition: comoAnexo(o.baixarComo) } : {}),
      }), { expiresIn: validadeS });
    },
    async urlsDeLeitura(caminhos, validadeS) {
      // A assinatura é calculada aqui, sem ida ao serviço.
      return new Map(await Promise.all(caminhos.map(async (k) => [k, (await motor.urlDeLeitura(k, validadeS))!] as [string, string])));
    },
    async listar(pasta) {
      const prefixo = pasta.replace(/\/+$/, '') + '/';
      const itens: Item[] = [];
      await arquivosDa(prefixo,
        (chave, tamanho) => { const nome = chave.slice(prefixo.length); if (nome) itens.push({ nome, tamanho, pasta: false }); },
        (sub) => { const nome = sub.slice(prefixo.length).replace(/\/$/, ''); if (nome) itens.push({ nome, tamanho: 0, pasta: true }); });
      return itens.sort(porNome);
    },
    async info(caminho) {
      const { s3, balde } = cliente();
      try {
        const r = await s3.send(new HeadObjectCommand({ Bucket: balde, Key: caminho }));
        return { tamanho: Number(r.ContentLength) || 0, tipo: r.ContentType ?? '' };
      } catch (e) { if (await naoExiste(e, caminho)) return null; throw e; }
    },
    async baixar(caminho) {
      const { s3, balde } = cliente();
      try {
        const r = await s3.send(new GetObjectCommand({ Bucket: balde, Key: caminho }));
        return r.Body ? await r.Body.transformToByteArray() : null;
      } catch (e) { if (await naoExiste(e, caminho)) return null; throw e; }
    },
    async gravar(caminho, bytes, tipo) {
      const { s3, balde } = cliente();
      await s3.send(new PutObjectCommand({ Bucket: balde, Key: caminho, Body: bytes, ContentType: tipo, CacheControl: 'no-cache' }));
    },
    async copiar(de, para) {
      const { s3, balde } = cliente();
      await s3.send(new CopyObjectCommand({ Bucket: balde, Key: para, CopySource: `${balde}/${de.split('/').map(encodeURIComponent).join('/')}`, MetadataDirective: 'COPY' }));
    },
    async apagar(caminhos) {
      if (!caminhos.length) return;
      const { s3, balde } = cliente();
      const versoes = await versoesDe(caminhos);
      for (let i = 0; i < versoes.length; i += 1000) {
        const r = await s3.send(new DeleteObjectsCommand({ Bucket: balde, Delete: { Objects: versoes.slice(i, i + 1000), Quiet: true } }));
        if (r.Errors?.length) console.warn(`armazenamento: ${r.Errors.length} arquivo(s) não foram apagados (${r.Errors[0].Code}: ${r.Errors[0].Message})`);
      }
      for (const k of caminhos) vistos.delete(k);
    },
    /** Quais dos caminhos estão no S3. Vários da mesma pasta custam uma listagem da pasta, e não uma consulta por arquivo. */
    async presentes(caminhos) {
      const sim = new Set(caminhos.filter(lembrado));
      const porPasta = new Map<string, string[]>();
      for (const k of caminhos) if (!sim.has(k)) porPasta.set(pastaDe(k), [...(porPasta.get(pastaDe(k)) ?? []), k]);
      await emParalelo([...porPasta], 8, async ([pasta, itens]) => {
        if (itens.length < 3) {
          await Promise.all(itens.map(async (k) => { if (await existe(k)) { lembrar(k); sim.add(k); } }));
          return;
        }
        const pedidos = new Set(itens);
        await arquivosDa(pasta, (chave) => { lembrar(chave); if (pedidos.has(chave)) sim.add(chave); });
      });
      return sim;
    },
  };
  return motor;
}

// --- S3 com o Supabase de reserva (a troca) ---
// Grava no S3. Lê do S3 e, se o arquivo ainda não estiver lá, do Supabase. Apaga dos dois.

export function motorComReserva(novo: MotorS3, antigo: Motor): Motor {
  const daReserva = (caminhos: string[]) => { if (caminhos.length) console.warn(`armazenamento: lido da reserva (Supabase), falta copiar: ${caminhos.join(', ')}`); };
  return {
    urlDeEnvio: (caminho, o) => novo.urlDeEnvio(caminho, o),
    async urlDeLeitura(caminho, validadeS, o) {
      if ((await novo.presentes([caminho])).has(caminho)) return novo.urlDeLeitura(caminho, validadeS, o);
      const url = await antigo.urlDeLeitura(caminho, validadeS, o);
      if (url) daReserva([caminho]);
      return url;
    },
    async urlsDeLeitura(caminhos, validadeS) {
      const la = await novo.presentes(caminhos);
      const [novos, antigos] = await Promise.all([
        novo.urlsDeLeitura(caminhos.filter((k) => la.has(k)), validadeS),
        antigo.urlsDeLeitura(caminhos.filter((k) => !la.has(k)), validadeS),
      ]);
      daReserva([...antigos.keys()]);
      return new Map([...antigos, ...novos]);
    },
    async listar(pasta) {
      const [novos, antigos] = await Promise.all([novo.listar(pasta), antigo.listar(pasta)]);
      return [...new Map([...antigos, ...novos].map((i) => [i.nome, i])).values()].sort(porNome);
    },
    info: async (caminho) => (await novo.info(caminho)) ?? antigo.info(caminho),
    baixar: async (caminho) => (await novo.baixar(caminho)) ?? antigo.baixar(caminho),
    gravar: (caminho, bytes, tipo) => novo.gravar(caminho, bytes, tipo),
    async copiar(de, para) {
      if ((await novo.presentes([de])).has(de)) return novo.copiar(de, para);
      // A origem ainda está só no Supabase: a cópia nasce no S3 mesmo assim.
      const [bytes, info] = await Promise.all([antigo.baixar(de), antigo.info(de)]);
      if (!bytes) throw new Error(`Arquivo de origem não encontrado: ${de}`);
      await novo.gravar(para, bytes, info?.tipo || 'application/octet-stream');
    },
    async apagar(caminhos) {
      await Promise.all([novo.apagar(caminhos), antigo.apagar(caminhos)]);
    },
  };
}
