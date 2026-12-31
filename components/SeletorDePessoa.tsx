'use client';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import { corDoAvatar, iniciais } from '@/lib/iniciais';

// Seletor com busca (decisão 181): escolher uma pessoa (ou um grupo) digitando o nome, em vez de percorrer a lista
// inteira. Onde também dá para escolher grupos, duas abas separam Pessoas e Grupos. É o mesmo componente em toda a
// plataforma: o popup Acessos, o responsável pela criação, quem valida o POP e quem confirma as regras.
//
// Teclado: seta para cima e para baixo percorrem, Enter escolhe, Esc fecha.

export type OpcaoDoSeletor = { tipo: 'pessoa' | 'grupo'; id: string; nome: string; detalhe?: string };
type Aba = 'pessoa' | 'grupo';

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const TRACO_FINO = 1.4; // os ícones das abas, mais leves que os dos botões

/** O avatar da pessoa ou o ícone do grupo. */
export function MarcaDaOpcao({ o, pequena = false }: { o: Pick<OpcaoDoSeletor, 'tipo' | 'nome' | 'detalhe'>; pequena?: boolean }) {
  const classe = pequena ? ' avatar-p' : '';
  return o.tipo === 'grupo'
    ? <span className={`avatar avatar-grupo${classe}`} aria-hidden="true"><Icone nome="pessoas" tamanho={pequena ? 15 : 18} traco={TRACO_FINO} /></span>
    : <span className={`avatar avatar-${corDoAvatar(o.detalhe || o.nome)}${classe}`} aria-hidden="true">{iniciais(o.nome)}</span>;
}

