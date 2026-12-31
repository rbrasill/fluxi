'use client';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import type { ComentarioDoPasso } from '@/lib/comentarios';

// Comentários de ajuste num passo do POP (decisão 210). Quem valida o POP comenta para pedir um ajuste; o comentário
// fica no passo até quem cria o POP marcar que entendeu (o "like"). Depois ele sai da vista e fica um ícone discreto,
// que mostra o que já foi pedido. Quem cria não responde: não é um bate-papo. Os comentários abertos se recolhem
// (decisão 231): com muitos, o passo não vira uma lista comprida; a faixa recolhida mostra quantos são.

const MAXIMO = 1000;
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const iniciais = (nome: string | null) => (nome ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');

/** A janela de escrever: serve para o comentário novo e para editar um que já existe. */
function Janela({ inicial = '', rotulo, acao, aoSalvar, aoCancelar }: { inicial?: string; rotulo: string; acao: string; aoSalvar: (texto: string) => Promise<void>; aoCancelar: () => void }) {
  const [texto, setTexto] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const campo = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const c = campo.current; if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }, []);
  const limpo = texto.trim();
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!limpo || ocupado) return;
    setOcupado(true); setErro('');
    try { await aoSalvar(limpo); } catch (x) { setErro(msg(x)); setOcupado(false); }
  }
  return (
    <form className="comentario-janela" onSubmit={salvar} onKeyDown={(e) => { if (e.key === 'Escape' && !ocupado) { e.stopPropagation(); aoCancelar(); } }}>
      <textarea ref={campo} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={MAXIMO} rows={3} aria-label={rotulo} placeholder="O que precisa ser ajustado neste passo?" disabled={ocupado} />
      {erro && <p className="comentario-erro" role="alert">{erro}</p>}
      <div className="comentario-janela-acoes">
        <button type="button" className="btn btn-ghost" onClick={aoCancelar} disabled={ocupado}>Cancelar</button>
        <button type="submit" className="btn btn-primary" disabled={!limpo || ocupado || limpo === inicial.trim()}>{ocupado ? 'Salvando…' : acao}</button>
      </div>
    </form>
  );
}

