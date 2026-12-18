// Testa os motores do armazenamento (lib/server/armazenamento-motores.ts) contra os serviços de verdade:
// Supabase Storage, Backblaze B2 e o modo de troca (B2 com o Supabase de reserva).
// Só toca numa pasta de teste (_teste-camada/<sorteio>/) e apaga tudo no fim, nos dois serviços.
// Uso: node scripts/migracao-storage/testar-camada.mjs [--grande]   (--grande: envia 51 MB para conferir o limite)
import crypto from 'node:crypto';
import { ListObjectVersionsCommand } from '@aws-sdk/client-s3';
import { BALDE_B2, BALDE_SUPABASE, s3, supabase } from './comum.mjs';
import { motorComReserva, motorS3, motorSupabase } from '../../lib/server/armazenamento-motores.ts';

const RAIZ = `_teste-camada/${crypto.randomBytes(4).toString('hex')}`;
const clienteSupabase = supabase(), clienteS3 = s3();
const antigo = motorSupabase(() => clienteSupabase);
const novo = motorS3(() => ({ s3: clienteS3, balde: BALDE_B2 }));
const troca = motorComReserva(novo, antigo);

let ok = 0;
const falhas = [];
const conferir = (nome, condicao, detalhe = '') => { if (condicao) ok++; else { falhas.push(nome); console.log(`  FALHOU: ${nome} ${detalhe}`); } };
const igual = (a, b) => !!a && !!b && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const bytes = (n) => new Uint8Array(crypto.randomBytes(n));
const enviar = (url, corpo, tipo) => fetch(url, { method: 'PUT', body: corpo, headers: { 'content-type': tipo } });
const ler = async (url, cabecalhos) => { const r = await fetch(url, { headers: cabecalhos }); return { r, corpo: new Uint8Array(await r.arrayBuffer()) }; };
const versoesNoB2 = async (prefixo) => {
  const r = await clienteS3.send(new ListObjectVersionsCommand({ Bucket: BALDE_B2, Prefix: prefixo }));
  return (r.Versions ?? []).length + (r.DeleteMarkers ?? []).length;
};

