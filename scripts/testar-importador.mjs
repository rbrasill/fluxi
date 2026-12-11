// Testa o importador de fluxogramas (lib/importar) com arquivos públicos e com .bpm montados aqui mesmo.
// Uso: npm run testar:importador
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import { DOMParser } from '@xmldom/xmldom';
import { register } from 'node:module';
import { importar, LIMITES } from '../lib/importar/index.mjs';

// O organizador automático (lib/fluxo/gerar-xml.ts) é TypeScript: o Node lê sem os tipos; falta só achar os
// imports sem extensão (./estilos), que o empacotador do Next resolve.
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) {
  try { return await n(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s) && !/\\.\\w+$/.test(s)) return n(s + '.ts', c); throw e; }
}`));
const { gerarXml } = await import('../lib/fluxo/gerar-xml.ts');

const pasta = new URL('./importador-exemplos/', import.meta.url);
const ler = (nome) => readFileSync(new URL(nome, pasta));
let falhas = 0, feitos = 0;
function confere(nome, ok, detalhe = '') { feitos++; if (!ok) { falhas++; console.log(`✗ ${nome}${detalhe ? ' — ' + detalhe : ''}`); } }
const conta = (xml, re) => (xml.match(re) || []).length;
/** O .drawio tem de ser XML bem formado, com toda célula apontando para um pai que existe. */
function valido(xml) {
  const erros = [];
  const doc = new DOMParser({ onError: (n, m) => erros.push(m) }).parseFromString(xml, 'text/xml');
  if (erros.length) return false;
  for (const d of [...doc.getElementsByTagName('diagram')]) {
    const ids = new Set();
    for (const c of [...d.getElementsByTagName('mxCell')]) ids.add(c.getAttribute('id') || c.parentNode.getAttribute('id'));
    for (const c of [...d.getElementsByTagName('mxCell')]) if (c.getAttribute('parent') && !ids.has(c.getAttribute('parent'))) return false;
  }
  return true;
}
async function converte(nome, bytes, checar) {
  try {
    const r = await importar(bytes, nome);
    confere(`${nome}: drawio válido`, valido(r.xml));
    await checar?.(r);
    return r;
  } catch (e) { confere(`${nome}: converte`, false, e.message); return null; }
}
async function recusa(nome, bytes, mensagem) {
  try { await importar(bytes, nome); confere(`${nome}: deveria recusar`, false); }
  catch (e) { confere(`${nome}: mensagem`, mensagem.test(e.message), e.message); }
}
const semPerda = (r) => !r.avisos.some((a) => /Ficaram de fora/.test(a));

// ── BPMN de várias ferramentas ────────────────────────────────────────────────────────────────────────────
await converte('bizagi-A.1.0.bpmn', ler('miwg/bizagi-A.1.0.bpmn'), (r) => {
  confere('Bizagi A.1.0: sem perda', semPerda(r), r.avisos.join(' | '));
  confere('Bizagi A.1.0: sem o pool vazio "Processo principal"', !/Processo principal|Main Process/.test(r.xml));
});
await converte('bizagi-A.4.1.bpmn', ler('miwg/bizagi-A.4.1.bpmn'), (r) => confere('Bizagi A.4.1: sem perda', semPerda(r), r.avisos.join(' | ')));
await converte('bizagi-B.2.0.bpmn', ler('miwg/bizagi-B.2.0.bpmn'), (r) => {
  confere('Bizagi B.2.0: sem perda', semPerda(r), r.avisos.join(' | '));
  confere('Bizagi B.2.0: grupo sem fundo', /dashPattern=8 3 1 3[^"]*fillColor=none/.test(r.xml));
  confere('Bizagi B.2.0: fonte em pontos vira pixels', /fontSize=11/.test(r.xml));
  confere('Bizagi B.2.0: mais de 100 formas', r.formas > 100, String(r.formas));
});
await converte('bonita-C.1.0.bpmn', ler('miwg/bonita-C.1.0.bpmn'), (r) => confere('Bonita (id com espaço): raias presentes, sem perda', semPerda(r), r.avisos.join(' | ')));
await converte('genmymodel-A.2.0.bpmn', ler('miwg/genmymodel-A.2.0.bpmn'), (r) => confere('GenMyModel (referência com prefixo): tem formas', r.formas >= 5, String(r.formas)));
await converte('referencia-C.1.0.bpmn', ler('miwg/referencia-C.1.0.bpmn'), (r) => confere('Referência C.1.0: sem perda', semPerda(r), r.avisos.join(' | ')));
await converte('cores.bpmn', ler('bpmn-js/cores.bpmn'), (r) => {
  confere('Cores BPMN: fundo', /fillColor=#FFE0B2/.test(r.xml) && /fillColor=#FFFF00/.test(r.xml));
  confere('Cores BPMN: borda em rgb()', /strokeColor=#FB8C00/.test(r.xml));
});
await converte('prefixo-sem-declarar.bpmn', ler('bpmn-js/prefixo-sem-declarar.bpmn'), (r) => confere('Prefixo sem declarar: tem formas', r.formas > 10));
await converte('cabecalho-malformado.bpmn', ler('bpmn-js/cabecalho-malformado.bpmn'), (r) => confere('Cabeçalho malformado: tem formas', r.formas > 0));
await converte('so-raias.bpmn', ler('bpmn-js/so-raias.bpmn'), (r) => confere('Só pool e raias: as três formas ficam', r.formas === 3, String(r.formas)));
await recusa('sem-desenho.bpmn', ler('miwg/sem-desenho.bpmn'), /só a estrutura do processo, sem o desenho/);
// Com o organizador (como na tela), o BPMN sem desenho é organizado automaticamente (decisão 222).
const semDesenho = strToU8(`<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL">
  <collaboration id="c" name="Atender pedido"><participant id="pl" name="Loja" processRef="p1" /><participant id="pc" name="Cliente" processRef="p2" />
    <messageFlow id="m1" name="Pedido" sourceRef="t0" targetRef="s1" /><messageFlow id="m2" sourceRef="t3" targetRef="pc" /></collaboration>
  <process id="p1"><laneSet id="ls"><lane id="l1" name="Vendas"><flowNodeRef>s1</flowNodeRef><flowNodeRef>t1</flowNodeRef><flowNodeRef>g1</flowNodeRef></lane><lane id="l2" name="Estoque"><flowNodeRef>t2</flowNodeRef><flowNodeRef>t3</flowNodeRef><flowNodeRef>e1</flowNodeRef><flowNodeRef>tm</flowNodeRef></lane></laneSet>
    <startEvent id="s1" name="Pedido chegou"><messageEventDefinition /></startEvent>
    <userTask id="t1" name="Conferir pedido" /><exclusiveGateway id="g1" name="Tem estoque?" />
    <serviceTask id="t2" name="Separar" /><intermediateCatchEvent id="tm" name="1 dia"><timerEventDefinition /></intermediateCatchEvent>
    <subProcess id="t3" name="Entregar"><task id="dentro" name="Rota" /></subProcess><endEvent id="e1" name="Entregue" />
    <dataObjectReference id="d1" name="Nota" /><textAnnotation id="n1"><text>Em até 2 horas</text></textAnnotation><association id="a1" sourceRef="t1" targetRef="n1" />
    <sequenceFlow id="f1" sourceRef="s1" targetRef="t1" /><sequenceFlow id="f2" name="Sequence Flow 2" sourceRef="t1" targetRef="g1" />
    <sequenceFlow id="f3" name="Sim" sourceRef="g1" targetRef="t2" /><sequenceFlow id="f4" name="Não" sourceRef="g1" targetRef="tm" /><sequenceFlow id="f5" sourceRef="tm" targetRef="t1" />
    <sequenceFlow id="f6" sourceRef="t2" targetRef="t3" /><sequenceFlow id="f7" sourceRef="t3" targetRef="e1" /></process>
  <process id="p2"><task id="t0" name="Fazer pedido" /></process></definitions>`);
await recusa('sem-desenho-sem-organizador.bpmn', semDesenho, /só a estrutura do processo, sem o desenho/);
{
  const r = await importar(semDesenho, 'sem-desenho.bpmn', { organizar: gerarXml });
  if (process.env.SALVAR) (await import('node:fs')).writeFileSync(process.env.SALVAR, r.xml);
  confere('Sem desenho: drawio válido', valido(r.xml));
  confere('Sem desenho: avisa que foi organizado', /^O arquivo não trazia o desenho/.test(r.avisos[0] ?? ''), r.avisos.join(' | '));
  confere('Sem desenho: raias com o nome do pool', ['Loja · Vendas', 'Loja · Estoque', 'Cliente'].every((n) => r.xml.includes(`value="${n}"`)), (r.xml.match(/raia_\d+_nome" value="[^"]*"/g) || []).join(','));
  confere('Sem desenho: tarefas, decisão e eventos', ['Conferir pedido', 'Tem estoque?', 'Separar', 'Entregar', 'Fazer pedido', '1 dia', 'Entregue', 'Pedido chegou'].every((n) => r.xml.includes(`value="${n}"`)));
  confere('Sem desenho: evento de tempo e início de mensagem', /symbol=timer/.test(r.xml) && /symbol=message/.test(r.xml));
  confere('Sem desenho: mensagem entre pools tracejada', /dashPattern=8 4/.test(r.xml) && r.xml.includes('value="Pedido"'));
  confere('Sem desenho: nome automático de seta fica de fora', !r.xml.includes('Sequence Flow 2'));
  confere('Sem desenho: Sim e Não, anotação', r.xml.includes('value="Sim"') && r.xml.includes('value="Não"') && r.xml.includes('value="Em até 2 horas"'));
  // Sem a biblioteca do INCFlow (decisão 223): as mesmas posições, nas formas BPMN padrão, sem cores nem fonte do INCFlow.
  const neutro = await importar(semDesenho, 'sem-desenho.bpmn', { organizar: (f) => gerarXml(f, { biblioteca: 'nenhuma' }) });
  // A posição de cada elemento e de cada raia (no padrão INC, o texto do início e do fim é uma célula a mais).
  const geometria = (x) => (x.match(/<mxCell id="(n_|raia_\d+")[^>]*><mxGeometry [^>]*>/g) || []).map((c) => /id="[^"]*"/.exec(c)[0] + /<mxGeometry [^>]*>/.exec(c)[0]).join('');
  confere('Sem biblioteca: drawio válido, sem Poppins e sem as cores do INCFlow', valido(neutro.xml) && !/Poppins|#12A3EB|#1EA65A|#E5484D/.test(neutro.xml));
  confere('Sem biblioteca: mesmos elementos, setas e posições', neutro.setas === r.setas && geometria(neutro.xml).length > 200 && geometria(neutro.xml) === geometria(r.xml));
  confere('Com a biblioteca: padrão INC', /Poppins/.test(r.xml) && /#12A3EB/.test(r.xml));
  const html = await importar(strToU8(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p"><task id="t" name="&lt;img src=x onerror=alert(1)&gt; A &amp; B" /></process></definitions>`), 'x.bpmn', { organizar: gerarXml });
  confere('Sem desenho: texto com HTML entra como texto', html.xml.includes('value="&amp;lt;img src=x onerror=alert(1)&amp;gt; A &amp;amp; B"'), (html.xml.match(/value="[^"]*img[^"]*"/) || [''])[0]);
  confere('Sem desenho: avisa o que não foi desenhado', ['dentro de subprocesso', 'objeto ou repositório', 'pool sem elementos'].every((t) => r.avisos.some((a) => a.includes(t))), r.avisos.join(' | '));
}
await recusa('xml-quebrado.bpmn', ler('bpmn-js/xml-quebrado.bpmn'), /^O arquivo está com erro/);

