import 'server-only';
import { emParalelo } from './paralelo';
import { esquecerAcessos } from './acesso';
import { createHash } from 'node:crypto';
import { gerarCodigoAntigo } from '@/lib/codigo';
import type { ArquivoDoDocumento, DadosPop } from '@/lib/pop/documento';
import { gerarPdf } from '@/lib/pop/pdf';
import type { Anotacoes } from '@/lib/marcacao/anotacoes';
import { conteudoVazio, type ConteudoPop, type Historico, type Passo } from '@/lib/pop/schema';
import { historicoDasVersoes } from '@/lib/pop/versao';
import { FrequenciaSchema, TempoSchema } from '@/lib/pop/tempo';
import * as anexos from './anexos';
import { armazenamento } from './armazenamento';
import { codigoNovo, comCodigoNovo } from './codigos';
import { ErroApi } from './http';
import { imagensDoPdf } from './imagens-do-pdf';
import * as comentarios from './comentarios';
import { semColunaDoCriador } from './criador';
import { doProcesso as fluxogramaDoProcesso } from './fluxogramas';
import { excluir as excluirGravacao } from './gravacoes';
import * as referencias from './referencias';
import { comForaDaBiblioteca, type ForaDaBiblioteca } from './fora-da-biblioteca';
import { areaDoDocumento, garantir as garantirProcesso, tocar } from './processos';
import { TENANT_PADRAO, supabase } from './supabase';
import * as telas from './telas';
import * as versoes from './versoes';

const dono = (id: string): telas.Dono => ({ pop_id: id });
const CAMPOS = 'id, nome, codigo, identificacao, versao, status, autor, processo_id, arquivado_em, link_publico, link_publico_ativo, publicado_em, criado_em, atualizado_em';
// Onde o POP está (processo › área › organização), para listas e caminho no topo das telas.
const onde = (coluna: string) => `processo:processos(id, nome, arquivado_em${coluna}, area:areas(id, nome, organizacao:organizacoes(id, nome)))`;

type Arquivavel = { arquivado_em: string | null; processo: { arquivado_em: string | null } | null };
/** Arquivado por si ou pelo processo: some das listas e não pode ser editado. */
export const arquivado = (p: Arquivavel) => !!p.arquivado_em || !!p.processo?.arquivado_em;

export const hoje = () => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** POPs ativos (ou só os arquivados, por si ou pelo processo). */
export async function listar(arquivados = false) {
  const linhas = await comForaDaBiblioteca(async (fora) => {
    const { data, error } = await supabase().from('pops').select(`${CAMPOS}${fora}, ${onde(fora)}`).eq('tenant_id', TENANT_PADRAO).order('atualizado_em', { ascending: false });
    if (error) throw error;
    return data as unknown as Arquivavel[];
  });
  return linhas.filter((p) => arquivado(p) === arquivados);
}

export async function buscar(id: string) {
  const data = await comForaDaBiblioteca(async (fora) => {
    const { data, error } = await supabase().from('pops').select(`${CAMPOS}${fora}, ${onde(fora)}, conteudo, historico, publicacao_hash:publicacao->>versao_hash, publicacao_v:publicacao->>hash_v, publicacao_versao:publicacao->>versao, publicacao_historico:publicacao->historico`).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
    if (error) throw error;
    return data as unknown;
  });
  if (!data) throw new ErroApi(404, 'POP não encontrado');
  const pop = data as ForaDaBiblioteca & {
    id: string; nome: string; codigo: string; identificacao: string; versao: string; status: string; autor: string;
    processo_id: string | null; arquivado_em: string | null; link_publico: string; publicado_em: string | null; criado_em: string; atualizado_em: string;
    processo: (ForaDaBiblioteca & { id: string; nome: string; arquivado_em: string | null; area?: { nome?: string; organizacao?: { nome?: string } | null } | null }) | null;
    conteudo: ConteudoPop; historico: Historico[];
    publicacao_hash: string | null; // da versão publicada, para saber se há alterações não publicadas
    // Só para comparar com as versões publicadas antes do versionamento (ver `temAlteracoes`).
    publicacao_v: string | null; publicacao_versao: string | null; publicacao_historico: Historico[] | null;
  };
  // A "Área" do documento não se edita mais (decisão 137): é sempre o nome atual da área do processo, no editor,
  // no PDF e na versão publicada. Sem processo, fica a que estava guardada.
  const area = pop.processo?.area?.nome;
  if (area) pop.conteudo = { ...pop.conteudo, area };
  return pop;
}

export type MarcacaoDoPop = {
  id: string; gravacao_id: string | null; pop_id: string | null; imagem_caminho: string; largura: number | null; altura: number | null;
  anotacoes: Anotacoes | null; imagem_anotada_caminho: string | null; anotada_largura: number | null; anotada_altura: number | null;
};

/** Telas usadas nos passos: marcadas na gravação ou anexadas no POP (as marcações desenhadas ficam na tela). */
export async function marcacoesDoPop(conteudo: ConteudoPop) {
  const ids = [...new Set(conteudo.procedimentos.flatMap((p) => p.passos.map((s) => s.marcacao_id)).filter(Boolean) as string[])];
  if (!ids.length) return new Map<string, MarcacaoDoPop>();
  const { data, error } = await supabase().from('gravacao_marcacoes')
    .select('id, gravacao_id, pop_id, imagem_caminho, largura, altura, anotacoes, imagem_anotada_caminho, anotada_largura, anotada_altura')
    .eq('tenant_id', TENANT_PADRAO).in('id', ids);
  if (error) throw error;
  return new Map((data as MarcacaoDoPop[]).map((m) => [m.id, m]));
}

