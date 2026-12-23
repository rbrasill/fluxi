// O que a entrevista com a IA precisa descobrir sobre o processo (decisões 39 e 41) e os tipos
// compartilhados entre o navegador e o servidor.
export const TOPICOS = [
  { id: 'objetivo', nome: 'Objetivo', o_que: 'para que o processo existe e o que entrega no fim' },
  { id: 'gatilho', nome: 'Início', o_que: 'o que dispara o processo, quem pede e com que frequência acontece' },
  { id: 'etapas', nome: 'Etapas', o_que: 'a sequência de atividades do início ao fim, na ordem em que acontecem' },
  { id: 'responsaveis', nome: 'Responsáveis', o_que: 'quem executa cada etapa (o cargo), onde ela acontece (a área, o setor ou quem é de fora) e quem aprova' },
  { id: 'ferramentas', nome: 'Ferramentas', o_que: 'o que é usado em cada etapa: sistemas, planilhas, formulários e documentos, ou equipamentos, máquinas e materiais, conforme o trabalho' },
  { id: 'entradas', nome: 'Entradas', o_que: 'o que precisa existir ou chegar para cada etapa acontecer' },
  { id: 'saidas', nome: 'Saídas', o_que: 'o que cada etapa produz e para quem vai' },
  { id: 'regras', nome: 'Regras', o_que: 'prazos, critérios de decisão, limites, alçadas e aprovações; onde o trabalho pede, também as exigências de segurança e de qualidade' },
  { id: 'excecoes', nome: 'Exceções', o_que: 'o que acontece quando algo sai do padrão e os caminhos alternativos' },
  { id: 'dificuldades', nome: 'Dificuldades', o_que: 'gargalos, retrabalho, esperas e o que costuma dar problema' },
] as const;

/**
 * Perguntas extras do convite no mapeamento do processo (decisão 218): quem convida marca as que a Maia deve fazer além
 * do roteiro dela. As da entrevista de regras estão em PERGUNTAS_EXTRAS_REGRAS. O início, o que chega, as etapas, a entrega e as decisões não estão aqui: a Maia já pergunta
 * sempre, assim como as dificuldades e a etapa em que acontecem (decisão 219). `pergunta` é o texto que quem
 * convida lê; `para_a_maia` diz o que levantar e como perguntar; a Maia troca "tarefa" pelo nome que a pessoa dá à
 * unidade de trabalho dela (o pedido, o contrato, a nota), ou pela tarefa de que ela estiver falando.
 */
export const PERGUNTAS_EXTRAS = [
  { id: 'retrabalho', pergunta: 'Quais tarefas ou entregas costumam voltar para correção? Com que frequência isso acontece?', para_a_maia: 'o que costuma voltar para a pessoa corrigir e por quê; depois peça o número, ancorado no que é recente: das últimas dez vezes, quantas voltaram' },
  { id: 'espera', pergunta: 'Em quais etapas do processo você precisa esperar por outras pessoas? Quanto tempo levou a última espera?', para_a_maia: 'em que etapas ela fica esperando alguém (uma resposta, uma aprovação, um documento, um material), quem ela espera e quanto tempo esperou na última vez' },
  { id: 'atalhos', pergunta: 'Você usa alguma planilha, anotação ou atalho que não está documentado? Qual?', para_a_maia: 'que planilha, anotação ou atalho próprio ela usa e que não está em nenhum manual nem sistema oficial, e para que serve; pergunte com curiosidade, como quem quer aprender o jeito dela de trabalhar, nunca como fiscalização' },
  { id: 'ausencia', pergunta: 'Como as atividades são realizadas quando você está ausente, de férias ou indisponível?', para_a_maia: 'o que acontece com o trabalho quando ela está ausente, de férias ou indisponível: quem assume e o que fica parado' },
  { id: 'tempo', pergunta: 'Quanto tempo você leva para concluir uma tarefa, desconsiderando o tempo de espera?', para_a_maia: 'quanto tempo ela trabalha de fato em uma tarefa, sem contar o tempo parado esperando; se variar muito, peça o caso mais comum' },
  { id: 'parados', pergunta: 'Quantas tarefas estão aguardando sua execução ou conclusão neste momento?', para_a_maia: 'quantas tarefas estão com ela neste momento, esperando para ser feitas ou concluídas, e o que as segura' },
  { id: 'melhoria', pergunta: 'Se pudesse melhorar uma coisa neste processo, o que você mudaria?', para_a_maia: 'qual é a coisa que ela mudaria neste processo, se pudesse mudar uma só, e por quê; só ouça, sem opinar nem prometer mudança; faça perto do fim' },
  { id: 'simplificar', pergunta: 'Existe alguma atividade que você considera desnecessária ou que poderia ser simplificada?', para_a_maia: 'que atividade ela acha desnecessária ou que poderia ser mais simples, e por quê; só ouça, sem opinar; faça perto do fim, junto da pergunta sobre o que ela mudaria, se as duas estiverem marcadas' },
  { id: 'faltas', pergunta: 'Quais informações ou recursos costumam faltar para você realizar seu trabalho?', para_a_maia: 'que informações ou recursos (um dado, um documento, um acesso, uma ferramenta, um material) costumam faltar para ela trabalhar, em que etapa fazem falta e o que ela faz quando faltam' },
  { id: 'dependencia', pergunta: 'Existe alguma etapa do processo que depende de uma única pessoa ou área para avançar? Qual?', para_a_maia: 'se alguma etapa só anda quando uma única pessoa ou área age, qual é e o que acontece quando essa pessoa ou área não está disponível; se ela não souber de outras partes do processo, vale só a parte que ela conhece' },
] as const;
/**
 * Perguntas extras do convite na entrevista de regras de negócio (decisão 288), escolhidas pelo Rafael. Os tipos de
 * regra que a Maia já procura (condições, limites, prazos, exceções, consequências) não estão aqui: estas buscam a
 * regra que a pessoa não lembra de citar. Os ids não se repetem entre as duas listas, porque o contexto guarda só o id.
 */
