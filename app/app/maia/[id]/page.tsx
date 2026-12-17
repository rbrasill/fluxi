'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Trilha } from '@/components/Trilha';
import { Icone } from '@/components/Icone';
import { ConversaEmLigacao } from '@/components/entrevista/ConversaEmLigacao';
import { souEu, useEu } from '@/lib/auth/eu';
import { useAcompanharEntrevista } from '@/lib/entrevista/acompanhar';
import { ConsultasERecados, CustosDaEntrevista, DetalhesTecnicos, Diagnostico, IndicadoresDaConversa } from '@/components/entrevista/Metricas';
import { cotacaoEmReais } from '@/lib/dinheiro';
import { obterEntrevistaDoPainel, type EntrevistaPainel } from '@/lib/maia';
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
  // Os números do Painel da Maia para esta entrevista: a cotação do dia dela e o que ela produziu (decisões 264 e 266).
  // `undefined`: buscando; `null`: não veio (os valores ficam em dólar e o resultado, sem número).
  const [doPainel, setDoPainel] = useState<EntrevistaPainel | null | undefined>(undefined);
  const encerrada = e?.encerrado_em ?? null;
  useEffect(() => {
    let vivo = true;
    obterEntrevistaDoPainel(id).then((r) => { if (vivo) setDoPainel(r.entrevista); }).catch(() => { if (vivo) setDoPainel(null); });
    return () => { vivo = false; };
  }, [id, encerrada]);
  const cotacao = doPainel === undefined ? null : { dia: doPainel?.dia ?? '', brl: doPainel?.cotacao ?? null };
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

      <CustosDaEntrevista metricas={m} cotacao={cotacao?.brl ?? null} resultado={doPainel ? { finalidade: doPainel.finalidade, etapas: doPainel.etapas, pendencias: doPainel.pendencias, regras: doPainel.regras } : doPainel === null ? { finalidade: e.finalidade, etapas: 0, pendencias: 0, regras: { total: 0, confirmadas: 0, descartadas: 0, em_revisao: 0 } } : null} />
      <p className="pm-nota pm-nota-solta">
        <Icone nome="info" tamanho={15} />
        {cotacao === null ? 'Buscando a cotação do dólar…'
          : cotacao.brl ? <>Valores em reais, pela cotação oficial do dólar (PTAX do Banco Central) em {new Date(`${cotacao.dia}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}, o dia da entrevista: {cotacaoEmReais(cotacao.brl)}. Os serviços cobram em dólar.</>
          : 'A cotação do dólar não está disponível agora, por isso os valores estão em dólar (US$).'}
      </p>

      <section className="pm-cartao" aria-labelledby="pm-conversa">
        <div className="pm-cartao-topo">
          <div>
            <h2 id="pm-conversa">Como foi a conversa</h2>
            <p>Como a Maia conduziu, os tempos de resposta, as falas e o apoio que ela recebeu.</p>
          </div>
        </div>
        <IndicadoresDaConversa metricas={m} voltou={!!doPainel?.voltou} conducao={doPainel?.conducao ?? null} />
      </section>

      <section className="pm-cartao" aria-labelledby="pm-tecnico">
        <div className="pm-cartao-topo">
          <div>
            <h2 id="pm-tecnico">Detalhes técnicos</h2>
            <p>O consumo da análise, as sessões de voz e a abertura da ligação.</p>
          </div>
        </div>
        <DetalhesTecnicos m={m} />
      </section>

      {m.consultas?.length ? <ConsultasERecados lista={m.consultas} cotacao={cotacao?.brl ?? null} /> : null}

      <Diagnostico m={m} sessoes={e.sessoes} />
    </div>
  );
}
