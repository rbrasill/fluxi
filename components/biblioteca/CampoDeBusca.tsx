'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Icone } from '@/components/Icone';
import { buscar, codigoAchado, realcar } from '@/lib/biblioteca/busca';
import { localizador } from '@/lib/biblioteca/catalogo';
import { enderecoNaBiblioteca } from '@/lib/biblioteca/enderecos';
import { nomeDoRotulo } from '@/lib/biblioteca/indice';
import type { ParteDoIndice } from '@/lib/biblioteca/tipos';
import { useBiblioteca } from './Contexto';

// O campo de busca da Biblioteca, nos três lugares: no topo, grande no início (com o botão "Buscar") e grande na página
// de busca. Sem `aoMudar`, sugere documentos enquanto a pessoa digita, e o Enter leva ao escolhido ou a
// /biblioteca/busca?q=; com `aoMudar`, a página mostra os resultados a cada letra, e o Enter só recolhe o teclado.
// Elas acham também pelo texto de dentro (o índice é pedido no primeiro uso do campo) e abrem na etapa encontrada.
// As sugestões seguem o padrão "combobox com lista" do W3C: o foco fica no campo, e as setas mudam a opção marcada.

const SUGESTOES = 6;
const enderecoDaBusca = (q: string) => `/biblioteca/busca?q=${encodeURIComponent(q)}`;
const realcado = (texto: string, q: string) => realcar(texto, q).map((p, k) => (p.marcado ? <mark key={k}>{p.texto}</mark> : p.texto));

// A etapa ou atividade do achado, com destaque só no nome: "Etapa 1:" não é buscável.
const daEtapa = (parte: ParteDoIndice | null) => !!parte?.ancora;
function rotuloRealcado(rotulo: string, q: string) {
  const nome = nomeDoRotulo(rotulo);
  return <>{rotulo.slice(0, rotulo.length - nome.length)}{realcado(nome, q)}</>;
}