/** Imagem que vai para o POP: a versão marcada, se houver; senão o print original. */
function imagemFinal(s: Passo, m: Map<string, MarcacaoDoPop>) {
  const t = s.marcacao_id ? m.get(s.marcacao_id) : undefined;
  if (t?.imagem_anotada_caminho && t.imagem_caminho === s.imagem_caminho) {
    return { caminho: t.imagem_anotada_caminho, largura: t.anotada_largura ?? undefined, altura: t.anotada_altura ?? undefined };
  }
  return { caminho: s.imagem_caminho, largura: s.imagem_largura, altura: s.imagem_altura };
}

const assinar = async (caminhos: string[]) => Object.fromEntries(await telas.assinar(caminhos)) as Record<string, string>;

/** Pasta das cópias dos prints da versão publicada (decisão 32): editar o POP não mexe nelas. */
export const pastaPublicacao = (id: string) => `tenants/${TENANT_PADRAO}/publicacoes/${id}`;

/**
 * Impressão digital do que o POP mostra (com a imagem final de cada passo, então marcar uma tela
 * também conta). Se for diferente da versão publicada, há alterações não publicadas.
 */
/**
 * O conteúdo sem a identidade dos passos (decisão 210: comentar um passo não é uma alteração). O tempo e a frequência
 * saem daqui e entram à parte na impressão digital (`tempoDaVersao`), só quando foram informados.
 */
export const semIdsDosPassos = ({ tempo: _t, frequencia: _f, ...c }: ConteudoPop): ConteudoPop =>
  ({ ...c, procedimentos: c.procedimentos.map((p) => ({ ...p, passos: p.passos.map(({ id: _id, ...s }) => s) })) });

export function hashDaVersao(p: { nome: string; identificacao: string }, conteudoFinal: ConteudoPop, arquivos: ArquivoDaVersao[] = []) {
  const partes: unknown[] = ['v2', p.nome, p.identificacao, semIdsDosPassos(conteudoFinal)];
  // O tempo e a frequência fazem parte da versão (decisão 216). POP sem eles tem a mesma impressão digital de antes.
  const tempo = tempoDaVersao(conteudoFinal);
  // Os arquivos anexados também contam (decisão 141): anexar, excluir ou mudar a descrição é uma alteração a publicar.
  // A validade não entra: vale na hora. POP sem arquivo tem a mesma impressão digital de antes.
  if (arquivos.length) partes.push([...arquivos].sort((x, y) => x.id.localeCompare(y.id)).map((x) => [x.id, x.descricao]));
  if (tempo) partes.push(tempo);
  return createHash('sha256').update(JSON.stringify(partes)).digest('hex');
}
/** O tempo e a frequência como entram na impressão digital, já no formato atual; nulo se nenhum foi informado. */
export function tempoDaVersao(c: ConteudoPop) {
  const tempo = c.tempo ? TempoSchema.safeParse(c.tempo) : null;
  const frequencia = c.frequencia ? FrequenciaSchema.safeParse(c.frequencia) : null;
  const t = tempo?.success ? tempo.data : null, f = frequencia?.success ? frequencia.data : null;
  return t || f ? ['tempo', t, f] : null;
}
/** O que a versão publicada guarda de cada arquivo: o nome e a descrição daquele dia. */
export type ArquivoDaVersao = { id: string; nome: string; descricao: string };
/** Marca das publicações feitas com `hashDaVersao` (decisão 138). As de antes não têm a marca. */
export const VERSAO_DO_HASH = 2;
// Antes do versionamento (decisão 138), a impressão digital incluía a versão e o histórico digitados à mão e o
// "Elaborado por". Para as publicações daquela época, a conta é refeita do mesmo jeito, com a versão e o histórico que
// ficaram guardados nelas (hoje ninguém os edita mais).
const hashAntigo = (p: { nome: string; identificacao: string; versao: string; autor: string; historico: Historico[] }, conteudoFinal: ConteudoPop) =>
  createHash('sha256').update(JSON.stringify([p.nome, p.identificacao, p.versao, p.autor, p.historico, semIdsDosPassos(conteudoFinal)])).digest('hex');

type ComPublicacao = { nome: string; identificacao: string; autor: string; status: string; publicacao_hash: string | null; publicacao_v: string | null; publicacao_versao: string | null; publicacao_historico: Historico[] | null };
/** Publicado, mas o que está no editor não é o que foi publicado por último. */
export function temAlteracoes(pop: ComPublicacao, conteudoFinal: ConteudoPop, arquivos: ArquivoDaVersao[] = []) {
  if (pop.status !== 'publicado') return false;
  // Publicado antes do versionamento: não havia arquivos, então ter algum agora já é uma alteração.
  if (pop.publicacao_v !== String(VERSAO_DO_HASH) && (arquivos.length || tempoDaVersao(conteudoFinal))) return true;
  const atual = pop.publicacao_v === String(VERSAO_DO_HASH)
    ? hashDaVersao(pop, conteudoFinal, arquivos)
    : hashAntigo({ nome: pop.nome, identificacao: pop.identificacao, versao: pop.publicacao_versao ?? '', autor: pop.autor, historico: pop.publicacao_historico ?? [] }, conteudoFinal);
  return pop.publicacao_hash !== atual;
}

