'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { SoAdministradores } from '@/components/SoAdministradores';
import { Anotacoes } from '@/components/demonstracao/Anotacoes';
import { EscolherFotos } from '@/components/demonstracao/EscolherFotos';
import { CHAMADA_NOVA, Ligacao, type Chamada } from '@/components/demonstracao/Ligacao';
import { Rascunho } from '@/components/demonstracao/Rascunho';
import { enviarFoto, excluirTeste, gerarRascunhoDoTeste, guardarConversaDoTeste, listarTestes, obterTeste, registrarFotosDoTeste } from '@/lib/demonstracao';
import { apagarFotos, lerFotos, type FotoGuardada } from '@/lib/demonstracao/fotos-guardadas';
import { LigacaoCancelada, MotorDaDemonstracao, SemMidia, type ConversaGuardada, type EventoDaDemonstracao } from '@/lib/demonstracao/motor';
import { apagarConversaDoTelefone, guardarConversaNoTelefone, guardarFora, lerConversaDoTelefone, lerFora } from '@/lib/demonstracao/no-telefone';
import { TITULO_DO_FIM, conversaPendente, pausaDe, restaS, type BotaoDaPausa } from '@/lib/demonstracao/regras';
import { ROTULO_DA_SITUACAO, aparelhoDe, chaveDaAtividade, relogio, resumoDoTeste, situacaoDe, type Aparelho, type Teste, type TesteNaLista } from '@/lib/demonstracao/tipos';
import { ErroCliente } from '@/lib/fluxogramas';

// Um teste da demonstração com a câmera (protótipo), só administradores. No telefone: o aviso, a ligação com a Maia, a
// pausa (de onde se volta à conversa), a escolha das fotos e o rascunho. No computador: o rascunho, o que o app contou, as
// anotações e a comparação com outro teste da mesma atividade.

const TITULO = 'Demonstração com a câmera';
const LISTA = '/app/laboratorio/demonstracao';
type Tela = 'carregando' | 'antes' | 'ligacao' | 'parada' | 'fotos' | 'enviando' | 'gerando' | 'rascunho';

