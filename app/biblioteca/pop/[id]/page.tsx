'use client';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { IconeDoArquivo } from '@/components/arquivos/Pecas';
import { VisualizadorDeArquivo } from '@/components/arquivos/VisualizadorDeArquivo';
import { CabecalhoDoDocumento } from '@/components/biblioteca/CabecalhoDoDocumento';
import { useBiblioteca } from '@/components/biblioteca/Contexto';
import { Carregando, Falha, NaoEncontrado } from '@/components/biblioteca/Estados';
import { ListaDeDocumentos } from '@/components/biblioteca/ListaDeDocumentos';
import { NestaPagina } from '@/components/biblioteca/NestaPagina';
import { PassosDoPop } from '@/components/biblioteca/PassosDoPop';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';
import { useFocoNoTitulo } from '@/components/biblioteca/useFocoNoTitulo';
import { RicoPublico } from '@/components/publico/Referencias';
import { VisualizadorImagens, type ImagemAmpliavel } from '@/components/publico/VisualizadorImagens';
import { formatoDe, tamanhoLegivel } from '@/lib/anexos';
import { abrirArquivoDoPop, obterPop, urlDoPdf } from '@/lib/biblioteca/cliente';
import { outrosEnvolvidos } from '@/lib/biblioteca/documentos';
import type { PopDaBiblioteca } from '@/lib/biblioteca/tipos';
import { ErroCliente } from '@/lib/fluxogramas';
import { etapasDoDocumento } from '@/lib/pop/documento';
import { textoPuro } from '@/lib/pop/texto-rico';
import { textoDaFrequencia, textoDoTempo } from '@/lib/pop/tempo';
import { dataBr } from '@/lib/publico';
import './pop.css';

// Um POP publicado na Biblioteca: o cabeçalho com os dados, o passo a passo, os arquivos e os outros POPs do processo.

const LONGO = 700; // objetivo maior que isto começa cortado, com "Ler tudo"
const RENOVAR_A_CADA = 5 * 60_000; // no máximo um pedido novo dos endereços das imagens neste intervalo