export const PERGUNTAS_EXTRAS_REGRAS = [
  { id: 'nao_escrita', pergunta: 'Que regra todo mundo segue, mas não está escrita em lugar nenhum?', para_a_maia: 'as regras que as pessoas seguem por costume ou porque alguém falou, sem estar em manual, contrato ou sistema; pergunte também quem define ou ensina essa regra' },
  { id: 'descumprida', pergunta: 'Qual regra é mais descumprida hoje? Das últimas dez vezes, em quantas isso aconteceu?', para_a_maia: 'qual regra mais deixa de ser cumprida e em que situação; depois peça o número, ancorado no que é recente: das últimas dez vezes, em quantas aconteceu; se alguém autoriza, pergunte quem' },
  { id: 'sem_regra', pergunta: 'Em que situação você precisa decidir sem ter uma regra clara?', para_a_maia: 'uma situação em que ela decide por conta própria porque não há regra clara, o que ela costuma levar em conta e se existe um jeito de decidir que todos seguem; se cada um decide de um jeito, é isso que interessa saber' },
  { id: 'urgencia', pergunta: 'O que muda nas regras quando o caso é urgente?', para_a_maia: 'o que passa a ser permitido, dispensado ou adiado num caso urgente, quem autoriza e o que faz um caso ser urgente' },
  { id: 'varia', pergunta: 'Alguma regra muda conforme o tipo de cliente, o produto, o valor ou o local? Como?', para_a_maia: 'que regra muda de um tipo de caso para outro (o cliente, o produto, o valor, o local ou outra diferença que exista neste processo) e o que vale em cada um; cite só as diferenças que cabem neste processo' },
  { id: 'contradicao', pergunta: 'Já aconteceu de duas regras se contradizerem, ou de outra área seguir uma regra diferente? Qual vale?', para_a_maia: 'um caso em que duas regras não batiam, ou em que outra área fazia diferente, qual das duas vale hoje e quem decide quando isso acontece' },
  { id: 'duvida', pergunta: 'Qual regra gera mais dúvida ou discussão na equipe?', para_a_maia: 'que regra as pessoas entendem de jeitos diferentes, em que ponto elas divergem e qual é o entendimento que vale' },
  { id: 'iniciante', pergunta: 'Que regra quem está começando costuma errar?', para_a_maia: 'que regra quem é novo no trabalho costuma errar ou desconhecer, qual é o jeito certo e o que acontece quando erra' },
  { id: 'mudou', pergunta: 'Alguma regra mudou nos últimos meses? O que valia antes e o que vale agora?', para_a_maia: 'que regra mudou há pouco tempo, o que valia antes, o que vale agora e desde quando; confirme só a que vale hoje' },
  { id: 'sem_sentido', pergunta: 'Existe alguma regra que não faz mais sentido ou só atrapalha?', para_a_maia: 'que regra ela acha que não faz mais sentido ou só atrapalha, e por quê; só ouça, sem opinar, defender a regra nem prometer mudança; confirme se essa regra continua valendo hoje; faça perto do fim' },
] as const;
export type PerguntaExtra = (typeof PERGUNTAS_EXTRAS)[number]['id'] | (typeof PERGUNTAS_EXTRAS_REGRAS)[number]['id'];
const TODAS_AS_EXTRAS = [...PERGUNTAS_EXTRAS, ...PERGUNTAS_EXTRAS_REGRAS];
export const IDS_DAS_PERGUNTAS_EXTRAS = TODAS_AS_EXTRAS.map((p) => p.id) as [PerguntaExtra, ...PerguntaExtra[]];
/** As perguntas extras que o convite oferece em cada finalidade. */
export const perguntasExtrasDe = (finalidade: Finalidade) => (finalidade === 'regras' ? PERGUNTAS_EXTRAS_REGRAS : PERGUNTAS_EXTRAS);
/** As perguntas extras que tratam do trabalho da própria pessoa: antes delas, a Maia diz que não é avaliação. */
export const EXTRAS_SOBRE_A_PESSOA: PerguntaExtra[] = ['ausencia', 'tempo', 'parados'];
const ROTULO_DAS_EXTRAS = 'Perguntas extras de quem convidou: ';
/** A linha do contexto da entrevista com as perguntas marcadas, legível para quem lê e com o id de cada uma. Só entram as da finalidade do convite. */
export function linhaDasPerguntasExtras(ids: readonly string[], finalidade: Finalidade) {
  const marcadas = perguntasExtrasDe(finalidade).filter((p) => ids.includes(p.id));
  return marcadas.length ? `${ROTULO_DAS_EXTRAS}${marcadas.map((p) => `[${p.id}] ${p.pergunta}`).join(' ')}` : '';
}
/** As perguntas extras marcadas no convite, lidas do contexto da entrevista (na ordem da lista). */
export function perguntasExtrasDoContexto(contexto: string | null | undefined) {
  const linha = (contexto ?? '').split('\n').find((l) => l.startsWith(ROTULO_DAS_EXTRAS));
  if (!linha) return [];
  const ids = new Set([...linha.matchAll(/\[([a-z_]+)\]/g)].map((m) => m[1]));
  return TODAS_AS_EXTRAS.filter((p) => ids.has(p.id));
}
/** O contexto sem a linha das perguntas extras. */
export const semPerguntasExtras = (contexto: string) => contexto.split('\n').filter((l) => !l.startsWith(ROTULO_DAS_EXTRAS)).join('\n');

