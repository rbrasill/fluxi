'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Trilha } from '@/components/Trilha';
import { Icone } from '@/components/Icone';
import { ConversaEmLigacao } from '@/components/entrevista/ConversaEmLigacao';
import { souEu, useEu } from '@/lib/auth/eu';
import { useAcompanharEntrevista } from '@/lib/entrevista/acompanhar';
import { Consultas, CustosDaEntrevista, DetalhesMetricas, Diagnostico, IndicadoresDaConversa } from '@/components/entrevista/Metricas';
import { cotacaoEmReais, diaDoCusto } from '@/lib/dinheiro';
import { obterCotacaoDoDia } from '@/lib/maia';
import { ROTULO_STATUS } from '@/lib/entrevista/topicos';
import { obterEntrevista, type Entrevista } from '@/lib/entrevistas';

// Uma entrevista no Painel da Maia (decisão 52, layout da decisão 264): os custos em reais, pela cotação do dólar
// no dia da entrevista, os indicadores da conversa, as consultas e o diagnóstico da sessão de voz. A conversa e o resultado ficam na tela da entrevista. Enquanto a pessoa está na ligação, a página
// fica fechada (as consultas e os erros guardam trechos da conversa) e abre sozinha quando a ligação termina (decisão 69).
// Arquivar e excluir são só dentro da entrevista (decisão 72): daqui, o botão "Abrir a entrevista" leva até lá.

const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function MaiaEntrevistaPage() {
  const { id } = useParams<{ id: string }>();
  const [e, setE] = useState<Entrevista | null | undefined>(undefined);
  const eu = useEu();
  useEffect(() => { obterEntrevista(id).then(setE).catch(() => setE(null)); }, [id]);
  // A cotação do dia da entrevista: sem ela (a API fora do ar e nada guardado), os valores ficam em dólar.
  const [cotacao, setCotacao] = useState<{ dia: string; brl: number | null } | null>(null);
  const diaDaEntrevista = e ? diaDoCusto({ criado_em: e.criado_em, encerrado_em: e.encerrado_em, iniciada_em: e.iniciada_em }) : null;
  useEffect(() => {
    if (!diaDaEntrevista) return;
    let vivo = true;
    obterCotacaoDoDia(diaDaEntrevista).then((c) => { if (vivo) setCotacao({ dia: c.dia, brl: c.brl }); }).catch(() => { if (vivo) setCotacao({ dia: diaDaEntrevista, brl: null }); });
    return () => { vivo = false; };
  }, [diaDaEntrevista]);
  useAcompanharEntrevista(id, e, !!e && eu !== null && !souEu(eu, e.entrevistado_id), () => obterEntrevista(id).then(setE).catch(() => {}));

  if (e === undefined) return <div className="page"><p className="notice">Carregando…</p></div>;
  if (e === null) return <div className="page"><div className="empty"><h2>Entrevista não encontrada</h2><Link href="/app/maia" className="btn btn-primary">Voltar ao painel</Link></div></div>;

  if (e.conteudo_oculto) {
    return (
      <div className="page page-estreita">
        <div className="page-head">
          <div>
            <Trilha niveis={[{ tipo: 'painel', nome: 'Painel da Maia', href: '/app/maia' }, { tipo: 'entrevista', nome: e.tema || 'Entrevista' }]} />
            <h1>{e.tema || 'Entrevista'}</h1>
            <p className="page-meta">{e.entrevistado ? `Entrevistado: ${e.entrevistado} · ` : ''}{data(e.criado_em)} · Em andamento</p>
          </div>
        </div>
        <ConversaEmLigacao entrevistado={e.entrevistado} voltar={{ href: '/app/maia', rotulo: 'Voltar ao painel' }} />
      </div>
    );
  }

  const m = e.metricas ?? {};
  const situacao = `${e.status === 'em_andamento' ? (e.em_ligacao ? 'Em andamento' : 'Pausada') : ROTULO_STATUS[e.status]}${e.arquivado_em ? ' · arquivada' : ''}`;
  return (
    <div className="page page-estreita pm">
      <div className="page-head">
        <div>
          <Trilha niveis={[{ tipo: 'painel', nome: 'Painel da Maia', href: '/app/maia' }, { tipo: 'entrevista', nome: e.tema || 'Entrevista' }]} />
          <h1>{e.tema || 'Entrevista'}</h1>
          <p className="page-meta">{e.entrevistado ? `Entrevistado: ${e.entrevistado} · ` : ''}{data(e.criado_em)} · {situacao} · {e.turnos.length} {e.turnos.length === 1 ? 'fala' : 'falas'}</p>
        </div>
        <div className="actions">
          <Link href={`/app/entrevistas/${e.id}`} className="btn"><Icone nome="conversa" tamanho={16} />Abrir a entrevista</Link>
        </div>
      </div>

      <CustosDaEntrevista metricas={m} cotacao={cotacao?.brl ?? null} />
      <p className="pm-nota pm-nota-solta">
        <Icone nome="info" tamanho={15} />
        {cotacao === null ? 'Buscando a cotação do dólar…'
          : cotacao.brl ? <>Valores em reais, pela cotação do dólar em {new Date(`${cotacao.dia}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}, o dia da entrevista: {cotacaoEmReais(cotacao.brl)}. Os serviços cobram em dólar.</>
          : 'A cotação do dólar não está disponível agora, por isso os valores estão em dólar (US$).'}
      </p>

      <section className="pm-cartao" aria-labelledby="pm-conversa">
        <div className="pm-cartao-topo">
          <div>
            <h2 id="pm-conversa">Como foi a conversa</h2>
            <p>Os tempos de resposta, as falas e o apoio que a Maia recebeu.</p>
          </div>
        </div>
        <IndicadoresDaConversa metricas={m} />
        <div className="pm-detalhes"><DetalhesMetricas m={m} /></div>
      </section>

      {m.consultas?.length ? <div className="cartao"><Consultas lista={m.consultas} aberto cotacao={cotacao?.brl ?? null} /></div> : null}

      <Diagnostico m={m} sessoes={e.sessoes} />
    </div>
  );
}
