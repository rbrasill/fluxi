import 'server-only';
import { S3Client } from '@aws-sdk/client-s3';
import { motorComReserva, motorS3, motorSupabase, type Motor } from './armazenamento-motores';
import { ErroApi } from './http';
import { supabase } from './supabase';

// Onde ficam os arquivos (gravações, prints, áudios e anexos). Todo o servidor fala com o armazenamento por aqui;
// o navegador só recebe endereços assinados, que valem por pouco tempo e para um arquivo. O caminho do arquivo é o
// mesmo nos dois serviços, então o banco não muda na troca. Ver docs/migracao-storage.md.
//
// A variável ARMAZENAMENTO escolhe o modo:
//   supabase         tudo no Supabase Storage (o padrão)
//   s3-com-reserva   grava no S3 (Backblaze B2); lê do S3 e, se o arquivo não estiver lá, do Supabase (a troca)
//   s3               tudo no S3

/** O limite por arquivo (o mesmo do balde do Supabase). */
export const LIMITE_POR_ARQUIVO = 50 * 1024 * 1024;

let clienteS3: { s3: S3Client; balde: string } | null = null;
function s3() {
  if (clienteS3) return clienteS3;
  const E = process.env;
  if (!E.S3_ENDPOINT || !E.S3_REGION || !E.S3_BUCKET_PRIVATE || !E.S3_ACCESS_KEY || !E.S3_SECRET_KEY) {
    throw new Error('Configure S3_ENDPOINT, S3_REGION, S3_BUCKET_PRIVATE, S3_ACCESS_KEY e S3_SECRET_KEY.');
  }
  clienteS3 = {
    balde: E.S3_BUCKET_PRIVATE,
    s3: new S3Client({
      endpoint: E.S3_ENDPOINT, region: E.S3_REGION, credentials: { accessKeyId: E.S3_ACCESS_KEY, secretAccessKey: E.S3_SECRET_KEY },
      // O Backblaze não aceita os checksums extras que o SDK passou a mandar por padrão.
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    }),
  };
  return clienteS3;
}

export type Modo = 'supabase' | 's3-com-reserva' | 's3';
export function modo(): Modo {
  const m = (process.env.ARMAZENAMENTO || 'supabase').trim();
  if (m !== 'supabase' && m !== 's3-com-reserva' && m !== 's3') throw new Error(`ARMAZENAMENTO inválido: "${m}". Use supabase, s3-com-reserva ou s3.`);
  return m;
}

const doSupabase = motorSupabase(supabase);
const doS3 = motorS3(s3);
const MOTORES: Record<Modo, Motor> = { supabase: doSupabase, 's3-com-reserva': motorComReserva(doS3, doSupabase), s3: doS3 };

export const armazenamento: Motor = {
  urlDeEnvio: (caminho, o) => MOTORES[modo()].urlDeEnvio(caminho, o),
  urlDeLeitura: (caminho, validadeS, o) => MOTORES[modo()].urlDeLeitura(caminho, validadeS, o),
  urlsDeLeitura: (caminhos, validadeS) => MOTORES[modo()].urlsDeLeitura([...new Set(caminhos)], validadeS),
  listar: (pasta) => MOTORES[modo()].listar(pasta),
  info: (caminho) => MOTORES[modo()].info(caminho),
  baixar: (caminho) => MOTORES[modo()].baixar(caminho),
  gravar: (caminho, bytes, tipo) => MOTORES[modo()].gravar(caminho, bytes, tipo),
  copiar: (de, para) => MOTORES[modo()].copiar(de, para),
  apagar: async (caminhos) => { if (caminhos.length) await MOTORES[modo()].apagar([...new Set(caminhos)]); },
};

/**
 * Confere o tamanho do arquivo que o navegador acabou de enviar e apaga o que passar do limite. No Supabase, o
 * próprio balde recusa o envio grande; o endereço de envio do S3 não tem limite, então a conferência é aqui.
 */
export async function conferirTamanho(caminho: string) {
  if (modo() === 'supabase') return;
  const info = await armazenamento.info(caminho);
  if (!info) throw new ErroApi(400, 'O arquivo não chegou ao armazenamento. Envie de novo.');
  if (info.tamanho > LIMITE_POR_ARQUIVO) {
    await armazenamento.apagar([caminho]);
    throw new ErroApi(413, 'O arquivo passa do limite de 50 MB.');
  }
}
