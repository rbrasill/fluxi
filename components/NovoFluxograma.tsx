'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { avisar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { listarEntrevistasDoProcesso, quandoFoiAEntrevista, type EntrevistaDoProcesso } from '@/lib/entrevistas';
import { PreviaDoImportado } from '@/components/PreviaDoImportado';
import { OpcaoDasRegras, type RegraRestrita } from '@/components/regra/OpcaoDasRegras';
import { useAoVoltar } from '@/components/processo/janela';
import type { Importado } from '@/lib/importar/index.mjs';
import { TIPOS_DE_FLUXOGRAMA, criar, gerarComIa, transcreverAudio, type BibliotecaDeFormas, type TipoDeFluxograma } from '@/lib/fluxogramas';

// Cria o fluxograma do processo (um por processo, decisão 31): desenhado à mão ou gerado com IA a
// partir de uma descrição, da transcrição ou do áudio de uma reunião, ou das conversas de mapeamento com a Maia sobre
// o processo (decisão 63), junto com as regras confirmadas dele (decisão 319). Gravação de tela não vira fluxograma (decisão 33): ela serve só ao POP. Com
// `substituir`, o processo já tem fluxograma e a IA gera outro no lugar dele (o desenho atual é perdido;
// o aviso fica no diálogo). Também traz o desenho pronto de outra ferramenta (Bizagi, Visio, BPMN ou XPDL), sem IA: a
// conversão roda no navegador, o arquivo não é enviado, e o desenho entra como rascunho (decisões 220 e 224). Nos três
// caminhos a pessoa escolhe se o fluxograma usa a biblioteca do INCFlow ou as formas padrão do draw.io (decisão 223).

type Modo = 'manual' | 'ia' | 'importar';
type ModoVisio = 'bpmn' | 'aparencia';
const LIMITE_IMPORTAR_MB = 30;
const LIMITE_XML = 5_000_000; // o que a API aceita num desenho
// O que o importador aceita, por ferramenta de origem: a pessoa procura pela ferramenta que usa (decisão 224).
const ORIGENS_ACEITAS: { ferramenta: string; arquivos: string; nota?: string }[] = [
  { ferramenta: 'Bizagi Modeler', arquivos: '.bpm' },
  { ferramenta: 'Microsoft Visio', arquivos: '.vsdx, .vsd, .vdx', nota: 'BPMN feito no Visio vira BPMN editável' },
  { ferramenta: 'Lucidchart', arquivos: '.vsdx, .vdx', nota: 'exporte do Lucidchart no formato Visio' },
  { ferramenta: 'BPMN 2.0', arquivos: '.bpmn', nota: 'Camunda, Bonita, Signavio, bpmn.io e outras' },
  { ferramenta: 'XPDL', arquivos: '.xpdl' },
];
const EXTENSOES_IMPORTAR = '.bpm,.bpmn,.xpdl,.xml,.vsdx,.vsd,.vdx';
type Fonte = 'descricao' | 'transcricao' | 'audio' | 'maia';
const FONTES: { id: Fonte; rotulo: string }[] = [
  { id: 'descricao', rotulo: 'Descrever o processo' },
  { id: 'transcricao', rotulo: 'Transcrição' },
  { id: 'audio', rotulo: 'Áudio / vídeo' },
  { id: 'maia', rotulo: 'Conversa com a Maia' },
];
const duracao = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);

const EXTENSOES_TEXTO = ['.txt', '.vtt', '.srt', '.md'];
const SEM_RESTRITAS: RegraRestrita[] = [];

