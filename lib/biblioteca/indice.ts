// As partes buscáveis de cada documento publicado (índice da busca da Biblioteca). Regras puras, sobre o que a página mostra.
import { etapasDoDocumento } from '@/lib/pop/documento';
import type { ConteudoPop } from '@/lib/pop/schema';
import { textoPuro } from '@/lib/pop/texto-rico';
import type { EtapaPublica, PassoPublico } from '@/lib/processo/etapas';
import type { ParteDoIndice } from './tipos';

export const chaveDoDocumento = (tipo: 'processo' | 'pop', id: string) => `${tipo}:${id}`;

/** O nome num rótulo montado aqui ("Etapa 1: Nome"): o que vem depois do primeiro ": "; vazio em "Objetivo" ou "Etapa 2". */
export const nomeDoRotulo = (rotulo: string) => (rotulo.includes(': ') ? rotulo.slice(rotulo.indexOf(': ') + 2) : '');

const limpo = (valor: string) => textoPuro(valor).trim();
const comTexto = (partes: ParteDoIndice[]) => partes.filter((p) => p.texto);
/** Uma etapa ou atividade: o texto (mesmo vazio: o nome dela é buscável pelo rótulo) e, numa parte só dele, quem executa. */
const doPasso = (ancora: string, rotulo: string, p: PassoPublico): ParteDoIndice[] => {
  const equipe = limpo(p.equipe);
  return [{ ancora, rotulo, texto: limpo(p.texto) }, ...(equipe ? [{ ancora, rotulo, texto: equipe, executor: true as const }] : [])];
};

export function partesDoProcesso(p: { descricao: string; etapas: EtapaPublica[] }): ParteDoIndice[] {
  const etapas = p.etapas.flatMap((e, i) => {
    const ancora = `etapa-${i + 1}`;
    return [
      ...doPasso(ancora, `Etapa ${i + 1}: ${e.nome}`, e),
      ...e.subetapas.flatMap((a, k) => doPasso(ancora, `Atividade ${i + 1}.${k + 1}: ${a.nome}`, a)),
    ];
  });
  return [...comTexto([{ ancora: '', rotulo: 'Descrição', texto: limpo(p.descricao) }]), ...etapas];
}

export function partesDoPop(c: ConteudoPop): ParteDoIndice[] {
  const topo = [
    { ancora: '', rotulo: 'Objetivo', texto: limpo(c.objetivo) },
    { ancora: '', rotulo: 'Quem executa', texto: limpo(c.executor) },
  ];
  // A mesma lista da página: a etapa que ela não mostra não conta, e o link cai na etapa certa.
  const passos = etapasDoDocumento(c.procedimentos, () => true).flatMap((e, i) => {
    const ancora = `etapa-${i + 1}`, rotulo = `Etapa ${i + 1}${e.nome ? `: ${e.nome}` : ''}`;
    const partes = comTexto(e.passos.map((s) => ({ ancora, rotulo, texto: limpo(s.texto) })));
    // A etapa feita só de imagens é achada pelo nome.
    return partes.length || !e.nome ? partes : [{ ancora, rotulo, texto: '' }];
  });
  return [...comTexto(topo), ...passos];
}