/**
 * Para que serve a entrevista (decisão 89): 'processo' mapeia o processo (etapas, responsáveis, ferramentas);
 * 'regras' levanta as regras de negócio e de comportamento. Cada finalidade tem a sua condução, a sua análise e
 * o seu convite.
 */
export type Finalidade = 'processo' | 'regras';
export const FINALIDADES: { id: Finalidade; rotulo: string; resumo: string }[] = [
  { id: 'processo', rotulo: 'Mapeamento de processo', resumo: 'Como o processo funciona: etapas, quem faz, sistemas, entradas e saídas.' },
  { id: 'regras', rotulo: 'Regras de negócio', resumo: 'O que vale no processo: condições, limites, prazos, obrigações, proibições e como as pessoas devem agir.' },
];
export const rotuloDaFinalidade = (f: Finalidade | null | undefined) => (f === 'regras' ? 'Regras de negócio' : 'Mapeamento de processo');

/** O que a entrevista de regras de negócio precisa descobrir (decisão 89). */
export const TOPICOS_REGRAS = [
  { id: 'condicoes', nome: 'Condições e critérios', o_que: 'quando pode e quando não pode; o que precisa ser verdade para seguir, aprovar, liberar ou recusar; o que muda conforme a situação em que o caso está (aberto, pendente, vencido, cancelado)' },
  { id: 'termos', nome: 'Termos', o_que: 'o que querem dizer as palavras de que as regras dependem ("estratégico", "urgente", "cliente especial")' },
  { id: 'limites', nome: 'Limites e alçadas', o_que: 'valores, quantidades, medidas e percentuais máximos ou mínimos, e quem pode autorizar o quê' },
  { id: 'prazos', nome: 'Prazos', o_que: 'até quando, de quanto em quanto tempo, o que vence e o que acontece quando vence' },
  { id: 'obrigacoes', nome: 'Obrigações', o_que: 'o que é sempre obrigatório fazer, usar, conferir, registrar ou guardar' },
  { id: 'proibicoes', nome: 'Proibições', o_que: 'o que nunca pode ser feito, e por quem; inclusive o que a mesma pessoa não pode fazer sozinha (quem pede não aprova, ninguém confere o próprio trabalho)' },
  { id: 'gatilhos', nome: 'Gatilhos', o_que: 'o que tem de acontecer sempre que algo acontece (quando uma entrega atrasa, o cliente é avisado; quando o estoque baixa de um limite, pede-se reposição)' },
  { id: 'calculos', nome: 'Cálculos', o_que: 'como se chega a um valor, a uma nota, a uma classificação ou a uma prioridade' },
  { id: 'excecoes', nome: 'Exceções', o_que: 'quando a regra não vale, quem autoriza a exceção e como fica registrado' },
  { id: 'comportamento', nome: 'Comportamento', o_que: 'como as pessoas devem agir ao executar: postura, comunicação, cuidado, segurança, sigilo' },
  { id: 'origem', nome: 'Origem', o_que: 'de onde a regra vem: lei, norma, contrato, política interna ou costume' },
  { id: 'consequencias', nome: 'Consequências', o_que: 'o que acontece quando a regra não é cumprida' },
] as const;

