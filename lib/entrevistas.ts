// Cliente da API da entrevista por voz com a Maia (decisões 39, 41 e 53).
import type { Complemento, Etapa, Finalidade, Metricas, ResultadoEntrevista, Ritmo, StatusEntrevista, Turno } from './entrevista/topicos';
import { ErroCliente } from './fluxogramas';

export type Entrevista = {
  finalidade: Finalidade; // mapeamento de processo ou regras de negócio (decisão 89)
  id: string; processo_id: string | null; tema: string; contexto: string; motor: string; status: StatusEntrevista;
  turnos: Turno[]; sessoes: string[]; metricas: Metricas;
  resultado: ResultadoEntrevista | null; erro: string | null; audios: string[]; /** De que sessão de voz é cada gravação (null: não dá para saber). */ audios_sessoes?: (number | null)[]; frase_final: string; frase_pausa: string;
  entrevistado_id: string | null; entrevistado: string | null;
  convidador: string | null; convidado_em: string | null; nota_convite: string; convite_enviado_em: string | null; iniciada_em: string | null;
  complemento: Complemento | null;
  /** A pessoa está na ligação com a Maia agora (decisão 69). */
  em_ligacao: boolean;
  /** Durante a ligação, quem não é a pessoa entrevistada recebe a entrevista sem as falas, os áudios e o resultado
   *  (também quem não é gestor nem administrador, quando a entrevista está arquivada). */
  conteudo_oculto: boolean;
  /** Arquivada (decisão 72): fora do fluxo do processo, guardada em Arquivadas; quando e por quem. */
  arquivado_em: string | null; arquivador: string | null;
  processo: { id: string; nome: string; area: { id: string; nome: string; organizacao: { id: string; nome: string } | null } | null } | null;
  criado_em: string; encerrado_em: string | null; atualizado_em: string;
};
export type EntrevistaResumo = {
  finalidade: Finalidade;
  id: string; tema: string; status: StatusEntrevista; entrevistado_id: string | null; entrevistado: string | null;
  processo: { id: string; nome: string; area: { id: string; nome: string } | null } | null;
  convidado_por: string | null; convidado_em: string | null; convite_enviado_em: string | null; iniciada_em: string | null; criado_em: string; encerrado_em: string | null;
  complemento_pendencias: number | null; em_ligacao: boolean; arquivado_em: string | null; arquivado_por: string | null;
  falas: number; duracao_s: number; custo_analise_usd: number; custo_consultas_usd: number;
};
/** Uma entrevista na página do processo. */
export type EntrevistaDoProcesso = {
  finalidade: Finalidade; regras_sugeridas: number | null; // na entrevista de regras concluída: quantas regras a Maia sugeriu
  id: string; status: StatusEntrevista; entrevistado_id: string | null; entrevistado: string | null; entrevistado_area: string | null; convidado_por: string | null;
  convidado_em: string | null; convite_enviado_em: string | null; iniciada_em: string | null; criado_em: string; encerrado_em: string | null;
  complemento_pendencias: number | null; em_ligacao: boolean; arquivado_em: string | null; arquivado_por: string | null;
  falas: number; duracao_s: number; tem_resultado: boolean; pendencias: number; etapas_a_confirmar: number;
  etapas: number; regras_para_revisar: number | null; // o total de etapas da ficha e as regras desta conversa ainda para revisar (decisão 282)
};
export type ResultadoConvite = { criadas: { id: string; pessoa: string; email_enviado: boolean }[]; repetidas: string[]; carteiro_configurado: boolean };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

export const listarEntrevistas = () => api<EntrevistaResumo[]>('/api/entrevistas');
export const obterEntrevista = (id: string) => api<Entrevista>(`/api/entrevistas/${id}`);
/** Só a situação da entrevista (leve): para a tela perceber quando a ligação começa ou termina (decisão 69). */
export const consultarSituacao = (id: string) => api<{ status: StatusEntrevista; em_ligacao: boolean }>(`/api/entrevistas/${id}/situacao`);
/** Cancela um convite que não começou ou exclui definitivamente uma entrevista arquivada (decisão 72). */
export const excluirEntrevista = (id: string) => api(`/api/entrevistas/${id}`, { method: 'DELETE' });
/** Arquiva a entrevista: sai do fluxo do processo e fica guardada em Arquivadas (gestores e administradores). */
export const arquivarEntrevista = (id: string) => api<{ ok: true }>(`/api/entrevistas/${id}/arquivar`, { method: 'POST' });
/** Devolve a entrevista arquivada à lista de ativas do processo. */
export const restaurarEntrevista = (id: string) => api<{ ok: true }>(`/api/entrevistas/${id}/restaurar`, { method: 'POST' });
/** As entrevistas de um processo. */
export const listarEntrevistasDoProcesso = (processoId: string) => api<EntrevistaDoProcesso[]>(`/api/processos/${processoId}/entrevistas`);
/** Convida uma pessoa para uma entrevista sobre o processo (gestores e administradores; uma por convite, decisão 289). */
export const convidarParaEntrevista = (processoId: string, dados: { pessoas: [string]; ritmo?: Ritmo; nota?: string; finalidade?: Finalidade; /** Perguntas extras marcadas (decisões 218 e 288), da lista da finalidade. */ perguntas?: string[] }) =>
  api<ResultadoConvite>(`/api/processos/${processoId}/entrevistas`, { method: 'POST', body: JSON.stringify(dados) });
