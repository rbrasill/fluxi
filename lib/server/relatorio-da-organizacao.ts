import 'server-only';
import { NOME_DO_PAPEL, type Papel, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { gerarXlsx } from '@/lib/planilha/xlsx';
import type { ConteudoPop, Historico } from '@/lib/pop/schema';
import { textoDaFrequencia, textoDoTempo } from '@/lib/pop/tempo';
import { montarRelatorio, nomeDoArquivo, type AcessoDoRelatorio, type DadosDoRelatorio, type PessoaDoRelatorio, type Situacao, type VersaoDoRelatorio } from '@/lib/relatorio/organizacao';
import { textoDaVersao } from '@/lib/versao';
import { acessosAtivos, type Acesso } from './acesso';
import * as anexos from './anexos';
import * as conexoes from './conexoes';
import { ErroApi } from './http';
import { emParalelo } from './paralelo';
import type { Pessoa } from './login';
import { comAlteracoesNaoPublicadas } from './pops';
import { lerEtapas, paraPublicar } from '@/lib/processo/etapas';
import { temEtapas } from './etapas-guardadas';
import { hashDoProcesso } from './processos';
import { TENANT_PADRAO, supabase } from './supabase';

// O relatório da organização em Excel (decisão 272): lê do banco o estado de hoje de tudo o que há na organização e
// entrega os dados prontos para `montarRelatorio`. Uma leitura só, em poucas consultas grandes (por lotes de ids e
// paginadas, porque o banco devolve no máximo 1.000 linhas por vez), em vez de uma consulta por processo ou por POP.

const LOTE = 150; // ids por consulta: cabe no endereço do pedido
const PAGINA = 1000;
type ErroDoBanco = { code?: string; message?: string } | null;
const semTabela = (e: ErroDoBanco) => !!e && (e.code === '42P01' || e.code === 'PGRST205');

/**
 * Todas as linhas da tabela em que `coluna` é um dos `ids` (sem `coluna`: a tabela toda), paginando até o fim.
 * `ordem` precisa identificar a linha, para a paginação não repetir nem pular nada. `opcional`: a tabela que pode
 * ainda não existir no banco vem vazia.
 */
async function ler<T>(tabela: string, campos: string, em: { coluna: string; ids: string[] } | null, o: { ordem?: string[]; opcional?: boolean; filtro?: Record<string, string> } = {}): Promise<T[]> {
  const lotes = em ? Array.from({ length: Math.ceil(em.ids.length / LOTE) }, (_, i) => em.ids.slice(i * LOTE, (i + 1) * LOTE)) : [null];
  const linhas: T[] = [];
  let falta = false;
  await emParalelo(lotes, 6, async (lote) => {
    for (let de = 0; !falta; de += PAGINA) {
      let q = supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO);
      if (lote) q = q.in(em!.coluna, lote);
      for (const [c, v] of Object.entries(o.filtro ?? {})) q = q.eq(c, v);
      for (const c of o.ordem ?? ['id']) q = q.order(c);
      const { data, error } = await q.range(de, de + PAGINA - 1);
      if (error) { if (o.opcional && semTabela(error)) { falta = true; return; } throw error; }
      linhas.push(...((data ?? []) as unknown as T[]));
      if ((data ?? []).length < PAGINA) break;
    }
  });
  if (falta) return [];
  return linhas;
}

type LinhaDoProcesso = {
  id: string; codigo: string; nome: string; descricao: string | null; area_id: string; arquivado_em: string | null; link_publico: string; link_publico_ativo: boolean;
  publicado_em: string | null; criado_em: string; atualizado_em: string; criado_por_id: string | null; restrito: boolean | null; confirmador_regras_id: string | null; publicacao_hash: string | null;
};
type LinhaDoPop = {
  id: string; codigo: string; identificacao: string; nome: string; versao: string; status: string; autor: string; processo_id: string; arquivado_em: string | null;
  link_publico: string; link_publico_ativo: boolean; publicado_em: string | null; criado_em: string; criado_por_id: string | null; responsavel_id: string | null;
  validador_id: string | null; validado_em: string | null; validado_versao: string | null; restrito: boolean | null; editado_por_id: string | null; editado_em: string | null;
  conteudo: ConteudoPop; publicacao_hash: string | null; publicacao_v: string | null; publicacao_versao: string | null; publicacao_historico: Historico[] | null;
};
type LinhaDeVersao = { maior: number; menor: number; correcao: number; tipo: string; o_que_mudou: string; publicado_por: string; publicado_por_id: string | null; publicado_em: string };
const VERSAO = 'maior, menor, correcao, tipo, o_que_mudou, publicado_por, publicado_por_id, publicado_em';

