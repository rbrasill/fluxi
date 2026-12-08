'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';
import { listarTarefas, type Tarefa, type TipoDeTarefa } from '@/lib/tarefas';

// Minhas tarefas (decisão 187): a tela de entrada. O que espera a pessoa, agrupado por tipo, em lista (uma tabela por
// tipo) ou em quadro (uma coluna por tipo). A ordem dos grupos põe primeiro o que outras pessoas aguardam.
const GRUPOS: { tipo: TipoDeTarefa; titulo: string; icone: string; nome: 'POP' | 'Processo' }[] = [
  { tipo: 'ajustar_pop', titulo: 'Comentários nos seus POPs', icone: 'conversa', nome: 'POP' },
  { tipo: 'validar_pop', titulo: 'Validar POPs', icone: 'check', nome: 'POP' },
  { tipo: 'regras', titulo: 'Confirmar regras de negócio', icone: 'balanca', nome: 'Processo' },
  { tipo: 'conversa', titulo: 'Conversas com a Maia', icone: 'microfone', nome: 'Processo' },
  { tipo: 'criar_pop', titulo: 'Criar POPs', icone: 'pop', nome: 'POP' },
  { tipo: 'rascunho', titulo: 'Rascunhos não publicados', icone: 'editar', nome: 'POP' },
  { tipo: 'alteracoes', titulo: 'Alterações não publicadas', icone: 'versoes', nome: 'POP' },
];
type Modo = 'lista' | 'quadro';
const CHAVE_MODO = 'incflow:tarefas:modo';
const TRACO_FINO = 1.4;
const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');

function IconeDoGrupo({ tipo, icone }: { tipo: TipoDeTarefa; icone: string }) {
  return <span className={`tarefa-icone tarefa-${tipo}`} aria-hidden="true"><Icone nome={icone} tamanho={16} /></span>;
}
const Aguardando = () => <span className="chip-leitura">Aguardando a criação</span>;

