'use client';
import { useEffect, useState } from 'react';
import { avisar, confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { SeletorDePessoa, type OpcaoDoSeletor } from '@/components/SeletorDePessoa';
import { useAcesso } from '@/lib/acessos';
import { useEu } from '@/lib/auth/eu';
import { corDoAvatar, iniciais } from '@/lib/iniciais';
import { listarConvidaveis, type PessoaConvidavel } from '@/lib/pessoas';
import { definirResponsavel, definirValidador, obterResponsavel, validarPop, type ResponsavelDoPop as Dados } from '@/lib/pops';

// Responsável pela criação do POP (decisão 175), na coluna lateral do editor: gestores e administradores escolhem
// a pessoa; ela vê a pendência no Início até o POP ser publicado. Mesmo desenho de "Quem confirma as regras".
// Os dois cartões aparecem para todo mundo que vê o POP (decisão 233): sem responsável escolhido, quem cria é quem
// abriu o POP; sem validador escolhido, o cartão diz quem pode validar.

const ERRO_DA_LISTA = 'Não foi possível carregar as pessoas. Cancele e tente de novo.';
const opcoes = (pessoas: PessoaConvidavel[] | null, menos?: string | null): OpcaoDoSeletor[] | null =>
  pessoas && pessoas.filter((p) => p.id !== menos).map((p) => ({ tipo: 'pessoa', id: p.id, nome: p.nome, detalhe: p.email }));
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const dataHora = (iso: string) => { const d = new Date(iso); const fuso = { timeZone: 'America/Sao_Paulo' } as const; return `${d.toLocaleDateString('pt-BR', fuso)} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', ...fuso })}`; };

type Props = { popId: string; publicadoEm: string | null; arquivado: boolean };
type DoCartao = Props & { d: Dados; setD: (d: Dados) => void };

export function ResponsavelDoPop(p: Props) {
  const [d, setD] = useState<Dados | null>(null);
  useEffect(() => { obterResponsavel(p.popId).then(setD).catch(() => setD(null)); }, [p.popId]);
  if (!d?.disponivel) return null;
  return <><CartaoDaCriacao {...p} d={d} setD={setD} /><CartaoDaValidacao {...p} d={d} setD={setD} /></>;
}

// Quem valida o POP (decisão 177), opcional: a pessoa escolhida registra a validação depois que o POP é publicado.
function CartaoDaValidacao({ popId, publicadoEm, arquivado, d, setD }: DoCartao) {
  const eu = useEu();
  const gestor = useAcesso('pop', popId).pode('atribuir'); // quem escolhe responsáveis neste processo (decisão 178)
  const [pessoas, setPessoas] = useState<PessoaConvidavel[] | null>(null);
  const [erroDaLista, setErroDaLista] = useState('');
  const [escolhendo, setEscolhendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const v = d.validacao;
  if (!v) return null;
  const validado = !!v.validado_em;
  const podeEscolher = gestor && !arquivado && !validado;
  // O escolhido vence; sem ninguém escolhido, valida quem pode pelo papel (decisão 180). O servidor diz se é o caso.
  const podeValidar = !!v.pode_validar && !arquivado;

  const souEu = !!eu?.enabled && v.validador?.id === eu.personId;

  function abrirEscolha() {
    setEscolhendo(true);
    if (!pessoas) { setErroDaLista(''); listarConvidaveis().then(setPessoas).catch(() => setErroDaLista(ERRO_DA_LISTA)); }
  }
  async function escolher(id: string) {
    setSalvando(true);
    try { setD(await definirValidador(popId, id || null)); setEscolhendo(false); }
    catch (e) { void avisar('Não foi possível escolher quem valida.', e instanceof Error ? e.message : ''); }
    finally { setSalvando(false); }
  }
  async function validar() {
    if (!await confirmar({ titulo: 'Validar este POP?', mensagem: 'Você confirma que revisou o POP publicado e que ele está correto. A validação fica registrada com o seu nome, a data e a hora.', acao: 'Validar POP' })) return;
    setSalvando(true);
    try { setD(await validarPop(popId)); }
    catch (e) { void avisar('Não foi possível registrar a validação.', e instanceof Error ? e.message : ''); }
    finally { setSalvando(false); }
  }

  return (
    <section className="cartao cartao-lateral" aria-labelledby="titulo-validador-pop">
      <h3 id="titulo-validador-pop">{validado ? 'Validado por' : 'Responsável pela validação'}</h3>
      {v.validador ? (
        <>
          <div className="quem-pessoa">
            <span className={`avatar avatar-${corDoAvatar(v.validador.nome)}`} aria-hidden="true">{iniciais(v.validador.nome)}</span>
            <strong>{v.validador.nome}{souEu && <small className="quem-voce"> (você)</small>}</strong>
          </div>
          <p className="lateral-texto">
            {validado
              ? <span className="responsavel-situacao concluida"><Icone nome="check" tamanho={14} />Validado em {dataHora(v.validado_em!)}{v.validado_versao ? ` (versão ${v.validado_versao})` : ''}</span>
              : <span className="responsavel-situacao"><span className="responsavel-ponto" aria-hidden="true" />{publicadoEm ? 'Validação pendente' : 'Aguardando a publicação do POP'}</span>}
            {v.atribuido_em && !validado && <span className="responsavel-origem">Atribuído{v.atribuido_por ? ` por ${v.atribuido_por}` : ''} em {data(v.atribuido_em)}</span>}
          </p>
        </>
      ) : (
        <p className="lateral-texto">
          {/* Validado por alguém que foi removido do INCFlow: a validação continua registrada, sem o nome. */}
          {validado
            ? <span className="responsavel-situacao concluida"><Icone nome="check" tamanho={14} />Validado em {dataHora(v.validado_em!)}{v.validado_versao ? ` (versão ${v.validado_versao})` : ''}, por uma pessoa removida</span>
            : <>{podeEscolher ? 'Opcional. ' : ''}Nenhuma pessoa escolhida. {publicadoEm ? 'Quem tem acesso para validar neste processo pode validar o POP.' : 'Depois de publicado, quem tem acesso para validar neste processo pode validar o POP.'}{!podeEscolher && !arquivado && ' Um gestor pode escolher uma pessoa.'}</>}
        </p>
      )}
      {podeValidar && (
        <button type="button" className="btn btn-primary btn-largo" disabled={salvando} onClick={() => void validar()}><Icone nome="check" tamanho={16} />Validar POP</button>
      )}
      {podeEscolher && !escolhendo && (
        <button type="button" className="btn btn-largo" onClick={abrirEscolha}><Icone nome="pessoa" tamanho={16} />{v.validador ? 'Trocar pessoa' : 'Escolher pessoa'}</button>
      )}
      {podeEscolher && escolhendo && (
        <SeletorDePessoa embutido rotulo="Pessoa que valida" pessoas={opcoes(pessoas, (d.responsavel ?? d.criador)?.id)} nenhum="Ninguém" desabilitado={salvando} erro={erroDaLista}
          valor={v.validador ? { tipo: 'pessoa', id: v.validador.id, nome: v.validador.nome } : null}
          aoEscolher={(o) => void escolher(o?.id ?? '')} aoCancelar={() => setEscolhendo(false)} />
      )}
    </section>
  );
}

function CartaoDaCriacao({ popId, publicadoEm, arquivado, d, setD }: DoCartao) {
  const eu = useEu();
  const gestor = useAcesso('pop', popId).pode('atribuir'); // quem escolhe responsáveis neste processo (decisão 178)
  const [pessoas, setPessoas] = useState<PessoaConvidavel[] | null>(null);
  const [erroDaLista, setErroDaLista] = useState('');
  const [escolhendo, setEscolhendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const concluido = !!publicadoEm;
  // Publicado: o cartão mostra quem criou e quando a criação foi concluída (decisão 176).
  if (concluido && d.criacao) {
    const por = d.criacao.por;
    return (
      <section className="cartao cartao-lateral" aria-labelledby="titulo-responsavel-pop">
        <h3 id="titulo-responsavel-pop">Criado por</h3>
        {por && (
          <div className="quem-pessoa">
            <span className={`avatar avatar-${corDoAvatar(por)}`} aria-hidden="true">{iniciais(por)}</span>
            <strong>{por}{!!eu?.enabled && (d.responsavel ?? d.criador)?.id === eu.personId && <small className="quem-voce"> (você)</small>}</strong>
          </div>
        )}
        <p className="lateral-texto"><span className="responsavel-situacao concluida"><Icone nome="check" tamanho={14} />Criação concluída em {dataHora(d.criacao.em)}</span></p>
      </section>
    );
  }
  const podeEscolher = gestor && !arquivado && !concluido;
  // Sem responsável e sem poder escolher (POP publicado ou arquivado, ou quem não é gestor): o cartão não tem o que mostrar.
  // Sem responsável escolhido, quem cria o POP é quem o abriu (decisão 183): o cartão mostra essa pessoa.
  const autor = d.responsavel ?? d.criador ?? null;
  if (!autor && !podeEscolher) return null;

  function abrirEscolha() {
    setEscolhendo(true);
    if (!pessoas) { setErroDaLista(''); listarConvidaveis().then(setPessoas).catch(() => setErroDaLista(ERRO_DA_LISTA)); }
  }
  async function escolher(id: string) {
    setSalvando(true);
    try { setD(await definirResponsavel(popId, id || null)); setEscolhendo(false); }
    catch (e) { void avisar('Não foi possível escolher o responsável.', e instanceof Error ? e.message : ''); }
    finally { setSalvando(false); }
  }
  const souEu = !!eu?.enabled && autor?.id === eu.personId;

  return (
    <section className="cartao cartao-lateral" aria-labelledby="titulo-responsavel-pop">
      <h3 id="titulo-responsavel-pop">Responsável pela criação</h3>
      {autor ? (
        <>
          <div className="quem-pessoa">
            <span className={`avatar avatar-${corDoAvatar(autor.nome)}`} aria-hidden="true">{iniciais(autor.nome)}</span>
            <strong>{autor.nome}{souEu && <small className="quem-voce"> (você)</small>}</strong>
          </div>
          <p className="lateral-texto">
            {concluido
              ? <span className="responsavel-situacao concluida"><Icone nome="check" tamanho={14} />Criação concluída em {data(publicadoEm!)}</span>
              : <span className="responsavel-situacao"><span className="responsavel-ponto" aria-hidden="true" />Criação pendente até a publicação</span>}
            {d.responsavel
              ? d.atribuido_em && !concluido && <span className="responsavel-origem">Atribuído{d.atribuido_por ? ` por ${d.atribuido_por}` : ''} em {data(d.atribuido_em)}</span>
              : <span className="responsavel-origem">{souEu ? 'Você criou este POP' : 'Criou o POP'}; ninguém foi escolhido para a criação.</span>}
          </p>
        </>
      ) : <p className="lateral-texto">Nenhuma pessoa escolhida.</p>}
      {podeEscolher && !escolhendo && (
        <button type="button" className="btn btn-largo" onClick={abrirEscolha}><Icone nome="pessoa" tamanho={16} />{d.responsavel ? 'Trocar pessoa' : 'Escolher pessoa'}</button>
      )}
      {podeEscolher && escolhendo && (
        <SeletorDePessoa embutido rotulo="Pessoa responsável" pessoas={opcoes(pessoas, d.validacao?.validador?.id)} nenhum="Ninguém" desabilitado={salvando} erro={erroDaLista}
          valor={d.responsavel ? { tipo: 'pessoa', id: d.responsavel.id, nome: d.responsavel.nome } : null}
          aoEscolher={(o) => void escolher(o?.id ?? '')} aoCancelar={() => setEscolhendo(false)} />
      )}
    </section>
  );
}
