// O desenho do fluxograma (XML do draw.io) em texto, para a Maia confirmar a ordem das etapas (decisão 299). Vale para
// qualquer desenho: gerado, importado ou feito à mão. O que não dá para ler é ignorado.

const entidades: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodificar = (t: string) => t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (tudo, e: string) => {
  if (e[0] !== '#') return entidades[e.toLowerCase()] ?? tudo;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
});
// O rótulo é HTML dentro de um atributo: decodifica o atributo, tira as tags e decodifica o texto.
const limpar = (v: string) => decodificar(decodificar(v).replace(/<br\s*\/?>|<\/(div|p)>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const atributo = (tag: string, nome: string) => new RegExp(`(?:^|\\s)${nome}="([^"]*)"`).exec(tag)?.[1] ?? '';

/** As ligações do desenho ("A → B (Sim)"), uma por linha; vazio se não houver nada legível. */
export function textoDoDesenho(xml: string | null | undefined, limite = 12_000) {
  if (!xml?.includes('<mxCell')) return '';
  const celulas = new Map<string, { texto: string; pai: string; aresta: boolean; de: string; para: string }>();
  // Uma forma com dados extras é um <object label> (ou <UserObject>) com o <mxCell> dentro: o id e o texto ficam no de fora.
  for (const m of xml.matchAll(/<(object|UserObject)\b([^>]*)>\s*<mxCell\b([^>]*)>|<mxCell\b([^>]*)>/g)) {
    const fora = m[2] ?? '', cel = m[3] ?? m[4] ?? '';
    const id = atributo(fora, 'id') || atributo(cel, 'id');
    if (!id) continue;
    celulas.set(id, { texto: limpar(fora ? atributo(fora, 'label') : atributo(cel, 'value')), pai: atributo(cel, 'parent'), aresta: atributo(cel, 'edge') === '1', de: atributo(cel, 'source'), para: atributo(cel, 'target') });
  }
  // O texto de um evento ou de uma decisão pode estar numa célula ao lado, filha da forma (é assim no desenho da Maia).
  const filhos = new Map<string, string[]>();
  for (const c of celulas.values()) if (c.texto && c.pai && !c.aresta) filhos.set(c.pai, [...(filhos.get(c.pai) ?? []), c.texto]);
  // Um evento pode ter "Início" na forma e o texto de verdade na célula ao lado: valem os dois. Uma forma sem texto nenhum
  // (a junção ou a divisão de um caminho) ganha um nome, para a sequência não se partir nela.
  const semTexto = new Map<string, string>();
  const textoDe = (id: string) => {
    if (!celulas.has(id)) return '';
    const proprio = celulas.get(id)!.texto, aoLado = (filhos.get(id) ?? []).join(' ');
    if (proprio || aoLado) return proprio && aoLado ? `${proprio}: ${aoLado}` : proprio || aoLado;
    if (!semTexto.has(id)) semTexto.set(id, `(ponto ${semTexto.size + 1})`);
    return semTexto.get(id)!;
  };
  const linhas: string[] = [];
  for (const [id, c] of celulas) {
    if (!c.aresta) continue;
    const de = textoDe(c.de), para = textoDe(c.para);
    if (!de || !para) continue;
    const rotulo = c.texto || (filhos.get(id) ?? []).join(' ');
    linhas.push(`${de} → ${para}${rotulo ? ` (${rotulo})` : ''}`);
  }
  return linhas.join('\n').slice(0, limite);
}
