'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';
import { CabecalhoDoDocumento } from '@/components/biblioteca/CabecalhoDoDocumento';
import { useBiblioteca } from '@/components/biblioteca/Contexto';
import { Carregando, Falha, NaoEncontrado } from '@/components/biblioteca/Estados';
import { ListaDeDocumentos } from '@/components/biblioteca/ListaDeDocumentos';
import { NestaPagina } from '@/components/biblioteca/NestaPagina';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';
import { useFocoNoTitulo } from '@/components/biblioteca/useFocoNoTitulo';
import { EtapasPublicas } from '@/components/publico/EtapasPublicas';
import { RicoPublico } from '@/components/publico/Referencias';
import { VisualizadorImagens } from '@/components/publico/VisualizadorImagens';
import { obterProcesso, urlDoPdf, urlDoSvg } from '@/lib/biblioteca/cliente';
import { contagemDeEtapas } from '@/lib/biblioteca/documentos';
import type { PopNoCatalogo, ProcessoDaBiblioteca, Vizinho } from '@/lib/biblioteca/tipos';
import { ErroCliente } from '@/lib/fluxogramas';
import { textoPuro } from '@/lib/pop/texto-rico';
import { dataBr } from '@/lib/publico';
import './processo.css';

// A página do processo na Biblioteca (decisão 323): a versão publicada, com etapas, fluxograma, POPs e os processos
// ligados. Do processo ainda não publicado aparecem só o nome, a área e os POPs publicados dele.

/** A descrição só é cortada quando passa muito do comum. */
const LONGA = 700;

function Descricao({ valor, refs }: { valor: string; refs: ProcessoDaBiblioteca['referencias'] }) {
  const [tudo, setTudo] = useState(false);
  const longa = textoPuro(valor).length > LONGA;
  return (
    <>
      <div id="lead" className={longa && !tudo ? 'curta' : undefined}><RicoPublico valor={valor} refs={refs} de={null} /></div>
      {longa && <button type="button" className="elo" aria-expanded={tudo} aria-controls="lead" onClick={() => setTudo(!tudo)}>{tudo ? 'Ler menos' : 'Ler tudo'}</button>}
    </>
  );
}

function Pops({ pops }: { pops: PopNoCatalogo[] }) {
  return (
    <section className="parte" id="pops">
      <h2>POPs deste processo</h2>
      {pops.length
        ? <ListaDeDocumentos itens={pops.map((o) => ({ tipo: 'pop' as const, ...o }))} mostrarTipo={false} descricao={(o) => o.resumo} direita={(o) => (o.tipo === 'pop' && o.identificacao) || o.codigo} />
        : <p className="sem">Nenhum POP publicado.</p>}
    </section>
  );
}

function Vizinhos({ titulo, itens }: { titulo: string; itens: Vizinho[] }) {
  const area = new Map(itens.map((v) => [v.id, v.area]));
  return (
    <section>
      <h2>{titulo}</h2>
      {itens.length
        ? <ListaDeDocumentos
            itens={itens.map((v) => ({ tipo: 'processo' as const, id: v.id, nome: v.nome, codigo: '', codigo_publicado: null, area_id: '', publicado: true, resumo: '', versao: null, publicado_em: null, pops: 0 }))}
            mostrarTipo={false}
            descricao={(v) => area.get(v.id) ?? ''}
          />
        : <p className="sem">Nenhum.</p>}
    </section>
  );
}

function Fluxograma({ id, nome }: { id: string; nome: string }) {
  const [ampliado, setAmpliado] = useState(false);
  const imagem = { src: urlDoSvg(id), alt: `Fluxograma do processo ${nome}`, legenda: nome };
  return (
    <section className="parte" id="fluxograma">
      <div className="cab">
        <h2>Fluxograma</h2>
        <button type="button" className="elo" onClick={() => setAmpliado(true)}><Icone nome="expandir" tamanho={17} />Ampliar</button>
      </div>
      <button type="button" className="quadro" aria-label="Ampliar o fluxograma" onClick={() => setAmpliado(true)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imagem.src} alt={imagem.alt} />
      </button>
      {ampliado && <VisualizadorImagens imagens={[imagem]} inicial={0} aoFechar={() => setAmpliado(false)} />}
    </section>
  );
}

