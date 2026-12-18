'use client';
import { useEffect, useState } from 'react';
import { avisar } from '@/components/Dialogos';
import { NOTA_DOS_PAPEIS, TabelaDePapeis } from '@/components/acesso/TabelaDePapeis';
import { Icone } from '@/components/Icone';
import { MarcaDaOpcao, SeletorDePessoa, type OpcaoDoSeletor } from '@/components/SeletorDePessoa';
import { NOME_DO_PAPEL, NOME_DO_RECURSO, PAPEIS, PAPEIS_DO_PADRAO, type Papel, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { definirAcesso, obterAcessos, restringirAcesso, useAcesso, type AcessosDoRecurso, type Titular } from '@/lib/acessos';

// Acessos de uma organização, área, processo ou POP (decisões 178 e 179): o acesso padrão, quem tem papel ali, o que
// vem herdado de cima, o que nasce de uma atribuição e o acesso restrito. Só aparece para quem gerencia os acessos do recurso; o servidor confere de novo em cada mudança.

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');
const ONDE: Record<TipoDeRecurso, string> = { organizacao: 'da organização', area: 'da área', processo: 'do processo', pop: 'do POP' };
// De onde o recurso herda, para o texto do acesso restrito.
const ACIMA: Record<TipoDeRecurso, string> = { organizacao: '', area: 'à organização', processo: 'à área ou à organização', pop: 'ao processo' };

/** O botão "Acessos" do cabeçalho: só para quem gerencia os acessos do recurso. */
export function BotaoDeAcessos({ recurso, id, nome }: { recurso: TipoDeRecurso; id: string; nome: string }) {
  const acesso = useAcesso(recurso, id);
  const [aberto, setAberto] = useState(false);
  if (!acesso.ativo || !acesso.pode('acessos')) return null;
  return (
    <>
      <button type="button" className="btn" onClick={() => setAberto(true)}><Icone nome="escudo" tamanho={16} />Acessos</button>
      {aberto && <DialogoDeAcessos recurso={recurso} id={id} nome={nome} aoFechar={() => setAberto(false)} />}
    </>
  );
}

const detalheDe = (t: Titular) => (t.tipo === 'grupo' ? `Grupo · ${t.total_pessoas ?? 0} ${t.total_pessoas === 1 ? 'pessoa' : 'pessoas'}` : t.email);
const paraOpcao = (t: Titular): OpcaoDoSeletor => ({ tipo: t.tipo, id: t.id, nome: t.nome, detalhe: t.tipo === 'grupo' ? `${t.total_pessoas ?? 0} ${t.total_pessoas === 1 ? 'pessoa' : 'pessoas'}` : t.email });

function Quem({ t }: { t: Titular }) {
  return (
    <>
      <MarcaDaOpcao o={{ tipo: t.tipo, nome: t.nome, detalhe: t.email }} />
      <span className="acesso-quem">
        <strong>{t.nome}</strong>
        <small>{detalheDe(t)}</small>
      </span>
    </>
  );
}

export function DialogoDeAcessos({ recurso, id, nome, aoFechar }: { recurso: TipoDeRecurso; id: string; nome: string; aoFechar: () => void }) {
  const [d, setD] = useState<AcessosDoRecurso | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [novo, setNovo] = useState<OpcaoDoSeletor | null>(null);
  const [vendoPapeis, setVendoPapeis] = useState(false);
  const [papelNovo, setPapelNovo] = useState<Papel>('leitor');

  useEffect(() => { obterAcessos(recurso, id).then(setD).catch((e) => setErro(msg(e))); }, [recurso, id]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (vendoPapeis) setVendoPapeis(false); else aoFechar(); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar, vendoPapeis]);

  async function mudar(acao: () => Promise<AcessosDoRecurso>, falha: string) {
    setOcupado(true);
    try { setD(await acao()); } catch (e) { void avisar(falha, msg(e)); } finally { setOcupado(false); }
  }
  const adicionar = () => {
    if (!novo) return;
    void mudar(() => definirAcesso(recurso, id, { tipo: novo.tipo, id: novo.id }, papelNovo), 'Não foi possível dar o acesso.').then(() => setNovo(null));
  };
  const restringivel = recurso !== 'organizacao';

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="acessos-titulo" onClick={aoFechar}>
      <div className="dialog dialog-lg dialogo-acessos" onClick={(e) => e.stopPropagation()}>
        <div className="dialogo-topo">
          <span className="lateral-icone icone-indigo"><Icone nome="escudo" tamanho={20} /></span>
          <div className="dialogo-topo-texto">
            <h2 id="acessos-titulo">Acessos</h2>
            <p className="acessos-recurso">{NOME_DO_RECURSO[recurso]} {nome}</p>
          </div>
          <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>

        {erro && <p className="form-erro" role="alert">{erro}</p>}
        {!d && !erro && <p className="notice">Carregando…</p>}
        {d && (
          <>
            {d.padrao && (
              <div className="acessos-restrito">
                <span className="acessos-restrito-texto">
                  <strong id="rotulo-padrao">Acesso padrão</strong>
                  <small>O que toda pessoa cadastrada recebe aqui.</small>
                </span>
                <select className="acessos-padrao" aria-labelledby="rotulo-padrao" value={d.padrao.papel ?? ''} disabled={ocupado}
                  onChange={(e) => void mudar(() => definirAcesso(recurso, id, { tipo: 'grupo', id: d.padrao!.grupo_id }, (e.target.value || null) as Papel | null), 'Não foi possível mudar o acesso padrão.')}>
                  <option value="">{d.padrao.herdado ? `Herdado: ${NOME_DO_PAPEL[d.padrao.herdado.papel]}` : 'Nenhum'}</option>
                  {PAPEIS_DO_PADRAO.map((p) => <option key={p} value={p}>{NOME_DO_PAPEL[p]}</option>)}
                </select>
              </div>
            )}
            {restringivel && (
              <div className="acessos-restrito">
                <span className="acessos-restrito-texto">
                  <strong id="rotulo-restrito">Acesso restrito</strong>
                  <small>{d.recurso.restrito ? 'Só quem está nesta lista acessa.' : `Quem tem acesso ${ACIMA[recurso]} também acessa aqui.`}</small>
                </span>
                <button type="button" role="switch" aria-checked={d.recurso.restrito} aria-labelledby="rotulo-restrito" className={`interruptor${d.recurso.restrito ? ' ligado' : ''}`} disabled={ocupado}
                  onClick={() => void mudar(() => restringirAcesso(recurso as 'area' | 'processo' | 'pop', id, !d.recurso.restrito), 'Não foi possível mudar a restrição.')}><span /></button>
              </div>
            )}

            <div className="acessos-adicionar">
              <div className="campo-seletor">
                <span className="campo-rotulo">Pessoa ou grupo</span>
                <SeletorDePessoa rotulo="Pessoa ou grupo" pessoas={d.disponiveis.pessoas.map(paraOpcao)} grupos={d.disponiveis.grupos.map(paraOpcao)} valor={novo} aoEscolher={setNovo} desabilitado={ocupado} />
              </div>
              <label className="field">
                <span>Papel</span>
                <select value={papelNovo} onChange={(e) => setPapelNovo(e.target.value as Papel)} disabled={ocupado}>
                  {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </label>
              <button type="button" className="btn btn-primary" disabled={!novo || ocupado} onClick={adicionar}><Icone nome="mais" tamanho={16} />Adicionar</button>
              <p className="acessos-papel-resumo">{PAPEIS.find((p) => p.id === papelNovo)?.nome}: {PAPEIS.find((p) => p.id === papelNovo)?.resumo} <button type="button" className="link-acao" onClick={() => setVendoPapeis(true)}>Ver o que cada papel pode</button></p>
            </div>

            <section aria-labelledby="acessos-diretos">
              <h3 id="acessos-diretos" className="acessos-secao">Com acesso aqui<small>{d.diretos.length}</small></h3>
              {d.diretos.length === 0
                ? <p className="notice">Ninguém com acesso dado aqui.</p>
                : (
                  <ul className="acessos-lista">
                    {d.diretos.map((x) => (
                      <li key={`${x.titular.tipo}:${x.titular.id}`}>
                        <Quem t={x.titular} />
                        <select value={x.papel} disabled={ocupado} aria-label={`Papel de ${x.titular.nome}`}
                          onChange={(e) => void mudar(() => definirAcesso(recurso, id, x.titular, e.target.value as Papel), 'Não foi possível mudar o papel.')}>
                          {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                        </select>
                        <button type="button" className="btn btn-ghost btn-icon btn-lixo" disabled={ocupado} aria-label={`Tirar o acesso de ${x.titular.nome}`} title="Tirar o acesso"
                          onClick={() => void mudar(() => definirAcesso(recurso, id, x.titular, null), 'Não foi possível tirar o acesso.')}><Icone nome="lixo" tamanho={18} /></button>
                      </li>
                    ))}
                  </ul>
                )}
            </section>

            {d.atribuidos.length > 0 && (
              <section aria-labelledby="acessos-atribuidos">
                <h3 id="acessos-atribuidos" className="acessos-secao">Por atribuição<small>{d.atribuidos.length}</small></h3>
                <ul className="acessos-lista herdados">
                  {d.atribuidos.map((x) => (
                    <li key={`${x.titular.id}:${x.motivo}`}>
                      <Quem t={x.titular} />
                      <span className="acesso-herdado"><strong>{x.papel ? NOME_DO_PAPEL[x.papel] : 'Regras de negócio'}</strong><small>{x.motivo}</small></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {d.herdados.length > 0 && (
              <section aria-labelledby="acessos-herdados">
                <h3 id="acessos-herdados" className="acessos-secao">Herdado<small>{d.herdados.length}</small></h3>
                <ul className="acessos-lista herdados">
                  {d.herdados.map((x) => (
                    <li key={`${x.titular.tipo}:${x.titular.id}`}>
                      <Quem t={x.titular} />
                      <span className="acesso-herdado"><strong>{NOME_DO_PAPEL[x.papel]}</strong><small>{ONDE[x.origem.tipo]} {x.origem.nome}</small></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <p className="acessos-rodape"><Icone nome="info" tamanho={15} />Administradores acessam tudo e não aparecem nesta lista.</p>
          </>
        )}
      </div>
      {vendoPapeis && (
        <div className="overlay overlay-dialogo" role="dialog" aria-modal="true" aria-labelledby="papeis-titulo" onClick={(e) => { e.stopPropagation(); setVendoPapeis(false); }}>
          <div className="dialog dialogo-papeis" onClick={(e) => e.stopPropagation()}>
            <div className="dialogo-topo">
              <div className="dialogo-topo-texto"><h2 id="papeis-titulo">O que cada papel pode fazer</h2></div>
              <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={() => setVendoPapeis(false)} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
            </div>
            <TabelaDePapeis />
            <p className="acessos-rodape"><Icone nome="info" tamanho={15} />{NOTA_DOS_PAPEIS}</p>
          </div>
        </div>
      )}
    </div>
  );
}