/**
 * Os tipos de regra (decisões 89 e 91): de negócio (o que a empresa exige), de comportamento (como as pessoas devem
 * agir) e definição (o que um termo quer dizer no processo). `explicacao` é o texto da ajuda da tela, para quem não
 * sabe a diferença: linguagem simples e sem exemplos (um exemplo que não encaixa confunde; decisão 92). `modelo` é a
 * dica do campo ao escrever uma regra daquele tipo.
 */
export type TipoRegra = 'negocio' | 'comportamento' | 'definicao';
export const TIPOS_REGRA: { id: TipoRegra; sigla: string; rotulo: string; o_que: string; explicacao: string; modelo: string }[] = [
  {
    id: 'negocio', sigla: 'RN', rotulo: 'Regra de negócio', o_que: 'O que a empresa exige: condições, prazos, limites e cálculos.',
    explicacao: 'É uma exigência da empresa para o trabalho sair certo. Diz o que pode e o que não pode, até quando, até quanto e quem precisa autorizar. Vale para todo mundo, não importa quem esteja fazendo o trabalho.',
    modelo: 'Escreva, em uma frase, o que a empresa exige.',
  },
  {
    id: 'comportamento', sigla: 'RC', rotulo: 'Regra de comportamento', o_que: 'Como as pessoas devem agir ao executar o processo.',
    explicacao: 'É o jeito como a pessoa deve agir enquanto faz o trabalho: como falar, como tratar os outros, que cuidado tomar e o que manter em segredo. Não fala do resultado do trabalho, e sim da atitude de quem faz.',
    modelo: 'Escreva, em uma frase, como a pessoa deve agir.',
  },
  {
    id: 'definicao', sigla: 'DF', rotulo: 'Definição', o_que: 'O que uma palavra quer dizer neste processo.',
    explicacao: 'É a explicação de uma palavra usada no processo, para todo mundo entender a mesma coisa. Não manda fazer nem proíbe nada: só diz o que a palavra quer dizer aqui.',
    modelo: 'Escreva a palavra, dois-pontos e o que ela quer dizer.',
  },
];
const tipoDaRegra = (t: TipoRegra) => TIPOS_REGRA.find((x) => x.id === t) ?? TIPOS_REGRA[0];
export const rotuloDoTipo = (t: TipoRegra) => tipoDaRegra(t).rotulo;
/** O código da regra confirmada: RN-01, RC-02, DF-01. */
export const codigoDaRegra = (tipo: TipoRegra, numero: number | null | undefined) => (numero ? `${tipoDaRegra(tipo).sigla}-${String(numero).padStart(2, '0')}` : '');

/**
 * Um trecho de fala. `inicio_ms`/`fim_ms`: posição na linha do tempo da conversa (desde o começo da
 * primeira sessão de voz). `sobreposta`: a pessoa falou enquanto a IA ainda falava (ou numa pausa curta
 * de uma fala dela). `apoio`: "aham", "sei", "uhum" da IA enquanto a pessoa explica.
 */
export type Turno = { quem: 'ia' | 'pessoa'; texto: string; inicio_ms?: number; fim_ms?: number; sobreposta?: boolean; apoio?: boolean; em?: string };

export type StatusEntrevista = 'convidada' | 'em_andamento' | 'processando' | 'concluida' | 'erro';
export const ROTULO_STATUS: Record<StatusEntrevista, string> = { convidada: 'Convidada', em_andamento: 'Em andamento', processando: 'Gerando o resultado', concluida: 'Concluída', erro: 'Erro ao gerar o resultado' };
/**
 * O ritmo da conversa com a Maia (decisão 289), com os nomes e os textos do Rafael: quanto ela espera numa pausa da
 * pessoa antes de falar. `pressa` é o valor do GPT-Live (`speech_eagerness`), que vale a ligação inteira.
 */