export function ComentariosDoPasso({ rotulo, comentarios, podeComentar, podeDarCiencia, destaque = null, aoComentar, aoEditar, aoEntender }: {
  /** "Passo 1.2", para os nomes acessíveis. */
  rotulo: string;
  /** Todos os comentários deste passo, dos mais antigos para os mais novos. */
  comentarios: ComentarioDoPasso[];
  podeComentar: boolean;
  podeDarCiencia: boolean;
  /** O comentário aberto a partir de "Minhas tarefas": ganha destaque. */
  destaque?: string | null;
  aoComentar: (texto: string) => Promise<void>;
  aoEditar: (id: string, texto: string) => Promise<void>;
  aoEntender: (id: string) => Promise<void>;
}) {
  const [escrevendo, setEscrevendo] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [vendoAntigos, setVendoAntigos] = useState(false);
  // Abertos por padrão; com 3 ou mais, começam recolhidos. O aberto a partir de "Minhas tarefas" sempre aparece.
  const [aberto, setAberto] = useState(() => !!destaque || comentarios.filter((x) => !x.ciente_em).length < 3);
  useEffect(() => { if (destaque && comentarios.some((x) => x.id === destaque)) setAberto(true); }, [destaque, comentarios]);
  const idLista = `comentarios-${rotulo.replace(/\W+/g, '-')}`;
  const [marcando, setMarcando] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const pendentes = comentarios.filter((x) => !x.ciente_em);
  const entendidos = comentarios.filter((x) => x.ciente_em);
  if (!podeComentar && !comentarios.length) return null;

  async function entender(id: string) {
    setMarcando(id); setErro('');
    try { await aoEntender(id); } catch (x) { setErro(msg(x)); } finally { setMarcando(null); }
  }

  const cabeca = (x: ComentarioDoPasso) => (
    <>
      <span className="comentario-avatar" aria-hidden="true">{iniciais(x.autor)}</span>
      <span className="comentario-quem">
        <strong>{x.autor ?? 'Pessoa removida'}</strong>
        <span className="comentario-quando">{quando(x.criado_em)}{x.editado_em ? ' · editado' : ''}</span>
      </span>
    </>
  );

  return (
    <div className="passo-comentarios">
      {pendentes.length > 0 && (
        <button type="button" className="comentarios-faixa" aria-expanded={aberto} aria-controls={idLista} onClick={() => setAberto((v) => !v)}
          title={aberto ? 'Recolher os comentários' : 'Mostrar os comentários'}>
          <span className={`comentarios-seta${aberto ? ' aberta' : ''}`} aria-hidden="true"><Icone nome="seta-baixo" tamanho={14} /></span>
          <Icone nome="conversa" tamanho={14} />
          <span>{pendentes.length === 1 ? '1 comentário para ajustar' : `${pendentes.length} comentários para ajustar`}</span>
          <span className="comentarios-faixa-acao">{aberto ? 'Recolher' : 'Mostrar'}</span>
        </button>
      )}
      <div id={idLista} className="comentarios-lista" hidden={!aberto}>
      {pendentes.map((x) => (
        <article key={x.id} id={`comentario-${x.id}`} className={`comentario${destaque === x.id ? ' comentario-destaque' : ''}`} aria-label={`Comentário de ${x.autor ?? 'pessoa removida'} no ${rotulo}`}>
          <header className="comentario-topo">
            {cabeca(x)}
            <span className="comentario-acoes">
              {x.meu && editando !== x.id && <button type="button" className="btn btn-ghost btn-icon" aria-label="Editar comentário" title="Editar comentário" onClick={() => { setEditando(x.id); setEscrevendo(false); }}><Icone nome="editar" tamanho={16} /></button>}
              {podeDarCiencia && !x.meu && <button type="button" className="btn btn-ghost btn-icon comentario-entendi" aria-label="Entendi" title="Entendi: o comentário sai do passo" disabled={marcando === x.id} onClick={() => void entender(x.id)}><Icone nome="curtir" tamanho={17} /></button>}
            </span>
          </header>
          {editando === x.id
            ? <Janela inicial={x.texto} rotulo={`Editar o comentário no ${rotulo}`} acao="Salvar" aoCancelar={() => setEditando(null)} aoSalvar={async (t) => { await aoEditar(x.id, t); setEditando(null); }} />
            : <p className="comentario-texto">{x.texto}</p>}
        </article>
      ))}
      </div>
      {erro && <p className="comentario-erro" role="alert">{erro}</p>}

      {escrevendo && (
        <div className="comentario comentario-novo">
          <Janela rotulo={`Comentário no ${rotulo}`} acao="Comentar" aoCancelar={() => setEscrevendo(false)} aoSalvar={async (t) => { await aoComentar(t); setEscrevendo(false); }} />
        </div>
      )}

      {(podeComentar || entendidos.length > 0) && (
        <div className="passo-comentarios-barra">
          {podeComentar && !escrevendo && <button type="button" className="btn btn-ghost btn-comentar" onClick={() => { setEscrevendo(true); setEditando(null); setAberto(true); }}><Icone nome="conversa" tamanho={15} />{pendentes.some((x) => x.meu) ? 'Comentar de novo' : 'Comentar'}</button>}
          {entendidos.length > 0 && (
            <button type="button" className="comentarios-antigos" aria-expanded={vendoAntigos} onClick={() => setVendoAntigos((v) => !v)}
              title={`${entendidos.length === 1 ? '1 comentário já entendido' : `${entendidos.length} comentários já entendidos`} neste passo`}
              aria-label={`${entendidos.length === 1 ? '1 comentário já entendido' : `${entendidos.length} comentários já entendidos`} no ${rotulo}`}>
              <Icone nome="conversa" tamanho={14} /><span aria-hidden="true">{entendidos.length}</span>
            </button>
          )}
        </div>
      )}

      {vendoAntigos && entendidos.map((x) => (
        <article key={x.id} className="comentario comentario-entendido" aria-label={`Comentário já entendido de ${x.autor ?? 'pessoa removida'} no ${rotulo}`}>
          <header className="comentario-topo">{cabeca(x)}</header>
          <p className="comentario-texto">{x.texto}</p>
          <p className="comentario-ciente"><Icone nome="curtir" tamanho={13} />Entendido{x.ciente_por ? ` por ${x.ciente_por}` : ''} em {quando(x.ciente_em!)}</p>
        </article>
      ))}
    </div>
  );
}
