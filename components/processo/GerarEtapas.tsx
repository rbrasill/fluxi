'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErroCliente } from '@/lib/fluxogramas';
import { confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { OpcaoDasRegras, type RegraRestrita } from '@/components/regra/OpcaoDasRegras';
import { listarEntrevistasDoProcesso, quandoFoiAEntrevista, type EntrevistaDoProcesso } from '@/lib/entrevistas';
import { textoPuro } from '@/lib/pop/texto-rico';
import { comRespostas, equipeDaAtividade, ondeDaAtividade, type EtapaDoProcesso, type EtapasGuardadas, type OpcaoDaDivergencia, type PropostaDeEtapas } from '@/lib/processo/etapas';
import { atualizarProcesso, gerarEtapas } from '@/lib/processos';
import { gravarEtapas } from './gravar';
import { useAoVoltar, useJanela } from './janela';

// A Maia monta as etapas do processo (decisão 299), em dois momentos: a pessoa escolhe as fontes e, com a proposta pronta,
// responde onde as conversas não concordam e decide se troca a descrição. Só então as etapas são salvas.

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** "Etapa 6 · Conferir o pedido" ou "Atividade 5.2 · Registrar a entrega": onde a dúvida fica no processo. */
function lugarDoPasso(etapas: EtapaDoProcesso[], id: string) {
  for (const [i, e] of etapas.entries()) {
    if (e.id === id) return `Etapa ${i + 1} · ${e.nome}`;
    const k = e.subetapas.findIndex((s) => s.id === id);
    if (k >= 0) return `Atividade ${i + 1}.${k + 1} · ${e.subetapas[k].nome}`;
  }
  return '';
}

/**
 * De onde a resposta veio, em palavras e sem etiqueta (decisão 313): se é o que o texto da etapa já diz e quem disse, com a
 * data da conversa. Ex.: "É o que o texto diz hoje. Coordenadora de compras, na conversa de 10/12/2026."
 */
function deOnde(o: OpcaoDaDivergencia) {
  const partes = [o.atual ? 'É o que o texto diz hoje' : '', o.origem ? (o.quando ? `${o.origem}, na conversa de ${o.quando}` : o.origem) : ''].filter(Boolean);
  return partes.length ? `${partes.join('. ')}.` : '';
}

/** O texto com a frase da resposta escolhida em destaque, para a pessoa ver o que a escolha muda. */
function Destacado({ texto, frase }: { texto: string; frase: string }) {
  const f = frase.trim(), onde = f ? texto.indexOf(f) : -1;
  if (onde < 0) return <>{texto}</>;
  // A frase pode ter entrado com o ponto final que faltava: ele vai junto no destaque.
  const fim = onde + f.length + (!/[.!?…]$/.test(f) && texto[onde + f.length] === '.' ? 1 : 0);
  return <>{texto.slice(0, onde)}<mark>{texto.slice(onde, fim)}</mark>{texto.slice(fim)}</>;
}

export function GerarEtapas({ processoId, guardadas, descricao, temFluxograma, pops, regras, regrasRestritas, aoSalvar, aoFechar }: {
  processoId: string; guardadas: EtapasGuardadas | null; descricao: string; temFluxograma: boolean; pops: number;
  /** Quantas regras confirmadas, sem acesso restrito, o processo tem: são as que a Maia lê. */
  regras: number;
  /** As regras confirmadas de acesso restrito que a pessoa vê: ficam de fora, a janela avisa (decisão 319) e deixa incluir algumas, uma a uma (decisão 320). */
  regrasRestritas: RegraRestrita[];
  /** As etapas gravadas e a descrição nova em HTML (nula: fica a atual). `descricaoSalva` falso: a página ainda precisa gravá-la. */
  aoSalvar: (g: EtapasGuardadas, descricao: string | null, descricaoSalva: boolean) => void;
  aoFechar: () => void;
}) {
  const [conversas, setConversas] = useState<EntrevistaDoProcesso[] | null>(null);
  const [aConfirmar, setAConfirmar] = useState<EntrevistaDoProcesso[]>([]);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [fluxograma, setFluxograma] = useState(temFluxograma);
  const [comPops, setComPops] = useState(pops > 0);
  const [comRegras, setComRegras] = useState(true);
  const [restritasEscolhidas, setRestritasEscolhidas] = useState<string[]>([]); // vale só para esta geração
  const [proposta, setProposta] = useState<PropostaDeEtapas | null>(null);
  const [respostas, setRespostas] = useState<(number | null)[]>([]);
  const atual = textoPuro(descricao).replace(/\s+/g, ' ').trim();
  // Com uma descrição já escrita, ela fica: trocar pela sugestão da Maia é uma escolha da pessoa (a troca perde a formatação).
  const [descricaoNova, setDescricaoNova] = useState(!atual);
  const [ocupado, setOcupado] = useState<'' | 'gerando' | 'salvando'>('');
  const [erro, setErro] = useState('');

  // As conversas de mapeamento concluídas, fora de ligação, não arquivadas e com as etapas confirmadas. As de regras de
  // negócio não entram: a Maia lê as regras que elas geraram e alguém confirmou (decisão 318).
  const vivo = useRef(true);
  const conhecidas = useRef<Set<string> | null>(null); // as conversas que já apareceram na lista (nulo: ainda não carregou)
  const carregar = useCallback(() => listarEntrevistasDoProcesso(processoId).then((l) => {
    if (!vivo.current) return;
    const comResultado = l.filter((x) => x.finalidade !== 'regras' && x.tem_resultado && !x.em_ligacao && !x.arquivado_em);
    const prontas = comResultado.filter((x) => !x.etapas_a_confirmar);
    const antes = conhecidas.current;
    conhecidas.current = new Set(prontas.map((x) => x.id));
    setAConfirmar(comResultado.filter((x) => x.etapas_a_confirmar > 0));
    setConversas(prontas);
    // Na primeira vez, todas marcadas. Depois, fica o que a pessoa escolheu, e a conversa que acabou de ficar pronta entra marcada.
    setMarcadas((m) => prontas.filter((x) => (antes ? m.includes(x.id) || !antes.has(x.id) : true)).map((x) => x.id));
  }), [processoId]);
  useEffect(() => {
    vivo.current = true;
    carregar().catch(() => { if (vivo.current) { setConversas([]); setErro('Não foi possível carregar as conversas. Feche e abra de novo.'); } });
    return () => { vivo.current = false; };
  }, [carregar]);
  // A pessoa confirmou as etapas de uma conversa em outra aba e voltou: a lista se atualiza sozinha.
  useAoVoltar(() => { if (!proposta && !ocupado && conhecidas.current) void carregar().catch(() => {}); });

  const faltam = proposta ? respostas.filter((r) => r === null).length : 0;
  const editadas = (guardadas?.etapas ?? []).some((e) => e.editada || e.subetapas.some((s) => s.editada));

  async function gerar() {
    setErro('');
    setOcupado('gerando');
    try {
      const p = await gerarEtapas(processoId, { entrevistas: marcadas, regras: comRegras && regras > 0, regras_restritas: restritasEscolhidas.filter((id) => regrasRestritas.some((r) => r.id === id)), fluxograma: fluxograma && temFluxograma, pops: comPops && pops > 0 });
      setRespostas(p.divergencias.map(() => null));
      setDescricaoNova(!atual);
      setProposta(p);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Algo deu errado.'); }
    setOcupado('');
  }
  async function salvar() {
    if (!proposta || faltam) return;
    setErro('');
    setOcupado('salvando');
    try {
      // A proposta partiu das etapas como estavam ao gerar (`base`): só é recusada se alguém salvou depois disso.
      const g = await gravarEtapas(processoId, comRespostas(proposta, respostas), proposta.base, 'Salve assim e depois edite a etapa para trocar o nome pelo cargo ou pela equipe.');
      if (g) {
        // A descrição é gravada junto, aqui: se ficasse para a página, sair dela logo depois deixaria as etapas sem a descrição.
        const html = descricaoNova && proposta.descricao ? `<p>${escapar(proposta.descricao)}</p>` : null;
        const salva = html ? await atualizarProcesso(processoId, { descricao: html }).then(() => true, () => false) : false;
        return aoSalvar(g, html, salva);
      }
    } catch (e) {
      setErro(e instanceof ErroCliente && e.codigo === 'etapas_mudaram'
        ? 'Outra pessoa alterou as etapas enquanto você conferia. Para não apagar o que ela fez, feche esta janela, atualize a página e gere de novo.'
        : e instanceof Error ? e.message : 'Algo deu errado.');
    }
    setOcupado('');
  }
  // A proposta custou uma geração: fechar sem querer não pode jogar fora. Vale também para atualizar ou fechar a aba,
  // durante a geração e com a proposta na tela.
  const aPerder = ocupado === 'gerando' || !!proposta;
  useEffect(() => {
    if (!aPerder) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [aPerder]);
  async function cancelar() {
    if (ocupado) return;
    if (proposta && !(await confirmar({ titulo: 'Descartar as etapas geradas?', mensagem: 'Elas ainda não foram salvas. Para ter outras, será preciso gerar de novo.', acao: 'Descartar', perigo: true }))) return;
    aoFechar();
  }

  const caixa = useJanela<HTMLDivElement & HTMLFormElement>(() => void cancelar());
  // Quando a proposta chega, a janela troca de conteúdo: o foco vai para o começo dela.
  useEffect(() => { if (proposta) caixa.current?.focus(); }, [proposta, caixa]);

  if (proposta) {
    const atividades = proposta.etapas.reduce((n, e) => n + e.subetapas.length, 0);
    // Os textos como vão ficar: cada resposta escolhida já aparece no lugar dela.
    const etapas = comRespostas(proposta, respostas);
    return (
      <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="titulo-conferir">
        <div ref={caixa} tabIndex={-1} className="dialog dialog-lg dialogo-gerar-etapas">
          <h2 id="titulo-conferir">Confira antes de salvar</h2>
          {proposta.nomes.length > 0 && <p className="aviso">O texto ainda cita {proposta.nomes.join(', ')}. Depois de salvar, troque pelo cargo ou pela equipe.</p>}
          {proposta.divergencias.length > 0 && (
            <div className="etapas-bloco etapas-duvidas">
              <h3>{proposta.divergencias.length === 1 ? '1 ponto para você decidir' : `${proposta.divergencias.length} pontos para você decidir`}</h3>
              <p className="etapas-duvidas-ajuda">{proposta.divergencias.length === 1 ? 'Nesse ponto há mais de uma resposta.' : 'Nesses pontos há mais de uma resposta.'} Escolha a que vale no processo.</p>
              {proposta.divergencias.map((d, i) => {
                // Onde a dúvida fica no processo e como o texto dessa parte fica com a resposta escolhida (decisão 313).
                const lugar = lugarDoPasso(proposta.etapas, d.passo_id);
                const escolhida = respostas[i] === null ? undefined : d.opcoes[respostas[i] as number];
                const comoFica = respostas[i] === null ? null : etapas.flatMap((e) => [e, ...e.subetapas]).find((x) => x.id === d.passo_id)?.texto ?? '';
                const escolher = (k: number) => setRespostas((r) => r.map((x, n) => (n === i ? k : x)));
                return (
                  <fieldset key={i} className="etapas-duvida" disabled={!!ocupado}>
                    <legend>{d.pergunta}</legend>
                    {lugar && <p className="etapas-duvida-lugar">{lugar}</p>}
                    {d.contexto && <p className="etapas-duvida-contexto">{d.contexto}</p>}
                    {d.opcoes.map((o, k) => (
                      <label key={k} className={respostas[i] === k ? 'marcada' : undefined}>
                        <input type="radio" name={`divergencia-${i}`} checked={respostas[i] === k} onChange={() => escolher(k)} />
                        <span>
                          <b>{o.resposta}</b>
                          {deOnde(o) && <small>{deOnde(o)}</small>}
                        </span>
                      </label>
                    ))}
                    <label className={respostas[i] === -1 ? 'marcada' : undefined}>
                      <input type="radio" name={`divergencia-${i}`} checked={respostas[i] === -1} onChange={() => escolher(-1)} />
                      <span><b>Não informar</b><small>O texto fica sem essa informação.</small></span>
                    </label>
                    {comoFica !== null && (
                      <div className="etapas-duvida-fica" aria-live="polite">
                        <strong>Como o texto fica</strong>
                        <p>{comoFica ? <Destacado texto={comoFica} frase={escolhida?.frase ?? ''} /> : 'Sem texto.'}</p>
                      </div>
                    )}
                  </fieldset>
                );
              })}
            </div>
          )}
          {proposta.descricao && (
            <div className="etapas-bloco">
              <h3>Descrição do processo</h3>
              {atual ? (
                <div className="etapas-descricoes" role="radiogroup" aria-label="Descrição do processo">
                  <label><input type="radio" name="descricao" checked={descricaoNova} onChange={() => setDescricaoNova(true)} disabled={!!ocupado} /><span><b>Sugestão da Maia</b>{proposta.descricao}</span></label>
                  <label><input type="radio" name="descricao" checked={!descricaoNova} onChange={() => setDescricaoNova(false)} disabled={!!ocupado} /><span><b>Manter a atual</b>{atual}</span></label>
                </div>
              ) : <p className="etapas-descricao">{proposta.descricao}</p>}
              {descricaoNova && descricao.includes('data-ref=') && <p className="notice">A descrição atual cita outros documentos. Com a sugestão, essas referências saem.</p>}
            </div>
          )}
          <div className="etapas-bloco">
            <h3>{proposta.etapas.length === 1 ? '1 etapa' : `${proposta.etapas.length} etapas`}{atividades > 0 && ` e ${atividades === 1 ? '1 atividade' : `${atividades} atividades`}`}</h3>
            <ol className="etapas-mini">
              {etapas.map((e, i) => (
                <li key={e.id}><b>{i + 1}</b>
                  <div><strong>{e.nome}</strong>{(e.equipe || e.onde) && <small>{[e.equipe, e.onde].filter(Boolean).join(' · ')}</small>}{e.texto && <p>{e.texto}</p>}
                    {e.subetapas.map((s, k) => {
                      const quem = [equipeDaAtividade(e, s), ondeDaAtividade(e, s)].filter(Boolean).join(' · '); // só o que não é igual ao da etapa
                      return <div className="etapas-mini-sub" key={s.id}><strong><span>{i + 1}.{k + 1}</span>{s.nome}</strong>{quem && <small>{quem}</small>}{s.texto && <p>{s.texto}</p>}</div>;
                    })}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          {erro && <p className="form-erro" role="alert">{erro}</p>}
          <div className="dialog-actions ia-acoes">
            <p className="notice nota-das-conversas" aria-live="polite">
              {faltam > 0 && <b>{faltam === 1 ? 'Falta decidir 1 ponto' : `Falta decidir ${faltam} pontos`}</b>}
              <span>Os textos podem ser editados depois. Salvar não publica o processo.</span>
            </p>
            <button type="button" className="btn" onClick={() => void cancelar()} disabled={!!ocupado}>Cancelar</button>
            <button type="button" className="btn btn-primary" onClick={() => void salvar()} disabled={!!ocupado || faltam > 0}>{ocupado === 'salvando' ? 'Salvando…' : 'Salvar no processo'}</button>
          </div>
        </div>
      </div>
    );
  }

  // `icone`: o fluxograma e os POPs levam o ícone da seção de onde vêm (decisão 319).
  const opcao = (id: string, rotulo: React.ReactNode, nota: string, marcada: boolean, aoMudar: () => void, indisponivel = false, icone = '') => (
    <label key={id} className={`pessoa-opcao${marcada && !indisponivel ? ' marcada' : ''}${indisponivel ? ' indisponivel' : ''}`}>
      <input type="checkbox" checked={marcada && !indisponivel} disabled={!!ocupado || indisponivel} onChange={aoMudar} />
      <span className="pessoa-opcao-nome"><span className={icone ? 'opcao-com-icone' : undefined}>{icone && <Icone nome={icone} tamanho={16} />}{rotulo}</span><small>{nota}</small></span>
    </label>
  );
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="titulo-gerar" onClick={(ev) => { if (ev.target === ev.currentTarget) void cancelar(); }}>
      <form ref={caixa} tabIndex={-1} className="dialog dialog-lg dialogo-gerar-etapas" onSubmit={(ev) => { ev.preventDefault(); void gerar(); }}>
        <h2 id="titulo-gerar">{guardadas?.etapas.length ? 'Gerar as etapas de novo' : 'Gerar as etapas do processo'}</h2>
        {!!guardadas?.etapas.length && <p className="aviso">{editadas ? 'As etapas editadas ou adicionadas manualmente serão mantidas. As demais serão substituídas.' : 'As etapas atuais serão substituídas pelas novas.'}</p>}
        <div className="etapas-bloco">
          <h3 className="titulo-com-icone titulo-da-maia"><Icone nome="ia" tamanho={16} />Conversas com a Maia</h3>
          {conversas === null && <p className="notice">Carregando as conversas…</p>}
          {aConfirmar.length > 0 && (
            <div className="aviso conversas-a-confirmar">
              <strong>{aConfirmar.length === 1 ? '1 conversa espera a confirmação das etapas' : `${aConfirmar.length} conversas esperam a confirmação das etapas`}</strong>
              <span>Abra a conversa e confirme as etapas para usá-la aqui:</span>
              <ul>{aConfirmar.map((c) => <li key={c.id}><a href={`/app/entrevistas/${c.id}`} target="_blank" rel="noreferrer">{c.entrevistado ?? 'Pessoa entrevistada'}</a></li>)}</ul>
            </div>
          )}
          {conversas?.length === 0 && !aConfirmar.length && !erro && <p className="notice">Este processo ainda não tem conversa de mapeamento concluída com a Maia. Convide quem participa dele na aba Entrevistas.</p>}
          {!!conversas?.length && (
            <div className="lista-pessoas conversas-fluxo" role="group" aria-label="Conversas com a Maia deste processo">
              {conversas.map((c) => opcao(c.id, c.entrevistado ?? 'Pessoa entrevistada', quandoFoiAEntrevista(c), marcadas.includes(c.id),
                () => setMarcadas((m) => (m.includes(c.id) ? m.filter((x) => x !== c.id) : [...m, c.id]))))}
            </div>
          )}
          {!!conversas?.length && !marcadas.length && <p className="notice">Marque pelo menos uma conversa: é dela que saem as etapas.</p>}
        </div>
        <OpcaoDasRegras disponiveis={regras} restritas={regrasRestritas} escolhidas={restritasEscolhidas} aoEscolher={setRestritasEscolhidas} marcada={comRegras} aoMudar={() => setComRegras((x) => !x)} desligada={!!ocupado} />
        {/* Num quadro à parte, porque não são regras (decisão 321). */}
        <div className="etapas-bloco">
          <div className="lista-pessoas fontes-extras" role="group" aria-label="Fluxograma e POPs do processo">
            {opcao('fluxograma', 'Fluxograma As Is', temFluxograma ? 'Confirma a ordem das etapas' : 'Este processo ainda não tem fluxograma', fluxograma, () => setFluxograma((x) => !x), !temFluxograma, 'fluxo')}
            {opcao('pops', 'POPs do processo', pops ? 'Completam o que as conversas não disseram' : 'Este processo ainda não tem POP', comPops, () => setComPops((x) => !x), !pops, 'pop')}
          </div>
        </div>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        {ocupado && <p className="form-etapa" role="status"><span className="spinner" />A Maia está lendo {marcadas.length === 1 ? 'a conversa' : `as ${marcadas.length} conversas`} e montando as etapas. Pode levar alguns minutos.</p>}
        <div className="dialog-actions ia-acoes">
          {!!conversas && conversas.length > 1 && (
            <p className="notice nota-das-conversas" aria-live="polite">
              <b>{marcadas.length === 1 ? '1 conversa marcada' : `${marcadas.length} conversas marcadas`}</b>
            </p>
          )}
          <button type="button" className="btn" onClick={() => void cancelar()} disabled={!!ocupado}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={!!ocupado || !marcadas.length}><Icone nome="ia" tamanho={16} />Gerar etapas</button>
        </div>
      </form>
    </div>
  );
}
