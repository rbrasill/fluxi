import { limparMarcasDeSom, type Complemento, type Turno } from './topicos';

// A conversa com a Maia em Markdown estruturado (decisão 171), para baixar: o cabeçalho com os dados da entrevista
// e as falas na ordem, com o tempo de cada uma. Os "aham" da Maia (apoio) ficam de fora; a volta para fechar os
// pontos em aberto e as pausas aparecem como divisões.

export type DadosDoMarkdown = {
  tema: string;
  finalidade: 'processo' | 'regras';
  processo: { nome: string; area: { nome: string; organizacao?: { nome: string } | null } | null } | null;
  entrevistado: string | null;
  /** Como a pessoa aparece nas falas ("Sara"). */
  nomePessoa: string;
  data: string | null;
  duracao_s?: number;
  turnos: Turno[];
  complemento: Complemento | null;
  /** Onde cada sessão de voz começa na linha do tempo (para marcar as pausas). */
  bases_ms?: number[];
};

const tempo = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
  const dois = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${dois(m)}:${dois(seg)}` : `${dois(m)}:${dois(seg)}`;
};
const dataLonga = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}, às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}`;
};
/** Texto corrido numa linha, sem quebrar a marcação. */
const linha = (s: string) => limparMarcasDeSom(s).replace(/\s+/g, ' ').trim();

export function conversaEmMarkdown(d: DadosDoMarkdown) {
  const falas = d.turnos.filter((t) => !t.apoio && linha(t.texto));
  const daMaia = falas.filter((t) => t.quem === 'ia').length;
  const out: string[] = [`# Conversa com a Maia: ${linha(d.tema) || 'processo'}`, ''];
  const area = d.processo?.area ? [d.processo.area.nome, d.processo.area.organizacao?.nome].filter(Boolean).join(' · ') : '';
  out.push(
    `- **Tipo:** ${d.finalidade === 'regras' ? 'Regras de negócio' : 'Mapeamento do processo'}`,
    ...(d.processo ? [`- **Processo:** ${d.processo.nome}`] : []),
    ...(area ? [`- **Área:** ${area}`] : []),
    ...(d.entrevistado ? [`- **Pessoa entrevistada:** ${d.entrevistado}`] : []),
    ...(d.data ? [`- **Data:** ${dataLonga(d.data)}`] : []),
    ...(d.duracao_s ? [`- **Duração:** ${Math.max(1, Math.round(d.duracao_s / 60))} min`] : []),
    `- **Falas:** ${falas.length} (Maia: ${daMaia} · ${d.nomePessoa}: ${falas.length - daMaia})`,
    '', '## Conversa', '',
  );
  const bases = d.bases_ms ?? [];
  let sessao = 0;
  d.turnos.forEach((t, i) => {
    // A fala abre uma nova sessão de voz? (a conversa foi pausada e retomada)
    let retomou = false;
    if (t.inicio_ms !== undefined) while (sessao + 1 < bases.length && t.inicio_ms >= bases[sessao + 1]) { sessao++; retomou = true; }
    if (d.complemento && i === d.complemento.a_partir_do_turno && i > 0) {
      const n = d.complemento.pendencias.length;
      out.push('---', '', `## Continuação: ${n === 1 ? 'um ponto que ficou' : `${n} pontos que ficaram`} em aberto (${new Date(d.complemento.escolhidas_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })})`, '',
        ...d.complemento.pendencias.map((p, k) => `${k + 1}. ${linha(p)}`), '');
    } else if (retomou && i > 0) {
      out.push('*— A conversa foi pausada e retomada —*', '');
    }
    if (t.apoio) return;
    const texto = linha(t.texto);
    if (!texto) return;
    const quem = t.quem === 'ia' ? 'Maia' : d.nomePessoa;
    const quando = t.inicio_ms !== undefined ? `[${tempo(t.inicio_ms)}] ` : '';
    out.push(`**${quando}${quem}:**${t.sobreposta ? ' _(por cima da Maia)_' : ''} ${texto}`, '');
  });
  out.push('---', '', `_Exportado do INCFlow em ${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}._`, '');
  return out.join('\n');
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'conversa';

/** Baixa a conversa como arquivo .md. */
export function baixarConversaEmMarkdown(d: DadosDoMarkdown) {
  const blob = new Blob([conversaEmMarkdown(d)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dia = d.data ? new Date(d.data).toISOString().slice(0, 10) : '';
  a.href = url;
  a.download = `conversa-${slug(d.tema)}${d.entrevistado ? `-${slug(d.entrevistado.split(/\s+/)[0])}` : ''}${dia ? `-${dia}` : ''}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