const telasUsadas = (c: ConteudoPop) => new Set(c.procedimentos.flatMap((p) => p.passos.map((s) => s.marcacao_id)).filter(Boolean) as string[]);

/** As gravações de tela do POP, com quantas telas marcadas ainda não entraram nos passos. */
async function gravacoesDoPop(id: string, conteudo: ConteudoPop) {
  const { data, error } = await supabase().from('gravacoes')
    .select('id, nome, status, duracao_ms, processamento, criado_em, marcacoes:gravacao_marcacoes(id, incluir_no_pop)')
    .eq('tenant_id', TENANT_PADRAO).eq('pop_id', id).order('criado_em');
  if (error) throw error;
  const usadas = telasUsadas(conteudo);
  return (data ?? []).map(({ marcacoes, ...g }) => {
    const telas = marcacoes as { id: string; incluir_no_pop: boolean }[];
    return {
      ...g,
      total_marcacoes: telas.length,
      telas_novas: telas.filter((t) => t.incluir_no_pop && !usadas.has(t.id)).length,
    };
  });
}

/** Telas marcadas em todas as gravações do POP, para escolher o print de um passo. */
export async function telasDasGravacoes(id: string) {
  const { data, error } = await supabase().from('gravacao_marcacoes')
    .select('id, gravacao_id, tempo_ms, imagem_caminho, largura, altura, instrucao, anotacoes, imagem_anotada_caminho, gravacao:gravacoes!inner(nome, criado_em)')
    .eq('tenant_id', TENANT_PADRAO).eq('gravacao.pop_id', id).order('tempo_ms');
  if (error) throw error;
  type Linha = { id: string; gravacao_id: string; tempo_ms: number; imagem_caminho: string; largura: number | null; altura: number | null; instrucao: string | null; anotacoes: Anotacoes | null; imagem_anotada_caminho: string | null; gravacao: { nome: string; criado_em: string } };
  const linhas = ((data ?? []) as unknown as Linha[]).sort((a, b) => a.gravacao.criado_em.localeCompare(b.gravacao.criado_em) || a.tempo_ms - b.tempo_ms);
  const urls = await assinar(linhas.flatMap((m) => [m.imagem_caminho, m.imagem_anotada_caminho].filter(Boolean) as string[]));
  return linhas.map(({ gravacao, imagem_anotada_caminho, ...m }) => ({
    ...m,
    gravacao_nome: gravacao.nome,
    imagem_url: urls[m.imagem_caminho] ?? null,
    imagem_anotada_url: imagem_anotada_caminho ? urls[imagem_anotada_caminho] ?? null : null,
  }));
}

/**
 * POP com links temporários para as imagens dos passos. `imagens` (por imagem_caminho) já aponta
 * para a versão marcada; `telas` traz o original e as marcações, para reabrir o editor.
 */
export async function obter(id: string) {
  const pop = await buscar(id);
  const [marcs, arquivos, gravacoes, lista, refs, referenciado_em] = await Promise.all([
    marcacoesDoPop(pop.conteudo),
    anexos.doPop(id),
    gravacoesDoPop(id, pop.conteudo),
    versoes.doPop.listar(id),
    referencias.resolverDosTextos(referencias.textosDoPop(pop.conteudo).map((t) => t.valor)),
    referencias.referenciadoEm({ tipo: 'pop', id }),
  ]);
  const passos = pop.conteudo.procedimentos.flatMap((p) => p.passos).filter((s) => s.imagem_caminho);
  const finais = passos.map((s) => [s.imagem_caminho!, imagemFinal(s, marcs).caminho!] as const);
  const urls = await assinar([...finais.map(([, f]) => f), ...[...marcs.values()].map((m) => m.imagem_caminho)]);
  const imagens = Object.fromEntries(finais.filter(([, f]) => urls[f]).map(([orig, f]) => [orig, urls[f]]));
  const telasDoPop = Object.fromEntries([...marcs.values()].map((m) => [m.id, {
    gravacao_id: m.gravacao_id,
    pop_id: m.pop_id,
    imagem_url: urls[m.imagem_caminho] ?? null,
    largura: m.largura,
    altura: m.altura,
    anotacoes: m.anotacoes,
  }]));
  const { publicacao_hash: _h, publicacao_v: _v, publicacao_versao: _pv, publicacao_historico: _ph, historico: _hist, ...resto } = pop;
  // Publicado, mas o que está no editor não é o que está na página pública.
  const alteracoes_nao_publicadas = temAlteracoes(pop, finalDoConteudo(pop.conteudo, marcs, arquivos), arquivos);
  // O fluxograma é do processo (decisão 31) e saiu do editor do POP (decisão 137): fica só na página do processo.
  // As versões publicadas, da mais nova para a mais antiga (decisão 138): a aba Versões e a janela de publicar.
  // Os arquivos anexados (decisão 141), com a situação de hoje; em que etapas estão fica no conteúdo.
  return { ...resto, imagens, telas: telasDoPop, gravacoes, arquivos, versoes: lista, alteracoes_nao_publicadas, referencias: refs, referenciado_em };
}