export const RITMOS = [
  { id: 'calma', nome: 'Calma', pressa: 'low', explicacao: 'A Maia demora um pouco mais para responder, priorizando uma conversa mais tranquila e sem interrupções.' },
  { id: 'equilibrada', nome: 'Equilibrada', pressa: 'medium', explicacao: 'A Maia mantém um ritmo intermediário, equilibrando naturalidade e agilidade na conversa.' },
  { id: 'agil', nome: 'Ágil', pressa: 'high', explicacao: 'A Maia responde mais rapidamente, tornando a conversa mais dinâmica, com maior possibilidade de antecipar uma resposta.' },
] as const;
export type Ritmo = (typeof RITMOS)[number]['id'];
export const IDS_DOS_RITMOS = RITMOS.map((r) => r.id) as [Ritmo, ...Ritmo[]];
export const RITMO_PADRAO: Ritmo = 'calma';

/** Medidas da conversa (as da especificação de voz full duplex do Rafael). */
/**
 * O que cada ligação da entrevista teve, com o ritmo dela (decisão 290): a pessoa pode pausar e voltar em outro ritmo,
 * e o Painel da Maia compara os ritmos por ligação. `espera_ms` soma as esperas até a Maia responder. `ritmo` nulo: a
 * ligação abriu sem o ajuste.
 */
export type Ligacao = { ritmo: Ritmo | null; duracao_s: number; respostas: number; espera_ms: number };
export type Metricas = {
  ligacoes?: Ligacao[];
  ritmo?: Ritmo; // o ritmo escolhido no convite e, depois de ligar, o da última ligação (decisão 289)
  duracao_s?: number; // tempo de sessão de voz cobrado (soma das sessões)
  reacao_ms?: number[]; // do fim de uma fala da pessoa ao início da resposta seguinte da IA
  falas_pessoa?: number;
  falas_ia?: number; // respostas da IA (sem os apoios)
  apoios?: number; // "aham", "sei", "uhum" da IA
  tempo_pessoa_s?: number; // quanto tempo cada lado passou falando
  tempo_ia_s?: number;
  silencio_max_ms?: number; // maior intervalo sem ninguém falar
  conexao_ms?: number; // do clique em começar até a sessão de voz começar (a última sessão)
  abertura_ms?: number; // da sessão começar até a IA começar a falar (a última sessão)
  // As etapas da conexão (a última sessão): microfone, oferta WebRTC, ida ao servidor (dos quais a OpenAI) e início da sessão
  conexao_etapas?: { microfone_ms?: number; oferta_ms?: number; servidor_ms?: number; openai_ms?: number; inicio_ms?: number };
  apoios_por_sinal?: Record<string, number>; // quantas vezes cada sinal de escuta ("aham", "sei"...), para ver se virou vício
  pausas?: number; // vezes em que a entrevista foi pausada para continuar depois
  // A análise no fim (Claude). Tokens e custo somam todas as vezes em que o resultado foi gerado (completar a
  // entrevista refaz o resultado; decisão 57); `vezes` conta quantas foram; modelo e demora são os da última.
  analise?: { modelo: string; entrada_tokens: number; saida_tokens: number; cache_tokens?: number; custo_usd: number; demora_ms?: number; vezes?: number };
  lembretes?: number; // vezes em que o resultado da consulta chegou e ela só contou depois de um lembrete (decisão 206)
  recados?: string[]; // as perguntas do supervisor que já chegaram à Maia (decisão 252): ao retomar a ligação, ele não repete
  consultas?: Consulta[]; // o que a IA foi verificar durante a conversa (Claude), com demora e custo
  sessoes?: number;
  // Onde cada sessão de voz começa na linha do tempo da conversa (uma por sessão, na ordem): serve para achar,
  // na gravação daquela sessão, o ponto de uma fala (decisão 89).
  bases_ms?: number[];
  eventos?: Record<string, number>; // contagem por tipo de evento do GPT-Live (diagnóstico)
  desconhecidos?: string[]; // tipos de evento que o app não trata (diagnóstico)
  erros?: string[];
};

/** Voltar para fechar pontos em aberto (decisão 56): os escolhidos, quem escolheu, a partir de que fala a conversa continuou e quando fechou. */
export type Complemento = { pendencias: string[]; escolhidas_em: string; escolhidas_por: string | null; a_partir_do_turno: number; concluido_em?: string | null };