function Lista({ grupos }: { grupos: { g: (typeof GRUPOS)[number]; lista: Tarefa[] }[] }) {
  return (
    <div className="tarefas-lista">
      {grupos.map(({ g, lista }) => {
        const comProcesso = g.nome === 'POP';
        return (
          <section key={g.tipo} className="grupo-tarefas" aria-labelledby={`grupo-${g.tipo}`}>
            <h2 id={`grupo-${g.tipo}`}><IconeDoGrupo tipo={g.tipo} icone={g.icone} />{g.titulo}</h2>
            <div className={`tabela-tarefas${comProcesso ? ' com-processo' : ''}`}>
              <div className="tarefas-cabecalho" aria-hidden="true">
                <span>{g.nome}</span>{comProcesso && <span className="col-processo">Processo</span>}<span>Área</span><span>Atualizado em</span><span />
              </div>
              <ul>
                {lista.map((t) => (
                  <li key={`${t.tipo}:${t.id}`}>
                    <Link href={t.href} className={`linha-tarefa${t.aguardando ? ' aguardando' : ''}`}>
                      <span className="tarefa-nome"><strong>{t.titulo}</strong>{t.detalhe && <span className="tarefa-detalhe">{t.detalhe}</span>}{t.aguardando && <Aguardando />}</span>
                      {comProcesso && <span className="col-processo"><span className="sr-only">Processo: </span>{t.processo ?? '—'}</span>}
                      <span className="tarefa-area"><span className="sr-only">Área: </span>{t.area ?? '—'}</span>
                      <span className="tarefa-data"><span className="sr-only">Atualizado em </span>{data(t.atualizado)}</span>
                      <span className={t.aguardando ? 'btn btn-ghost' : 'btn'}>Abrir</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Quadro({ grupos }: { grupos: { g: (typeof GRUPOS)[number]; lista: Tarefa[] }[] }) {
  return (
    <div className="tarefas-quadro" style={{ gridTemplateColumns: `repeat(${grupos.length}, minmax(220px, 1fr))` }}>
      {grupos.map(({ g, lista }) => (
        <section key={g.tipo} className="coluna-tarefas" aria-labelledby={`coluna-${g.tipo}`}>
          <h2 id={`coluna-${g.tipo}`}><IconeDoGrupo tipo={g.tipo} icone={g.icone} />{g.titulo}</h2>
          <ul>
            {lista.map((t) => (
              <li key={`${t.tipo}:${t.id}`}>
                <Link href={t.href} className={`cartao-tarefa${t.aguardando ? ' aguardando' : ''}`}>
                  <strong>{t.titulo}</strong>
                  {t.detalhe && <span className="tarefa-detalhe">{t.detalhe}</span>}
                  <span className="tarefa-area"><span className="sr-only">Área: </span>{[t.area, t.processo].filter(Boolean).join(' › ') || '—'}</span>
                  {t.aguardando && <Aguardando />}
                  <span className="cartao-tarefa-rodape">
                    <span className="tarefa-data"><Icone nome="calendario" tamanho={14} /><span className="sr-only">Atualizado em </span>{data(t.atualizado)}</span>
                    <span className="cartao-tarefa-acao">Abrir<Icone nome="avancar" tamanho={14} /></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function MinhasTarefasPage() {
  const [tarefas, setTarefas] = useState<Tarefa[] | null>(null);
  const [erro, setErro] = useState('');
  const [modo, setModo] = useState<Modo>('lista');
  const carregar = useCallback(() => {
    setErro('');
    listarTarefas().then(setTarefas).catch(() => { setErro('Não foi possível carregar as tarefas.'); setTarefas(null); });
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  // A visualização escolhida fica guardada neste navegador.
  useEffect(() => { try { const m = localStorage.getItem(CHAVE_MODO); if (m === 'quadro' || m === 'lista') setModo(m); } catch { /* sem armazenamento: fica a lista */ } }, []);
  const escolher = (m: Modo) => { setModo(m); try { localStorage.setItem(CHAVE_MODO, m); } catch { /* segue sem guardar */ } };

  const grupos = GRUPOS.map((g) => ({ g, lista: (tarefas ?? []).filter((t) => t.tipo === g.tipo) })).filter((x) => x.lista.length);
  return (
    <div className={`page pagina-tarefas${modo === 'quadro' ? ' modo-quadro' : ''}`}>
      <div className="page-head">
        <div><h1>Minhas tarefas</h1></div>
        {grupos.length > 0 && (
          <div className="actions">
            <div className="segmented modo-tarefas" role="group" aria-label="Visualização">
              <button type="button" aria-pressed={modo === 'lista'} onClick={() => escolher('lista')}><Icone nome="lista" tamanho={17} traco={TRACO_FINO} />Lista</button>
              <button type="button" aria-pressed={modo === 'quadro'} onClick={() => escolher('quadro')}><Icone nome="grade" tamanho={17} traco={TRACO_FINO} />Quadro</button>
            </div>
          </div>
        )}
      </div>

      {erro && (
        <div className="aviso erro tarefas-erro" role="alert">
          <span>{erro}</span>
          <button type="button" className="btn" onClick={carregar}>Tentar de novo</button>
        </div>
      )}
      {!erro && tarefas === null && <p className="notice">Carregando…</p>}

      {tarefas && tarefas.length === 0 && (
        <div className="empty tarefas-em-dia">
          <span className="tarefas-em-dia-icone" aria-hidden="true"><Icone nome="check" tamanho={28} /></span>
          <h2>Parabéns! <span aria-hidden="true">🎉</span></h2>
          <p>Você não possui tarefas pendentes. Está tudo em dia!</p>
        </div>
      )}

      {grupos.length > 0 && (modo === 'lista' ? <Lista grupos={grupos} /> : <Quadro grupos={grupos} />)}
    </div>
  );
}
