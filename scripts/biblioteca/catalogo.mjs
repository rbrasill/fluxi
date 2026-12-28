// Conferências do catálogo da Biblioteca (lib/biblioteca/catalogo.ts): o que aparece para cada pessoa.
import { isDeepStrictEqual } from 'node:util';
import { exemplosDeBusca, montarCatalogo, processosDaArea, recentes, resumir } from '../../lib/biblioteca/catalogo.ts';
import {
  A1, A2, A_DA_O2, A_VAZIA, CODIGO_ANTIGO_P1, O1, O2, P1, P2, P_ARQUIVADO, Q2, Q_ARQUIVADO, Q_RASCUNHO, catalogoDeExemplo, linhas, linhasComSeis,
} from './dados.mjs';

export default async function (confere) {
  const c = montarCatalogo(linhas, () => true, {});
  confere('o catálogo de exemplo, inteiro', isDeepStrictEqual(c, catalogoDeExemplo), c);
  confere('organização: a primeira em ordem alfabética quando nada é pedido', c.organizacao.nome === 'Empresa Exemplo' && c.organizacoes.length === 2);
  confere('nome e resumo vêm da publicação, não do cadastro', c.processos.find((p) => p.id === P1).nome === 'Compra de materiais' && !JSON.stringify(c).includes('RASCUNHO'));
  confere('processo sem publicação entra pelo POP publicado, como não publicado e sem resumo', (() => { const p = c.processos.find((x) => x.id === P2); return p && !p.publicado && p.resumo === '' && p.nome === 'Recebimento' && p.pops === 1; })());
  confere('arquivado e rascunho ficam de fora', !c.processos.some((p) => p.id === P_ARQUIVADO) && !c.pops.some((o) => o.id === Q_ARQUIVADO || o.id === Q_RASCUNHO));
  confere('área sem documento não aparece', !c.areas.some((a) => a.id === A_VAZIA));
  const soPop = montarCatalogo(linhas, (t, id) => t === 'pop' ? id === Q2 : id === P2, {});
  confere('quem só consulta um POP vê só ele, o processo e a área dele', soPop.pops.length === 1 && soPop.processos.length === 1 && soPop.areas.length === 1);
  // Com o acesso de hoje quem vê o POP vê o processo; se um dia não vir, o nome do cadastro continua fora.
  const semOProcesso = montarCatalogo(linhas, (t) => t === 'pop', {}).processos.find((p) => p.id === P1);
  confere('processo que a pessoa não consulta: o nome publicado e mais nada', semOProcesso.nome === 'Compra de materiais' && !semOProcesso.publicado && semOProcesso.resumo === '' && semOProcesso.codigo_publicado === null, semOProcesso);
  confere('código publicado: só quando não é o de hoje', c.processos.find((p) => p.id === P1).codigo_publicado === CODIGO_ANTIGO_P1 && c.pops.find((o) => o.id === Q2).codigo_publicado === null);
  const todas = montarCatalogo(linhas, () => true, { todas: true });
  confere('todas as organizações num catálogo só', [A1, A2, A_DA_O2].every((id) => todas.areas.some((a) => a.id === id)) && todas.processos.length === 3 && todas.pops.length === 2 && todas.organizacoes.length === 2, todas);
  confere('sem nada para consultar: catálogo vazio', (() => { const v = montarCatalogo(linhas, () => false, {}); return v.organizacao === null && !v.organizacoes.length && !v.areas.length; })());
  confere('pedido por organização e por área', montarCatalogo(linhas, () => true, { org: O2 }).organizacao.id === O2 && montarCatalogo(linhas, () => true, { area: A_DA_O2 }).organizacao.id === O2 && montarCatalogo(linhas, () => true, { org: 'nao-existe' }).organizacao.id === O1);
  confere('recentes e exemplos', recentes(c).length <= 5 && recentes(c)[0].publicado_em >= recentes(c)[1].publicado_em && exemplosDeBusca(c).every((n) => c.processos.some((p) => p.publicado && p.nome === n)));
  const cComSeis = montarCatalogo(linhasComSeis, () => true, {});
  confere('processos da área, com o resto contado', (() => { const r = processosDaArea(cComSeis, A1); return r.nomes.length === 4 && r.mais === 2; })());
  confere('resumir corta em 240 com reticências', resumir('a'.repeat(300)).length === 241 && resumir('curto') === 'curto');
}