/** Uma consulta da IA durante a conversa ("deixa eu ver aqui"): o Claude responde e ela fala a resposta. */
/** `supervisao`: a conferência das anotações antes do resumo final (decisão 168); `lacunas`: quantas perguntas ela devolveu. */
/** `acompanhamento`: uma chamada do supervisor silencioso (decisão 245); `lacunas`: quantas perguntas ela mandou no recado. */
export type Consulta = { pergunta: string; resposta: string; demora_ms: number; custo_usd: number; falhou?: boolean; supervisao?: boolean; acompanhamento?: boolean; lacunas?: number; /** Qual modelo respondeu (decisão 286). */ modelo?: string };
/** O que a Maia diz antes do resumo final para o app chamar a conferência das anotações (decisão 168). */
export const FRASE_CONFERENCIA = 'conferir as minhas anotações';

export type Etapa = {
  nome: string;
  /** Quem executa: o cargo ou a equipe. Nas fichas anteriores à decisão 308 pode trazer a área. */
  responsavel: string;
  /** Onde a etapa acontece (decisão 308): a área, o setor ou quem é de fora. As fichas anteriores não têm. */
  onde?: string;
  descricao: string;
  ferramentas: string[];
  entradas: string[];
  saidas: string[];
  regras: string[];
  excecoes: string[];
  /** Corrigida por uma pessoa depois da análise (decisão 165): quem e quando. A correção vale sobre a conversa. */
  corrigida?: { por: string | null; por_id: string | null; em: string };
  /**
   * Incluída por uma pessoa depois da análise (decisão 279): quem e quando. `no_fluxograma` diz desde quando o
   * fluxograma do processo já conta com ela (gerado de novo ou marcado como atualizado); sem isso, ela é nova para ele.
   */
  incluida?: { por: string | null; por_id: string | null; em: string; no_fluxograma?: string };
  /** Confirmada por uma pessoa (decisão 166): o fluxograma só sai da conversa com todas as etapas confirmadas. Corrigir também confirma. */
  confirmada?: { por: string | null; por_id: string | null; em: string };
};

/** O que a pessoa entrevistada não soube responder e outra pessoa sabe (decisão 58): a pergunta e quem saberia (área ou cargo). */
export type PendenciaOutraPessoa = { pergunta: string; quem_sabe: string };
/** Quem é a pessoa entrevistada, como ela contou à Maia (decisão 67): a área ou o setor e o que ela faz. */
export type PerfilEntrevistado = { area: string; funcao: string };
/** No máximo quantos pontos em aberto a análise deixa (decisão 66): os que fazem falta para descrever o processo. */
export const MAX_PENDENCIAS = 5;

/** Um número relatado na conversa (decisão 218): de que tipo, o valor como a pessoa disse e a que se refere. */
export type TipoDeNumero = 'retrabalho' | 'espera' | 'tempo' | 'parados' | 'outro';
export type NumeroRelatado = { tipo: TipoDeNumero; valor: string; sobre: string };
export const ROTULO_DO_NUMERO: Record<TipoDeNumero, string> = { retrabalho: 'Retrabalho', espera: 'Espera', tempo: 'Tempo de trabalho', parados: 'Aguardando agora', outro: 'Outro número' };

export type ResultadoEntrevista = {
  entrevistado?: PerfilEntrevistado; // resultados antigos não têm
  descricao: string; // HTML simples (p, ul, ol, li, strong, em)
  ficha: {
    objetivo: string; gatilho: string; resultado: string; etapas: Etapa[]; dificuldades: string[];
    /** Números que a pessoa relatou sobre o próprio trabalho (decisão 218); resultados antigos não têm. */
    numeros?: NumeroRelatado[];
    /** O que a pessoa mudaria no processo (decisão 218); resultados antigos não têm. */
    melhorias?: string[];
    /** O que a pessoa ou a área acompanha para saber se o processo vai bem (decisão 250); resultados antigos não têm. */
    indicadores?: { acompanha: 'sim' | 'nao' | 'nao_dito'; itens: { nome: string; como: string }[] };
    /** Etapas candidatas a automação, com o motivo e a fala que mostra isso (decisão 250); resultados antigos não têm. */
    /** `oportunidade` e `beneficio` vêm da decisão 275; resultados antigos só têm o motivo. */
    automacao?: { etapa: string; motivo: string; trecho: string; oportunidade?: string; beneficio?: string }[];
  };
  pendencias: string[]; // o que a própria pessoa pode responder (dá para voltar à ligação; decisão 56)
  pendencias_outra_pessoa?: PendenciaOutraPessoa[]; // o que precisa de outra pessoa (resultados antigos não têm)
  pendencias_descartadas?: { pergunta: string; por: string | null; por_id: string | null; em: string }[]; // dúvidas que alguém descartou (decisão 205)
  // Só na entrevista de regras de negócio (decisão 89): quantas regras a Maia sugeriu. A descrição traz o resumo
  // da conversa e a ficha vem vazia; as regras em si ficam na tabela `regras`, à espera de confirmação.
  regras?: { sugeridas: number };
  /** Como a Maia conduziu a conversa (decisão 267), avaliado pela análise do fim; resultados anteriores não têm. */
  conducao?: Conducao;
};

