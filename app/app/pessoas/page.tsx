'use client';
import { useCallback, useEffect, useState } from 'react';
import { avisar, confirmar } from '@/components/Dialogos';
import { Icone } from '@/components/Icone';
import { SoAdministradores } from '@/components/SoAdministradores';
import { CAPACIDADES, NOME_DO_PAPEL, NOME_DO_RECURSO, PACOTE, PAPEIS } from '@/lib/acesso/papeis';
import { acessosDaPessoa, alterarGrupo, criarGrupo, excluirGrupo, listarEventosDeAcesso, listarGrupos, resumoDasPessoas, type AcessosDaPessoa, type EventoDeAcesso, type Grupo, type ResumoDasPessoas } from '@/lib/acessos';
import { corDoAvatar, iniciais } from '@/lib/iniciais';
import { ROTULO_NIVEL, alterarPessoa, criarPessoa, excluirPessoa, listarPessoas, type Nivel, type PessoaResumo } from '@/lib/pessoas';

// Controle de acesso (decisões 50 e 178): quem pode entrar no INCFlow, os grupos, o que cada papel pode fazer e o
// histórico das mudanças. Só administradores: o servidor recusa os outros, e a tela nem abre para eles (decisão 64).
// O papel de cada pessoa ou grupo é dado na própria organização, área ou processo, pelo botão "Acessos".
// Antes da migração 0039 (sem papéis), a tela mostra só as pessoas, com os três níveis antigos.

const TITULO = 'Controle de acesso';
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Sem papéis: os três níveis antigos. Com papéis: administrador ou não (o resto vem dos papéis em cada lugar).
const NIVEIS_ANTIGOS: Nivel[] = ['comum', 'gestor', 'admin'];
const NIVEIS: Nivel[] = ['comum', 'admin'];
const AJUDA_ANTIGA: Record<Nivel, string> = {
  comum: 'Usa o INCFlow e conversa com a Maia quando é convidado. Não cadastra pessoas.',
  gestor: 'Tudo do acesso comum, e também convida pessoas para conversas com a Maia.',
  admin: 'Tudo do gestor, e também cadastra pessoas, muda acessos e vê o Painel da Maia.',
};
const ROTULO: Record<Nivel, string> = { comum: 'Usuário', gestor: 'Usuário', admin: 'Administrador' };
const AJUDA: Record<Nivel, string> = {
  comum: 'Acessa só o que for liberado nas organizações, áreas e processos.',
  gestor: '',
  admin: 'Acessa tudo e gerencia pessoas, grupos e acessos.',
};

type Aba = 'pessoas' | 'grupos' | 'papeis' | 'historico';
const ABAS: { id: Aba; rotulo: string }[] = [{ id: 'pessoas', rotulo: 'Pessoas' }, { id: 'grupos', rotulo: 'Grupos' }, { id: 'papeis', rotulo: 'Papéis' }, { id: 'historico', rotulo: 'Histórico' }];

export default function PessoasPage() {
  return <SoAdministradores titulo={TITULO}><Controle /></SoAdministradores>;
}