export function NovoFluxograma({ processoId, substituir = false, tipo = 'as_is', modoInicial = 'manual', nomeSugerido = '', bibliotecaAtual, regras = 0, regrasRestritas = SEM_RESTRITAS, aoFechar, aoCriar }: {
  processoId: string;
  substituir?: boolean;
  tipo?: TipoDeFluxograma; // As Is (o padrão) ou To Be (decisão 207)
  modoInicial?: Modo;
  nomeSugerido?: string;
  bibliotecaAtual?: BibliotecaDeFormas; // ao gerar de novo: a escolha que o fluxograma já tem
  regras?: number; // quantas regras confirmadas, sem acesso restrito, o processo tem: são as que a Maia lê (decisão 319)
  regrasRestritas?: RegraRestrita[]; // as regras confirmadas de acesso restrito que a pessoa vê: ficam de fora, a janela avisa e deixa incluir algumas (decisão 320)
  aoFechar: () => void;
  aoCriar: (id: string) => void;
}) {
  const [nome, setNome] = useState(nomeSugerido);
  const [modo, setModo] = useState<Modo>(substituir ? 'ia' : modoInicial);
  const [fonte, setFonte] = useState<Fonte>('descricao');
  const [texto, setTexto] = useState('');
  const [audio, setAudio] = useState<File | null>(null);
  // As conversas com a Maia deste processo que já têm resultado (null enquanto carrega) e as escolhidas.
  const [conversas, setConversas] = useState<EntrevistaDoProcesso[] | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [comRegras, setComRegras] = useState(true);
  const [restritasEscolhidas, setRestritasEscolhidas] = useState<string[]>([]); // vale só para esta geração
  // Conversas que ainda têm etapas a confirmar: ficam fora da lista até alguém confirmar (decisão 166).
  const [aConfirmar, setAConfirmar] = useState<EntrevistaDoProcesso[]>([]);
  // O desenho convertido do arquivo escolhido (null até escolher) e o nome do arquivo.
  const [importado, setImportado] = useState<(Importado & { arquivo: string }) | null>(null);
  // A biblioteca de formas deste fluxograma: a do INCFlow (já vem marcada) ou nenhuma.
  const [comInc, setComInc] = useState(bibliotecaAtual !== 'nenhuma');
  const biblioteca: BibliotecaDeFormas = comInc ? 'inc' : 'nenhuma';
  // BPMN feito no Visio: entra como BPMN (o padrão) ou com a aparência do Visio (decisão 226).
  const [modoVisio, setModoVisio] = useState<ModoVisio>('bpmn');
  // O arquivo escolhido é um BPMN feito no Visio. Fica guardado à parte do desenho convertido: se a troca para a
  // aparência do Visio falhar (o draw.io não respondeu), a escolha continua na tela e dá para voltar ao BPMN.
  const [visioEhBpmn, setVisioEhBpmn] = useState(false);
  const arquivo = useRef<File | null>(null);
  const [etapa, setEtapa] = useState('');
  const [erro, setErro] = useState('');
  const ocupado = etapa !== '';

  // As conversas já vêm todas marcadas, sem limite (decisão 294): o fluxograma do processo junta o que cada pessoa contou.
  // Só as de mapeamento: as de regras de negócio não entram, a Maia lê as regras confirmadas do processo (decisão 319).
  const conhecidas = useRef<Set<string> | null>(null); // as conversas que já apareceram na lista (nulo: ainda não carregou)
  const carregarConversas = useCallback(() => listarEntrevistasDoProcesso(processoId)
      .then((l) => { const comResultado = l.filter((x) => x.finalidade !== 'regras' && x.tem_resultado && !x.em_ligacao && !x.arquivado_em); const prontas = comResultado.filter((x) => !x.etapas_a_confirmar); setAConfirmar(comResultado.filter((x) => x.etapas_a_confirmar > 0)); /* sem a conversa em ligação (decisão 69) nem as arquivadas (decisão 72) */ const antes = conhecidas.current; conhecidas.current = new Set(prontas.map((x) => x.id)); setConversas(prontas); /* na primeira vez, todas marcadas; depois fica o que a pessoa escolheu, e a que acabou de ficar pronta entra marcada */ setMarcadas((m) => prontas.filter((x) => (antes ? m.includes(x.id) || !antes.has(x.id) : true)).map((x) => x.id)); })
      .catch(() => { if (!conhecidas.current) setConversas([]); }), [processoId]);
  useEffect(() => { void carregarConversas(); }, [carregarConversas]);
  // A pessoa confirmou as etapas de uma conversa em outra aba e voltou: a lista se atualiza sozinha.
  useAoVoltar(() => { if (!ocupado && conhecidas.current) void carregarConversas(); });
  const alternar = (id: string) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  async function lerArquivoTexto(f: File) {
    setTexto(await f.text());
  }

  // Converte assim que o arquivo é escolhido: a pessoa confere o desenho e os avisos antes de criar.
  async function escolherArquivo(f: File | null, com: BibliotecaDeFormas = biblioteca, visio: ModoVisio = modoVisio) {
    setErro('');
    setImportado(null);
    arquivo.current = f;
    if (!f) return;
    if (f.size > LIMITE_IMPORTAR_MB * 1024 * 1024) return setErro(`O arquivo tem ${(f.size / 1024 / 1024).toFixed(0)} MB e o limite é ${LIMITE_IMPORTAR_MB} MB.`);
    setEtapa('Convertendo o desenho…');
    try {
      const [{ importar }, { gerarXml }, { desenharVisio }] = await Promise.all([import('@/lib/importar/index.mjs'), import('@/lib/fluxo/gerar-xml'), import('@/lib/visio-drawio')]);
      const r = await importar(await f.arrayBuffer(), f.name, {
        organizar: (fluxo) => gerarXml(fluxo, { biblioteca: com }),
        desenharVisio: (dados) => { setEtapa('Abrindo o arquivo do Visio no draw.io… (pode levar até 1 minuto)'); return desenharVisio(dados); },
        visio,
      });
      if (r.xml.length > LIMITE_XML) throw new Error('O desenho convertido ficou grande demais para o INCFlow. Divida o processo em diagramas menores e importe um de cada vez.');
      setImportado({ ...r, arquivo: f.name });
      setVisioEhBpmn(!!r.visioBpmn);
      if (!nome.trim() && r.nome) setNome(r.nome);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'O arquivo não pôde ser convertido.');
    } finally {
      setEtapa('');
    }
  }

  function trocarModoVisio(m: ModoVisio) {
    setModoVisio(m);
    if (arquivo.current) void escolherArquivo(arquivo.current, biblioteca, m);
  }

  // O arquivo sem desenho é organizado com o visual da escolha: trocar a biblioteca converte de novo.
  function trocarBiblioteca(usar: boolean) {
    setComInc(usar);
    // O desenho do Visio não depende da biblioteca: não há por que converter de novo.
    if (modo === 'importar' && arquivo.current && importado?.ferramenta !== 'visio') void escolherArquivo(arquivo.current, usar ? 'inc' : 'nenhuma');
  }

  // O desenho gerado abre no editor; decisão que veio com um caminho só é avisada por cima dele (decisão 259).
  function abrirGerado(f: { id: string; decisoes_incompletas?: string[] }) {
    aoCriar(f.id);
    const d = f.decisoes_incompletas ?? [];
    if (!d.length) return;
    const perguntas = d.map((p) => `"${p}"`).join(', ');
    void avisar(
      d.length === 1 ? 'Uma decisão ficou com um caminho só' : `${d.length} decisões ficaram com um caminho só`,
      d.length === 1 ? `Complete no desenho o outro caminho da decisão ${perguntas}` : `Complete no desenho o outro caminho destas decisões: ${perguntas}`,
    );
  }

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      if (modo === 'manual') {
        setEtapa('Criando…');
        const f = await criar(nome.trim() || 'Fluxograma do processo', '', 'manual', processoId, tipo, biblioteca);
        return aoCriar(f.id);
      }
      if (modo === 'importar') {
        if (!importado) return;
        setEtapa('Criando…');
        const f = await criar(nome.trim() || importado.nome || 'Fluxograma do processo', importado.xml, 'manual', processoId, tipo, biblioteca);
        return aoCriar(f.id);
      }
      if (fonte === 'maia') {
        setEtapa(`A Maia está lendo ${marcadas.length === 1 ? 'a conversa' : `as ${marcadas.length} conversas`} e montando o fluxograma… (pode levar alguns minutos)`);
        const f = await gerarComIa({ entrevistas: marcadas, regras: comRegras && regras > 0, regras_restritas: restritasEscolhidas.filter((id) => regrasRestritas.some((r) => r.id === id)), origem: 'entrevista', nome: nome.trim() || undefined, processo_id: processoId, substituir, tipo, biblioteca });
        return abrirGerado(f);
      }
      let conteudo = texto;
      if (fonte === 'audio') {
        if (!audio) throw new Error('Escolha um arquivo de áudio ou vídeo.');
        conteudo = await transcreverAudio(audio, setEtapa, processoId);
      }
      setEtapa('A Maia está montando o fluxograma… (pode levar alguns minutos)');
      const f = await gerarComIa({ texto: conteudo, origem: fonte === 'descricao' ? 'descricao' : 'transcricao', nome: nome.trim() || undefined, processo_id: processoId, substituir, tipo, biblioteca });
      abrirGerado(f);
    } catch (e) {
      setEtapa('');
      setErro(e instanceof Error ? e.message : 'Algo deu errado.');
    }
  }

  const podeEnviar = modo === 'importar' ? !!importado : modo !== 'ia' || (fonte === 'maia' ? marcadas.length > 0 : fonte === 'audio' ? !!audio : texto.trim().length >= 30);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="novo-titulo" onClick={() => !ocupado && aoFechar()}>
      <form className="dialog dialog-lg" onClick={(e) => e.stopPropagation()} onSubmit={confirmar}>
        <h2 id="novo-titulo">{substituir ? 'Gerar o fluxograma de novo com a Maia' : 'Fluxograma do processo'}<span className={`fluxo-etiqueta etiqueta-no-titulo ${tipo === 'to_be' ? 'etiqueta-to-be' : 'etiqueta-as-is'}`}>{TIPOS_DE_FLUXOGRAMA[tipo].rotulo}</span></h2>
        {substituir && <p className="aviso">O desenho atual será substituído pelo que a Maia gerar. Se quiser só ajustar, abra o fluxograma e edite.</p>}
        <label className="field">
          <span>Nome{modo !== 'manual' && <span className="opcional"> (opcional)</span>}</span>
          <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder={modo === 'ia' ? 'Em branco, a Maia sugere um nome' : modo === 'importar' ? 'Em branco, o nome vem do arquivo' : 'Nome do fluxograma'} disabled={ocupado} />
        </label>

        {!substituir && (
          <div className="options options-3">
            <button type="button" className="option" aria-pressed={modo === 'manual'} onClick={() => setModo('manual')} disabled={ocupado}>
              <strong>Desenhar</strong><span>{comInc ? 'Do zero, com a Biblioteca de Processos.' : 'Do zero, com as formas padrão do draw.io.'}</span>
            </button>
            <button type="button" className="option" aria-pressed={modo === 'ia'} onClick={() => setModo('ia')} disabled={ocupado}>
              <strong><Icone nome="ia" tamanho={14} /> Gerar com a Maia</strong>
              <span>A partir de uma descrição, de uma reunião (transcrição ou áudio) ou das conversas com ela.</span>
            </button>
            <button type="button" className="option" aria-pressed={modo === 'importar'} onClick={() => setModo('importar')} disabled={ocupado}>
              <strong>Importar arquivo</strong><span>Um desenho pronto do Bizagi, do Visio ou em BPMN.</span>
            </button>
          </div>
        )}

        {modo === 'importar' && (
          <div className="ia-box">
            <label className="drop">
              <input type="file" accept={EXTENSOES_IMPORTAR} aria-describedby="origens-aceitas" onChange={(e) => { setModoVisio('bpmn'); setVisioEhBpmn(false); void escolherArquivo(e.target.files?.[0] || null, biblioteca, 'bpmn'); }}
                // Escolher de novo o mesmo arquivo (depois de um erro, por exemplo) também converte: sem isto, o navegador não avisa.
                onClick={(e) => { e.currentTarget.value = ''; }} disabled={ocupado} />
              <Icone nome="fluxo" tamanho={28} />
              <strong>{importado ? importado.arquivo : 'Escolha o arquivo do fluxograma'}</strong>
              <span>{importado ? `Arquivo de ${importado.origem}` : `Até ${LIMITE_IMPORTAR_MB} MB · convertido aqui no seu navegador, sem passar pela Maia`}</span>
            </label>
            {!importado && (
              <div className="origens-aceitas" id="origens-aceitas">
                <strong>Arquivos aceitos</strong>
                <ul>
                  {ORIGENS_ACEITAS.map((o) => (
                    <li key={o.ferramenta}><span className="origem-ferramenta">{o.ferramenta}</span><span className="origem-arquivos">{o.arquivos}</span>{o.nota && <span className="origem-nota">{o.nota}</span>}</li>
                  ))}
                </ul>
              </div>
            )}
            {visioEhBpmn && (
              <fieldset className="modo-visio" disabled={ocupado}>
                <legend>O desenho é um BPMN feito no Visio. Como trazer?</legend>
                <label className="opcao-biblioteca">
                  <input type="radio" name="modo-visio" checked={modoVisio === 'bpmn'} onChange={() => trocarModoVisio('bpmn')} />
                  <span><strong>Como BPMN (recomendado)</strong><small>Tarefas, decisões, eventos, pools e raias viram elementos BPMN editáveis, nas posições do original.</small></span>
                </label>
                <label className="opcao-biblioteca">
                  <input type="radio" name="modo-visio" checked={modoVisio === 'aparencia'} onChange={() => trocarModoVisio('aparencia')} />
                  <span><strong>Com a aparência do Visio</strong><small>As formas ficam iguais às do Visio, mas não viram elementos BPMN.</small></span>
                </label>
              </fieldset>
            )}
            {importado && (
              <>
                <PreviaDoImportado xml={importado.xml} />
                <p className="notice">
                  {importado.formas} {importado.formas === 1 ? 'forma' : 'formas'} e {importado.setas} {importado.setas === 1 ? 'seta' : 'setas'}
                  {importado.paginas > 1 ? `, em ${importado.paginas} páginas (uma por ${importado.ferramenta === 'visio' ? 'página' : 'diagrama'} do arquivo)` : ''}. O desenho entra como rascunho e pode ser editado; nada é publicado.
                  {importado.modoVisio === 'aparencia' && ' As formas mantêm a aparência do Visio.'}
                </p>
                {importado.avisos.length > 0 && (
                  <div className="aviso avisos-importacao">
                    <strong>{importado.avisos.length === 1 ? 'Um ponto não veio igual ao original' : `${importado.avisos.length} pontos não vieram iguais ao original`}</strong>
                    <ul>{importado.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {modo === 'ia' && (
          <div className="ia-box">
            <div className="segmented fontes-ia" role="tablist">
              {FONTES.map((f) => (
                <button key={f.id} type="button" role="tab" aria-selected={fonte === f.id} onClick={() => setFonte(f.id)} disabled={ocupado}>
                  {f.id === 'maia' && <Icone nome="microfone" tamanho={14} />}{f.rotulo}
                </button>
              ))}
            </div>
            {fonte === 'maia' ? (
              <>
                {conversas === null && <p className="notice">Carregando as conversas…</p>}
                {conversas && aConfirmar.length > 0 && (
                  <div className="aviso conversas-a-confirmar">
                    <strong>{aConfirmar.length === 1 ? '1 conversa espera a confirmação das etapas' : `${aConfirmar.length} conversas esperam a confirmação das etapas`}</strong>
                    <span>O fluxograma só é gerado a partir de uma conversa quando todas as etapas descritas pela Maia estão confirmadas. Abra a conversa, confira as etapas e confirme:</span>
                    <ul>
                      {aConfirmar.map((c) => (
                        <li key={c.id}><a href={`/app/entrevistas/${c.id}`} target="_blank" rel="noreferrer">{c.entrevistado ?? 'Pessoa entrevistada'}</a> · {c.etapas_a_confirmar === 1 ? '1 etapa a confirmar' : `${c.etapas_a_confirmar} etapas a confirmar`}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {conversas?.length === 0 && aConfirmar.length === 0 && <p className="notice">Este processo ainda não tem conversa de mapeamento concluída com a Maia. Convide quem executa o processo na seção “Entrevistas com a Maia”; quando a conversa terminar, ela aparece aqui.</p>}
                {conversas && conversas.length > 0 && (
                  <>
                    <div className="lista-pessoas conversas-fluxo" role="group" aria-label="Conversas com a Maia deste processo">
                      {conversas.map((c) => {
                        const marcada = marcadas.includes(c.id);
                        return (
                          <label key={c.id} className={`pessoa-opcao${marcada ? ' marcada' : ''}`}>
                            <input type="checkbox" checked={marcada} disabled={ocupado} onChange={() => alternar(c.id)} />
                            <span className="pessoa-opcao-nome"><span>{c.entrevistado ?? 'Pessoa entrevistada'}</span><small>{quandoFoiAEntrevista(c)}{c.duracao_s ? ` · ${duracao(c.duracao_s)}` : ''}</small></span>
                            {c.pendencias > 0 && <span className="pessoa-opcao-aviso">{c.pendencias} em aberto</span>}
                          </label>
                        );
                      })}
                    </div>
                    {/* As regras confirmadas do processo, no lugar das conversas de regras de negócio (decisão 319). */}
                    <div className="lista-pessoas conversas-fluxo fontes-extras">
                      <OpcaoDasRegras disponiveis={regras} restritas={regrasRestritas} escolhidas={restritasEscolhidas} aoEscolher={setRestritasEscolhidas} ajuda="Ajudam nas decisões do desenho" marcada={comRegras} aoMudar={() => setComRegras((x) => !x)} desligada={ocupado} />
                    </div>
                  </>
                )}
              </>
            ) : fonte !== 'audio' ? (
              <>
                <textarea
                  className="texto-ia"
                  rows={8}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  disabled={ocupado}
                  placeholder={
                    fonte === 'descricao'
                      ? 'Descreva o processo em ordem: quem inicia, o que cada área faz, as decisões (se aprovado…, se não…) e como termina.'
                      : 'Cole aqui a transcrição de uma reunião sobre o processo (Teams, Meet, Zoom…).'
                  }
                />
                {fonte === 'transcricao' && (
                  <label className="arquivo">
                    <input type="file" accept={EXTENSOES_TEXTO.join(',')} onChange={(e) => e.target.files?.[0] && lerArquivoTexto(e.target.files[0])} disabled={ocupado} />
                    ou carregar arquivo ({EXTENSOES_TEXTO.join(', ')})
                  </label>
                )}
              </>
            ) : (
              <label className="drop">
                <input type="file" accept="audio/*,video/*" onChange={(e) => setAudio(e.target.files?.[0] || null)} disabled={ocupado} />
                <Icone nome="gravacao" tamanho={28} />
                <strong>{audio ? audio.name : 'Escolha a gravação da reunião'}</strong>
                <span>{audio ? `${(audio.size / 1024 / 1024).toFixed(1)} MB · ` : ''}MP3, M4A, WAV, MP4… até 50 MB</span>
              </label>
            )}
          </div>
        )}

        <label className="opcao-biblioteca">
          <input type="checkbox" checked={comInc} onChange={(e) => trocarBiblioteca(e.target.checked)} disabled={ocupado} aria-describedby="biblioteca-ajuda" />
          <span>
            <strong>Usar a biblioteca do INCFlow</strong>
            <small id="biblioteca-ajuda">
              {comInc
                ? modo === 'importar' && importado?.ferramenta === 'visio'
                  ? 'O desenho do Visio não muda. O painel do editor abre com a Biblioteca de Processos, para o que você desenhar depois.'
                  : 'Desmarque esta opção para utilizar as formas padrão e personalizar os diagramas com a identidade visual da sua organização.'
                : modo === 'importar'
                  ? importado?.avisos.some((a) => a.includes('organizado automaticamente'))
                    ? 'O desenho é organizado com as formas BPMN padrão, em preto e branco, e o painel do editor mostra só as formas do draw.io.'
                    : 'O painel do editor mostra só as formas padrão do draw.io. O desenho importado não muda.'
                  : modo === 'ia'
                    ? 'A Maia desenha com as formas BPMN padrão, em preto e branco, e o painel do editor mostra só as formas do draw.io.'
                    : 'O painel do editor mostra só as formas padrão do draw.io, sem as cores e a fonte do INCFlow.'}
            </small>
          </span>
        </label>

        {erro && <p className="form-erro" role="alert">{erro}</p>}
        {etapa && <p className="form-etapa" role="status"><span className="spinner" />{etapa}</p>}

        <div className="dialog-actions ia-acoes">
          {/* Só quando há o que escolher: com uma conversa, a contagem não diz nada. */}
          {modo === 'ia' && fonte === 'maia' && conversas && conversas.length > 1 && (
            <p className="notice nota-das-conversas" aria-live="polite">
              <b>{marcadas.length === 1 ? '1 conversa marcada' : `${marcadas.length} conversas marcadas`}</b>
            </p>
          )}
          <button type="button" className="btn" onClick={aoFechar} disabled={ocupado}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={ocupado || !podeEnviar}>
            {substituir ? 'Substituir fluxograma' : modo === 'ia' ? 'Gerar fluxograma' : modo === 'importar' ? 'Importar e abrir' : 'Criar e abrir'}
          </button>
        </div>
      </form>
    </div>
  );
}
