import { strToU8, zipSync } from 'fflate';

// Gerador de planilha do Excel (.xlsx), só com o que os relatórios do INCFlow usam (decisão 272): várias abas, cabeçalho
// fixo com filtro, largura das colunas, datas de verdade (o Excel ordena e filtra por elas) e alguns estilos. O arquivo
// .xlsx é um zip de XMLs; o `fflate`, que o importador do Visio já usa, faz o zip. Sem dependência nova.

export type Estilo = 'normal' | 'cabecalho' | 'datahora' | 'data' | 'longo' | 'titulo' | 'rotulo' | 'inteiro' | 'percentual' | 'suave' | 'secao';
export type Valor = string | number | Date | null | undefined;
export type Celula = Valor | { v: Valor; e?: Estilo };
export type Aba = {
  nome: string;
  /** Largura de cada coluna, em caracteres. */
  larguras: number[];
  linhas: Celula[][];
  /** Quantas linhas do topo ficam fixas ao rolar. */
  congelar?: number;
  /** Filtro do Excel: a linha do cabeçalho (a partir de 1) e quantas colunas ele cobre. */
  filtro?: { linha: number; colunas: number };
};

export type TipoDaColuna = 'texto' | 'longo' | 'data' | 'datahora' | 'inteiro' | 'percentual';
export type Coluna<T> = { titulo: string; largura: number; tipo?: TipoDaColuna; valor: (item: T) => Valor };

const ESTILOS: Estilo[] = ['normal', 'cabecalho', 'datahora', 'data', 'longo', 'titulo', 'rotulo', 'inteiro', 'percentual', 'suave', 'secao'];
const DO_TIPO: Record<TipoDaColuna, Estilo> = { texto: 'normal', longo: 'longo', data: 'data', datahora: 'datahora', inteiro: 'inteiro', percentual: 'percentual' };
const MAX_TEXTO = 32767; // o limite de uma célula do Excel

/** Uma aba em formato de tabela: cabeçalho fixo, filtro em todas as colunas e uma linha por item. */
export function abaDeTabela<T>(nome: string, colunas: Coluna<T>[], itens: T[]): Aba {
  return {
    nome,
    larguras: colunas.map((c) => c.largura),
    linhas: [
      colunas.map((c) => ({ v: c.titulo, e: 'cabecalho' as const })),
      ...itens.map((item) => colunas.map((c) => ({ v: c.valor(item), e: DO_TIPO[c.tipo ?? 'texto'] }))),
    ],
    congelar: 1,
    filtro: { linha: 1, colunas: colunas.length },
  };
}

/** "A", "B", …, "Z", "AA", … */
export function letraDaColuna(indice: number) {
  let s = '';
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** O nome da aba como o Excel aceita: até 31 caracteres, sem []:*?/\ e sem repetir. */
export function nomesDasAbas(nomes: string[]) {
  const usados = new Set<string>();
  return nomes.map((bruto, i) => {
    const limpo = bruto.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '') || `Aba ${i + 1}`;
    let nome = limpo.slice(0, 31);
    for (let n = 2; usados.has(nome.toLowerCase()); n++) nome = `${limpo.slice(0, 31 - ` (${n})`.length)} (${n})`;
    usados.add(nome.toLowerCase());
    return nome;
  });
}

// O XML 1.0 não aceita caracteres de controle (fora tabulação e quebra de linha): um deles e o Excel recusa o arquivo.
const texto = (s: string) => s.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').slice(0, MAX_TEXTO)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const atributo = (s: string) => texto(s).replace(/"/g, '&quot;');

/**
 * A data como o Excel guarda: dias desde 30/12/1899, na hora de Brasília (a planilha não tem fuso; o que a pessoa lê é
 * a hora daqui).
 */
export function numeroDaData(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(d).map((x) => [x.type, Number(x.value)]));
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function celula(c: Celula, ref: string) {
  const { v, e } = c !== null && typeof c === 'object' && !(c instanceof Date) ? c : { v: c, e: undefined };
  const s = ESTILOS.indexOf(e ?? 'normal');
  if (v === null || v === undefined || v === '') return s ? `<c r="${ref}" s="${s}"/>` : '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `<c r="${ref}" s="${s || ESTILOS.indexOf('datahora')}"><v>${numeroDaData(v)}</v></c>`;
  if (typeof v === 'number') return Number.isFinite(v) ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : '';
  // Texto sempre como texto: o que começa com "=", "+", "-" ou "@" não vira fórmula ao abrir a planilha.
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${texto(String(v))}</t></is></c>`;
}

function xmlDaAba(a: Aba) {
  const colunas = Math.max(1, a.larguras.length, ...a.linhas.map((l) => l.length));
  const ultima = `${letraDaColuna(colunas - 1)}${Math.max(1, a.linhas.length)}`;
  const painel = a.congelar ? `<pane ySplit="${a.congelar}" topLeftCell="A${a.congelar + 1}" activePane="bottomLeft" state="frozen"/>` : '';
  const cols = a.larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const linhas = a.linhas.map((l, i) => `<row r="${i + 1}">${l.map((c, j) => celula(c, `${letraDaColuna(j)}${i + 1}`)).join('')}</row>`).join('');
  const filtro = a.filtro && a.linhas.length >= a.filtro.linha ? `<autoFilter ref="${refDoFiltro(a)}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${ultima}"/><sheetViews><sheetView workbookViewId="0">${painel}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${linhas}</sheetData>${filtro}<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`;
}

const refDoFiltro = (a: Aba, absoluto = false) => {
  const c = absoluto ? '$' : '';
  return `${c}A${c}${a.filtro!.linha}:${c}${letraDaColuna(a.filtro!.colunas - 1)}${c}${Math.max(a.linhas.length, a.filtro!.linha)}`;
};

// Fontes, fundos, bordas e formatos de número; `cellXfs` segue a ordem de ESTILOS.
const ESTILOS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="5"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="16"/><color rgb="FF1F2A44"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><sz val="11"/><color rgb="FF6B7280"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F2A44"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8ECF4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFFFFFFF"/></left><right style="thin"><color rgb="FFFFFFFF"/></right><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** O arquivo .xlsx com as abas dadas, na ordem. */
export function gerarXlsx(abas: Aba[], propriedades: { titulo?: string; autor?: string; criado_em?: Date } = {}): Uint8Array {
  if (!abas.length) throw new Error('A planilha precisa de pelo menos uma aba.');
  const nomes = nomesDasAbas(abas.map((a) => a.nome));
  const comFiltro = abas.map((a, i) => (a.filtro && a.linhas.length >= a.filtro.linha ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${atributo(nomes[i]).replace(/'/g, "''")}'!${refDoFiltro(a, true)}</definedName>` : '')).join('');
  const criado = (propriedades.criado_em ?? new Date()).toISOString().replace(/\.\d+Z$/, 'Z');
  const arquivos: Record<string, string> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${texto(propriedades.titulo ?? '')}</dc:title><dc:creator>${texto(propriedades.autor ?? 'INCFlow')}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${criado}</dcterms:created></cp:coreProperties>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${nomes.map((n, i) => `<sheet name="${atributo(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${comFiltro ? `<definedNames>${comFiltro}</definedNames>` : ''}</workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': ESTILOS_XML,
  };
  abas.forEach((a, i) => { arquivos[`xl/worksheets/sheet${i + 1}.xml`] = xmlDaAba(a); });
  return zipSync(Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}