function Controle() {
  const [aba, setAba] = useState<Aba>('pessoas');
  const [lista, setLista] = useState<PessoaResumo[] | null>(null);
  const [erro, setErro] = useState('');
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [ativo, setAtivo] = useState(false); // o controle por papéis está ligado
  const [resumo, setResumo] = useState<ResumoDasPessoas | null>(null);

  const carregarPessoas = useCallback(() => listarPessoas().then(setLista).catch((e) => { setErro(msg(e)); setLista([]); }), []);
  const carregarGrupos = useCallback(() => Promise.all([listarGrupos(), resumoDasPessoas()])
    .then(([g, r]) => { setAtivo(g.ativo); setGrupos(g.grupos); setResumo(r); }).catch(() => setGrupos([])), []);
  useEffect(() => { void carregarPessoas(); void carregarGrupos(); }, [carregarPessoas, carregarGrupos]);

  return (
    <div className="page pagina-pessoas">
      <nav className="trilha" aria-label="Caminho"><span>Conta</span><Icone nome="avancar" tamanho={14} /><span aria-current="page">{TITULO}</span></nav>
      <div className="page-head">
        <div>
          <h1>{TITULO}</h1>
          {!ativo && <p>Só quem está nesta lista entra no INCFlow.</p>}
        </div>
      </div>
      {ativo && (
        <div className="segmented abas-acesso" role="tablist" aria-label={TITULO}>
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" id={`aba-${a.id}`} aria-selected={aba === a.id} aria-controls={`painel-${a.id}`} onClick={() => setAba(a.id)}>
              {a.rotulo}{a.id === 'pessoas' && lista ? <span className="conta-aba">{lista.length}</span> : a.id === 'grupos' && grupos ? <span className="conta-aba">{grupos.length}</span> : null}
            </button>
          ))}
        </div>
      )}
      <div role="tabpanel" id="painel-pessoas" aria-labelledby={ativo ? 'aba-pessoas' : undefined} hidden={aba !== 'pessoas'}>
        <Pessoas lista={lista} erro={erro} ativo={ativo} resumo={resumo} carregar={carregarPessoas} />
      </div>
      {ativo && aba === 'grupos' && <div role="tabpanel" id="painel-grupos" aria-labelledby="aba-grupos"><Grupos grupos={grupos} pessoas={lista ?? []} recarregar={carregarGrupos} /></div>}
      {ativo && aba === 'papeis' && <div role="tabpanel" id="painel-papeis" aria-labelledby="aba-papeis"><Papeis /></div>}
      {ativo && aba === 'historico' && <div role="tabpanel" id="painel-historico" aria-labelledby="aba-historico"><Historico /></div>}
    </div>
  );
}

