// A demonstração com a câmera (protótipo): o que é um teste, os limites e as contas. Sem banco: cada teste é um arquivo.
import type { Turno } from '@/lib/entrevista/topicos';
import type { Frequencia, Tempo } from '@/lib/pop/tempo';

export { FRASE_DA_FOTO, disseQueVaiRegistrar } from './frase';

export const LIMITES_DA_DEMONSTRACAO = {
  teste_min: 20, // teto de um teste, somando as religadas
  silencio_com_camera_min: 5, // no teste com câmera, ligada ou não: quem mostra trabalha calado
  silencio_sem_camera_min: 2, // como nas entrevistas
  aviso_antes_s: 30, // a Maia pergunta se a pessoa ainda está aí
  avisos_de_tempo_min: [15, 19], // a Maia é avisada de que o tempo está acabando
  fotos: 30,
  lado_px: 1920,
  foto_mb: 5,
  atividade_max: 120,
  espera_da_foto_ms: 1000, // entre o fim do som da frase da Maia e a foto
  frase_repetida_ms: 5000, // a frase dita de novo nesse intervalo não tira outra foto
  despedida_s: 3, // de silêncio depois da despedida da Maia, e a ligação se encerra
  gerando_min: 5, // por quanto tempo um rascunho pedido conta como "gerando"
} as const;
export const PRECO_VOZ_USD_MIN = 0.05;
export const PRECO_VIDEO_USD_MIN = 0.02; // a mais, só com a câmera ligada
/** A Maia se despede com esta frase; o app ouve e encerra. */
export const FRASE_DE_DESPEDIDA = 'obrigada pela conversa';

export type Modo = 'com_camera' | 'sem_camera';
export type Aparelho = 'iPhone' | 'Android' | 'Outro';
export const FINS_DA_LIGACAO = ['encerrada', 'pausa', 'queda', 'silencio', 'teto', 'pagina'] as const;
export type FimDaLigacao = (typeof FINS_DA_LIGACAO)[number];
/** `camera`: os trechos, em segundos da ligação, em que a câmera esteve ligada. */
export type Ligacao = { inicio: string; duracao_s: number; camera: [number, number][]; fim: FimDaLigacao | null };
/** `momento_ms`: na linha do tempo da conversa inteira, a mesma dos turnos. */
export type Foto = { n: number; momento_ms: number; quem: 'pessoa' | 'maia'; largura: number; altura: number };
export type Contagens = { fotos_tiradas: number; fotos_da_maia: number; fotos_que_nao_sairam: number; consultas_recusadas: number; demora_apos_foto_ms: number[] };
export const SEM_CONTAGENS: Contagens = { fotos_tiradas: 0, fotos_da_maia: 0, fotos_que_nao_sairam: 0, consultas_recusadas: 0, demora_apos_foto_ms: [] };

/** `imagem`: só apareceu porque a Maia viu, perguntou e a pessoa confirmou ou completou. */
export type Item = { texto: string; origem: 'dito' | 'imagem' };
export type Passo = Item & { foto: number | null };
export type Rascunho = {
  executor: string;
  tempo: Tempo | null;
  /** A que quantidade o tempo se refere ("10 metros quadrados"); vazio se ninguém disse. */
  tempo_para: string;
  frequencia: Frequencia | null;
  objetivo: string;
  envolvidos: { area: string; cargo: string }[];
  materiais: Item[];
  ferramentas: Item[];
  etapas: { nome: string; passos: Passo[] }[];
  /** `passo`: o número corrido do passo a que o cuidado pertence, ou nulo para o cuidado geral. */
  cuidados: (Item & { passo: number | null })[];
  para_confirmar: string[];
  fotos_sem_passo: number[];
};
export type Anotacoes = {
  pessoa: 'A' | 'B' | 'C' | null;
  conversa_n: 1 | 2 | null;
  pontos_da_lista: number | null;
  surgidos_certos: number | null;
  erros_na_conversa: number | null;
  erros_no_rascunho: number | null;
  passos_certos: number | null;
  passos_errados: number | null;
  passos_faltando: number | null;
  fotos_que_ajudam: number | null;
  minutos_para_publicar: number | null;
  comparacao: 'melhor' | 'igual' | 'pior' | null;
  observacoes: string;
};
export type Teste = {
  id: string; atividade: string; modo: Modo; aparelho: Aparelho; criado_em: string; criado_por: string | null;
  turnos: Turno[]; ligacoes: Ligacao[]; contagens: Contagens;
  /** As fotos aprovadas, registradas para o rascunho. */
  fotos: Foto[];
  rascunho: Rascunho | null; erro: string | null; gerando_desde: string | null;
  /** Quando a conversa foi guardada pela última vez: diz se uma ligação aberta ainda está acontecendo. */
  salvo_em: string | null;
  custo_analise_usd: number; modelo_analise: string | null; anotacoes: Anotacoes | null;
};