function Documento({ p }: { p: ProcessoDaBiblioteca }) {
  const caminho = [
    { nome: p.organizacao.nome, href: '/biblioteca' },
    { nome: p.area.nome, href: `/biblioteca/area/${p.area.id}` },
  ];
  const fato = (icone: string, rotulo: string, valor: string) => ({ icone, rotulo, valor });
  const area = fato('area', 'Área', p.area.nome);
  const editar = p.pode_editar ? `/app/processos/${p.id}` : undefined;

  if (!p.publicado) {
    return (
      <>
        <CabecalhoDoDocumento tipo="processo" caminho={caminho} nome={p.nome} texto={null} fatos={[area]} editar={editar} />
        <div className="w sec">
          <p className="nao-publicado">Este processo ainda não foi publicado. Os POPs abaixo já estão disponíveis.</p>
          <Pops pops={p.pops} />
        </div>
      </>
    );
  }

  const vizinhos = p.anteriores.length + p.posteriores.length > 0;
  const indice = [
    ...(p.etapas.length ? [{ ancora: 'etapas', rotulo: 'Etapas do processo' }, ...p.etapas.map((e, i) => ({ ancora: `etapa-${i + 1}`, rotulo: `${i + 1}. ${e.nome}`, sub: true }))] : []),
    ...(p.tem_fluxograma ? [{ ancora: 'fluxograma', rotulo: 'Fluxograma' }] : []),
    { ancora: 'pops', rotulo: 'POPs deste processo' },
    ...(vizinhos ? [{ ancora: 'vizinhos', rotulo: 'Processos relacionados' }] : []),
  ];

  return (
    <>
      <CabecalhoDoDocumento
        tipo="processo"
        caminho={caminho}
        nome={p.nome}
        texto={textoPuro(p.descricao) ? <Descricao valor={p.descricao} refs={p.referencias} /> : null}
        fatos={[
          area,
          fato('codigo', 'Código', p.codigo),
          fato('versao', 'Versão', p.versao ?? ''),
          fato('calendario', 'Publicado em', p.publicado_em ? dataBr(p.publicado_em) : ''),
          fato('lista', 'Etapas', contagemDeEtapas(p.etapas)),
          fato('pop', 'POPs', p.pops.length ? String(p.pops.length) : ''),
        ]}
        pdf={p.etapas.length ? urlDoPdf('processo', p.id) : undefined}
        editar={editar}
      />
      <div className="w pagina">
        <NestaPagina itens={indice} />
        <div>
          <EtapasPublicas etapas={p.etapas} ancoras />
          {p.tem_fluxograma && <Fluxograma id={p.id} nome={p.nome} />}
          <Pops pops={p.pops} />
          {vizinhos && (
            <div className="parte viz" id="vizinhos">
              <Vizinhos titulo="Processos anteriores" itens={p.anteriores} />
              <Vizinhos titulo="Processos posteriores" itens={p.posteriores} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Processo({ id }: { id: string }) {
  const { garantirOrganizacao } = useBiblioteca();
  const [processo, setProcesso] = useState<ProcessoDaBiblioteca | null>(null);
  const [falha, setFalha] = useState<'nao-encontrado' | 'erro' | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let viva = true;
    setFalha(null);
    obterProcesso(id).then((p) => {
      if (!viva) return;
      setProcesso(p);
      garantirOrganizacao(p.organizacao.id);
    }).catch((e) => { if (viva) setFalha(e instanceof ErroCliente && e.status === 404 ? 'nao-encontrado' : 'erro'); });
    return () => { viva = false; };
  }, [id, tentativa, garantirOrganizacao]);

  const nomeNaAba = falha ? '' : processo?.nome ?? '';
  useEffect(() => (nomeNaAba ? fixarTitulo(`${nomeNaAba} · Biblioteca INCFlow`) : undefined), [nomeNaAba]);

  useFocoNoTitulo(processo || falha === 'nao-encontrado' ? id : '');

  if (falha === 'nao-encontrado') return <NaoEncontrado />;
  if (falha) return <Falha aoTentar={() => setTentativa((n) => n + 1)} />;
  return processo ? <Documento p={processo} /> : <Carregando />;
}

export default function PaginaDoProcesso() {
  const { id } = useParams<{ id: string }>();
  // De um processo para outro (anteriores e posteriores), a tela começa do zero.
  return <Processo key={id} id={id} />;
}