/**
 * Como a Maia conduziu a conversa (decisão 267). `pedido`: se ela perguntou sobre o pedido de quem convidou (null
 * quando o convite não trouxe pedido). `comportamento`: só nas conversas de regras, se ela perguntou sobre regras de
 * comportamento. `recados`: as perguntas do supervisor que chegaram a ela e quantas ela fez (sem recado, não vem).
 */
export type Conducao = { pedido: 'sim' | 'em_parte' | 'nao' | null; comportamento?: 'sim' | 'nao'; recados?: { total: number; feitos: number } };

/** O que a análise respondeu sobre a condução, conferido com o que o servidor sabe: se havia pedido e quantos recados chegaram. */
export function conducaoDaAnalise(a: { pedido: 'sim' | 'em_parte' | 'nao' | 'sem_pedido'; comportamento?: 'sim' | 'nao'; recados: { numero: number; feito: boolean }[] }, temPedido: boolean, recados: number): Conducao {
  const feitos = new Set(a.recados.filter((x) => x.feito && x.numero >= 1 && x.numero <= recados).map((x) => x.numero));
  return {
    pedido: !temPedido ? null : a.pedido === 'sem_pedido' ? 'nao' : a.pedido,
    ...(a.comportamento ? { comportamento: a.comportamento } : {}),
    ...(recados > 0 ? { recados: { total: recados, feitos: feitos.size } } : {}),
  };
}

const mmss = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

/** A conversa em texto (para a análise e para a leitura), com o tempo e a marca de fala sobreposta; sem os apoios da IA. */
// Marcas de som que o reconhecimento de voz às vezes escreve ("[sigh]", "(cough)"): saem do texto. Risada vira "(risos)".
const MARCAS_DE_SOM = 'sighs?|sighing|suspiros?|coughs?|coughing|tosse|breath(?:es|ing)?|inhales?|exhales?|clears? throat|throat clearing|sniff(?:s|les)?|gasps?|yawns?|bocejo|pause|pausa|silence|silêncio|noise|background noise|ruído|music|música|crosstalk|inaudible|inaudível';
const RE_RISOS = /\s*[[(]\s*(?:laughter|laughing|laughs|laugh|chuckles?|risada|risos?)\b\s*[\])]?/gi;
const RE_MARCAS = new RegExp(`\\s*[[(]\\s*(?:${MARCAS_DE_SOM})\\b\\s*[\\])]`, 'giu');
/** O texto falado sem as marcas de som do reconhecimento de voz (decisão 57). */
export const limparMarcasDeSom = (s: string) =>
  s.replace(RE_RISOS, ' (risos)').replace(RE_MARCAS, ' ').replace(/^\s*\]\s*/, '').replace(/\s+/g, ' ').trim();

export const transcricaoDaConversa = (turnos: Turno[]) =>
  turnos.filter((t) => !t.apoio).map((t) => {
    const tempo = t.inicio_ms !== undefined ? `[${mmss(t.inicio_ms)}] ` : '';
    const texto = limparMarcasDeSom(t.texto);
    if (t.quem === 'ia') return `${tempo}Entrevistador: ${texto}`;
    return `${tempo}Entrevistado${t.sobreposta ? ' (falou junto com o entrevistador)' : ''}: ${texto}`;
  }).join('\n');

/**
 * A conversa com cada fala numerada (o índice dela na conversa), para a análise de regras apontar de que fala
 * saiu cada regra (decisão 89).
 */
export const transcricaoNumerada = (turnos: Turno[]) =>
  turnos.map((t, i) => ({ t, i })).filter(({ t }) => !t.apoio).map(({ t, i }) => {
    const tempo = t.inicio_ms !== undefined ? `[${mmss(t.inicio_ms)}] ` : '';
    const texto = limparMarcasDeSom(t.texto);
    if (t.quem === 'ia') return `${tempo}Entrevistador: ${texto}`;
    return `#${i} ${tempo}Entrevistado${t.sobreposta ? ' (falou junto com o entrevistador)' : ''}: ${texto}`;
  }).join('\n');

