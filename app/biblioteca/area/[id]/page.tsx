'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useBiblioteca } from '@/components/biblioteca/Contexto';
import { Carregando, Falha, NaoEncontrado } from '@/components/biblioteca/Estados';
import { ListaDeDocumentos } from '@/components/biblioteca/ListaDeDocumentos';
import { useFocoNoTitulo } from '@/components/biblioteca/useFocoNoTitulo';
import { obterCatalogo } from '@/lib/biblioteca/cliente';
import { fixarTitulo } from '@/components/biblioteca/tituloDaAba';
import type { Catalogo } from '@/lib/biblioteca/tipos';

// A página de uma área: o nome, a descrição e os processos dela. O endereço pode ser de uma área de outra organização:
// a página pede o catálogo por essa área e o seletor do topo acompanha.

export default function AreaDaBiblioteca() {
  const { id } = useParams<{ id: string }>();
  const { catalogo, estado, garantirOrganizacao, recarregar } = useBiblioteca();
  /** A resposta do pedido por área: `catalogo` nulo quando o pedido falhou. */
  const [procura, setProcura] = useState<{ id: string; catalogo: Catalogo | null } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const vista = useRef<{ id: string; org?: string } | null>(null); // a área que já apareceu no catálogo do topo, e onde

  const temArea = (c: Catalogo | null | undefined) => !!c?.areas.some((a) => a.id === id);
  const dados = temArea(catalogo) ? catalogo : temArea(procura?.catalogo) ? procura!.catalogo : null;
  const area = dados?.areas.find((a) => a.id === id);

  useEffect(() => {
    if (estado !== 'pronto') return;
    if (catalogo?.areas.some((a) => a.id === id)) { vista.current = { id, org: catalogo.organizacao?.id }; return; }
    // A área estava à vista e a organização mudou, com a anterior ainda na lista: a pessoa trocou no topo, que já está indo
    // para o início. Se a área ou a organização saiu numa releitura, o pedido por área diz se ainda existe.
    const antes = vista.current?.id === id ? vista.current.org : undefined;
    if (antes && antes !== catalogo?.organizacao?.id && catalogo?.organizacoes.some((o) => o.id === antes)) return;
    let valendo = true;
    obterCatalogo({ area: id }).then((c) => {
      if (!valendo) return;
      setProcura({ id, catalogo: c });
      if (c.organizacao && c.areas.some((a) => a.id === id)) garantirOrganizacao(c.organizacao.id);
    }).catch(() => { if (valendo) setProcura({ id, catalogo: null }); });
    return () => { valendo = false; };
  }, [estado, catalogo, id, garantirOrganizacao, tentativa]);

  const nome = estado === 'pronto' ? area?.nome : undefined;
  useEffect(() => (nome ? fixarTitulo(`${nome} · Biblioteca INCFlow`) : undefined), [nome]);

  const chegou = estado === 'pronto' && (!!area || (procura?.id === id && !!procura.catalogo));
  useFocoNoTitulo(chegou ? id : '');

  if (estado === 'erro') return <Falha aoTentar={recarregar} />;
  if (estado !== 'pronto') return <Carregando />;
  if (!dados || !area) {
    if (procura?.id !== id) return <Carregando />;
    if (!procura.catalogo) return <Falha aoTentar={() => { setProcura(null); setTentativa((t) => t + 1); }} />;
    return <NaoEncontrado area />;
  }

  const processos = dados.processos.filter((p) => p.area_id === id).map((p) => ({ tipo: 'processo' as const, ...p }));

  return (
    <>
      <nav className="trilha w" aria-label="Caminho">
        <ol><li><Link href="/biblioteca">{dados.organizacao?.nome}</Link></li></ol>
      </nav>
      <div className="w sec" style={{ paddingTop: 28 }}>
        <h1 tabIndex={-1}>{area.nome}</h1>
        {area.descricao && <p style={{ marginTop: 10, fontSize: 18 }}>{area.descricao}</p>}
        <div className="cab" style={{ marginTop: 36 }}><h2>Processos</h2></div>
        <ListaDeDocumentos
          itens={processos}
          mostrarTipo={false}
          descricao={(i) => (i.tipo === 'processo' && !i.publicado ? 'Processo não publicado' : i.resumo)}
          direita={(i) => (i.tipo === 'processo' && i.pops ? `${i.pops} ${i.pops === 1 ? 'POP' : 'POPs'}` : '')}
        />
      </div>
    </>
  );
}
