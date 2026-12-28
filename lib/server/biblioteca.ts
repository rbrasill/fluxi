import 'server-only';
import { montarCatalogo, type LinhasDoCatalogo } from '@/lib/biblioteca/catalogo';
import { linksDoPdfDoPop, referenciasDaBiblioteca, vizinhosVisiveis } from '@/lib/biblioteca/documentos';
import type { Catalogo, PopDaBiblioteca, ProcessoDaBiblioteca, Ref } from '@/lib/biblioteca/tipos';
import { textoPuro } from '@/lib/pop/texto-rico';
import { gerarPdfDoProcesso, nomeDoPdf } from '@/lib/processo/pdf';
import type { Acesso } from './acesso';
import * as anexos from './anexos';
import { ErroApi } from './http';
import { chaveDoPdf, pdfGuardado } from './pdf-guardado';
import { arquivosDoDocumento, gerarDocumento } from './pops';
import { paraPublico, popPublicadoPorId, type PublicacaoProcesso } from './publicacao';
import { resolverDosTextos, textosDoPop } from './referencias';
import { TENANT_PADRAO, supabase } from './supabase';
import * as telas from './telas';

// A Biblioteca (decisão 323) no servidor: lê só o que foi publicado. Do cadastro atual vêm os nomes de organização,
// área e do processo ainda não publicado, e o código (as publicações antigas guardam o da época); nunca o conteúdo de trabalho.

const VALIDADE_MS = 30_000; // quanto uma publicação pode demorar para aparecer
const PAGINA = 1000; // o banco devolve no máximo 1.000 linhas por consulta

/** Todas as linhas da tabela, em páginas. */
async function ler<T>(tabela: string, campos: string): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).order('id').range(de, de + PAGINA - 1);
    if (error) throw error;
    linhas.push(...((data ?? []) as unknown as T[]));
    if ((data ?? []).length < PAGINA) return linhas;
  }
}

type Processo = LinhasDoCatalogo['processos'][number];
type Pop = LinhasDoCatalogo['pops'][number];
type LinhaDoProcesso = Omit<Processo, 'publicacao'> & { pub_nome: string | null; pub_codigo: string | null; pub_descricao: string | null; pub_versao: string | null; pub_em: string | null };
type LinhaDoPop = Omit<Pop, 'publicacao'> & { pub_nome: string | null; pub_codigo: string | null; pub_identificacao: string | null; pub_em: string | null; pub_objetivo: string | null };

async function buscarLinhas(): Promise<LinhasDoCatalogo> {
  const [organizacoes, areas, processos, pops] = await Promise.all([
    ler<LinhasDoCatalogo['organizacoes'][number]>('organizacoes', 'id, nome'),
    ler<LinhasDoCatalogo['areas'][number]>('areas', 'id, nome, descricao, organizacao_id'),
    ler<LinhaDoProcesso>('processos', 'id, codigo, nome, area_id, arquivado_em, pub_nome:publicacao->>nome, pub_codigo:publicacao->>codigo, pub_descricao:publicacao->>descricao, pub_versao:publicacao->>versao, pub_em:publicacao->>publicado_em'),
    ler<LinhaDoPop>('pops', 'id, codigo, processo_id, status, arquivado_em, versao, pub_nome:publicacao->>nome, pub_codigo:publicacao->>codigo, pub_identificacao:publicacao->>identificacao, pub_em:publicacao->>publicado_em, pub_objetivo:publicacao->conteudo->>objetivo'),
  ]);
  return {
    organizacoes,
    areas: areas.map((a) => ({ ...a, descricao: a.descricao ?? '' })),
    processos: processos.map(({ pub_nome, pub_codigo, pub_descricao, pub_versao, pub_em, ...p }) => ({
      ...p,
      publicacao: pub_em ? { nome: pub_nome ?? '', codigo: pub_codigo, descricao: textoPuro(pub_descricao), versao: pub_versao ?? undefined, publicado_em: pub_em } : null,
    })),
    pops: pops.map(({ pub_nome, pub_codigo, pub_identificacao, pub_em, pub_objetivo, ...o }) => ({
      ...o,
      publicacao: pub_em ? { nome: pub_nome ?? '', codigo: pub_codigo, identificacao: pub_identificacao ?? '', publicado_em: pub_em, objetivo: textoPuro(pub_objetivo) } : null,
    })),
  };
}

let guardadas: { em: number; linhas: Promise<LinhasDoCatalogo> } | null = null;

/** As linhas do catálogo, guardadas na memória do servidor por 30 segundos. Leitura que falha não fica guardada. */
export function linhasDoCatalogo(): Promise<LinhasDoCatalogo> {
  if (guardadas && Date.now() - guardadas.em < VALIDADE_MS) return guardadas.linhas;
  const nova = { em: Date.now(), linhas: buscarLinhas() };
  guardadas = nova;
  nova.linhas.catch(() => { if (guardadas === nova) guardadas = null; });
  return nova.linhas;
}