// ── BPMN montado aqui: os acertos que não têm arquivo público ─────────────────────────────────────────────
const bpmn = (corpo, di, extra = '') => strToU8(`<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI"${extra}><process id="p">${corpo}</process><bpmndi:BPMNDiagram><bpmndi:BPMNPlane bpmnElement="p">${di}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram></definitions>`);
const forma = (id, x, y = 10) => `<bpmndi:BPMNShape bpmnElement="${id}"><dc:Bounds x="${x}" y="${y}" width="100" height="80"/></bpmndi:BPMNShape>`;
const seta = (id, x1, x2) => `<bpmndi:BPMNEdge bpmnElement="${id}"><di:waypoint x="${x1}" y="50"/><di:waypoint x="${x2}" y="50"/></bpmndi:BPMNEdge>`;
await converte('texto-html.bpmn', bpmn('<task id="t" name="&lt;img src=x onerror=alert(1)&gt;"/>', forma('t', 10)), (r) => {
  confere('Texto com HTML entra como texto', r.xml.includes('&amp;lt;img') && !/label="[^"]*&lt;img/.test(r.xml));
});
await converte('id-invalido.bpmn', bpmn('<task id="a b" name="a b"/><task id="a_b" name="page-1"/><sequenceFlow id="1f" sourceRef="a b" targetRef="a_b"/>', forma('a b', 10) + forma('a_b', 200) + seta('1f', 110, 200)), (r) => {
  confere('Id inválido: nome igual ao id fica como estava', /label="a b"/.test(r.xml) && /label="page-1"/.test(r.xml));
  confere('Id inválido: a seta continua ligada', r.setas === 1 && semPerda(r), r.avisos.join(' | '));
});
await converte('condicao-none.bpmn', bpmn('<task id="a"/><task id="b"/><sequenceFlow id="f" sourceRef="a" targetRef="b"><conditionExpression>None</conditionExpression></sequenceFlow>', forma('a', 10) + forma('b', 200) + seta('f', 110, 200)), (r) => {
  confere('Condição "None": sem losango de seta condicional', !/startArrow=diamond/.test(r.xml));
});
await converte('seta-para-anotacao.bpmn', bpmn('<task id="a"/><textAnnotation id="n"><text>Nota</text></textAnnotation><sequenceFlow id="f" sourceRef="a" targetRef="n"/>', forma('a', 10) + forma('n', 200) + seta('f', 110, 200)), (r) => {
  confere('Seta para anotação vira associação pontilhada', r.setas === 1 && /dashed=1/.test(r.xml));
});
// O BPMN exportado pelo Bizagi 4: raia medida pelo canto do pool num dos eixos, e o nome do repositório só no dado.
await converte('raia-pelo-pool.bpmn', strToU8(`<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC">
  <dataStore id="ds" name="Planilha" />
  <collaboration id="c"><participant id="pool" name="Loja" processRef="p" /></collaboration>
  <process id="p"><laneSet id="ls"><lane id="raia" name="Vendas" /></laneSet><task id="t" name="Vender" /><dataStoreReference id="ref" dataStoreRef="ds" /></process>
  <bpmndi:BPMNDiagram><bpmndi:BPMNPlane bpmnElement="c">
    <bpmndi:BPMNShape bpmnElement="pool" isHorizontal="true"><dc:Bounds x="72" y="100" width="600" height="200"/></bpmndi:BPMNShape>
    <bpmndi:BPMNShape bpmnElement="raia" isHorizontal="true"><dc:Bounds x="50" y="100" width="550" height="200"/></bpmndi:BPMNShape>
    <bpmndi:BPMNShape bpmnElement="t"><dc:Bounds x="200" y="150" width="100" height="80"/></bpmndi:BPMNShape>
    <bpmndi:BPMNShape bpmnElement="ref"><dc:Bounds x="350" y="160" width="50" height="50"/></bpmndi:BPMNShape>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram></definitions>`), (r) => {
  const raia = posicao(r.xml, 'Vendas');
  confere('Raia pelo pool: passa para a medida da página', !!raia && raia.x === 122 && raia.y === 100, JSON.stringify(raia));
  confere('Raia pelo pool: cabeçalho do pool vai até a raia', /startSize=50/.test(r.xml));
  confere('Repositório sem nome leva o nome do dado', /label="Planilha"/.test(r.xml));
});
// O BPMN exportado pelo Bizagi: rótulo com tudo zero é "sem posição" (fica embaixo do evento, o lugar padrão), e
// rótulo de seta só com o canto ganha o tamanho do texto (o "NO" fica ao lado da seta, não em cima dela).
await converte('rotulo-sem-posicao.bpmn', strToU8(`<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI">
  <process id="p"><startEvent id="s" name="Inicio" /><exclusiveGateway id="g" name="Ok?" /><task id="t" name="Fazer" />
    <sequenceFlow id="f1" sourceRef="s" targetRef="g" /><sequenceFlow id="f2" name="NO" sourceRef="g" targetRef="t" /></process>
  <bpmndi:BPMNDiagram><bpmndi:BPMNPlane bpmnElement="p">
    <bpmndi:BPMNShape bpmnElement="s"><dc:Bounds x="116" y="81" width="30" height="30"/><bpmndi:BPMNLabel><dc:Bounds x="0" y="0" width="0" height="0"/></bpmndi:BPMNLabel></bpmndi:BPMNShape>
    <bpmndi:BPMNShape bpmnElement="g"><dc:Bounds x="343" y="76" width="40" height="40"/></bpmndi:BPMNShape>
    <bpmndi:BPMNShape bpmnElement="t"><dc:Bounds x="318" y="192" width="90" height="60"/></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge bpmnElement="f1"><di:waypoint x="146" y="96"/><di:waypoint x="343" y="96"/></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge bpmnElement="f2"><di:waypoint x="363" y="116"/><di:waypoint x="363" y="192"/><bpmndi:BPMNLabel><dc:Bounds x="336" y="110" width="0" height="0"/></bpmndi:BPMNLabel></bpmndi:BPMNEdge>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram></definitions>`), (r) => {
  const inicio = /<object label="Inicio"[^>]*><mxCell style="([^"]*)"/.exec(r.xml)?.[1] ?? '';
  confere('Rótulo com tudo zero: fica embaixo do evento', /verticalLabelPosition=bottom/.test(inicio) && !/verticalLabelPosition=top/.test(inicio), inicio.slice(-120));
  const desloc = /<object label="NO"[\s\S]*?<mxPoint x="(-?[\d.]+)" y="(-?[\d.]+)" as="offset"/.exec(r.xml);
  confere('Rótulo de seta só com o canto: à esquerda da seta', !!desloc && Number(desloc[1]) < -10 && Number(desloc[1]) > -30, desloc?.slice(1).join(','));
});
await recusa('doctype.bpmn', strToU8('<!DOCTYPE x [<!ENTITY a "b">]><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"/>'), /DOCTYPE/);
await recusa('grande.bpmn', bpmn(Array.from({ length: LIMITES.elementos + 1 }, (_, i) => `<task id="t${i}"/>`).join(''), Array.from({ length: LIMITES.elementos + 1 }, (_, i) => forma(`t${i}`, i)).join('')), /grande demais/);
await recusa('texto.txt', strToU8('isto não é um fluxograma'), /Formato não reconhecido/);