function Pessoas({ lista, erro, ativo, resumo, carregar }: { lista: PessoaResumo[] | null; erro: string; ativo: boolean; resumo: ResumoDasPessoas | null; carregar: () => Promise<unknown> }) {
  const niveis = ativo ? NIVEIS : NIVEIS_ANTIGOS;
  const rotulo = ativo ? ROTULO : ROTULO_NIVEL;
  const ajuda = ativo ? AJUDA : AJUDA_ANTIGA;
  // Com papéis, o nível antigo "gestor" conta como usuário.
  const nivelDe = (p: PessoaResumo): Nivel => (ativo && p.nivel === 'gestor' ? 'comum' : p.nivel);
  type Filtro = 'todos' | Nivel;
  const filtros: { id: Filtro; rotulo: string }[] = ativo
    ? [{ id: 'todos', rotulo: 'Todos' }, { id: 'admin', rotulo: 'Administradores' }, { id: 'comum', rotulo: 'Usuários' }]
    : [{ id: 'todos', rotulo: 'Todos' }, { id: 'admin', rotulo: 'Administradores' }, { id: 'gestor', rotulo: 'Gestores' }, { id: 'comum', rotulo: 'Comuns' }];
  const [eu, setEu] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [nivel, setNivel] = useState<Nivel>('comum');
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [editando, setEditando] = useState<PessoaResumo | null>(null);
  const [vendoAcessos, setVendoAcessos] = useState<PessoaResumo | null>(null);

  useEffect(() => {
    fetch('/api/auth/eu').then((r) => (r.ok ? r.json() : null)).then((j) => setEu(j?.personId ?? null)).catch(() => {});
  }, []);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      await criarPessoa({ nome, email, nivel });
      setNome(''); setEmail(''); setNivel('comum');
      await carregar();
    } catch (err) {
      void avisar('Não foi possível cadastrar.', msg(err));
    } finally {
      setSalvando(false);
    }
  }

  async function mudarNivel(p: PessoaResumo, novo: Nivel) {
    if (!(await confirmar({ titulo: `Mudar ${p.nome} para ${rotulo[novo]}?`, mensagem: 'A pessoa precisa entrar de novo para o acesso novo valer.', acao: 'Mudar' }))) return;
    try { await alterarPessoa(p.id, { nivel: novo }); await carregar(); } catch (err) { void avisar('Não foi possível mudar o acesso.', msg(err)); }
  }

  async function remover(p: PessoaResumo) {
    if (!(await confirmar({ titulo: `Remover ${p.nome}?`, mensagem: 'A pessoa deixa de conseguir entrar no INCFlow, e a sessão aberta dela cai. O que ela fez continua no sistema.', acao: 'Remover', perigo: true }))) return;
    try { await excluirPessoa(p.id); await carregar(); } catch (err) { void avisar('Não foi possível remover.', msg(err)); }
  }

  const termo = semAcento(busca.trim());
  const contagem: Record<Filtro, number> = { todos: lista?.length ?? 0, admin: 0, gestor: 0, comum: 0 };
  for (const p of lista ?? []) contagem[nivelDe(p)]++;
  const visiveis = (lista ?? []).filter((p) => (filtro === 'todos' || nivelDe(p) === filtro) && (!termo || semAcento(`${p.nome} ${p.email}`).includes(termo)));
  // Com papéis: quem ainda não recebeu acesso a nada (nem por grupo).
  const semAcesso = (p: PessoaResumo) => ativo && !!resumo?.ativo && p.nivel !== 'admin' && !resumo.pessoas[p.id]?.acessos && !resumo.por_grupo?.[p.id] && !resumo.padrao_com_acesso;

  return (
    <>
      <div className="proc-grade pessoas-grade">
        <section className="cartao lista-pops-cartao" aria-labelledby="titulo-pessoas">
          <div className="lista-pops-topo pessoas-topo">
            <h2 id="titulo-pessoas" className="titulo-com-conta">Pessoas com acesso{lista && <small>{lista.length} {lista.length === 1 ? 'pessoa' : 'pessoas'}</small>}</h2>
            <label className="campo-busca busca-pops">
              <Icone nome="busca" tamanho={18} />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou e-mail" aria-label="Buscar pessoa" />
            </label>
          </div>
          <div className="lista-pops-filtros">
            <div className="segmented filtro-pops" role="tablist" aria-label="Filtrar por acesso">
              {filtros.map((f) => (
                <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.rotulo}<span className="conta-aba">{contagem[f.id]}</span></button>
              ))}
            </div>
          </div>
          {erro && <p className="lista-pops-vazia form-erro" role="alert">{erro}</p>}
          {lista === null && <p className="lista-pops-vazia">Carregando…</p>}
          {lista && visiveis.length === 0 && !erro && <p className="lista-pops-vazia">{busca.trim() ? `Ninguém com “${busca.trim()}”.` : 'Ninguém com esse acesso.'}</p>}
          {visiveis.length > 0 && (
            <ul className="pops-linhas pessoas-linhas">
              {visiveis.map((p) => {
                const gruposDela = resumo?.pessoas[p.id]?.grupos ?? [];
                return (
                  <li key={p.id} className="pop-linha pessoa-linha">
                    <span className={`avatar avatar-grande avatar-${corDoAvatar(p.email)}`} aria-hidden="true">{iniciais(p.nome)}</span>
                    <div className="pop-linha-info">
                      <strong className="pessoa-nome">{p.nome}{p.id === eu ? <span className="chip-voce">você</span> : null}{semAcesso(p) ? <span className="chip-sem-acesso">Sem acesso</span> : null}</strong>
                      <span className="pessoa-email">{p.email}{ativo && gruposDela.length > 0 ? ` · ${gruposDela.join(', ')}` : ''}</span>
                    </div>
                    <label className={`pessoa-nivel nivel-${nivelDe(p)}`}>
                      <span className="sr-only">Acesso de {p.nome}</span>
                      <select value={nivelDe(p)} onChange={(e) => void mudarNivel(p, e.target.value as Nivel)} disabled={p.id === eu} title={p.id === eu ? 'Você não pode mudar o próprio acesso' : undefined}>
                        {niveis.map((n) => <option key={n} value={n}>{rotulo[n]}</option>)}
                      </select>
                    </label>
                    {ativo && <button type="button" className="btn btn-ghost btn-icon" onClick={() => setVendoAcessos(p)} aria-label={`Ver os acessos de ${p.nome}`} title="Ver os acessos"><Icone nome="escudo" tamanho={18} /></button>}
                    <button type="button" className="btn btn-ghost btn-icon btn-editar-pessoa" onClick={() => setEditando(p)} aria-label={`Editar ${p.nome}`} title="Editar nome e e-mail"><Icone nome="editar" tamanho={18} /></button>
                    <button type="button" className="btn btn-ghost btn-icon btn-lixo" onClick={() => void remover(p)} disabled={p.id === eu} aria-label={`Remover ${p.nome}`} title={p.id === eu ? 'Você não pode remover a si mesmo' : 'Remover o acesso'}><Icone nome="lixo" tamanho={18} /></button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="proc-coluna">
          <form className="cartao cartao-lateral" onSubmit={adicionar} aria-labelledby="titulo-cadastrar">
            <div className="lateral-topo">
              <span className="lateral-icone icone-indigo"><Icone nome="pessoa-mais" tamanho={20} /></span>
              <h3 id="titulo-cadastrar">Cadastrar pessoa</h3>
            </div>
            <label className="field"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required minLength={2} placeholder="Ex.: Ana Souza" /></label>
            <label className="field"><span>E-mail corporativo</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} required placeholder="ana.souza@empresa.com.br" /></label>
            <fieldset className="opcoes-acesso">
              <legend>Acesso</legend>
              {niveis.map((n) => (
                <label key={n} className={`opcao-acesso${nivel === n ? ' marcada' : ''}`}>
                  <input type="radio" name="nivel" value={n} checked={nivel === n} onChange={() => setNivel(n)} />
                  <span><strong>{rotulo[n]}</strong><small>{ajuda[n]}</small></span>
                </label>
              ))}
            </fieldset>
            <button className="btn btn-primary btn-largo" disabled={salvando || nome.trim().length < 2 || !email.trim()}><Icone nome="mais" tamanho={16} />{salvando ? 'Cadastrando…' : 'Cadastrar pessoa'}</button>
          </form>

          <section className="cartao cartao-lateral" aria-labelledby="titulo-sem-senha">
            <div className="lateral-topo">
              <span className="lateral-icone icone-verde"><Icone nome="escudo" tamanho={20} /></span>
              <h3 id="titulo-sem-senha">Acesso sem senha</h3>
            </div>
            <p className="lateral-texto">A pessoa digita o e-mail corporativo na tela de entrada e recebe um código na hora. Ao remover alguém daqui, o acesso deixa de funcionar.</p>
          </section>
        </aside>
      </div>
      {editando && <EditarPessoa pessoa={editando} souEu={editando.id === eu} aoSalvar={() => { setEditando(null); void carregar(); }} aoFechar={() => setEditando(null)} />}
      {vendoAcessos && <AcessosDaPessoaDialogo pessoa={vendoAcessos} aoFechar={() => setVendoAcessos(null)} />}
    </>
  );
}

// Por que a pessoa tem acesso (decisão 179): tudo o que dá acesso a ela e de onde vem.
function AcessosDaPessoaDialogo({ pessoa, aoFechar }: { pessoa: PessoaResumo; aoFechar: () => void }) {
  const [d, setD] = useState<AcessosDaPessoa | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => { acessosDaPessoa(pessoa.id).then(setD).catch((e) => setErro(msg(e))); }, [pessoa.id]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="acessos-da-pessoa-titulo" onClick={aoFechar}>
      <div className="dialog dialog-lg dialogo-acessos" onClick={(e) => e.stopPropagation()}>
        <div className="dialogo-topo">
          <span className={`avatar avatar-grande avatar-${corDoAvatar(pessoa.email)}`} aria-hidden="true">{iniciais(pessoa.nome)}</span>
          <div className="dialogo-topo-texto">
            <h2 id="acessos-da-pessoa-titulo">Acessos de {pessoa.nome}</h2>
            {d && d.grupos.length > 0 && <p className="acessos-recurso">Grupos: {d.grupos.join(', ')}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        {!d && !erro && <p className="notice">Carregando…</p>}
        {d?.pessoa.admin && <p className="notice">Administrador: acessa tudo.</p>}
        {d && !d.pessoa.admin && d.fontes.length === 0 && <p className="notice">Sem acesso a nenhuma organização, área, processo ou POP.</p>}
        {d && d.fontes.length > 0 && (
          <>
            <ul className="acessos-lista fontes-de-acesso">
              {d.fontes.map((f, i) => (
                <li key={i}>
                  <span className="acesso-quem">
                    <strong><span className="fonte-tipo">{NOME_DO_RECURSO[f.tipo]}</span>{f.nome}{f.restrito ? <span className="chip-voce">restrito</span> : null}</strong>
                    {f.caminho && <small>{f.caminho}</small>}
                  </span>
                  <span className="acesso-herdado"><strong>{f.papel ? NOME_DO_PAPEL[f.papel] : '—'}</strong><small>{f.detalhe}</small></span>
                </li>
              ))}
            </ul>
            <p className="acessos-rodape"><Icone nome="info" tamanho={15} />O que está dentro de cada lugar herda dele. Vale o mais específico; no mesmo lugar, o papel individual vence o do grupo.</p>
          </>
        )}
      </div>
    </div>
  );
}

// Grupos (decisão 178): reúnem pessoas para receber acesso de uma vez. Quem sai do grupo perde o acesso dado por ele.
function Grupos({ grupos, pessoas, recarregar }: { grupos: Grupo[] | null; pessoas: PessoaResumo[]; recarregar: () => Promise<unknown> }) {
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [editando, setEditando] = useState<Grupo | null>(null);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      const { id } = await criarGrupo({ nome: nome.trim(), descricao: descricao.trim() });
      setNome(''); setDescricao('');
      await recarregar();
      // Abre o grupo novo para escolher as pessoas.
      setEditando({ id, nome: nome.trim(), descricao: descricao.trim(), padrao: false, pessoas: [], total_pessoas: 0, total_acessos: 0 });
    } catch (err) { void avisar('Não foi possível criar o grupo.', msg(err)); } finally { setSalvando(false); }
  }
  async function excluir(g: Grupo) {
    const acessos = !g.total_acessos ? '' : g.total_acessos === 1 ? ' O acesso dado por ele deixa de valer.' : ` Os ${g.total_acessos} acessos dados por ele deixam de valer.`;
    if (!(await confirmar({ titulo: `Excluir o grupo ${g.nome}?`, mensagem: `As pessoas continuam cadastradas.${acessos}`, acao: 'Excluir', perigo: true }))) return;
    try { await excluirGrupo(g.id); await recarregar(); } catch (err) { void avisar('Não foi possível excluir o grupo.', msg(err)); }
  }
  const conta = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

  return (
    <>
      <div className="proc-grade pessoas-grade">
        <section className="cartao lista-pops-cartao" aria-labelledby="titulo-grupos">
          <div className="lista-pops-topo pessoas-topo">
            <h2 id="titulo-grupos" className="titulo-com-conta">Grupos{grupos && <small>{conta(grupos.length, 'grupo', 'grupos')}</small>}</h2>
          </div>
          {grupos === null && <p className="lista-pops-vazia">Carregando…</p>}
          {grupos && grupos.length > 0 && (
            <ul className="pops-linhas pessoas-linhas">
              {grupos.map((g) => (
                <li key={g.id} className="pop-linha pessoa-linha">
                  <span className="avatar avatar-grande avatar-grupo" aria-hidden="true"><Icone nome="pessoas" tamanho={22} /></span>
                  <div className="pop-linha-info">
                    <strong className="pessoa-nome">{g.nome}{g.padrao ? <span className="chip-voce">padrão</span> : null}</strong>
                    <span className="pessoa-email">{conta(g.total_pessoas, 'pessoa', 'pessoas')} · {g.total_acessos ? conta(g.total_acessos, 'acesso', 'acessos') : 'sem acesso'}{g.descricao ? ` · ${g.descricao}` : ''}</span>
                  </div>
                  {!g.padrao && <button type="button" className="btn" onClick={() => setEditando(g)}><Icone nome="editar" tamanho={16} />Editar</button>}
                  {!g.padrao && <button type="button" className="btn btn-ghost btn-icon btn-lixo" onClick={() => void excluir(g)} aria-label={`Excluir o grupo ${g.nome}`} title="Excluir o grupo"><Icone nome="lixo" tamanho={18} /></button>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="proc-coluna">
          <form className="cartao cartao-lateral" onSubmit={criar} aria-labelledby="titulo-novo-grupo">
            <div className="lateral-topo">
              <span className="lateral-icone icone-indigo"><Icone nome="pessoas" tamanho={20} /></span>
              <h3 id="titulo-novo-grupo">Novo grupo</h3>
            </div>
            <label className="field"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required minLength={2} placeholder="Ex.: Departamento Pessoal" /></label>
            <label className="field"><span>Descrição (opcional)</span><input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={300} /></label>
            <button className="btn btn-primary btn-largo" disabled={salvando || nome.trim().length < 2}><Icone nome="mais" tamanho={16} />{salvando ? 'Criando…' : 'Criar grupo'}</button>
          </form>
        </aside>
      </div>
      {editando && <EditarGrupo grupo={editando} pessoas={pessoas} aoSalvar={() => { setEditando(null); void recarregar(); }} aoFechar={() => setEditando(null)} />}
    </>
  );
}

function EditarGrupo({ grupo, pessoas, aoSalvar, aoFechar }: { grupo: Grupo; pessoas: PessoaResumo[]; aoSalvar: () => void; aoFechar: () => void }) {
  const [nome, setNome] = useState(grupo.nome);
  const [descricao, setDescricao] = useState(grupo.descricao);
  const [marcadas, setMarcadas] = useState(() => new Set(grupo.pessoas));
  const [busca, setBusca] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !salvando) aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [salvando, aoFechar]);

  const termo = semAcento(busca.trim());
  const filtradas = pessoas.filter((p) => !termo || semAcento(`${p.nome} ${p.email}`).includes(termo));
  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true); setErro('');
    try { await alterarGrupo(grupo.id, { nome: nome.trim(), descricao: descricao.trim(), pessoas: [...marcadas] }); aoSalvar(); }
    catch (err) { setErro(msg(err)); setSalvando(false); }
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="editar-grupo-titulo" onClick={() => !salvando && aoFechar()}>
      <form className="dialog dialogo-grupo" onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <div className="dialogo-topo">
          <span className="lateral-icone icone-indigo"><Icone nome="pessoas" tamanho={20} /></span>
          <div className="dialogo-topo-texto"><h2 id="editar-grupo-titulo">Editar grupo</h2></div>
          <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} disabled={salvando} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>
        <label className="field"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required minLength={2} /></label>
        <label className="field"><span>Descrição (opcional)</span><input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={300} /></label>
        <fieldset className="grupo-pessoas">
          <legend>Pessoas do grupo<small>{marcadas.size}</small></legend>
          <label className="campo-busca">
            <Icone nome="busca" tamanho={18} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou e-mail" aria-label="Buscar pessoa" />
          </label>
          <div className="grupo-pessoas-lista">
            {filtradas.length === 0 && <p className="notice">Ninguém com esse nome.</p>}
            {filtradas.map((p) => (
              <label key={p.id} className={`grupo-pessoa${marcadas.has(p.id) ? ' marcada' : ''}`}>
                <input type="checkbox" checked={marcadas.has(p.id)} onChange={() => alternar(p.id)} />
                <span className={`avatar avatar-${corDoAvatar(p.email)}`} aria-hidden="true">{iniciais(p.nome)}</span>
                <span className="acesso-quem"><strong>{p.nome}</strong><small>{p.email}</small></span>
              </label>
            ))}
          </div>
        </fieldset>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={aoFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-primary" disabled={salvando || nome.trim().length < 2}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </div>
  );
}

// O que cada papel pode fazer: a mesma tabela que o servidor confere (lib/acesso/papeis.ts).
function Papeis() {
  return (
    <section className="cartao cartao-papeis" aria-labelledby="titulo-papeis">
      <h2 id="titulo-papeis">O que cada papel pode fazer</h2>
      <p className="papeis-onde">O papel é dado na organização, na área, no processo ou no POP, pelo botão Acessos. Vale o mais específico. Se há alguém escolhido para validar um POP ou confirmar as regras de um processo, só essa pessoa faz; sem ninguém escolhido, vale o papel.</p>
      <div className="papeis-rolagem">
        <table className="tabela-papeis">
          <thead>
            <tr><th scope="col">Capacidade</th>{PAPEIS.map((p) => <th key={p.id} scope="col">{p.nome}</th>)}</tr>
          </thead>
          <tbody>
            {CAPACIDADES.map((c) => (
              <tr key={c.id}>
                <th scope="row">{c.nome}</th>
                {PAPEIS.map((p) => {
                  const sim = PACOTE[p.id].includes(c.id);
                  // O POP próprio: o Colaborador edita e publica os POPs que criou ou recebeu; o Leitor, só o que recebeu.
                  const proprio = c.id === 'editar' || c.id === 'publicar' ? (p.id === 'colaborador' ? 'Só os próprios POPs' : p.id === 'leitor' ? 'Só o POP atribuído' : '') : '';
                  return <td key={p.id}>{sim ? <span className="papel-sim"><Icone nome="check" tamanho={16} /><span className="sr-only">Sim</span></span> : proprio ? <span className="papel-parcial">{proprio}</span> : <span className="papel-nao" aria-label="Não">–</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Historico() {
  const [lista, setLista] = useState<EventoDeAcesso[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => { listarEventosDeAcesso().then(setLista).catch((e) => { setErro(msg(e)); setLista([]); }); }, []);
  return (
    <section className="cartao lista-pops-cartao" aria-labelledby="titulo-historico">
      <div className="lista-pops-topo pessoas-topo"><h2 id="titulo-historico" className="titulo-com-conta">Mudanças de acesso</h2></div>
      {erro && <p className="lista-pops-vazia form-erro" role="alert">{erro}</p>}
      {lista === null && <p className="lista-pops-vazia">Carregando…</p>}
      {lista && lista.length === 0 && !erro && <p className="lista-pops-vazia">Nenhuma mudança registrada.</p>}
      {lista && lista.length > 0 && (
        <ul className="pops-linhas eventos-de-acesso">
          {lista.map((e) => (
            <li key={e.id} className="pop-linha">
              <div className="pop-linha-info">
                <strong className="evento-texto">{e.descricao}</strong>
                <span className="pessoa-email">{e.autor_nome || 'Sistema'} · {dataHora(e.criado_em)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Corrigir o nome ou o e-mail de quem já está cadastrado (um erro de digitação no cadastro, por exemplo).
function EditarPessoa({ pessoa, souEu, aoSalvar, aoFechar }: { pessoa: PessoaResumo; souEu: boolean; aoSalvar: () => void; aoFechar: () => void }) {
  const [nome, setNome] = useState(pessoa.nome);
  const [email, setEmail] = useState(pessoa.email);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const mudouEmail = email.trim().toLowerCase() !== pessoa.email;
  const mudou = mudouEmail || nome.trim() !== pessoa.nome;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !salvando) aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [salvando, aoFechar]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true); setErro('');
    try {
      await alterarPessoa(pessoa.id, { nome: nome.trim(), ...(mudouEmail ? { email: email.trim() } : {}) });
      aoSalvar();
    } catch (err) {
      setErro(msg(err));
      setSalvando(false);
    }
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="editar-pessoa-titulo" onClick={() => !salvando && aoFechar()}>
      <form className="dialog dialogo-editar-pessoa" onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <div className="dialogo-topo">
          <span className="lateral-icone icone-indigo"><Icone nome="editar" tamanho={20} /></span>
          <div className="dialogo-topo-texto"><h2 id="editar-pessoa-titulo">Editar pessoa</h2></div>
          <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} disabled={salvando} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>
        <label className="field"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required minLength={2} autoFocus /></label>
        <label className="field">
          <span>E-mail corporativo</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} required disabled={souEu} />
          <small className="field-ajuda">{souEu ? 'Você não pode mudar o seu próprio e-mail. Peça a outro administrador.' : 'A pessoa passa a entrar com o e-mail novo. Se ela estiver com o INCFlow aberto, precisa entrar de novo.'}</small>
        </label>
        {erro && <p className="form-erro" role="alert">{erro}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={aoFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-primary" disabled={salvando || !mudou || nome.trim().length < 2 || !email.trim()}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </div>
  );
}
