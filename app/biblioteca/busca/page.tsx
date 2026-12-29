'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CampoDeBusca } from '@/components/biblioteca/CampoDeBusca';
import { useBiblioteca } from '@/components/biblioteca/Contexto';
import { Carregando, Falha } from '@/components/biblioteca/Estados';
import { destacado, ListaDeDocumentos } from '@/components/biblioteca/ListaDeDocumentos';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';
import { useFocoNoTitulo } from '@/components/biblioteca/useFocoNoTitulo';
import { buscar, realcar, trecho } from '@/lib/biblioteca/busca';
import { chaveDoDocumento, nomeDoRotulo } from '@/lib/biblioteca/indice';
import type { ItemDoCatalogo, ParteDoIndice } from '@/lib/biblioteca/tipos';

// A busca da Biblioteca, sobre o catálogo que a tela já tem e o índice com os textos de dentro. O endereço acompanha o termo e os filtros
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

const POR_VEZ = 50; // quantos resultados a tela desenha de cada vez

// Quantos resultados cada consulta já mostrou, enquanto a aba está aberta: quem abre um resultado e volta acha a lista do
// mesmo tamanho já no primeiro desenho, e o navegador consegue devolver a rolagem.
const limites = new Map<string, number>();
const limiteDe = (consulta: string) => limites.get(consulta) ?? POR_VEZ;

/** Onde o texto de dentro casou: o rótulo da parte e um pedaço do texto, em volta de um dos termos `dentro`. */
function LinhaDoAchado({ parte, dentro, termo }: { parte: ParteDoIndice; dentro: string[]; termo: string }) {
  // Só o nome é buscável: "Etapa 1:" e "Objetivo" ficam sem destaque.
  const nome = nomeDoRotulo(parte.rotulo);
  const fixo = parte.rotulo.slice(0, parte.rotulo.length - nome.length);
  // Vazio quando o termo casou só no nome: a linha fica só com o rótulo.
  const pedacos = trecho(parte.texto, termo, dentro);
  // "Objetivo: …", "Etapa 1: Nome. …" e, quando o texto é quem executa, "Etapa 1: Nome. Quem executa: …".
  const separador = !nome ? ': ' : /[.!?…]$/.test(parte.rotulo) ? ' ' : '. ';
  return (
    <>
      {fixo}{destacado(realcar(nome, termo))}
      {pedacos.length > 0 && <>{separador}{parte.executor && 'Quem executa: '}{destacado(pedacos)}</>}
    </>
  );
}

function Busca() {
  const endereco = useSearchParams().toString();
  const { catalogo, estado, recarregar, indice, indiceACaminho, pedirIndice } = useBiblioteca();
  const [filtros, setFiltros] = useState(() => lerEndereco(endereco));
  const [fala, setFala] = useState('');
  // Os endereços que a própria tela pediu: quando chegam, não desfazem o que a pessoa digitou depois.
  const pedidos = useRef<string[]>([]);

  useEffect(() => fixarTitulo('Busca · Biblioteca INCFlow'), []);
  // Ao abrir e a cada termo novo: não faz nada com o índice já pedido, e tenta de novo depois de um pedido que falhou.
  const digitado = filtros.q.trim();
  const [pediu, setPediu] = useState(false);
  useEffect(() => { pedirIndice(); setPediu(true); }, [digitado, pedirIndice]);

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
  const termo = digitado;
  // Uma área que não é desta organização não filtra.
  const area = catalogo?.areas.some((a) => a.id === filtros.area) ? filtros.area : '';
  // A busca só roda de novo quando muda o que entra nela, e a sem filtros só serve quando a filtrada não acha nada.
  const filtrada = !!(filtros.tipo || area);
  const achados = useMemo(() => (pronto ? buscar(catalogo, termo, { tipo: filtros.tipo, area }, indice) : []), [pronto, catalogo, termo, filtros.tipo, area, indice]);
  const tudo = useMemo(() => (pronto && filtrada && !achados.length ? buscar(catalogo, termo, {}, indice) : []), [pronto, filtrada, catalogo, termo, achados.length, indice]);
  // Sem achado, mas com os textos de dentro ainda por chegar. No primeiro desenho o pedido nem saiu: também é espera.
  const esperando = pronto && !achados.length && termo.length >= 2 && (indiceACaminho || (!pediu && !indice));
  const anuncio = !pronto || esperando ? '' : achados.length ? quantos(achados.length, termo ? 'resultado' : 'documento') : 'Nenhum resultado';

  // Outro termo ou filtro começa dos primeiros. O ajuste é já no desenho, para a lista longa não piscar.
  const consulta = JSON.stringify([catalogo?.organizacao?.id, termo, filtros.tipo, area]);
  const [mostra, setMostra] = useState({ consulta, limite: limiteDe(consulta) });
  if (mostra.consulta !== consulta) setMostra({ consulta, limite: limiteDe(consulta) });
  const limite = mostra.consulta === consulta ? mostra.limite : limiteDe(consulta);
  const visiveis = useMemo(() => achados.slice(0, limite), [achados, limite]);
  const porChave = new Map(visiveis.map((x) => [chaveDoDocumento(x.item.tipo, x.item.id), x]));
  const achadoDe = (i: ItemDoCatalogo) => porChave.get(chaveDoDocumento(i.tipo, i.id));
  const lista = useRef<HTMLDivElement>(null);

  // O foco vai para o primeiro resultado novo: quem usa o teclado ou o leitor de tela continua de onde parou.
  function mostrarMais() {
    limites.set(consulta, limite + POR_VEZ);
    flushSync(() => setMostra({ consulta, limite: limite + POR_VEZ }));
    lista.current?.querySelectorAll<HTMLElement>('.lst > li > a')[limite]?.focus();
  }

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
                <div ref={lista}>
                  <ListaDeDocumentos
                    itens={visiveis.map((x) => x.item)} termo={termo}
                    direita={(i) => (i.tipo === 'pop' && i.identificacao) || i.codigo}
                    ancora={(i) => achadoDe(i)?.parte?.ancora ?? ''}
                    complemento={(i) => { const a = achadoDe(i); return a?.parte && <LinhaDoAchado parte={a.parte} dentro={a.dentro} termo={termo} />; }}
                  />
                </div>
                {achados.length > limite && <button type="button" className="btn s mais" onClick={mostrarMais}>Mostrar mais</button>}
              </>
            ) : esperando ? (
              <p className="sem" role="status">Buscando…</p>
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