export type Situacao = 'sem_rascunho' | 'gerando' | 'com_rascunho' | 'erro';
export const ROTULO_DA_SITUACAO: Record<Situacao, string> = { sem_rascunho: 'Sem rascunho', gerando: 'Gerando', com_rascunho: 'Com rascunho', erro: 'Falhou ao gerar' };
export function situacaoDe(t: Pick<Teste, 'rascunho' | 'erro' | 'gerando_desde'>, agora = Date.now()): Situacao {
  if (t.rascunho) return 'com_rascunho';
  // Um pedido que não voltou (a função caiu, a página fechou) deixa de contar depois de alguns minutos.
  if (t.gerando_desde && agora - Date.parse(t.gerando_desde) < LIMITES_DA_DEMONSTRACAO.gerando_min * 60_000) return 'gerando';
  return t.erro ? 'erro' : 'sem_rascunho';
}

/** Os passos do rascunho, com a numeração corrida do documento e a etapa de cada um. */
export const passosDe = (r: Pick<Rascunho, 'etapas'>) => {
  let numero = 0;
  return r.etapas.flatMap((e) => e.passos.map((p) => ({ ...p, numero: ++numero, etapa: e.nome })));
};

export const usadoS = (t: Pick<Teste, 'ligacoes'>) => t.ligacoes.reduce((s, l) => s + l.duracao_s, 0);
const cameraS = (t: Pick<Teste, 'ligacoes'>) => t.ligacoes.reduce((s, l) => s + l.camera.reduce((x, [de, ate]) => x + Math.max(0, ate - de), 0), 0);
const centavos = (n: number) => Math.round(n * 100) / 100;

/** O que o app conta sozinho de um teste. */
export function resumoDoTeste(t: Teste) {
  const duracao_s = usadoS(t), camera_s = cameraS(t), passos = t.rascunho ? passosDe(t.rascunho) : [];
  const demoras = [...t.contagens.demora_apos_foto_ms].sort((a, b) => a - b);
  const r = t.rascunho;
  const custo_voz_usd = centavos((duracao_s / 60) * PRECO_VOZ_USD_MIN + (camera_s / 60) * PRECO_VIDEO_USD_MIN);
  return {
    duracao_s, camera_s,
    quedas: t.ligacoes.filter((l) => l.fim === 'queda').length,
    religadas: Math.max(0, t.ligacoes.length - 1),
    fotos_tiradas: t.contagens.fotos_tiradas, fotos_da_maia: t.contagens.fotos_da_maia, fotos_que_nao_sairam: t.contagens.fotos_que_nao_sairam,
    fotos_aprovadas: t.fotos.length, consultas_recusadas: t.contagens.consultas_recusadas,
    passos: passos.length, passos_com_foto: passos.filter((p) => p.foto !== null).length,
    surgiram_da_imagem: r ? [...r.materiais, ...r.ferramentas, ...passos, ...r.cuidados].filter((i) => i.origem === 'imagem').length : 0,
    demora_apos_foto_ms: demoras.length ? demoras[Math.floor((demoras.length - 1) / 2)] : null,
    custo_voz_usd, custo_total_usd: centavos(custo_voz_usd + t.custo_analise_usd),
  };
}
export type Resumo = ReturnType<typeof resumoDoTeste>;
export type TesteNaLista = Pick<Teste, 'id' | 'atividade' | 'modo' | 'aparelho' | 'criado_em' | 'anotacoes'> & { situacao: Situacao; resumo: Resumo };

export const aparelhoDe = (userAgent: string): Aparelho => (/iPhone|iPad|iPod/.test(userAgent) ? 'iPhone' : /Android/.test(userAgent) ? 'Android' : 'Outro');
/** Quanto silêncio encerra a ligação. No teste com câmera vale mesmo com ela desligada: a pessoa pode ter ido buscar o material. */
export const limiteDeSilencioS = (modo: Modo) => (modo === 'com_camera' ? LIMITES_DA_DEMONSTRACAO.silencio_com_camera_min : LIMITES_DA_DEMONSTRACAO.silencio_sem_camera_min) * 60;
/** Quanto esperar para tirar a foto: o texto da frase chega antes de o som dela acabar. */
export const esperaDaFotoMs = (agoraMs: number, fimDoSomMs?: number) => Math.min(3000, Math.max(0, (fimDoSomMs ?? agoraMs) - agoraMs) + LIMITES_DA_DEMONSTRACAO.espera_da_foto_ms);
/** A mesma atividade, escrita de jeitos parecidos, fica no mesmo grupo. */
export const chaveDaAtividade = (atividade: string) => atividade.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const relogio = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
