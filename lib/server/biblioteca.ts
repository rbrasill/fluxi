import 'server-only';
import { assinaturaDoCatalogo, consultados, montarCatalogo } from '@/lib/biblioteca/catalogo';
import { linksDoPdfDoPop, referenciasDaBiblioteca, vizinhosVisiveis } from '@/lib/biblioteca/documentos';
import type { Indice, PopDaBiblioteca, ProcessoDaBiblioteca, Ref } from '@/lib/biblioteca/tipos';
import type { ConteudoPop } from '@/lib/pop/schema';
import { referenciasDoTexto } from '@/lib/pop/texto-rico';
import { gerarPdfDoProcesso, nomeDoPdf } from '@/lib/processo/pdf';
import { acervo } from './acervo';
import type { Acesso } from './acesso';
import * as anexos from './anexos';
import { ErroApi } from './http';
import { comForaDaBiblioteca, type ForaDaBiblioteca } from './fora-da-biblioteca';
import { chaveDoPdf, pdfGuardado } from './pdf-guardado';
import { arquivosDoDocumento, gerarDocumento } from './pops';
import { paraPublico, popPublicadoPorId, type PublicacaoProcesso } from './publicacao';
import { textosDoPop } from './referencias';
import { textosDaBusca } from './textos-da-busca';
import { TENANT_PADRAO, supabase } from './supabase';
import * as telas from './telas';

// A Biblioteca (decisão 323) no servidor: lê só o que foi publicado. Do cadastro atual vêm os nomes de organização,
// área e do processo ainda não publicado, e o código (as publicações antigas guardam o da época); nunca o conteúdo de trabalho.

/**
 * O que esta pessoa consulta, um documento por vez, para a página do documento `id`, que quem chama já leu do banco. O que
 * acabou de ser publicado ou posto de volta (decisão 332) pode faltar no acervo da memória: aí ele é lido de novo, para a
 * página não abrir sem os POPs do processo.
 */
async function daPessoa(acesso: Acesso, tipo: 'processos' | 'pops', id: string) {
  let a = await acervo();
  if (!a[tipo].has(id)) { acervo.esquecer(); a = await acervo(); }
  return consultados(a, (t, i) => acesso.consulta(t, i));
}

/** O catálogo da pessoa: o que ela pode consultar, na organização pedida. */
export async function catalogo(acesso: Acesso, pedido: { org?: string | null; area?: string | null }) {
  return montarCatalogo(await acervo(), (t, id) => acesso.consulta(t, id), pedido);
}

const INDICE_GRANDE = 2 * 1024 * 1024; // o limite que o desenho deu para levar a busca ao servidor

