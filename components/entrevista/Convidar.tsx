'use client';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icone } from '@/components/Icone';
import { ehAdmin, useEu } from '@/lib/auth/eu';
import { corDoAvatar, iniciais } from '@/lib/iniciais';
import { RitmoDaMaia } from '@/components/entrevista/RitmoDaMaia';
import { RITMO_PADRAO, perguntasExtrasDe, type Finalidade, type PerguntaExtra, type Ritmo } from '@/lib/entrevista/topicos';
import { convidarParaEntrevista, type ResultadoConvite } from '@/lib/entrevistas';
import { listarConvidaveis, type PessoaConvidavel } from '@/lib/pessoas';

// Convidar para entrevista com a Maia (decisão 53): quem é gestor ou administrador escolhe uma pessoa
// cadastrada, que recebe um e-mail e ganha a sua entrevista (uma por convite, decisão 289: as perguntas, o que a Maia
// não pode esquecer e o ritmo dependem de quem vai responder). O convite tem uma finalidade (decisão 89):
// como o processo funciona ou as regras dele. Nas duas, quem convida pode marcar perguntas extras para a Maia fazer
// além do roteiro dela (decisões 218 e 288; cada finalidade tem as suas) e escrever o que ela não pode esquecer
// (decisão 110: são direcionadores, a conversa continua sendo sobre o processo inteiro).

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');
const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Os nomes das finalidades como o convite mostra: o que a Maia vai descobrir, em palavras de quem convida.
const OPCOES: { id: Finalidade; icone: 'fluxo' | 'balanca'; rotulo: string; resumo: string }[] = [
  { id: 'processo', icone: 'fluxo', rotulo: 'Como o processo funciona', resumo: 'Etapas, atividades realizadas, pessoas responsáveis, sistemas utilizados e informações necessárias em cada etapa.' },
  { id: 'regras', icone: 'balanca', rotulo: 'Quais são as regras do processo', resumo: 'Critérios, condições, prazos, limites e exceções que devem ser seguidos durante o processo.' },
];

/** O que quem convida escolheu, menos a pessoa: serve para convidar outra em seguida. */
export type EscolhasDoConvite = { finalidade: Finalidade; perguntas: PerguntaExtra[]; nota: string; ritmo: Ritmo };

