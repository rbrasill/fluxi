import 'server-only';
import { contemAlgum, ocultarDados } from '@/lib/pop/dados-de-acesso';
import type { ConteudoPop } from '@/lib/pop/schema';
import { atualizar } from './pops';
import { TENANT_PADRAO, supabase } from './supabase';

// Dados de acesso no POP (decisão 270): assim que a Maia acha login, senha ou outro dado de acesso, o servidor grava
// a troca por asteriscos no POP, antes de responder. Assim a troca vale mesmo se a pessoa fechar a janela, sair da
// página ou a tela não chegar a salvar. A tela também troca no que está aberto, para o salvamento automático dela não
// trazer o valor de volta.

/** Onde a Maia achou: o objetivo do POP ou um passo (etapa e passo contados a partir de 0). */
export type LocalNoPop = { campo: 'objetivo' } | { campo: 'passo'; etapa: number; passo: number };

/** Troca os valores no POP gravado. Devolve se gravou alguma troca. */
export async function protegerNoPop(popId: string, achados: { local: LocalNoPop; trechos: string[] }[], editorId: string | null): Promise<boolean> {
  const lista = achados.filter((a) => a.trechos.length);
  if (!lista.length) return false;
  const { data, error } = await supabase().from('pops').select('conteudo').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (error) throw error;
  if (!data?.conteudo) return false;
  const novo = ocultarNoConteudo(data.conteudo as ConteudoPop, lista);
  if (!novo) return false;
  await atualizar(popId, { conteudo: novo }, editorId);
  return true;
}

/**
 * Troca no conteúdo, sem gravar (separado para os testes). Primeiro no lugar apontado; se o valor não está mais lá
 * (o passo mudou de lugar enquanto a Maia lia), em qualquer passo ou no objetivo onde ele apareça. Devolve o conteúdo
 * novo, ou `null` se nada mudou.
 */
export function ocultarNoConteudo(conteudo: ConteudoPop, achados: { local: LocalNoPop; trechos: string[] }[]): ConteudoPop | null {
  const c: ConteudoPop = { ...conteudo, procedimentos: conteudo.procedimentos.map((p) => ({ ...p, passos: p.passos.map((s) => ({ ...s })) })) };
  let mudou = false;
  const trocar = (html: string, trechos: string[]) => {
    if (!contemAlgum(html, trechos)) return html;
    const novo = ocultarDados(html, trechos);
    if (novo !== html) mudou = true;
    return novo;
  };
  const sobra: string[] = [];
  for (const { local, trechos } of achados) {
    if (local.campo === 'objetivo') {
      if (contemAlgum(c.objetivo, trechos)) c.objetivo = trocar(c.objetivo, trechos);
      else sobra.push(...trechos);
      continue;
    }
    const passo = c.procedimentos[local.etapa]?.passos[local.passo];
    const aqui = passo ? trechos.filter((t) => contemAlgum(passo.texto, [t])) : [];
    if (passo && aqui.length) passo.texto = trocar(passo.texto, aqui);
    sobra.push(...trechos.filter((t) => !aqui.includes(t)));
  }
  if (sobra.length) {
    c.objetivo = trocar(c.objetivo, sobra);
    for (const p of c.procedimentos) for (const s of p.passos) s.texto = trocar(s.texto, sobra);
  }
  return mudou ? c : null;
}
