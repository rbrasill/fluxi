// As regras da ligação e do que vem depois dela, sem navegador: o motor e as telas só as aplicam.
import { FRASE_DE_DESPEDIDA, LIMITES_DA_DEMONSTRACAO, situacaoDe, usadoS, type Aparelho, type FimDaLigacao, type Ligacao, type Teste } from './tipos';

const simples = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** A Maia se despediu? A ligação se encerra alguns segundos depois, se a pessoa não falar. */
export const disseADespedida = (fala: string) => simples(fala).includes(simples(FRASE_DE_DESPEDIDA));

/**
 * O silêncio: 30 segundos antes do limite, a Maia pergunta em voz alta se a pessoa ainda está aí (quem trabalha com as mãos
 * não olha para a tela). Se ninguém responder em 40 segundos, a ligação se encerra. Quem zera `perguntouHaS` é a fala da pessoa.
 */
export function oQueFazerNoSilencio(p: { semFalaS: number; limiteS: number; perguntouHaS: number | null }): 'nada' | 'perguntar' | 'encerrar' {
  if (p.perguntouHaS !== null) return p.perguntouHaS >= 40 ? 'encerrar' : 'nada';
  return p.semFalaS >= p.limiteS - LIMITES_DA_DEMONSTRACAO.aviso_antes_s ? 'perguntar' : 'nada';
}

/** O aviso de tempo que a Maia ainda não recebeu: o último marco (em minutos) já alcançado. */
export function avisoDeTempo(usadoS: number, jaDados: number[]): number | null {
  const alcancados = LIMITES_DA_DEMONSTRACAO.avisos_de_tempo_min.filter((m) => usadoS >= m * 60);
  const ultimo = alcancados.at(-1);
  return ultimo !== undefined && !jaDados.includes(ultimo) ? ultimo : null;
}
export const TEXTO_DO_AVISO_DE_TEMPO: Record<number, string> = {
  15: 'Faltam cerca de 5 minutos de conversa. Confira se você já sabe o cargo de quem executa, quanto tempo a atividade leva e com que frequência acontece, e pergunte o que ainda falta do passo a passo.',
  19: 'Falta 1 minuto de conversa. Diga em duas frases o que você entendeu e despeça-se agora.',
};

export const restaS = (t: Pick<Teste, 'ligacoes'>) => Math.max(0, LIMITES_DA_DEMONSTRACAO.teste_min * 60 - usadoS(t));
/** A conversa só liga no telefone, com tempo sobrando e antes do rascunho. */
export const podeLigar = (t: Pick<Teste, 'ligacoes' | 'rascunho'>, aparelho: Aparelho) => aparelho !== 'Outro' && !t.rascunho && restaS(t) > 0;

/**
 * Depois da despedida da Maia, uma resposta curta ("obrigado, tchau") é só educação: a ligação se encerra do mesmo jeito.
 * Quem ainda tem o que contar fala mais do que isso, e a conversa continua.
 */
export const ehCortesia = (fala: string) => simples(fala).split(' ').filter(Boolean).length <= 4;

/** A ligação ainda está acontecendo em algum aparelho: está aberta e foi guardada há menos de um minuto. */
export const emAndamento = (t: Pick<Teste, 'ligacoes' | 'salvo_em'>, agora = Date.now()) =>
  !!t.ligacoes.length && t.ligacoes.at(-1)!.fim === null && !!t.salvo_em && agora - Date.parse(t.salvo_em) < 60_000;

export type ProximaAcao = 'nada' | 'escolher_fotos' | 'gerar' | 'gerar_com_as_que_chegaram' | 'fotos_em_outro_aparelho';
/** O passo seguinte de um teste sem rascunho. `fotosNoTelefone`: quantas fotos tiradas ainda estão guardadas neste navegador. */
export function proximaAcao(t: Pick<Teste, 'turnos' | 'modo' | 'fotos' | 'contagens'>, fotosNoTelefone: number): ProximaAcao {
  if (!t.turnos.some((x) => x.quem === 'pessoa')) return 'nada';
  if (t.modo === 'com_camera' && fotosNoTelefone > 0) return 'escolher_fotos';
  // As fotos foram escolhidas e registradas, mas este navegador não as tem mais: segue com as que chegaram.
  if (t.fotos.length) return 'gerar_com_as_que_chegaram';
  // Fotos foram tiradas e não estão aqui: estão no telefone da conversa. Gerar daqui deixaria todas de fora.
  return t.modo === 'com_camera' && t.contagens.fotos_tiradas > 0 ? 'fotos_em_outro_aparelho' : 'gerar';
}

