// Importar um fluxograma de outra ferramenta para o draw.io, sem IA.
// Aceita: .bpm do Bizagi (ZIP com um .diag por diagrama, cada um com XPDL 2.2), .xpdl e .bpmn (BPMN 2.0). O BPMN sem
// desenho (ou com um desenho que não casa com os elementos) é organizado automaticamente por `opcoes.organizar`.
// Aceita também o Microsoft Visio (.vsdx, .vsd e .vdx). O BPMN desenhado no Visio (.vsdx e .vdx) vira BPMN de verdade,
// pelo mesmo caminho do Bizagi (visio-bpmn.mjs, decisão 226); o resto, e quem pede `opcoes.visio = 'aparencia'`, vai
// para o importador do próprio draw.io, chamado por `opcoes.desenharVisio`, com a aparência do Visio (decisão 224).
// Saída: um .drawio com uma página por diagrama, e os avisos do que não deu para trazer igual.
import { unzipSync, inflateSync, strFromU8 } from 'fflate';
import { convertBpmnToDrawio } from './conversor.mjs';
import { xpdlParaBpmn, esc } from './xpdl.mjs';
import { prepararBpmn } from './bpmn.mjs';
import { aplicarVisual } from './visual.mjs';
import { estruturaDoBpmn } from './estrutura.mjs';
import { tipoVisio, prepararVisio, vdxParaVsdx, ROTULO } from './visio.mjs';
import { lerBpmnDoVisio } from './visio-bpmn.mjs';

export const LIMITES = { bytes: 30 * 1024 * 1024, descompactado: 100 * 1024 * 1024, diagramas: 100, elementos: 5000 };

