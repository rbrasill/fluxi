import 'server-only';
import { armazenamento, conferirTamanho } from './armazenamento';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';
import { custoDaTranscricao, registrarUso } from './custos';

// Decisão 4: AssemblyAI. Configuração pensada para custo baixo (ver docs/decisoes.md, decisão 16):
// - Universal-3.5 Pro (US$ 0,21/h), com Universal-2 como reserva automática;
// - só identificação de falantes (+US$ 0,02/h); sem keyterms, PII ou outros extras pagos;
// - idioma fixo (pt), sem detecção automática;
// - cada áudio é transcrito uma vez (o texto fica salvo no INCFlow) e o original é apagado no AssemblyAI.
const API = 'https://api.assemblyai.com/v2';
export const CONFIG_TRANSCRICAO = {
  speech_models: ['universal-3-5-pro', 'universal-2'],
  language_code: 'pt',
  speaker_labels: true,
  punctuate: true,
  format_text: true,
} as const;

function chave() {
  const k = process.env.ASSEMBLYAI_API_KEY;
  if (!k) throw new ErroApi(503, 'A transcrição ainda não está configurada (falta ASSEMBLYAI_API_KEY).');
  return k;
}

async function chamar<T>(caminho: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${caminho}`, { ...init, headers: { authorization: chave(), 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(502, `AssemblyAI: ${j.error || r.status}`);
  return j as T;
}

export type Fala = { falante: string; inicio_ms: number; fim_ms: number; texto: string };

/** Envia um arquivo do Storage (link temporário) para transcrever. */
export async function iniciarDoStorage(caminho: string) {
  const url = await armazenamento.urlDeLeitura(caminho, 60 * 60 * 6);
  if (!url) throw new ErroApi(404, 'O áudio não foi encontrado no armazenamento.');
  const j = await chamar<{ id: string }>('/transcript', { method: 'POST', body: JSON.stringify({ audio_url: url, ...CONFIG_TRANSCRICAO }) });
  return j.id;
}

type Resposta = {
  status: 'queued' | 'processing' | 'completed' | 'error';
  error?: string;
  text?: string;
  audio_duration?: number;
  audio_url?: string;
  utterances?: { speaker: string; start: number; end: number; text: string }[];
};

/** Consulta; quando pronta, devolve as falas com o tempo deslocado para a gravação inteira. */
export async function consultarFalas(id: string, deslocamentoMs = 0) {
  if (!/^[\w-]+$/.test(id)) throw new ErroApi(400, 'id inválido');
  const j = await chamar<Resposta>(`/transcript/${id}`);
  if (j.status === 'error') return { status: 'erro' as const, erro: j.error ?? 'erro desconhecido', audio: j.audio_url ?? null };
  if (j.status !== 'completed') return { status: 'processando' as const };
  // Transcrição já apagada no AssemblyAI (consultada de novo depois de pronta): o texto não existe mais.
  if (/^deleted by user\.?$/i.test(j.text?.trim() ?? '')) return { status: 'erro' as const, erro: 'a transcrição já foi usada e apagada; envie o áudio de novo' };
  const falas: Fala[] = (j.utterances ?? []).map((u) => ({
    falante: u.speaker,
    inicio_ms: u.start + deslocamentoMs,
    fim_ms: u.end + deslocamentoMs,
    texto: u.text,
  }));
  if (!falas.length && j.text) falas.push({ falante: 'A', inicio_ms: deslocamentoMs, fim_ms: deslocamentoMs, texto: j.text });
  return { status: 'pronta' as const, falas, duracaoSeg: j.audio_duration ?? 0, audio: j.audio_url ?? null };
}

/** Apaga a transcrição no AssemblyAI (LGPD): o texto já está salvo no INCFlow. */
export async function excluirRemota(id: string) {
  await chamar(`/transcript/${id}`, { method: 'DELETE' }).catch(() => {});
}

// --- Fluxo antigo (áudio avulso enviado no "Novo fluxograma") ---

export async function urlDeUpload(nomeArquivo: string) {
  const limpo = nomeArquivo.normalize('NFD').replace(/[^\w.-]+/g, '_').slice(-80);
  const caminho = `tenants/${TENANT_PADRAO}/audios/${crypto.randomUUID()}-${limpo}`;
  return { caminho, url: await armazenamento.urlDeEnvio(caminho) };
}

export async function iniciar(caminho: string) {
  // Só o que foi enviado para transcrever: o mesmo balde guarda as conversas com a Maia, as gravações e os anexos.
  if (!caminho.startsWith(`tenants/${TENANT_PADRAO}/audios/`) || caminho.includes('..')) throw new ErroApi(403, 'Arquivo inválido');
  await conferirTamanho(caminho);
  return { id: await iniciarDoStorage(caminho) };
}

/** Fluxo do áudio avulso: devolve `processando`, `erro` ou `pronta` com o texto (o mesmo status do processamento da gravação). */
export async function consultar(id: string, processoId?: string | null) {
  const r = await consultarFalas(id);
  if (r.status === 'processando') return r;
  // Terminou (pronta ou com erro): o áudio avulso não fica guardado. Só apaga o que está na pasta dos áudios avulsos.
  await apagarAudioAvulso(r.audio ?? null);
  if (r.status !== 'pronta') return { status: r.status, erro: r.erro };
  void excluirRemota(id);
  // O custo entra no painel de custos da Maia (decisão 257); o id da transcrição impede de gravar duas vezes.
  await registrarUso({ recurso: 'transcricao', processo_id: processoId, provedor: 'AssemblyAI', modelo: CONFIG_TRANSCRICAO.speech_models[0], custo_usd: custoDaTranscricao(r.duracaoSeg), segundos: r.duracaoSeg, origem_id: id });
  return { status: 'pronta' as const, texto: formatarFalas(r.falas), duracaoSeg: r.duracaoSeg };
}

/** O caminho do arquivo vem do endereço que a AssemblyAI baixou (assinado por nós, do Supabase ou do Backblaze). */
async function apagarAudioAvulso(url: string | null) {
  if (!url) return;
  let caminho = '';
  try { caminho = decodeURIComponent(new URL(url).pathname); } catch { return; }
  const m = new RegExp(`(tenants/${TENANT_PADRAO}/audios/[^/]+)$`).exec(caminho);
  if (m && !m[1].includes('..')) await armazenamento.apagar([m[1]]).catch((e) => console.warn('áudio avulso não foi apagado:', e));
}

export function formatarFalas(falas: Fala[], comTempo = false) {
  const mmss = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
  return falas.map((f) => `${comTempo ? `[${mmss(f.inicio_ms)}] ` : ''}Falante ${f.falante}: ${f.texto}`).join('\n');
}
