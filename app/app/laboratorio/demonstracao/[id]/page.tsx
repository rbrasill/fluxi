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
import { MotorDaDemonstracao, SemMidia, type ConversaGuardada, type EventoDaDemonstracao } from '@/lib/demonstracao/motor';
import { TITULO_DO_FIM, podeLigar, proximaAcao, restaS } from '@/lib/demonstracao/regras';
import { ROTULO_DA_SITUACAO, aparelhoDe, chaveDaAtividade, relogio, resumoDoTeste, situacaoDe, type Aparelho, type FimDaLigacao, type Teste, type TesteNaLista } from '@/lib/demonstracao/tipos';

// Um teste da demonstração com a câmera (protótipo), só administradores. No telefone: o aviso, a ligação com a Maia, a
// pausa (de onde se volta à conversa), a escolha das fotos e o rascunho. No computador: o rascunho, o que o app contou, as
// anotações e a comparação com outro teste da mesma atividade.

const TITULO = 'Demonstração com a câmera';
const LISTA = '/app/laboratorio/demonstracao';
type Tela = 'carregando' | 'antes' | 'ligacao' | 'parada' | 'fotos' | 'gerando' | 'rascunho';

const AVISO = {
  com_camera: ['A Maia vai ver o que a câmera mostrar. Evite rostos, crachás e documentos. Mostre máquinas paradas. O INCFlow não grava o vídeo: guarda só o texto da conversa e as fotos que você aprovar. A voz e a imagem passam pela OpenAI durante a ligação, e as fotos aprovadas, pela Anthropic.', 'Ao ligar, o telefone pede o microfone e a câmera. A câmera só filma quando você ligar. Não tire o equipamento de proteção para falar com a Maia.'],
  sem_camera: ['A conversa é só por voz. O INCFlow guarda só o texto da conversa. A voz passa pela OpenAI durante a ligação, e o texto, pela Anthropic.', 'Não tire o equipamento de proteção para falar com a Maia.'],
};
const mensagemDe = (e: unknown, reserva: string) => (e instanceof Error && e.message ? e.message : reserva);
const dolar = (n: number) => `US$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nomeDoTeste = (t: Pick<Teste, 'modo' | 'aparelho'>) => `${t.modo === 'com_camera' ? 'Com câmera' : 'Sem câmera'} · ${t.aparelho === 'Outro' ? 'Computador' : t.aparelho}`;

function PaginaDoTeste() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [teste, setTeste] = useState<Teste | null>(null);
  const [urls, setUrls] = useState<Map<number, string>>(new Map());
  const [guardadas, setGuardadas] = useState<FotoGuardada[]>([]);
  const [tela, setTela] = useState<Tela>('carregando');
  const [fim, setFim] = useState<FimDaLigacao | 'aberta'>('aberta');
  const [pendente, setPendente] = useState<ConversaGuardada | null>(null); // a conversa que não chegou ao servidor
  const [erro, setErro] = useState<string | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [semMidia, setSemMidia] = useState(false);
  const [aparelho, setAparelho] = useState<Aparelho>('Outro');
  const [ciente, setCiente] = useState(false);
  const [chamada, setChamada] = useState<Chamada>(CHAMADA_NOVA);
  const [limpo, setLimpo] = useState(false);
  const [outros, setOutros] = useState<TesteNaLista[]>([]);
  const [outro, setOutro] = useState<{ teste: Teste; urls: Map<number, string> } | null>(null);
  const motor = useRef<MotorDaDemonstracao | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const gerandoAqui = useRef(false);

  const carregar = useCallback(async () => {
    const [{ teste: t, fotos }, noTelefone] = await Promise.all([obterTeste(id), lerFotos(id)]);
    const situacao = situacaoDe(t);
    setTeste(t);
    setUrls(new Map(fotos.map((f) => [f.n, f.url])));
    // Com o rascunho pronto, as fotos que sobraram no telefone não servem mais.
    if (situacao === 'com_rascunho' && noTelefone.length) void apagarFotos(id);
    setGuardadas(situacao === 'com_rascunho' ? [] : noTelefone);
    setFim(t.ligacoes.at(-1)?.fim ?? 'aberta');
    setTela(situacao === 'com_rascunho' ? 'rascunho' : situacao === 'gerando' ? 'gerando' : t.ligacoes.length || t.turnos.length ? 'parada' : 'antes');
    return t;
  }, [id]);

  useEffect(() => {
    setAparelho(aparelhoDe(navigator.userAgent));
    carregar().catch((e) => { if ((e as { status?: number })?.status === 404) setNaoAchou(true); else setErro(mensagemDe(e, 'Não foi possível abrir o teste.')); });
    return () => { void motor.current?.encerrar('pagina'); };
  }, [carregar]);

  // Um rascunho pedido em outra aba ou antes de a página recarregar: espera o resultado.
  useEffect(() => {
    if (tela !== 'gerando' || gerandoAqui.current) return;
    const cada = setInterval(() => { void carregar().catch(() => {}); }, 4000);
    return () => clearInterval(cada);
  }, [tela, carregar]);

  // Os outros testes da mesma atividade que já têm rascunho, para comparar lado a lado.
  useEffect(() => {
    if (tela !== 'rascunho' || !teste) return;
    listarTestes().then((todos) => setOutros(todos.filter((t) => t.id !== teste.id && t.situacao === 'com_rascunho' && chaveDaAtividade(t.atividade) === chaveDaAtividade(teste.atividade)))).catch(() => {});
  }, [tela, teste]);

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
      case 'fim':
        motor.current = null;
        setTeste((t) => (t ? { ...t, ...e.conversa } : t));
        setFim(e.motivo);
        if (!e.salvou) setPendente(e.conversa);
        setTela('parada');
        break;
    }
  }, []);

  async function guardarPendente() {
    if (!pendente) return true;
    try { await guardarConversaDoTeste(id, pendente); setPendente(null); return true; }
    catch { setErro('Sem conexão. A conversa está neste telefone: tente de novo.'); return false; }
  }

  async function ligar() {
    if (!teste || motor.current) return;
    setErro(null);
    setSemMidia(false);
    // A Maia retoma pelo que está no servidor: a conversa que ficou só no telefone vai antes.
    if (!(await guardarPendente())) return;
    setChamada({ ...CHAMADA_NOVA, fotos: guardadas.length, resta_s: restaS(teste) });
    const m = new MotorDaDemonstracao({ teste, fotosJaTiradas: guardadas.reduce((maior, f) => Math.max(maior, f.n), 0), video: () => video.current, aoEvento });
    motor.current = m;
    setTela('ligacao');
    try {
      await m.iniciar();
    } catch (e) {
      motor.current = null;
      setTela(teste.ligacoes.length || teste.turnos.length ? 'parada' : 'antes');
      if (e instanceof SemMidia) setSemMidia(true);
      else setErro(e instanceof DOMException && e.name === 'NotAllowedError' ? 'O microfone não foi liberado. Libere o microfone para este site nas configurações do navegador e tente de novo.' : `A ligação não abriu. ${mensagemDe(e, '')}`.trim());
    }
  }

  /** Envia as fotos escolhidas (se houver escolha) e pede o rascunho. Sem `escolhidas`, usa as que já estão no servidor. */
  async function gerar(escolhidas: FotoGuardada[] | null, soAsQueChegaram = false) {
    if (!teste) return;
    setErro(null);
    gerandoAqui.current = true;
    setTela('gerando');
    try {
      if (pendente) { await guardarConversaDoTeste(id, pendente); setPendente(null); }
      if (escolhidas && teste.modo === 'com_camera') {
        const envios = await registrarFotosDoTeste(id, escolhidas.map((f) => ({ n: f.n, momento_ms: f.momento_ms, quem: f.quem, largura: f.largura, altura: f.altura })));
        const blobs = new Map(escolhidas.map((f) => [f.n, f.blob]));
        for (let i = 0; i < envios.length; i += 3) await Promise.all(envios.slice(i, i + 3).map((e) => enviarFoto(e.url, blobs.get(e.n)!)));
      }
      await gerarRascunhoDoTeste(id, soAsQueChegaram);
      await apagarFotos(id);
      await carregar();
    } catch (e) {
      // O teste volta para a pausa, com o que o servidor guardou (inclusive o erro da geração) e as fotos ainda no telefone.
      await carregar().catch(() => setTela('parada'));
      setErro(mensagemDe(e, 'Não foi possível gerar o rascunho. Tente de novo.'));
    } finally {
      gerandoAqui.current = false;
    }
  }

  async function excluir() {
    if (!(await confirmar({ titulo: 'Excluir este teste?', mensagem: 'O texto da conversa e as fotos são apagados. Não dá para desfazer.', acao: 'Excluir', perigo: true }))) return;
    setErro(null);
    try { await excluirTeste(id); await apagarFotos(id); router.push(LISTA); }
    catch (e) { setErro(mensagemDe(e, 'Não foi possível excluir o teste.')); }
  }

  async function comparar(outroId: string) {
    if (!outroId) return setOutro(null);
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

  const comCamera = teste.modo === 'com_camera', situacao = situacaoDe(teste), noTelefone = aparelho !== 'Outro';
  const acao = proximaAcao(teste, guardadas.length), liga = podeLigar(teste, aparelho), resumo = resumoDoTeste(teste);
  const perdidas = comCamera && !teste.fotos.length ? Math.max(0, teste.contagens.fotos_tiradas - guardadas.length) : 0;

  return (
    <div className="page page-estreita demo">
      <div className="page-head">
        <div>
          <Link href={LISTA} className="voltar"><Icone nome="voltar" tamanho={16} /> Testes</Link>
          <h1>{teste.atividade}</h1>
          {!(limpo && tela === 'rascunho') && <p>{nomeDoTeste(teste)} · {ROTULO_DA_SITUACAO[situacao]}</p>}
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
          <h2>{situacao === 'erro' ? 'O rascunho não foi gerado' : TITULO_DO_FIM[fim]}</h2>
          {situacao === 'erro' && teste.erro && teste.erro !== erro && <p className="aviso erro">{teste.erro}</p>}
          {pendente && <p className="aviso erro">A conversa ainda não foi guardada. <button type="button" className="btn" onClick={() => void guardarPendente()}>Guardar agora</button></p>}
          {comCamera && guardadas.length > 0 && <p>{guardadas.length} {guardadas.length === 1 ? 'foto neste telefone' : 'fotos neste telefone'}.</p>}
          {perdidas > 0 && <p>{perdidas} {perdidas === 1 ? 'foto não está mais neste telefone' : 'fotos não estão mais neste telefone'}.</p>}
          {acao === 'gerar_com_as_que_chegaram' && <p>{teste.fotos.length === 1 ? 'Uma foto foi escolhida, e este telefone não a tem mais.' : `${teste.fotos.length} fotos foram escolhidas, e este telefone não as tem mais.`} As que foram enviadas entram no rascunho.</p>}
          {!noTelefone && <p className="notice">A conversa continua no telefone.</p>}
          <div className="demo-acoes">
            {situacao === 'erro' && <button type="button" className="btn btn-primary" onClick={() => void gerar(null)}>Tentar de novo</button>}
            {acao === 'escolher_fotos' && <button type="button" className={situacao === 'erro' ? 'btn' : 'btn btn-primary'} onClick={() => { setErro(null); setTela('fotos'); }}>Escolher as fotos</button>}
            {acao === 'gerar' && situacao !== 'erro' && <button type="button" className="btn btn-primary" onClick={() => void gerar(comCamera ? [] : null)}>{comCamera ? 'Gerar rascunho sem fotos' : 'Gerar rascunho'}</button>}
            {acao === 'gerar_com_as_que_chegaram' && <button type="button" className={situacao === 'erro' ? 'btn' : 'btn btn-primary'} onClick={() => void gerar(null, true)}>Gerar com as fotos que chegaram</button>}
            {liga && <button type="button" className={acao === 'nada' ? 'btn btn-primary' : 'btn'} onClick={() => void ligar()}>{teste.turnos.length ? 'Voltar à conversa' : 'Ligar'}</button>}
            {liga && <span className="notice">Restam {Math.ceil(restaS(teste) / 60)} min</span>}
          </div>
        </section>
      )}

      {tela === 'fotos' && <EscolherFotos fotos={guardadas} erro={erro} aoGerar={(escolhidas) => void gerar(escolhidas)} aoVoltar={() => setTela('parada')} />}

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
          <section className="cartao">
            <h2>Anotações</h2>
            <Anotacoes id={teste.id} modo={teste.modo} iniciais={teste.anotacoes} aoSalvar={(t) => setTeste(t)} />
          </section>
        </>
      )}

      {tela !== 'fotos' && teste.turnos.length > 0 && (
        <details className="cartao demo-conversa">
          <summary>Conversa</summary>
          {teste.turnos.map((t, i) => <p key={i}><span className="conversa-tempo">{relogio((t.inicio_ms ?? 0) / 1000)}</span><strong>{t.quem === 'ia' ? 'Maia' : 'Pessoa'}:</strong> {t.texto}</p>)}
        </details>
      )}
      {tela !== 'gerando' && tela !== 'fotos' && <div><button type="button" className="btn btn-excluir" onClick={() => void excluir()}><Icone nome="lixo" tamanho={16} /> Excluir teste</button></div>}
    </div>
  );
}

export default function Pagina() {
  return <SoAdministradores titulo={TITULO}><PaginaDoTeste /></SoAdministradores>;
}
