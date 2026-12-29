'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { CampoDeBusca } from '@/components/biblioteca/CampoDeBusca';
import { useBiblioteca } from '@/components/biblioteca/Contexto';
import { Carregando, Falha } from '@/components/biblioteca/Estados';
import { ListaDeDocumentos } from '@/components/biblioteca/ListaDeDocumentos';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';
import { useFocoNoTitulo } from '@/components/biblioteca/useFocoNoTitulo';
import { buscar } from '@/lib/biblioteca/busca';

// A busca da Biblioteca, por nome, sobre o catálogo que a tela já tem. O endereço acompanha o termo e os filtros
// (?q=&tipo=&area=), trocando a entrada do histórico: o voltar leva à tela anterior. A troca é direto no histórico, que o Next acompanha,
// para digitar não fazer pedidos ao servidor.

type Filtros = { q: string; tipo: '' | 'processo' | 'pop'; area: string };

const TIPOS = [['', 'Todos'], ['processo', 'Processos'], ['pop', 'POPs']] as const;

function lerEndereco(endereco: string): Filtros {
  const u = new URLSearchParams(endereco);
  const tipo = u.get('tipo');
  return { q: u.get('q') ?? '', tipo: tipo === 'processo' || tipo === 'pop' ? tipo : '', area: u.get('area') ?? '' };
}

const quantos = (n: number, nome: string) => `${n} ${nome}${n === 1 ? '' : 's'}`;

function Busca() {
  const endereco = useSearchParams().toString();
  const { catalogo, estado, recarregar } = useBiblioteca();
  const [filtros, setFiltros] = useState(() => lerEndereco(endereco));
  const [fala, setFala] = useState('');
  // Os endereços que a própria tela pediu: quando chegam, não desfazem o que a pessoa digitou depois.
  const pedidos = useRef<string[]>([]);

  useEffect(() => fixarTitulo('Busca · Biblioteca INCFlow'), []);

  useEffect(() => {
    const i = pedidos.current.indexOf(endereco);
    if (i >= 0) { pedidos.current.splice(0, i + 1); return; }
    pedidos.current = [];
    setFiltros(lerEndereco(endereco));
  }, [endereco]);

  function mudar(parte: Partial<Filtros>) {
    const novo = { ...filtros, ...parte };
    setFiltros(novo);
    const u = new URLSearchParams();
    for (const chave of ['q', 'tipo', 'area'] as const) if (novo[chave].trim()) u.set(chave, novo[chave].trim());
    const destino = u.toString();
    if (destino === (pedidos.current.at(-1) ?? endereco)) return;
    pedidos.current.push(destino);
    window.history.replaceState(null, '', destino ? `/biblioteca/busca?${destino}` : '/biblioteca/busca');
  }

  const pronto = estado === 'pronto' && !!catalogo;
  const termo = filtros.q.trim();
  // Uma área que não é desta organização não filtra.
  const area = catalogo?.areas.some((a) => a.id === filtros.area) ? filtros.area : '';
  // A busca só roda de novo quando muda o que entra nela, e a sem filtros só serve quando a filtrada não acha nada.
  const achados = useMemo(() => (pronto ? buscar(catalogo, termo, { tipo: filtros.tipo, area }).map((x) => x.item) : []), [pronto, catalogo, termo, filtros.tipo, area]);
  const tudo = useMemo(() => (pronto && !achados.length ? buscar(catalogo, termo).map((x) => x.item) : []), [pronto, catalogo, termo, achados.length]);
  const anuncio = !pronto ? '' : achados.length ? quantos(achados.length, termo ? 'resultado' : 'documento') : 'Nenhum resultado';

  // O leitor de tela ouve a contagem depois de uma pausa na digitação.
  useEffect(() => {
    const t = setTimeout(() => setFala(anuncio), 500);
    return () => clearTimeout(t);
  }, [anuncio, termo, filtros.tipo, area]);

  useFocoNoTitulo(pronto ? 'busca' : '');

  if (estado === 'erro') return <Falha aoTentar={recarregar} />;

  return (
    <>
      {catalogo?.organizacao && (
        <nav className="trilha w" aria-label="Caminho">
          <ol><li><Link href="/biblioteca">{catalogo.organizacao.nome}</Link></li></ol>
        </nav>
      )}
      <div className="w sec" style={{ paddingTop: 24, paddingBottom: pronto ? undefined : 0 }}>
        <h1 tabIndex={-1} style={{ marginBottom: 20 }}>Busca</h1>
        <CampoDeBusca id="q-busca" grande valorInicial={filtros.q} aoMudar={(q) => mudar({ q })} />
        {pronto && (
          <>
            <div className="filtros">
              <fieldset>
                <legend>Tipo</legend>
                <div className="seg">
                  {TIPOS.map(([valor, rotulo]) => (
                    <label key={valor}>
                      <input type="radio" name="tipo" value={valor} checked={filtros.tipo === valor} onChange={() => mudar({ tipo: valor })} />
                      {rotulo}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label className="r" htmlFor="f-area">Área</label>
                <select id="f-area" value={area} onChange={(e) => mudar({ area: e.target.value })}>
                  <option value="">Todas as áreas</option>
                  {catalogo.areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                </select>
              </div>
            </div>
            {achados.length > 0 ? (
              <>
                <p className="qtd">{quantos(achados.length, termo ? 'resultado' : 'documento')}{termo && ` para “${termo}”`}</p>
                <ListaDeDocumentos itens={achados} direita={(i) => (i.tipo === 'pop' && i.identificacao) || i.codigo} />
              </>
            ) : tudo.length > 0 ? (
              <div className="vazio">
                <h2>Nenhum resultado com esses filtros</h2>
                <p>Há {quantos(tudo.length, 'resultado')}{termo && ` para “${termo}”`} em outras áreas ou tipos.</p>
                <button type="button" className="btn" onClick={() => { mudar({ tipo: '', area: '' }); document.getElementById('q-busca')?.focus(); }}>Limpar filtros</button>
              </div>
            ) : !termo ? (
              <div className="vazio"><p>Nenhum documento publicado.</p></div>
            ) : (
              <div className="vazio">
                <h2>Nada encontrado para “{termo}”</h2>
                <p>Confira a escrita ou tente uma palavra só.</p>
                {catalogo.areas.length > 0 && (
                  <>
                    <p style={{ marginTop: 24, fontWeight: 600 }}>Procure pela área</p>
                    <ul>
                      {catalogo.areas.map((a) => <li key={a.id}><Link className="btn s" href={`/biblioteca/area/${a.id}`}>{a.nome}</Link></li>)}
                    </ul>
                  </>
                )}
              </div>
            )}
          </>
        )}
        <p className="vh" role="status">{fala}</p>
      </div>
      {!pronto && <Carregando />}
    </>
  );
}

// `useSearchParams` pede um limite de Suspense.
export default function BuscaDaBiblioteca() {
  return <Suspense fallback={<Carregando />}><Busca /></Suspense>;
}