/** Grava o POP novo com quem o criou (decisão 149). Com o banco ainda sem a coluna (migração 0034), grava sem ela. */
async function inserirPop(linha: Record<string, unknown>, criadorId: string | null) {
  const inserir = (l: Record<string, unknown>) => supabase().from('pops').insert(l).select('id').single();
  const r = await inserir(criadorId ? { ...linha, criado_por_id: criadorId } : linha);
  const final = r.error && criadorId && semColunaDoCriador(r.error) ? await inserir(linha) : r;
  if (!final.error) esquecerAcessos(); // o POP novo entra na estrutura já na próxima conferência
  return final;
}

/** POP novo, em branco, dentro de um processo. As gravações de tela são feitas a partir dele. */
/** `autor` ("Elaborado por") é o nome de quem está logado e criou o POP (decisão 137); `criadorId`, a pessoa (decisão 149). */
export async function criar(p: { nome?: string; processo_id?: string }, autor = '', criadorId: string | null = null) {
  const processoId = p.processo_id ?? null;
  let conteudo = conteudoVazio();
  const nome = p.nome?.trim() || 'Novo POP';

  // Código próprio do POP, PO-XXX-XXX-XXX (decisão 271). Sem a migração 0048, o POP usa o código do processo, como antes.
  const codigoDoProcesso = processoId ? (await garantirProcesso(processoId)).codigo : null;
  if (processoId && !conteudo.area) {
    const { data: pr } = await supabase().from('processos').select('area:areas(nome)').eq('id', processoId).maybeSingle();
    const area = (pr?.area as { nome?: string } | null)?.nome;
    if (area) conteudo = { ...conteudo, area };
  }

  const data = await comCodigoNovo('pop', (codigo) => inserirPop({
    tenant_id: TENANT_PADRAO,
    nome,
    codigo,
    conteudo,
    autor,
    versao: '', // a versão vem da publicação (decisão 138)
    historico: [],
    processo_id: processoId,
  }, criadorId), () => codigoDoProcesso ?? gerarCodigoAntigo());
  await tocar(processoId);
  return data;
}

/**
 * As telas dos passos só podem vir do próprio POP ou de uma gravação que a pessoa vê (decisão 183). O conteúdo chega
 * do navegador, e o servidor assina o endereço de cada imagem ao abrir o POP: sem esta conferência, quem edita um POP
 * poderia apontar um passo para o arquivo de outro lugar e abri-lo por aqui. O que já estava salvo no POP continua valendo.
 */
export async function conferirTelasDoConteudo(id: string, conteudo: ConteudoPop, veGravacao: (gravacaoId: string) => Promise<boolean>) {
  const chave = (s: Passo) => `${s.imagem_caminho ?? ''}|${s.marcacao_id ?? ''}`;
  const passos = (c: ConteudoPop) => c.procedimentos.flatMap((p) => p.passos).filter((s) => s.imagem_caminho || s.marcacao_id);
  const novos = passos(conteudo);
  if (!novos.length) return;
  const salvas = new Set(passos((await buscar(id)).conteudo).map(chave));
  const conferir = novos.filter((s) => !salvas.has(chave(s)));
  if (!conferir.length) return;
  const invalida = () => new ErroApi(400, 'Uma das imagens dos passos não é deste POP. Anexe a imagem de novo.');
  const marcs = await marcacoesDoPop({ ...conteudo, procedimentos: [{ nome: '', passos: conferir }] });
  const pasta = telas.pastaDe(dono(id));
  const vistas = new Map<string, boolean>();
  for (const s of conferir) {
    if (!s.marcacao_id) {
      if (!s.imagem_caminho!.startsWith(pasta) || s.imagem_caminho!.includes('..')) throw invalida();
      continue;
    }
    const m = marcs.get(s.marcacao_id);
    if (!m || (s.imagem_caminho && s.imagem_caminho !== m.imagem_caminho)) throw invalida();
    if (m.pop_id === id) continue;
    if (!m.gravacao_id) throw invalida();
    if (!vistas.has(m.gravacao_id)) vistas.set(m.gravacao_id, await veGravacao(m.gravacao_id));
    if (!vistas.get(m.gravacao_id)) throw invalida();
  }
}

async function codigoDoPop(id: string) {
  const { data, error } = await supabase().from('pops').select('codigo').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  return (data?.codigo as string | undefined) ?? null;
}

/**
 * `editorId`: quem fez a alteração. Fica guardado quando muda o documento (nome, identificação ou conteúdo), para
 * "Minhas tarefas" lembrar essa pessoa de publicar (decisão 187). Sem a migração 0042, segue sem guardar.
 */
