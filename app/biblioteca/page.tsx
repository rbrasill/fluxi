'use client';
import Link from 'next/link';
import { useEffect, type CSSProperties } from 'react';
import { CampoDeBusca } from '@/components/biblioteca/CampoDeBusca';
import { useBiblioteca } from '@/components/biblioteca/Contexto';
import { Carregando, Falha, SemDocumentos } from '@/components/biblioteca/Estados';
import { ListaDeDocumentos } from '@/components/biblioteca/ListaDeDocumentos';
import { useFocoNoTitulo } from '@/components/biblioteca/useFocoNoTitulo';
import { Icone } from '@/components/Icone';
import { IconeDaArea } from '@/components/IconeDaArea';
import { exemplosDeBusca, processosDaArea, recentes } from '@/lib/biblioteca/catalogo';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';
import { dataBr } from '@/lib/publico';

// O início da Biblioteca: a busca, os dois tipos de documento, as áreas e o que foi publicado por último.

export default function InicioDaBiblioteca() {
  const { catalogo, estado, recarregar } = useBiblioteca();
  useEffect(() => fixarTitulo('Biblioteca INCFlow'), []);
  useFocoNoTitulo(estado === 'pronto' && catalogo ? 'inicio' : '');
  if (estado === 'erro') return <Falha aoTentar={recarregar} />;
  if (estado !== 'pronto' || !catalogo) return <Carregando />;

  const exemplos = exemplosDeBusca(catalogo);
  const vazio = !catalogo.processos.length && !catalogo.pops.length;

  return (
    <>
      <div className="heroi">
        <p className="trilha w">{catalogo.organizacao?.nome}</p>
        <div className="w">
          <div className="meio">
            <h1 tabIndex={-1}>O que você precisa fazer?</h1>
            <CampoDeBusca id="q-inicio" grande />
            {exemplos.length > 0 && (
              <div className="exemplos">
                <span>Exemplos:</span>
                {exemplos.map((t, i) => <Link key={i} href={`/biblioteca/busca?q=${encodeURIComponent(t)}`}>{t}</Link>)}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="w">
        <section className="sec" aria-label="Tipos de documento">
          <div className="tipos">
            <Link className="bpr" href="/biblioteca/busca?tipo=processo">
              <span className="ic"><Icone nome="processos" tamanho={24} /></span>
              <span><b>Processos</b>Mostram como um trabalho acontece, do começo ao fim.</span>
            </Link>
            <Link className="bpo" href="/biblioteca/busca?tipo=pop">
              <span className="ic po"><Icone nome="pop" tamanho={24} /></span>
              <span><b>POPs</b>Ensinam a fazer uma atividade, passo a passo.</span>
            </Link>
          </div>
        </section>
        {vazio ? (
          <section className="sec">
            <SemDocumentos />
          </section>
        ) : (
          <>
            <section className="sec">
              <div className="cab"><h2>Áreas</h2></div>
              <ul className="areas" style={{ '--n': Math.min(3, catalogo.areas.length) } as CSSProperties}>
                {catalogo.areas.map((a) => {
                  const { nomes, mais } = processosDaArea(catalogo, a.id);
                  return (
                    <li key={a.id}>
                      <Link href={`/biblioteca/area/${a.id}`}>
                        <IconeDaArea icone={a.icone} tamanho={26} />
                        <b>{a.nome}</b>
                        <span>{nomes.join(', ')}{mais > 0 && `, e mais ${mais}`}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="sec">
              <div className="cab">
                <h2>Publicados recentemente</h2>
                <Link href="/biblioteca/busca">Ver todos os documentos</Link>
              </div>
              <ListaDeDocumentos itens={recentes(catalogo)} direita={(i) => (i.publicado_em ? dataBr(i.publicado_em) : '')} />
            </section>
          </>
        )}
      </div>
    </>
  );
}
