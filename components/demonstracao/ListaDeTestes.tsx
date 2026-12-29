'use client';
import Link from 'next/link';
import { ROTULO_DA_SITUACAO, chaveDaAtividade, relogio, type TesteNaLista } from '@/lib/demonstracao/tipos';

// A lista dos testes é a comparação: agrupada por atividade, com uma linha por teste, o que o app contou e o que foi anotado.

const ROTULO_DA_COMPARACAO = { melhor: 'Melhor', igual: 'Igual', pior: 'Pior' } as const;
const dia = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dolar = (n: number) => `US$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Os testes de cada atividade, juntos mesmo quando o nome foi digitado de jeitos parecidos. */
export function porAtividade(testes: TesteNaLista[]) {
  const grupos = new Map<string, { atividade: string; testes: TesteNaLista[] }>();
  for (const t of testes) {
    const chave = chaveDaAtividade(t.atividade);
    if (!grupos.has(chave)) grupos.set(chave, { atividade: t.atividade, testes: [] });
    grupos.get(chave)!.testes.push(t);
  }
  return [...grupos.values()];
}

export function ListaDeTestes({ testes }: { testes: TesteNaLista[] }) {
  if (!testes.length) return <p className="notice">Nenhum teste feito.</p>;
  return (
    <div className="demo-grupos">
      {porAtividade(testes).map((g) => (
        <section key={chaveDaAtividade(g.atividade)} className="cartao">
          <h2>{g.atividade}</h2>
          <table className="demo-tabela">
            <thead>
              <tr><th>Teste</th><th>Situação</th><th>Duração</th><th>Câmera</th><th>Fotos</th><th>Passos com foto</th><th>Da imagem</th><th>Custo</th><th>Anotado</th></tr>
            </thead>
            <tbody>
              {g.testes.map((t) => {
                const r = t.resumo, a = t.anotacoes, comCamera = t.modo === 'com_camera';
                const anotado = a ? [a.pessoa && `Pessoa ${a.pessoa}`, a.pontos_da_lista !== null && `${a.pontos_da_lista} pontos`, a.minutos_para_publicar !== null && `${a.minutos_para_publicar} min para publicar`, a.comparacao && ROTULO_DA_COMPARACAO[a.comparacao]].filter(Boolean).join(' · ') : '';
                return (
                  <tr key={t.id}>
                    <td data-rotulo="Teste"><Link href={`/app/laboratorio/demonstracao/${t.id}`}>{comCamera ? 'Com câmera' : 'Sem câmera'} · {t.aparelho === 'Outro' ? 'Computador' : t.aparelho}</Link><span className="notice"> {dia(t.criado_em)}</span></td>
                    <td data-rotulo="Situação">{ROTULO_DA_SITUACAO[t.situacao]}</td>
                    <td data-rotulo="Duração">{relogio(r.duracao_s)}{r.quedas > 0 && ` · ${r.quedas} ${r.quedas === 1 ? 'queda' : 'quedas'}`}</td>
                    <td data-rotulo="Câmera">{comCamera ? relogio(r.camera_s) : 'Sem câmera'}</td>
                    <td data-rotulo="Fotos">{comCamera ? `${r.fotos_aprovadas} de ${r.fotos_tiradas}` : 'Sem fotos'}</td>
                    <td data-rotulo="Passos com foto">{r.passos ? `${r.passos_com_foto} de ${r.passos}` : 'Sem rascunho'}</td>
                    <td data-rotulo="Da imagem">{r.surgiram_da_imagem}</td>
                    <td data-rotulo="Custo">{dolar(r.custo_total_usd)}</td>
                    <td data-rotulo="Anotado">{anotado || 'Nada anotado'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