const AVISO = {
  com_camera: ['A Maia vai ver o que a câmera mostrar. Evite rostos, crachás e documentos. Mostre máquinas paradas. O INCFlow não grava o vídeo: guarda só o texto da conversa e as fotos que você aprovar. A voz e a imagem passam pela OpenAI durante a ligação, e as fotos aprovadas, pela Anthropic.', 'Ao ligar, o telefone pede o microfone e a câmera. A câmera só filma depois que você tocar em Ligar câmera. Não tire o equipamento de proteção para falar com a Maia.'],
  sem_camera: ['A conversa é só por voz. O INCFlow guarda só o texto da conversa. A voz passa pela OpenAI durante a ligação, e o texto, pela Anthropic.', 'Não tire o equipamento de proteção para falar com a Maia.'],
};
const SEM_CONEXAO = 'Sem conexão. Tente de novo.';
/** O navegador descreve a falha de rede em inglês ("Failed to fetch"): a tela diz o que houve e o que fazer. */
const mensagemDe = (e: unknown, reserva: string) => (e instanceof TypeError ? SEM_CONEXAO : e instanceof Error && e.message ? e.message : reserva);
const dolar = (n: number) => `US$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nomeDoTeste = (t: Pick<Teste, 'modo' | 'aparelho'>) => `${t.modo === 'com_camera' ? 'Com câmera' : 'Sem câmera'} · ${t.aparelho === 'Outro' ? 'Computador' : t.aparelho}`;

function PaginaDoTeste() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [teste, setTeste] = useState<Teste | null>(null);
  const [urls, setUrls] = useState<Map<number, string>>(new Map());
  const [guardadas, setGuardadas] = useState<FotoGuardada[]>([]);
  const [fora, setFora] = useState<number[]>([]); // as fotos desmarcadas na escolha
  const [tela, setTela] = useState<Tela>('carregando');
  const [pendente, setPendente] = useState<ConversaGuardada | null>(null); // a conversa que não chegou ao servidor
  const [erro, setErro] = useState<string | null>(null);
  const [erroAoExcluir, setErroAoExcluir] = useState<string | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [semMidia, setSemMidia] = useState(false);
  const [aparelho, setAparelho] = useState<Aparelho>('Outro');
  const [ciente, setCiente] = useState(false);
  const [chamada, setChamada] = useState<Chamada>(CHAMADA_NOVA);
  const [limpo, setLimpo] = useState(false);
  const [outros, setOutros] = useState<TesteNaLista[]>([]);
  const [outro, setOutro] = useState<{ teste: Teste; urls: Map<number, string> } | null>(null);
  const [gerandoAqui, setGerandoAqui] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const motor = useRef<MotorDaDemonstracao | null>(null);
  const ligando = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  /** Lê o teste do servidor e junta o que só este telefone tem: as fotos tiradas e a conversa que a rede não levou. */
  const carregar = useCallback(async () => {
    const [{ teste: doServidor, fotos }, noTelefone] = await Promise.all([obterTeste(id), lerFotos(id)]);
    const local = conversaPendente(doServidor, lerConversaDoTelefone(id));
    if (!local) apagarConversaDoTelefone(id);
    const t: Teste = local ? { ...doServidor, ...local } : doServidor;
    const situacao = situacaoDe(t);
    setTeste(t);
    setPendente(local);
    setAgora(Date.now());
    setUrls(new Map(fotos.map((f) => [f.n, f.url])));
    // Com o rascunho pronto, as fotos que sobraram no telefone não servem mais.
    if (situacao === 'com_rascunho' && noTelefone.length) void apagarFotos(id);
    setGuardadas(situacao === 'com_rascunho' ? [] : noTelefone);
    setTela(situacao === 'com_rascunho' ? 'rascunho' : situacao === 'gerando' ? 'gerando' : t.ligacoes.length || t.turnos.length ? 'parada' : 'antes');
    return t;
  }, [id]);

  useEffect(() => {
    setAparelho(aparelhoDe(navigator.userAgent));
    setFora(lerFora(id));
    // Quem vai comparar dois rascunhos sem saber qual teve câmera abre o teste já assim, pelo endereço.
    setLimpo(new URLSearchParams(location.search).get('limpo') === '1');
    carregar().catch((e) => { if ((e as { status?: number })?.status === 404) setNaoAchou(true); else setErro(mensagemDe(e, 'Não foi possível abrir o teste.')); });
    return () => { void motor.current?.encerrar('pagina'); };
  }, [carregar, id]);

  // O servidor está gerando o rascunho, ou a conversa está acontecendo em outro aparelho: a página acompanha.
  const emAndamento = !!teste && tela === 'parada' && pausaDe({ teste, aparelho, fotosNoTelefone: guardadas.length, agora }).recado === 'em_andamento';
  useEffect(() => {
    if (!(tela === 'gerando' && !gerandoAqui) && !emAndamento) return;
    const cada = setInterval(() => { void carregar().catch(() => {}); }, 4000);
    return () => clearInterval(cada);
  }, [tela, gerandoAqui, emAndamento, carregar]);

  // O teste pode ter mudado em outro lugar (outra aba, o computador): ao voltar para esta página, ela se atualiza.
  useEffect(() => {
    if (tela !== 'antes' && tela !== 'parada') return;
    const aoVoltar = () => { if (!document.hidden && !motor.current && !ligando.current) void carregar().catch(() => {}); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [tela, carregar]);

  // Os outros testes da mesma atividade que já têm rascunho, para comparar lado a lado.
  useEffect(() => {
    if (tela !== 'rascunho' || !teste) return;
    listarTestes().then((todos) => setOutros(todos.filter((t) => t.id !== teste.id && t.situacao === 'com_rascunho' && chaveDaAtividade(t.atividade) === chaveDaAtividade(teste.atividade)))).catch(() => {});
  }, [tela, teste]);

  // Quando a tela muda, quem usa teclado ou leitor de tela volta para o título, e não fica num botão que sumiu.
  const telaAnterior = useRef<Tela>('carregando');
  useEffect(() => {
    if (telaAnterior.current !== 'carregando' && telaAnterior.current !== tela && tela !== 'ligacao' && tela !== 'fotos') titulo.current?.focus();
    telaAnterior.current = tela;
  }, [tela]);

  const aoEvento = useCallback((e: EventoDaDemonstracao) => {
    switch (e.tipo) {
      case 'fase': setChamada((c) => ({ ...c, fase: e.fase })); break;
      case 'fala': setChamada((c) => ({ ...c, fala: e.texto })); break;
      case 'camera': setChamada((c) => ({ ...c, camera: e.ligada })); break;
      case 'microfone': setChamada((c) => ({ ...c, microfone: e.ligado })); break;
      case 'tempo': setChamada((c) => ({ ...c, ligacao_s: e.ligacao_s, resta_s: e.resta_s })); break;
      case 'aviso': setChamada((c) => ({ ...c, avisos: e.ativo ? [...c.avisos.filter((a) => a !== e.aviso), e.aviso] : c.avisos.filter((a) => a !== e.aviso) })); break;
      case 'foto': {
        const { n } = e.foto, url = URL.createObjectURL(e.foto.blob);
        setGuardadas((antes) => [...antes, e.foto]);
        setChamada((c) => ({ ...c, fotos: c.fotos + 1, ultimaFoto: { n, url }, fotoFalhou: null }));
        setTimeout(() => { setChamada((c) => (c.ultimaFoto?.n === n ? { ...c, ultimaFoto: null } : c)); URL.revokeObjectURL(url); }, 2000);
        break;
      }
      case 'foto_falhou':
        setChamada((c) => ({ ...c, fotoFalhou: e.motivo }));
        setTimeout(() => setChamada((c) => (c.fotoFalhou === e.motivo ? { ...c, fotoFalhou: null } : c)), 5000);
        break;
      // A página está fechando no meio da ligação: uma cópia fica no telefone, caso a rede não leve a conversa.
      case 'saida': guardarConversaNoTelefone(id, e.conversa); break;
      case 'fim':
        motor.current = null;
        setTeste((t) => (t ? { ...t, ...e.conversa } : t));
        setAgora(Date.now());
        if (e.salvou) { apagarConversaDoTelefone(id); setPendente(null); }
        else { guardarConversaNoTelefone(id, e.conversa); setPendente(e.conversa); }
        setTela('parada');
        break;
    }
  }, [id]);

  /** Leva ao servidor a conversa que ficou só no telefone. Devolve se o servidor está em dia. */
  async function guardarPendente() {
    if (!pendente) return true;
    try {
      await guardarConversaDoTeste(id, pendente);
      apagarConversaDoTelefone(id);
      setPendente(null);
      setErro(null);
      return true;
    } catch (e) {
      if (e instanceof ErroCliente && e.status === 409) {
        // O servidor não aceita mais esta conversa (o teste mudou em outro lugar): vale o que está guardado lá.
        apagarConversaDoTelefone(id);
        await carregar().catch(() => {});
        setErro(e.message);
      } else setErro('Sem conexão. A conversa está guardada neste telefone. Tente de novo.');
      return false;
    }
  }

  async function ligar() {
    // Um toque só abre uma ligação: o segundo toque, enquanto a primeira abre, não faz nada.
    if (!teste || motor.current || ligando.current) return;
    ligando.current = true;
    setErro(null);
    setSemMidia(false);
    let m: MotorDaDemonstracao | null = null;
    try {
      // A Maia retoma pelo que está no servidor: a conversa que ficou só no telefone vai antes.
      if (!(await guardarPendente())) return;
      setChamada({ ...CHAMADA_NOVA, fotos: guardadas.length, resta_s: restaS(teste) });
      m = new MotorDaDemonstracao({ teste, fotosJaTiradas: guardadas.reduce((maior, f) => Math.max(maior, f.n), 0), video: () => video.current, aoEvento });
      motor.current = m;
      setTela('ligacao');
      await m.iniciar();
    } catch (e) {
      // Só mexe na tela se esta ainda é a ligação da vez.
      if (motor.current !== m) return;
      motor.current = null;
      setTela(teste.ligacoes.length || teste.turnos.length ? 'parada' : 'antes');
      if (e instanceof LigacaoCancelada) return; // a pessoa desistiu: não é erro
      if (e instanceof SemMidia) setSemMidia(true);
      else if (e instanceof DOMException && e.name === 'NotAllowedError') setErro('O microfone não foi liberado. Libere o microfone para este site nas configurações do navegador e tente de novo.');
      else if (e instanceof ErroCliente && e.status === 409) { await carregar().catch(() => {}); setErro(e.message); } // o teste mudou em outro lugar
      else setErro(e instanceof TypeError ? `A ligação não abriu. ${SEM_CONEXAO}` : `A ligação não abriu. ${mensagemDe(e, 'Tente de novo.')}`);
    } finally {
      ligando.current = false;
    }
  }

  const mudarFora = (novas: number[]) => { setFora(novas); guardarFora(id, novas); };

  /** Envia as fotos escolhidas (se houver escolha) e pede o rascunho. Sem `escolhidas`, usa as que já estão no servidor. */
  async function gerar(escolhidas: FotoGuardada[] | null, soAsQueChegaram = false) {
    if (!teste || gerandoAqui) return;
    setErro(null);
    setGerandoAqui(true);
    // Enquanto as fotos sobem, a página não pode fechar: elas ainda estão só neste telefone.
    setTela('enviando');
    try {
      if (pendente) { await guardarConversaDoTeste(id, pendente); apagarConversaDoTelefone(id); setPendente(null); }
      if (escolhidas && teste.modo === 'com_camera') {
        const envios = await registrarFotosDoTeste(id, escolhidas.map((f) => ({ n: f.n, momento_ms: f.momento_ms, quem: f.quem, largura: f.largura, altura: f.altura })));
        const blobs = new Map(escolhidas.map((f) => [f.n, f.blob]));
        for (let i = 0; i < envios.length; i += 3) await Promise.all(envios.slice(i, i + 3).map((e) => enviarFoto(e.url, blobs.get(e.n)!)));
      }
      setTela('gerando');
      await gerarRascunhoDoTeste(id, soAsQueChegaram);
      await apagarFotos(id);
      mudarFora([]);
      await carregar();
    } catch (e) {
      // O teste volta para a pausa, com o que o servidor guardou (inclusive o erro da geração) e as fotos ainda no telefone.
      const t = await carregar().catch(() => { setTela('parada'); return null; });
      // O pedido pode ter caído no caminho com o servidor ainda gerando (ou já com o rascunho pronto): aí não houve erro.
      if (!t || (situacaoDe(t) !== 'gerando' && situacaoDe(t) !== 'com_rascunho')) setErro(mensagemDe(e, 'Não foi possível gerar o rascunho. Tente de novo.'));
    } finally {
      setGerandoAqui(false);
    }
  }

  async function excluir() {
    if (!(await confirmar({ titulo: 'Excluir este teste?', mensagem: 'O texto da conversa e as fotos são apagados. Não dá para desfazer.', acao: 'Excluir', perigo: true }))) return;
    setErroAoExcluir(null);
    try { await excluirTeste(id); await apagarFotos(id); apagarConversaDoTelefone(id); router.push(LISTA); }
    catch (e) { setErroAoExcluir(mensagemDe(e, 'Não foi possível excluir o teste.')); }
  }

  async function comparar(outroId: string) {
    if (!outroId) return setOutro(null);
    setErro(null);
    try { const r = await obterTeste(outroId); setOutro({ teste: r.teste, urls: new Map(r.fotos.map((f) => [f.n, f.url])) }); }
    catch (e) { setErro(mensagemDe(e, 'Não foi possível abrir o outro teste.')); }
  }

  if (naoAchou) return <div className="page page-estreita"><div className="empty"><h2>Teste não encontrado</h2><Link href={LISTA} className="btn btn-primary">Ver os testes</Link></div></div>;
  if (!teste) return <div className="page page-estreita">{erro ? <p className="aviso erro" role="alert">{erro}</p> : <p className="notice">Carregando…</p>}</div>;

  if (tela === 'ligacao') {
    return (
      <Ligacao modo={teste.modo} chamada={chamada} video={video}
        aoLigarCamera={() => void motor.current?.ligarCamera()} aoDesligarCamera={() => void motor.current?.desligarCamera()}
        aoFoto={() => void motor.current?.tirarFoto('pessoa')} aoMicrofone={() => motor.current?.alternarMicrofone()} aoPausar={() => void motor.current?.encerrar('pausa')} />
    );
  }

  const comCamera = teste.modo === 'com_camera', situacao = situacaoDe(teste, agora), noTelefone = aparelho !== 'Outro';
  const pausa = pausaDe({ teste, aparelho, fotosNoTelefone: guardadas.length, agora }), resumo = resumoDoTeste(teste);
  const fim = teste.ligacoes.at(-1)?.fim ?? 'aberta', botoes = [pausa.principal, ...pausa.outros];
  const perdidas = comCamera && !teste.fotos.length ? Math.max(0, teste.contagens.fotos_tiradas - guardadas.length) : 0;
  const cego = limpo && tela === 'rascunho'; // quem compara sem saber qual teste teve câmera não vê o que entrega o modo

  /** Gerar o rascunho fecha a conversa. Com tempo sobrando, a pessoa confirma antes. */
  const confirmaGerar = async () => !pausa.confirmar || confirmar({ titulo: 'Gerar o rascunho?', mensagem: 'Depois do rascunho, não dá para voltar à conversa.', acao: 'Gerar rascunho' });
  async function acionar(b: BotaoDaPausa) {
    if (b === 'voltar') return void ligar();
    if (b === 'escolher_fotos') { setErro(null); return setTela('fotos'); }
    if (b === 'gerar_sem_as_fotos') {
      const mensagem = `As fotos tiradas não estão neste telefone e ficam de fora do rascunho.${pausa.confirmar ? ' Depois do rascunho, não dá para voltar à conversa.' : ''}`;
      if (!(await confirmar({ titulo: 'Gerar sem as fotos?', mensagem, acao: 'Gerar sem as fotos', perigo: true }))) return;
      return void gerar([]);
    }
    if (!(await confirmaGerar())) return;
    if (b === 'gerar_com_as_que_chegaram') void gerar(null, true);
    else void gerar(comCamera ? [] : null);
  }
  const rotulo = (b: BotaoDaPausa) =>
    b === 'voltar' ? (teste.turnos.length ? 'Voltar à conversa' : 'Ligar')
      : b === 'escolher_fotos' ? 'Escolher as fotos'
        : b === 'gerar_sem_as_fotos' ? 'Gerar rascunho sem fotos'
          : situacao === 'erro' ? 'Tentar de novo'
            : b === 'gerar_com_as_que_chegaram' ? 'Gerar com as fotos que chegaram' : comCamera ? 'Gerar rascunho sem fotos' : 'Gerar rascunho';

  return (
    <div className="page page-estreita demo">
      <div className="page-head">
        <div>
          <Link href={LISTA} className="voltar"><Icone nome="voltar" tamanho={16} /> Testes</Link>
          <h1 ref={titulo} tabIndex={-1}>{teste.atividade}</h1>
          {!cego && <p>{nomeDoTeste(teste)} · {ROTULO_DA_SITUACAO[situacao]}</p>}
        </div>
      </div>
      {erro && tela !== 'fotos' && <p className="aviso erro" role="alert">{erro}</p>}
      {semMidia && (
        <p className="aviso erro" role="alert">
          Este navegador não libera o microfone e a câmera. Abra a página no Safari ou no Chrome.
          <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(location.href).catch(() => {})}>Copiar o endereço</button>
        </p>
      )}

      {tela === 'antes' && (noTelefone ? (
        <section className="cartao">
          {AVISO[teste.modo].map((texto) => <p key={texto} className="demo-aviso-texto">{texto}</p>)}
          <label className="demo-ciente"><input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} /> Entendi e quero participar</label>
          <div className="demo-acoes"><button type="button" className="btn btn-primary demo-ligar" disabled={!ciente} onClick={() => void ligar()}>Ligar</button></div>
        </section>
      ) : <p className="aviso">Abra esta página no telefone para conversar com a Maia.</p>)}

      {tela === 'parada' && (
        <section className="cartao">
          <h2>{pausa.recado === 'em_andamento' ? 'Conversa em andamento' : situacao === 'erro' ? 'O rascunho não foi gerado' : TITULO_DO_FIM[fim]}</h2>
          {pausa.recado === 'em_andamento' && <p role="status">A conversa está aberta em outro aparelho ou em outra aba. Se ela caiu, espere um minuto.</p>}
          {situacao === 'erro' && teste.erro && teste.erro !== erro && <p className="aviso erro">{teste.erro}</p>}
          {pendente && <p className="aviso erro">A conversa ainda não foi guardada. <button type="button" className="btn" onClick={() => void guardarPendente()}>Guardar agora</button></p>}
          {comCamera && guardadas.length > 0 && <p>{guardadas.length} {guardadas.length === 1 ? 'foto neste telefone' : 'fotos neste telefone'}.</p>}
          {pausa.recado === 'fotos_em_outro_aparelho'
            ? <p>{noTelefone ? 'As fotos não estão neste telefone. Se a conversa foi feita em outro, abra o teste nele para escolher.' : 'As fotos estão no telefone em que a conversa foi feita. Abra o teste nele para escolher.'}</p>
            : perdidas > 0 && <p>{perdidas} {perdidas === 1 ? 'foto não está mais neste telefone' : 'fotos não estão mais neste telefone'}.</p>}
          {botoes.includes('gerar_com_as_que_chegaram') && <p>{teste.fotos.length === 1 ? 'Uma foto foi escolhida, e este telefone não a tem mais.' : `${teste.fotos.length} fotos foram escolhidas, e este telefone não as tem mais.`} As que foram enviadas entram no rascunho.</p>}
          {pausa.recado === 'no_telefone' && <p className="notice">A conversa continua no telefone.</p>}
          <div className="demo-acoes">
            {pausa.principal && <button type="button" className="btn btn-primary" onClick={() => void acionar(pausa.principal!)}>{rotulo(pausa.principal)}</button>}
            {pausa.outros.map((b) => <button key={b} type="button" className="btn" onClick={() => void acionar(b)}>{rotulo(b)}</button>)}
            {botoes.includes('voltar') && <span className="notice">Restam {Math.ceil(restaS(teste) / 60)} min</span>}
          </div>
        </section>
      )}

      {tela === 'fotos' && (
        <EscolherFotos fotos={guardadas} fora={fora} aoMudar={mudarFora} erro={erro}
          aoGerar={(escolhidas) => void confirmaGerar().then((sim) => { if (sim) void gerar(escolhidas); })} aoVoltar={() => setTela('parada')} />
      )}

      {tela === 'enviando' && (
        <section className="cartao" role="status">
          <h2>Enviando as fotos…</h2>
          <p>Não feche esta página.</p>
        </section>
      )}
      {tela === 'gerando' && (
        <section className="cartao" role="status">
          <h2>Gerando o rascunho…</h2>
          <p>Pode fechar esta página. O rascunho aparece na lista dos testes.</p>
        </section>
      )}

      {tela === 'rascunho' && teste.rascunho && (
        <>
          <div className="demo-leitura">
            <label><input type="checkbox" checked={limpo} onChange={(e) => setLimpo(e.target.checked)} /> Ler sem fotos e sem marcas</label>
            {outros.length > 0 && (
              <label className="field">Comparar com
                <select value={outro?.teste.id ?? ''} onChange={(e) => void comparar(e.target.value)}>
                  <option value="">Nenhum</option>
                  {outros.map((t, i) => <option key={t.id} value={t.id}>{limpo ? `Outro teste ${i + 1}` : nomeDoTeste(t)}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="demo-lado-a-lado" data-dois={outro ? '' : undefined}>
            <div className="cartao">{outro && <h2>{limpo ? 'Este teste' : nomeDoTeste(teste)}</h2>}<Rascunho rascunho={teste.rascunho} fotos={urls} limpo={limpo} /></div>
            {outro?.teste.rascunho && <div className="cartao"><h2>{limpo ? 'O outro teste' : nomeDoTeste(outro.teste)}</h2><Rascunho rascunho={outro.teste.rascunho} fotos={outro.urls} limpo={limpo} /></div>}
          </div>
          {!cego && (
            <section className="cartao">
              <h2>O que o app contou</h2>
              <dl className="demo-contado">
                <div><dt>Duração</dt><dd>{relogio(resumo.duracao_s)}</dd></div>
                <div><dt>Quedas</dt><dd>{resumo.quedas}</dd></div>
                <div><dt>Vezes em que voltou a ligar</dt><dd>{resumo.religadas}</dd></div>
                {comCamera && <div><dt>Câmera ligada</dt><dd>{relogio(resumo.camera_s)}</dd></div>}
                {comCamera && <div><dt>Fotos tiradas</dt><dd>{resumo.fotos_tiradas}, {resumo.fotos_da_maia} pela Maia</dd></div>}
                {comCamera && <div><dt>Fotos aprovadas</dt><dd>{resumo.fotos_aprovadas}</dd></div>}
                {comCamera && <div><dt>Fotos que não saíram</dt><dd>{resumo.fotos_que_nao_sairam}</dd></div>}
                <div><dt>Passos</dt><dd>{resumo.passos}{comCamera ? `, ${resumo.passos_com_foto} com foto` : ''}</dd></div>
                {comCamera && <div><dt>Itens que surgiram da imagem</dt><dd>{resumo.surgiram_da_imagem}</dd></div>}
                {comCamera && resumo.demora_apos_foto_ms !== null && <div><dt>Demora da Maia depois da foto</dt><dd>{(resumo.demora_apos_foto_ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s</dd></div>}
                <div><dt>Consultas recusadas</dt><dd>{resumo.consultas_recusadas}</dd></div>
                <div><dt>Custo da voz</dt><dd>{dolar(resumo.custo_voz_usd)}</dd></div>
                <div><dt>Custo do rascunho</dt><dd>{dolar(teste.custo_analise_usd)}</dd></div>
              </dl>
            </section>
          )}
          {!cego && (
            <section className="cartao">
              <h2>Anotações</h2>
              <Anotacoes id={teste.id} modo={teste.modo} iniciais={teste.anotacoes} aoSalvar={(t) => setTeste(t)} />
            </section>
          )}
        </>
      )}

      {!cego && tela !== 'fotos' && teste.turnos.length > 0 && (
        <details className="cartao demo-conversa">
          <summary>Conversa</summary>
          {teste.turnos.map((t, i) => <p key={i}><span className="conversa-tempo">{relogio((t.inicio_ms ?? 0) / 1000)}</span><strong>{t.quem === 'ia' ? 'Maia' : 'Pessoa'}:</strong> {t.texto}</p>)}
        </details>
      )}
      {tela !== 'enviando' && tela !== 'gerando' && tela !== 'fotos' && (
        <div className="demo-excluir">
          <button type="button" className="btn btn-excluir" onClick={() => void excluir()}><Icone nome="lixo" tamanho={16} /> Excluir teste</button>
          {erroAoExcluir && <p className="aviso erro" role="alert">{erroAoExcluir}</p>}
        </div>
      )}
    </div>
  );
}

export default function Pagina() {
  return <SoAdministradores titulo={TITULO}><PaginaDoTeste /></SoAdministradores>;
}