// ── .bpm do Bizagi, montado aqui (XPDL) ───────────────────────────────────────────────────────────────────
// No arquivo do Bizagi tudo é medido a partir da página; só a raia é medida a partir do canto do seu pool.
// `antigo`: o formato do Bizagi 1.x (sem o endereço do XPDL 2.2).
function xpdl({ antigo }) {
  const px = 30, py = 40, ox = 0, oy = 0;
  const no = (x, y, w, h, cor = '-1') => `<NodeGraphicsInfos><NodeGraphicsInfo ToolId="BizAgi_Process_Modeler" Height="${h}" Width="${w}" BorderColor="-16777216" FillColor="${cor}"><Coordinates XCoordinate="${x}" YCoordinate="${y}" /></NodeGraphicsInfo></NodeGraphicsInfos>`;
  const ativ = (id, nome, tipo, x, y, w, h, cor) => `<Activity Id="${id}" Name="${nome}">${tipo}${no(ox + x, oy + y, w, h, cor)}</Activity>`;
  const trans = (id, de, para, pontos, nome = '', rotulo = null) => `<Transition Id="${id}" From="${de}" To="${para}" Name="${nome}"><ConnectorGraphicsInfos><ConnectorGraphicsInfo ToolId="BizAgi_Process_Modeler" BorderColor="-16777216"${rotulo ? ` TextX="${rotulo[0]}" TextY="${rotulo[1]}" TextWidth="40" TextHeight="20"` : ''}>${pontos.map(([x, y]) => `<Coordinates XCoordinate="${ox + x}" YCoordinate="${oy + y}" />`).join('')}</ConnectorGraphicsInfo></ConnectorGraphicsInfos></Transition>`;
  return `<?xml version="1.0" encoding="utf-8"?>
<Package ${antigo ? '' : 'xmlns="http://www.wfmc.org/2009/XPDL2.2" '}Id="11111111-0000-0000-0000-000000000001" Name="Atender pedido">
  <Pools>
    <Pool Id="11111111-0000-0000-0000-000000000002" Name="Processo principal" Process="11111111-0000-0000-0000-00000000000a" BoundaryVisible="false"><Lanes />${no(0, 0, 700, 350)}</Pool>
    <Pool Id="11111111-0000-0000-0000-000000000003" Name="Loja" Process="11111111-0000-0000-0000-00000000000b" BoundaryVisible="true"><Lanes><Lane Id="11111111-0000-0000-0000-000000000004" Name="Vendas" ParentPool="11111111-0000-0000-0000-000000000003">${no(50, 0, 650, 200)}</Lane></Lanes>${no(px, py, 700, 200)}</Pool>
    <Pool Id="11111111-0000-0000-0000-000000000005" Name="Cliente" BoundaryVisible="true"><Lanes />${no(px, 300, 700, 60)}</Pool>
  </Pools>
  <MessageFlows>
    <MessageFlow Id="51111111-0000-0000-0000-000000000001" Name="Aviso" Source="21111111-0000-0000-0000-000000000004"><ConnectorGraphicsInfos><ConnectorGraphicsInfo ToolId="BizAgi_Process_Modeler"><Coordinates XCoordinate="445" YCoordinate="130" /><Coordinates XCoordinate="445" YCoordinate="300" /></ConnectorGraphicsInfo></ConnectorGraphicsInfos></MessageFlow>
    <MessageFlow Id="51111111-0000-0000-0000-000000000002" Name="Perdida" Source="21111111-0000-0000-0000-000000000002"><ConnectorGraphicsInfos><ConnectorGraphicsInfo ToolId="BizAgi_Process_Modeler"><Coordinates XCoordinate="205" YCoordinate="130" /><Coordinates XCoordinate="205" YCoordinate="270" /></ConnectorGraphicsInfo></ConnectorGraphicsInfos></MessageFlow>
  </MessageFlows>
  <Artifacts><Artifact BizAgiArtifactType="FormattedText" Id="41111111-0000-0000-0000-000000000001" ArtifactType="DataObject" TextAnnotation="&lt;p&gt;&lt;span style=&quot;font-weight:bold&quot;&gt;Nível 1&lt;/span&gt; &amp;amp; resumo&lt;/p&gt;">${no(30, 5, 300, 30)}</Artifact></Artifacts>
  <WorkflowProcesses>
    <WorkflowProcess Id="11111111-0000-0000-0000-00000000000a" Name="Processo principal"><Activities /><Transitions /></WorkflowProcess>
    <WorkflowProcess Id="11111111-0000-0000-0000-00000000000b" Name="Loja">
      <Activities>
        ${ativ('21111111-0000-0000-0000-000000000001', 'Pedido chegou', '<Event><StartEvent Trigger="None" /></Event>', 80, 85, 30, 30, '-1638505')}
        ${ativ('21111111-0000-0000-0000-000000000002', 'Conferir\rpedido', '<Implementation><Task /></Implementation>', 160, 70, 90, 60, '-1249281')}
        ${ativ('21111111-0000-0000-0000-000000000003', 'Tem estoque?', '<Route GatewayType="Exclusive" />', 300, 80, 40, 40)}
        ${ativ('21111111-0000-0000-0000-000000000004', 'Separar', '<Implementation><Task /></Implementation>', 400, 70, 90, 60)}
        ${ativ('21111111-0000-0000-0000-000000000005', 'Fim', '<Event><EndEvent Result="None" /></Event>', 560, 85, 30, 30)}
      </Activities>
      <Transitions>
        ${trans('31111111-0000-0000-0000-000000000001', '21111111-0000-0000-0000-000000000001', '21111111-0000-0000-0000-000000000002', [[110, 100], [160, 100]])}
        ${trans('31111111-0000-0000-0000-000000000002', '21111111-0000-0000-0000-000000000002', '21111111-0000-0000-0000-000000000003', [[250, 100], [300, 100]])}
        ${trans('31111111-0000-0000-0000-000000000003', '21111111-0000-0000-0000-000000000003', '21111111-0000-0000-0000-000000000004', [[340, 100], [400, 100]], 'Sim', [350, 80])}
        ${trans('31111111-0000-0000-0000-000000000004', '21111111-0000-0000-0000-000000000004', '21111111-0000-0000-0000-000000000005', [[490, 100], [560, 100]])}
        ${trans('31111111-0000-0000-0000-000000000005', '21111111-0000-0000-0000-000000000003', 'null', [[320, 120], [320, 170]], 'Não')}
      </Transitions>
    </WorkflowProcess>
  </WorkflowProcesses>
</Package>`;
}
/** Onde ficou a célula de um elemento, em coordenadas da página (soma as dos pais). */
function posicao(xml, rotulo) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const porId = new Map();
  for (const c of [...doc.getElementsByTagName('mxCell')]) porId.set(c.getAttribute('id') || c.parentNode.getAttribute('id'), c);
  const obj = [...doc.getElementsByTagName('object')].find((o) => o.getAttribute('label').replace(/<br>/g, ' ') === rotulo);
  if (!obj) return null;
  let x = 0, y = 0, c = obj.getElementsByTagName('mxCell')[0];
  while (c) { const g = c.getElementsByTagName('mxGeometry')[0]; if (g) { x += Number(g.getAttribute('x')) || 0; y += Number(g.getAttribute('y')) || 0; } c = porId.get(c.getAttribute('parent')); }
  return { x, y };
}
const checarBpm = (rotulo) => (r) => {
  confere(`${rotulo}: nome do desenho`, r.nome === 'Atender pedido', r.nome);
  confere(`${rotulo}: 9 formas (2 pools, raia, 5 elementos e o texto) e 7 setas (4 ligadas, 1 mensagem ligada pelo traçado e 2 soltas)`, r.formas === 9 && r.setas === 7, `${r.formas} formas, ${r.setas} setas`);
  confere(`${rotulo}: aviso da seta sem destino`, r.avisos.some((a) => /não tem destino/.test(a)), r.avisos.join(' | '));
  confere(`${rotulo}: mensagem sem destino no arquivo liga no pool em que o traçado encosta`, /bpmnType="MessageFlow"/.test(r.xml) && r.avisos.some((a) => /^Uma mensagem está com uma ponta no ar/.test(a)), r.avisos.join(' | '));
  confere(`${rotulo}: sem o pool escondido`, !/Processo principal/.test(r.xml));
  confere(`${rotulo}: cor do Bizagi`, /fillColor=#ECEFFF/i.test(r.xml), (r.xml.match(/fillColor=#\w+/g) || []).join(','));
  const t = posicao(r.xml, 'Conferir pedido');
  confere(`${rotulo}: tarefa medida pela página`, !!t && t.x === 160 && t.y === 70, JSON.stringify(t));
  const raia = posicao(r.xml, 'Vendas');
  confere(`${rotulo}: raia medida pelo canto do pool`, !!raia && raia.x === 80 && raia.y === 40, JSON.stringify(raia));
  confere(`${rotulo}: cabeçalho do pool vai até a raia`, /startSize=50/.test(r.xml));
  confere(`${rotulo}: texto formatado entra como texto`, r.xml.includes('label="Nível 1 &amp;amp; resumo"'), (r.xml.match(/label="N[^"]*"/) || [''])[0]);
};
const diag = zipSync({ 'Diagram.xml': strToU8(xpdl({ antigo: false })) });
await converte('atual.bpm', zipSync({ '11111111-0000-0000-0000-000000000001.diag': diag, 'ModelInfo.xml': strToU8('<BizAgiModelInfo />') }), checarBpm('Bizagi atual (.diag)'));
await converte('antigo.bpm', zipSync({ '11111111-0000-0000-0000-000000000001.xml': strToU8(xpdl({ antigo: true })), 'Preferences.bpp': strToU8('x') }), checarBpm('Bizagi antigo (.xml)'));
await converte('dois-diagramas.bpm', zipSync({ 'a.diag': diag, 'b.diag': diag }), (r) => {
  confere('Dois diagramas: duas páginas com ids diferentes', r.paginas === 2 && /<diagram id="d1-page-1"/.test(r.xml) && /<diagram id="d2-page-1"/.test(r.xml));
});
await recusa('sem-diagrama.bpm', zipSync({ 'leia.txt': strToU8('nada') }), /Não encontrei diagramas do Bizagi/);
await recusa('diag-corrompido.bpm', zipSync({ 'a.diag': strToU8('isto não é um zip') }), /corrompido/);


// ---- Visio (.vsdx, .vsd, .vdx): o desenho é do draw.io; aqui se testa o reconhecimento, a conferência e a conversão do .vdx ----
const { tipoVisio, prepararVisio, vdxParaVsdx } = await import('../lib/importar/visio.mjs');
const { unzipSync, strFromU8 } = await import('fflate');
const VDX = `<?xml version="1.0" encoding="utf-8"?>
<VisioDocument xmlns="http://schemas.microsoft.com/visio/2003/core" xmlns:vx="http://schemas.microsoft.com/visio/2006/extension">
<Colors><ColorEntry IX="3" RGB="#00FF00"/></Colors><FaceNames><FaceName ID="1" Name="Arial"/></FaceNames>
<StyleSheets><StyleSheet ID="0" NameU="No Style"><Line><LineWeight>0.01</LineWeight></Line></StyleSheet></StyleSheets>
<Pages><Page ID="0" Name="Página-1"><PageSheet><PageProps><PageWidth>8.5</PageWidth><PageHeight>11</PageHeight></PageProps></PageSheet>
<Shapes><Shape ID="1" Type="Shape" LineStyle="0"><XForm><PinX>2</PinX><PinY>3</PinY><Width>2</Width><Height>1</Height><LocPinX F="Width*0.5">1</LocPinX><LocPinY F="Height*0.5">0.5</LocPinY><Angle>0</Angle></XForm>
<Fill><FillForegnd>3</FillForegnd></Fill><Char IX="0"><Font>1</Font><Color>0</Color></Char>
<Geom IX="0"><MoveTo IX="1"><X>0</X><Y>0</Y></MoveTo><LineTo IX="2"><X F="Width">2</X><Y>0</Y></LineTo><LineTo IX="3"><X>2</X><Y>1</Y></LineTo><LineTo IX="4"><X>0</X><Y F="Inh">1</Y></LineTo></Geom>
<Text>Aprovar &amp; seguir</Text></Shape></Shapes></Page></Pages></VisioDocument>`;
const enc = (s) => new TextEncoder().encode(s);
confere('Visio: reconhece o .vdx', tipoVisio(enc(VDX)) === 'vdx');
confere('Visio: reconhece o .vdx sem namespace (Lucidchart)', tipoVisio(enc('<?xml version="1.0"?><VisioDocument><Pages/></VisioDocument>')) === 'vdx');
confere('Visio: BPMN não é Visio', tipoVisio(enc('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"/>')) === null);
const cfb = (extra) => { const b = new Uint8Array(600); b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); if (extra) b.set([...'VisioDocument'].flatMap((c) => [c.charCodeAt(0), 0]), 100); return b; };
confere('Visio: reconhece o .vsd (arquivo composto com o fluxo VisioDocument)', tipoVisio(cfb(true)) === 'vsd');
confere('Visio: arquivo composto que não é do Visio (Word, Excel) não passa', tipoVisio(cfb(false)) === 'cfb');
confere('Visio: ZIP com visio/document.xml é .vsdx; ZIP do Bizagi não', tipoVisio(new Uint8Array(4), ['visio/document.xml', '[Content_Types].xml']) === 'vsdx' && tipoVisio(new Uint8Array(4), ['a.diag']) === null);
// A conversão do .vdx: pacote .vsdx com as cores e fontes já resolvidas, o texto e a geometria.
const v = vdxParaVsdx(VDX);
const pecas = unzipSync(v.vsdx);
const pag = strFromU8(pecas['visio/pages/page1.xml']);
confere('Visio .vdx→.vsdx: pacote completo', ['[Content_Types].xml', '_rels/.rels', 'visio/document.xml', 'visio/pages/pages.xml', 'visio/pages/page1.xml', 'visio/pages/_rels/pages.xml.rels', 'visio/_rels/document.xml.rels'].every((n) => n in pecas), Object.keys(pecas).join(','));
confere('Visio .vdx→.vsdx: células, cor e fonte pelo nome, texto e geometria', /N='PinX' V='2'/.test(pag) && /N='FillForegnd' V='#00FF00'/.test(pag) && /N='Font' V='Arial'/.test(pag) && /<Text>Aprovar &amp; seguir<\/Text>/.test(pag) && /<Section N='Geometry' IX='0'>.*<Row T='MoveTo' IX='1'>/.test(pag), pag.slice(0, 600));
confere('Visio .vdx→.vsdx: célula herdada leva o valor já calculado', /N='Y' V='1'/.test(pag) && !/F='Inh'/.test(pag));
confere('Visio .vdx→.vsdx: página no pages.xml', /<Page ID='0' NameU='|<Page ID='0' Name='Página-1'/.test(strFromU8(pecas['visio/pages/pages.xml'])));
let dado;
const preparado = prepararVisio(enc(VDX), 'vdx', (b) => strFromU8(b), LIMITES);
confere('Visio: o .vdx sai como endereço data: de Visio, com a origem e o aviso de conversão', preparado.dados.startsWith('data:application/vnd.visio;base64,') && /Visio em XML/.test(preparado.origem) && preparado.avisos.length === 1);
const fake = async (dados) => { dado = dados; return `<mxfile><diagram id="p1" name="Página-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" vertex="1" parent="1"/><mxCell id="3" edge="1" parent="1"/></root></mxGraphModel></diagram></mxfile>`; };
const r1 = await importar(enc(VDX), 'x.vdx', { desenharVisio: fake });
confere('Visio: importar() devolve origem, ferramenta, formas e setas do draw.io', r1.ferramenta === 'visio' && /Visio em XML/.test(r1.origem) && r1.formas === 1 && r1.setas === 1 && r1.paginas === 1 && !!dado, JSON.stringify([r1.origem, r1.formas, r1.setas]));
const vsdxMin = zipSync({ 'visio/document.xml': enc('<x/>'), 'visio/pages/page1.xml': enc('<x/>'), '[Content_Types].xml': enc('<x/>') });
const r2 = await importar(vsdxMin, 'x.vsdx', { desenharVisio: fake });
confere('Visio: .vsdx segue direto, sem aviso de conversão', r2.origem === 'Microsoft Visio (.vsdx)' && r2.avisos.length === 0);
await recusa('estencil.vsdx', zipSync({ 'visio/document.xml': enc('<x/>'), '[Content_Types].xml': enc('<x/>') }), /não tem páginas de desenho/);
await recusa('cortado.vsdx', enc('PK\x03\x04 isto foi cortado'), /Visio está corrompido|corrompido/);
await recusa('lixo.vsd', enc('qualquer coisa que não é Visio'), /Visio está corrompido ou incompleto/);
await recusa('word.doc', cfb(false), /Microsoft Office, mas não é um desenho do Visio/);
await recusa('x.vdx sem editor', enc(VDX), /precisa do editor de desenho/);
await recusa('vdx-quebrado.vdx', enc('<VisioDocument><Pages></VisioDocument>'), /Visio/);
const vazio = async () => '<mxfile><diagram id="p" name="a"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';
{ let msg = ''; try { await importar(vsdxMin, 'v.vsdx', { desenharVisio: vazio }); } catch (e) { msg = e.message; } confere('Visio: desenho vazio é recusado', /não tem formas para importar/.test(msg), msg); }
// O draw.io pode devolver as páginas compactadas (deflate + base64): a conta abre antes de contar.
const { deflateSync, strToU8: u8 } = await import('fflate');
const gz = Buffer.from(deflateSync(u8(encodeURIComponent('<mxGraphModel><root><mxCell id="0"/><mxCell id="2" vertex="1" parent="1"/></root></mxGraphModel>')), { level: 6 })).toString('base64');
const compactado = async () => `<mxfile><diagram id="p" name="a">${gz}</diagram></mxfile>`;
{ const r = await importar(vsdxMin, 'c.vsdx', { desenharVisio: compactado }).catch((e) => ({ erro: e.message })); confere('Visio: página compactada é contada', r.formas === 1, r.erro ?? r.formas); }
// BPMN desenhado no Visio (formas BPMN do Visio): vira BPMN de verdade, com pool, raias e setas ligadas (decisão 226).
const mestre = (id, nome) => `<Master ID="${id}" NameU="${nome}" Name="${nome}"><Shapes><Shape ID="1" Type="Shape"><XForm><Width>1</Width><Height>0.75</Height></XForm></Shape></Shapes></Master>`;
const caixaV = (id, m, x, y, w, h, txt, extra = '') => `<Shape ID="${id}" Type="Shape" Master="${m}"><XForm><PinX>${x}</PinX><PinY>${y}</PinY><Width>${w}</Width><Height>${h}</Height><LocPinX>${w / 2}</LocPinX><LocPinY>${h / 2}</LocPinY><Angle>0</Angle></XForm>${extra}${txt ? `<Text>${txt}</Text>` : ''}</Shape>`;
const linhaV = (id, x1, y1, x2, y2, txt = '') => `<Shape ID="${id}" Type="Shape" Master="9"><XForm><PinX>${(x1 + x2) / 2}</PinX><PinY>${(y1 + y2) / 2}</PinY><Width>${Math.abs(x2 - x1) || 0.01}</Width><Height>0.01</Height><LocPinX>${Math.abs(x2 - x1) / 2}</LocPinX><LocPinY>0</LocPinY><Angle>0</Angle></XForm><XForm1D><BeginX>${x1}</BeginX><BeginY>${y1}</BeginY><EndX>${x2}</EndX><EndY>${y2}</EndY></XForm1D>${txt ? `<Text>${txt}</Text>` : ''}</Shape>`;
const VDX_BPMN = `<?xml version="1.0" encoding="utf-8"?>
<VisioDocument xmlns="http://schemas.microsoft.com/visio/2003/core"><Masters>${mestre(1, 'CFF Container')}${mestre(2, 'Pool / Lane')}${mestre(3, 'Start Timer Event')}${mestre(4, 'Task')}${mestre(5, 'Gateway')}${mestre(6, 'End Event')}${mestre(7, 'Parallel Gateway')}${mestre(9, 'Sequence Flow')}</Masters>
<Pages><Page ID="0" Name="Controle"><PageSheet><PageProps><PageWidth>11</PageWidth><PageHeight>8.5</PageHeight></PageProps></PageSheet><Shapes>
${caixaV(1, 1, 5.5, 5, 10, 4, '', `<Shapes><Shape ID="2" Type="Shape"><XForm><PinX>0.15</PinX><PinY>2</PinY><Width>0.3</Width><Height>4</Height><LocPinX>0.15</LocPinX><LocPinY>2</LocPinY></XForm><Text>Controle de exames</Text></Shape></Shapes>`)}
${caixaV(10, 2, 5.65, 6, 9.7, 2, 'Colaborador')}${caixaV(11, 2, 5.65, 4, 9.7, 2, 'Assistente de DP')}
${caixaV(20, 3, 1.5, 4, 0.3, 0.3, 'Semanalmente')}${caixaV(21, 4, 3, 4, 1, 0.75, 'Levantar ASOs')}${caixaV(22, 5, 4.5, 4, 0.5, 0.5, 'É obra?')}
${caixaV(23, 4, 6, 6, 1, 0.75, 'Realizar exame')}${caixaV(24, 6, 8, 4, 0.3, 0.3, 'Fim')}${caixaV(25, 7, 7, 4, 0.5, 0.5, '')}
${linhaV(30, 1.65, 4, 2.5, 4)}${linhaV(31, 3.5, 4, 4.25, 4)}${linhaV(32, 4.5, 4.25, 5.5, 6, 'S')}${linhaV(33, 4.75, 4, 6.75, 4, 'N')}${linhaV(34, 6.5, 6, 7, 4.25)}${linhaV(35, 7.25, 4, 7.85, 4)}
${linhaV(36, 9, 3, 9.5, 3)}
</Shapes><Connects>${[[30, 20, 21], [31, 21, 22], [32, 22, 23], [33, 22, 25], [34, 23, 25], [35, 25, 24]].map(([l, a, b]) => `<Connect FromSheet="${l}" FromCell="BeginX" ToSheet="${a}"/><Connect FromSheet="${l}" FromCell="EndX" ToSheet="${b}"/>`).join('')}</Connects></Page></Pages></VisioDocument>`;
let chamouDrawio = 0;
const drawioFalso = async (dados) => { chamouDrawio++; return fake(dados); };
{
  const r = await importar(enc(VDX_BPMN), 'bpmn-no-visio.vdx', { desenharVisio: drawioFalso });
  confere('Visio BPMN: entra como BPMN, sem passar pelo draw.io', r.modoVisio === 'bpmn' && r.visioBpmn === true && chamouDrawio === 0 && valido(r.xml), `${r.modoVisio} ${chamouDrawio}`);
  confere('Visio BPMN: pool, 2 raias e 6 elementos (8 formas) e 6 setas ligadas', r.formas === 9 && r.setas === 7, `${r.formas} formas, ${r.setas} setas`);
  confere('Visio BPMN: a linha sem ponta ligada entra solta e é avisada', r.avisos.some((a) => /não está ligada a duas formas/.test(a)), r.avisos.join(' | '));
  confere('Visio BPMN: nome do pool vem da forma de dentro do contêiner; nomes das raias', /Controle de exames/.test(r.xml) && /Colaborador/.test(r.xml) && /Assistente de DP/.test(r.xml));
  confere('Visio BPMN: tipos BPMN (evento de tempo, tarefa, decisão, paralela, fim)', /bpmnType="Timer"|symbol=timer|outline=standard;symbol=timer/.test(r.xml) && /shape=mxgraph\.bpmn\.gateway2/.test(r.xml) && /gwType=parallel/.test(r.xml) && /outline=end/.test(r.xml), (r.xml.match(/symbol=\w+|gwType=\w+|outline=\w+/g) || []).join(','));
  confere('Visio BPMN: rótulos das setas (S e N)', /value="S"|label="S"/.test(r.xml) && /value="N"|label="N"/.test(r.xml));
  confere('Visio BPMN: a página leva o nome da página do Visio; o fluxograma não leva', /<diagram [^>]*name="Controle"/.test(r.xml) && r.nome === '');
  const t = posicao(r.xml, 'Levantar ASOs') ?? (() => { const m = /value="Levantar ASOs"[^>]*>\s*<mxGeometry x="([\d.]+)" y="([\d.]+)"/.exec(r.xml); return m && { x: +m[1], y: +m[2] }; })();
  confere('Visio BPMN: posição medida em pixels a partir do canto de cima da página', !!t, JSON.stringify(t));
  const a = await importar(enc(VDX_BPMN), 'bpmn-no-visio.vdx', { desenharVisio: drawioFalso, visio: 'aparencia' });
  confere('Visio BPMN: a pessoa pode pedir a aparência do Visio (vai para o draw.io)', a.modoVisio === 'aparencia' && a.visioBpmn === true && chamouDrawio === 1);
  const so = await importar(enc(VDX), 'fluxograma.vdx', { desenharVisio: drawioFalso });
  confere('Visio sem formas BPMN segue com a aparência do Visio, sem escolha', so.modoVisio === 'aparencia' && so.visioBpmn === false);
  const ev = VDX.replace('<Pages>', `<Masters>${mestre(8, 'Event')}${mestre(12, 'Decision')}</Masters><Pages>`);
  const so2 = await importar(enc(ev), 'dfd.vdx', { desenharVisio: drawioFalso });
  confere('Visio: "Event" de fluxograma comum não é BPMN', so2.visioBpmn === false);
  // Arquivo gravado em UTF-16 (o Visio e outras ferramentas podem gravar assim): é reconhecido do mesmo jeito.
  const utf16 = (texto) => { const u = new Uint8Array(2 + texto.length * 2); u[0] = 0xff; u[1] = 0xfe; for (let i = 0; i < texto.length; i++) { const c = texto.charCodeAt(i); u[2 + i * 2] = c & 255; u[3 + i * 2] = c >> 8; } return u; };
  const u16 = await importar(utf16(VDX_BPMN.replace('encoding="utf-8"', 'encoding="utf-16"')), 'utf16.vdx', { desenharVisio: drawioFalso }).catch((e) => ({ erro: e.message }));
  confere('Visio em UTF-16 é reconhecido e convertido', u16.modoVisio === 'bpmn' && /Levantar ASOs/.test(u16.xml ?? ''), u16.erro ?? u16.modoVisio);
  // Fluxograma comum do Visio com formas "Subprocess" (o estêncil básico tem uma): a maioria das formas não é BPMN.
  const pagina = (nome, formas) => `<Page ID="${nome.length}" Name="${nome}"><PageSheet><PageProps><PageWidth>11</PageWidth><PageHeight>8.5</PageHeight></PageProps></PageSheet><Shapes>${formas}</Shapes></Page>`;
  const comum = `${caixaV(1, 12, 1, 4, 1, 0.75, 'Início')}${caixaV(2, 10, 2.5, 4, 1, 0.75, 'Receber pedido')}${caixaV(3, 11, 4, 4, 1, 0.75, 'Tem estoque?')}${caixaV(4, 13, 5.5, 4, 1, 0.75, 'Separar')}${caixaV(5, 13, 7, 4, 1, 0.75, 'Faturar')}${caixaV(6, 10, 8.5, 4, 1, 0.75, 'Enviar')}${caixaV(7, 12, 10, 4, 1, 0.75, 'Fim')}${linhaV(20, 1.5, 4, 2, 4)}${linhaV(21, 3, 4, 3.5, 4)}`;
  const mestresComuns = `${mestre(10, 'Process')}${mestre(11, 'Decision')}${mestre(12, 'Start/End')}${mestre(13, 'Subprocess')}${mestre(9, 'Dynamic connector')}`;
  const fluxoComum = `<?xml version="1.0" encoding="utf-8"?><VisioDocument xmlns="http://schemas.microsoft.com/visio/2003/core"><Masters>${mestresComuns}</Masters><Pages>${pagina('Pedido', comum)}</Pages></VisioDocument>`;
  const fc = await importar(enc(fluxoComum), 'fluxograma-comum.vdx', { desenharVisio: drawioFalso });
  confere('Visio: fluxograma comum com "Subprocess" não é tratado como BPMN', fc.visioBpmn === false && fc.modoVisio === 'aparencia', `${fc.visioBpmn} ${fc.modoVisio}`);
  // Arquivo misto: a página BPMN entra como BPMN; a página de fluxograma comum fica de fora, com o aviso.
  const misto = VDX_BPMN.replace('</Masters>', `${mestre(10, 'Process')}${mestre(11, 'Decision')}${mestre(12, 'Start/End')}${mestre(13, 'Subprocess')}</Masters>`).replace('</Pages>', `${pagina('Pedido', comum)}</Pages>`);
  const mi = await importar(enc(misto), 'misto.vdx', { desenharVisio: drawioFalso });
  confere('Visio misto: a página BPMN entra e a de fluxograma comum fica de fora, com aviso', mi.modoVisio === 'bpmn' && mi.paginas === 1 && mi.avisos.some((x) => /Pedido.*ficou de fora/.test(x)), `${mi.modoVisio} ${mi.paginas} ${mi.avisos.join(' | ')}`);
  // BPMN com algumas formas de fora do BPMN (legenda, carimbo): continua BPMN.
  const comLegenda = VDX_BPMN.replace('</Masters>', `${mestre(10, 'Process')}</Masters>`).replace('</Shapes><Connects>', `${caixaV(90, 10, 9.5, 8, 1, 0.5, 'Legenda')}</Shapes><Connects>`);
  const cl = await importar(enc(comLegenda), 'com-legenda.vdx', { desenharVisio: drawioFalso });
  confere('Visio BPMN com uma forma de fora do BPMN continua BPMN', cl.modoVisio === 'bpmn' && cl.avisos.some((x) => /não é BPMN entrou só com o texto/.test(x)), `${cl.modoVisio} ${cl.avisos.join(' | ')}`);
}

// O que já funcionava: a origem do Bizagi e do BPMN.
await converte('origem.bpm', zipSync({ 'a.diag': diag }), (r) => confere('Origem do Bizagi aparece', r.origem === 'Bizagi Modeler (.bpm)' && r.ferramenta === 'bizagi', r.origem));

console.log(falhas ? `\n${falhas} de ${feitos} verificações falharam.` : `✓ ${feitos} verificações do importador passaram.`);
process.exit(falhas ? 1 : 0);