const mediana = (xs: number[]) => {
  if (!xs.length) return undefined;
  const o = [...xs].sort((a, b) => a - b);
  return o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2;
};

export const PRECO_VOZ_USD_MIN = 0.05; // gpt-live-1.2 (áudio): US$ 0,05 por minuto de sessão ativa, cobrado por segundo
/** Limites da sessão de voz (custo): teto por sessão, silêncio que pausa sozinho e consultas por sessão. */
export const LIMITES_ENTREVISTA = { sessao_min: 45, inatividade_min: 2, max_consultas: 20 } as const;

/** Resumo das métricas para a tela (indicadores e custos da entrevista). */
export function resumoMetricas(m: Metricas) {
  const reacoes = m.reacao_ms ?? [];
  const tp = m.tempo_pessoa_s ?? 0, ti = m.tempo_ia_s ?? 0;
  const custo_voz_usd = ((m.duracao_s ?? 0) / 60) * PRECO_VOZ_USD_MIN;
  const custo_analise_usd = m.analise?.custo_usd ?? 0;
  const consultas = m.consultas ?? [];
  const custo_consultas_usd = consultas.reduce((a, c) => a + (c.custo_usd || 0), 0);
  const demoras = consultas.filter((c) => !c.falhou && !c.supervisao && !c.acompanhamento).map((c) => c.demora_ms); // a conferência demora mais: tem a própria linha
  const conferencias = consultas.filter((c) => c.supervisao);
  const acompanhamentos = consultas.filter((c) => c.acompanhamento); // o supervisor silencioso (decisão 245)
  return {
    reacao_mediana_ms: mediana(reacoes),
    reacao_media_ms: reacoes.length ? reacoes.reduce((a, b) => a + b, 0) / reacoes.length : undefined,
    reacao_max_ms: reacoes.length ? Math.max(...reacoes) : undefined,
    falas_pessoa: m.falas_pessoa ?? 0,
    falas_ia: m.falas_ia ?? 0,
    apoios: m.apoios ?? 0,
    participacao_pessoa: tp + ti > 0 ? tp / (tp + ti) : undefined, // fração do tempo de fala que foi da pessoa
    silencio_max_ms: m.silencio_max_ms,
    custo_voz_usd,
    custo_analise_usd,
    consultas: consultas.length - conferencias.length - acompanhamentos.length,
    // O supervisor silencioso (decisão 245): quantas vezes olhou a conversa, quantas mandou recado e quantas perguntas.
    acompanhamento: acompanhamentos.length ? { vezes: acompanhamentos.length, recados: acompanhamentos.filter((c) => (c.lacunas ?? 0) > 0).length, perguntas: acompanhamentos.reduce((a, c) => a + (c.lacunas ?? 0), 0), falhas: acompanhamentos.filter((c) => c.falhou).length, demora_ms: mediana(acompanhamentos.filter((c) => !c.falhou).map((c) => c.demora_ms)), custo_usd: acompanhamentos.reduce((a, c) => a + (c.custo_usd || 0), 0) } : null,
    // A conferência das anotações antes do resumo final (decisão 168): quantas perguntas devolveu, a espera e o custo.
    conferencia: conferencias.length ? { vezes: conferencias.length, falhou: conferencias.every((c) => c.falhou), lacunas: conferencias.reduce((a, c) => a + (c.lacunas ?? 0), 0), demora_ms: Math.max(...conferencias.map((c) => c.demora_ms)), custo_usd: conferencias.reduce((a, c) => a + (c.custo_usd || 0), 0) } : null,
    consulta_mediana_ms: mediana(demoras),
    custo_consultas_usd,
    custo_total_usd: custo_voz_usd + custo_analise_usd + custo_consultas_usd,
  };
}

/**
 * As ligações da entrevista. A que foi feita numa ligação só, já com ritmo mas antes de as ligações serem guardadas
 * uma a uma, sai dos números da própria entrevista; as mais antigas não têm ritmo e ficam de fora.
 */
export function ligacoesDe(m: Metricas): Ligacao[] {
  if (m.ligacoes) return m.ligacoes;
  if (!m.ritmo || !m.duracao_s || (m.sessoes ?? 1) !== 1) return [];
  const reacoes = m.reacao_ms ?? [];
  return [{ ritmo: m.ritmo, duracao_s: m.duracao_s, respostas: reacoes.length, espera_ms: reacoes.reduce((a, b) => a + b, 0) }];
}

/** Quantas etapas da ficha ainda esperam a confirmação de uma pessoa (decisão 166). */
export const etapasAConfirmar = (etapas: Etapa[] | undefined | null) => (etapas ?? []).filter((e) => !e.confirmada).length;