/** O que todo motor tem de fazer igual, do jeito que a plataforma usa. */
// `comCache`: o Supabase entrega o download pelo servidor por uma CDN, que pode devolver por alguns segundos o
// conteúdo anterior de um arquivo substituído ou apagado. É do serviço, não da camada: nele, vale a info e a listagem.
async function conjunto(rotulo, m, { hospedeiro, comCache = false }) {
  console.log(`\n${rotulo}`);
  const p = `${RAIZ}/${rotulo.replace(/\W+/g, '-')}`;
  const t = (nome) => `${rotulo}: ${nome}`;

  // Envio pelo navegador (endereço assinado + PUT), como as gravações, os prints e os anexos.
  const a = bytes(3000), caminhoA = `${p}/tela-a.png`;
  const urlEnvio = await m.urlDeEnvio(caminhoA);
  conferir(t('endereço de envio é do serviço'), new URL(urlEnvio).host.includes(hospedeiro), new URL(urlEnvio).host);
  const e1 = await enviar(urlEnvio, a, 'image/png');
  conferir(t('envio aceito'), e1.ok, String(e1.status));
  const infoA = await m.info(caminhoA);
  conferir(t('info: tamanho'), infoA?.tamanho === 3000, JSON.stringify(infoA));
  conferir(t('info: tipo'), infoA?.tipo === 'image/png', JSON.stringify(infoA));

  // Leitura por endereço assinado: conteúdo, tipo, trecho (o vídeo avança por trechos) e sem cache.
  const urlA = await m.urlDeLeitura(caminhoA, 600);
  const la = await ler(urlA);
  conferir(t('leitura: conteúdo íntegro'), la.r.ok && igual(la.corpo, a), String(la.r.status));
  conferir(t('leitura: tipo'), la.r.headers.get('content-type') === 'image/png', la.r.headers.get('content-type'));
  if (!comCache) conferir(t('leitura: sem cache'), /no-cache/.test(la.r.headers.get('cache-control') ?? ''), la.r.headers.get('cache-control'));
  const trecho = await ler(urlA, { range: 'bytes=100-199' });
  conferir(t('leitura: trecho (Range)'), trecho.r.status === 206 && igual(trecho.corpo, a.slice(100, 200)), String(trecho.r.status));
  const cors = await fetch(urlA, { headers: { origin: 'https://incflow.vercel.app' } });
  conferir(t('leitura: liberada para o navegador (CORS)'), !!cors.headers.get('access-control-allow-origin'), String(cors.headers.get('access-control-allow-origin')));
  await cors.arrayBuffer();

  // Sem assinatura e com assinatura vencida: recusado.
  const semAssinatura = await fetch(urlA.split('?')[0]);
  conferir(t('sem assinatura: recusado'), !semAssinatura.ok, String(semAssinatura.status));
  await semAssinatura.arrayBuffer();
  const curto = await m.urlDeLeitura(caminhoA, 1);
  await new Promise((r) => setTimeout(r, 2500));
  const vencido = await fetch(curto);
  conferir(t('assinatura vencida: recusado'), !vencido.ok, String(vencido.status));
  await vencido.arrayBuffer();

  // Download com o nome original (anexos), com acento.
  const urlBaixar = await m.urlDeLeitura(caminhoA, 600, { baixarComo: 'Relatório de inspeção (2026).png' });
  const lb = await ler(urlBaixar);
  const disposicao = lb.r.headers.get('content-disposition') ?? '';
  conferir(t('download: como anexo, com o nome'), lb.r.ok && /attachment/.test(disposicao) && /Relat/.test(decodeURIComponent(disposicao)), disposicao);

  // Gravação pelo servidor (juntar o áudio da Maia, reparo de gravação) e substituição.
  const b = bytes(5000), caminhoB = `${p}/conversa-1700000000000.webm`;
  await m.gravar(caminhoB, b, 'audio/webm');
  conferir(t('gravar e baixar'), igual(await m.baixar(caminhoB), b));
  const b2 = bytes(7000);
  await m.gravar(caminhoB, b2, 'audio/webm');
  conferir(t('gravar de novo substitui'), (comCache || igual(await m.baixar(caminhoB), b2)) && (await m.info(caminhoB))?.tamanho === 7000);
  conferir(t('tipo do áudio'), (await m.info(caminhoB))?.tipo === 'audio/webm');

  // Envio que pode substituir (a gravação inteira da sessão da Maia toma o lugar da juntada).
  const b3 = bytes(4000);
  const e2 = await enviar(await m.urlDeEnvio(caminhoB, { substituir: true }), b3, 'audio/webm;codecs=opus');
  conferir(t('envio que substitui'), e2.ok && (comCache || igual(await m.baixar(caminhoB), b3)) && (await m.info(caminhoB))?.tamanho === 4000, String(e2.status));

  // Cópia (publicar, copiar POP): mesmo conteúdo e mesmo tipo.
  const caminhoC = `${p}/copias/lote-1.png`;
  await m.copiar(caminhoA, caminhoC);
  const infoC = await m.info(caminhoC);
  conferir(t('cópia: conteúdo'), igual(await m.baixar(caminhoC), a));
  conferir(t('cópia: tipo e tamanho'), infoC?.tipo === 'image/png' && infoC?.tamanho === 3000, JSON.stringify(infoC));
  let recusou = false;
  try { await m.copiar(`${p}/nao-existe.png`, `${p}/x.png`); } catch { recusou = true; }
  conferir(t('cópia de arquivo que não existe: erro'), recusou);

  // Os pedaços da gravação da Maia: enviados fora de ordem, listados em ordem.
  const partes = `${p}/partes-1700000000000`;
  const pedacos = new Map();
  for (const n of [3, 1, 12, 2, 10, 11, 4, 9, 5, 8, 6, 7]) {
    const nome = `${String(n).padStart(5, '0')}.webm`;
    pedacos.set(nome, bytes(200 + n));
    await m.gravar(`${partes}/${nome}`, pedacos.get(nome), 'audio/webm');
  }
  const listaPartes = await m.listar(partes);
  conferir(t('listagem: 12 pedaços em ordem'), listaPartes.map((i) => i.nome).join() === [...pedacos.keys()].sort().join(), listaPartes.map((i) => i.nome).join());
  conferir(t('listagem: tamanhos'), listaPartes.every((i) => i.tamanho === pedacos.get(i.nome).length && !i.pasta));
  const raiz = await m.listar(p);
  conferir(t('listagem: arquivos e subpastas da pasta'), raiz.map((i) => `${i.nome}${i.pasta ? '/' : ''}`).join() === 'conversa-1700000000000.webm,copias/,partes-1700000000000/,tela-a.png', raiz.map((i) => `${i.nome}${i.pasta ? '/' : ''}`).join());
  conferir(t('listagem de pasta vazia'), (await m.listar(`${p}/vazia`)).length === 0);

  // Vários endereços de uma vez (os prints de um POP).
  const varios = await m.urlsDeLeitura([caminhoA, caminhoB, caminhoC], 600);
  conferir(t('vários endereços de uma vez'), varios.size === 3 && (await ler(varios.get(caminhoC))).r.ok);

  // O que não existe.
  conferir(t('info do que não existe'), (await m.info(`${p}/nao-existe.png`)) === null);
  conferir(t('baixar o que não existe'), (await m.baixar(`${p}/nao-existe.png`)) === null);

  // Exclusão: some de verdade (no B2, sem versão escondida).
  await m.apagar([caminhoA, caminhoC, ...[...pedacos.keys()].map((n) => `${partes}/${n}`)]);
  conferir(t('apagar: info e listagem'), (await m.info(caminhoA)) === null && (await m.listar(partes)).length === 0 && (comCache || (await m.baixar(caminhoC)) === null));
  const depois = await fetch(urlA);
  if (!comCache) conferir(t('apagar: o endereço antigo não abre mais'), !depois.ok, String(depois.status));
  await depois.arrayBuffer();
  await m.apagar([caminhoB]);
  conferir(t('apagar: pasta vazia no fim'), (await m.listar(p)).length === 0);
}