function Pop({ id }: { id: string }) {
  const arquivoPedido = useSearchParams().get('arquivo'); // o "Abrir" de um arquivo no PDF traz o arquivo no endereço
  const { garantirOrganizacao } = useBiblioteca();
  const [pop, setPop] = useState<PopDaBiblioteca | null>(null);
  const [falha, setFalha] = useState<'nao-encontrado' | 'erro' | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [inteiro, setInteiro] = useState(false);
  const [vendo, setVendo] = useState<string | null>(null); // arquivo aberto
  const [ampliada, setAmpliada] = useState<number | null>(null); // índice em `prints`
  const renovouEm = useRef(0);

  useEffect(() => {
    let vivo = true;
    setFalha(null);
    obterPop(id).then((p) => {
      if (!vivo) return;
      setPop(p);
      setVendo(p.arquivos.some((a) => a.id === arquivoPedido) ? arquivoPedido : null);
      garantirOrganizacao(p.organizacao.id);
    }).catch((e) => { if (vivo) setFalha(e instanceof ErroCliente && e.status === 404 ? 'nao-encontrado' : 'erro'); });
    return () => { vivo = false; };
    // O arquivo do endereço vale só na chegada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tentativa, garantirOrganizacao]);

  const nomeNaAba = falha ? '' : pop?.nome ?? '';
  useEffect(() => (nomeNaAba ? fixarTitulo(`${nomeNaAba} · Biblioteca INCFlow`) : undefined), [nomeNaAba]);

  // Os endereços das imagens vencem com a página aberta há muito tempo: pede o POP de novo. O intervalo mínimo evita que
  // uma imagem que falha sempre vire um pedido atrás do outro.
  const renovarImagens = useCallback(() => {
    if (Date.now() - renovouEm.current < RENOVAR_A_CADA) return;
    renovouEm.current = Date.now();
    obterPop(id).then(({ imagens }) => setPop((p) => p && { ...p, imagens })).catch(() => { /* fica como está */ });
  }, [id]);
  const fecharArquivo = useCallback(() => setVendo(null), []);
  const abrirArquivo = useCallback((arquivoId: string) => abrirArquivoDoPop(id, arquivoId), [id]);

  useFocoNoTitulo(pop || falha === 'nao-encontrado' ? id : '');

  if (falha === 'nao-encontrado') return <NaoEncontrado />;
  if (falha) return <Falha aoTentar={() => setTentativa((n) => n + 1)} />;
  if (!pop) return <Carregando />;

  const c = pop.conteudo;
  // Sem `temArquivo`: os arquivos ficam todos na seção própria, e etapa sem passo não aparece.
  const etapas = etapasDoDocumento(c.procedimentos, (caminho) => !!pop.imagens[caminho]);
  const comImagem = etapas.flatMap((e, i) => e.passos.filter((s) => s.imagem).map((s) => ({ ...s, etapa: e.nome || `Etapa ${i + 1}` })));
  const prints: ImagemAmpliavel[] = comImagem.map((s) => ({ src: pop.imagens[s.imagem!], alt: `Tela do passo ${s.numero}`, legenda: `${s.etapa} · Passo ${s.numero}` }));
  const indice = [
    ...etapas.map((e, i) => ({ ancora: `etapa-${i + 1}`, rotulo: `${i + 1}. ${e.nome || `Etapa ${i + 1}`}` })),
    ...(pop.arquivos.length ? [{ ancora: 'arquivos', rotulo: 'Arquivos' }] : []),
  ];
  const longo = textoPuro(c.objetivo).length > LONGO;

  return (
    <>
      <CabecalhoDoDocumento
        tipo="pop"
        caminho={[
          { nome: pop.organizacao.nome, href: '/biblioteca' },
          { nome: pop.area.nome, href: `/biblioteca/area/${pop.area.id}` },
          { nome: pop.processo.nome, href: `/biblioteca/processo/${pop.processo.id}` },
        ]}
        nome={pop.nome}
        texto={textoPuro(c.objetivo) && (
          <>
            <div id="lead" className={longo && !inteiro ? 'curta' : undefined}><RicoPublico valor={c.objetivo} refs={pop.referencias} de={null} /></div>
            {longo && <button type="button" className="elo" aria-expanded={inteiro} aria-controls="lead" onClick={() => setInteiro(!inteiro)}>{inteiro ? 'Ler menos' : 'Ler tudo'}</button>}
          </>
        )}
        fatos={[
          { icone: 'area', rotulo: 'Área', valor: pop.area.nome },
          { icone: 'processos', rotulo: 'Processo', valor: pop.processo.nome },
          { icone: 'codigo', rotulo: 'Identificação', valor: pop.identificacao || pop.codigo },
          { icone: 'versao', rotulo: 'Versão', valor: pop.versao },
          { icone: 'pessoa', rotulo: 'Quem executa', valor: c.executor },
          { icone: 'relogio', rotulo: 'Tempo de execução', valor: textoDoTempo(c.tempo) },
          { icone: 'repetir', rotulo: 'Frequência', valor: textoDaFrequencia(c.frequencia) },
          { icone: 'calendario', rotulo: 'Publicado em', valor: dataBr(pop.publicado_em) },
          { icone: 'pessoas', rotulo: 'Áreas e cargos envolvidos', valor: outrosEnvolvidos(c.envolvidos, pop.area.nome, c.executor) },
        ]}
        pdf={urlDoPdf('pop', pop.id)}
        editar={pop.pode_editar ? `/app/pops/${pop.id}` : undefined}
      />

      <div className="w pagina">
        <NestaPagina itens={indice} />
        <div className="texto">
          <h2 className="vh">Passo a passo</h2>
          <PassosDoPop etapas={etapas} imagens={pop.imagens} refs={pop.referencias} aoFalharImagem={renovarImagens}
            aoAmpliar={(numero) => setAmpliada(comImagem.findIndex((s) => s.numero === numero))} />

          {pop.arquivos.length > 0 && (
            <section className="parte" id="arquivos">
              <h2>Arquivos</h2>
              <ul className="lst arquivos">
                {pop.arquivos.map((a) => (
                  <li key={a.id}>
                    <IconeDoArquivo arquivo={a} tamanho={24} />
                    <div>
                      <div className="nm">{a.descricao || a.nome}</div>
                      <p>{formatoDe(a)} · {tamanhoLegivel(a.tamanho)}</p>
                    </div>
                    <button type="button" className="btn s" onClick={() => setVendo(a.id)} aria-label={`Abrir ${a.descricao || a.nome}`}>Abrir</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {pop.outros.length > 0 && (
            <section className="parte">
              <h2>Outros POPs deste processo</h2>
              <ListaDeDocumentos itens={pop.outros.map((o) => ({ tipo: 'pop' as const, ...o }))} mostrarTipo={false} descricao={(o) => o.resumo} />
            </section>
          )}
        </div>
      </div>

      {/* A imagem ampliada também pode vencer: o erro dela é captado aqui. */}
      {ampliada !== null && prints[ampliada] && (
        <div onErrorCapture={renovarImagens}><VisualizadorImagens imagens={prints} inicial={ampliada} aoFechar={() => setAmpliada(null)} /></div>
      )}
      {vendo && <VisualizadorDeArquivo arquivos={pop.arquivos} inicial={vendo} abrir={abrirArquivo} aoFechar={fecharArquivo} />}
    </>
  );
}

function PopDoEndereco() {
  const { id } = useParams<{ id: string }>();
  return <Pop key={id} id={id} />; // outro POP começa do zero
}

export default function PaginaDoPop() {
  return <Suspense fallback={<Carregando />}><PopDoEndereco /></Suspense>;
}