export async function atualizar(id: string, dados: Partial<{ nome: string; identificacao: string; conteudo: ConteudoPop; status: string; processo_id: string | null }>, editorId: string | null = null) {
  // Mudou de processo: o código do POP não muda (decisão 271). Só um POP ainda com o código antigo (sem a migração
  // 0048), que era o do processo, acompanha o processo novo, como antes.
  const destino = dados.processo_id ? await garantirProcesso(dados.processo_id) : null;
  const codigo = destino && !codigoNovo(await codigoDoPop(id)) ? { codigo: destino.codigo } : {};
  const agora = new Date().toISOString();
  // Os passos comentados guardam a sua identidade mesmo que a tela de quem salva ainda não a conheça (decisão 210).
  if (dados.conteudo) dados = { ...dados, conteudo: await comentarios.manterPassosComentados(id, dados.conteudo) };
  const editou = editorId && (dados.nome !== undefined || dados.identificacao !== undefined || dados.conteudo !== undefined);
  const gravar = (comEditor: boolean) => supabase().from('pops').update({ ...dados, ...codigo, atualizado_em: agora, ...(comEditor ? { editado_por_id: editorId, editado_em: agora } : {}) })
    .eq('tenant_id', TENANT_PADRAO).eq('id', id).select('id, atualizado_em').maybeSingle();
  let { data, error } = await gravar(!!editou);
  if (error && editou && semColunaDoCriador(error)) ({ data, error } = await gravar(false));
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'POP não encontrado');
  if (dados.processo_id !== undefined) esquecerAcessos();
  // O texto mudou: o índice de referências acompanha (decisão 35).
  if (dados.conteudo) await referencias.indexar({ tipo: 'pop', id }, referencias.textosDoPop(dados.conteudo));
  return data;
}

export async function arquivar(id: string, arquivado: boolean) {
  const { data, error } = await supabase().from('pops').update({ arquivado_em: arquivado ? new Date().toISOString() : null, atualizado_em: new Date().toISOString() })
    .eq('tenant_id', TENANT_PADRAO).eq('id', id).select('id, arquivado_em').maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'POP não encontrado');
  return data;
}

/** Apaga o POP com as gravações dele e os prints anexados. Quem confere se está arquivado é `exclusao.ts`. */
export async function excluirDefinitivo(id: string) {
  const { data: gravs, error: e1 } = await supabase().from('gravacoes').select('id').eq('tenant_id', TENANT_PADRAO).eq('pop_id', id);
  if (e1) throw e1;
  for (const g of gravs ?? []) await excluirGravacao(g.id, { preservarTelas: false });
  // Telas do POP: as anexadas ficam na pasta dele; as que vieram de uma gravação já excluída
  // ficaram na pasta da gravação (decisão 34), então são apagadas pelo caminho.
  const { data: doPop, error: e2 } = await supabase().from('gravacao_marcacoes').select('imagem_caminho, imagem_anotada_caminho').eq('tenant_id', TENANT_PADRAO).eq('pop_id', id);
  if (e2) throw e2;
  const caminhos = (doPop ?? []).flatMap((m) => [m.imagem_caminho, m.imagem_anotada_caminho]).filter(Boolean) as string[];
  await armazenamento.apagar(caminhos);
  await telas.removerPasta(dono(id)); // prints anexados no POP
  await anexos.removerDoStorage(id); // arquivos anexados (o cadastro sai junto com o POP)
  const pasta = pastaPublicacao(id); // cópias da versão publicada
  const copias = (await armazenamento.listar(pasta)).filter((a) => !a.pasta);
  await armazenamento.apagar(copias.map((a) => `${pasta}/${a.nome}`));
  const { error } = await supabase().from('pops').delete().eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (error) throw error;
  await referencias.removerDoIndice({ tipo: 'pop', id });
  return { ok: true };
}

// --- Mover e copiar (decisão 36) ---

type ProcessoDestino = { id: string; codigo: string; nome: string; arquivado_em: string | null; areaNome: string };
async function processoDestino(id: string): Promise<ProcessoDestino> {
  const { data, error } = await supabase().from('processos').select('id, codigo, nome, arquivado_em, area:areas(nome)').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Processo não encontrado');
  if (data.arquivado_em) throw new ErroApi(409, 'O processo de destino está arquivado. Restaure-o antes.');
  return { id: data.id as string, codigo: data.codigo as string, nome: data.nome as string, arquivado_em: data.arquivado_em as string | null, areaNome: (data.area as unknown as { nome: string } | null)?.nome ?? '' };
}
const areaDoPop = (pop: { processo: unknown }) => ((pop.processo as { area?: { nome?: string } | null } | null)?.area?.nome ?? null);

/**
 * Move o POP para outro processo (decisão 36). O campo "Área" acompanha; o código do POP não muda (decisão 271);
 * as gravações de tela do POP vão junto. O link público continua o mesmo.
 */
export async function moverParaProcesso(id: string, processoId: string) {
  const pop = await buscar(id);
  if (pop.processo_id === processoId) throw new ErroApi(400, 'O POP já está neste processo.');
  const destino = await processoDestino(processoId);
  await atualizar(id, { processo_id: destino.id, conteudo: { ...pop.conteudo, area: areaDoDocumento(pop.conteudo.area ?? '', areaDoPop(pop), destino.areaNome) } });
  const { error } = await supabase().from('gravacoes').update({ processo_id: destino.id }).eq('tenant_id', TENANT_PADRAO).eq('pop_id', id);
  if (error) throw error;
  await tocar(pop.processo_id as string | null);
  await tocar(destino.id);
  return { processo_id: destino.id };
}

/**
 * Copia o POP para um processo (decisão 36): textos, prints (copiados para a pasta do POP novo, com
 * as marcações), arquivos anexados e referências. A cópia nasce como rascunho, versão 1.0, com link público próprio e
 * a mesma identificação (a pessoa ajusta). Gravações de tela não vão.
 */
