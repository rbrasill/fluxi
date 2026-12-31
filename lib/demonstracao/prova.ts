// A prova nos dois telefones (protótipo da demonstração com a câmera): o que a página confere sozinha e o texto que o
// Rafael copia de cada aparelho.

/** O que o Rafael responde depois de testar. As três primeiras são as perguntas do desenho. */
export const PERGUNTAS_DA_PROVA = [
  { id: 'viu', texto: 'A Maia descreveu o que a câmera mostrava?' },
  { id: 'voz', texto: 'A voz continuou depois de ligar e desligar a câmera?' },
  { id: 'foto', texto: 'Dá para ler o rótulo na foto?' },
  { id: 'desligada', texto: 'Com a câmera desligada, a Maia disse que não vê?' },
  { id: 'frase', texto: 'A foto pedida por voz saiu depois do aviso da Maia?' },
  { id: 'volta', texto: 'Depois de uma chamada ou da tela bloqueada, a conversa continuou?' },
] as const;
export type IdDaPergunta = (typeof PERGUNTAS_DA_PROVA)[number]['id'];
export const RESPOSTAS_DA_PROVA = { sim: 'Sim', nao: 'Não', nao_testei: 'Não testei' } as const;
export type RespostaDaProva = keyof typeof RESPOSTAS_DA_PROVA;

/** O roteiro, na ordem. A página marca cada passo sozinha, pelo que aconteceu na ligação. */
export const PASSOS_DA_PROVA = [
  { id: 'ligar', texto: 'Toque em Ligar e espere a Maia falar.' },
  { id: 'ver', texto: 'Ligue a câmera, aponte para um objeto e pergunte: "o que você vê?"' },
  { id: 'desligada', texto: 'Sem encerrar, desligue a câmera e pergunte de novo: "o que você vê?"' },
  { id: 'foto', texto: 'Ligue a câmera, aponte para um rótulo e toque em Foto.' },
  { id: 'frase', texto: 'Com a câmera ligada, diga: "tira uma foto".' },
  { id: 'volta', texto: 'Sem encerrar, bloqueie a tela por 10 segundos, volte e fale com a Maia.' },
  { id: 'copiar', texto: 'Encerre, responda às perguntas e copie o resultado.' },
] as const;
export type IdDoPasso = (typeof PASSOS_DA_PROVA)[number]['id'];

/** O primeiro passo que ainda falta, ou nada quando o roteiro acabou. */
export const proximoPasso = (feitos: readonly IdDoPasso[]) => PASSOS_DA_PROVA.find((x) => !feitos.includes(x.id)) ?? null;

const secoes = (sdp: string) => sdp.split(/\r?\n(?=m=)/).filter((s) => s.startsWith('m='));

/** A oferta do navegador pede vídeo? E com H.264, que é o que a OpenAI recebe? */
export function videoNaOferta(sdp: string): { video: boolean; h264: boolean } {
  const video = secoes(sdp).find((s) => s.startsWith('m=video'));
  return { video: !!video, h264: !!video && /a=rtpmap:\d+ H264\//i.test(video) };
}

/** A resposta da OpenAI aceitou o vídeo? Recusado vem com porta 0 ou como inativo. */
export function videoNaResposta(sdp: string): boolean {
  const video = secoes(sdp).find((s) => s.startsWith('m=video'));
  return !!video && !/^m=video 0 /.test(video) && !/\na=inactive/.test(video);
}

export type ResultadoDaProva = {
  aparelho: string;
  tela: string;
  quando: string;
  respostas: Partial<Record<IdDaPergunta, RespostaDaProva>>;
  /** O que aconteceu, com o segundo da ligação em que aconteceu. */
  registro: { s: number; texto: string }[];
  /** `marca` separa uma ligação da outra. */
  conversa: { quem: 'pessoa' | 'ia' | 'marca'; texto: string }[];
  desconhecidos: string[];
  passos?: readonly IdDoPasso[];
};

const relogio = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** O resultado de um aparelho, em texto, para copiar e colar. */
export function textoDoResultado(r: ResultadoDaProva): string {
  const linhas = [
    'Prova da câmera', `Aparelho: ${r.aparelho}`, `Tela: ${r.tela}`, `Quando: ${r.quando}`,
    '', 'Respostas',
    ...PERGUNTAS_DA_PROVA.map((q) => `${q.texto} ${r.respostas[q.id] ? RESPOSTAS_DA_PROVA[r.respostas[q.id]!] : 'Sem resposta'}`),
    ...(r.passos ? ['', 'Roteiro', ...PASSOS_DA_PROVA.map((x) => `${r.passos!.includes(x.id) ? 'Feito' : 'Não feito'}: ${x.texto}`)] : []),
    '', 'Registro',
    ...(r.registro.length ? r.registro.map((x) => `${relogio(x.s)} ${x.texto}`) : ['Nada registrado']),
    '', 'Conversa',
    ...(r.conversa.length ? r.conversa.map((t) => (t.quem === 'marca' ? t.texto : `${t.quem === 'ia' ? 'Maia' : 'Pessoa'}: ${t.texto}`)) : ['Nada transcrito']),
    '', 'Eventos que o app não conhece',
    r.desconhecidos.length ? r.desconhecidos.join(', ') : 'Nenhum',
  ];
  return linhas.join('\n');
}
