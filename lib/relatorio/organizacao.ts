import { abaDeTabela, type Aba, type Celula, type Coluna } from '@/lib/planilha/xlsx';

// O relatório da organização em Excel (decisão 272): o estado de hoje de tudo o que há nela, uma aba por assunto.
// Este arquivo só arruma os dados em abas; quem lê do banco é `lib/server/relatorio-da-organizacao.ts`. Todas as abas
// saem da mesma leitura, e os totais do Resumo são contados nas mesmas linhas das outras abas: o que o Resumo diz
// confere com o que se conta filtrando a aba.

/** Publicado; publicado, mas com alterações que ainda não foram publicadas; ou nunca publicado. */
export type Situacao = 'publicado' | 'alterado' | 'nao_publicado';
export const NOME_DA_SITUACAO: Record<Situacao, string> = { publicado: 'Publicado', alterado: 'Publicado, com alterações não publicadas', nao_publicado: 'Não publicado' };

export type AreaDoRelatorio = { id: string; nome: string; descricao: string; restrito: boolean; criado_em: string | null; atualizado_em: string | null };

export type ProcessoDoRelatorio = {
  id: string; area_id: string; codigo: string; nome: string; descricao: string;
  situacao: Situacao; arquivado: boolean; online: boolean; link: string | null;
  versao: string | null; publicado_em: string | null; publicado_por: string | null; primeira_publicacao_em: string | null; publicacoes: number;
  criado_em: string | null; criado_por: string | null; atualizado_em: string | null;
  /** O fluxograma "como é": de onde veio e quando foi mexido. Nulo: o processo não tem. */
  as_is: { origem: string; atualizado_em: string | null } | null;
  to_be: boolean;
  regras_confirmadas: number; regras_sugeridas: number; confirma_regras: string | null;
  anteriores: string[]; posteriores: string[]; sem_anterior: boolean; sem_posterior: boolean;
  conversas: number; restrito: boolean;
};

export type PopDoRelatorio = {
  id: string; processo_id: string; codigo: string; identificacao: string; nome: string;
  situacao: Situacao; arquivado: boolean; online: boolean; link: string | null;
  versao: string | null; publicado_em: string | null; publicado_por: string | null; primeira_publicacao_em: string | null; publicacoes: number;
  responsavel: string | null; criado_por: string | null; validador: string | null; validado_em: string | null; validado_versao: string | null;
  executor: string; envolvidos: string[]; tempo: string; frequencia: string;
  etapas: number; passos: number; passos_com_imagem: number; arquivos: number; gravacoes: number;
  criado_em: string | null; editado_em: string | null; editado_por: string | null; restrito: boolean;
};

export type VersaoDoRelatorio = { documento: 'processo' | 'pop'; id: string; versao: string; tipo: string; o_que_mudou: string; publicado_por: string; publicado_em: string | null };

export type PessoaDoRelatorio = {
  nome: string; email: string; cargo: string; nivel: string;
  pops_responsavel: number; pops_valida: number; pops_criados: number; processos_confirma: number; publicacoes: number; conversas: number;
};

export type AcessoDoRelatorio = {
  nivel: 'Organização' | 'Área' | 'Processo' | 'POP';
  area: string; processo: string; pop: string;
  titular: string; tipo_do_titular: 'Pessoa' | 'Grupo'; email: string; pessoas_no_grupo: number | null;
  papel: string; origem: string;
};

export type DadosDoRelatorio = {
  organizacao: string;
  gerado_em: string; gerado_por: string | null;
  /** A pessoa não vê tudo na organização: o relatório traz só o que ela vê. */
  parcial: boolean;
  areas: AreaDoRelatorio[]; processos: ProcessoDoRelatorio[]; pops: PopDoRelatorio[]; versoes: VersaoDoRelatorio[];
  pessoas: PessoaDoRelatorio[];
  /** Nulo: quem baixou não gerencia os acessos da organização (a aba não sai). */
  acessos: AcessoDoRelatorio[] | null;
};

const data = (iso: string | null | undefined) => (iso ? new Date(iso) : null);
const simNao = (x: boolean) => (x ? 'Sim' : 'Não');
const ordem = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
const NOME_DA_ORIGEM: Record<string, string> = { ia: 'Gerado pela Maia', manual: 'Desenhado à mão', modelo: 'A partir de um modelo' };
const NOME_DO_TIPO: Record<string, string> = { primeira: 'Primeira versão', correcao: 'Correção', ajuste: 'Ajuste', mudanca: 'Mudança' };