export function SeletorDePessoa({ rotulo, pessoas, grupos, valor = null, aoEscolher, vazio = 'Escolher…', nenhum, embutido = false, desabilitado = false, aoCancelar, erro }: {
  /** O nome do campo, para quem usa leitor de tela. */
  rotulo: string;
  /** `null`: ainda carregando. */
  pessoas: OpcaoDoSeletor[] | null;
  /** Se vier, o seletor mostra as abas Pessoas e Grupos. */
  grupos?: OpcaoDoSeletor[];
  valor?: OpcaoDoSeletor | null;
  /** `null`: a opção de não escolher ninguém (só aparece com `nenhum`). */
  aoEscolher: (o: OpcaoDoSeletor | null) => void;
  vazio?: string;
  /** O texto da opção que tira a escolha, por exemplo "Ninguém". */
  nenhum?: string;
  /** A busca e a lista já abertas, no próprio lugar (cartões estreitos), em vez de um painel flutuante. */
  embutido?: boolean;
  desabilitado?: boolean;
  aoCancelar?: () => void;
  /** A lista não carregou: a mensagem aparece no lugar das pessoas (nunca uma lista vazia, que parece "ninguém"). */
  erro?: string;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<Aba>(valor?.tipo ?? 'pessoa');
  const [busca, setBusca] = useState('');
  const [ativo, setAtivo] = useState(0);
  const [lugar, setLugar] = useState<React.CSSProperties>({});
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const mostrando = embutido || aberto;
  const carregando = !erro && aba === 'pessoa' && pessoas === null;

  const itens = useMemo(() => {
    const termo = semAcento(busca.trim());
    const lista = (aba === 'grupo' ? grupos ?? [] : pessoas ?? []).filter((o) => !termo || semAcento(`${o.nome} ${o.detalhe ?? ''}`).includes(termo));
    // A opção de tirar a escolha vem primeiro, e some quando a pessoa está buscando.
    return nenhum && aba === 'pessoa' && !termo ? [null, ...lista] : lista;
  }, [aba, busca, grupos, pessoas, nenhum]);

  useEffect(() => { setAtivo(0); }, [busca, aba]);
  useEffect(() => { if (mostrando) campo.current?.focus(); }, [mostrando, aba]);
  useEffect(() => { if (mostrando) document.getElementById(`${id}-${ativo}`)?.scrollIntoView({ block: 'nearest' }); }, [ativo, mostrando, id]);

  // O painel flutuante fica preso à tela (não ao diálogo, que corta o que passa da borda): abre para baixo ou,
  // sem espaço, para cima.
  useLayoutEffect(() => {
    if (!aberto || embutido || !botao.current) return;
    const r = botao.current.getBoundingClientRect();
    // Em tela larga o painel tem pelo menos 340 px (cabe nome e e-mail); no celular acompanha o campo.
    const largura = Math.min(Math.max(r.width, window.innerWidth < 560 ? 0 : 340), window.innerWidth - 24);
    const esquerda = Math.max(12, Math.min(r.left, window.innerWidth - largura - 12));
    const abaixo = window.innerHeight - r.bottom;
    setLugar(abaixo < 360 && r.top > abaixo
      ? { left: esquerda, width: largura, bottom: window.innerHeight - r.top + 6, maxHeight: r.top - 18 }
      : { left: esquerda, width: largura, top: r.bottom + 6, maxHeight: Math.max(220, abaixo - 18) });
  }, [aberto, embutido]);
  useEffect(() => {
    if (!aberto || embutido) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const fechar = () => setAberto(false);
    // Rolar a página ou o diálogo tira o painel do lugar: fecha (rolar a própria lista, não).
    const rolou = (e: Event) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    window.addEventListener('resize', fechar);
    window.addEventListener('scroll', rolou, true);
    return () => { document.removeEventListener('mousedown', fora); window.removeEventListener('resize', fechar); window.removeEventListener('scroll', rolou, true); };
  }, [aberto, embutido]);

  function fechar(devolverFoco = true) {
    setBusca('');
    if (embutido) { aoCancelar?.(); return; }
    setAberto(false);
    if (devolverFoco) botao.current?.focus();
  }
  function escolher(o: OpcaoDoSeletor | null) {
    aoEscolher(o);
    setBusca('');
    if (!embutido) { setAberto(false); botao.current?.focus(); }
  }
  function tecla(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((i) => (itens.length ? (i + 1) % itens.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((i) => (itens.length ? (i - 1 + itens.length) % itens.length : 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (itens.length) escolher(itens[ativo] ?? null); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); }
  }

  const abas: { id: Aba; rotulo: string; icone: string; total: number }[] = [
    { id: 'pessoa', rotulo: 'Pessoas', icone: 'pessoa', total: pessoas?.length ?? 0 },
    { id: 'grupo', rotulo: 'Grupos', icone: 'pessoas', total: grupos?.length ?? 0 },
  ];

  return (
    <div className={`seletor${embutido ? ' embutido' : ''}`} ref={raiz}>
      {!embutido && (
        <button type="button" ref={botao} className="seletor-botao" aria-haspopup="listbox" aria-expanded={aberto} aria-label={valor ? `${rotulo}: ${valor.nome}` : rotulo} disabled={desabilitado} onClick={() => setAberto((a) => !a)}>
          {valor ? <><MarcaDaOpcao o={valor} pequena /><span className="seletor-valor">{valor.nome}</span></> : <span className="seletor-vazio">{vazio}</span>}
          <span className="seletor-seta" aria-hidden="true"><Icone nome="seta-baixo" tamanho={16} /></span>
        </button>
      )}
      {mostrando && (
        <div className="seletor-painel" style={embutido ? undefined : lugar}>
          {grupos && (
            <div className="segmented seletor-abas" role="tablist" aria-label="Pessoas ou grupos">
              {abas.map((a) => (
                <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}>
                  <Icone nome={a.icone} tamanho={17} traco={TRACO_FINO} />{a.rotulo}<span className="conta-aba">{a.total}</span>
                </button>
              ))}
            </div>
          )}
          <label className="campo-busca seletor-busca">
            <Icone nome="busca" tamanho={17} />
            <input ref={campo} role="combobox" aria-expanded="true" aria-controls={`${id}-lista`} aria-activedescendant={itens.length ? `${id}-${ativo}` : undefined} aria-autocomplete="list"
              aria-label={aba === 'grupo' ? 'Buscar grupo' : 'Buscar pessoa'} placeholder={aba === 'grupo' ? 'Buscar grupo' : 'Buscar por nome ou e-mail'}
              value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={tecla} disabled={desabilitado} />
          </label>
          <ul id={`${id}-lista`} role="listbox" aria-label={rotulo} className="seletor-lista">
            {erro && <li className="seletor-aviso seletor-erro" role="alert">{erro}</li>}
            {carregando && <li className="seletor-aviso">Carregando…</li>}
            {!carregando && !erro && itens.length === 0 && (
              <li className="seletor-aviso">{busca.trim() ? (aba === 'grupo' ? 'Nenhum grupo com esse nome.' : 'Ninguém com esse nome.') : aba === 'grupo' ? 'Nenhum grupo para incluir.' : 'Ninguém para incluir.'}</li>
            )}
            {!carregando && itens.map((o, i) => {
              const escolhida = o ? valor?.tipo === o.tipo && valor.id === o.id : !valor;
              return (
                <li key={o ? `${o.tipo}:${o.id}` : 'nenhum'} id={`${id}-${i}`} role="option" aria-selected={escolhida} className={`seletor-opcao${i === ativo ? ' ativa' : ''}`}
                  onMouseEnter={() => setAtivo(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => !desabilitado && escolher(o)}>
                  {o ? <MarcaDaOpcao o={o} /> : <span className="avatar avatar-nenhum" aria-hidden="true"><Icone nome="fechar" tamanho={16} traco={TRACO_FINO} /></span>}
                  <span className="acesso-quem"><strong>{o ? o.nome : nenhum}</strong>{o?.detalhe && <small>{o.detalhe}</small>}</span>
                  {escolhida && <span className="seletor-marcada" aria-hidden="true"><Icone nome="check" tamanho={16} /></span>}
                </li>
              );
            })}
          </ul>
          {embutido && aoCancelar && <button type="button" className="btn btn-ghost seletor-cancelar" onClick={() => fechar()}>Cancelar</button>}
        </div>
      )}
    </div>
  );
}
