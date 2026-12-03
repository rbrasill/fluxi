'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';
import { listarTarefas, type Tarefa, type TipoDeTarefa } from '@/lib/tarefas';

// Minhas tarefas (decisão 187): a tela de entrada. Junta o que espera a pessoa, agrupado por tipo; cada linha diz o
// que fazer, onde fica e leva até lá. A ordem dos grupos põe primeiro o que outras pessoas aguardam.
const GRUPOS: { tipo: TipoDeTarefa; titulo: string; icone: string }[] = [
  { tipo: 'validar_pop', titulo: 'Validar POPs', icone: 'check' },
  { tipo: 'regras', titulo: 'Confirmar regras de negócio', icone: 'balanca' },
  { tipo: 'conversa', titulo: 'Conversas com a Maia', icone: 'microfone' },
  { tipo: 'criar_pop', titulo: 'Criar POPs', icone: 'pop' },
  { tipo: 'rascunho', titulo: 'Rascunhos não publicados', icone: 'editar' },
  { tipo: 'alteracoes', titulo: 'Alterações não publicadas', icone: 'versoes' },
];

export default function MinhasTarefasPage() {
  const [tarefas, setTarefas] = useState<Tarefa[] | null>(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => {
    setErro('');
    listarTarefas().then(setTarefas).catch(() => { setErro('Não foi possível carregar as tarefas.'); setTarefas(null); });
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const total = tarefas?.length ?? 0;
  return (
    <div className="page pagina-tarefas">
      <div className="page-head">
        <div>
          <h1>Minhas tarefas</h1>
          {total > 0 && <p>{total === 1 ? '1 tarefa pendente' : `${total} tarefas pendentes`}</p>}
        </div>
      </div>

      {erro && (
        <div className="aviso erro tarefas-erro" role="alert">
          <span>{erro}</span>
          <button type="button" className="btn" onClick={carregar}>Tentar de novo</button>
        </div>
      )}
      {!erro && tarefas === null && <p className="notice">Carregando…</p>}

      {tarefas && total === 0 && (
        <div className="empty tarefas-em-dia">
          <span className="tarefas-em-dia-icone" aria-hidden="true"><Icone nome="check" tamanho={28} /></span>
          <h2>Parabéns! <span aria-hidden="true">🎉</span></h2>
          <p>Você não possui tarefas pendentes. Está tudo em dia!</p>
        </div>
      )}

      {tarefas && GRUPOS.map((g) => {
        const lista = tarefas.filter((t) => t.tipo === g.tipo);
        if (!lista.length) return null;
        return (
          <section key={g.tipo} className="secao-processo grupo-tarefas" aria-labelledby={`grupo-${g.tipo}`}>
            <div className="secao-head">
              <h2 id={`grupo-${g.tipo}`}>
                <span className={`tarefa-icone tarefa-${g.tipo}`} aria-hidden="true"><Icone nome={g.icone} tamanho={16} /></span>
                {g.titulo}<span className="conta-aba">{lista.length}</span>
              </h2>
            </div>
            <ul className="lista-pops lista-tarefas">
              {lista.map((t) => (
                <li key={`${t.tipo}:${t.id}`}>
                  <Link href={t.href} className={`linha-pop linha-tarefa${t.aguardando ? ' aguardando' : ''}`}>
                    <span className="pop-nome">
                      <strong>{t.titulo}</strong>
                      {t.onde.length > 0 && <span className="tarefa-onde">{t.onde.join(' › ')}</span>}
                      {t.detalhe && <span className="tarefa-detalhe">{t.detalhe}</span>}
                    </span>
                    <span className={t.aguardando ? 'btn btn-ghost' : 'btn'}>{t.acao}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
