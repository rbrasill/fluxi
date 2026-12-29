// As regras da ligação e do que vem depois dela, sem navegador: o motor e as telas só as aplicam.
import { FRASE_DE_DESPEDIDA, LIMITES_DA_DEMONSTRACAO, usadoS, type Aparelho, type FimDaLigacao, type Teste } from './tipos';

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

export type ProximaAcao = 'nada' | 'escolher_fotos' | 'gerar' | 'gerar_com_as_que_chegaram';
/** O passo seguinte de um teste sem rascunho. `fotosNoTelefone`: quantas fotos tiradas ainda estão guardadas no navegador. */
export function proximaAcao(t: Pick<Teste, 'turnos' | 'modo' | 'fotos'>, fotosNoTelefone: number): ProximaAcao {
  if (!t.turnos.some((x) => x.quem === 'pessoa')) return 'nada';
  if (t.modo === 'com_camera' && fotosNoTelefone > 0) return 'escolher_fotos';
  // As fotos foram registradas, mas o telefone não as tem mais (outro navegador, dados apagados): segue com as que chegaram.
  return t.fotos.length ? 'gerar_com_as_que_chegaram' : 'gerar';
}

export const TITULO_DO_FIM: Record<FimDaLigacao | 'aberta', string> = {
  pausa: 'Conversa pausada', encerrada: 'Conversa encerrada', queda: 'A ligação caiu', silencio: 'A ligação parou por silêncio',
  teto: 'O tempo do teste acabou', pagina: 'Conversa interrompida', aberta: 'Conversa interrompida',
};
