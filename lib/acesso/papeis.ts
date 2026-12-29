// Papéis e capacidades do controle de acesso (decisões 178, 179 e 180). Um papel é um pacote de capacidades: o servidor confere
// a capacidade, nunca o nome do papel, e a tela usa a mesma tabela para mostrar e esconder ações.

export type Papel = 'gestor' | 'editor' | 'colaborador' | 'leitor' | 'leitor_biblioteca';
export type Capacidade = 'consultar' | 'ver' | 'validar' | 'confirmar' | 'criar' | 'editar' | 'publicar' | 'conversas' | 'organizar' | 'entrevistas' | 'atribuir' | 'acessos';
/** Onde um papel é dado. */
export type TipoDeRecurso = 'organizacao' | 'area' | 'processo' | 'pop';

export const PAPEIS: { id: Papel; nome: string; resumo: string }[] = [
  { id: 'gestor', nome: 'Gestor', resumo: 'Tudo, inclusive acessos, estrutura e convites para a Maia.' },
  { id: 'editor', nome: 'Editor', resumo: 'Edita e publica todos os POPs e o fluxograma, e vê as conversas com a Maia.' },
  { id: 'colaborador', nome: 'Colaborador', resumo: 'Valida POPs, propõe e confirma regras, e cria POPs, editando só os que criou.' },
  { id: 'leitor', nome: 'Leitor', resumo: 'Só vê. Não abre as conversas de outras pessoas com a Maia.' },
  { id: 'leitor_biblioteca', nome: 'Leitor da biblioteca', resumo: 'Só consulta, na Biblioteca, o que está publicado. Não entra no INCFlow.' },
];
export const NOME_DO_PAPEL = Object.fromEntries(PAPEIS.map((p) => [p.id, p.nome])) as Record<Papel, string>;
export const ehPapel = (x: unknown): x is Papel => typeof x === 'string' && Object.prototype.hasOwnProperty.call(NOME_DO_PAPEL, x);

export const CAPACIDADES: { id: Capacidade; nome: string }[] = [
  { id: 'consultar', nome: 'Consultar o publicado na Biblioteca' },
  { id: 'ver', nome: 'Ver processos, POPs, fluxogramas e regras no INCFlow' },
  { id: 'validar', nome: 'Validar POPs' },
  { id: 'confirmar', nome: 'Propor e confirmar regras de negócio' },
  { id: 'criar', nome: 'Criar POPs e editar os que criou' },
  { id: 'editar', nome: 'Editar todos os POPs, o fluxograma, as gravações e os arquivos' },
  { id: 'publicar', nome: 'Publicar e colocar páginas públicas no ar' },
  { id: 'conversas', nome: 'Ver as conversas de outras pessoas com a Maia' },
  { id: 'organizar', nome: 'Criar, mover, arquivar e excluir processos e áreas' },
  { id: 'entrevistas', nome: 'Convidar pessoas para conversas com a Maia' },
  { id: 'atribuir', nome: 'Escolher responsáveis pela criação, validação e confirmação' },
  { id: 'acessos', nome: 'Gerenciar acessos' },
];

/**
 * O que cada papel pode. Cada papel faz tudo o que o de baixo faz.
 * O Leitor da biblioteca, o de baixo de todos, só consulta o publicado na Biblioteca: não entra no INCFlow.
 *
 * Duas regras se somam ao papel (decisões 179 e 180):
 * - O POP próprio: quem é responsável pela criação de um POP, ou criou o POP tendo a capacidade `criar`, edita e
 *   publica esse POP.
 * - O escolhido vence: se há alguém escolhido para validar o POP ou para confirmar as regras do processo, só essa
 *   pessoa faz. Sem ninguém escolhido, vale a capacidade do papel. Quem criou o POP não valida o próprio POP.
 */
const COLABORADOR: Capacidade[] = ['consultar', 'ver', 'validar', 'confirmar', 'criar'];
const EDITOR: Capacidade[] = [...COLABORADOR, 'editar', 'publicar', 'conversas'];
export const PACOTE: Record<Papel, Capacidade[]> = {
  gestor: [...EDITOR, 'organizar', 'entrevistas', 'atribuir', 'acessos'],
  editor: EDITOR,
  colaborador: COLABORADOR,
  leitor: ['consultar', 'ver'],
  leitor_biblioteca: ['consultar'],
};
export const pode = (papel: Papel | null | undefined, cap: Capacidade) => !!papel && PACOTE[papel].includes(cap);
/** Quem só consulta na Biblioteca não vê nada no INCFlow. */
export const veOIncflow = (papel: Papel | null | undefined) => pode(papel, 'ver');

const PESO: Record<Papel, number> = { gestor: 4, editor: 3, colaborador: 2, leitor: 1, leitor_biblioteca: 0 };
/** O maior de dois papéis (entre grupos da mesma pessoa, no mesmo recurso). */
export const maiorPapel = (a: Papel | null | undefined, b: Papel | null | undefined): Papel | null =>
  !a ? b ?? null : !b ? a : PESO[a] >= PESO[b] ? a : b;

export const NOME_DO_RECURSO: Record<TipoDeRecurso, string> = { organizacao: 'Organização', area: 'Área', processo: 'Processo', pop: 'POP' };
/** O papel que o acesso padrão (o do grupo "Todas as pessoas") pode ter: nunca gestão. */
export const PAPEIS_DO_PADRAO: Papel[] = ['leitor_biblioteca', 'leitor', 'editor'];

/** O que a tela recebe sobre o acesso da pessoa logada a um recurso. */
export type MeuAcesso = {
  /** O controle por papéis está ligado (a migração 0039 foi aplicada). */
  ativo: boolean;
  papel: Papel | null;
  admin: boolean;
  pode: Capacidade[];
  /**
   * Sem ver o processo no INCFlow (sem papel nele, ou só com o de Leitor da biblioteca), mas com algo dentro dele (um POP,
   * as regras): vê a descrição e o fluxograma, para ter contexto.
   */
  contexto?: boolean;
  /** Vê as regras de negócio do processo (tem leitura nele ou é quem confirma as regras). */
  regras?: boolean;
  /** POP: pode mover e copiar (Gestor ou dono do POP, decisão 230). */
  mover?: boolean;
};