/** A situação como sai na planilha: o arquivado vem primeiro, porque é o que tira o documento de circulação. */
const situacao = (x: { situacao: Situacao; arquivado: boolean }) => (x.arquivado ? 'Arquivado' : NOME_DA_SITUACAO[x.situacao]);
/** A página pública: só existe para o que foi publicado. */
const pagina = (x: { situacao: Situacao; arquivado: boolean; online: boolean }) => (x.situacao === 'nao_publicado' ? 'Sem página pública' : x.online && !x.arquivado ? 'Online' : 'Offline');
const validacao = (p: PopDoRelatorio) => {
  if (p.validado_em) return p.validado_versao && p.versao && p.validado_versao !== p.versao ? `Validado na versão ${p.validado_versao}` : 'Validado';
  if (p.situacao === 'nao_publicado') return p.validador ? 'Aguardando a publicação' : 'Sem validador';
  return p.validador ? 'Aguardando a validação' : 'Sem validador';
};

/** Os números de um conjunto de processos ou de POPs. Os arquivados ficam fora de tudo, menos da própria contagem. */
export function contar(itens: { situacao: Situacao; arquivado: boolean; online: boolean }[]) {
  const ativos = itens.filter((x) => !x.arquivado);
  const publicados = ativos.filter((x) => x.situacao !== 'nao_publicado');
  return {
    ativos: ativos.length,
    publicados: publicados.length,
    em_dia: ativos.filter((x) => x.situacao === 'publicado').length,
    alterados: ativos.filter((x) => x.situacao === 'alterado').length,
    nao_publicados: ativos.filter((x) => x.situacao === 'nao_publicado').length,
    online: publicados.filter((x) => x.online).length,
    offline: publicados.filter((x) => !x.online).length,
    arquivados: itens.length - ativos.length,
  };
}

