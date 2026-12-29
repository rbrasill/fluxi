// Conferências do catálogo da Biblioteca (lib/biblioteca/catalogo.ts): o que aparece para cada pessoa.
import { isDeepStrictEqual } from 'node:util';
import { assinaturaDoCatalogo, consultados, exemplosDeBusca, indexar, localizador, montarCatalogo, processosDaArea, recentes, resumir } from '../../lib/biblioteca/catalogo.ts';
import {
  A1, A_DA_O2, A_VAZIA, CODIGO_ANTIGO_P1, O1, O2, P1, P2, P_ARQUIVADO, Q1, Q2, Q_ARQUIVADO, Q_RASCUNHO, catalogoDeExemplo, linhas, linhasComSeis,
} from './dados.mjs';

export default async function (confere) {
  const acervo = indexar(linhas);
  const c = montarCatalogo(acervo, () => true, {});
  confere('o catálogo de exemplo, inteiro', isDeepStrictEqual(c, catalogoDeExemplo), c);
  confere('organização: a primeira em ordem alfabética quando nada é pedido', c.organizacao.nome === 'Empresa Exemplo' && c.organizacoes.length === 2);
  confere('nome e resumo vêm da publicação, não do cadastro', c.processos.find((p) => p.id === P1).nome === 'Compra de materiais' && !JSON.stringify(c).includes('RASCUNHO'));
  confere('processo sem publicação entra pelo POP publicado, como não publicado e sem resumo', (() => { const p = c.processos.find((x) => x.id === P2); return p && !p.publicado && p.resumo === '' && p.nome === 'Recebimento' && p.pops === 1; })());
  confere('arquivado e rascunho ficam de fora', !c.processos.some((p) => p.id === P_ARQUIVADO) && !c.pops.some((o) => o.id === Q_ARQUIVADO || o.id === Q_RASCUNHO));
  // Removido da Biblioteca (decisão 332): some como o arquivado, e o processo leva os POPs dele.
  const semDocumento = (tabela, id) => montarCatalogo(indexar({ ...linhas, [tabela]: linhas[tabela].map((l) => (l.id === id ? { ...l, fora_da_biblioteca_em: '2026-12-20T13:00:00.000Z' } : l)) }), () => true, {});
  const semP1 = semDocumento('processos', P1), semQ1 = semDocumento('pops', Q1);
  confere('processo removido: some com os POPs dele, e a área que ficou vazia também', !semP1.processos.some((p) => p.id === P1) && !semP1.pops.some((o) => o.processo_id === P1) && !semP1.areas.some((a) => a.id === A1) && semP1.processos.some((p) => p.id === P2), semP1);
  confere('POP removido: some sozinho, e a contagem do processo acompanha', !semQ1.pops.some((o) => o.id === Q1) && semQ1.pops.length === c.pops.length - 1 && semQ1.processos.find((p) => p.id === P1).pops === c.processos.find((p) => p.id === P1).pops - 1, semQ1);
  confere('removido: a assinatura muda, e a busca relê o índice', assinaturaDoCatalogo(semP1) !== assinaturaDoCatalogo(c) && assinaturaDoCatalogo(semQ1) !== assinaturaDoCatalogo(c));
  confere('campo nulo ou ausente: o mesmo catálogo', isDeepStrictEqual(montarCatalogo(indexar({ ...linhas, processos: linhas.processos.map((l) => ({ ...l, fora_da_biblioteca_em: null })), pops: linhas.pops.map((l) => ({ ...l, fora_da_biblioteca_em: null })) }), () => true, {}), c));
  confere('área sem documento não aparece', !c.areas.some((a) => a.id === A_VAZIA));
  const soPop = montarCatalogo(acervo, (t, id) => t === 'pop' ? id === Q2 : id === P2, {});
  confere('quem só consulta um POP vê só ele, o processo e a área dele', soPop.pops.length === 1 && soPop.processos.length === 1 && soPop.areas.length === 1);
  // Com o acesso de hoje quem vê o POP vê o processo; se um dia não vir, o nome do cadastro continua fora.
  const semOProcesso = montarCatalogo(acervo, (t) => t === 'pop', {}).processos.find((p) => p.id === P1);
  confere('processo que a pessoa não consulta: o nome publicado e mais nada', semOProcesso.nome === 'Compra de materiais' && !semOProcesso.publicado && semOProcesso.resumo === '' && semOProcesso.codigo_publicado === null, semOProcesso);
  confere('código publicado: só quando não é o de hoje', c.processos.find((p) => p.id === P1).codigo_publicado === CODIGO_ANTIGO_P1 && c.pops.find((o) => o.id === Q2).codigo_publicado === null);
  // Um documento por vez, de qualquer organização: o mesmo que o catálogo diz, sem montar o catálogo.
  const tudo = consultados(acervo, () => true), doisCatalogos = [c, montarCatalogo(acervo, () => true, { org: O2 })];
  confere('um documento por vez: igual ao do catálogo, nas duas organizações', doisCatalogos.every((x) => x.processos.every((p) => isDeepStrictEqual(tudo.processo(p.id), p)) && x.pops.every((o) => isDeepStrictEqual(tudo.pop(o.id), o))));
  confere('um documento por vez: arquivado, rascunho e inexistente não vêm', [P_ARQUIVADO, 'x'].every((id) => tudo.processo(id) === null) && [Q_ARQUIVADO, Q_RASCUNHO, 'x'].every((id) => tudo.pop(id) === null));
  const soQ2 = consultados(acervo, (t, id) => t === 'pop' && id === Q2);
  confere('um documento por vez: só o que a pessoa consulta', soQ2.pop(Q2)?.id === Q2 && soQ2.popsDoProcesso(P1).length === 0 && soQ2.popsDoProcesso(P2).length === 1 && soQ2.processo(P1) === null && soQ2.processo(P2)?.publicado === false);
  confere('sem nada para consultar: catálogo vazio', (() => { const v = montarCatalogo(acervo, () => false, {}); return v.organizacao === null && !v.organizacoes.length && !v.areas.length; })());
  confere('pedido por organização e por área', montarCatalogo(acervo, () => true, { org: O2 }).organizacao.id === O2 && montarCatalogo(acervo, () => true, { area: A_DA_O2 }).organizacao.id === O2 && montarCatalogo(acervo, () => true, { org: 'nao-existe' }).organizacao.id === O1);
  confere('recentes e exemplos', recentes(c).length <= 5 && recentes(c)[0].publicado_em >= recentes(c)[1].publicado_em && exemplosDeBusca(c).every((n) => c.processos.some((p) => p.publicado && p.nome === n)));
  const cComSeis = montarCatalogo(indexar(linhasComSeis), () => true, {});
  confere('processos da área, com o resto contado', (() => { const r = processosDaArea(cComSeis, A1); return r.nomes.length === 4 && r.mais === 2; })());
  confere('onde está: área, processo do POP e a marca do não publicado', localizador(c)({ tipo: 'pop', ...c.pops[0] }) === 'Compras · Compra de materiais' && localizador(c)({ tipo: 'processo', ...c.processos.find((p) => p.id === P2) }) === 'Almoxarifado · Processo não publicado' && localizador(null)({ tipo: 'pop', ...c.pops[0] }) === '');
  confere('resumir corta em 240 com reticências', resumir('a'.repeat(300)).length === 241 && resumir('curto') === 'curto');
  // A assinatura diz quando o índice da busca ficou velho.
  const a0 = assinaturaDoCatalogo(c);
  confere('assinatura: igual para o mesmo catálogo', a0 === assinaturaDoCatalogo(structuredClone(c)));
  confere('assinatura: muda com publicação nova, documento a menos e outra organização',
    a0 !== assinaturaDoCatalogo({ ...c, pops: c.pops.map((o, i) => (i ? o : { ...o, publicado_em: '2027-01-01T00:00:00.000Z' })) })
    && a0 !== assinaturaDoCatalogo({ ...c, pops: c.pops.slice(1) })
    && a0 !== assinaturaDoCatalogo(montarCatalogo(acervo, () => true, { org: O2 })));
  confere('assinatura: o ícone da área não a muda', a0 === assinaturaDoCatalogo({ ...c, areas: c.areas.map((a) => ({ ...a, icone: null })) }));
  confere('assinatura: não depende da ordem das listas', a0 === assinaturaDoCatalogo({ ...c, processos: [...c.processos].reverse(), pops: [...c.pops].reverse() }));
  // Um valor fixo: o servidor e o navegador precisam chegar ao mesmo.
  confere('assinatura: curta, com o valor de sempre', a0 === '2clfdgl4l2w' && cComSeis.processos.length === 7 && assinaturaDoCatalogo(cComSeis).length <= 11, a0);
  confere('assinatura: sem catálogo, vazia', assinaturaDoCatalogo(null) === '');
}