// Mensagens escritas por nós (em português, para o usuário); qualquer outra é erro técnico e não é mostrada.
const NOSSAS = /^(Arquivo|Diagrama grande|Não é|O arquivo|O desenho|O diagrama|Um dos|Formato|Não encontrei|Nenhum)/;
function tipoDoArquivo(buf) {
  if (buf[0] === 0x50 && buf[1] === 0x4b) return 'zip';
  // Em UTF-16 (marca FF FE ou FE FF no começo), o início é lido na codificação certa.
  const utf16 = (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff);
  const inicio = utf16 ? textoXml(buf.subarray(0, 4000)) : strFromU8(buf.subarray(0, 2000)).replace(/^﻿/, '');
  if (/<(\w+:)?definitions[\s>]/.test(inicio) || /BPMN\/20100524\/MODEL/.test(inicio)) return 'bpmn';
  if (/<(\w+:)?Package[\s>]/.test(inicio) || /XPDL/i.test(inicio)) return 'xpdl';
  return null;
}
// Texto do XML respeitando a codificação declarada (há BPMN em ISO-8859-1).
function textoXml(buf) {
  const decl = /encoding=["']([\w-]+)["']/i.exec(strFromU8(buf.subarray(0, 200)))?.[1]?.toLowerCase();
  const semBom = (s) => s.replace(/^﻿/, '');
  if (buf[0] === 0xff && buf[1] === 0xfe) return semBom(new TextDecoder('utf-16le').decode(buf));
  if (buf[0] === 0xfe && buf[1] === 0xff) return semBom(new TextDecoder('utf-16be').decode(buf));
  if (decl && /^(iso-8859-1|latin1|windows-1252|cp1252)$/.test(decl)) return semBom(new TextDecoder('windows-1252').decode(buf));
  // Diz UTF-8 (ou nada), mas há arquivos com acento gravado em Latin-1: se o UTF-8 não fecha, lê como Windows-1252.
  try { return semBom(new TextDecoder('utf-8', { fatal: true }).decode(buf)); }
  catch { return semBom(new TextDecoder('windows-1252').decode(buf)); }
}

async function converterUm({ bpmn, visual, soltas = [], avisos }, nome, indice) {
  const r = await convertBpmnToDrawio(bpmn, { embedSource: false, fileName: nome || `Diagrama ${indice + 1}` });
  const v = aplicarVisual(r.xml, visual, soltas);
  // Ids de página únicos no arquivo todo; a primeira página leva o nome do diagrama.
  let primeira = true;
  const paginas = [...v.xml.matchAll(/<diagram[\s\S]*?<\/diagram>/g)].map((m) => {
    let p = m[0].replace(/\b(id|parent)="page-(\d+)/g, `$1="d${indice + 1}-page-$2`);
    if (primeira && nome) p = p.replace(/<diagram ([^>]*?)name="[^"]*"/, `<diagram $1name="${esc(nome)}"`);
    primeira = false;
    return p;
  });
  // Conta honesta do desenho: formas e setas do original que não chegaram ao draw.io.
  const conta = (re, s) => (s.match(re) || []).length;
  const formasAntes = conta(/<(\w+:)?BPMNShape[\s>]/g, bpmn), setasAntes = conta(/<(\w+:)?BPMNEdge[\s>]/g, bpmn);
  const formasDepois = paginas.reduce((n, p) => n + conta(/vertex="1"/g, p), 0), setasDepois = paginas.reduce((n, p) => n + conta(/edge="1"/g, p), 0);
  const perdas = [];
  if (formasDepois < formasAntes) perdas.push(`${formasAntes - formasDepois} ${formasAntes - formasDepois === 1 ? 'forma' : 'formas'}`);
  // As linhas soltas não têm seta no BPMN intermediário: saem da conta dos dois lados.
  const setasLigadas = setasDepois - soltas.length;
  if (setasLigadas < setasAntes) perdas.push(`${setasAntes - setasLigadas} ${setasAntes - setasLigadas === 1 ? 'seta' : 'setas'}`);
  const resumo = perdas.length ? [`Ficaram de fora do desenho: ${perdas.join(' e ')} do original.`] : [];
  return { paginas, avisos: [...avisos, ...r.warnings.map(traduzir), ...resumo] };
}
// Os avisos do conversor vêm em francês: os conhecidos ficam em português, para o usuário.
function traduzir(a) {
  // Avisos técnicos (extensões próprias de cada ferramenta, desenho sem elemento) não ajudam o usuário.
  if (/unparsable content|unknown type|unknown attribute|sans élément BPMN associé|Type non pris en charge \(bpmn:(Process|Message|Collaboration)/.test(a)) return null;
  if (/sans points de passage/.test(a)) return 'Uma ligação sem traçado no original ficou de fora.';
  // Referências internas que a ferramenta de origem não gravou: quase nunca mudam o desenho. O que muda o desenho
  // é contado à parte (formas e setas do original que não saíram).
  if (/unresolved reference/.test(a)) return null;
  if (/encoding/.test(a)) return null;
  if (/conversation|chorégraphie|choreography/i.test(a)) return 'Elementos de conversa ou coreografia entraram como retângulo pontilhado.';
  return null;
}

// Sem desenho no arquivo: a estrutura do processo vai para o organizador automático do INCFlow (decisão 222).
const SEM_DESENHO = 'O arquivo não trazia o desenho, só a estrutura do processo: o fluxograma foi organizado automaticamente. As posições não são as do original.';
const DESENHO_TROCADO = 'O desenho do arquivo não correspondia aos elementos do processo: o fluxograma foi organizado automaticamente. As posições não são as do original.';
function organizarPagina(m, nome, indice, organizar, motivo) {
  const e = estruturaDoBpmn(m.bpmn, LIMITES);
  const modelo = organizar(e.fluxo);
  return { paginas: [`<diagram id="d${indice + 1}-page-1" name="${esc(nome)}">${modelo}</diagram>`], avisos: [motivo, ...m.avisos, ...e.avisos] };
}

// De onde o arquivo veio, para mostrar ao usuário. O BPMN costuma dizer qual ferramenta o exportou.
function origemDoBpmn(xml) {
  const cab = xml.slice(0, 4000);
  const quem = /\sexporter="([^"]{1,60})"/.exec(cab)?.[1]?.trim();
  return quem && !/^bpmn/i.test(quem) ? `BPMN 2.0 (.bpmn), exportado por ${quem}` : 'BPMN 2.0 (.bpmn)';
}
// O draw.io pode devolver cada página compactada (deflate + base64): a conta de formas precisa do XML aberto.
function paginaAberta(conteudo) {
  const c = conteudo.trim();
  if (!c || c.startsWith('<')) return c;
  try {
    const bin = atob(c);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return decodeURIComponent(strFromU8(inflateSync(u)));
  } catch { return ''; }
}
async function importarVisio(buf, formato, desenharVisio, jaConvertido = null) {
  let v;
  try { v = prepararVisio(buf, formato, textoXml, LIMITES, jaConvertido); }
  catch (e) { throw NOSSAS.test(e.message) ? e : new Error('O arquivo do Visio está com erro e não pôde ser lido. Abra no Visio e salve de novo como .vsdx.'); }
  if (!desenharVisio) throw new Error('Arquivo do Visio: a importação precisa do editor de desenho, que não está disponível aqui.');
  const xml = await desenharVisio(v.dados);
  const abertas = [...String(xml).matchAll(/<diagram\b[^>]*>([\s\S]*?)<\/diagram>/g)].map((m) => paginaAberta(m[1]));
  if (!/^\s*<mxfile[\s>]/.test(String(xml)) || !abertas.length) throw new Error('O desenho do Visio não pôde ser montado. Abra no Visio e salve de novo como .vsdx.');
  const conta = (re) => abertas.reduce((n, p) => n + (p.match(re) || []).length, 0);
  const formas = conta(/vertex="1"/g), setas = conta(/edge="1"/g);
  if (!formas && !setas) throw new Error('O arquivo do Visio não tem formas para importar.');
  return { xml, paginas: abertas.length, formas, setas, nome: '', avisos: v.avisos, origem: v.origem, ferramenta: 'visio', modoVisio: 'aparencia' };
}

/**
 * Arquivo inteiro (bytes) → { xml (.drawio), paginas, formas, setas, nome (o do desenho, se houver), avisos }.
 * `opcoes.organizar(fluxo)`: o organizador automático (gerarXml); sem ele, BPMN sem desenho é recusado.
 * `opcoes.desenharVisio(dados)`: entrega o arquivo do Visio ao importador do draw.io e devolve o .drawio.
 * `opcoes.visio`: 'bpmn' (o padrão: o BPMN feito no Visio vira BPMN) ou 'aparencia' (sempre com a aparência do Visio).
 * Para o Visio, a saída diz também se o desenho é BPMN (`visioBpmn`) e como entrou (`modoVisio`).
 * A saída traz também `origem` (a ferramenta e o tipo do arquivo, para mostrar) e `ferramenta`.
 */
export async function importar(bytes, nomeDoArquivo = '', opcoes = {}) {
  const { organizar, desenharVisio, visio: modoPedido = 'bpmn' } = opcoes;
  const buf = new Uint8Array(bytes);
  if (buf.length > LIMITES.bytes) throw new Error('Arquivo grande demais (o limite é 30 MB).');
  const tipo = tipoDoArquivo(buf);
  const diagramas = [];
  let origem = '', ferramenta = '';
  // Visio: o .vsdx também é um ZIP (o que o distingue do .bpm são os arquivos de dentro).
  let nomesNoZip = null;
  if (tipo === 'zip') { nomesNoZip = []; try { unzipSync(buf, { filter: (f) => { nomesNoZip.push(f.name); return false; } }); } catch { throw new Error('O arquivo está corrompido e não pôde ser aberto.'); } }
  const visio = tipoVisio(buf, nomesNoZip, textoXml);
  if (visio === 'cfb') throw new Error('Formato não reconhecido: o arquivo é do Microsoft Office, mas não é um desenho do Visio.');
  let visioBpmn = false;
  const avisosDoVisio = [];
  if (visio) {
    // O .vsd é binário: só o draw.io lê. O .vdx e o .vsdx são lidos aqui, para ver se o desenho é BPMN.
    // O .vdx é reescrito como .vsdx uma vez só: serve para ler o BPMN e, se for o caso, para o draw.io.
    let lido = null, vsdxDoVdx = null;
    if (visio !== 'vsd') {
      try {
        if (visio === 'vdx') vsdxDoVdx = vdxParaVsdx(textoXml(buf), LIMITES).vsdx;
        lido = lerBpmnDoVisio(vsdxDoVdx ?? buf, LIMITES);
      } catch (e) { if (/^Diagrama grande/.test(e.message)) throw e; lido = null; }
    }
    visioBpmn = !!lido?.paginas.some((p) => !p.vazia);
    if (!visioBpmn || modoPedido === 'aparencia') return { ...(await importarVisio(buf, visio, desenharVisio, vsdxDoVdx)), visioBpmn };
    for (const p of lido.paginas) { if (p.vazia) avisosDoVisio.push(...p.avisos); else diagramas.push({ tipo: 'visio', m: p }); }
    origem = ROTULO[visio]; ferramenta = 'visio';
  } else if (/\.(vsdx|vsdm|vsd|vdx)$/i.test(nomeDoArquivo)) {
    // O nome diz que é do Visio, mas o conteúdo não bate (arquivo cortado, corrompido ou de outro tipo): não é caso
    // para falar de Bizagi.
    throw new Error('O arquivo do Visio está corrompido ou incompleto e não pôde ser lido. Abra no Visio e salve de novo como .vsdx.');
  } else if (tipo === 'zip') {
    origem = 'Bizagi Modeler (.bpm)'; ferramenta = 'bizagi';
    let total = 0;
    const zip = unzipSync(buf, { filter: (f) => { total += f.originalSize; if (total > LIMITES.descompactado) throw new Error('Arquivo compactado grande demais.'); return f.name.endsWith('.diag') || /^[^/]+\.xml$/i.test(f.name); } });
    const diags = Object.keys(zip).filter((k) => k.endsWith('.diag')).sort();
    // Bizagi antigo (1.x, 2010): o .bpm guarda o XPDL direto, num .xml com o id do pacote, sem os .diag.
    if (!diags.length) for (const k of Object.keys(zip).sort()) {
      const xml = textoXml(zip[k]);
      if (/<Package[\s>]/.test(xml.slice(0, 2000))) diagramas.push({ tipo: 'xpdl', xml });
    }
    if (diagramas.length > LIMITES.diagramas) throw new Error(`O arquivo tem ${diagramas.length} diagramas; o limite é ${LIMITES.diagramas}.`);
    if (!diags.length && !diagramas.length) throw new Error('Não encontrei diagramas do Bizagi neste arquivo. Ele é um .bpm do Bizagi Modeler?');
    if (diags.length > LIMITES.diagramas) throw new Error(`O arquivo tem ${diags.length} diagramas; o limite é ${LIMITES.diagramas}.`);
    for (const k of diags) {
      let interno;
      try { interno = unzipSync(zip[k], { filter: (f) => { if (f.name !== 'Diagram.xml') return false; total += f.originalSize; if (total > LIMITES.descompactado) throw new Error('grande'); return true; } }); } catch (e) { if (e.message === 'grande') throw new Error('Arquivo compactado grande demais.'); throw new Error('Um dos diagramas do arquivo está corrompido.'); }
      if (!interno['Diagram.xml']) continue;
      diagramas.push({ tipo: 'xpdl', xml: textoXml(interno['Diagram.xml']) });
    }
  } else if (tipo === 'bpmn' || tipo === 'xpdl') {
    const xml = textoXml(buf);
    diagramas.push({ tipo, xml });
    origem = tipo === 'bpmn' ? origemDoBpmn(xml) : 'XPDL (.xpdl)'; ferramenta = tipo;
  } else {
    throw new Error('Formato não reconhecido. Envie um arquivo do Bizagi (.bpm), do Visio (.vsdx, .vsd ou .vdx), um BPMN 2.0 (.bpmn) ou um XPDL (.xpdl).');
  }
  // O .bpm guarda os diagramas pelo código, sem ordem: as páginas saem pelo nome (Level 1, Level 2…).
  if (diagramas.length > 1 && ferramenta !== 'visio') {
    const nomeDe = (d) => /<Package[^>]*\sName="([^"]*)"/.exec(d.xml.slice(0, 3000))?.[1] ?? '';
    const comNome = diagramas.map((d) => ({ d, n: nomeDe(d) }));
    comNome.sort((a, b) => a.n.localeCompare(b.n, 'pt', { numeric: true, sensitivity: 'base' }));
    diagramas.splice(0, diagramas.length, ...comNome.map((x) => x.d));
  }
  const paginas = [], avisos = [...avisosDoVisio];
  let nomeDoDesenho = '';
  for (const [i, d] of diagramas.entries()) {
    try {
      const m = d.m ?? (d.tipo === 'xpdl' ? xpdlParaBpmn(d.xml, LIMITES) : prepararBpmn(d.xml, LIMITES));
      const nome = m.nome || (diagramas.length > 1 ? `Diagrama ${i + 1}` : nomeDoArquivo.replace(/\.[^.]+$/, ''));
      const semDesenho = d.tipo === 'bpmn' && !/<(\w+:)?BPMNShape[\s>]/.test(m.bpmn);
      let r = organizar && semDesenho ? organizarPagina(m, nome, i, organizar, SEM_DESENHO) : await converterUm(m, nome, i);
      if (organizar && d.tipo === 'bpmn' && !semDesenho && !r.paginas.some((p) => /vertex="1"/.test(p))) r = organizarPagina(m, nome, i, organizar, DESENHO_TROCADO);
      if (d.tipo !== 'visio') nomeDoDesenho ||= m.nome || ''; // no Visio, o nome é o da página, não o do desenho
      paginas.push(...r.paginas);
      avisos.push(...r.avisos.filter(Boolean).map((a) => (diagramas.length > 1 ? `${nome}: ${a}` : a)));
    } catch (e0) {
      const e = /aucune information graphique/.test(e0.message) ? new Error('O arquivo tem só a estrutura do processo, sem o desenho. Exporte de novo pela ferramenta de origem, com o diagrama.') : /illisible|unparsable/i.test(e0.message) ? new Error('O arquivo BPMN está com erro e não pôde ser lido.') : NOSSAS.test(e0.message) ? e0 : new Error('O arquivo está com erro e não pôde ser lido. Exporte de novo pela ferramenta de origem.');
      if (diagramas.length === 1) throw e;
      avisos.push(`O diagrama ${i + 1} não pôde ser importado: ${e.message}`);
    }
  }
  if (!paginas.length) throw new Error('Nenhum diagrama pôde ser importado.');
  // O desenho do arquivo não casou com nenhum elemento (arquivo exportado pela metade): melhor dizer do que abrir vazio.
  if (!paginas.some((p) => /vertex="1"/.test(p))) throw new Error('O desenho deste arquivo não corresponde aos elementos do processo e não pôde ser montado.');
  return { xml: `<mxfile host="incflow" type="device">\n${paginas.join('\n')}\n</mxfile>\n`, paginas: paginas.length, avisos: [...new Set(avisos)], nome: nomeDoDesenho, origem, ferramenta, ...(ferramenta === 'visio' ? { visioBpmn: true, modoVisio: 'bpmn' } : {}),
    formas: paginas.reduce((n, p) => n + (p.match(/vertex="1"/g) || []).length, 0), setas: paginas.reduce((n, p) => n + (p.match(/edge="1"/g) || []).length, 0) };
}