export async function copiar(id: string, p: { processo_id: string; nome?: string }, quemCopia = '', criadorId: string | null = null) {
  const pop = await buscar(id);
  const destino = await processoDestino(p.processo_id);
  const mesmo = pop.processo_id === destino.id;
  const nome = p.nome?.trim() || (mesmo ? `${pop.nome} (cópia)` : pop.nome);
  const db = supabase();
  // Quem copia é quem criou a cópia (decisão 149): a prévia dela é dessa pessoa.
  // A cópia é outro POP e ganha código próprio (decisão 271).
  const novo = await comCodigoNovo('pop', (codigo) => inserirPop({
    tenant_id: TENANT_PADRAO, nome, codigo, identificacao: '', versao: '', autor: quemCopia || pop.autor, status: 'rascunho',
    processo_id: destino.id, conteudo: conteudoVazio(), historico: [],
  }, criadorId), () => destino.codigo);
  const novoId = novo.id as string;
  const marcs = await marcacoesDoPop(pop.conteudo);
  const comPrints = await copiarPrints(pop.conteudo, marcs, novoId);
  // Os arquivos anexados vão junto (decisão 141): cada um vira um arquivo do POP novo, nas mesmas etapas.
  const novos = await anexos.copiarParaPop(id, novoId, quemCopia);
  const conteudo = anexos.soArquivosExistentes({
    ...comPrints,
    procedimentos: comPrints.procedimentos.map((e) => (e.arquivos ? { ...e, arquivos: e.arquivos.map((x) => novos.get(x) ?? x) } : e)),
  }, new Set(novos.values()));
  conteudo.area = areaDoDocumento(conteudo.area ?? '', areaDoPop(pop), destino.areaNome);
  // A cópia é outro POP: a identificação (o código no cabeçalho) e o executor são de cada POP e ficam para preencher
  // (decisão 229). Sem eles, a cópia não publica.
  conteudo.executor = '';
  const { error: e2 } = await db.from('pops').update({ conteudo }).eq('tenant_id', TENANT_PADRAO).eq('id', novoId);
  if (e2) throw e2;
  await referencias.indexar({ tipo: 'pop', id: novoId }, referencias.textosDoPop(conteudo));
  await tocar(destino.id);
  return { id: novoId };
}

/**
 * Cada print usado nos passos vira um arquivo (e uma tela) do POP novo; a marcação desenhada vai junto. Os prints são
 * copiados vários ao mesmo tempo: um de cada vez, um POP com 80 prints levava um minuto e meio para copiar.
 */
async function copiarPrints(conteudo: ConteudoPop, marcs: Map<string, MarcacaoDoPop>, novoId: string): Promise<ConteudoPop> {
  const db = supabase();
  const pasta = telas.pastaDe(dono(novoId));
  const ext = (c: string) => c.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() ?? 'png';
  // O mesmo print pode estar em mais de um passo: é copiado uma vez só, com a marcação do primeiro passo que o usa.
  const primeiroPasso = new Map<string, Passo>();
  for (const p of conteudo.procedimentos) for (const s of p.passos) if (s.imagem_caminho && !primeiroPasso.has(s.imagem_caminho)) primeiroPasso.set(s.imagem_caminho, s);
  const copias = new Map<string, { caminho: string; marcacao_id: string } | null>();
  await emParalelo([...primeiroPasso.keys()], 8, async (original) => {
    const s = primeiroPasso.get(original)!;
    const m = s.marcacao_id ? marcs.get(s.marcacao_id) : undefined;
    const base = `${pasta}tela-${crypto.randomUUID()}`;
    const caminho = `${base}.${ext(original)}`;
    try {
      await armazenamento.copiar(original, caminho);
      let anotada: string | null = null;
      if (m?.imagem_anotada_caminho) { anotada = `${base}-marcada.png`; await armazenamento.copiar(m.imagem_anotada_caminho, anotada); }
      const { data, error } = await db.from('gravacao_marcacoes').insert({
        tenant_id: TENANT_PADRAO, pop_id: novoId, tempo_ms: null, imagem_caminho: caminho, largura: m?.largura ?? s.imagem_largura ?? null, altura: m?.altura ?? s.imagem_altura ?? null,
        incluir_no_pop: true, anotacoes: m?.anotacoes ?? null, imagem_anotada_caminho: anotada, anotada_largura: m?.anotada_largura ?? null, anotada_altura: m?.anotada_altura ?? null,
      }).select('id').single();
      if (error) throw error;
      copias.set(original, { caminho, marcacao_id: data.id as string });
    } catch (e) {
      // Não deu para copiar o arquivo: o passo fica apontando para o print original (some se ele for apagado).
      console.warn(`cópia do POP ${novoId}: print ${original} não foi copiado (${e instanceof Error ? e.message : e})`);
      copias.set(original, null);
    }
  });
  const passoCopiado = (s: Passo): Passo => {
    if (!s.imagem_caminho) return s;
    const c = copias.get(s.imagem_caminho);
    if (c) return { ...s, imagem_caminho: c.caminho, marcacao_id: c.marcacao_id };
    const { marcacao_id: _m, ...resto } = s;
    return resto;
  };
  return { ...conteudo, procedimentos: conteudo.procedimentos.map((p) => ({ ...p, passos: p.passos.map(passoCopiado) })) };
}