/** O catálogo da pessoa: o que ela pode consultar, na organização pedida. */
export async function catalogo(acesso: Acesso, pedido: { org?: string | null; area?: string | null }) {
  return montarCatalogo(await linhasDoCatalogo(), (t, id) => acesso.consulta(t, id), pedido);
}

/**
 * O que a pessoa consulta em todas as organizações, num catálogo só: uma referência ou um processo vizinho pode ser de
 * outra organização, e o catálogo da página traz uma por vez.
 */
async function catalogoInteiro(acesso: Acesso): Promise<Catalogo> {
  return montarCatalogo(await linhasDoCatalogo(), (t, id) => acesso.consulta(t, id), { todas: true });
}

/** Os POPs de um processo como na página pública: por identificação e, depois, por nome. */
const popsDoProcesso = (c: Catalogo, processoId: string) => c.pops
  .filter((o) => o.processo_id === processoId)
  .sort((a, b) => a.identificacao.localeCompare(b.identificacao, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const processoNaoEncontrado = () => new ErroApi(404, 'Processo não encontrado');
const popNaoEncontrado = () => new ErroApi(404, 'POP não encontrado');

// --- Processo ---

type AreaComOrganizacao = Ref & { organizacao: Ref | null };

/** O processo não arquivado, só com os campos pedidos. */
async function lerProcesso<T>(id: string, campos: string): Promise<T> {
  if (!UUID.test(id)) throw processoNaoEncontrado();
  const { data, error } = await supabase().from('processos').select(campos).eq('tenant_id', TENANT_PADRAO).eq('id', id).is('arquivado_em', null).maybeSingle();
  if (error) throw error;
  if (!data) throw processoNaoEncontrado();
  return data as unknown as T;
}

/** A página do processo: a versão publicada ou, sem ela, só o nome, a área e os POPs publicados que a pessoa consulta. */
export async function processo(acesso: Acesso, id: string): Promise<ProcessoDaBiblioteca> {
  if (!acesso.consulta('processo', id)) throw processoNaoEncontrado();
  const [p, c] = await Promise.all([
    lerProcesso<{ id: string; nome: string; codigo: string; publicacao: PublicacaoProcesso | null; area: AreaComOrganizacao | null }>(id, 'id, nome, codigo, publicacao, area:areas(id, nome, organizacao:organizacoes(id, nome))'),
    catalogoInteiro(acesso),
  ]);
  const { publicacao: pub, area } = p;
  const pops = popsDoProcesso(c, p.id);
  if (!area?.organizacao || (!pub && !pops.length)) throw processoNaoEncontrado();
  const comum = { id: p.id, codigo: p.codigo, organizacao: area.organizacao, area: { id: area.id, nome: area.nome }, pops, pode_editar: acesso.pode('processo', p.id, 'editar') };
  if (!pub) {
    return { ...comum, nome: p.nome, publicado: false, descricao: '', versao: null, publicado_em: null, etapas: [], tem_fluxograma: false, anteriores: [], posteriores: [], referencias: {} };
  }
  const descricao = pub.descricao ?? '';
  return {
    ...comum, nome: pub.nome, publicado: true, descricao, versao: pub.versao ?? null, publicado_em: pub.publicado_em,
    etapas: pub.etapas ?? [], tem_fluxograma: !!pub.fluxograma,
    // Quem chega ao processo só por um POP dele não vê as conexões, como na página do processo no app.
    ...vizinhosVisiveis(!acesso.ativo || acesso.papel('processo', p.id) ? pub.conexoes : undefined, c),
    referencias: paraPublico(referenciasDaBiblioteca(await resolverDosTextos([descricao]), c)),
  };
}

/** A imagem do fluxograma publicado com o processo. A rota confere o acesso antes. */
export async function svgDoProcesso(id: string): Promise<string> {
  const { publicacao_svg: svg } = await lerProcesso<{ publicacao_svg: string | null }>(id, 'publicacao_svg');
  if (!svg) throw processoNaoEncontrado();
  return svg;
}

/** A descrição e as etapas publicadas, em PDF. A rota confere o acesso antes. */
export async function pdfDoProcesso(id: string) {
  const { publicacao: pub, area } = await lerProcesso<{ publicacao: PublicacaoProcesso | null; area: AreaComOrganizacao | null }>(id, 'publicacao, area:areas(id, nome, organizacao:organizacoes(id, nome))');
  if (!pub) throw processoNaoEncontrado();
  const onde = { organizacao: area?.organizacao?.nome ?? null, area: area?.nome ?? null };
  return pdfGuardado(chaveDoPdf('biblioteca-processo', id, pub.versao_hash, pub.nome, onde), async () => ({
    arquivo: await gerarPdfDoProcesso({ nome: pub.nome, descricao: pub.descricao ?? '', etapas: pub.etapas ?? [], onde }),
    nomeArquivo: nomeDoPdf(pub.nome),
  }));
}

// --- POP ---

/** O POP publicado, com o processo e a área dele (sem eles, o POP não está no catálogo e não tem página). */
async function lerPop(id: string) {
  if (!UUID.test(id)) throw popNaoEncontrado();
  const { processo: doPop, ...resto } = await popPublicadoPorId(id);
  if (!doPop?.area?.organizacao) throw popNaoEncontrado();
  return { ...resto, processo: doPop, area: { id: doPop.area.id, nome: doPop.area.nome }, organizacao: doPop.area.organizacao };
}

/** A página do POP: a versão publicada, com endereços temporários para as imagens. */
export async function pop(acesso: Acesso, id: string): Promise<PopDaBiblioteca> {
  if (!acesso.consulta('pop', id)) throw popNaoEncontrado();
  const [{ id: popId, publicacao: p, processo: doPop, area, organizacao }, c] = await Promise.all([lerPop(id), catalogoInteiro(acesso)]);
  const caminhos = p.conteudo.procedimentos.flatMap((x) => x.passos.map((s) => s.imagem_caminho)).filter(Boolean) as string[];
  const [imagens, refs, arquivos] = await Promise.all([
    telas.assinar(caminhos),
    resolverDosTextos(textosDoPop(p.conteudo).map((t) => t.valor)),
    anexos.paraLeitura(popId, p.arquivos),
  ]);
  // O nome do processo é o publicado; o do cadastro só vale para o que ainda não foi publicado. O catálogo guarda as
  // linhas por alguns segundos: o POP que acabou de ser publicado pode ainda não ter o processo nele.
  const noCatalogo = c.processos.find((x) => x.id === doPop.id);
  const publicado = noCatalogo?.publicado ?? (!!doPop.publicacao && acesso.consulta('processo', doPop.id));
  return {
    // O código de hoje vem do catálogo; o que acabou de ser publicado e ainda não está nele levou o de hoje na publicação.
    id: popId, nome: p.nome, codigo: c.pops.find((o) => o.id === popId)?.codigo ?? p.codigo, identificacao: p.identificacao, versao: p.versao, publicado_em: p.publicado_em,
    organizacao, area,
    processo: { id: doPop.id, nome: noCatalogo?.nome ?? doPop.publicacao?.nome ?? doPop.nome, publicado },
    conteudo: p.conteudo, imagens: Object.fromEntries(imagens), arquivos,
    outros: popsDoProcesso(c, doPop.id).filter((o) => o.id !== popId),
    referencias: paraPublico(referenciasDaBiblioteca(refs, c)),
    pode_editar: acesso.pode('pop', popId, 'editar'),
  };
}

/** O PDF da versão publicada, com os links para as páginas da Biblioteca e só as referências que a pessoa consulta. */
export async function pdfDoPop(acesso: Acesso, id: string, origem: string) {
  if (!acesso.consulta('pop', id)) throw popNaoEncontrado();
  const [{ id: popId, publicacao, processo: doPop, fluxo, organizacao }, c] = await Promise.all([lerPop(id), catalogoInteiro(acesso)]);
  const [arquivos, resolvidas] = await Promise.all([
    arquivosDoDocumento(popId, publicacao.arquivos ?? [], origem),
    resolverDosTextos(textosDoPop(publicacao.conteudo).map((t) => t.valor)),
  ]);
  // O que a pessoa não consulta sai aqui: o documento mostra o rótulo salvo no texto, sem o nome atual do destino.
  const refs = referenciasDaBiblioteca(resolvidas, c);
  const fluxograma = { id: doPop.id, tem_fluxograma: !!fluxo && acesso.consulta('processo', doPop.id) };
  const contexto = { ...linksDoPdfDoPop(origem, popId, fluxograma, arquivos), organizacao: organizacao.nome };
  return pdfGuardado(chaveDoPdf('biblioteca-pop', popId, origem, publicacao, contexto, refs), () => gerarDocumento(publicacao, contexto, origem, refs));
}

/** Abre um arquivo do POP: só os da versão publicada e que não expiraram. A rota confere o acesso antes. */
export async function abrirArquivo(id: string, arquivoId: string) {
  const { id: popId, publicacao } = await lerPop(id);
  if (!publicacao.arquivos?.some((a) => a.id === arquivoId)) throw new ErroApi(404, 'Arquivo não encontrado.');
  return anexos.abrir(popId, arquivoId);
}
