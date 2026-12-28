// As regras dos documentos da Biblioteca (lib/biblioteca/documentos.ts): referências, vizinhos, contagens e links do PDF.
import { contagemDeEtapas, linksDoPdfDoPop, outrosEnvolvidos, referenciasDaBiblioteca, vizinhosVisiveis } from '../../lib/biblioteca/documentos.ts';
import { catalogoDeExemplo as c, P1, P2, P_FORA, Q1 } from './dados.mjs';

export default async function (confere) {
  const ref = (tipo, id, nome) => ({ tipo, id, nome, identificacao: null, codigo: 'X', rotulo: nome, situacao: 'ok', publico: true, url_app: '/app/x', url_publica: '/p/x' });
  const e = (n) => ({ nome: 'Etapa', equipe: '', texto: '', subetapas: Array.from({ length: n }, () => ({ nome: 'Atividade', equipe: '', texto: '' })) });
  const refs = referenciasDaBiblioteca({ [`pop:${Q1}`]: ref('pop', Q1, 'NOME ATUAL EM RASCUNHO'), [`processo:${P_FORA}`]: ref('processo', P_FORA, 'Processo que a pessoa não vê') }, c);
  confere('referência a documento visível: link da biblioteca e nome publicado', refs[`pop:${Q1}`].url_publica === `/biblioteca/pop/${Q1}` && refs[`pop:${Q1}`].situacao === 'ok' && !refs[`pop:${Q1}`].rotulo.includes('RASCUNHO'));
  confere('referência: identificação, código e rótulo do catálogo', refs[`pop:${Q1}`].nome === 'Abrir pedido de compra no sistema' && refs[`pop:${Q1}`].identificacao === 'COMP-001' && refs[`pop:${Q1}`].codigo === 'PO-EEE-FFF-444' && refs[`pop:${Q1}`].rotulo === 'POP COMP-001 · Abrir pedido de compra no sistema' && refs[`pop:${Q1}`].publico === true);
  const deProcesso = referenciasDaBiblioteca({ [`processo:${P1}`]: { ...ref('processo', P1, 'RASCUNHO compra'), situacao: 'offline', publico: false, url_publica: null } }, c)[`processo:${P1}`];
  confere('referência a processo publicado, mesmo com a página pública desligada', deProcesso.situacao === 'ok' && deProcesso.publico && deProcesso.identificacao === null && deProcesso.rotulo === 'Processo PR-AAA-BBB-222 · Compra de materiais' && deProcesso.url_publica === `/biblioteca/processo/${P1}`);
  confere('referência a documento fora do catálogo: some, sem vazar o nome', !(`processo:${P_FORA}` in refs) && !JSON.stringify(refs).includes('não vê'));
  confere('referência a processo não publicado: some', !(`processo:${P2}` in referenciasDaBiblioteca({ [`processo:${P2}`]: ref('processo', P2, 'Recebimento') }, c)));
  const v = vizinhosVisiveis({ anteriores: [{ id: P_FORA, nome: 'x', area: null, organizacao: null }], posteriores: [{ id: P1, nome: 'nome antigo', area: null, organizacao: null }] }, c);
  confere('vizinhos: só os publicados que a pessoa consulta, com o nome publicado e a área', v.anteriores.length === 0 && v.posteriores[0].nome === 'Compra de materiais' && v.posteriores[0].area === 'Compras');
  confere('vizinhos: não publicado fica de fora', !vizinhosVisiveis({ anteriores: [{ id: P2, nome: 'Recebimento', area: null, organizacao: null }], posteriores: [] }, c).anteriores.length);
  confere('publicação antiga, sem conexões', (() => { const x = vizinhosVisiveis(undefined, c); return !x.anteriores.length && !x.posteriores.length; })());
  confere('contagem de etapas', contagemDeEtapas([e(2), e(0)]) === '2, com 2 atividades' && contagemDeEtapas([e(1)]) === '1, com 1 atividade' && contagemDeEtapas([e(0)]) === '1' && contagemDeEtapas([]) === '');

  confere('envolvidos: só o que não repete a área e quem executa', outrosEnvolvidos([{ area: 'Compras', cargo: 'Comprador' }, { area: 'Financeiro', cargo: 'Analista financeiro' }], 'compras', 'COMPRADOR') === 'Financeiro: Analista financeiro' && outrosEnvolvidos([{ area: 'Compras', cargo: 'Comprador' }], 'Compras', 'Comprador') === '');
  confere('envolvidos: sem acento, outro cargo da mesma área entra, campo vazio não conta', outrosEnvolvidos([{ area: 'Logistica', cargo: 'Tecnico' }, { area: 'Logística', cargo: 'Gerente' }, { area: '', cargo: 'Técnico' }, { area: 'Fiscal', cargo: '' }], 'Logística', 'Técnico') === 'Logística: Gerente; Fiscal');
  const l = linksDoPdfDoPop('https://x.test', Q1, { id: P1, tem_fluxograma: true }, [{ id: 'a1', nome: 'n', descricao: '', link: null }]);
  confere('PDF do POP: fluxograma e arquivos apontam para a biblioteca', l.linkFluxograma === `https://x.test/biblioteca/processo/${P1}#fluxograma` && l.arquivos[0].link === `https://x.test/biblioteca/pop/${Q1}?arquivo=a1`);
  confere('PDF do POP: sem fluxograma publicado, sem link', linksDoPdfDoPop('https://x.test', Q1, null, []).linkFluxograma === null && linksDoPdfDoPop('https://x.test', Q1, { id: P1, tem_fluxograma: false }, []).linkFluxograma === null);
}