/** Entrevista imediata (decisão 74): abre na hora a entrevista de quem está logado sobre o processo, sem convite (só quem pode). */
export const iniciarEntrevistaAgora = (processoId: string, finalidade: Finalidade = 'processo') =>
  api<{ id: string; nova: boolean }>(`/api/processos/${processoId}/entrevistas/iniciar`, { method: 'POST', body: JSON.stringify({ finalidade }) });
/** Manda o e-mail do convite de novo. */
export const reenviarConvite = (id: string) => api<{ ok: true }>(`/api/entrevistas/${id}/convite`, { method: 'POST' });
/** Aquece no servidor a rota que abre a sessão (sem custo: não chama a OpenAI). */
export const aquecerSessaoDeVoz = (id: string) => { void fetch(`/api/entrevistas/${id}/sessao`).catch(() => {}); };
/** Abre a sessão de voz no GPT-Live: manda a oferta WebRTC e recebe a resposta. */
export const abrirSessaoDeVoz = (id: string, sdp: string, ritmo?: Ritmo) => api<{ sdp: string; continuando: boolean; openai_ms?: number; complemento?: boolean; supervisao?: boolean; acompanhamento?: boolean; ritmo?: Ritmo | null }>(`/api/entrevistas/${id}/sessao`, { method: 'POST', body: JSON.stringify({ sdp, ritmo }) });
/** Guarda a conversa transcrita e as métricas (durante a sessão e no fim). */
export const salvarConversa = (id: string, dados: { turnos: Turno[]; metricas?: Metricas; em_ligacao?: boolean }) =>
  api<{ ok: true }>(`/api/entrevistas/${id}/conversa`, { method: 'PUT', body: JSON.stringify(dados), keepalive: JSON.stringify(dados).length < 60_000 });
/** O pulso da ligação (decisão 69): avisa que a conversa com a Maia continua (ou, com `false`, que a página fechou). */
export const pulsoDaLigacao = (id: string, ligada = true) =>
  api<{ ok: boolean }>(`/api/entrevistas/${id}/pulso`, { method: ligada ? 'POST' : 'DELETE', keepalive: true });
/** Uma consulta da Maia no meio da conversa: manda o fim da conversa, recebe o que ela foi verificar e a resposta. */
export const consultarDuranteEntrevista = (id: string, turnos: Turno[]) =>
  api<{ pergunta: string; resposta: string; modelo: string; demora_ms: number; custo_usd: number }>(`/api/entrevistas/${id}/consulta`, { method: 'POST', body: JSON.stringify({ turnos }), signal: AbortSignal.timeout(15_000) });
/** A conferência das anotações antes do resumo final (decisão 168): manda a conversa inteira, recebe o que falta perguntar. */
export const supervisionarEntrevista = (id: string, turnos: Turno[]) =>
  api<{ lacunas: { assunto: string; pergunta: string; motivo: string }[]; modelo: string; demora_ms: number; custo_usd: number }>(`/api/entrevistas/${id}/supervisao`, { method: 'POST', body: JSON.stringify({ turnos }), signal: AbortSignal.timeout(32_000) });
/** O supervisor silencioso (decisão 245): no meio da conversa, manda o que já foi dito e recebe até duas perguntas (quase sempre nenhuma). */
export const acompanharEntrevista = (id: string, turnos: Turno[], extra: { ja_sugeridas: string[]; na_fila: string[]; depois_da_conferencia: boolean }) =>
  api<{ perguntas: { pergunta: string; motivo: string }[]; modelo: string; demora_ms: number; custo_usd: number }>(`/api/entrevistas/${id}/supervisao`, { method: 'POST', body: JSON.stringify({ turnos, modo: 'durante', ...extra }), signal: AbortSignal.timeout(16_000) });