/** O índice da busca: os textos publicados do que está no catálogo da pessoa, na organização pedida. */
export async function indice(acesso: Acesso, pedido: { org?: string | null }): Promise<Indice> {
  const c = await catalogo(acesso, pedido);
  // Processo não publicado está no catálogo só como caminho até os POPs: não tem texto.
  const textos = await textosDaBusca([
    ...c.processos.filter((p) => p.publicado).map((p) => ({ tipo: 'processo' as const, id: p.id, publicado_em: p.publicado_em! })),
    ...c.pops.map((o) => ({ tipo: 'pop' as const, id: o.id, publicado_em: o.publicado_em })),
  ]);
  const organizacao = c.organizacao?.id ?? null;
  const documentos = Object.fromEntries(textos);
  const tamanho = Buffer.byteLength(JSON.stringify(documentos));
  if (tamanho > INDICE_GRANDE) console.warn(`Índice da busca da organização ${organizacao} com ${(tamanho / 1024 / 1024).toFixed(1)} MB.`);
  return { organizacao, assinatura: assinaturaDoCatalogo(c), documentos };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const processoNaoEncontrado = () => new ErroApi(404, 'Processo não encontrado');
const popNaoEncontrado = () => new ErroApi(404, 'POP não encontrado');

// --- Processo ---

type AreaComOrganizacao = Ref & { organizacao: Ref | null };

/** O processo não arquivado nem removido da Biblioteca, só com os campos pedidos. */
async function lerProcesso<T>(id: string, campos: string): Promise<T> {
  if (!UUID.test(id)) throw processoNaoEncontrado();
  const p = await comForaDaBiblioteca(async (fora) => {
    const { data, error } = await supabase().from('processos').select(`${campos}${fora}`).eq('tenant_id', TENANT_PADRAO).eq('id', id).is('arquivado_em', null).maybeSingle();
    if (error) throw error;
    return data as unknown as (T & ForaDaBiblioteca) | null;
  });
  if (!p || p.fora_da_biblioteca_em) throw processoNaoEncontrado();
  return p;
}

/** A página do processo: a versão publicada ou, sem ela, só o nome, a área e os POPs publicados que a pessoa consulta. */
export async function processo(acesso: Acesso, id: string): Promise<ProcessoDaBiblioteca> {
  if (!acesso.consulta('processo', id)) throw processoNaoEncontrado();
  const [p] = await Promise.all([
    lerProcesso<{ id: string; nome: string; codigo: string; publicacao: PublicacaoProcesso | null; area: AreaComOrganizacao | null }>(id, 'id, nome, codigo, publicacao, area:areas(id, nome, organizacao:organizacoes(id, nome))'),
    acervo(),
  ]);
  const c = await daPessoa(acesso, 'processos', p.id);
  const { publicacao: pub, area } = p;
  const pops = c.popsDoProcesso(p.id);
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
    referencias: paraPublico(referenciasDaBiblioteca(referenciasDoTexto(descricao), c)),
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

const referenciasDoPop = (conteudo: ConteudoPop) => textosDoPop(conteudo).flatMap((t) => referenciasDoTexto(t.valor));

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
  const [{ id: popId, publicacao: p, processo: doPop, area, organizacao }] = await Promise.all([lerPop(id), acervo()]);
  const c = await daPessoa(acesso, 'pops', popId);
  const caminhos = p.conteudo.procedimentos.flatMap((x) => x.passos.map((s) => s.imagem_caminho)).filter(Boolean) as string[];
  const [imagens, arquivos] = await Promise.all([telas.assinar(caminhos), anexos.paraLeitura(popId, p.arquivos)]);
  // O nome do processo é o publicado; o do cadastro só vale para o que ainda não foi publicado. Se o
  // acervo não tiver o processo, vale o que veio do banco com o POP.
  const noCatalogo = c.processo(doPop.id);
  const publicado = noCatalogo?.publicado ?? (!!doPop.publicacao && acesso.consulta('processo', doPop.id));
  return {
    // O código de hoje vem do acervo; o que acabou de ser publicado e ainda não está nele levou o de hoje na publicação.
    id: popId, nome: p.nome, codigo: c.pop(popId)?.codigo ?? p.codigo, identificacao: p.identificacao, versao: p.versao, publicado_em: p.publicado_em,
    organizacao, area,
    processo: { id: doPop.id, nome: noCatalogo?.nome ?? doPop.publicacao?.nome ?? doPop.nome, publicado },
    conteudo: p.conteudo, imagens: Object.fromEntries(imagens), arquivos,
    outros: c.popsDoProcesso(doPop.id).filter((o) => o.id !== popId),
    referencias: paraPublico(referenciasDaBiblioteca(referenciasDoPop(p.conteudo), c)),
    pode_editar: acesso.pode('pop', popId, 'editar'),
  };
}

/** O PDF da versão publicada, com os links para as páginas da Biblioteca e só as referências que a pessoa consulta. */
export async function pdfDoPop(acesso: Acesso, id: string, origem: string) {
  if (!acesso.consulta('pop', id)) throw popNaoEncontrado();
  const [{ id: popId, publicacao, processo: doPop, fluxo, organizacao }] = await Promise.all([lerPop(id), acervo()]);
  const c = await daPessoa(acesso, 'pops', popId);
  const arquivos = await arquivosDoDocumento(popId, publicacao.arquivos ?? [], origem);
  // O que a pessoa não consulta sai aqui: o documento mostra o rótulo salvo no texto, sem o nome atual do destino.
  const refs = referenciasDaBiblioteca(referenciasDoPop(publicacao.conteudo), c);
  const fluxograma = { id: doPop.id, tem_fluxograma: !!fluxo && acesso.consulta('processo', doPop.id) };
  const contexto = { ...linksDoPdfDoPop(origem, popId, fluxograma, arquivos), organizacao: organizacao.nome };
  // O código impresso é o de hoje, o mesmo da página e das listas (as publicações antigas guardam o da época).
  const documento = { ...publicacao, codigo: c.pop(popId)?.codigo ?? publicacao.codigo };
  return pdfGuardado(chaveDoPdf('biblioteca-pop', popId, origem, documento, contexto, refs), () => gerarDocumento(documento, contexto, origem, refs));
}

/** Abre um arquivo do POP: só os da versão publicada e que não expiraram. A rota confere o acesso antes. */
export async function abrirArquivo(id: string, arquivoId: string) {
  const { id: popId, publicacao } = await lerPop(id);
  if (!publicacao.arquivos?.some((a) => a.id === arquivoId)) throw new ErroApi(404, 'Arquivo não encontrado.');
  return anexos.abrir(popId, arquivoId);
}