/**
 * A conversa só cresce: as ligações guardadas continuam lá, e a última não encolhe. Vale no servidor (um salvamento antigo
 * que chega atrasado não passa por cima do que está guardado) e no telefone (a conversa que ficou nele ainda serve?).
 */
export function continuaDe(guardadas: Pick<Ligacao, 'inicio' | 'duracao_s'>[], novas: Pick<Ligacao, 'inicio' | 'duracao_s'>[]): boolean {
  const ultima = guardadas.length - 1;
  return novas.length >= guardadas.length && guardadas.every((l, i) => novas[i].inicio === l.inicio && (i < ultima || novas[i].duracao_s >= l.duracao_s));
}

type Conversa = Pick<Teste, 'turnos' | 'ligacoes' | 'contagens'>;
/** A conversa que ficou só no telefone (a rede caiu na hora de guardar) ainda vale se continua a do servidor e tem mais do que ela. */
export function conversaPendente<C extends Conversa>(servidor: Pick<Teste, 'turnos' | 'ligacoes'> & { rascunho?: unknown }, local: C | null): C | null {
  if (!local || servidor.rascunho || !continuaDe(servidor.ligacoes, local.ligacoes)) return null;
  const a = servidor.ligacoes.at(-1), b = local.ligacoes.at(-1);
  const temMais = local.ligacoes.length > servidor.ligacoes.length || local.turnos.length > servidor.turnos.length || (!!a && !!b && (b.duracao_s > a.duracao_s || b.fim !== a.fim));
  return temMais ? local : null;
}

export type BotaoDaPausa = 'voltar' | 'escolher_fotos' | 'gerar' | 'gerar_com_as_que_chegaram' | 'gerar_sem_as_fotos';
export type Pausa = {
  /** O botão em destaque, e os outros. */
  principal: BotaoDaPausa | null; outros: BotaoDaPausa[];
  recado: 'em_andamento' | 'fotos_em_outro_aparelho' | 'no_telefone' | null;
  /** Ainda dá para voltar à conversa: gerar o rascunho pede confirmação, porque fecha essa porta. */
  confirmar: boolean;
};
/**
 * A tela depois de uma ligação. Quem pausou, caiu ou foi interrompido volta à conversa; o rascunho não tem volta e fica em
 * segundo plano. Depois da despedida ou do fim do tempo, o destaque é o passo seguinte. Com a geração falhada, também.
 */
export function pausaDe(p: { teste: Pick<Teste, 'turnos' | 'modo' | 'fotos' | 'contagens' | 'ligacoes' | 'rascunho' | 'erro' | 'gerando_desde' | 'salvo_em'>; aparelho: Aparelho; fotosNoTelefone: number; agora?: number }): Pausa {
  const { teste: t, aparelho } = p, agora = p.agora ?? Date.now();
  if (emAndamento(t, agora)) return { principal: null, outros: [], recado: 'em_andamento', confirmar: false };
  const acao = proximaAcao(t, p.fotosNoTelefone), liga = podeLigar(t, aparelho), noTelefone = aparelho !== 'Outro';
  const fim = t.ligacoes.at(-1)?.fim ?? null;
  const seguinte: BotaoDaPausa | null = acao === 'nada' ? null : acao === 'fotos_em_outro_aparelho' ? (noTelefone ? 'gerar_sem_as_fotos' : null) : acao;
  const falhou = situacaoDe(t, agora) === 'erro';
  // Gerar sem as fotos nunca fica em destaque: é a saída de quem perdeu as fotos, não o caminho.
  const seguinteEmDestaque = seguinte !== null && seguinte !== 'gerar_sem_as_fotos' && (!liga || falhou || fim === 'encerrada' || fim === 'teto');
  const botoes: BotaoDaPausa[] = seguinteEmDestaque ? [seguinte!, ...(liga ? ['voltar' as const] : [])] : [...(liga ? ['voltar' as const] : []), ...(seguinte ? [seguinte] : [])];
  const principal = botoes[0] === 'gerar_sem_as_fotos' ? null : botoes[0] ?? null;
  return {
    principal, outros: botoes.filter((b) => b !== principal),
    recado: acao === 'fotos_em_outro_aparelho' ? 'fotos_em_outro_aparelho' : !noTelefone && !t.rascunho && restaS(t) > 0 ? 'no_telefone' : null,
    confirmar: acao !== 'nada' && restaS(t) > 0 && fim !== 'encerrada',
  };
}

export const TITULO_DO_FIM: Record<FimDaLigacao | 'aberta', string> = {
  pausa: 'Conversa pausada', encerrada: 'Conversa encerrada', queda: 'A ligação caiu', silencio: 'A ligação parou por silêncio',
  teto: 'O tempo do teste acabou', pagina: 'Conversa interrompida', aberta: 'Conversa interrompida',
};