/** Volta à ligação para responder pontos em aberto (decisão 56): a pessoa entrevistada escolhe; gestores marcam para ela. */
export const retomarEntrevista = (id: string, pendencias: string[]) => api<{ ok: true; pendencias: number }>(`/api/entrevistas/${id}/retomar`, { method: 'POST', body: JSON.stringify({ pendencias }) });
/** Desiste do complemento antes de a conversa continuar. */
export const desistirComplemento = (id: string) => api<{ ok: true }>(`/api/entrevistas/${id}/retomar`, { method: 'DELETE' });
/** Encerra e gera o resultado (demora: a conversa inteira é analisada). */
/** Corrige uma etapa da ficha (decisão 165); devolve o resultado como ficou. */
export const corrigirEtapaDaFicha = (id: string, indice: number, nome_atual: string, etapa: Omit<Etapa, 'corrigida'>) =>
  api<{ resultado: ResultadoEntrevista }>(`/api/entrevistas/${id}/etapas`, { method: 'PATCH', body: JSON.stringify({ indice, nome_atual, etapa }) });
/** Uma etapa que faltou na conversa (decisão 279): a posição, quantas etapas a tela mostrava e o conteúdo. */
export type InclusaoDeEtapa = { depois_de: number; total: number; etapa: { nome: string; descricao: string; excecoes: string[] } };
/** A Maia confere a etapa antes de incluir: avisos para a pessoa decidir. `conferida` falso: a Maia não respondeu. */
export const conferirEtapaDaFicha = (id: string, dados: InclusaoDeEtapa) =>
  api<{ conferida: boolean; avisos: string[] }>(`/api/entrevistas/${id}/etapas/conferir`, { method: 'POST', body: JSON.stringify(dados) });
export const incluirEtapaNaFicha = (id: string, dados: InclusaoDeEtapa) =>
  api<{ resultado: ResultadoEntrevista; tem_fluxograma: boolean; processo_id: string | null }>(`/api/entrevistas/${id}/etapas`, { method: 'PUT', body: JSON.stringify(dados) });
/** Reescreve uma dúvida que ficou em aberto ou, sem `texto`, descarta (decisão 205). */
export const alterarDuvidaDaEntrevista = (id: string, indice: number, texto_atual: string, texto?: string) =>
  api<{ resultado: ResultadoEntrevista }>(`/api/entrevistas/${id}/duvidas`, { method: 'PATCH', body: JSON.stringify({ indice, texto_atual, ...(texto === undefined ? {} : { texto }) }) });
/** Confirma uma etapa da ficha, ou todas as que faltam (decisão 166); devolve o resultado como ficou. */
export const confirmarEtapasDaFicha = (id: string, qual: { indice: number; nome_atual: string } | { todas: true; total: number }) =>
  api<{ resultado: ResultadoEntrevista }>(`/api/entrevistas/${id}/etapas`, { method: 'POST', body: JSON.stringify(qual) });
export const encerrarEntrevista = (id: string) => api<{ status: StatusEntrevista }>(`/api/entrevistas/${id}/encerrar`, { method: 'POST' });

/** Envia o áudio gravado da conversa ao Storage e registra na entrevista. */
export async function enviarAudioDaEntrevista(id: string, blob: Blob, chave?: string) {
  const up = await api<{ caminho: string; url: string }>(`/api/entrevistas/${id}/audio`, { method: 'POST', body: JSON.stringify({ chave }) });
  const r = await fetch(up.url, { method: 'PUT', body: blob, headers: { 'content-type': blob.type || 'audio/webm' } });
  if (!r.ok) throw new Error(`Não foi possível enviar o áudio (${r.status}).`);
  await api(`/api/entrevistas/${id}`, { method: 'PATCH', body: JSON.stringify({ audio_caminho: up.caminho }) });
  // A gravação inteira está guardada: os pedaços enviados durante a ligação não são mais necessários (decisão 173).
  if (chave) await api(`/api/entrevistas/${id}/audio/partes?chave=${chave}`, { method: 'DELETE' }).catch(() => {});
}
/** URLs para enviar os próximos pedaços da gravação durante a ligação (decisão 173). */
export const urlsDasPartesDoAudio = (id: string, chave: string, de: number, quantas: number) =>
  api<{ urls: { n: number; url: string }[] }>(`/api/entrevistas/${id}/audio/partes`, { method: 'POST', body: JSON.stringify({ chave, de, quantas }) });

