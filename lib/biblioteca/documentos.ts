// As regras das páginas de processo e de POP da Biblioteca (decisão 323): o que aparece de referências, processos
// vizinhos, contagens e links do PDF. Regras puras: o servidor entrega o que a pessoa consulta.
import { chaveRef, rotuloDoc, type Doc, type ReferenciaResolvida } from '@/lib/referencias';
import type { ArquivoDoDocumento } from '@/lib/pop/documento';
import type { EtapaPublica } from '@/lib/processo/etapas';
import type { ConexaoPublicada, ConexoesPublicadas } from '@/lib/server/conexoes';
import { norm } from './busca';
import type { Consultados } from './catalogo';
import { enderecoNaBiblioteca } from './enderecos';
import type { Vizinho } from './tipos';

/** O documento, só se publicado (todo POP do acervo é) e a pessoa o consulta. */
function publicado(d: Doc, c: Consultados) {
  if (d.tipo === 'pop') {
    const p = c.pop(d.id);
    return p && { nome: p.nome, identificacao: p.identificacao, codigo: p.codigo };
  }
  const p = c.processo(d.id);
  return p?.publicado ? { nome: p.nome, identificacao: null, codigo: p.codigo } : null;
}

/**
 * Só as referências a documentos publicados que a pessoa consulta, com o nome publicado e o endereço na Biblioteca. As
 * outras saem, e o texto mostra o rótulo que já estava salvo nele.
 */
export function referenciasDaBiblioteca(docs: Doc[], c: Consultados): Record<string, ReferenciaResolvida> {
  return Object.fromEntries(docs.flatMap(({ tipo, id }) => {
    const doc = publicado({ tipo, id }, c);
    if (!doc) return [];
    const referencia: ReferenciaResolvida = { tipo, id, ...doc, rotulo: rotuloDoc({ tipo, ...doc }), situacao: 'ok', publico: true, url_app: '', url_publica: enderecoNaBiblioteca(tipo, id) };
    return [[chaveRef({ tipo, id }), referencia]];
  }));
}

/** Os processos ligados que a pessoa consulta e estão publicados, com o nome publicado e a área. */
export function vizinhosVisiveis(conexoes: ConexoesPublicadas | undefined, c: Consultados): { anteriores: Vizinho[]; posteriores: Vizinho[] } {
  const visiveis = (lista: ConexaoPublicada[] = []): Vizinho[] => lista.flatMap(({ id }) => {
    const p = c.processo(id);
    return p?.publicado ? [{ id, nome: p.nome, area: c.nomeDaArea(p.area_id) }] : [];
  });
  return { anteriores: visiveis(conexoes?.anteriores), posteriores: visiveis(conexoes?.posteriores) };
}

/** "10, com 28 atividades"; só o número quando não há atividades; vazio sem etapas. */
export function contagemDeEtapas(etapas: EtapaPublica[]): string {
  if (!etapas.length) return '';
  const atividades = etapas.reduce((t, e) => t + e.subetapas.length, 0);
  return atividades ? `${etapas.length}, com ${atividades} ${atividades === 1 ? 'atividade' : 'atividades'}` : String(etapas.length);
}

/** Quem está envolvido só aparece quando acrescenta algo: outra área ou outro cargo além dos que já estão na página. */
export function outrosEnvolvidos(envolvidos: { area: string; cargo: string }[], area: string, executor: string): string {
  const chave = (s: string) => norm(s).trim();
  const difere = (valor: string, daPagina: string) => !!chave(valor) && chave(valor) !== chave(daPagina);
  return envolvidos
    .filter((e) => difere(e.area, area) || difere(e.cargo, executor))
    .map((e) => [e.area, e.cargo].filter(Boolean).join(': '))
    .join('; ');
}

/** No PDF baixado pela Biblioteca, "Abrir diagrama" e os arquivos levam às páginas dela, não às públicas. */
export function linksDoPdfDoPop(origem: string, popId: string, processo: { id: string; tem_fluxograma: boolean } | null, arquivos: ArquivoDoDocumento[]): { linkFluxograma: string | null; arquivos: ArquivoDoDocumento[] } {
  const pop = `${origem}${enderecoNaBiblioteca('pop', popId)}`;
  return {
    linkFluxograma: processo?.tem_fluxograma ? `${origem}${enderecoNaBiblioteca('processo', processo.id)}#fluxograma` : null,
    arquivos: arquivos.map((a) => ({ ...a, link: `${pop}?arquivo=${a.id}` })),
  };
}
