// Arquivos do Microsoft Visio. Quem desenha é o importador do próprio draw.io, que lê o .vsdx (Visio 2013 em
// diante) e o .vsd (binário, até 2010) direto no navegador. O .vdx (Visio em XML, 2003 a 2010) ele não lê mais:
// aqui o .vdx é reescrito como .vsdx antes de ir para o draw.io (decisão 224).
// Os dois guardam a mesma "planilha" de cada forma (as mesmas células e seções); muda só a embalagem:
// no .vdx, <PinX F='…' Unit='IN'>1</PinX> dentro de <XForm>; no .vsdx, <Cell N='PinX' V='1' U='IN' F='…'/> direto
// na forma, com as seções de várias linhas em <Section N='…'><Row IX='…'>. Tudo num pacote ZIP (OPC).
import { DOMParser } from '@xmldom/xmldom';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

const NS = 'http://schemas.microsoft.com/office/visio/2012/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.microsoft.com/visio/2010/relationships/';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CAB = "<?xml version='1.0' encoding='utf-8' ?>\r\n";

// Seções de uma linha só: no .vsdx as células vão direto na forma.
const UNICAS = new Set(['XForm', 'XForm1D', 'TextXForm', 'Line', 'Fill', 'TextBlock', 'Protection', 'Misc', 'Group', 'Layout', 'Event', 'Help',
  'Image', 'PageProps', 'PageLayout', 'PrintProps', 'DocProps', 'StyleProp', 'LayerMem', 'Foreign', 'ShapeLayout', 'Align', 'RulerGrid', 'Theme', 'Quickstyle', 'AdditionalEffectProperties', 'GradientProperties']);
// Seções de várias linhas: nome no .vsdx, e se a linha é identificada pelo nome (N) ou pela posição (IX).
const VARIAS = {
  Char: ['Character', 'IX'], Para: ['Paragraph', 'IX'], Tabs: ['Tabs', 'IX'], Scratch: ['Scratch', 'IX'], Connection: ['Connection', 'IX'],
  Act: ['Actions', 'N'], Control: ['Controls', 'N'], Layer: ['Layer', 'IX'], Hyperlink: ['Hyperlink', 'N'], Field: ['Field', 'IX'],
  Prop: ['Property', 'N'], User: ['User', 'N'], Reviewer: ['Reviewer', 'IX'], Annotation: ['Annotation', 'IX'], SmartTagDef: ['SmartTag', 'N'],
};
const CORES = /(Color|Foregnd|Bkgnd)$/;
const FONTES = new Set(['Font', 'AsianFont', 'ComplexScriptFont', 'BulletFont']);

const esc = (s) => String(s).replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' })[c]);
const filhos = (el) => [...(el?.childNodes ?? [])].filter((n) => n.nodeType === 1);
const nome = (el) => el.localName;
// Elementos de outras extensões (Lucidchart, a extensão de 2006 do Visio): ficam de fora.
const doVisio = (el, raizNs) => (el.namespaceURI ?? '') === raizNs;

