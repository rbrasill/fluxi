// Papéis e capacidades do controle de acesso (decisões 178 e 179). Um papel é um pacote de capacidades: o servidor confere
// a capacidade, nunca o nome do papel, e a tela usa a mesma tabela para mostrar e esconder ações.

export type Papel = 'gestor' | 'editor' | 'colaborador' | 'leitor';
export type Capacidade = 'ver' | 'editar' | 'publicar' | 'conversas' | 'organizar' | 'entrevistas' | 'atribuir' | 'acessos';
/** Onde um papel é dado. */
export type TipoDeRecurso = 'organizacao' | 'area' | 'processo' | 'pop';

export const PAPEIS: { id: Papel; nome: string; resumo: string }[] = [
  { id: 'gestor', nome: 'Gestor', resumo: 'Tudo, inclusive acessos, estrutura e convites para a Maia.' },
  { id: 'editor', nome: 'Editor', resumo: 'Cria, edita e publica POPs, fluxogramas e regras.' },
  { id: 'colaborador', nome: 'Colaborador', resumo: 'Vê tudo e edita só o POP de que é responsável.' },
  { id: 'leitor', nome: 'Leitor', resumo: 'Só vê. Não abre as conversas de outras pessoas com a Maia.' },
];
export const NOME_DO_PAPEL = Object.fromEntries(PAPEIS.map((p) => [p.id, p.nome])) as Record<Papel, string>;
export const ehPapel = (x: unknown): x is Papel => typeof x === 'string' && x in NOME_DO_PAPEL;

export const CAPACIDADES: { id: Capacidade; nome: string }[] = [
  { id: 'ver', nome: 'Ver processos, POPs, fluxogramas e regras' },
  { id: 'editar', nome: 'Criar e editar POPs, fluxogramas, regras, gravações e arquivos' },
  { id: 'publicar', nome: 'Publicar e colocar páginas públicas no ar' },
  { id: 'conversas', nome: 'Ver as conversas de outras pessoas com a Maia' },
  { id: 'organizar', nome: 'Criar, mover, arquivar e excluir processos e áreas' },
  { id: 'entrevistas', nome: 'Convidar pessoas para conversas com a Maia' },
  { id: 'atribuir', nome: 'Escolher responsáveis pela criação, validação e confirmação' },
  { id: 'acessos', nome: 'Gerenciar acessos' },
];

/**
 * O que cada papel pode. Além do papel, quem é responsável pela criação de um POP edita e publica esse POP, e quem
 * valida vê esse POP, qualquer que seja o papel (o acesso nasce da atribuição, decisão 179).
 */
export const PACOTE: Record<Papel, Capacidade[]> = {
  gestor: ['ver', 'editar', 'publicar', 'conversas', 'organizar', 'entrevistas', 'atribuir', 'acessos'],
  editor: ['ver', 'editar', 'publicar', 'conversas'],
  colaborador: ['ver'],
  leitor: ['ver'],
};
export const pode = (papel: Papel | null | undefined, cap: Capacidade) => !!papel && PACOTE[papel].includes(cap);

const PESO: Record<Papel, number> = { gestor: 4, editor: 3, colaborador: 2, leitor: 1 };
/** O maior de dois papéis (entre grupos da mesma pessoa, no mesmo recurso). */
export const maiorPapel = (a: Papel | null | undefined, b: Papel | null | undefined): Papel | null =>
  !a ? b ?? null : !b ? a : PESO[a] >= PESO[b] ? a : b;

export const NOME_DO_RECURSO: Record<TipoDeRecurso, string> = { organizacao: 'Organização', area: 'Área', processo: 'Processo', pop: 'POP' };
/** O papel que o acesso padrão (o do grupo "Todas as pessoas") pode ter: nunca gestão. */
export const PAPEIS_DO_PADRAO: Papel[] = ['leitor', 'editor'];

/** O que a tela recebe sobre o acesso da pessoa logada a um recurso. */
export type MeuAcesso = {
  /** O controle por papéis está ligado (a migração 0039 foi aplicada). */
  ativo: boolean;
  papel: Papel | null;
  admin: boolean;
  pode: Capacidade[];
  /** Sem papel no processo, mas com algo dentro dele (um POP, as regras): vê a descrição e o fluxograma, para ter contexto. */
  contexto?: boolean;
  /** Vê as regras de negócio do processo (tem leitura nele ou é quem confirma as regras). */
  regras?: boolean;
};