/** A confirmação antes de cancelar um convite ou excluir definitivamente uma entrevista arquivada (decisões 54 e 72). */
export function confirmacaoDeExclusao(e: { status: StatusEntrevista; falas: number; entrevistado: string | null; convidado_em?: string | null }) {
  const quem = e.entrevistado ?? 'esta pessoa';
  // Aberta sem convite (decisão 74) e ainda não começada: não há convite para cancelar, só a entrevista vazia.
  if (e.status === 'convidada' && e.convidado_em === null) return { titulo: `Cancelar a entrevista de ${quem}?`, mensagem: 'Ela foi aberta sem convite e ainda não começou: nada é perdido. Dá para abrir outra depois.', acao: 'Cancelar entrevista', perigo: true };
  if (e.status === 'convidada') return { titulo: `Cancelar o convite de ${quem}?`, mensagem: 'A pessoa não vai mais conseguir abrir esta entrevista. Dá para convidar de novo depois.', acao: 'Cancelar convite', perigo: true };
  return { titulo: `Excluir definitivamente a entrevista de ${quem}?`, mensagem: 'A conversa, o áudio e o resultado são apagados de vez. Não dá para desfazer.', acao: 'Excluir definitivamente', perigo: true };
}

/** A confirmação antes de arquivar uma entrevista (decisão 72). */
export function confirmacaoDeArquivamento(e: { status: StatusEntrevista; entrevistado: string | null }) {
  const quem = e.entrevistado ?? 'esta pessoa';
  return {
    titulo: `Arquivar a entrevista de ${quem}?`,
    mensagem: `A entrevista sai da lista do processo, deixa de entrar no fluxograma e não pode ser continuada${e.status === 'em_andamento' ? ' (ela está pausada)' : ''}. Nada é apagado: a conversa, o áudio e o resultado ficam guardados em Arquivadas, e dá para restaurar depois.`,
    acao: 'Arquivar',
  };
}

// O aviso que uma tela deixa para a seção de entrevistas do processo mostrar na volta (decisão 72): "arquivada", "excluída".
export type AvisoDeEntrevistas = { texto: string; aba?: 'arquivadas' };
const chaveAviso = (processoId: string) => `incflow:aviso-entrevistas:${processoId}`;
export function deixarAvisoDeEntrevistas(processoId: string, aviso: AvisoDeEntrevistas) {
  try { sessionStorage.setItem(chaveAviso(processoId), JSON.stringify(aviso)); } catch { /* sem armazenamento: só não aparece o aviso */ }
}
export function pegarAvisoDeEntrevistas(processoId: string): AvisoDeEntrevistas | null {
  try {
    const v = sessionStorage.getItem(chaveAviso(processoId));
    if (!v) return null;
    sessionStorage.removeItem(chaveAviso(processoId));
    return JSON.parse(v) as AvisoDeEntrevistas;
  } catch { return null; }
}

const dataHora = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };

/** Quando foi a entrevista, com data e hora (decisão 60): a conversa, se já começou; senão, o convite. */
export function quandoFoiAEntrevista(e: { status: StatusEntrevista; falas: number; convidado_por?: string | null; convidado_em: string | null; iniciada_em: string | null; criado_em: string }) {
  const comecou = e.status !== 'convidada' && (!!e.iniciada_em || e.falas > 0 || !e.convidado_em);
  if (comecou) return `Conversa em ${dataHora(e.iniciada_em ?? e.criado_em)}`;
  if (!e.convidado_em) return `Aberta sem convite em ${dataHora(e.criado_em)} · ainda não começou`;
  return `Convite de ${dataHora(e.convidado_em ?? e.criado_em)}${e.convidado_por ? `, por ${e.convidado_por}` : ''} · ainda não começou`;
}

/**
 * O rótulo da situação como a tela mostra. "Em andamento" é só enquanto a pessoa está na ligação com a Maia
 * (decisão 69); fora da ligação, a entrevista aberta está pausada (ou esperando o complemento). Um convite sem
 * e-mail fica avisado.
 */
export function situacaoDaEntrevista(e: { status: StatusEntrevista; falas: number; em_ligacao?: boolean; arquivado_em?: string | null; convidado_em?: string | null; convite_enviado_em?: string | null; complemento_pendencias?: number | null }) {
  if (e.arquivado_em) return 'Arquivada';
  if (e.status === 'convidada' && e.convidado_em === null) return 'Ainda não começou'; // aberta sem convite (decisão 74)
  if (e.status === 'convidada') return e.convite_enviado_em ? 'Convite enviado' : 'Convite sem e-mail';
  if (e.status === 'em_andamento' && e.em_ligacao) return 'Em andamento';
  if (e.status === 'em_andamento' && e.complemento_pendencias) return `Completar: ${e.complemento_pendencias} ${e.complemento_pendencias === 1 ? 'ponto' : 'pontos'}`;
  if (e.status === 'em_andamento') return 'Pausada';
  if (e.status === 'processando') return 'Gerando o resultado';
  if (e.status === 'concluida') return 'Concluída';
  return 'Erro ao gerar o resultado';
}
