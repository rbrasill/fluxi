'use client';
import { useEffect, useState } from 'react';
import { avisar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { ehGestor, useEu } from '@/lib/auth/eu';
import { corDoAvatar, iniciais } from '@/lib/iniciais';
import { listarConvidaveis, type PessoaConvidavel } from '@/lib/pessoas';
import { definirResponsavel, obterResponsavel, type ResponsavelDoPop as Dados } from '@/lib/pops';

// Responsável pela criação do POP (decisão 175), na coluna lateral do editor: gestores e administradores escolhem
// a pessoa; ela vê a pendência no Início até o POP ser publicado. Mesmo desenho de "Quem confirma as regras".

const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const dataHora = (iso: string) => { const d = new Date(iso); const fuso = { timeZone: 'America/Sao_Paulo' } as const; return `${d.toLocaleDateString('pt-BR', fuso)} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', ...fuso })}`; };

export function ResponsavelDoPop({ popId, publicadoEm, arquivado }: { popId: string; publicadoEm: string | null; arquivado: boolean }) {
  const eu = useEu();
  const gestor = ehGestor(eu);
  const [d, setD] = useState<Dados | null>(null);
  const [pessoas, setPessoas] = useState<PessoaConvidavel[] | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { obterResponsavel(popId).then(setD).catch(() => setD(null)); }, [popId]);

  if (!d?.disponivel) return null;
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
            <strong>{por}{!!eu?.enabled && d.responsavel?.id === eu.personId && <small className="quem-voce"> (você)</small>}</strong>
          </div>
        )}
        <p className="lateral-texto"><span className="responsavel-situacao concluida"><Icone nome="check" tamanho={14} />Criação concluída em {dataHora(d.criacao.em)}</span></p>
      </section>
    );
  }
  const podeEscolher = gestor && !arquivado && !concluido;
  // Sem responsável e sem poder escolher (POP publicado ou arquivado, ou quem não é gestor): o cartão não tem o que mostrar.
  if (!d.responsavel && !podeEscolher) return null;

  function abrirEscolha() {
    setEscolhendo(true);
    if (!pessoas) listarConvidaveis().then(setPessoas).catch(() => setPessoas([]));
  }
  async function escolher(id: string) {
    setSalvando(true);
    try { setD(await definirResponsavel(popId, id || null)); setEscolhendo(false); }
    catch (e) { void avisar('Não foi possível escolher o responsável.', e instanceof Error ? e.message : ''); }
    finally { setSalvando(false); }
  }
  const souEu = !!eu?.enabled && d.responsavel?.id === eu.personId;

  return (
    <section className="cartao cartao-lateral" aria-labelledby="titulo-responsavel-pop">
      <h3 id="titulo-responsavel-pop">Responsável pela criação</h3>
      {d.responsavel ? (
        <>
          <div className="quem-pessoa">
            <span className={`avatar avatar-${corDoAvatar(d.responsavel.nome)}`} aria-hidden="true">{iniciais(d.responsavel.nome)}</span>
            <strong>{d.responsavel.nome}{souEu && <small className="quem-voce"> (você)</small>}</strong>
          </div>
          <p className="lateral-texto">
            {concluido
              ? <span className="responsavel-situacao concluida"><Icone nome="check" tamanho={14} />Criação concluída em {data(publicadoEm!)}</span>
              : <span className="responsavel-situacao"><span className="responsavel-ponto" aria-hidden="true" />Criação pendente até a publicação</span>}
            {d.atribuido_em && !concluido && <span className="responsavel-origem">Atribuído{d.atribuido_por ? ` por ${d.atribuido_por}` : ''} em {data(d.atribuido_em)}</span>}
          </p>
        </>
      ) : <p className="lateral-texto">Nenhuma pessoa escolhida.</p>}
      {podeEscolher && !escolhendo && (
        <button type="button" className="btn btn-largo" onClick={abrirEscolha}><Icone nome="pessoa" tamanho={16} />{d.responsavel ? 'Trocar pessoa' : 'Escolher pessoa'}</button>
      )}
      {podeEscolher && escolhendo && (
        <label className="field">
          <span>Pessoa responsável</span>
          <select autoFocus defaultValue={d.responsavel?.id ?? ''} disabled={pessoas === null || salvando} onChange={(e) => void escolher(e.target.value)}>
            <option value="">{pessoas === null ? 'Carregando…' : 'Ninguém'}</option>
            {(pessoas ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
      )}
    </section>
  );
}
