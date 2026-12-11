import 'server-only';
import { textoPuro } from '@/lib/pop/texto-rico';
import * as conexoes from './conexoes';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';

// O que a IA do fluxograma recebe sobre o processo, além do texto ou das conversas (decisão 163): o nome, a área, a
// descrição cadastrada e o Mapa de conexões (os processos anteriores e posteriores viram links no desenho).

const MAX_DESCRICAO = 6000;

/** O bloco <processo> que acompanha o pedido de fluxograma. */
export async function contextoDoProcesso(processoId: string) {
  const [{ data, error }, mapa] = await Promise.all([
    supabase().from('processos').select('nome, descricao, area:areas(nome, organizacao:organizacoes(nome))').eq('tenant_id', TENANT_PADRAO).eq('id', processoId).maybeSingle(),
    conexoes.doProcesso(processoId),
  ]);
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Processo não encontrado');
  const area = data.area as unknown as { nome: string; organizacao: { nome: string } | null } | null;
  const descricao = textoPuro((data.descricao as string | null) ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRICAO);
  const nomes = (l: { nome: string; area: { nome: string } | null }[]) => l.map((x) => `${x.nome}${x.area?.nome ? ` (área ${x.area.nome})` : ''}`).join('; ');
  const lado = (rotulo: string, l: conexoes.ProcessoVinculado[], sem: boolean) =>
    l.length ? `- Processos ${rotulo}: ${nomes(l)}` : sem ? `- Não possui processo ${rotulo.replace(/es$/, '')}.` : '';
  const linhasDoMapa = mapa ? [lado('anteriores', mapa.anteriores, mapa.sem_anterior), lado('posteriores', mapa.posteriores, mapa.sem_posterior)].filter(Boolean) : [];
  return [
    '<processo>',
    `Nome do processo: ${data.nome}`,
    area && `Área: ${area.nome}${area.organizacao ? ` (${area.organizacao.nome})` : ''}`,
    descricao && `Descrição cadastrada no processo (contexto, não é a fonte das etapas):\n${descricao}`,
    linhasDoMapa.length > 0 && `Mapa de conexões (cadastrado na plataforma):\n${linhasDoMapa.join('\n')}`,
    '</processo>',
  ].filter(Boolean).join('\n');
}