async function daTroca() {
  console.log('\nTroca (B2 com o Supabase de reserva)');
  const p = `${RAIZ}/troca`;
  const t = (nome) => `troca: ${nome}`;
  const so = { antigo: bytes(1500), novo: bytes(2500), dosDoisVelho: bytes(1000), dosDoisNovo: bytes(1100) };
  const X = `${p}/so-no-supabase.png`, Y = `${p}/so-no-b2.png`, Z = `${p}/nos-dois.png`;
  await antigo.gravar(X, so.antigo, 'image/png');
  await novo.gravar(Y, so.novo, 'image/png');
  await antigo.gravar(Z, so.dosDoisVelho, 'image/png');
  await novo.gravar(Z, so.dosDoisNovo, 'image/png');

  // Leitura: o B2 primeiro; o que falta vem do Supabase.
  const ux = await troca.urlDeLeitura(X, 600), uy = await troca.urlDeLeitura(Y, 600), uz = await troca.urlDeLeitura(Z, 600);
  conferir(t('só no Supabase: lido da reserva'), new URL(ux).host.includes('supabase') && igual((await ler(ux)).corpo, so.antigo));
  conferir(t('só no B2: lido do B2'), new URL(uy).host.includes('backblaze') && igual((await ler(uy)).corpo, so.novo));
  conferir(t('nos dois: vale o do B2'), new URL(uz).host.includes('backblaze') && igual((await ler(uz)).corpo, so.dosDoisNovo));
  conferir(t('não existe em nenhum: sem endereço'), (await troca.urlDeLeitura(`${p}/nada.png`, 600)) === null);

  // Vários de uma vez, misturados (inclui pasta com muitos arquivos, que usa a listagem).
  const muitos = [];
  for (let i = 0; i < 6; i++) { const k = `${p}/muitos/${i}.png`; muitos.push(k); await (i % 2 ? novo : antigo).gravar(k, bytes(300 + i), 'image/png'); }
  const urls = await troca.urlsDeLeitura([X, Y, Z, ...muitos, `${p}/nada.png`], 600);
  conferir(t('vários: todos os que existem'), urls.size === 9, String(urls.size));
  conferir(t('vários: cada um do serviço certo'), muitos.every((k, i) => new URL(urls.get(k)).host.includes(i % 2 ? 'backblaze' : 'supabase')));
  conferir(t('vários: todos abrem'), (await Promise.all([...urls.values()].map(async (u) => (await ler(u)).r.ok))).every(Boolean));

  // Listagem: a soma dos dois, sem repetir (a ligação da Maia em andamento na hora da troca).
  const partes = `${p}/partes-1700000000001`;
  const pedacos = [];
  for (let n = 1; n <= 10; n++) { const b = bytes(100 + n); pedacos.push(b); await (n <= 5 ? antigo : novo).gravar(`${partes}/${String(n).padStart(5, '0')}.webm`, b, 'audio/webm'); }
  const lista = await troca.listar(partes);
  conferir(t('listagem: 10 pedaços (5 de cada lado), em ordem'), lista.map((i) => i.nome).join() === Array.from({ length: 10 }, (_, i) => `${String(i + 1).padStart(5, '0')}.webm`).join(), lista.map((i) => i.nome).join());
  const juntos = await Promise.all(lista.map((i) => troca.baixar(`${partes}/${i.nome}`)));
  conferir(t('baixar os pedaços dos dois lados, na ordem'), juntos.every((b, i) => igual(b, pedacos[i])));
  const raiz = await troca.listar(p);
  conferir(t('listagem: sem repetir o que está nos dois'), raiz.filter((i) => i.nome === 'nos-dois.png').length === 1 && raiz.find((i) => i.nome === 'nos-dois.png')?.tamanho === 1100, JSON.stringify(raiz));
  conferir(t('info do que só está no Supabase'), (await troca.info(X))?.tamanho === 1500);

  // Cópia: nasce no B2, mesmo com a origem só no Supabase.
  await troca.copiar(X, `${p}/copia-de-x.png`);
  await troca.copiar(Y, `${p}/copia-de-y.png`);
  const cx = await novo.info(`${p}/copia-de-x.png`), cy = await novo.info(`${p}/copia-de-y.png`);
  conferir(t('cópia de origem só no Supabase: nasce no B2, com o tipo'), cx?.tipo === 'image/png' && igual(await novo.baixar(`${p}/copia-de-x.png`), so.antigo), JSON.stringify(cx));
  conferir(t('cópia de origem no B2'), cy?.tamanho === 2500 && igual(await novo.baixar(`${p}/copia-de-y.png`), so.novo));
  conferir(t('cópia não vai para o Supabase'), (await antigo.info(`${p}/copia-de-x.png`)) === null);

  // Gravação e envio: só no B2.
  await troca.gravar(`${p}/novo.webm`, bytes(900), 'audio/webm');
  conferir(t('gravar: só no B2'), (await novo.info(`${p}/novo.webm`))?.tamanho === 900 && (await antigo.info(`${p}/novo.webm`)) === null);
  const envio = await troca.urlDeEnvio(`${p}/enviado.png`);
  conferir(t('envio: endereço do B2'), new URL(envio).host.includes('backblaze'));
  conferir(t('envio aceito e lido pela troca'), (await enviar(envio, bytes(800), 'image/png')).ok && (await troca.info(`${p}/enviado.png`))?.tamanho === 800);

  // Exclusão: sai dos dois.
  const tudo = [X, Y, Z, ...muitos, ...Array.from({ length: 10 }, (_, i) => `${partes}/${String(i + 1).padStart(5, '0')}.webm`), `${p}/copia-de-x.png`, `${p}/copia-de-y.png`, `${p}/novo.webm`, `${p}/enviado.png`];
  await troca.apagar(tudo);
  conferir(t('apagar: sai do Supabase'), (await antigo.info(X)) === null && (await antigo.info(Z)) === null && (await antigo.listar(partes)).length === 0);
  conferir(t('apagar: sai do B2'), (await novo.info(Y)) === null && (await novo.info(Z)) === null && (await novo.listar(partes)).length === 0);
  conferir(t('apagar: depois, sem endereço'), (await troca.urlDeLeitura(Z, 600)) === null);
}