export function Convidar({ processoId, processoNome, indisponiveis, finalidadeInicial = 'processo', escolhasIniciais, regrasDisponiveis = false, aoConvidar, aoFechar }: {
  processoId: string; processoNome: string;
  indisponiveis: { id: string; finalidade: Finalidade }[]; // quem já tem entrevista aberta neste processo, e de que finalidade
  finalidadeInicial?: Finalidade;
  escolhasIniciais?: EscolhasDoConvite; // as do convite anterior, em "Convidar outra pessoa"
  regrasDisponiveis?: boolean; // o ambiente já tem a entrevista de regras de negócio: mostra a escolha da finalidade
  aoConvidar: (r: ResultadoConvite, escolhas: EscolhasDoConvite) => void; aoFechar: () => void;
}) {
  const admin = ehAdmin(useEu());
  const [pessoas, setPessoas] = useState<PessoaConvidavel[] | null>(null);
  const [busca, setBusca] = useState('');
  const [pessoa, setPessoa] = useState<PessoaConvidavel | null>(null);
  const [nota, setNota] = useState(escolhasIniciais?.nota ?? '');
  const [ritmo, setRitmo] = useState<Ritmo>(escolhasIniciais?.ritmo ?? RITMO_PADRAO);
  const [perguntasPor, setPerguntasPor] = useState<Record<Finalidade, PerguntaExtra[]>>({ processo: [], regras: [], ...(escolhasIniciais ? { [escolhasIniciais.finalidade]: escolhasIniciais.perguntas } : {}) });
  const [verPerguntas, setVerPerguntas] = useState(false);
  const [finalidade, setFinalidade] = useState<Finalidade>(regrasDisponiveis ? finalidadeInicial : 'processo');
  const regras = finalidade === 'regras';
  // Cada finalidade tem a sua lista e as suas marcas: trocar e voltar não perde o que já foi marcado.
  const sugeridas = perguntasExtrasDe(finalidade);
  const perguntas = perguntasPor[finalidade];
  const setPerguntas = (lista: PerguntaExtra[]) => setPerguntasPor((p) => ({ ...p, [finalidade]: lista }));
  const abertas = indisponiveis.filter((x) => x.finalidade === finalidade).map((x) => x.id);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => { listarConvidaveis().then(setPessoas).catch((e) => { setErro(msg(e)); setPessoas([]); }); }, []);
  const filtradas = useMemo(() => {
    const q = normalizar(busca.trim());
    return (pessoas ?? []).filter((p) => !q || normalizar(`${p.nome} ${p.email}`).includes(q));
  }, [pessoas, busca]);

  // Quem já tem entrevista aberta nesta finalidade sai da escolha ao trocar de finalidade.
  function trocarFinalidade(f: Finalidade) {
    setFinalidade(f);
    setPessoa((p) => (p && indisponiveis.some((x) => x.finalidade === f && x.id === p.id) ? null : p));
  }

  const alternarPergunta = (id: PerguntaExtra) => setPerguntas(perguntas.includes(id) ? perguntas.filter((x) => x !== id) : [...perguntas, id]);
  const todasMarcadas = perguntas.length === sugeridas.length;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!pessoa) return;
    setEnviando(true);
    setErro('');
    try {
      // Vão só as perguntas da finalidade escolhida: o que foi marcado na outra não segue junto.
      aoConvidar(await convidarParaEntrevista(processoId, { pessoas: [pessoa.id], ritmo, nota: nota.trim() || undefined, finalidade, ...(perguntas.length ? { perguntas } : {}) }), { finalidade, perguntas, nota, ritmo });
    } catch (err) {
      setErro(msg(err));
      setEnviando(false);
    }
  }

  // A numeração acompanha o que aparece: sem a entrevista de regras não há escolha de finalidade.
  const base = regrasDisponiveis ? 1 : 0;
  const passo = (n: number) => <span className="convite-passo" aria-hidden="true">{n}</span>;

  // Vai direto no corpo da página: quem abre o diálogo pode estar numa aba escondida (o cartão da visão geral do processo).
  return createPortal(
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="convidar-titulo" onClick={() => !enviando && aoFechar()}>
      <form className="dialog dialog-lg dialogo-convite" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <div className="convite-topo">
          <span className="lateral-icone icone-maia"><Icone nome="microfone" tamanho={20} /></span>
          <div className="dialogo-topo-texto">
            <h2 id="convidar-titulo">Convidar para entrevista</h2>
            <p className="notice">A Maia conversa com a pessoa sobre <b>{processoNome}</b>.</p>
          </div>
          <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} disabled={enviando} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>

        <div className="convite-corpo">
          {regrasDisponiveis && (
            <fieldset className="convite-secao">
              <legend>{passo(1)}O que a Maia deve descobrir?</legend>
              <div className="convite-finalidades">
                {OPCOES.map((f) => (
                  <label key={f.id} className={`convite-finalidade${finalidade === f.id ? ' marcada' : ''}`}>
                    <input type="radio" name="finalidade" className="sr-only" value={f.id} checked={finalidade === f.id} onChange={() => trocarFinalidade(f.id)} />
                    <Icone nome={f.icone} tamanho={20} />
                    <span><strong>{f.rotulo}</strong><small>{f.resumo}</small></span>
                    {finalidade === f.id && <i className="convite-finalidade-check" aria-hidden="true"><Icone nome="check" tamanho={18} /></i>}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="convite-secao">
            <legend>{passo(base + 1)}Quem você quer entrevistar?</legend>
            <div className="convite-pessoas">
              <label className="campo-busca">
                <span className="sr-only">Buscar pessoa</span>
                <Icone nome="busca" tamanho={18} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou e-mail" aria-label="Buscar pessoa" autoFocus />
              </label>
              <div className="lista-pessoas" role="radiogroup" aria-label="Pessoas cadastradas">
                {pessoas === null && <p className="notice">Carregando…</p>}
                {pessoas && filtradas.length === 0 && <p className="notice">{pessoas.length ? 'Ninguém com esse nome.' : (admin ? 'Nenhuma pessoa cadastrada ainda. Cadastre em Controle de acesso.' : 'Nenhuma pessoa cadastrada ainda. Peça a um administrador para cadastrar em Controle de acesso.')}</p>}
                {filtradas.map((p) => {
                  const marcada = pessoa?.id === p.id;
                  const aberta = abertas.includes(p.id);
                  return (
                    <label key={p.id} className={`pessoa-opcao${marcada ? ' marcada' : ''}${aberta ? ' indisponivel' : ''}`}>
                      <span className={`avatar avatar-${corDoAvatar(p.email || p.nome)}`} aria-hidden="true">{iniciais(p.nome)}</span>
                      <span className="pessoa-opcao-nome">{p.nome}<small>{p.email}</small></span>
                      {aberta && <span className="pessoa-opcao-aviso">Já tem entrevista aberta</span>}
                      <input type="radio" name="pessoa" checked={marcada} disabled={aberta} onChange={() => setPessoa(p)} />
                    </label>
                  );
                })}
              </div>
            </div>
          </fieldset>

          <fieldset className="convite-secao">
            <legend>{passo(base + 2)}<span>Perguntas que a Maia deve fazer <span className="opcional">(opcional)</span></span></legend>
            <p className="convite-ajuda">Além do roteiro dela, a Maia pode fazer estas perguntas. Marque as que fazem sentido.</p>
            <div className={`convite-perguntas${verPerguntas ? ' aberta' : ''}`}>
              <button type="button" className="convite-perguntas-topo" aria-expanded={verPerguntas} aria-controls="convite-perguntas-lista" onClick={() => setVerPerguntas((v) => !v)}>
                <Icone nome="tarefas" tamanho={18} />
                <span className="convite-perguntas-resumo"><b>{sugeridas.length} perguntas sugeridas</b><span> · {perguntas.length === 0 ? 'nenhuma marcada' : perguntas.length === 1 ? '1 marcada' : `${perguntas.length} marcadas`}</span></span>
                <span className="convite-perguntas-acao">{verPerguntas ? 'Ocultar' : 'Ver perguntas'}<Icone nome="seta-baixo" tamanho={16} /></span>
              </button>
              {verPerguntas && (
                <div id="convite-perguntas-lista" className="convite-perguntas-lista">
                  {sugeridas.map((p) => (
                    <label key={p.id} className="convite-pergunta">
                      <input type="checkbox" checked={perguntas.includes(p.id)} onChange={() => alternarPergunta(p.id)} />
                      <span>{p.pergunta}</span>
                    </label>
                  ))}
                  <div className="convite-perguntas-rodape">
                    <button type="button" className="convite-link" onClick={() => setPerguntas(todasMarcadas ? [] : sugeridas.map((p) => p.id))}>{todasMarcadas ? 'Desmarcar todas' : 'Marcar todas'}</button>
                  </div>
                </div>
              )}
            </div>
          </fieldset>

          <div className="convite-secao">
            <label className="convite-rotulo" htmlFor="convite-nota">{passo(base + 3)}<span>Algo que a Maia não pode esquecer? <span className="opcional">(opcional)</span></span></label>
            <textarea id="convite-nota" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} rows={3} aria-describedby="convite-nota-ajuda"
              placeholder={regras ? 'Ex.: os limites de valor e quem pode autorizar exceções.' : 'Ex.: quem aprova os pedidos e o que acontece quando um é negado.'} />
            <p className="convite-ajuda" id="convite-nota-ajuda">{regras ? 'A Maia cobre as regras do processo todo e confirma esses pontos na conversa.' : 'A Maia cobre o processo todo e confirma esses pontos na conversa.'}</p>
          </div>

          <fieldset className="convite-secao">
            <legend>{passo(base + 4)}Ritmo da conversa</legend>
            <RitmoDaMaia valor={ritmo} aoMudar={setRitmo} />
          </fieldset>
          {erro && <p className="form-erro" role="alert">{erro}</p>}
        </div>

        <div className="convite-rodape">
          <span className="convite-contagem" aria-live="polite">{pessoa ? `Para ${pessoa.nome}` : 'Escolha uma pessoa'}</span>
          <button type="button" className="btn btn-ghost" onClick={aoFechar} disabled={enviando}>Cancelar</button>
          <button type="submit" className="btn btn-maia" disabled={enviando || !pessoa}>
            <Icone nome="enviar" tamanho={16} />{enviando ? 'Enviando…' : 'Enviar convite'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