/** As versões de cada documento, da mais nova para a mais antiga. */
function porDocumento<T extends LinhaDeVersao>(linhas: T[], dono: (l: T) => string) {
  const mapa = new Map<string, T[]>();
  for (const l of linhas) mapa.set(dono(l), [...(mapa.get(dono(l)) ?? []), l]);
  for (const lista of mapa.values()) lista.sort((a, b) => b.maior - a.maior || b.menor - a.menor || b.correcao - a.correcao);
  return mapa;
}
const contarPor = <T>(linhas: T[], chave: (l: T) => string | null | undefined) => {
  const mapa = new Map<string, number>();
  for (const l of linhas) { const k = chave(l); if (k) mapa.set(k, (mapa.get(k) ?? 0) + 1); }
  return mapa;
};

/**
 * Os dados do relatório da organização, só com o que a pessoa pode ver. `origem` é o endereço do INCFlow
 * ("https://…"), para montar os endereços das páginas públicas.
 */
export async function dadosDoRelatorio(organizacaoId: string, acesso: Acesso, origem: string): Promise<DadosDoRelatorio> {
  const db = supabase();
  const { data: org, error } = await db.from('organizacoes').select('id, nome').eq('tenant_id', TENANT_PADRAO).eq('id', organizacaoId).maybeSingle();
  if (error) throw error;
  if (!org) throw new ErroApi(404, 'Organização não encontrada');
  const gerado_em = new Date().toISOString();

  // A estrutura: áreas, processos e POPs, já sem o que a pessoa não vê.
  const todasAsAreas = await ler<{ id: string; nome: string; descricao: string | null; restrito: boolean | null; criado_em: string; atualizado_em: string }>('areas', 'id, nome, descricao, restrito, criado_em, atualizado_em', { coluna: 'organizacao_id', ids: [organizacaoId] });
  const areas = todasAsAreas.filter((a) => acesso.visivel('area', a.id));
  const todosOsProcessos = await ler<LinhaDoProcesso>('processos',
    'id, codigo, nome, descricao, area_id, arquivado_em, link_publico, link_publico_ativo, publicado_em, criado_em, atualizado_em, criado_por_id, restrito, confirmador_regras_id, publicacao_hash:publicacao->>versao_hash',
    { coluna: 'area_id', ids: areas.map((a) => a.id) });
  const processos = todosOsProcessos.filter((p) => acesso.visivel('processo', p.id));
  const idsDosProcessos = processos.map((p) => p.id);
  const todosOsPops = await ler<LinhaDoPop>('pops',
    'id, codigo, identificacao, nome, versao, status, autor, processo_id, arquivado_em, link_publico, link_publico_ativo, publicado_em, criado_em, criado_por_id, responsavel_id, validador_id, validado_em, validado_versao, restrito, editado_por_id, editado_em, conteudo, publicacao_hash:publicacao->>versao_hash, publicacao_v:publicacao->>hash_v, publicacao_versao:publicacao->>versao, publicacao_historico:publicacao->historico',
    { coluna: 'processo_id', ids: idsDosProcessos });
  const pops = todosOsPops.filter((p) => acesso.total || !acesso.ativo || !!acesso.papel('pop', p.id));
  const idsDosPops = pops.map((p) => p.id);
  const parcial = areas.length < todasAsAreas.length || processos.length < todosOsProcessos.length || pops.length < todosOsPops.length;

  // O resto, de uma vez.
  const publicados = processos.filter((p) => p.publicado_em);
  const [versoesDosPops, versoesDosProcessos, fluxogramas, desenhos, gravacoes, conversas, regras, arquivos, ligados, pessoas, etapas] = await Promise.all([
    ler<LinhaDeVersao & { pop_id: string }>('pop_versoes', `pop_id, ${VERSAO}`, { coluna: 'pop_id', ids: idsDosPops }, { opcional: true }),
    ler<LinhaDeVersao & { processo_id: string }>('processo_versoes', `processo_id, ${VERSAO}`, { coluna: 'processo_id', ids: idsDosProcessos }, { opcional: true }),
    ler<{ id: string; processo_id: string; tipo: string | null; origem: string; nome: string; atualizado_em: string }>('fluxogramas', 'id, processo_id, tipo, origem, nome, atualizado_em', { coluna: 'processo_id', ids: idsDosProcessos }),
    // O desenho só dos processos publicados: entra na conta das alterações não publicadas.
    ler<{ processo_id: string; xml: string | null }>('fluxogramas', 'id, processo_id, xml', { coluna: 'processo_id', ids: publicados.map((p) => p.id) }, { filtro: { tipo: 'as_is' } }),
    ler<{ pop_id: string | null }>('gravacoes', 'id, pop_id', { coluna: 'pop_id', ids: idsDosPops }),
    ler<{ processo_id: string; entrevistado_id: string | null; arquivado_em: string | null }>('entrevistas', 'id, processo_id, entrevistado_id, arquivado_em', { coluna: 'processo_id', ids: idsDosProcessos }, { opcional: true }),
    ler<{ processo_id: string; situacao: string }>('regras', 'id, processo_id, situacao', { coluna: 'processo_id', ids: idsDosProcessos }, { opcional: true }),
    anexos.dosPops(idsDosPops),
    conexoes.dosProcessos(idsDosProcessos),
    ler<{ id: string; nome: string; email: string; nivel: Pessoa['nivel']; cargo: string | null }>('pessoas', 'id, nome, email, nivel, cargo', null),
    // As etapas em texto (decisão 299) também entram nessa conta.
    temEtapas().then((tem) => (tem ? ler<{ id: string; etapas: unknown }>('processos', 'id, etapas', { coluna: 'id', ids: publicados.map((p) => p.id) }) : [])),
  ]);
  const pessoa = new Map(pessoas.map((p) => [p.id, p]));
  const nome = (id: string | null | undefined) => (id ? pessoa.get(id)?.nome ?? null : null);
  const area = new Map(areas.map((a) => [a.id, a]));
  const processo = new Map(processos.map((p) => [p.id, p]));

  // Processos
  const versoesDoProcesso = porDocumento(versoesDosProcessos, (v) => v.processo_id);
  const asIs = new Map(fluxogramas.filter((f) => (f.tipo ?? 'as_is') === 'as_is').map((f) => [f.processo_id, f]));
  const toBe = new Set(fluxogramas.filter((f) => f.tipo === 'to_be').map((f) => f.processo_id));
  const desenho = new Map(desenhos.map((f) => [f.processo_id, f.xml]));
  const etapasDe = new Map(etapas.map((p) => [p.id, paraPublicar(lerEtapas(p.etapas)?.etapas)]));
  const conversasAtivas = conversas.filter((c) => !c.arquivado_em);
  const conversasDoProcesso = contarPor(conversasAtivas, (c) => c.processo_id);
  const confirmadas = contarPor(regras.filter((r) => r.situacao === 'confirmada'), (r) => r.processo_id);
  const sugeridas = contarPor(regras.filter((r) => r.situacao === 'sugerida'), (r) => r.processo_id);
  const arquivado = (p: { arquivado_em: string | null }) => !!p.arquivado_em;
  const processosDoRelatorio = processos.map((p) => {
    const vs = versoesDoProcesso.get(p.id) ?? [];
    const fluxo = asIs.get(p.id);
    const c = ligados?.get(p.id) ?? null;
    // A mesma conta da página do processo (decisão 129): o que está lá é diferente do que foi publicado.
    const situacao: Situacao = !p.publicado_em ? 'nao_publicado'
      : p.publicacao_hash !== hashDoProcesso({ nome: p.nome, descricao: p.descricao }, fluxo ? { nome: fluxo.nome, xml: desenho.get(p.id) ?? '' } : null, conexoes.paraHash(c), etapasDe.get(p.id)) ? 'alterado' : 'publicado';
    const online = !!p.publicado_em && p.link_publico_ativo;
    return {
      id: p.id, area_id: p.area_id, codigo: p.codigo, nome: p.nome, descricao: p.descricao ?? '',
      situacao, arquivado: arquivado(p), online, link: online && !arquivado(p) ? `${origem}/pr/${p.link_publico}` : null,
      versao: vs[0] ? textoDaVersao([vs[0].maior, vs[0].menor, vs[0].correcao]) : null,
      publicado_em: vs[0]?.publicado_em ?? p.publicado_em, publicado_por: vs[0]?.publicado_por || null,
      primeira_publicacao_em: vs.at(-1)?.publicado_em ?? p.publicado_em, publicacoes: vs.length,
      criado_em: p.criado_em, criado_por: nome(p.criado_por_id), atualizado_em: p.atualizado_em,
      as_is: fluxo ? { origem: fluxo.origem, atualizado_em: fluxo.atualizado_em } : null, to_be: toBe.has(p.id),
      regras_confirmadas: confirmadas.get(p.id) ?? 0, regras_sugeridas: sugeridas.get(p.id) ?? 0, confirma_regras: nome(p.confirmador_regras_id),
      anteriores: (c?.anteriores ?? []).map((x) => x.nome), posteriores: (c?.posteriores ?? []).map((x) => x.nome), sem_anterior: !!c?.sem_anterior, sem_posterior: !!c?.sem_posterior,
      conversas: conversasDoProcesso.get(p.id) ?? 0, restrito: !!p.restrito,
    };
  });

  // POPs. A "Área" do documento é sempre o nome atual da área do processo (decisão 137): entra na conta das alterações.
  const comArea = pops.map((p) => { const a = area.get(processo.get(p.processo_id)?.area_id ?? '')?.nome; return a ? { ...p, conteudo: { ...p.conteudo, area: a } } : p; });
  const alterados = await comAlteracoesNaoPublicadas(comArea);
  const versoesDoPop = porDocumento(versoesDosPops, (v) => v.pop_id);
  const gravacoesDoPop = contarPor(gravacoes, (g) => g.pop_id);
  const popsDoRelatorio = comArea.map((p) => {
    const vs = versoesDoPop.get(p.id) ?? [];
    const publicado = p.status === 'publicado';
    const estaArquivado = arquivado(p) || arquivado(processo.get(p.processo_id)!);
    const online = publicado && p.link_publico_ativo;
    const passos = (p.conteudo.procedimentos ?? []).flatMap((e) => e.passos ?? []);
    return {
      id: p.id, processo_id: p.processo_id, codigo: p.codigo, identificacao: p.identificacao ?? '', nome: p.nome,
      situacao: (!publicado ? 'nao_publicado' : alterados.has(p.id) ? 'alterado' : 'publicado') as Situacao,
      arquivado: estaArquivado, online, link: online && !estaArquivado ? `${origem}/p/${p.link_publico}` : null,
      versao: !publicado ? null : vs[0] ? textoDaVersao([vs[0].maior, vs[0].menor, vs[0].correcao]) : p.versao || null,
      publicado_em: !publicado ? null : vs[0]?.publicado_em ?? p.publicado_em, publicado_por: !publicado ? null : vs[0]?.publicado_por || p.autor || null,
      primeira_publicacao_em: !publicado ? null : vs.at(-1)?.publicado_em ?? p.publicado_em, publicacoes: vs.length,
      responsavel: nome(p.responsavel_id), criado_por: nome(p.criado_por_id), validador: nome(p.validador_id),
      validado_em: p.validador_id ? p.validado_em : null, validado_versao: p.validador_id ? p.validado_versao : null,
      executor: p.conteudo.executor ?? '',
      envolvidos: (p.conteudo.envolvidos ?? []).map((e) => [e.area, e.cargo].map((x) => (x ?? '').trim()).filter(Boolean).join(' - ')).filter(Boolean),
      tempo: textoDoTempo(p.conteudo.tempo), frequencia: textoDaFrequencia(p.conteudo.frequencia),
      etapas: (p.conteudo.procedimentos ?? []).length, passos: passos.length, passos_com_imagem: passos.filter((s) => s.imagem_caminho).length,
      arquivos: (arquivos.get(p.id) ?? []).length, gravacoes: gravacoesDoPop.get(p.id) ?? 0,
      criado_em: p.criado_em, editado_em: p.editado_em, editado_por: nome(p.editado_por_id), restrito: !!p.restrito,
    };
  });

  const versoes: VersaoDoRelatorio[] = [
    ...versoesDosProcessos.map((v) => ({ documento: 'processo' as const, id: v.processo_id, versao: textoDaVersao([v.maior, v.menor, v.correcao]), tipo: v.tipo, o_que_mudou: v.o_que_mudou, publicado_por: v.publicado_por, publicado_em: v.publicado_em })),
    ...versoesDosPops.map((v) => ({ documento: 'pop' as const, id: v.pop_id, versao: textoDaVersao([v.maior, v.menor, v.correcao]), tipo: v.tipo, o_que_mudou: v.o_que_mudou, publicado_por: v.publicado_por, publicado_em: v.publicado_em })),
  ];

  // Acessos: os papéis dados na organização e no que há dentro dela, e o que nasce das atribuições (decisão 179).
  const comAcessos = (await acessosAtivos()) && (acesso.total || acesso.pode('organizacao', organizacaoId, 'acessos'));
  const acessos = comAcessos ? await acessosDoRelatorio({ organizacaoId, areas, processos, pops, pessoas }) : null;
  const comPapel = new Set((acessos ?? []).filter((a) => a.tipo_do_titular === 'Pessoa' && a.email).map((a) => a.email));

  // Pessoas envolvidas: quem cria, valida, publica, confirma regras ou conversou com a Maia aqui, e quem tem papel dado.
  const responsavel = contarPor(pops, (p) => p.responsavel_id), valida = contarPor(pops, (p) => p.validador_id), criou = contarPor(pops, (p) => p.criado_por_id);
  const confirma = contarPor(processos, (p) => p.confirmador_regras_id);
  const publicou = contarPor([...versoesDosPops, ...versoesDosProcessos], (v) => v.publicado_por_id);
  const conversou = contarPor(conversasAtivas, (c) => c.entrevistado_id);
  const pessoasDoRelatorio: PessoaDoRelatorio[] = pessoas
    .map((p) => ({
      nome: p.nome, email: p.email, cargo: p.cargo ?? '', nivel: p.nivel === 'admin' ? 'Administrador' : 'Usuário',
      pops_responsavel: responsavel.get(p.id) ?? 0, pops_valida: valida.get(p.id) ?? 0, pops_criados: criou.get(p.id) ?? 0,
      processos_confirma: confirma.get(p.id) ?? 0, publicacoes: publicou.get(p.id) ?? 0, conversas: conversou.get(p.id) ?? 0,
    }))
    .filter((p) => p.pops_responsavel + p.pops_valida + p.pops_criados + p.processos_confirma + p.publicacoes + p.conversas > 0 || comPapel.has(p.email));

  return {
    organizacao: org.nome as string, gerado_em, gerado_por: acesso.pessoa?.nome ?? null, parcial,
    areas: areas.map((a) => ({ id: a.id, nome: a.nome, descricao: a.descricao ?? '', restrito: !!a.restrito, criado_em: a.criado_em, atualizado_em: a.atualizado_em })),
    processos: processosDoRelatorio, pops: popsDoRelatorio, versoes, pessoas: pessoasDoRelatorio, acessos,
  };
}

