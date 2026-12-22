'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { corDoAvatar, iniciais } from '@/lib/iniciais';
import { Trilha } from '@/components/Trilha';
import { Icone } from '@/components/Icone';
import { avisar, confirmar } from '@/components/Dialogos';
import { Orbe, type Niveis } from '@/components/entrevista/Orbe';
import { ehAdmin, ehGestor, souEu, useEu } from '@/lib/auth/eu';
import { RITMO_PADRAO, ROTULO_DO_NUMERO, ROTULO_STATUS, etapasAConfirmar, perguntasExtrasDoContexto, type Etapa, type ResultadoEntrevista, type Ritmo } from '@/lib/entrevista/topicos';
import { MotorEntrevista, RESTRICOES_MICROFONE, type Evento, type Fase } from '@/lib/entrevista/motor';
import { RitmoDaMaia } from '@/components/entrevista/RitmoDaMaia';
import { SeloSituacao } from '@/components/entrevista/SeloSituacao';
import { FaixaArquivado } from '@/components/FaixaArquivado';
import { ConversaEmLigacao } from '@/components/entrevista/ConversaEmLigacao';
import { ConversaTranscrita } from '@/components/entrevista/ConversaTranscrita';
import { useAcompanharEntrevista } from '@/lib/entrevista/acompanhar';
import { RegrasDaConversa } from '@/components/regra/RegrasDaConversa';
import { alterarDuvidaDaEntrevista, aquecerSessaoDeVoz, arquivarEntrevista, conferirEtapaDaFicha, confirmarEtapasDaFicha, incluirEtapaNaFicha, corrigirEtapaDaFicha, confirmacaoDeArquivamento, confirmacaoDeExclusao, deixarAvisoDeEntrevistas, desistirComplemento, encerrarEntrevista, enviarAudioDaEntrevista, excluirEntrevista, obterEntrevista, pegarAvisoDeEntrevistas, reenviarConvite, restaurarEntrevista, retomarEntrevista, type Entrevista } from '@/lib/entrevistas';

// Entrevista por voz com a Maia, só com o GPT-Live (decisão 41), fora do processo. Para quem é entrevistado
// é uma ligação (decisão 52): a abertura (o que vai acontecer e o microfone), a conversa (a esfera vibrando com
// a voz da Maia e o que ela está fazendo, sem texto da conversa; decisão 86) e o resultado (a descrição, a ficha
// e a conversa). Custos e
// indicadores ficam só no Painel da Maia (sem atalho nesta tela), só para administradores. O administrador tem acesso total a qualquer
// entrevista (decisão 65): vê a conversa mesmo antes de terminar e gerencia; só não fala no lugar da pessoa.

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');
// O que a Maia está fazendo, na tela da ligação (decisão 86).
// Só os momentos de transição aparecem; quem está falando a esfera já mostra (decisão 115).
const ESTADO_DA_LIGACAO: Partial<Record<Fase, string>> = { conectando: 'Chamando a Maia…', encerrando: 'Encerrando a conversa…' };
const LEGENDA_CONVERSA = 'Conversa ao vivo: fale com naturalidade e interrompa a Maia quando quiser.';

function EntrevistaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const de = useSearchParams().get('de'); // de onde a pessoa veio: processo, regras, conversas ou tarefas (decisão 205)
  const eu = useEu();
  const [e, setE] = useState<Entrevista | null | undefined>(undefined);
  const [tela, setTela] = useState<'inicio' | 'conversa' | 'processando' | 'resultado'>('inicio');
  const [fase, setFase] = useState<Fase>('parado');
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState<{ texto: string; repetir?: () => void } | null>(null);
  const [etapaFim, setEtapaFim] = useState('');
  const [ocupadoArquivo, setOcupadoArquivo] = useState(false); // arquivando, restaurando ou excluindo (decisão 72)
  // O microfone é pedido ao ligar (decisão 114: sem a caixa de ciência, que ia para os termos de uso).
  const microfone = useRef<MediaStream | null>(null);
  const motor = useRef<MotorEntrevista | null>(null);
  const encerrando = useRef(false);
  const [mudo, setMudo] = useState(false);
  const [ritmoEscolhido, setRitmoEscolhido] = useState<Ritmo | null>(null); // trocado nesta tela; sem troca, vale o guardado (decisão 289)
  const ritmo = ritmoEscolhido ?? e?.metricas?.ritmo ?? RITMO_PADRAO;
  const [revisando, setRevisando] = useState(false); // a Maia conferindo as anotações antes do resumo (decisão 169)
  const niveis = useRef<Niveis>({ ia: 0, pessoa: 0 }); // volume das duas vozes, para a esfera (fora do estado do React)

  const carregar = () => obterEntrevista(id).then((d) => {
    setE(d);
    if (d.status !== 'em_andamento' && d.status !== 'convidada') setTela('resultado');
    else if (!d.conteudo_oculto && !d.arquivado_em) aquecerSessaoDeVoz(id); // enquanto a pessoa lê a abertura, a função que abre a sessão já acorda
    return d;
  }).catch(() => { setE(null); return null; });
  useEffect(() => { void carregar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { void motor.current?.encerrar(); microfone.current?.getTracks().forEach((t) => t.stop()); }, []);

  function alternarMicrofone() {
    const novo = !mudo;
    setMudo(novo);
    motor.current?.silenciarMicrofone(novo);
  }
  // O resultado ainda está sendo gerado (ou a função do servidor foi interrompida): consulta de novo.
  useEffect(() => {
    if (tela !== 'resultado' || e?.status !== 'processando') return;
    const t = setTimeout(() => void carregar(), 5000);
    return () => clearTimeout(t);
  }, [tela, e]); // eslint-disable-line react-hooks/exhaustive-deps
  // Quem não é a pessoa entrevistada percebe sozinho quando a ligação começa (a página passa para o aviso de
  // bloqueio) e quando termina (a entrevista abre de novo), sem recarregar (decisão 69).
  const deFora = !!e && eu !== null && !souEu(eu, e.entrevistado_id) && !e.arquivado_em;
  useAcompanharEntrevista(id, e, deFora, () => obterEntrevista(id).then((d) => {
    setE(d);
    if (d.status !== 'em_andamento' && d.status !== 'convidada') setTela('resultado');
    else setTela((t) => (t === 'resultado' ? 'inicio' : t)); // voltou a ficar aberta (complemento): a tela da entrevista aberta
  }).catch(() => {})); // falhou: fica o que está na tela e a próxima tenta de novo

  function aoEvento(ev: Evento) {
    if (ev.tipo === 'fase') setFase(ev.fase);
    else if (ev.tipo === 'nivel') niveis.current = { ia: ev.ia, pessoa: ev.pessoa };
    else if (ev.tipo === 'aviso') setAviso(ev.texto);
    else if (ev.tipo === 'revisando') setRevisando(ev.ativo);
    else if (ev.tipo === 'erro') setErro({ texto: ev.texto, repetir: ev.repetir });
    else if (ev.tipo === 'fim') void encerrar(false);
    else if (ev.tipo === 'pausa') void pausar();
    // 'metricas': o motor segue medindo e guardando; a tela não mostra (fica no Painel da Maia).
  }

  async function comecar() {
    if (!e) return;
    setTela('conversa');
    setErro(null);
    setAviso('');
    setMudo(false);
    encerrando.current = false;
    const m = new MotorEntrevista(id, aoEvento, e.turnos, e.metricas ?? {}, e.frase_final, e.frase_pausa, ritmo);
    motor.current = m;
    const pronto = microfone.current; // o motor passa a cuidar do microfone (e o desliga ao encerrar)
    microfone.current = null;
    try {
      await m.iniciar(pronto);
    } catch (err) {
      m.registrarErro(`Ao começar: ${msg(err)}`);
      await m.encerrar().catch(() => {});
      motor.current = null;
      setErro({ texto: `Não foi possível ligar para a Maia (${msg(err)}).`, repetir: () => void comecar() });
    }
  }

  async function encerrar(perguntar: boolean) {
    if (encerrando.current) return;
    const deRegras = e?.finalidade === 'regras'; // entrevista de regras de negócio (decisão 89)
    if (perguntar && !(await confirmar({ titulo: 'Encerrar a entrevista agora?', mensagem: deRegras ? 'A Maia separa as regras de negócio do que já foi conversado, para revisão.' : 'A Maia escreve a descrição e a ficha do processo com o que já foi conversado.', acao: 'Encerrar' }))) return;
    encerrando.current = true;
    setTela('processando');
    setErro(null);
    setEtapaFim('Encerrando a conversa…');
    const m = motor.current;
    motor.current = null;
    const blob = await m?.encerrar().catch(() => null);
    const envio = blob && blob.size > 0
      ? enviarAudioDaEntrevista(id, blob, m?.chaveDaGravacao).catch(() => setAviso('O áudio da conversa não pôde ser guardado; o resultado sai mesmo assim.'))
      : Promise.resolve();
    setEtapaFim(deRegras ? 'Separando as regras de negócio da conversa… Pode levar um minuto.' : 'Gerando a descrição e a ficha do processo… Pode levar um minuto.');
    try { await encerrarEntrevista(id); } catch (err) { setErro({ texto: `Não foi possível gerar o resultado (${msg(err)}).`, repetir: () => void reprocessar() }); }
    await envio;
    await carregar();
    setTela('resultado');
  }

  /** Pausa para continuar depois: desliga a ligação (nada é cobrado), guarda a conversa e o áudio, e a entrevista fica aberta. */
  async function pausar() {
    if (encerrando.current) return;
    encerrando.current = true;
    setTela('processando');
    setErro(null);
    setEtapaFim('Pausando a conversa…');
    const m = motor.current;
    motor.current = null;
    m?.marcarPausa();
    const blob = await m?.encerrar().catch(() => null);
    if (blob && blob.size > 0) await enviarAudioDaEntrevista(id, blob, m?.chaveDaGravacao).catch(() => setAviso('O áudio desta parte da conversa não pôde ser guardado.'));
    await carregar();
    setAviso((a) => a || 'Entrevista pausada. A ligação com a Maia foi encerrada por agora; clique em Continuar quando quiser seguir.');
    setTela('inicio');
  }

  /** Voltar para fechar pontos em aberto (decisão 56): marca os pontos; a própria pessoa vai para a tela de ligar. */
  async function retomar(pendencias: string[]) {
    setErro(null);
    const { pendencias: n } = await retomarEntrevista(id, pendencias);
    const d = await carregar();
    if (d && souEu(eu, d.entrevistado_id)) { setAviso(''); setTela('inicio'); }
    else setAviso(`Marcado: quando ${d?.entrevistado ?? 'a pessoa'} abrir a entrevista, a Maia pergunta ${n === 1 ? 'esse ponto' : `esses ${n} pontos`}.`);
  }

  /** Arquivar (decisão 72): gestores e administradores tiram a entrevista do fluxo do processo. Nada é apagado. */
  async function arquivar() {
    if (!e || !(await confirmar(confirmacaoDeArquivamento({ status: e.status, entrevistado: e.entrevistado })))) return;
    setOcupadoArquivo(true);
    setErro(null);
    setAviso('');
    try {
      await arquivarEntrevista(id);
      if (e.processo) deixarAvisoDeEntrevistas(e.processo.id, { texto: `Entrevista de ${e.entrevistado ?? 'a pessoa'} arquivada. Ela saiu da lista do processo e está em Arquivadas.` });
      await carregar();
    } catch (err) { void avisar('Não foi possível arquivar a entrevista.', msg(err)); } finally { setOcupadoArquivo(false); }
  }

  /** Devolve a entrevista arquivada à lista de ativas do processo. */
  async function restaurarArquivada() {
    setOcupadoArquivo(true);
    try {
      await restaurarEntrevista(id);
      if (e?.processo) pegarAvisoDeEntrevistas(e.processo.id); // o aviso de "arquivada" deixado para o processo não vale mais
      await carregar();
      setAviso('Entrevista restaurada: voltou para a lista de entrevistas ativas do processo.');
    } catch (err) { void avisar('Não foi possível restaurar a entrevista.', msg(err)); } finally { setOcupadoArquivo(false); }
  }

  /** Excluir definitivamente: só a entrevista arquivada, só o administrador, e só daqui de dentro. */
  async function excluirArquivada() {
    if (!e || !(await confirmar(confirmacaoDeExclusao({ status: e.status, falas: e.turnos.length, entrevistado: e.entrevistado })))) return;
    setOcupadoArquivo(true);
    try {
      await excluirEntrevista(id);
      if (e.processo) deixarAvisoDeEntrevistas(e.processo.id, { texto: `Entrevista de ${e.entrevistado ?? 'a pessoa'} excluída definitivamente.`, aba: 'arquivadas' });
      router.push(e.processo ? `/app/processos/${e.processo.id}` : '/app/entrevistas');
    } catch (err) { setOcupadoArquivo(false); void avisar('Não foi possível excluir a entrevista.', msg(err)); }
  }

  async function desistir() {
    setErro(null);
    try { await desistirComplemento(id); await carregar(); setAviso(''); setTela('resultado'); } catch (err) { setErro({ texto: msg(err) }); }
  }

  async function reprocessar() {
    setErro(null);
    setE((x) => x && { ...x, status: 'processando' });
    try { await encerrarEntrevista(id); } catch (err) { setErro({ texto: `Não foi possível gerar o resultado (${msg(err)}).`, repetir: () => void reprocessar() }); }
    await carregar();
  }

  /** O administrador encerra a conversa pausada de outra pessoa e gera o resultado (decisão 65). */
  async function encerrarComoAdmin() {
    setErro(null);
    setAviso('');
    setE((x) => x && { ...x, status: 'processando' });
    setTela('resultado');
    try { await encerrarEntrevista(id); } catch (err) { setTela('inicio'); setErro({ texto: `Não foi possível encerrar a entrevista (${msg(err)}).` }); }
    await carregar();
  }

  if (e === undefined) return <div className="page"><p className="notice">Carregando…</p></div>;
  if (e === null) return <div className="page"><div className="empty"><h2>Entrevista não encontrada</h2><Link href="/app/entrevistas" className="btn btn-primary">Voltar</Link></div></div>;

  const arquivada = !!e.arquivado_em;
  const regras = e.finalidade === 'regras'; // entrevista de regras de negócio (decisão 89): outra condução e outro resultado
  // Arquivar fica aqui dentro, no alto da entrevista (decisão 72): fora da ligação e com a entrevista já começada.
  const podeArquivar = ehGestor(eu) && !arquivada && !e.conteudo_oculto && !e.em_ligacao && e.status !== 'convidada' && e.status !== 'processando' && (tela === 'inicio' || tela === 'resultado');
  // De onde a pessoa veio é para onde ela volta (decisão 205): o processo (o padrão, quando a entrevista é de um
  // processo), as Conversas com a Maia ou Minhas tarefas. A trilha mostra o mesmo caminho.
  const origem = de === 'tarefas' ? { tipo: 'tarefas' as const, href: '/app/tarefas', rotulo: 'Voltar para Minhas tarefas' }
    : e.processo && de !== 'conversas' ? { tipo: 'processo' as const, href: `/app/processos/${e.processo.id}#${de === 'regras' ? 'regras' : 'entrevistas'}`, rotulo: 'Voltar para o processo' }
      : { tipo: 'conversas' as const, href: '/app/entrevistas', rotulo: 'Voltar para as conversas' };
  // Na ficha pronta, o cartão "Quem foi entrevistado" já mostra a pessoa, o convite e a situação (decisão 275).
  const comCartaoDaPessoa = tela !== 'inicio' && tela !== 'conversa' && tela !== 'processando' && temCartaoDaPessoa(e);
  const cabecalho = (
    <>
    <Link className="btn voltar-origem" href={origem.href}><Icone nome="voltar" tamanho={16} />{origem.rotulo}</Link>
    <Trilha niveis={[
      ...(origem.tipo === 'processo' && e.processo ? [
        ...(e.processo.area?.organizacao ? [{ tipo: 'organizacao' as const, nome: e.processo.area.organizacao.nome, href: `/app/organizacoes/${e.processo.area.organizacao.id}` }] : []),
        ...(e.processo.area ? [{ tipo: 'area' as const, nome: e.processo.area.nome, href: `/app/areas/${e.processo.area.id}` }] : []),
        { tipo: 'processo' as const, nome: e.processo.nome, href: origem.href },
      ] : []),
      ...(origem.tipo === 'conversas' ? [{ tipo: 'conversas' as const, nome: 'Conversas com a Maia', href: origem.href }] : []),
      ...(origem.tipo === 'tarefas' ? [{ tipo: 'tarefas' as const, nome: 'Minhas tarefas', href: origem.href }] : []),
      { tipo: 'entrevista', nome: e.entrevistado || e.tema || 'Entrevista' },
    ]} />
    <div className="page-head proc-cabecalho entrevista-cabecalho">
      <span className="proc-avatar avatar-maia" aria-hidden="true"><span /></span>
      <div className="proc-titulo">
        <h1>{e.tema || 'Entrevista'}{regras && <span className="chip-regra chip-maia chip-finalidade">Regras de negócio</span>}{e.status === 'concluida' && !arquivada && !comCartaoDaPessoa && <span className="selo-status selo-concluida">Entrevista concluída</span>}</h1>
        {!e.processo && e.contexto && <p>{e.contexto}</p>}
        {e.entrevistado && !comCartaoDaPessoa && <p className="page-meta">Entrevista com <strong>{e.entrevistado}</strong>{e.convidador && e.convidado_em ? ` · convite de ${e.convidador} em ${new Date(e.convidado_em).toLocaleDateString('pt-BR')}` : ''}</p>}
      </div>
      {podeArquivar && (
        <div className="actions">
          <button type="button" className="btn" disabled={ocupadoArquivo} onClick={() => void arquivar()} title="Tira a entrevista do processo. A conversa e o resultado ficam guardados, e dá para restaurar depois"><Icone nome="arquivar" tamanho={16} />Arquivar entrevista</button>
        </div>
      )}
    </div>
    {arquivada && !e.conteudo_oculto && (
      <FaixaArquivado tipo="entrevista" desde={e.arquivado_em!} por={e.arquivador} aoRestaurar={() => void restaurarArquivada()} aoExcluir={ehAdmin(eu) ? () => void excluirArquivada() : undefined} ocupado={ocupadoArquivo} />
    )}
    </>
  );

  // A entrevista arquivada fica só com gestores e administradores (decisão 72): para os outros, inclusive a pessoa
  // entrevistada, ela saiu do processo.
  if (arquivada && e.conteudo_oculto) {
    return (
      <div className="page page-estreita">
        {cabecalho}
        <div className="cartao" id="conversa-arquivada">
          <h3 className="sem-margem">Esta conversa foi arquivada</h3>
          <p className="notice">Ela saiu da lista do processo em {new Date(e.arquivado_em!).toLocaleDateString('pt-BR')} e não pode ser continuada. Se precisar dela, fale com quem cuida do processo.</p>
        </div>
      </div>
    );
  }

  // Enquanto a pessoa conversa com a Maia, ninguém mais entra na entrevista, nem o administrador (decisão 69).
  if (e.conteudo_oculto) {
    return (
      <div className="page page-estreita">
        {cabecalho}
        <ConversaEmLigacao entrevistado={e.entrevistado} voltar={e.processo ? { href: `/app/processos/${e.processo.id}`, rotulo: 'Voltar ao processo' } : { href: '/app/entrevistas', rotulo: 'Voltar' }} />
      </div>
    );
  }

  if (tela === 'inicio') {
    const retomando = e.turnos.length > 0;
    const minha = souEu(eu, e.entrevistado_id) && !arquivada; // só a pessoa convidada liga para a Maia (decisão 49); arquivada, ninguém liga (decisão 72)
    const complemento = e.complemento && !e.complemento.concluido_em ? e.complemento : null; // voltou para fechar pontos em aberto (decisão 56)
    if (eu !== null && !minha && ehAdmin(eu)) {
      return (
        <GestaoDaEntrevista e={e} cabecalho={cabecalho} aviso={aviso} erro={erro?.texto ?? ''} arquivada={arquivada}
          aoMudar={async (texto) => { setErro(null); setAviso(texto); await carregar(); }}
          aoEncerrar={encerrarComoAdmin}
          aoDesistir={desistir}
          aoExcluir={() => router.push(e.processo ? `/app/processos/${e.processo.id}` : '/app/entrevistas')} />
      );
    }
    if (eu !== null && !minha) {
      return (
        <div className="page page-estreita">
          {cabecalho}
          <div className="cartao">
            <h3 className="sem-margem">Entrevista de {e.entrevistado ?? 'outra pessoa'}</h3>
            <p className="notice">{arquivada ? 'Arquivada, esta entrevista não pode ser continuada. ' : 'Só quem foi convidado conversa com a Maia nesta entrevista. '}{complemento ? `Está marcado para ${e.entrevistado ?? 'a pessoa'} responder ${complemento.pendencias.length === 1 ? 'um ponto que ficou' : `${complemento.pendencias.length} pontos que ficaram`} em aberto; quando voltar, a Maia pergunta só isso e o resultado é refeito.` : retomando ? `A conversa está pausada, com ${e.turnos.length} falas; quando ${e.entrevistado ?? 'a pessoa'} terminar, o resultado aparece aqui e no processo.` : 'Quando a pessoa fizer a entrevista, o resultado aparece aqui e no processo.'}</p>
            {complemento && <ul className="ficha-lista">{complemento.pendencias.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            {erro && <div className="entrevista-erro" role="alert"><span>{erro.texto}</span></div>}
            {complemento && !arquivada && ehGestor(eu) && e.turnos.length === complemento.a_partir_do_turno && <div className="fluxo-acoes">
              <button className="btn btn-ghost" onClick={() => void desistir()}>Deixar como está</button>
            </div>}
          </div>
        </div>
      );
    }
    return (
      <div className="page page-estreita">
        {cabecalho}
        <div className="cartao">
          <h3 className="sem-margem">{complemento ? 'Completar a entrevista' : retomando ? 'Continuar a entrevista' : 'Como funciona'}</h3>
          {complemento && (
            <>
              <p className="notice">Ficaram pontos em aberto. Nesta ligação a Maia cumprimenta você e pergunta só sobre eles; no fim, o resultado é refeito com a conversa inteira.</p>
              <ul className="ficha-lista lista-pendencias-escolhidas">{complemento.pendencias.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </>
          )}
          {!complemento && regras && <ul className="dicas">
            <li><strong>Converse com a Maia por voz:</strong> ela faz perguntas sobre as regras de negócio do processo (o que pode, o que não pode, os limites e os prazos) e você responde naturalmente, como em uma ligação. Ela ouve enquanto fala, e você pode interromper, corrigir ou complementar a qualquer momento.</li>
            <li><strong>Tire dúvidas em tempo real:</strong> se surgir alguma dúvida sobre conceitos, sistemas ou siglas, a Maia pode pesquisar e responder na hora.</li>
            <li><strong>Regras organizadas automaticamente:</strong> ao final, a Maia separa as regras que ouviu, para quem cuida do processo confirmar.</li>
            <li><strong>Dica:</strong> use fones de ouvido, se possível. Caso contrário, mantenha o volume moderado.</li>
          </ul>}
          {!complemento && !regras && <ul className="dicas">
            <li><strong>Converse com a Maia por voz:</strong> ela faz perguntas sobre o processo e você responde naturalmente, como em uma ligação. Ela ouve enquanto fala, e você pode interromper, corrigir ou complementar a qualquer momento.</li>
            <li><strong>Tire dúvidas em tempo real:</strong> se surgir alguma dúvida sobre conceitos, sistemas ou siglas, a Maia pode pesquisar e responder na hora.</li>
            <li><strong>Documentação automática:</strong> ao final, a Maia gera a descrição do processo.</li>
            <li><strong>Dica:</strong> use fones de ouvido, se possível. Caso contrário, mantenha o volume moderado.</li>
          </ul>}
          {e.nota_convite && !complemento && <p className="notice">{e.convidador ?? 'Quem convidou'} pediu para a Maia não deixar de abordar: “{e.nota_convite}”. A conversa vai além disso: é sobre {regras ? 'as regras do processo inteiro' : 'o processo inteiro'}.</p>}
          {aviso && <p className="notice">{aviso}</p>}
          {retomando && !complemento && <p className="notice">Esta entrevista está pausada, com {e.turnos.length} falas. Ao continuar, a Maia retoma de onde vocês pararam.</p>}
          <fieldset className="ligar-ritmo">
            <legend>Ritmo da conversa</legend>
            <RitmoDaMaia valor={ritmo} aoMudar={setRitmoEscolhido} />
          </fieldset>
          {erro && <div className="entrevista-erro" role="alert"><span>{erro.texto}</span></div>}
          <div className="fluxo-acoes">
            {complemento && e.turnos.length === complemento.a_partir_do_turno && <button className="btn btn-ghost" onClick={() => void desistir()} title="Fica com o resultado que já existe">Deixar como está</button>}
            <button className="btn btn-primary" onClick={comecar} disabled={eu === null}><Icone nome="microfone" tamanho={16} />{complemento ? 'Voltar à ligação' : retomando ? 'Continuar a ligação' : 'Ligar para a Maia'}</button>
          </div>
        </div>
      </div>
    );
  }

  if (tela === 'conversa' || tela === 'processando') {
    const processando = tela === 'processando';
    const estado = processando ? etapaFim : ESTADO_DA_LIGACAO[fase] ?? '';
    const travado = fase === 'conectando' || fase === 'encerrando';
    return (
      <div className="ligacao">
        <header className="ligacao-topo">
          <Image src="/logo-incflow-marca.png" alt="INCFlow" width={40} height={40} />
          <div className="ligacao-titulo">
            <strong>{regras ? `Regras de negócio de ${e.tema || 'um processo'}` : `Entrevista sobre ${e.tema || 'o processo'}`}</strong>
            <span>{[e.convidador && `Convite de ${e.convidador}`, e.processo?.area?.nome].filter(Boolean).join(' · ')}</span>
          </div>
          {!processando && <button type="button" className="btn btn-ghost" onClick={() => void pausar()} disabled={travado} title="Pausa a entrevista e sai: a conversa fica guardada para continuar depois">Sair</button>}
        </header>
        <div className="ligacao-corpo">
          <section className="cartao ligacao-palco" data-fase={processando ? 'processando' : fase}>
            <div className="ligacao-esfera">
              <Orbe modo={processando ? 'processando' : fase === 'conectando' ? 'conectando' : 'conversa'} niveis={niveis} />
            </div>
            {!processando && fase !== 'conectando' && (
              <div className={`ligacao-revisao${revisando ? ' ativa' : ''}`}>
                {/* O texto fica sempre no lugar (para a pílula sumir suave); o leitor de tela ouve pelo aviso escondido. */}
                <span className="sr-only" role="status">{revisando ? 'Um momento, a Maia está revisando as anotações.' : ''}</span>
                <div aria-hidden="true"><span className="ligacao-revisao-pilula"><span className="ligacao-revisao-pontos" aria-hidden="true"><i /><i /><i /></span><span><span className="ligacao-revisao-inicio">Um momento, a</span><span className="ligacao-revisao-inicio-curto">A</span> Maia está revisando as anotações…</span></span></div>
              </div>
            )}
            {estado && <p className="ligacao-estado" aria-live="polite">{estado}</p>}
            {!processando && <p className="ligacao-dica">{fase === 'conectando' ? 'Permita o uso do microfone se o navegador perguntar.' : mudo ? 'Seu microfone está desligado: a Maia não está ouvindo você.' : LEGENDA_CONVERSA}</p>}
            {aviso && <p className="notice">{aviso}</p>}
            {erro && (
              <div className="entrevista-erro" role="alert">
                <span>{erro.texto}</span>
                {erro.repetir && <button className="btn" onClick={erro.repetir}>Tentar de novo</button>}
              </div>
            )}
            {!processando && (
              <div className="ligacao-controles">
                <button type="button" className={`ligacao-mic${mudo ? ' mudo' : ''}`} onClick={alternarMicrofone} disabled={travado} aria-pressed={mudo} aria-label={mudo ? 'Ligar o microfone' : 'Desligar o microfone'} title={mudo ? 'Ligar o microfone' : 'Desligar o microfone'}>
                  <Icone nome={mudo ? 'microfone-desligado' : 'microfone'} tamanho={22} />
                </button>
                <button className="btn ligacao-pausar" onClick={() => void pausar()} disabled={travado} title="Encerra a ligação por agora e guarda a conversa para continuar depois">Pausar</button>
                <button className="btn ligacao-encerrar" onClick={() => encerrar(true)} disabled={travado}>Encerrar entrevista</button>
              </div>
            )}
          </section>

        </div>
      </div>
    );
  }

  return <Resultado e={e} aviso={aviso} erro={erro} cabecalho={cabecalho} minha={souEu(eu, e.entrevistado_id)} gestor={ehGestor(eu)} arquivada={arquivada} aoReprocessar={reprocessar} aoRetomar={retomar}
    aoCorrigir={(resultado) => setE((x) => x && { ...x, resultado })} />;
}

function Resultado({ e, aviso, erro, cabecalho, minha, gestor, arquivada, aoReprocessar, aoRetomar, aoCorrigir }: {
  e: Entrevista; aviso: string; erro: { texto: string; repetir?: () => void } | null; cabecalho: React.ReactNode; minha: boolean; gestor: boolean; arquivada: boolean;
  aoReprocessar: () => Promise<void>; aoRetomar: (pendencias: string[]) => Promise<void>; aoCorrigir: (r: ResultadoEntrevista) => void;
}) {
  const r = e.resultado;
  const regras = e.finalidade === 'regras'; // entrevista de regras de negócio (decisão 89)
  const perguntados = new Set<string>(perguntasExtrasDoContexto(e.contexto).map((x) => x.id));
  const numeros = (r?.ficha.numeros ?? []).filter((x) => perguntados.has(x.tipo));
  const parado = e.status === 'processando' && Date.now() - new Date(e.atualizado_em).getTime() > 3 * 60_000;
  // Voltar para fechar pontos em aberto (decisão 56): a própria pessoa escolhe e liga; gestores marcam para ela.
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [marcando, setMarcando] = useState(false);
  const [erroRetomar, setErroRetomar] = useState('');
  const podeEscolher = e.status === 'concluida' && (minha || gestor) && !arquivada; // arquivada, não ganha complemento (decisão 72)
  // Corrigir uma etapa da ficha (decisão 165): a pessoa entrevistada, gestores e administradores.
  const podeCorrigir = podeEscolher && !regras;
  const [corrigindo, setCorrigindo] = useState<number | null>(null);
  // Incluir uma etapa que faltou na conversa (decisão 279).
  const [incluindo, setIncluindo] = useState(false);
  const router = useRouter();
  // Confirmação das etapas (decisão 166): uma por vez ou todas; o fluxograma só sai da conversa com todas confirmadas.
  const [confirmando, setConfirmando] = useState<number | 'todas' | null>(null);
  const [erroConfirmar, setErroConfirmar] = useState('');
  async function confirmarEtapa(qual: number | 'todas') {
    if (!r || confirmando !== null) return;
    setConfirmando(qual); setErroConfirmar('');
    try {
      const x = await confirmarEtapasDaFicha(e.id, qual === 'todas' ? { todas: true, total: r.ficha.etapas.length } : { indice: qual, nome_atual: r.ficha.etapas[qual].nome });
      aoCorrigir(x.resultado);
    } catch (err) { setErroConfirmar(err instanceof Error ? err.message : 'Não foi possível confirmar.'); }
    finally { setConfirmando(null); }
  }
  const primeiroNome = e.entrevistado?.trim().split(/\s+/)[0] ?? 'a pessoa';
  // Editar ou descartar uma dúvida sem voltar à ligação (decisão 205): quem pode escolher as dúvidas.
  const [editandoDuvida, setEditandoDuvida] = useState<{ indice: number; texto: string } | null>(null);
  const [ocupadaDuvida, setOcupadaDuvida] = useState<number | null>(null);
  const [erroDuvida, setErroDuvida] = useState('');
  async function salvarDuvida() {
    if (!r || !editandoDuvida) return;
    const { indice } = editandoDuvida, atual = r.pendencias[indice], texto = editandoDuvida.texto.replace(/\s+/g, ' ').trim();
    if (texto === atual) { setEditandoDuvida(null); return; }
    setOcupadaDuvida(indice); setErroDuvida('');
    try {
      const x = await alterarDuvidaDaEntrevista(e.id, indice, atual, texto);
      setEscolhidas((l) => l.map((p) => (p === atual ? texto : p)));
      aoCorrigir(x.resultado);
      setEditandoDuvida(null);
    } catch (err) { setErroDuvida(`Não foi possível salvar a dúvida. ${msg(err)}`); } finally { setOcupadaDuvida(null); }
  }
  async function descartarDuvida(indice: number) {
    if (!r) return;
    const atual = r.pendencias[indice];
    if (!(await confirmar({ titulo: 'Descartar esta dúvida?', mensagem: `“${atual}” sai da lista e a Maia não pergunta mais sobre isso.`, acao: 'Descartar' }))) return;
    setOcupadaDuvida(indice); setErroDuvida('');
    try {
      const x = await alterarDuvidaDaEntrevista(e.id, indice, atual);
      setEscolhidas((l) => l.filter((p) => p !== atual));
      aoCorrigir(x.resultado);
    } catch (err) { setErroDuvida(`Não foi possível descartar a dúvida. ${msg(err)}`); } finally { setOcupadaDuvida(null); }
  }
  async function retomar() {
    setMarcando(true);
    setErroRetomar('');
    try { await aoRetomar(escolhidas); } catch (err) { setErroRetomar(msg(err)); } finally { setMarcando(false); }
  }

  return (
    <div className="page pagina-entrevista">
      {cabecalho}
      {aviso && <p className="notice">{aviso}</p>}
      {erro && <div className="entrevista-erro" role="alert"><span>{erro.texto}</span>{erro.repetir && <button className="btn" onClick={erro.repetir}>Tentar de novo</button>}</div>}

      {e.status === 'processando' && !parado && (
        <div className="cartao entrevista-vivo escuro"><Orbe modo="processando" /><h2 className="entrevista-estado">{regras ? 'Separando as regras de negócio da conversa…' : 'Gerando a descrição e a ficha do processo…'}</h2><p className="entrevista-sub">Pode levar um minuto. A página atualiza sozinha.</p></div>
      )}
      {(e.status === 'erro' || parado) && (
        <div className="cartao">
          <h3 className="sem-margem">{ROTULO_STATUS.erro}</h3>
          <p className="notice">{e.erro || 'O processamento foi interrompido.'} A conversa está guardada: dá para gerar o resultado de novo.</p>
          {arquivada
            ? <p className="notice">Restaure a entrevista para gerar o resultado de novo.</p>
            : <div className="fluxo-acoes"><button className="btn btn-primary" onClick={() => void aoReprocessar()}><Icone nome="ia" tamanho={16} />Gerar o resultado de novo</button></div>}
        </div>
      )}
      {e.status === 'concluida' && !r && (
        <div className="cartao"><h3 className="sem-margem">Entrevista encerrada sem respostas</h3><p className="notice">Nada do que você falou chegou a ser transcrito, então não há o que gerar. Abra uma nova entrevista.</p></div>
      )}

      <div className={r ? 'proc-grade entrevista-grade' : 'proc-coluna'}>
        <div className="proc-coluna">
          {r && regras && (
            <section className="cartao regras-da-conversa" aria-labelledby="titulo-regras-conversa">
              <div className="sec-titulo">
                <div className="sec-cabeca">
                  <h3 id="titulo-regras-conversa">Regras encontradas nesta conversa</h3>
                  <p>{(r.regras?.sugeridas ?? 0) > 0
                    ? `A Maia sugeriu ${r.regras!.sugeridas} ${r.regras!.sugeridas === 1 ? 'regra' : 'regras'}, cada uma com o trecho da fala de onde saiu. Elas ficam no processo à espera de confirmação: nada passa a valer sozinho.`
                    : 'A Maia não encontrou nenhuma regra dita com clareza nesta conversa.'}</p>
                </div>
                <span className="selo-maia"><Icone nome="ia" tamanho={14} />Gerado pela Maia</span>
              </div>
              {r.descricao && <div className="descricao-sugerida" dangerouslySetInnerHTML={{ __html: r.descricao }} />}
              {e.processo && <RegrasDaConversa processoId={e.processo.id} entrevistaId={e.id} />}
              {e.processo && <div className="fluxo-acoes"><Link className="btn btn-primary" href={`/app/processos/${e.processo.id}#regras`}><Icone nome="balanca" tamanho={16} />Ver as regras no processo</Link></div>}
            </section>
          )}
          {r && !regras && (
            <>
              <section className="cartao" aria-labelledby="titulo-ficha">
                <div className="sec-titulo">
                  <h3 id="titulo-ficha">Ficha do processo</h3>
                  <span className="selo-maia"><Icone nome="ia" tamanho={14} />Gerada pela Maia</span>
                </div>
                <div className="ficha-destaques">
                  <div className="ficha-destaque fd-objetivo"><span><Icone nome="alvo" tamanho={14} />Objetivo</span><p>{r.ficha.objetivo || '—'}</p></div>
                  <div className="ficha-destaque fd-inicio"><span><Icone nome="seta-direita" tamanho={14} />Começa quando</span><p>{r.ficha.gatilho || '—'}</p></div>
                  <div className="ficha-destaque fd-fim"><span><Icone nome="check" tamanho={14} />Termina com</span><p>{r.ficha.resultado || '—'}</p></div>
                </div>
                {r.ficha.etapas.length > 0 && (
                  <>
                    <div className="ficha-etapas-topo">
                      <h4 className="ficha-subtitulo">Etapas</h4>
                      {(() => {
                        const falta = etapasAConfirmar(r.ficha.etapas), total = r.ficha.etapas.length;
                        return (
                          <div className={`ficha-confirmacao${falta ? '' : ' completa'}`} role="status">
                            <span><Icone nome="check" tamanho={14} />{falta ? `${total - falta} de ${total} confirmadas` : total === 1 ? 'Etapa confirmada' : `As ${total} etapas estão confirmadas`}</span>
                            {podeCorrigir && falta > 0 && <button type="button" className="btn btn-primary" disabled={confirmando !== null} onClick={() => void confirmarEtapa('todas')}>{confirmando === 'todas' ? 'Confirmando…' : falta === total ? 'Confirmar todas' : 'Confirmar as que faltam'}</button>}
                          </div>
                        );
                      })()}
                    </div>
                    {/* A barra acompanha as confirmações (decisão 205); o número está no texto ao lado do título. */}
                    <div className="ficha-progresso" aria-hidden="true"><span style={{ width: `${Math.round(((r.ficha.etapas.length - etapasAConfirmar(r.ficha.etapas)) / r.ficha.etapas.length) * 100)}%` }} /></div>
                    {etapasAConfirmar(r.ficha.etapas) > 0 && <p className="ficha-confirmacao-aviso"><strong>Falta pouco para o fluxograma.</strong> {podeCorrigir ? 'Ele pode ser gerado a partir desta conversa quando todas as etapas estiverem confirmadas.' : 'Ele pode ser gerado a partir desta conversa quando a pessoa entrevistada ou um gestor confirmar todas as etapas.'}</p>}
                    {erroConfirmar && <p className="erro" role="alert">{erroConfirmar}</p>}
                    <ol className="ficha-etapas">
                      {r.ficha.etapas.map((et, i) => (
                        <li key={i}>
                          <span className="ficha-numero" aria-hidden="true">{i + 1}</span>
                          <FichaEtapa etapa={et} confirmando={confirmando === i} acoes={podeCorrigir && (
                            <MenuDaEtapa numero={i + 1} nome={et.nome} ocupado={confirmando !== null}
                              aoConfirmar={et.confirmada ? undefined : () => void confirmarEtapa(i)} aoEditar={() => setCorrigindo(i)} />
                          )} />
                        </li>
                      ))}
                    </ol>
                    {podeCorrigir && <button type="button" className="btn ficha-adicionar" onClick={() => setIncluindo(true)}><Icone nome="mais" tamanho={16} />Adicionar etapa</button>}
                  </>
                )}
                {/* Números relatados (decisões 218 e 275): só os que quem convidou pediu nas perguntas extras. Um número dito
                    de passagem não dá a visão do processo e não aparece. */}
                {numeros.length > 0 && (
                  <div className="ficha-caixa fc-numeros">
                    <span className="ficha-rotulo">Números relatados</span>
                    <dl className="ficha-numeros">
                      {numeros.map((x, i) => (
                        <div key={i}><dt>{ROTULO_DO_NUMERO[x.tipo] ?? ROTULO_DO_NUMERO.outro}</dt><dd><strong>{x.valor}</strong>{x.sobre && <span>{x.sobre}</span>}</dd></div>
                      ))}
                    </dl>
                  </div>
                )}
                {r.ficha.dificuldades.length > 0 && (
                  <div className="ficha-caixa fc-excecao"><span className="ficha-rotulo">Dificuldades relatadas</span><ul className="ficha-lista">{r.ficha.dificuldades.map((d, i) => <li key={i}>{d}</li>)}</ul></div>
                )}
                {/* Indicadores (decisão 250): o que a pessoa ou a área acompanha; "não acompanha" também fica registrado. */}
                {r.ficha.indicadores && (r.ficha.indicadores.acompanha === 'nao' || (r.ficha.indicadores.acompanha === 'sim' && r.ficha.indicadores.itens.length > 0)) && (
                  <div className="ficha-caixa fc-numeros">
                    <span className="ficha-rotulo">Indicadores do processo</span>
                    {r.ficha.indicadores.acompanha === 'sim'
                      ? <ul className="ficha-lista">{r.ficha.indicadores.itens.map((x, i) => <li key={i}><strong>{x.nome}</strong>{x.como ? `: ${x.como}` : ''}</li>)}</ul>
                      : <p className="sem-margem">Não acompanha: a pessoa disse que hoje nada é medido neste processo.</p>}
                  </div>
                )}
                {/* Candidatas a automação (decisões 250 e 275): o que dá para automatizar ou otimizar e o ganho esperado.
                    A fala da pessoa fica guardada como base, mas não aparece. Resultados antigos só têm o motivo. */}
                {(r.ficha.automacao?.length ?? 0) > 0 && (
                  <div className="ficha-caixa fc-melhoria">
                    <span className="ficha-rotulo">Etapas candidatas a automação</span>
                    <ul className="ficha-lista lista-automacao">
                      {r.ficha.automacao!.map((x, i) => (
                        <li key={i}>
                          <strong>{x.etapa}</strong>
                          <span>{x.oportunidade || x.motivo}</span>
                          {x.beneficio && <span className="automacao-ganho"><b>Ganho esperado:</b> {x.beneficio}</span>}
                        </li>
                      ))}
                    </ul>
                    <p className="notice sem-margem">Sugestão da Maia para quando o processo for redesenhado. Primeiro corrija o processo; depois automatize.</p>
                  </div>
                )}
                {(r.ficha.melhorias?.length ?? 0) > 0 && (
                  <div className="ficha-caixa fc-melhoria"><span className="ficha-rotulo">Melhorias sugeridas pela pessoa</span><ul className="ficha-lista">{r.ficha.melhorias!.map((d, i) => <li key={i}>{d}</li>)}</ul></div>
                )}
              </section>

              <section className="cartao" aria-labelledby="titulo-descricao">
                <div className="sec-titulo">
                  <h3 id="titulo-descricao">Descrição do processo</h3>
                  <span className="sec-conta">Texto corrido escrito pela Maia</span>
                </div>
                <div className="descricao-sugerida" dangerouslySetInnerHTML={{ __html: r.descricao }} />
              </section>
            </>
          )}
          <ConversaTranscrita e={e} minha={minha} aberta={!r} />
        </div>

        {r && (
          <aside className="proc-coluna">
            {r.pendencias.length > 0 && (
              <section className="cartao cartao-lateral cartao-em-aberto" id="em-aberto" aria-labelledby="titulo-em-aberto">
                <div className="lateral-topo">
                  <span className="lateral-icone icone-pessego"><Icone nome="duvida" tamanho={20} /></span>
                  <div className="lateral-titulo">
                    <h3 id="titulo-em-aberto">Ficou em aberto</h3>
                    <span>{r.pendencias.length} {r.pendencias.length === 1 ? 'dúvida da Maia' : 'dúvidas da Maia'}</span>
                  </div>
                </div>
                {podeEscolher ? (
                  <>
                    <p className="lateral-texto">{minha
                      ? `Escolha o que você ainda quer responder. Ao voltar à ligação, a Maia pergunta só esses pontos e atualiza ${regras ? 'o resultado' : 'a ficha'}.`
                      : `Escolha o que ${primeiroNome} ainda precisa responder. Ao reabrir a entrevista, a Maia pergunta só esses pontos e atualiza ${regras ? 'o resultado' : 'a ficha'}.`} Se uma dúvida não fizer sentido, edite ou descarte.</p>
                    <ul className="ficha-lista lista-pendencias">
                      {r.pendencias.map((p, i) => (
                        <li key={i} className="duvida">
                          {editandoDuvida?.indice === i ? (
                            <form className="duvida-edicao" onSubmit={(ev) => { ev.preventDefault(); void salvarDuvida(); }}>
                              <label className="sr-only" htmlFor={`duvida-${i}`}>Texto da dúvida</label>
                              <textarea id={`duvida-${i}`} rows={3} maxLength={500} value={editandoDuvida.texto} autoFocus disabled={ocupadaDuvida === i}
                                onChange={(ev) => setEditandoDuvida({ indice: i, texto: ev.target.value })}
                                onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); setEditandoDuvida(null); setErroDuvida(''); } }} />
                              <div className="duvida-edicao-acoes">
                                <button type="button" className="btn btn-ghost" disabled={ocupadaDuvida === i} onClick={() => { setEditandoDuvida(null); setErroDuvida(''); }}>Cancelar</button>
                                <button type="submit" className="btn btn-primary" disabled={ocupadaDuvida === i || editandoDuvida.texto.trim().length < 5}>{ocupadaDuvida === i ? 'Salvando…' : 'Salvar'}</button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <label className={`check${escolhidas.includes(p) ? ' marcada' : ''}`}><input type="checkbox" checked={escolhidas.includes(p)} disabled={ocupadaDuvida === i} onChange={() => setEscolhidas((x) => (x.includes(p) ? x.filter((y) => y !== p) : [...x, p]))} />{p}</label>
                              <span className="duvida-acoes">
                                <button type="button" className="btn btn-ghost btn-icon" disabled={ocupadaDuvida !== null || marcando} onClick={() => { setErroDuvida(''); setEditandoDuvida({ indice: i, texto: p }); }} aria-label={`Editar a dúvida: ${p}`} title="Editar a dúvida"><Icone nome="editar" tamanho={16} /></button>
                                <button type="button" className="btn btn-ghost btn-icon btn-lixo" disabled={ocupadaDuvida !== null || marcando} onClick={() => void descartarDuvida(i)} aria-label={`Descartar a dúvida: ${p}`} title="Descartar a dúvida"><Icone nome="lixo" tamanho={16} /></button>
                              </span>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                    {erroDuvida && <div className="entrevista-erro" role="alert"><span>{erroDuvida}</span></div>}
                    {erroRetomar && <div className="entrevista-erro" role="alert"><span>{erroRetomar}</span></div>}
                    <button className="btn btn-maia btn-largo" disabled={!escolhidas.length || marcando || editandoDuvida !== null} onClick={() => void retomar()}>
                      <Icone nome="microfone" tamanho={16} />{marcando ? 'Marcando…' : !escolhidas.length ? 'Selecione ao menos uma dúvida' : minha ? 'Voltar à ligação para responder' : `Pedir para ${primeiroNome} responder`}
                    </button>
                  </>
                ) : (
                  <>
                    <p className="lateral-texto">{arquivada ? 'Com a entrevista arquivada, não dá para pedir complemento destes pontos. Restaure a entrevista para isso.' : 'Perguntas para uma próxima conversa.'}</p>
                    <ul className="ficha-lista lista-pendencias so-leitura">{r.pendencias.map((p, i) => <li key={i}>{p}</li>)}</ul>
                  </>
                )}
              </section>
            )}

            {temCartaoDaPessoa(e) && r.entrevistado && (
              <section className="cartao cartao-lateral" id="quem-foi-entrevistado" aria-labelledby="titulo-quem">
                <div className="quem-topo">
                  <h3 id="titulo-quem">{minha ? 'Sobre você' : 'Quem foi entrevistado'}</h3>
                  {e.status === 'concluida' && !arquivada && <span className="selo-status selo-concluida">Entrevista concluída</span>}
                </div>
                {!minha && e.entrevistado && (
                  <div className="quem-pessoa"><span className={`avatar avatar-${corDoAvatar(e.entrevistado)}`} aria-hidden="true">{iniciais(e.entrevistado)}</span><strong>{e.entrevistado}</strong></div>
                )}
                <dl className="ficha-resumo">
                  {r.entrevistado.area && <><dt>Área</dt><dd>{r.entrevistado.area}</dd></>}
                  {r.entrevistado.funcao && <><dt>O que faz</dt><dd>{r.entrevistado.funcao}</dd></>}
                  {e.convidador && e.convidado_em && <><dt>Convidado por</dt><dd>{e.convidador} · {new Date(e.convidado_em).toLocaleDateString('pt-BR')}</dd></>}
                </dl>
              </section>
            )}

          </aside>
        )}
      </div>

      {incluindo && r && (
        <DialogoNovaEtapa entrevistaId={e.id} etapas={r.ficha.etapas} aoFechar={() => setIncluindo(false)}
          aoIncluir={async (x) => {
            aoCorrigir(x.resultado);
            setIncluindo(false);
            // O fluxograma do processo não tem a etapa nova: a pessoa decide se vai gerar de novo agora. Se não for,
            // o processo mostra o aviso no fluxograma até ele ser gerado de novo ou marcado como atualizado.
            if (x.tem_fluxograma && x.processo_id && await confirmar({ titulo: 'O fluxograma não tem esta etapa', mensagem: 'A etapa entrou na ficha, mas o fluxograma do processo continua como estava. Gere o fluxograma de novo com a Maia para incluir a etapa. Gerar de novo troca o desenho atual, e nada é publicado sem você publicar.', acao: 'Ir para o fluxograma' })) router.push(`/app/processos/${x.processo_id}#fluxograma`);
          }} />
      )}
      {corrigindo !== null && r && r.ficha.etapas[corrigindo] && (
        <DialogoEtapa numero={corrigindo + 1} etapa={r.ficha.etapas[corrigindo]} aoFechar={() => setCorrigindo(null)}
          aoSalvar={async (etapa) => {
            const x = await corrigirEtapaDaFicha(e.id, corrigindo, r.ficha.etapas[corrigindo].nome, etapa);
            aoCorrigir(x.resultado);
            setCorrigindo(null);
          }} />
      )}
    </div>
  );
}

const dataHora = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };

/**
 * A entrevista de outra pessoa que ainda não terminou, vista pelo administrador (decisão 65): em que pé está, o
 * convite, a conversa até agora e as ações (reenviar ou cancelar o convite, encerrar e gerar o resultado). Arquivar
 * fica no alto da página; excluir, só depois de arquivada, na faixa (decisão 72). Arquivada, fica só para consulta.
 * Falar com a Maia continua sendo só da pessoa convidada: a conversa fica no nome dela.
 */
function GestaoDaEntrevista({ e, cabecalho, aviso, erro, arquivada, aoMudar, aoEncerrar, aoDesistir, aoExcluir }: {
  e: Entrevista; cabecalho: React.ReactNode; aviso: string; erro: string; arquivada: boolean;
  aoMudar: (aviso: string) => Promise<void>; aoEncerrar: () => Promise<void>; aoDesistir: () => Promise<void>; aoExcluir: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const nome = e.entrevistado ?? 'a pessoa convidada';
  const primeiroNome = e.entrevistado?.trim().split(/\s+/)[0] ?? 'a pessoa';
  const pendente = e.status === 'convidada';
  const falas = e.turnos.filter((t) => !t.apoio).length;
  const temFala = e.turnos.some((t) => t.quem === 'pessoa' && t.texto.trim());
  const complemento = e.complemento && !e.complemento.concluido_em ? e.complemento : null;
  const duracao_s = e.metricas?.duracao_s ?? 0;

  async function agir(fn: () => Promise<void>, falha: string) {
    setOcupado(true);
    try { await fn(); } catch (err) { void avisar(falha, msg(err)); } finally { setOcupado(false); }
  }
  const reenviar = () => agir(async () => { await reenviarConvite(e.id); await aoMudar(`Convite reenviado para ${nome}.`); }, 'Não foi possível reenviar o convite.');
  async function excluir() {
    if (!(await confirmar(confirmacaoDeExclusao({ status: e.status, falas, entrevistado: e.entrevistado, convidado_em: e.convidado_em })))) return;
    await agir(async () => { await excluirEntrevista(e.id); aoExcluir(); }, 'Não foi possível cancelar.');
  }
  async function encerrar() {
    if (!(await confirmar({ titulo: `Encerrar a entrevista de ${nome}?`, mensagem: `A conversa termina como está, com ${falas} falas, e a Maia gera o resultado. ${primeiroNome} não continua mais esta ligação; se faltar algo, dá para pedir que responda os pontos em aberto depois.`, acao: 'Encerrar e gerar o resultado' }))) return;
    await agir(aoEncerrar, 'Não foi possível encerrar a entrevista.');
  }

  return (
    <div className="page page-estreita">
      {cabecalho}
      {aviso && <p className="notice">{aviso}</p>}
      {erro && <div className="entrevista-erro" role="alert"><span>{erro}</span></div>}
      <div className="cartao gestao-entrevista">
        <div className="gestao-topo">
          <h3 className="sem-margem">Entrevista de {nome}</h3>
          <SeloSituacao entrevista={{ status: e.status, falas, em_ligacao: e.em_ligacao, entrevistado: e.entrevistado, convidado_em: e.convidado_em, convite_enviado_em: e.convite_enviado_em, complemento_pendencias: complemento?.pendencias.length ?? null }} />
        </div>
        <dl className="ficha-resumo">
          {!e.convidado_em && <><dt>Convite</dt><dd>Não houve: {primeiroNome} abriu esta entrevista por conta própria em {dataHora(e.criado_em)}.</dd></>}
          {e.convidado_em && <><dt>Convite</dt><dd>{dataHora(e.convidado_em)}{e.convidador ? `, por ${e.convidador}` : ''}{e.convite_enviado_em ? ` · e-mail enviado em ${dataHora(e.convite_enviado_em)}` : ' · o e-mail não foi enviado'}</dd></>}
          {e.nota_convite && <><dt>Pontos a abordar</dt><dd>“{e.nota_convite}”</dd></>}
          {perguntasExtrasDoContexto(e.contexto).length > 0 && <><dt>Perguntas extras</dt><dd><ul className="ficha-lista extras-do-convite">{perguntasExtrasDoContexto(e.contexto).map((x) => <li key={x.id}>{x.pergunta}</li>)}</ul></dd></>}
          <dt>Conversa</dt>
          <dd>{pendente ? `${primeiroNome} ainda não ligou para a Maia.` : `${e.iniciada_em ? `Começou em ${dataHora(e.iniciada_em)}` : 'Começou'}${falas ? ` · ${falas} falas` : ''}${duracao_s ? ` · ${duracao_s >= 60 ? `${Math.round(duracao_s / 60)} min` : `${Math.round(duracao_s)} s`}` : ''} · pausada, ainda sem resultado.`}</dd>
          {complemento && <><dt>Completar</dt><dd>Está marcado para {primeiroNome} responder {complemento.pendencias.length === 1 ? 'um ponto que ficou' : `${complemento.pendencias.length} pontos que ficaram`} em aberto.</dd></>}
        </dl>
        {complemento && <ul className="ficha-lista">{complemento.pendencias.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        <p className="notice">{arquivada
          ? 'Arquivada, esta entrevista fica só para consulta: não pode ser continuada nem encerrada. Restaure para voltar a usar.'
          : `Como administrador, você vê e gerencia esta entrevista. Só ${primeiroNome} fala com a Maia nela: a conversa fica registrada no nome de quem foi convidado.`}</p>
        <div className="fluxo-acoes">
          {pendente && e.convidado_em && <button type="button" className="btn" disabled={ocupado} onClick={() => void reenviar()} title="Manda o e-mail do convite de novo"><Icone nome="refazer" tamanho={16} />Reenviar convite</button>}
          {complemento && !arquivada && e.turnos.length === complemento.a_partir_do_turno && <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={() => void agir(aoDesistir, 'Não foi possível desfazer.')} title="Fica com o resultado que já existe">Deixar como está</button>}
          {pendente && <button type="button" className="btn btn-ghost btn-excluir" disabled={ocupado} onClick={() => void excluir()} title={e.convidado_em ? 'Cancela o convite' : 'Cancela a entrevista que ainda não começou'}><Icone nome="lixo" tamanho={16} />{e.convidado_em ? 'Cancelar convite' : 'Cancelar entrevista'}</button>}
          {!pendente && !arquivada && temFala && <button type="button" className="btn btn-primary" disabled={ocupado} onClick={() => void encerrar()} title="Termina a conversa como está e gera a descrição e a ficha"><Icone nome="ia" tamanho={16} />Encerrar e gerar o resultado</button>}
        </div>
      </div>
      <ConversaTranscrita e={e} minha={false} aberta titulo="Conversa até agora" />
    </div>
  );
}

/** O cartão "Quem foi entrevistado" aparece quando a análise trouxe a área ou o que a pessoa faz. */
const temCartaoDaPessoa = (e: Entrevista) => !!e.resultado?.entrevistado && !!(e.resultado.entrevistado.area || e.resultado.entrevistado.funcao);

/**
 * A etapa na ficha (decisões 275 e 276): o nome com a situação e o menu de ações, a descrição e as exceções. O que a
 * etapa precisa e o que entrega vão na própria descrição. Quem faz, o que precisa, o que resulta, os sistemas usados
 * e as regras de negócio continuam na ficha e no que a Maia recebe, mas não aparecem como campos separados.
 */
function FichaEtapa({ etapa, acoes, confirmando }: { etapa: Etapa; acoes?: React.ReactNode; confirmando?: boolean }) {
  const lista = (v: string[]) => (v.length === 1 ? <p>{v[0]}</p> : <ul className="ficha-lista">{v.map((x, i) => <li key={i}>{x}</li>)}</ul>);
  return (
    <div className="ficha-etapa">
      <div className="ficha-etapa-topo">
        <h4>{etapa.nome}</h4>
        {acoes}
      </div>
      {/* A situação da etapa fica sempre abaixo do nome, discreta (decisão 278). */}
      {etapa.incluida && !etapa.corrigida
        ? <span className="ficha-situacao feita" title="Incluída por uma pessoa depois da conversa"><Icone nome="check" tamanho={13} />Incluída{etapa.incluida.por ? ` por ${etapa.incluida.por}` : ''} em {new Date(etapa.incluida.em).toLocaleDateString('pt-BR')}</span>
        : etapa.corrigida
        ? <span className="ficha-situacao feita" title="Corrigida depois da conversa: vale sobre o que a Maia escreveu"><Icone nome="check" tamanho={13} />Corrigida{etapa.corrigida.por ? ` por ${etapa.corrigida.por}` : ''} em {new Date(etapa.corrigida.em).toLocaleDateString('pt-BR')}</span>
        : etapa.confirmada
          ? <span className="ficha-situacao feita" title="Conferida por uma pessoa depois da conversa"><Icone nome="check" tamanho={13} />Confirmada{etapa.confirmada.por ? ` por ${etapa.confirmada.por}` : ''} em {new Date(etapa.confirmada.em).toLocaleDateString('pt-BR')}</span>
          : <span className="ficha-situacao">{confirmando ? 'Confirmando…' : 'A confirmar'}</span>}
      {etapa.descricao && <p>{etapa.descricao}</p>}
      {etapa.excecoes.length > 0 && <div className="ficha-caixa fc-excecao"><span className="ficha-rotulo">{etapa.excecoes.length === 1 ? 'Exceção' : 'Exceções'}</span>{lista(etapa.excecoes)}</div>}
    </div>
  );
}

/** O menu de três pontinhos da etapa: confirmar (enquanto falta) e editar, que abre o diálogo da etapa. */
function MenuDaEtapa({ numero, nome, ocupado, aoConfirmar, aoEditar }: { numero: number; nome: string; ocupado: boolean; aoConfirmar?: () => void; aoEditar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const fora = (ev: React.FocusEvent<HTMLElement>, caixa: Element | null) => { if (!caixa?.contains(ev.relatedTarget as Node)) setAberto(false); };
  return (
    <div className="menu ficha-etapa-menu" onKeyDown={(ev) => { if (ev.key === 'Escape' && aberto) { ev.stopPropagation(); setAberto(false); } }}>
      <button type="button" className="btn btn-ghost btn-icon" aria-label={`Ações da etapa ${numero}: ${nome}`} title="Ações da etapa" aria-haspopup="true" aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)} onBlur={(ev) => fora(ev, ev.currentTarget.parentElement)}><Icone nome="mais-acoes" /></button>
      {aberto && (
        <div className="menu-list menu-com-icones" role="menu" onBlur={(ev) => fora(ev, ev.currentTarget)}>
          {aoConfirmar && <button type="button" role="menuitem" disabled={ocupado} onClick={() => { setAberto(false); aoConfirmar(); }}><Icone nome="check" tamanho={18} />Confirmar etapa</button>}
          <button type="button" role="menuitem" onClick={() => { setAberto(false); aoEditar(); }}><Icone nome="editar" tamanho={18} />Editar etapa</button>
        </div>
      )}
    </div>
  );
}

/** Uma lista da etapa num campo de texto: um item por linha. */
const paraLinhas = (v: string[]) => v.join('\n');
const daLinhas = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);

/**
 * Corrigir uma etapa da ficha (decisões 165 e 277): o nome, a descrição e as exceções, como aparecem na tela.
 * Quem faz, entradas, saídas, sistemas e regras ficam como estavam. Só esta etapa muda; a correção fica registrada
 * com o nome de quem corrigiu.
 */
function DialogoEtapa({ numero, etapa, aoSalvar, aoFechar }: { numero: number; etapa: Etapa; aoSalvar: (e: Omit<Etapa, 'corrigida'>) => Promise<void>; aoFechar: () => void }) {
  const [nome, setNome] = useState(etapa.nome);
  const [descricao, setDescricao] = useState(etapa.descricao);
  const [listas, setListas] = useState({ excecoes: paraLinhas(etapa.excecoes) });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const campo = (k: keyof typeof listas, rotulo: string, exemplo: string) => (
    <label className="field">
      <span>{rotulo}</span>
      <textarea rows={2} value={listas[k]} onChange={(ev) => setListas((x) => ({ ...x, [k]: ev.target.value }))} placeholder={exemplo} />
    </label>
  );
  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    setSalvando(true);
    setErro('');
    try {
      await aoSalvar({
        nome: nome.trim(), responsavel: etapa.responsavel, descricao: descricao.trim(),
        entradas: etapa.entradas, saidas: etapa.saidas, ferramentas: etapa.ferramentas, // o que não aparece fica como estava
        regras: etapa.regras, excecoes: daLinhas(listas.excecoes),
      });
    } catch (err) { setErro(msg(err)); setSalvando(false); }
  }
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="etapa-titulo" onClick={() => !salvando && aoFechar()}>
      <form className="dialog dialog-lg dialogo-etapa" onClick={(ev) => ev.stopPropagation()} onSubmit={salvar}>
        <div className="dialogo-etapa-topo">
          <h2 id="etapa-titulo">Editar a etapa {numero}</h2>
          <p className="notice">Corrija o que a Maia entendeu errado.</p>
        </div>
        <label className="field"><span>Nome da etapa</span><input value={nome} onChange={(ev) => setNome(ev.target.value)} maxLength={200} required minLength={2} autoFocus /></label>
        <label className="field"><span>Descrição</span><textarea rows={3} value={descricao} onChange={(ev) => setDescricao(ev.target.value)} maxLength={1500} /></label>
        {campo('excecoes', 'Exceções', 'Uma por linha')}
        <p className="dialogo-etapa-aviso"><Icone nome="info" tamanho={15} />A correção fica registrada com o seu nome, confirma a etapa e passa a valer para o fluxograma gerado a partir desta conversa. A descrição do processo não muda.</p>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={aoFechar} disabled={salvando}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={salvando || nome.trim().length < 2}>{salvando ? 'Salvando…' : 'Salvar correção'}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * Incluir uma etapa que faltou na conversa (decisão 279): o nome, a descrição, as exceções e onde ela entra. Antes de
 * gravar, a Maia confere a etapa. Se algo parecer estranho, ela avisa e a pessoa decide: revisar ou incluir assim mesmo.
 */
function DialogoNovaEtapa({ entrevistaId, etapas, aoIncluir, aoFechar }: {
  entrevistaId: string; etapas: Etapa[];
  aoIncluir: (x: { resultado: ResultadoEntrevista; tem_fluxograma: boolean; processo_id: string | null }) => Promise<void>; aoFechar: () => void;
}) {
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [excecoes, setExcecoes] = useState('');
  const [depoisDe, setDepoisDe] = useState(etapas.length - 1); // no fim, por padrão
  const [fase, setFase] = useState<'editando' | 'conferindo' | 'avisos' | 'salvando'>('editando');
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState('');
  const ocupado = fase === 'conferindo' || fase === 'salvando';
  const dados = () => ({ depois_de: depoisDe, total: etapas.length, etapa: { nome: nome.trim(), descricao: descricao.trim(), excecoes: daLinhas(excecoes) } });
  async function incluir() {
    setFase('salvando');
    try { await aoIncluir(await incluirEtapaNaFicha(entrevistaId, dados())); } catch (err) { setErro(msg(err)); setFase('editando'); }
  }
  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    if (fase === 'avisos') return void incluir(); // a pessoa leu os avisos e quer incluir assim mesmo
    setFase('conferindo');
    try {
      const c = await conferirEtapaDaFicha(entrevistaId, dados());
      if (c.avisos.length) { setAvisos(c.avisos); setFase('avisos'); return; }
    } catch (err) { setErro(msg(err)); setFase('editando'); return; }
    await incluir();
  }
  const mudar = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); if (fase === 'avisos') { setFase('editando'); setAvisos([]); } };
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="nova-etapa-titulo" onClick={() => !ocupado && aoFechar()}>
      <form className="dialog dialog-lg dialogo-etapa" onClick={(ev) => ev.stopPropagation()} onSubmit={enviar}>
        <div className="dialogo-etapa-topo">
          <h2 id="nova-etapa-titulo">Adicionar etapa</h2>
          <p className="notice">Para uma etapa que faltou na conversa.</p>
        </div>
        <label className="field"><span>Nome da etapa</span><input value={nome} onChange={(ev) => mudar(setNome)(ev.target.value)} maxLength={200} required minLength={2} autoFocus disabled={ocupado} /></label>
        <label className="field"><span>Descrição</span><textarea rows={3} value={descricao} onChange={(ev) => mudar(setDescricao)(ev.target.value)} maxLength={1500} disabled={ocupado} /></label>
        <label className="field"><span>Exceções</span><textarea rows={2} value={excecoes} onChange={(ev) => mudar(setExcecoes)(ev.target.value)} placeholder="Uma por linha" disabled={ocupado} /></label>
        <label className="field">
          <span>Posição</span>
          <select value={depoisDe} onChange={(ev) => mudar(setDepoisDe)(Number(ev.target.value))} disabled={ocupado}>
            <option value={-1}>No início</option>
            {etapas.map((x, i) => <option key={i} value={i}>Depois de {i + 1}. {x.nome}</option>)}
          </select>
        </label>
        {fase === 'avisos' && (
          <div className="dialogo-etapa-avisos" role="alert">
            <strong><Icone nome="ia" tamanho={15} />A Maia notou {avisos.length === 1 ? 'um ponto' : `${avisos.length} pontos`}</strong>
            <ul>{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
            <span>Revise a etapa ou inclua como está.</span>
          </div>
        )}
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={aoFechar} disabled={ocupado}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={ocupado || nome.trim().length < 2}>
            {fase === 'conferindo' ? 'A Maia está conferindo…' : fase === 'salvando' ? 'Incluindo…' : fase === 'avisos' ? 'Incluir mesmo assim' : 'Adicionar etapa'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><EntrevistaPage /></Suspense>;
}
