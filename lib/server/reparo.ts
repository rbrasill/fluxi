import 'server-only';
import { repararPartes as reparar, type Parte } from '@/lib/gravacao/reparo';
import { armazenamento } from './armazenamento';
import { TENANT_PADRAO, supabase } from './supabase';

// Conserta no Storage as partes gravadas com o defeito do gravador (ver lib/gravacao/reparo.ts).

async function baixar(caminho: string, ate?: number) {
  const url = await armazenamento.urlDeLeitura(caminho, 600);
  if (!url) throw new Error(`Não foi possível abrir ${caminho} no armazenamento`);
  const r = await fetch(url, ate ? { headers: { range: `bytes=0-${ate - 1}` } } : undefined);
  if (!r.ok) throw new Error(`Storage respondeu ${r.status} ao baixar ${caminho}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Conserta as partes da gravação que começam fora do cabeçalho. Devolve quantas foram consertadas. */
export async function repararPartes(gravacaoId: string) {
  const db = supabase();
  const { data, error } = await db.from('gravacao_segmentos').select('indice, caminho, duracao_ms, mime')
    .eq('tenant_id', TENANT_PADRAO).eq('gravacao_id', gravacaoId).order('indice');
  if (error) throw error;
  return reparar((data ?? []) as Parte[], {
    baixar,
    gravar: async (parte, bytes) => {
      await armazenamento.gravar(parte.caminho, bytes, parte.mime);
      const { error: e2 } = await db.from('gravacao_segmentos').update({ bytes: bytes.length })
        .eq('tenant_id', TENANT_PADRAO).eq('gravacao_id', gravacaoId).eq('indice', parte.indice);
      if (e2) throw e2;
    },
  });
}