function deBase64(b64) {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function paraBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // o "arquivo composto" da Microsoft (.vsd, .doc, .xls…)
function contem(buf, agulha, ate = buf.length) {
  fora: for (let i = 0, fim = Math.min(ate, buf.length) - agulha.length; i <= fim; i++) {
    for (let j = 0; j < agulha.length; j++) if (buf[i + j] !== agulha[j]) continue fora;
    return true;
  }
  return false;
}
/** 'vsdx' | 'vsd' | 'vdx' quando o arquivo é do Visio; null quando não é. `nomesNoZip`: os arquivos de dentro, se for ZIP. */
export function tipoVisio(buf, nomesNoZip = null, ler = null) {
  if (nomesNoZip) return nomesNoZip.includes('visio/document.xml') ? 'vsdx' : null;
  if (CFB.every((b, i) => buf[i] === b)) {
    // O mesmo invólucro serve a Word, Excel e outros: o do Visio tem o fluxo "VisioDocument" (nome em UTF-16).
    const nome = [...'VisioDocument'].flatMap((c) => [c.charCodeAt(0), 0]);
    return contem(buf, nome) ? 'vsd' : 'cfb';
  }
  // O começo do arquivo; em UTF-16 (marca FF FE ou FE FF no início), lido pela função que conhece a codificação.
  const utf16 = (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff);
  const inicio = utf16 && ler ? ler(buf.subarray(0, 6000)) : strFromU8(buf.subarray(0, 3000));
  // O Visio grava o namespace de 2003; exportadores de terceiros (Lucidchart, por exemplo) gravam a mesma estrutura sem ele.
  return /<VisioDocument[\s>]/.test(inicio) ? 'vdx' : null;
}
export const ROTULO = { vsdx: 'Microsoft Visio (.vsdx)', vsd: 'Microsoft Visio (.vsd, até a versão 2010)', vdx: 'Microsoft Visio em XML (.vdx, versões 2003 a 2010)' };

/**
 * Prepara o arquivo do Visio para o importador do draw.io: confere se dá para abrir e devolve o endereço de dados
 * que o editor aceita no lugar do XML. O .vdx sai convertido em .vsdx.
 * `ler(buf)`: o texto do XML na codificação declarada. → { formato, origem, dados (data:…), avisos }
 */
export function prepararVisio(buf, formato, ler, limites, jaConvertido = null) {
  let bytes = buf;
  const avisos = [];
  if (formato === 'vdx') {
    // `jaConvertido`: o .vsdx deste .vdx, quando quem chama já fez a conversão (para não fazer duas vezes).
    bytes = jaConvertido ?? vdxParaVsdx(ler(buf), limites).vsdx;
    avisos.push('O arquivo é de uma versão antiga do Visio (.vdx): foi convertido para o formato atual antes de abrir. Confira o desenho com o original.');
  } else if (formato === 'vsdx') {
    let total = 0, paginas = 0;
    try {
      unzipSync(buf, { filter: (f) => { total += f.originalSize; if (/^visio\/pages\/page\d+\.xml$/i.test(f.name)) paginas++; return false; } });
    } catch { throw new Error('O arquivo do Visio está corrompido e não pôde ser lido.'); }
    if (limites && total > limites.descompactado) throw new Error('Arquivo compactado grande demais.');
    if (!paginas) throw new Error('O arquivo do Visio não tem páginas de desenho. Se for um arquivo de formas (estêncil), abra o desenho no Visio e salve como .vsdx.');
  }
  return { formato, origem: ROTULO[formato], dados: `data:application/vnd.visio;base64,${paraBase64(bytes)}`, avisos };
}

export function vdxParaVsdx(xml, limites = null) {
  const doc = new DOMParser({ onError: () => {} }).parseFromString(xml, 'text/xml');
  const raiz = doc.documentElement;
  if (!raiz || raiz.localName !== 'VisioDocument') throw new Error('Não é um arquivo do Visio em XML (.vdx).');
  if (limites && doc.getElementsByTagName('Shape').length > limites.elementos * 4) throw new Error('Diagrama grande demais para importar.');
  const ns = raiz.namespaceURI ?? '';
  const filho = (el, n) => filhos(el).find((c) => nome(c) === n && doVisio(c, ns));
  const cores = new Map(filhos(filho(raiz, 'Colors')).map((c) => [c.getAttribute('IX'), c.getAttribute('RGB')]));
  const fontes = new Map(filhos(filho(raiz, 'FaceNames')).map((f) => [f.getAttribute('ID'), f.getAttribute('Name') || f.getAttribute('NameU')]));
  const midias = []; // { caminho, bytes, tipo }

  function celula(el) {
    const n = nome(el);
    const f = el.getAttribute('F');
    // F='Inh' (herdada do mestre): o .vdx guarda o valor já calculado para esta forma (a posição de uma seta, por exemplo).
    // O draw.io não recalcula fórmulas, então o valor vai junto; sem ele, a forma ficaria com o valor do mestre.
    let v = el.textContent.trim();
    // TextBkgnd: 0 é "sem fundo" e o resto é a cor de índice n-1; nas outras células o número já é o índice.
    if (n === 'TextBkgnd' && /^\d+$/.test(v)) v = v === '0' ? '0' : cores.get(String(+v - 1)) ?? v;
    else if (CORES.test(n) && /^\d+$/.test(v) && cores.has(v)) v = cores.get(v);
    if (FONTES.has(n) && /^\d+$/.test(v) && fontes.has(v)) v = fontes.get(v);
    const u = el.getAttribute('Unit');
    return `<Cell N='${esc(n)}' V='${esc(v)}'${u ? ` U='${esc(u)}'` : ''}${f && f !== 'No Formula' && f !== 'Inh' ? ` F='${esc(f)}'` : ''}/>`;
  }
  const celulas = (sec) => filhos(sec).filter((c) => doVisio(c, ns) && !filhos(c).length).map(celula).join('');
  function linha(row, chave) {
    const id = chave === 'N' ? row.getAttribute('NameU') || row.getAttribute('Name') || `Row_${row.getAttribute('ID') ?? row.getAttribute('IX')}` : row.getAttribute('IX');
    const del = row.getAttribute('Del') === '1' ? " Del='1'" : '';
    return `<Row ${chave}='${esc(id ?? '0')}'${del}>${celulas(row)}</Row>`;
  }
  // As seções de uma planilha (forma, página, estilo, documento).
  function secoes(el, rels) {
    let s = '';
    const porSecao = new Map();
    for (const c of filhos(el)) {
      if (!doVisio(c, ns)) continue;
      const n = nome(c);
      if (n === 'Shapes' || n === 'Text' || n === 'Data1' || n === 'Data2' || n === 'Data3' || n === 'Icon') continue;
      if (n === 'ForeignData') { s += dadoExterno(c, rels); continue; }
      if (UNICAS.has(n)) { s += celulas(c); continue; }
      if (n === 'Geom') {
        const cab = filhos(c).filter((x) => doVisio(x, ns) && !filhos(x).length).map(celula).join('');
        const rows = filhos(c).filter((x) => doVisio(x, ns) && filhos(x).length).map((r) => `<Row T='${esc(nome(r))}' IX='${esc(r.getAttribute('IX') ?? '0')}'${r.getAttribute('Del') === '1' ? " Del='1'" : ''}>${celulas(r)}</Row>`).join('');
        s += `<Section N='Geometry' IX='${esc(c.getAttribute('IX') ?? '0')}'${c.getAttribute('Del') === '1' ? " Del='1'" : ''}>${cab}${rows}</Section>`;
        continue;
      }
      if (VARIAS[n]) { (porSecao.get(n) ?? porSecao.set(n, []).get(n)).push(c); continue; }
      if (!filhos(c).length) s += celula(c); // célula solta direto na planilha
    }
    for (const [n, rows] of porSecao) {
      const [nomeVsdx, chave] = VARIAS[n];
      if (n === 'Tabs') { s += rows.map((r) => `<Section N='Tabs'>${filhos(r).filter((t) => doVisio(t, ns)).map((t) => linha(t, 'IX')).join('')}</Section>`).join(''); continue; }
      s += `<Section N='${nomeVsdx}'>${rows.map((r) => linha(r, chave)).join('')}</Section>`;
    }
    return s;
  }
  // Imagem dentro da forma: vai para visio/media, ligada pela página ou pelo mestre.
  function dadoExterno(fd, rels) {
    const b64 = fd.textContent.replace(/\s+/g, '');
    if (!b64) return '';
    const tipo = (fd.getAttribute('CompressionType') || fd.getAttribute('ForeignType') || 'png').toLowerCase();
    const ext = { jpeg: 'jpg', jpg: 'jpg', png: 'png', gif: 'gif', tiff: 'tif', bmp: 'bmp', bitmap: 'bmp', enhmetafile: 'emf', metafile: 'wmf' }[tipo] ?? 'bin';
    let bytes;
    try { bytes = deBase64(b64); } catch { return ''; } // imagem com dados inválidos: fica de fora, o desenho segue
    const caminho = `media/image${midias.length + 1}.${ext}`;
    midias.push({ caminho, bytes, ext });
    const id = `rId${rels.length + 1}`;
    rels.push(`<Relationship Id='${id}' Type='${PKG.replace('package/2006/relationships', 'officeDocument/2006/relationships')}/image' Target='../${caminho}'/>`);
    const at = ['ForeignType', 'CompressionType', 'CompressionLevel', 'ObjectType', 'ShowAsIcon', 'ObjectWidth', 'ObjectHeight', 'ExtentX', 'ExtentY', 'MappingMode']
      .filter((a) => fd.hasAttribute(a)).map((a) => ` ${a}='${esc(fd.getAttribute(a))}'`).join('');
    return `<ForeignData${at}><Rel r:id='${id}'/></ForeignData>`;
  }
  function texto(sh) {
    const t = filho(sh, 'Text');
    if (!t) return '';
    const partes = [...t.childNodes].map((n) => n.nodeType === 3 ? esc(n.nodeValue) : n.nodeType === 1 && ['cp', 'pp', 'tp', 'fld'].includes(nome(n))
      ? `<${nome(n)}${n.hasAttribute('IX') ? ` IX='${esc(n.getAttribute('IX'))}'` : ''}${nome(n) === 'fld' ? `>${esc(n.textContent)}</fld>` : '/>'}` : '').join('');
    return `<Text>${partes}</Text>`;
  }
  const AT_FORMA = ['ID', 'NameU', 'Name', 'Type', 'Master', 'MasterShape', 'LineStyle', 'FillStyle', 'TextStyle', 'UniqueID', 'Del', 'IsCustomName', 'IsCustomNameU'];
  function formas(el, rels) {
    const shapes = filho(el, 'Shapes');
    if (!shapes) return '';
    return `<Shapes>${filhos(shapes).filter((s) => nome(s) === 'Shape').map((s) => {
      const at = AT_FORMA.filter((a) => s.hasAttribute(a)).map((a) => ` ${a}='${esc(s.getAttribute(a))}'`).join('');
      return `<Shape${at}>${secoes(s, rels)}${texto(s)}${formas(s, rels)}</Shape>`;
    }).join('')}</Shapes>`;
  }
  const ligacoes = (el) => {
    const c = filho(el, 'Connects');
    if (!c) return '';
    return `<Connects>${filhos(c).filter((x) => nome(x) === 'Connect').map((x) => `<Connect${['FromSheet', 'FromCell', 'FromPart', 'ToSheet', 'ToCell', 'ToPart'].filter((a) => x.hasAttribute(a)).map((a) => ` ${a}='${esc(x.getAttribute(a))}'`).join('')}/>`).join('')}</Connects>`;
  };
  const planilha = (el, tag, at = '') => (el ? `<${tag}${at}>${secoes(el, [])}</${tag}>` : '');
  const atributos = (el, lista) => lista.filter((a) => el.hasAttribute(a)).map((a) => ` ${a}='${esc(el.getAttribute(a))}'`).join('');
  const raizXml = (tag, corpo) => `${CAB}<${tag} xmlns='${NS}' xmlns:r='${NS_R}' xml:space='preserve'>${corpo}</${tag}>`;
  const relsXml = (lista) => `${CAB}<Relationships xmlns='${PKG}'>${lista.join('')}</Relationships>`;

  const arquivos = {};
  const tipos = [];
  // Mestres
  const mestres = filhos(filho(raiz, 'Masters')).filter((m) => nome(m) === 'Master');
  const relMestres = [];
  const listaMestres = mestres.map((m, i) => {
    const rels = [];
    arquivos[`visio/masters/master${i + 1}.xml`] = raizXml('MasterContents', formas(m, rels) + ligacoes(m));
    if (rels.length) arquivos[`visio/masters/_rels/master${i + 1}.xml.rels`] = relsXml(rels);
    tipos.push(`<Override PartName='/visio/masters/master${i + 1}.xml' ContentType='application/vnd.ms-visio.master+xml'/>`);
    relMestres.push(`<Relationship Id='rId${i + 1}' Type='${REL}master' Target='master${i + 1}.xml'/>`);
    return `<Master${atributos(m, ['ID', 'NameU', 'Name', 'Prompt', 'IconSize', 'AlignName', 'MatchByName', 'IconUpdate', 'UniqueID', 'BaseID', 'PatternFlags', 'Hidden', 'MasterType'])}>${planilha(filho(m, 'PageSheet'), 'PageSheet')}<Rel r:id='rId${i + 1}'/></Master>`;
  });
  // Páginas
  const paginas = filhos(filho(raiz, 'Pages')).filter((p) => nome(p) === 'Page');
  if (!paginas.length) throw new Error('O arquivo do Visio não tem páginas.');
  const relPaginas = [];
  const listaPaginas = paginas.map((p, i) => {
    const rels = [];
    arquivos[`visio/pages/page${i + 1}.xml`] = raizXml('PageContents', formas(p, rels) + ligacoes(p));
    if (rels.length) arquivos[`visio/pages/_rels/page${i + 1}.xml.rels`] = relsXml(rels);
    tipos.push(`<Override PartName='/visio/pages/page${i + 1}.xml' ContentType='application/vnd.ms-visio.page+xml'/>`);
    relPaginas.push(`<Relationship Id='rId${i + 1}' Type='${REL}page' Target='page${i + 1}.xml'/>`);
    return `<Page${atributos(p, ['ID', 'NameU', 'Name', 'Background', 'BackPage', 'ViewScale', 'ViewCenterX', 'ViewCenterY', 'ReviewerID', 'AssociatedPage'])}>${planilha(filho(p, 'PageSheet'), 'PageSheet')}<Rel r:id='rId${i + 1}'/></Page>`;
  });
  arquivos['visio/pages/pages.xml'] = raizXml('Pages', listaPaginas.join(''));
  arquivos['visio/pages/_rels/pages.xml.rels'] = relsXml(relPaginas);
  if (mestres.length) {
    arquivos['visio/masters/masters.xml'] = raizXml('Masters', listaMestres.join(''));
    arquivos['visio/masters/_rels/masters.xml.rels'] = relsXml(relMestres);
  }
  // Documento: cores, fontes, estilos e a planilha do documento.
  const corpoDoc = [
    cores.size ? `<Colors>${[...cores].map(([ix, rgb]) => `<ColorEntry IX='${esc(ix)}' RGB='${esc(rgb)}'/>`).join('')}</Colors>` : '',
    fontes.size ? `<FaceNames>${[...fontes.values()].map((n) => `<FaceName NameU='${esc(n)}'/>`).join('')}</FaceNames>` : '',
    `<StyleSheets>${filhos(filho(raiz, 'StyleSheets')).filter((s) => nome(s) === 'StyleSheet').map((s) => planilha(s, 'StyleSheet', atributos(s, ['ID', 'NameU', 'Name', 'LineStyle', 'FillStyle', 'TextStyle']))).join('')}</StyleSheets>`,
    planilha(filho(raiz, 'DocumentSheet'), 'DocumentSheet', atributos(filho(raiz, 'DocumentSheet') ?? raiz, ['NameU', 'Name', 'LineStyle', 'FillStyle', 'TextStyle'])),
  ].join('');
  arquivos['visio/document.xml'] = raizXml('VisioDocument', corpoDoc);
  arquivos['visio/_rels/document.xml.rels'] = relsXml([
    `<Relationship Id='rId1' Type='${REL}pages' Target='pages/pages.xml'/>`,
    ...(mestres.length ? [`<Relationship Id='rId2' Type='${REL}masters' Target='masters/masters.xml'/>`] : []),
  ]);
  for (const m of midias) arquivos[`visio/${m.caminho}`] = m.bytes;
  arquivos['_rels/.rels'] = relsXml([`<Relationship Id='rId1' Type='${REL}document' Target='visio/document.xml'/>`]);
  const extensoes = [...new Set(midias.map((m) => m.ext))];
  arquivos['[Content_Types].xml'] = `${CAB}<Types xmlns='http://schemas.openxmlformats.org/package/2006/content-types'><Default Extension='rels' ContentType='application/vnd.openxmlformats-package.relationships+xml'/><Default Extension='xml' ContentType='application/xml'/>${extensoes.map((e) => `<Default Extension='${e}' ContentType='image/${e === 'jpg' ? 'jpeg' : e}'/>`).join('')}<Override PartName='/visio/document.xml' ContentType='application/vnd.ms-visio.drawing.main+xml'/><Override PartName='/visio/pages/pages.xml' ContentType='application/vnd.ms-visio.pages+xml'/>${mestres.length ? "<Override PartName='/visio/masters/masters.xml' ContentType='application/vnd.ms-visio.masters+xml'/>" : ''}${tipos.join('')}</Types>`;
  const bytes = Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]));
  return { vsdx: zipSync(bytes), paginas: paginas.length, mestres: mestres.length };
}