/** As abas do relatório, na ordem em que aparecem. */
export function montarRelatorio(d: DadosDoRelatorio): Aba[] {
  const areas = [...d.areas].sort((a, b) => ordem(a.nome, b.nome));
  const areaDe = new Map(areas.map((a) => [a.id, a]));
  const nomeDaArea = (id: string) => areaDe.get(id)?.nome ?? '';
  // Tudo na mesma ordem em todas as abas: área, processo, POP. Os arquivados no fim do seu grupo.
  const processos = [...d.processos].sort((a, b) => ordem(nomeDaArea(a.area_id), nomeDaArea(b.area_id)) || Number(a.arquivado) - Number(b.arquivado) || ordem(a.nome, b.nome) || ordem(a.codigo, b.codigo));
  const processoDe = new Map(processos.map((p) => [p.id, p]));
  const posicao = new Map(processos.map((p, i) => [p.id, i]));
  const pops = [...d.pops].sort((a, b) => (posicao.get(a.processo_id) ?? 0) - (posicao.get(b.processo_id) ?? 0) || Number(a.arquivado) - Number(b.arquivado) || ordem(a.identificacao || a.nome, b.identificacao || b.nome) || ordem(a.nome, b.nome) || ordem(a.codigo, b.codigo));
  const popDe = new Map(pops.map((p) => [p.id, p]));
  const popsDoProcesso = new Map<string, PopDoRelatorio[]>();
  for (const p of pops) popsDoProcesso.set(p.processo_id, [...(popsDoProcesso.get(p.processo_id) ?? []), p]);
  const processosDaArea = new Map<string, ProcessoDoRelatorio[]>();
  for (const p of processos) processosDaArea.set(p.area_id, [...(processosDaArea.get(p.area_id) ?? []), p]);
  const popsDaArea = (id: string) => (processosDaArea.get(id) ?? []).flatMap((p) => popsDoProcesso.get(p.id) ?? []);

  // --- Resumo -----------------------------------------------------------------------------------------------------
  const np = contar(processos), no = contar(pops);
  const parte = (n: number, total: number): Celula => (total ? { v: n / total, e: 'percentual' } : null);
  const secao = (titulo: string): Celula[] => [{ v: titulo, e: 'secao' }, { v: null, e: 'secao' }, { v: null, e: 'secao' }];
  const linhasDe = (n: ReturnType<typeof contar>, nome: string): Celula[][] => [
    [`${nome} ativos`, { v: n.ativos, e: 'inteiro' }],
    ['Publicados', { v: n.publicados, e: 'inteiro' }, parte(n.publicados, n.ativos)],
    ['   Em dia com a versão publicada', { v: n.em_dia, e: 'inteiro' }, parte(n.em_dia, n.ativos)],
    ['   Com alterações não publicadas', { v: n.alterados, e: 'inteiro' }, parte(n.alterados, n.ativos)],
    ['Não publicados', { v: n.nao_publicados, e: 'inteiro' }, parte(n.nao_publicados, n.ativos)],
    ['Página pública online', { v: n.online, e: 'inteiro' }, parte(n.online, n.ativos)],
    ['Página pública offline (publicado, fora do ar)', { v: n.offline, e: 'inteiro' }, parte(n.offline, n.ativos)],
    ['Arquivados (fora das contas acima)', { v: n.arquivados, e: 'inteiro' }],
  ];
  const cabecalhoDasAreas = ['Área', 'Processos ativos', 'Processos publicados', 'POPs ativos', 'POPs publicados', 'POPs com alterações não publicadas', 'POPs não publicados', 'POPs online', '% de POPs publicados'];
  const porArea = areas.map((a): Celula[] => {
    const p = contar(processosDaArea.get(a.id) ?? []), o = contar(popsDaArea(a.id));
    return [a.nome, ...[p.ativos, p.publicados, o.ativos, o.publicados, o.alterados, o.nao_publicados, o.online].map((v): Celula => ({ v, e: 'inteiro' })), parte(o.publicados, o.ativos)];
  });
  const resumo: Aba = {
    nome: 'Resumo',
    larguras: [46, 20, 20, 14, 16, 22, 20, 14, 18],
    linhas: [
      [{ v: `Relatório da organização: ${d.organizacao}`, e: 'titulo' }],
      [{ v: 'Gerado em', e: 'rotulo' }, { v: data(d.gerado_em), e: 'datahora' }],
      ...(d.gerado_por ? [[{ v: 'Gerado por', e: 'rotulo' as const }, d.gerado_por]] : []),
      [{ v: d.parcial ? 'Este relatório traz só as áreas, os processos e os POPs que a pessoa que o gerou pode ver.' : 'Retrato do momento em que o arquivo foi gerado. Todas as abas saem da mesma leitura.', e: 'suave' }],
      [],
      secao('Estrutura'),
      ['Áreas', { v: areas.length, e: 'inteiro' }],
      ['Processos (com os arquivados)', { v: processos.length, e: 'inteiro' }],
      ['POPs (com os arquivados)', { v: pops.length, e: 'inteiro' }],
      ['Pessoas envolvidas', { v: d.pessoas.length, e: 'inteiro' }],
      [],
      secao('Processos'), ...linhasDe(np, 'Processos'),
      ['Com fluxograma "como é"', { v: processos.filter((p) => !p.arquivado && p.as_is).length, e: 'inteiro' }, parte(processos.filter((p) => !p.arquivado && p.as_is).length, np.ativos)],
      ['Sem nenhum POP', { v: processos.filter((p) => !p.arquivado && !(popsDoProcesso.get(p.id) ?? []).some((o) => !o.arquivado)).length, e: 'inteiro' }],
      [],
      secao('POPs'), ...linhasDe(no, 'POPs'),
      ['Validados', { v: pops.filter((p) => !p.arquivado && p.validado_em).length, e: 'inteiro' }, parte(pops.filter((p) => !p.arquivado && p.validado_em).length, no.ativos)],
      ['Sem responsável pela criação', { v: pops.filter((p) => !p.arquivado && !p.responsavel).length, e: 'inteiro' }],
      [],
      secao('Por área'),
      cabecalhoDasAreas.map((v): Celula => ({ v, e: 'cabecalho' })),
      ...porArea,
    ],
  };

  // --- Áreas ------------------------------------------------------------------------------------------------------
  const colunasDasAreas: Coluna<AreaDoRelatorio>[] = [
    { titulo: 'Área', largura: 32, valor: (a) => a.nome },
    { titulo: 'Descrição', largura: 50, tipo: 'longo', valor: (a) => a.descricao },
    { titulo: 'Processos ativos', largura: 12, tipo: 'inteiro', valor: (a) => contar(processosDaArea.get(a.id) ?? []).ativos },
    { titulo: 'Processos publicados', largura: 13, tipo: 'inteiro', valor: (a) => contar(processosDaArea.get(a.id) ?? []).publicados },
    { titulo: 'Processos arquivados', largura: 13, tipo: 'inteiro', valor: (a) => contar(processosDaArea.get(a.id) ?? []).arquivados },
    { titulo: 'POPs ativos', largura: 10, tipo: 'inteiro', valor: (a) => contar(popsDaArea(a.id)).ativos },
    { titulo: 'POPs publicados', largura: 12, tipo: 'inteiro', valor: (a) => contar(popsDaArea(a.id)).publicados },
    { titulo: 'POPs arquivados', largura: 12, tipo: 'inteiro', valor: (a) => contar(popsDaArea(a.id)).arquivados },
    { titulo: 'Acesso restrito', largura: 10, valor: (a) => simNao(a.restrito) },
    { titulo: 'Criada em', largura: 17, tipo: 'datahora', valor: (a) => data(a.criado_em) },
    { titulo: 'Atualizada em', largura: 17, tipo: 'datahora', valor: (a) => data(a.atualizado_em) },
  ];

  // --- Processos --------------------------------------------------------------------------------------------------
  const ligados = (nomes: string[], sem: boolean) => (nomes.length ? nomes.join('; ') : sem ? 'Não tem (sinalizado)' : '');
  const colunasDosProcessos: Coluna<ProcessoDoRelatorio>[] = [
    { titulo: 'Área', largura: 26, valor: (p) => nomeDaArea(p.area_id) },
    { titulo: 'Código do processo', largura: 18, valor: (p) => p.codigo },
    { titulo: 'Processo', largura: 40, valor: (p) => p.nome },
    { titulo: 'Situação', largura: 24, valor: situacao },
    { titulo: 'Página pública', largura: 16, valor: pagina },
    { titulo: 'Versão publicada', largura: 11, valor: (p) => p.versao },
    { titulo: 'Última publicação', largura: 17, tipo: 'datahora', valor: (p) => data(p.publicado_em) },
    { titulo: 'Publicado por', largura: 24, valor: (p) => p.publicado_por },
    { titulo: 'Primeira publicação', largura: 17, tipo: 'datahora', valor: (p) => data(p.primeira_publicacao_em) },
    { titulo: 'Publicações', largura: 11, tipo: 'inteiro', valor: (p) => p.publicacoes },
    { titulo: 'POPs ativos', largura: 9, tipo: 'inteiro', valor: (p) => contar(popsDoProcesso.get(p.id) ?? []).ativos },
    { titulo: 'POPs publicados', largura: 11, tipo: 'inteiro', valor: (p) => contar(popsDoProcesso.get(p.id) ?? []).publicados },
    { titulo: 'Fluxograma "como é"', largura: 20, valor: (p) => (p.as_is ? NOME_DA_ORIGEM[p.as_is.origem] ?? 'Sim' : 'Não tem') },
    { titulo: 'Fluxograma atualizado em', largura: 17, tipo: 'datahora', valor: (p) => data(p.as_is?.atualizado_em) },
    { titulo: 'Fluxograma "como deve ser"', largura: 14, valor: (p) => simNao(p.to_be) },
    { titulo: 'Regras confirmadas', largura: 11, tipo: 'inteiro', valor: (p) => p.regras_confirmadas },
    { titulo: 'Regras sugeridas', largura: 10, tipo: 'inteiro', valor: (p) => p.regras_sugeridas },
    { titulo: 'Quem confirma as regras', largura: 24, valor: (p) => p.confirma_regras },
    { titulo: 'Processos anteriores', largura: 34, tipo: 'longo', valor: (p) => ligados(p.anteriores, p.sem_anterior) },
    { titulo: 'Processos posteriores', largura: 34, tipo: 'longo', valor: (p) => ligados(p.posteriores, p.sem_posterior) },
    { titulo: 'Conversas com a Maia', largura: 11, tipo: 'inteiro', valor: (p) => p.conversas },
    { titulo: 'Criado por', largura: 24, valor: (p) => p.criado_por },
    { titulo: 'Criado em', largura: 17, tipo: 'datahora', valor: (p) => data(p.criado_em) },
    { titulo: 'Atualizado em', largura: 17, tipo: 'datahora', valor: (p) => data(p.atualizado_em) },
    { titulo: 'Acesso restrito', largura: 10, valor: (p) => simNao(p.restrito) },
    { titulo: 'Endereço da página pública', largura: 44, valor: (p) => p.link },
    { titulo: 'Descrição', largura: 60, tipo: 'longo', valor: (p) => p.descricao },
  ];

  // --- POPs -------------------------------------------------------------------------------------------------------
  const doPop = (p: PopDoRelatorio) => processoDe.get(p.processo_id);
  const colunasDosPops: Coluna<PopDoRelatorio>[] = [
    { titulo: 'Área', largura: 26, valor: (p) => nomeDaArea(doPop(p)?.area_id ?? '') },
    { titulo: 'Processo', largura: 36, valor: (p) => doPop(p)?.nome },
    { titulo: 'Código do processo', largura: 18, valor: (p) => doPop(p)?.codigo },
    { titulo: 'Código do POP', largura: 18, valor: (p) => p.codigo },
    { titulo: 'Identificação', largura: 13, valor: (p) => p.identificacao },
    { titulo: 'POP', largura: 44, valor: (p) => p.nome },
    { titulo: 'Situação', largura: 24, valor: situacao },
    { titulo: 'Página pública', largura: 16, valor: pagina },
    { titulo: 'Versão publicada', largura: 11, valor: (p) => p.versao },
    { titulo: 'Última publicação', largura: 17, tipo: 'datahora', valor: (p) => data(p.publicado_em) },
    { titulo: 'Publicado por', largura: 24, valor: (p) => p.publicado_por },
    { titulo: 'Primeira publicação', largura: 17, tipo: 'datahora', valor: (p) => data(p.primeira_publicacao_em) },
    { titulo: 'Publicações', largura: 11, tipo: 'inteiro', valor: (p) => p.publicacoes },
    { titulo: 'Responsável pela criação', largura: 24, valor: (p) => p.responsavel },
    { titulo: 'Criado por', largura: 24, valor: (p) => p.criado_por },
    { titulo: 'Quem valida', largura: 24, valor: (p) => p.validador },
    { titulo: 'Validação', largura: 24, valor: validacao },
    { titulo: 'Validado em', largura: 17, tipo: 'datahora', valor: (p) => data(p.validado_em) },
    { titulo: 'Executor', largura: 26, valor: (p) => p.executor },
    { titulo: 'Áreas e cargos envolvidos', largura: 40, tipo: 'longo', valor: (p) => p.envolvidos.join('; ') },
    { titulo: 'Tempo de execução', largura: 20, valor: (p) => p.tempo },
    { titulo: 'Frequência', largura: 20, valor: (p) => p.frequencia },
    { titulo: 'Etapas', largura: 8, tipo: 'inteiro', valor: (p) => p.etapas },
    { titulo: 'Passos', largura: 8, tipo: 'inteiro', valor: (p) => p.passos },
    { titulo: 'Passos com imagem', largura: 10, tipo: 'inteiro', valor: (p) => p.passos_com_imagem },
    { titulo: 'Arquivos anexados', largura: 10, tipo: 'inteiro', valor: (p) => p.arquivos },
    { titulo: 'Gravações de tela', largura: 10, tipo: 'inteiro', valor: (p) => p.gravacoes },
    { titulo: 'Última edição', largura: 17, tipo: 'datahora', valor: (p) => data(p.editado_em) },
    { titulo: 'Editado por', largura: 24, valor: (p) => p.editado_por },
    { titulo: 'Criado em', largura: 17, tipo: 'datahora', valor: (p) => data(p.criado_em) },
    { titulo: 'Acesso restrito', largura: 10, valor: (p) => simNao(p.restrito) },
    { titulo: 'Endereço da página pública', largura: 44, valor: (p) => p.link },
  ];

  // --- Versões: uma linha por publicação, da mais nova para a mais antiga dentro de cada documento -----------------
  const versoes = d.versoes
    .map((v) => {
      const pop = v.documento === 'pop' ? popDe.get(v.id) : undefined;
      const processo = v.documento === 'processo' ? processoDe.get(v.id) : pop ? processoDe.get(pop.processo_id) : undefined;
      return { v, pop, processo };
    })
    .filter((x) => x.processo && (x.v.documento === 'processo' || x.pop))
    .sort((a, b) => (posicao.get(a.processo!.id) ?? 0) - (posicao.get(b.processo!.id) ?? 0) || Number(!!a.pop) - Number(!!b.pop)
      || ordem(a.pop?.identificacao || a.pop?.nome || '', b.pop?.identificacao || b.pop?.nome || '') || ordem(a.pop?.id ?? '', b.pop?.id ?? '') || ordem(b.v.versao, a.v.versao));
  type LinhaDeVersao = (typeof versoes)[number];
  const colunasDasVersoes: Coluna<LinhaDeVersao>[] = [
    { titulo: 'Área', largura: 26, valor: (x) => nomeDaArea(x.processo!.area_id) },
    { titulo: 'Processo', largura: 36, valor: (x) => x.processo!.nome },
    { titulo: 'Documento', largura: 11, valor: (x) => (x.pop ? 'POP' : 'Processo') },
    { titulo: 'Código', largura: 18, valor: (x) => x.pop?.codigo ?? x.processo!.codigo },
    { titulo: 'Nome', largura: 44, valor: (x) => x.pop?.nome ?? x.processo!.nome },
    { titulo: 'Versão', largura: 9, valor: (x) => x.v.versao },
    { titulo: 'Em vigor', largura: 9, valor: (x) => simNao(x.v.versao === (x.pop ?? x.processo!).versao) },
    { titulo: 'Tipo de alteração', largura: 16, valor: (x) => NOME_DO_TIPO[x.v.tipo] ?? x.v.tipo },
    { titulo: 'O que mudou', largura: 60, tipo: 'longo', valor: (x) => x.v.o_que_mudou },
    { titulo: 'Publicado por', largura: 24, valor: (x) => x.v.publicado_por },
    { titulo: 'Publicado em', largura: 17, tipo: 'datahora', valor: (x) => data(x.v.publicado_em) },
  ];

  // --- Pessoas e acessos ------------------------------------------------------------------------------------------
  const colunasDasPessoas: Coluna<PessoaDoRelatorio>[] = [
    { titulo: 'Pessoa', largura: 30, valor: (p) => p.nome },
    { titulo: 'E-mail', largura: 34, valor: (p) => p.email },
    { titulo: 'Cargo', largura: 26, valor: (p) => p.cargo },
    { titulo: 'Nível na plataforma', largura: 16, valor: (p) => p.nivel },
    { titulo: 'POPs em que é responsável pela criação', largura: 16, tipo: 'inteiro', valor: (p) => p.pops_responsavel },
    { titulo: 'POPs que valida', largura: 11, tipo: 'inteiro', valor: (p) => p.pops_valida },
    { titulo: 'POPs que criou', largura: 11, tipo: 'inteiro', valor: (p) => p.pops_criados },
    { titulo: 'Processos em que confirma as regras', largura: 16, tipo: 'inteiro', valor: (p) => p.processos_confirma },
    { titulo: 'Publicações feitas', largura: 12, tipo: 'inteiro', valor: (p) => p.publicacoes },
    { titulo: 'Conversas com a Maia', largura: 12, tipo: 'inteiro', valor: (p) => p.conversas },
  ];
  const colunasDosAcessos: Coluna<AcessoDoRelatorio>[] = [
    { titulo: 'Onde', largura: 14, valor: (a) => a.nivel },
    { titulo: 'Área', largura: 26, valor: (a) => a.area },
    { titulo: 'Processo', largura: 36, valor: (a) => a.processo },
    { titulo: 'POP', largura: 40, valor: (a) => a.pop },
    { titulo: 'Quem', largura: 30, valor: (a) => a.titular },
    { titulo: 'Pessoa ou grupo', largura: 11, valor: (a) => a.tipo_do_titular },
    { titulo: 'E-mail', largura: 34, valor: (a) => a.email },
    { titulo: 'Pessoas no grupo', largura: 10, tipo: 'inteiro', valor: (a) => a.pessoas_no_grupo },
    { titulo: 'Papel', largura: 14, valor: (a) => a.papel },
    { titulo: 'De onde vem', largura: 30, valor: (a) => a.origem },
  ];
  const NIVEL = ['Organização', 'Área', 'Processo', 'POP'];
  const acessos = d.acessos && [...d.acessos].sort((a, b) => ordem(a.area, b.area) || ordem(a.processo, b.processo) || ordem(a.pop, b.pop) || NIVEL.indexOf(a.nivel) - NIVEL.indexOf(b.nivel) || ordem(a.titular, b.titular));

  return [
    resumo,
    abaDeTabela('Áreas', colunasDasAreas, areas),
    abaDeTabela('Processos', colunasDosProcessos, processos),
    abaDeTabela('POPs', colunasDosPops, pops),
    abaDeTabela('Versões', colunasDasVersoes, versoes),
    abaDeTabela('Pessoas', colunasDasPessoas, [...d.pessoas].sort((a, b) => ordem(a.nome, b.nome))),
    ...(acessos ? [abaDeTabela('Acessos', colunasDosAcessos, acessos)] : []),
  ];
}

/** O nome do arquivo: "Relatório - Organização - 2026-12-17.xlsx". */
export function nomeDoArquivo(organizacao: string, geradoEm: string) {
  const dia = new Date(geradoEm).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  return `Relatório - ${organizacao.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)} - ${dia}.xlsx`;
}
