// O que o conversor BPMN não sabe desenhar e o Bizagi guarda: cores, fonte, largura e lado do texto de fora da
// forma, e setas soltas. Aplicado direto no XML do draw.io, célula por célula (o id da célula é o id do BPMN).
import { esc } from './xpdl.mjs';

const hex = (c) => (c === 'none' || /^#[0-9A-F]{6}$/i.test(c ?? '') ? c : null);

function estiloDe(v, estilo) {
  const partes = [];
  const swimlane = /^swimlane/.test(estilo);
  const fill = hex(v.fill), borda = hex(v.borda);
  // Pools e raias brancos ficam com o fundo do draw.io; o resto leva a cor do Bizagi.
  if (fill && !(swimlane && fill === '#FFFFFF')) partes.push(`fillColor=${fill}`);
  if (borda && borda !== 'none') partes.push(`strokeColor=${borda}`);
  if (swimlane && Number(v.cabecalho) > 0) partes.push(`startSize=${Math.round(Number(v.cabecalho))}`);
  // Texto solto do desenho (título, legenda): sem o colchete da anotação.
  if (v.textoSolto) partes.push('shape=rectangle', 'strokeColor=none', 'fillColor=none', 'align=left', 'verticalAlign=top');
  const f = v.fonte;
  if (f) {
    // O Bizagi mede em pontos (Segoe UI 8 a 10); o draw.io, em pixels.
    if (f.px) partes.push(`fontSize=${Math.round(f.px)}`);
    else if (f.tamanho) partes.push(`fontSize=${Math.round(f.tamanho * 4 / 3)}`);
    const estiloFonte = (f.negrito ? 1 : 0) | (f.italico ? 2 : 0) | (f.sublinhado ? 4 : 0);
    if (estiloFonte) partes.push(`fontStyle=${estiloFonte}`);
    if (hex(f.cor) && f.cor !== '#000000' && f.cor !== 'none') partes.push(`fontColor=${f.cor}`);
    if (f.alinhamento === 'Near' && !swimlane) partes.push('align=left', 'spacingLeft=4');
  }
  const deFora = /verticalLabelPosition=/.test(estilo);
  if (deFora && Number(v.larguraTexto) > 0) partes.push(`labelWidth=${Math.round(Number(v.larguraTexto))}`, 'whiteSpace=wrap', 'labelBackgroundColor=none');
  if (deFora && v.textoAcima) partes.push('verticalLabelPosition=top', 'verticalAlign=bottom');
  return partes;
}

// Linha solta: seta de sequência, mensagem (tracejada, bolinha na saída) ou associação (pontilhada, sem ponta).
const ESTILO_SOLTA = {
  seta: 'endArrow=blockThin;endFill=1;',
  mensagem: 'dashed=1;dashPattern=8 4;endArrow=blockThin;endFill=0;startArrow=oval;startFill=0;',
  associacao: 'dashed=1;dashPattern=1 4;endArrow=none;',
};

function mesclar(estilo, partes) {
  const chaves = new Set(partes.map((p) => p.split('=')[0]));
  const base = estilo.split(';').filter((p) => p && !chaves.has(p.split('=')[0]));
  return [...base, ...partes].join(';') + ';';
}

/** Aplica o visual nas células e acrescenta as setas soltas na primeira camada da página. */
export function aplicarVisual(drawio, visual, soltas = []) {
  let aplicados = 0;
  const trocar = (id, estilo) => {
    const v = visual.get(id); if (!v) return null;
    const partes = estiloDe(v, estilo);
    if (!partes.length) return null;
    aplicados++;
    return mesclar(estilo, partes);
  };
  let out = drawio
    .replace(/(<object [^>]*?\bid="([^"]+)"[^>]*>\s*<mxCell style=")([^"]*)"/g, (m, ini, id, estilo) => { const n = trocar(id, estilo); return n ? `${ini}${n}"` : m; })
    .replace(/(<mxCell id="([^"]+)"[^>]*? style=")([^"]*)"/g, (m, ini, id, estilo) => { const n = trocar(id, estilo); return n ? `${ini}${n}"` : m; });
  if (soltas.length) {
    const camada = /<mxCell id="([^"]+)" parent="[^"]+"\s*\/>/.exec(out)?.[1];
    const celulas = soltas.map((s, i) => {
      const [a, ...meio] = s.pontos, z = meio.pop() ?? a;
      const cor = hex(s.visual?.borda) && s.visual.borda !== 'none' ? `strokeColor=${s.visual.borda};` : '';
      return `<mxCell id="solta-${i}" value="${esc(esc(s.nome ?? ''))}" style="html=1;rounded=0;${ESTILO_SOLTA[s.tipo] ?? ESTILO_SOLTA.seta}${cor}" edge="1" parent="${camada}"><mxGeometry relative="1" as="geometry"><mxPoint x="${a.x}" y="${a.y}" as="sourcePoint" /><mxPoint x="${z.x}" y="${z.y}" as="targetPoint" />${meio.length ? `<Array as="points">${meio.map((p) => `<mxPoint x="${p.x}" y="${p.y}" />`).join('')}</Array>` : ''}</mxGeometry></mxCell>`;
    }).join('');
    if (camada) out = out.replace(/<\/root>/, `${celulas}</root>`);
  }
  // Grupo é só uma moldura: com fundo, esconderia o que está dentro dele.
  out = out.replace(/style="([^"]*dashPattern=8 3 1 3[^"]*)"/g, (_, s) => `style="${s.replace(/fillColor=[^;]*;?/g, '')}fillColor=none;"`);
  return { xml: out, aplicados };
}