// --- Prints anexados direto no POP (telas que não vieram de uma gravação) ---

export const urlDeUploadTela = (id: string, extensao: string) => telas.urlDeUpload(dono(id), 'imagem', extensao);
export const criarTela = (id: string, m: { imagem_caminho: string; largura?: number; altura?: number }) => telas.criar(dono(id), m);
export const salvarAnotacaoTela = (id: string, telaId: string, a: { anotacoes: Anotacoes; imagem_anotada_caminho: string; largura: number; altura: number } | null) =>
  telas.salvarAnotacao(dono(id), telaId, a);
export const excluirTela = (id: string, telaId: string) => telas.excluir(dono(id), telaId);

/**
 * Leva para o POP as telas de uma gravação que ainda não estão nele (ex.: gravação continuada
 * depois de o POP existir). Entram como passos de um procedimento novo, na ordem do tempo.
 */
export async function adicionarTelasDaGravacao(id: string, gravacaoId: string) {
  const pop = await buscar(id);
  const { data, error } = await supabase().from('gravacao_marcacoes')
    .select('id, imagem_caminho, largura, altura, instrucao, instrucao_ia')
    .eq('tenant_id', TENANT_PADRAO).eq('gravacao_id', gravacaoId).eq('incluir_no_pop', true).order('tempo_ms');
  if (error) throw error;
  const usadas = telasUsadas(pop.conteudo);
  const novas = (data ?? []).filter((t) => !usadas.has(t.id));
  if (!novas.length) return { adicionadas: 0 };
  const passos: Passo[] = novas.map((t) => ({
    texto: t.instrucao || t.instrucao_ia || '',
    imagem_caminho: t.imagem_caminho,
    imagem_largura: t.largura ?? undefined,
    imagem_altura: t.altura ?? undefined,
    marcacao_id: t.id,
  }));
  const conteudo: ConteudoPop = { ...pop.conteudo, procedimentos: [...pop.conteudo.procedimentos, { nome: `Telas adicionadas em ${hoje()}`, passos }] };
  await atualizar(id, { conteudo });
  return { adicionadas: novas.length };
}

/** Os passos com a imagem que vai para o documento: a versão marcada de cada tela (com o tamanho dela, que muda com o recorte). */
export function comImagensFinais(conteudo: ConteudoPop, marcs: Map<string, MarcacaoDoPop>): ConteudoPop {
  return {
    ...conteudo,
    procedimentos: conteudo.procedimentos.map((p) => ({
      ...p,
      passos: p.passos.map((s) => {
        if (!s.imagem_caminho) return s;
        const f = imagemFinal(s, marcs);
        return { ...s, imagem_caminho: f.caminho, imagem_largura: f.largura, imagem_altura: f.altura };
      }),
    })),
  };
}

/** O conteúdo como é comparado e publicado: a imagem final de cada passo e, nas etapas, só os arquivos que existem. */
/** O POP publicado tem alterações que ainda não foram publicadas (a mesma conta da tela do POP). */
export async function temAlteracoesNaoPublicadas(id: string) {
  const pop = await buscar(id);
  if (pop.status !== 'publicado') return false;
  const [marcs, arquivos] = await Promise.all([marcacoesDoPop(pop.conteudo), anexos.doPop(id)]);
  return temAlteracoes(pop, finalDoConteudo(pop.conteudo, marcs, arquivos), arquivos);
}

/**
 * Dos POPs dados, quais estão publicados com alterações não publicadas (a mesma conta de `temAlteracoesNaoPublicadas`),
 * lendo as telas e os arquivos de todos de uma vez: o relatório da organização (decisão 272) confere centenas de POPs.
 * O `conteudo` vem como `buscar` devolve, com a "Área" já trocada pelo nome atual da área.
 */
export async function comAlteracoesNaoPublicadas(pops: (ComPublicacao & { id: string; conteudo: ConteudoPop })[]): Promise<Set<string>> {
  const publicados = pops.filter((p) => p.status === 'publicado');
  const ids = [...new Set(publicados.flatMap((p) => [...telasUsadas(p.conteudo)]))];
  const marcs = new Map<string, MarcacaoDoPop>();
  const lotes = Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, (i + 1) * 150));
  const [arquivos] = await Promise.all([
    anexos.dosPops(publicados.map((p) => p.id)),
    emParalelo(lotes, 6, async (lote) => {
      const { data, error } = await supabase().from('gravacao_marcacoes')
        .select('id, gravacao_id, pop_id, imagem_caminho, largura, altura, anotacoes, imagem_anotada_caminho, anotada_largura, anotada_altura')
        .eq('tenant_id', TENANT_PADRAO).in('id', lote);
      if (error) throw error;
      for (const m of data as MarcacaoDoPop[]) marcs.set(m.id, m);
    }),
  ]);
  return new Set(publicados.filter((p) => { const a = arquivos.get(p.id) ?? []; return temAlteracoes(p, finalDoConteudo(p.conteudo, marcs, a), a); }).map((p) => p.id));
}

// O tempo e a frequência vão junto para a versão publicada (decisão 216): saem no rodapé do documento.
const finalDoConteudo = (conteudo: ConteudoPop, marcs: Map<string, MarcacaoDoPop>, arquivos: { id: string }[]) =>
  anexos.soArquivosExistentes(comImagensFinais(conteudo, marcs), new Set(arquivos.map((a) => a.id)));