async function limite() {
  console.log('\nLimite de 50 MB (envio de 51 MB ao B2)');
  const caminho = `${RAIZ}/grande.bin`;
  const r = await enviar(await novo.urlDeEnvio(caminho), crypto.randomBytes(51 * 1024 * 1024), 'application/octet-stream');
  const info = await novo.info(caminho);
  conferir('limite: o B2 aceita o envio grande (por isso o servidor confere)', r.ok && info?.tamanho === 51 * 1024 * 1024, `${r.status} ${JSON.stringify(info)}`);
  await novo.apagar([caminho]);
  conferir('limite: o arquivo grande é apagado', (await novo.info(caminho)) === null);
}

try {
  await conjunto('Supabase', antigo, { hospedeiro: 'supabase', comCache: true });
  await conjunto('Backblaze B2', novo, { hospedeiro: 'backblaze' });
  await daTroca();
  if (process.argv.includes('--grande')) await limite();
} finally {
  // Nada do teste fica para trás, em nenhum dos dois serviços.
  const noSupabase = async (pasta) => { const itens = await antigo.listar(pasta); return (await Promise.all(itens.map((i) => (i.pasta ? noSupabase(`${pasta}/${i.nome}`) : [`${pasta}/${i.nome}`])))).flat(); };
  const restoSupabase = await noSupabase(RAIZ);
  if (restoSupabase.length) await antigo.apagar(restoSupabase);
  const r = await clienteS3.send(new ListObjectVersionsCommand({ Bucket: BALDE_B2, Prefix: `${RAIZ}/` }));
  const restoB2 = [...new Set([...(r.Versions ?? []), ...(r.DeleteMarkers ?? [])].map((v) => v.Key))];
  if (restoB2.length) await novo.apagar(restoB2);
  conferir('limpeza: nada do teste no Supabase', (await noSupabase(RAIZ)).length === 0);
  conferir('limpeza: nada do teste no B2 (nem versão escondida)', (await versoesNoB2(`${RAIZ}/`)) === 0);
  console.log(`(limpeza: ${restoSupabase.length} sobra(s) no Supabase e ${restoB2.length} no B2, apagadas)`);
}

console.log(`\n${ok} verificações passaram, ${falhas.length} falharam${falhas.length ? ':\n - ' + falhas.join('\n - ') : '.'}`);
console.log(`Balde do Supabase: ${BALDE_SUPABASE}. Balde do B2: ${BALDE_B2}. Pasta de teste: ${RAIZ}`);
process.exit(falhas.length ? 1 : 0);