export function CampoDeBusca({ id, grande, valorInicial, aoMudar }: { id: string; grande?: boolean; valorInicial?: string; aoMudar?: (valor: string) => void }) {
  const router = useRouter();
  const { catalogo, estado, indice, indiceACaminho, pedirIndice } = useBiblioteca();
  const campo = useRef<HTMLInputElement>(null);
  const [valor, setValor] = useState(valorInicial ?? '');
  const [aberta, setAberta] = useState(false);
  // A opção marcada com as setas, pelo endereço dela: a lista pode mudar de ordem com a pessoa no meio (o índice chega).
  const [hrefMarcado, setHrefMarcado] = useState<string | null>(null);
  // O que a própria pessoa digitou e a tela devolve em `valorInicial` (pelo endereço) não pode apagar o que veio depois.
  const emitidos = useRef<string[]>([]);
  useEffect(() => {
    const novo = valorInicial ?? '';
    const i = emitidos.current.findIndex((v) => v.trim() === novo.trim());
    if (i >= 0) { emitidos.current.splice(0, i + 1); return; }
    emitidos.current = [];
    setValor(novo);
  }, [valorInicial]);

  const q = valor.trim();
  const sugere = !aoMudar;
  const visivel = sugere && aberta && q.length >= 2 && estado === 'pronto' && !!catalogo;
  const opcoes = useMemo(() => {
    if (!visivel || !catalogo) return [];
    const achados = buscar(catalogo, q, {}, indice);
    return [
      ...achados.slice(0, SUGESTOES).map(({ item, parte }) => ({ item, parte, codigo: codigoAchado(item, q), href: enderecoNaBiblioteca(item.tipo, item.id, parte?.ancora), todos: 0 })),
      ...(achados.length > SUGESTOES ? [{ item: null, parte: null, codigo: null, href: enderecoDaBusca(q), todos: achados.length }] : []),
    ];
  }, [visivel, catalogo, q, indice]);
  // O índice que chega reordena a lista: a marca segue a mesma opção, e sai quando ela não está mais na lista.
  const marcada = hrefMarcado === null ? -1 : opcoes.findIndex((o) => o.href === hrefMarcado);
  const onde = useMemo(() => localizador(catalogo), [catalogo]);
  const semOpcoes = indiceACaminho ? 'Buscando…' : 'Nada encontrado.';
  const lista = `${id}-sugestoes`, idDaOpcao = (i: number) => `${lista}-${i}`;

  const fechar = () => { setAberta(false); setHrefMarcado(null); };
  const abrir = () => { setAberta(true); setHrefMarcado(null); };

  function mudar(v: string) {
    setValor(v);
    abrir();
    pedirIndice(); // também aqui, para o pedido que falhou ser tentado de novo
    if (!aoMudar) return;
    emitidos.current.push(v);
    aoMudar(v);
  }

  function ir(href: string) {
    fechar();
    campo.current?.blur();
    // Outra etapa do documento aberto: a página é a mesma e o campo não é montado de novo. Recomeça vazio, como ao abrir
    // outro documento, para a busca seguinte não se juntar a esta.
    if (href.split('#')[0] === location.pathname) setValor('');
    // A etapa que já está no endereço: o Next não rola de novo. O aviso faz o "Nesta página" levar até ela.
    if (href.includes('#') && href === location.pathname + location.hash) { dispatchEvent(new HashChangeEvent('hashchange')); return; }
    router.push(href);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (aoMudar) { campo.current?.blur(); return; }
    if (opcoes[marcada]) ir(opcoes[marcada].href);
    else if (q) ir(enderecoDaBusca(q));
    else campo.current?.focus();
  }

  function tecla(e: KeyboardEvent) {
    if (!sugere || e.nativeEvent.isComposing) return;
    if (e.key === 'Escape' && visivel) { e.preventDefault(); fechar(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (!visivel) { if (q.length >= 2) { e.preventDefault(); abrir(); } return; }
    if (!opcoes.length) return;
    e.preventDefault();
    const n = opcoes.length;
    setHrefMarcado(opcoes[e.key === 'ArrowDown' ? (marcada + 1) % n : marcada <= 0 ? n - 1 : marcada - 1].href);
  }

  return (
    <form className={grande ? 'busca g' : 'busca'} role="search" onSubmit={enviar} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) fechar(); }}>
      <label className="vh" htmlFor={id}>Buscar processo ou POP</label>
      <div className="campo">
        <Icone nome="busca" tamanho={20} />
        <input
          ref={campo} id={id} type="search" placeholder="Nome, código ou assunto" autoComplete="off" enterKeyHint="search" value={valor}
          onChange={(e) => mudar(e.target.value)} onFocus={() => { abrir(); pedirIndice(); }} onKeyDown={tecla}
          {...(sugere ? {
            role: 'combobox', 'aria-autocomplete': 'list' as const, 'aria-expanded': opcoes.length > 0,
            'aria-controls': lista, 'aria-activedescendant': opcoes[marcada] ? idDaOpcao(marcada) : undefined,
          } : {})}
        />
        {valor && (
          <button type="button" className="limpa" aria-label="Limpar busca" onClick={() => { mudar(''); campo.current?.focus(); }}>
            <Icone nome="fechar" tamanho={18} />
          </button>
        )}
      </div>
      {grande && !aoMudar && <button type="submit" className="btn">Buscar</button>}
      {/* O clique na lista não tira o foco do campo. */}
      {visivel && (
        <div className="sug" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
          {opcoes.length ? (
            <div role="listbox" id={lista} aria-label="Sugestões">
              {opcoes.map(({ item, parte, codigo, href, todos }, i) => (
                <div key={href} id={idDaOpcao(i)} role="option" aria-selected={i === marcada} className={item ? undefined : 'todos'} onClick={() => ir(href)}>
                  {item ? (
                    <>
                      <span className={item.tipo === 'pop' ? 'tag po' : 'tag'}>{item.tipo === 'pop' ? 'POP' : 'Processo'}</span>
                      <b>{codigo ? item.nome : realcado(item.nome, q)}</b>
                      <small>{daEtapa(parte) ? rotuloRealcado(parte!.rotulo, q) : <>{codigo && <><mark>{codigo}</mark> · </>}{onde(item)}</>}</small>
                    </>
                  ) : `Ver os ${todos} resultados`}
                </div>
              ))}
            </div>
          ) : <p className="nada">{semOpcoes}</p>}
        </div>
      )}
      {sugere && <span className="vh" role="status">{!visivel ? '' : opcoes.length ? `${Math.min(opcoes.length, SUGESTOES)} ${opcoes.length === 1 ? 'sugestão' : 'sugestões'}` : semOpcoes}</span>}
    </form>
  );
}
