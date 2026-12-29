'use client';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChipDoPapel } from '@/components/acesso/ChipDoPapel';
import { Icone } from '@/components/Icone';
import { NOME_DO_RECURSO, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { listarDocumentos, quemAcessa, type DocumentoParaBusca, type LinhaDeQuemAcessa, type QuemAcessaORecurso } from '@/lib/acessos';
import { corDoAvatar, iniciais } from '@/lib/iniciais';

// Aba "Documentos" do Controle de acesso (decisão 334): o administrador busca um POP, processo, área ou organização e vê
// quem tem acesso, com o papel que vale e de onde ele vem. Só consulta: nada aqui muda um acesso.
//
// O papel no lugar não conta tudo: quem é Leitor da biblioteca na organização pode ser Editor de uma área dela. A linha diz
// isso em "Também", e essas pessoas têm um filtro próprio, para não parecerem só leitoras.
//
// Os acessos mudam nas outras abas: a cada volta a esta, a lista de documentos e a consulta aberta são pedidas de novo.
//
// Teclado da busca, como no seletor de pessoa: setas percorrem, Enter escolhe, Esc fecha.

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ICONE: Record<TipoDeRecurso, string> = { organizacao: 'empresa', area: 'areas', processo: 'processos', pop: 'pop' };
const ORDEM: TipoDeRecurso[] = ['pop', 'processo', 'area', 'organizacao'];
const MAXIMO = 8; // sugestões à vista

type Filtro = 'todas' | 'editam' | 'leem' | 'biblioteca' | 'mais' | 'parte';
const FILTROS: { id: Filtro; rotulo: string }[] = [{ id: 'todas', rotulo: 'Todas' }, { id: 'editam', rotulo: 'Editam' }, { id: 'leem', rotulo: 'Só leem' }, { id: 'biblioteca', rotulo: 'Só Biblioteca' }, { id: 'mais', rotulo: 'Com mais acesso' }, { id: 'parte', rotulo: 'Só parte' }];
/** Em que filtro a pessoa cai: cada uma em um só. Quem não edita o documento, mas tem algo além do papel, fica em "Com mais acesso". */
const filtroDe = (l: LinhaDeQuemAcessa): Filtro => (l.edita ? 'editam' : l.alcance === 'parte' ? 'parte' : l.mais ? 'mais' : l.papel === 'leitor_biblioteca' ? 'biblioteca' : 'leem');

/** `ativa`: a aba está à vista. */
export function QuemAcessa({ ativa = true }: { ativa?: boolean }) {
  const id = useId();
  const [docs, setDocs] = useState<DocumentoParaBusca[] | null>(null);
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [escolhido, setEscolhido] = useState<DocumentoParaBusca | null>(null);
  const [dados, setDados] = useState<QuemAcessaORecurso | null>(null);
  const [erro, setErro] = useState('');
  const [erroDaLista, setErroDaLista] = useState(''); // a lista de documentos não veio: a busca não pode dizer "nenhum"
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const pedido = useRef(0); // a resposta de um documento anterior não toma o lugar da do atual
  const pedindoALista = useRef(false);
  const aberta = useRef<DocumentoParaBusca | null>(null); // a consulta à vista, para pedir de novo na volta à aba

  const carregarLista = useCallback(() => {
    if (pedindoALista.current) return;
    pedindoALista.current = true;
    // Se uma atualização falha, a lista que já veio continua valendo.
    listarDocumentos().then((d) => { setDocs(d); setErroDaLista(''); }).catch((e) => setErroDaLista(msg(e))).finally(() => { pedindoALista.current = false; });
  }, []);
  /** Pede quem acessa o documento. A lista anterior, se houver, fica até a resposta chegar. */
  const consultar = useCallback((d: DocumentoParaBusca) => {
    const meu = ++pedido.current;
    quemAcessa(d.tipo, d.id).then((r) => { if (pedido.current === meu) { setDados(r); setErro(''); } }).catch((e) => { if (pedido.current === meu) { setDados(null); setErro(msg(e)); } });
  }, []);
  useEffect(() => {
    if (!ativa) return;
    carregarLista();
    if (aberta.current) consultar(aberta.current);
  }, [ativa, carregarLista, consultar]);

  const termo = semAcento(busca.trim());
  const achados = useMemo(() => {
    if (!termo || !docs) return [];
    return docs.filter((d) => semAcento(`${d.nome} ${d.codigo ?? ''} ${d.identificacao ?? ''}`).includes(termo))
      .sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [docs, termo]);
  const sugestoes = achados.slice(0, MAXIMO);
  // Sem a lista: enquanto ela chega, "Carregando…"; se não veio, nada, e o aviso de erro fica.
  const mostrando = aberto && !!termo && (docs !== null || !erroDaLista);

  function escolher(d: DocumentoParaBusca) {
    aberta.current = d;
    setEscolhido(d); setBusca(d.nome); setAberto(false); setDados(null); setErro(''); setFiltro('todas');
    consultar(d);
  }
  function limpar() {
    pedido.current++; aberta.current = null;
    setBusca(''); setEscolhido(null); setDados(null); setErro(''); setAberto(false);
  }
  function tecla(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setAberto(false); return; }
    if (e.key === 'ArrowDown' && !aberto) { e.preventDefault(); setAberto(true); return; } // fechada com Esc: a seta reabre
    if (!mostrando || !sugestoes.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((n) => Math.min(n + 1, sugestoes.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((n) => Math.max(n - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); escolher(sugestoes[Math.min(ativo, sugestoes.length - 1)]); }
  }

  const contagem = useMemo(() => {
    const c: Record<Filtro, number> = { todas: dados?.pessoas.length ?? 0, editam: 0, leem: 0, biblioteca: 0, mais: 0, parte: 0 };
    for (const l of dados?.pessoas ?? []) c[filtroDe(l)]++;
    return c;
  }, [dados]);
  // Na volta à aba a lista muda: se o filtro escolhido ficou sem ninguém, ele some, e a tela volta a "Todas".
  const filtroAtual = filtro !== 'todas' && contagem[filtro] === 0 ? 'todas' : filtro;
  const visiveis = (dados?.pessoas ?? []).filter((l) => filtroAtual === 'todas' || filtroDe(l) === filtroAtual);

  return (
    <section className="cartao quem" aria-label="Quem acessa cada documento">
      <div className="quem-busca">
        <label className="campo-busca">
          <Icone nome="busca" tamanho={18} />
          <input role="combobox" aria-label="Buscar POP, processo, área ou organização" aria-expanded={mostrando} aria-controls={`${id}-lista`} aria-autocomplete="list"
            aria-activedescendant={mostrando && sugestoes.length ? `${id}-${Math.min(ativo, sugestoes.length - 1)}` : undefined}
            value={busca} placeholder="Buscar POP, processo, área ou organização" autoComplete="off"
            onChange={(e) => { setBusca(e.target.value); setAtivo(0); setAberto(true); }} onFocus={() => { setAberto(true); if (!docs) carregarLista(); }} onBlur={() => setAberto(false)} onKeyDown={tecla} />
          {busca && <button type="button" className="btn btn-ghost btn-icon quem-limpar" onClick={limpar} aria-label="Limpar" title="Limpar"><Icone nome="fechar" tamanho={16} /></button>}
        </label>
        {mostrando && (
          <div className="quem-sugestoes">
            {/* O clique escolhe antes de o campo perder o foco. */}
            <ul role="listbox" id={`${id}-lista`} aria-label="Documentos" onMouseDown={(e) => e.preventDefault()}>
              {sugestoes.map((d, i) => (
                <li key={`${d.tipo}:${d.id}`} role="option" id={`${id}-${i}`} aria-selected={i === Math.min(ativo, sugestoes.length - 1)} onMouseEnter={() => setAtivo(i)} onClick={() => escolher(d)}>
                  <span className="quem-sugestao"><strong>{d.nome}</strong>{d.caminho && <small>{d.caminho}</small>}</span>
                  <span className="quem-tipo">{NOME_DO_RECURSO[d.tipo]}</span>
                </li>
              ))}
            </ul>
            {docs === null ? <p className="quem-nenhum">Carregando…</p> : achados.length === 0 && <p className="quem-nenhum">Nenhum documento com “{busca.trim()}”.</p>}
            {achados.length > MAXIMO && <p className="quem-mais">Mais {achados.length - MAXIMO}. Continue digitando.</p>}
          </div>
        )}
      </div>

      {erroDaLista && !docs && <p className="form-erro" role="alert">{erroDaLista}</p>}
      {erro && <p className="form-erro" role="alert">{erro}</p>}
      {escolhido && !dados && !erro && <p className="notice">Carregando…</p>}
      {dados && (
        <>
          <div className="quem-doc">
            <span className="lateral-icone icone-indigo"><Icone nome={ICONE[dados.recurso.tipo]} tamanho={20} /></span>
            <div>
              <h2>{dados.recurso.nome}{dados.recurso.restrito && <span className="chip-voce">Acesso restrito</span>}</h2>
              <p>{[NOME_DO_RECURSO[dados.recurso.tipo], dados.recurso.caminho].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <div className="segmented filtro-pops quem-filtros" role="tablist" aria-label="Filtrar pessoas">
            {FILTROS.filter((f) => f.id === 'todas' || contagem[f.id] > 0).map((f) => (
              <button key={f.id} type="button" role="tab" aria-selected={filtroAtual === f.id} onClick={() => setFiltro(f.id)}>{f.rotulo}<span className="conta-aba">{contagem[f.id]}</span></button>
            ))}
          </div>
          {visiveis.length === 0
            ? <p className="notice">Ninguém com acesso.</p>
            : (
              <ul className="quem-linhas">
                {visiveis.map((l) => (
                  <li key={l.id}>
                    <span className={`avatar avatar-grande avatar-${corDoAvatar(l.email)}`} aria-hidden="true">{iniciais(l.nome)}</span>
                    <span className="quem-nome"><strong>{l.nome}</strong><small>{l.email}</small></span>
                    <span className="quem-papel"><ChipDoPapel papel={l.alcance === 'total' ? l.papel! : l.alcance} /></span>
                    <span className="quem-motivo">{l.detalhe}{l.onde && <small>{l.onde}</small>}{l.mais && <small>Também: {l.mais}</small>}</span>
                  </li>
                ))}
              </ul>
            )}
        </>
      )}
    </section>
  );
}
