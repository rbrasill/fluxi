// A leitura do acervo da Biblioteca (lib/server/acervo.ts) com um banco de mentira: quanto tempo ela vale e o que é relido.
import { criarAcervo } from '../../lib/server/acervo.ts';
import { TENANT_PADRAO } from '../../lib/server/supabase.ts';
import { A1, A2, P1, P2, Q1, Q2, linhas } from './dados.mjs';

const DA_PUBLICACAO = /publicacao->/;

/** As tabelas do banco, que o teste muda no meio do caminho. */
const tabelas = () => {
  const doBanco = (l) => ({ ...l, tenant_id: TENANT_PADRAO, publicado_em: l.publicacao?.publicado_em ?? null, publicacao: l.publicacao && { ...l.publicacao, conteudo: { objetivo: l.publicacao.objetivo } } });
  const comCliente = (l) => ({ ...l, tenant_id: TENANT_PADRAO });
  return structuredClone({ organizacoes: linhas.organizacoes.map(comCliente), areas: linhas.areas.map(comCliente), processos: linhas.processos.map(doBanco), pops: linhas.pops.map(doBanco) });
};

export default async function (confere) {
  const variaveis = { SUPABASE_URL: 'http://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste' };
  const antes = Object.fromEntries(Object.keys(variaveis).map((nome) => [nome, process.env[nome]]));
  const rede = globalThis.fetch, relogio = Date.now;
  let agora = relogio(), pedidos = [], caido = false, semIcone = false, semRemovido = false;
  const banco = tabelas();
  try {
    Object.assign(process.env, variaveis);
    Date.now = () => agora;
    globalThis.fetch = async (alvo) => {
      const url = new URL(typeof alvo === 'string' ? alvo : alvo.url ?? alvo), q = url.searchParams, tabela = url.pathname.split('/').pop(), campos = q.get('select');
      const ids = q.get('id')?.match(/^in\.\((.*)\)$/)?.[1].replaceAll('"', '').split(',');
      pedidos.push({ tabela, campos, ids });
      if (caido) return new Response(JSON.stringify({ message: 'fora do ar' }), { status: 400, headers: { 'content-type': 'application/json' } });
      if (semIcone && tabela === 'areas' && /\bicone\b/.test(campos)) return new Response(JSON.stringify({ code: '42703', message: 'column areas.icone does not exist' }), { status: 400, headers: { 'content-type': 'application/json' } });
      if (semRemovido && /\bfora_da_biblioteca_em\b/.test(campos)) return new Response(JSON.stringify({ code: '42703', message: `column ${tabela}.fora_da_biblioteca_em does not exist` }), { status: 400, headers: { 'content-type': 'application/json' } });
      const achadas = banco[tabela].filter((l) => q.get('tenant_id') === `eq.${l.tenant_id}` && (!ids || ids.includes(l.id)));
      // Só saem os campos pedidos: um campo que o servidor esqueceu de pedir faz falta aqui também.
      const pedido = campos.split(',').map((c) => c.trim());
      return new Response(JSON.stringify(achadas.map((l) => Object.fromEntries(pedido.map((c) => {
        const [apelido, caminho] = c.includes(':') ? c.split(':') : [c, c];
        return [apelido, caminho.startsWith('publicacao->') ? caminho.split(/->>?/).slice(1).reduce((v, k) => v?.[k] ?? null, l.publicacao) : l[caminho] ?? null];
      })))), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const lido = async (acervo) => { pedidos = []; const a = await acervo(); return { a, pedidos }; };
    const acervo = criarAcervo();

    const primeira = await lido(acervo);
    confere('acervo: a primeira leitura traz o publicado', primeira.a.processos.get(P1)?.publicacao?.nome === 'Compra de materiais' && primeira.a.pops.get(Q1)?.publicacao?.objetivo.startsWith('Registrar o pedido') && primeira.pedidos.length === 4, primeira.pedidos);
    confere('acervo: a área vem com o ícone', primeira.a.areas.get(A1).icone?.nome === 'shopping-cart' && primeira.a.areas.get(A2).icone === null);
    agora += 29_000;
    confere('acervo: dentro dos 30 segundos, nenhuma ida ao banco', (await lido(acervo)).pedidos.length === 0);
    const juntas = criarAcervo(); pedidos = [];
    await Promise.all([juntas(), juntas(), juntas()]);
    confere('acervo: pedidos ao mesmo tempo fazem uma leitura só', pedidos.length === 4, pedidos.length);

    agora += 2_000;
    const semNovidade = await lido(acervo);
    confere('acervo: depois dos 30 segundos lê de novo, sem abrir publicação que já conhece', semNovidade.pedidos.length === 4 && !semNovidade.pedidos.some((p) => DA_PUBLICACAO.test(p.campos)), semNovidade.pedidos);
    confere('acervo: e o publicado continua lá', semNovidade.a.processos.get(P1)?.publicacao?.descricao === 'Atende os pedidos de material.' && semNovidade.a.pops.get(Q2)?.publicacao?.identificacao === 'ALMX-001');

    // O ícone da área é de uma migração: a Biblioteca abre sem ela, e depois dela o ícone aparece sem reiniciar nada.
    semIcone = true; agora += 31_000;
    const antesDaMigracao = await lido(acervo);
    confere('acervo: sem a coluna do ícone, a Biblioteca abre igual', antesDaMigracao.a.areas.size === linhas.areas.length && antesDaMigracao.a.processos.has(P1) && !antesDaMigracao.a.areas.get(A1).icone && antesDaMigracao.pedidos.length === 5, antesDaMigracao.pedidos);
    semIcone = false; agora += 31_000;
    confere('acervo: aplicada a migração, a leitura seguinte já traz o ícone', (await lido(acervo)).a.areas.get(A1).icone?.nome === 'shopping-cart');

    // Remover da Biblioteca também é de uma migração (decisão 332). Sair e voltar aparecem na leitura seguinte, sem abrir
    // de novo a publicação, que não mudou.
    const oProcesso = banco.processos.find((p) => p.id === P1), oPop = banco.pops.find((o) => o.id === Q2);
    oProcesso.fora_da_biblioteca_em = oPop.fora_da_biblioteca_em = '2026-12-15T10:00:00.000Z'; agora += 31_000;
    const removidos = await lido(acervo);
    confere('acervo: o que foi removido some na leitura seguinte, e o processo leva os POPs', !removidos.a.processos.has(P1) && !removidos.a.pops.has(Q1) && !removidos.a.pops.has(Q2) && removidos.a.processos.has(P2) && removidos.pedidos.length === 4, removidos.pedidos);
    oProcesso.fora_da_biblioteca_em = oPop.fora_da_biblioteca_em = null; agora += 31_000;
    const devolvidos = await lido(acervo);
    confere('acervo: posto de volta, reaparece sem abrir de novo a publicação', devolvidos.a.processos.get(P1)?.publicacao?.nome === 'Compra de materiais' && devolvidos.a.pops.has(Q1) && devolvidos.a.pops.has(Q2) && !devolvidos.pedidos.some((p) => DA_PUBLICACAO.test(p.campos)), devolvidos.pedidos);
    semRemovido = true; agora += 31_000;
    const semAColuna = await lido(acervo), doZero = await lido(criarAcervo());
    confere('acervo: sem a coluna, a Biblioteca abre igual, na primeira leitura e nas outras', [semAColuna, doZero].every(({ a }) => a.processos.get(P1)?.publicacao?.nome === 'Compra de materiais' && a.pops.has(Q1) && a.pops.has(Q2)), [semAColuna.pedidos, doZero.pedidos]);
    semRemovido = false;

    agora += 31_000; await acervo(); acervo.esquecer();
    confere('acervo: mandado esquecer, lê de novo na hora, sem abrir publicação que já conhece', await lido(acervo).then(({ pedidos }) => pedidos.length === 4 && !pedidos.some((p) => DA_PUBLICACAO.test(p.campos))));

    // Publicou de novo, publicou pela primeira vez, arquivou e trocou o código: aparece na leitura seguinte.
    Object.assign(banco.processos.find((p) => p.id === P1), { publicado_em: '2026-12-20T10:00:00.000Z', publicacao: { nome: 'Compra de materiais e serviços', codigo: null, descricao: 'Texto novo.', versao: '2.0.0', publicado_em: '2026-12-20T10:00:00.000Z' } });
    Object.assign(banco.processos.find((p) => p.id === P2), { publicado_em: '2026-12-20T11:00:00.000Z', publicacao: { nome: 'Recebimento de materiais', codigo: null, descricao: '', versao: '1.0.0', publicado_em: '2026-12-20T11:00:00.000Z' } });
    banco.pops.find((o) => o.id === Q1).codigo = 'PO-NOVO';
    banco.pops.find((o) => o.id === Q2).arquivado_em = '2026-12-20T12:00:00.000Z';
    agora += 31_000;
    const mudou = await lido(acervo);
    const relidas = mudou.pedidos.filter((p) => DA_PUBLICACAO.test(p.campos));
    confere('acervo: só abre a publicação do que foi publicado de novo', relidas.length === 1 && relidas[0].tabela === 'processos' && relidas[0].ids?.sort().join() === [P1, P2].sort().join(), relidas);
    confere('acervo: a publicação nova aparece', mudou.a.processos.get(P1)?.publicacao.nome === 'Compra de materiais e serviços' && mudou.a.processos.get(P1).publicacao.versao === '2.0.0' && mudou.a.processos.get(P2)?.publicacao.nome === 'Recebimento de materiais');
    confere('acervo: código trocado e documento arquivado também', mudou.a.pops.get(Q1).codigo === 'PO-NOVO' && !mudou.a.pops.has(Q2));

    // Uma leitura que falha não fica guardada: a próxima tenta de novo, sem esperar os 30 segundos.
    agora += 31_000; caido = true;
    const recusa = await acervo().then(() => 'passou', () => 'falhou');
    caido = false;
    const depois = await lido(acervo);
    confere('acervo: a leitura que falha não fica guardada', recusa === 'falhou' && depois.pedidos.length === 4 && depois.a.processos.has(P1), { recusa, pedidos: depois.pedidos.length });
  } finally {
    globalThis.fetch = rede; Date.now = relogio;
    for (const [nome, valor] of Object.entries(antes)) { if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor; }
  }
}