/** O estado do POP para comparar com a versão publicada e para publicar: o conteúdo final e os arquivos anexados. */
export async function estadoFinal(pop: { id: string; conteudo: ConteudoPop }) {
  const [marcs, arquivos] = await Promise.all([marcacoesDoPop(pop.conteudo), anexos.doPop(pop.id)]);
  return { conteudo: finalDoConteudo(pop.conteudo, marcs, arquivos), arquivos };
}

/**
 * Os arquivos como o PDF mostra: da lista dada, os que existem e não expiraram. O link abre o arquivo na página
 * pública do POP, e só existe se ela está no ar e o arquivo faz parte da versão publicada.
 */
export async function arquivosDoDocumento(popId: string, lista: ArquivoDaVersao[], origem: string): Promise<ArquivoDoDocumento[]> {
  if (!lista.length) return [];
  const [vivos, { data }] = await Promise.all([
    anexos.paraLeitura(popId, lista),
    supabase().from('pops').select('status, link_publico, link_publico_ativo, arquivado_em, publicados:publicacao->arquivos').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle(),
  ]);
  const pop = data as { status: string; link_publico: string; link_publico_ativo: boolean; arquivado_em: string | null; publicados: { id: string }[] | null } | null;
  const noAr = !!pop && pop.status === 'publicado' && pop.link_publico_ativo && !pop.arquivado_em;
  const publicados = new Set((pop?.publicados ?? []).map((a) => a.id));
  return vivos.map((a) => ({ id: a.id, nome: a.nome, descricao: a.descricao, validade: a.validade, link: noAr && publicados.has(a.id) ? `${origem}/p/${pop!.link_publico}?arquivo=${a.id}` : null }));
}

/** Link público "só o fluxograma" do processo (decisão 32): o "Abrir diagrama" do documento leva para ele. */
export const linkDoFluxograma = (origem: string, link: string) => `${origem}/f/${link}`;

export type BaseDocumento = { nome: string; codigo: string; identificacao: string; versao: string; autor: string; criado_em: string; historico: Historico[]; conteudo: ConteudoPop };
/** O que o documento leva além do conteúdo: o link do fluxograma publicado e a organização (rodapé). */
export type ContextoDoDocumento = { linkFluxograma: string | null; organizacao: string | null; arquivos?: ArquivoDoDocumento[] };

/** Gera o PDF do POP a partir do conteúdo (com as imagens já nos caminhos finais). `origem` é a base dos links públicos das referências. O POP sai só em PDF (decisão 79). `referenciasResolvidas`: quem já consultou as referências do texto passa o resultado, para não consultar de novo. */
export async function gerarDocumento(base: BaseDocumento, contexto: ContextoDoDocumento, origem: string, referenciasResolvidas?: Awaited<ReturnType<typeof referencias.resolverDosTextos>>) {
  const { imagens, completo } = await imagensDoPdf(base.conteudo.procedimentos.flatMap((p) => p.passos.map((s) => s.imagem_caminho)).filter(Boolean) as string[]);
  const dados: DadosPop = {
    ...base.conteudo,
    nome: base.nome,
    codigo: base.codigo,
    identificacao: base.identificacao,
    versao: base.versao,
    autor: base.autor,
    criado_em: base.criado_em,
    historico: base.historico,
    organizacao: contexto.organizacao,
    link_fluxograma: contexto.linkFluxograma,
    arquivos: contexto.arquivos ?? [],
    referencias: referencias.paraDocumento(referenciasResolvidas ?? await referencias.resolverDosTextos(referencias.textosDoPop(base.conteudo).map((t) => t.valor)), origem),
  };
  const nomeBase = `POP ${base.identificacao ? `${base.identificacao} ` : ''}${base.nome}`.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  return { arquivo: await gerarPdf(dados, imagens), nomeArquivo: `${nomeBase}.pdf`, provisorio: !completo };
}

/**
 * PDF do POP como está agora (o que a área está editando). Se é igual à última versão publicada, sai com o número
 * dela; se nunca foi publicado ou tem alterações não publicadas, sai como "Rascunho", com uma linha no histórico
 * dizendo isso (decisão 138).
 */
export async function pdf(id: string, origem: string) {
  const original = await buscar(id);
  const { conteudo, arquivos } = await estadoFinal(original);
  const [fluxo, lista] = await Promise.all([original.processo_id ? fluxogramaDoProcesso(original.processo_id) : null, versoes.doPop.listar(id)]);
  const rascunho = !lista.length || temAlteracoes(original, conteudo, arquivos);
  const historico = historicoDasVersoes(lista);
  if (rascunho) historico.push({ data: hoje(), elaborado_por: original.autor, revisao: lista.length ? `Rascunho: alterações ainda não publicadas (depois da ${lista[0].versao})` : 'Rascunho: ainda não publicado' });
  const contexto = { linkFluxograma: fluxo ? linkDoFluxograma(origem, fluxo.link_publico) : null, organizacao: original.processo?.area?.organizacao?.nome ?? null, arquivos: await arquivosDoDocumento(id, arquivos, origem) };
  return gerarDocumento({ ...original, versao: rascunho ? 'Rascunho' : lista[0].versao, historico, conteudo }, contexto, origem);
}

