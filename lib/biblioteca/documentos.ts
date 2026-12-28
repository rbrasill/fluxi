// As regras das páginas de processo e de POP da Biblioteca (decisão 323): o que aparece de referências, processos
// vizinhos, contagens e links do PDF. Regras puras: o servidor entrega o catálogo do que a pessoa consulta.
import { rotuloDoc, type ReferenciaResolvida, type TipoDoc } from '@/lib/referencias';
import type { ArquivoDoDocumento } from '@/lib/pop/documento';
import type { EtapaPublica } from '@/lib/processo/etapas';
import type { ConexaoPublicada, ConexoesPublicadas } from '@/lib/server/conexoes';
import { norm } from './busca';
import { enderecoNaBiblioteca } from './enderecos';
import type { Catalogo, Vizinho } from './tipos';

/** O documento no catálogo, só se publicado (todo POP do catálogo é). */
function publicadoNoCatalogo(tipo: TipoDoc, id: string, c: Catalogo) {
  if (tipo === 'pop') {
    const p = c.pops.find((x) => x.id === id);
    return p && { nome: p.nome, identificacao: p.identificacao, codigo: p.codigo };
  }
  const p = c.processos.find((x) => x.id === id && x.publicado);
  return p && { nome: p.nome, identificacao: null, codigo: p.codigo };
}

/**
 * Só as referências a documentos publicados que a pessoa consulta, com o nome publicado e o endereço na Biblioteca. As
 * outras saem, e o texto mostra o rótulo que já estava salvo nele.
 */
export function referenciasDaBiblioteca(resolvidas: Record<string, ReferenciaResolvida>, c: Catalogo): Record<string, ReferenciaResolvida> {
  return Object.fromEntries(Object.entries(resolvidas).flatMap(([chave, r]) => {
    const doc = publicadoNoCatalogo(r.tipo, r.id, c);
    if (!doc) return [];
    const referencia: ReferenciaResolvida = { ...r, ...doc, rotulo: rotuloDoc({ tipo: r.tipo, ...doc }), situacao: 'ok', publico: true, url_publica: enderecoNaBiblioteca(r.tipo, r.id) };
    return [[chave, referencia]];
  }));
}

/** Os processos ligados que a pessoa consulta e estão publicados, com o nome publicado e a área. */
export function vizinhosVisiveis(conexoes: ConexoesPublicadas | undefined, c: Catalogo): { anteriores: Vizinho[]; posteriores: Vizinho[] } {
  const areas = new Map(c.areas.map((a) => [a.id, a.nome]));
  const visiveis = (lista: ConexaoPublicada[] = []): Vizinho[] => lista.flatMap(({ id }) => {
    const p = c.processos.find((x) => x.id === id && x.publicado);
    return p ? [{ id, nome: p.nome, area: areas.get(p.area_id) ?? '' }] : [];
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