async function acessosDoRelatorio(d: {
  organizacaoId: string; areas: { id: string; nome: string }[]; processos: { id: string; nome: string; area_id: string; confirmador_regras_id: string | null }[];
  pops: { id: string; nome: string; processo_id: string; responsavel_id: string | null; validador_id: string | null }[]; pessoas: { id: string; nome: string; email: string; nivel: string }[];
}): Promise<AcessoDoRelatorio[]> {
  const ids = [d.organizacaoId, ...d.areas.map((a) => a.id), ...d.processos.map((p) => p.id), ...d.pops.map((p) => p.id)];
  const [dados, grupos, membros] = await Promise.all([
    ler<{ recurso_tipo: TipoDeRecurso; recurso_id: string; pessoa_id: string | null; grupo_id: string | null; papel: Papel }>('acessos', 'id, recurso_tipo, recurso_id, pessoa_id, grupo_id, papel', { coluna: 'recurso_id', ids }),
    ler<{ id: string; nome: string; padrao: boolean }>('grupos', 'id, nome, padrao', null),
    ler<{ grupo_id: string }>('grupo_pessoas', 'grupo_id, pessoa_id', null, { ordem: ['grupo_id', 'pessoa_id'] }),
  ]);
  const pessoa = new Map(d.pessoas.map((p) => [p.id, p])), grupo = new Map(grupos.map((g) => [g.id, g])), tamanho = contarPor(membros, (m) => m.grupo_id);
  const area = new Map(d.areas.map((a) => [a.id, a])), processo = new Map(d.processos.map((p) => [p.id, p])), pop = new Map(d.pops.map((p) => [p.id, p]));
  const NIVEL = { organizacao: 'Organização', area: 'Área', processo: 'Processo', pop: 'POP' } as const;
  /** Onde fica o recurso: a área, o processo e o POP dele (o que não se aplica fica vazio). */
  const onde = (tipo: TipoDeRecurso, id: string) => {
    const o = tipo === 'pop' ? pop.get(id) : undefined;
    const p = tipo === 'processo' ? processo.get(id) : o ? processo.get(o.processo_id) : undefined;
    const a = tipo === 'area' ? area.get(id) : p ? area.get(p.area_id) : undefined;
    return { nivel: NIVEL[tipo], area: a?.nome ?? '', processo: p?.nome ?? '', pop: o?.nome ?? '' };
  };
  const daPessoa = (id: string | null) => { const p = id ? pessoa.get(id) : undefined; return p ? { titular: p.nome, tipo_do_titular: 'Pessoa' as const, email: p.email, pessoas_no_grupo: null } : null; };
  const linhas: AcessoDoRelatorio[] = [];
  // Administradores veem e fazem tudo, em qualquer lugar.
  for (const p of d.pessoas.filter((x) => x.nivel === 'admin')) linhas.push({ ...onde('organizacao', d.organizacaoId), ...daPessoa(p.id)!, papel: 'Administrador', origem: 'Administrador da plataforma' });
  for (const l of dados) {
    const g = l.grupo_id ? grupo.get(l.grupo_id) : undefined;
    const titular = l.pessoa_id ? daPessoa(l.pessoa_id) : g ? { titular: g.nome, tipo_do_titular: 'Grupo' as const, email: '', pessoas_no_grupo: g.padrao ? d.pessoas.length : tamanho.get(g.id) ?? 0 } : null;
    if (!titular) continue;
    linhas.push({ ...onde(l.recurso_tipo, l.recurso_id), ...titular, papel: NOME_DO_PAPEL[l.papel] ?? l.papel, origem: g?.padrao ? 'Acesso padrão (todas as pessoas)' : 'Papel dado aqui' });
  }
  for (const o of d.pops) {
    const r = daPessoa(o.responsavel_id), v = daPessoa(o.validador_id);
    if (r) linhas.push({ ...onde('pop', o.id), ...r, papel: NOME_DO_PAPEL.editor, origem: 'Responsável pela criação' });
    if (v) linhas.push({ ...onde('pop', o.id), ...v, papel: NOME_DO_PAPEL.leitor, origem: 'Valida o POP' });
  }
  for (const p of d.processos) {
    const c = daPessoa(p.confirmador_regras_id);
    if (c) linhas.push({ ...onde('processo', p.id), ...c, papel: '', origem: 'Confirma as regras' });
  }
  return linhas;
}

/** O arquivo Excel do relatório da organização e o nome dele. */
export async function gerarRelatorio(organizacaoId: string, acesso: Acesso, origem: string) {
  const dados = await dadosDoRelatorio(organizacaoId, acesso, origem);
  return {
    arquivo: gerarXlsx(montarRelatorio(dados), { titulo: `Relatório da organização: ${dados.organizacao}`, autor: 'INCFlow', criado_em: new Date(dados.gerado_em) }),
    nomeArquivo: nomeDoArquivo(dados.organizacao, dados.gerado_em),
  };
}
