'use client';
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Icone } from '@/components/Icone';
import { DesenhoDoIcone } from '@/components/IconeDoProcesso';
import { VisualizadorDoMapa } from '@/components/VisualizadorDoMapa';
import { baixarMapa, curvasDoMapa, type CoresDoQuadro, type DadosDoMapa } from '@/lib/mapa-de-conexoes';
import type { MapaPublico, NoDoMapaPublico } from '@/lib/publico';
import type { IconeDoProcesso } from '@/lib/icones';

// O Mapa de conexões na página pública do processo e na prévia (decisão 160): o mesmo desenho do app, só leitura. Os
// processos ligados com página no ar viram link; clicar em qualquer outro ponto do mapa abre a visualização ampliada,
// com zoom. O mapa é o da versão publicada (na prévia, o de agora).

function Quadro({ cores, icone, tamanho }: { cores: CoresDoQuadro; icone: IconeDoProcesso | null; tamanho: number }) {
  return (
    <span className={`pasta-cor${icone ? ' com-icone' : ''}`} style={{ background: cores.fundo, color: cores.tinta, '--miolo': cores.miolo } as CSSProperties} aria-hidden="true">
      {icone && <DesenhoDoIcone nos={icone.nos} tamanho={tamanho} />}
    </span>
  );
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function MapaDeConexoesPublico({ processo, local, mapa, href, novaAba = false }: {
  processo: { nome: string };
  local: string;
  mapa: MapaPublico;
  /** O endereço da página pública de um processo ligado (com a origem, para o "Voltar para…"). */
  href: (link: string) => string;
  novaAba?: boolean;
}) {
  const [ampliado, setAmpliado] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const grade = useRef<HTMLDivElement>(null);
  const linhas = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    const g = grade.current;
    if (!g) return;
    const desenhar = () => { if (linhas.current) linhas.current.innerHTML = curvasDoMapa(g); };
    desenhar();
    const obs = new ResizeObserver(desenhar);
    obs.observe(g);
    return () => obs.disconnect();
  }, [mapa]);

  const dados = useMemo<DadosDoMapa>(() => {
    const no = (x: NoDoMapaPublico) => ({ nome: x.nome, area: x.area, cores: x.cores, icone: x.icone });
    return { processo: { nome: processo.nome, area: null, cores: mapa.cores, icone: mapa.icone }, local, anteriores: mapa.anteriores.map(no), posteriores: mapa.posteriores.map(no), semAnterior: mapa.sem_anterior, semPosterior: mapa.sem_posterior };
  }, [processo.nome, local, mapa]);

  async function baixar() {
    setBaixando(true);
    try { await baixarMapa(dados); } finally { setBaixando(false); }
  }

  const ramo = (lado: 'anterior' | 'posterior', itens: NoDoMapaPublico[]) => (
    <div className={`mapa-ramo ${lado}`}>
      <h3 className="mapa-rotulo">{lado === 'anterior' ? 'Processos anteriores' : 'Processos posteriores'}{itens.length > 0 && <span className="conexoes-conta">{itens.length}</span>}</h3>
      {itens.length > 0 ? (
        <ul className="mapa-lista">
          {itens.map((x, i) => {
            const miolo = <><Quadro cores={x.cores} icone={x.icone} tamanho={15} /><span className="mapa-no-texto"><strong>{x.nome}</strong>{x.area && <span>{x.area}</span>}</span></>;
            return (
              <li key={`${x.nome}-${i}`} className={`mapa-no${x.link_publico ? '' : ' sem-link'}`}>
                {x.link_publico
                  ? <a className="mapa-no-link" href={href(x.link_publico)} title={`Abrir o processo ${x.nome}`} {...(novaAba ? { target: '_blank', rel: 'noopener' } : {})}>{miolo}</a>
                  : <span className="mapa-no-link" title="Este processo não tem página pública">{miolo}</span>}
              </li>
            );
          })}
        </ul>
      ) : (lado === 'anterior' ? mapa.sem_anterior : mapa.sem_posterior)
        // Sinalizado no processo (decisão 161): o começo ou o fim da sequência.
        ? <p className="mapa-fim"><Icone nome="check" tamanho={16} /><span><strong>{lado === 'anterior' ? 'Não possui processo anterior' : 'Não possui processo posterior'}</strong>{lado === 'anterior' ? 'Este processo inicia a sequência.' : 'Este processo encerra a sequência.'}</span></p>
        : <p className="mapa-vazio">{lado === 'anterior' ? 'Nenhum processo anterior' : 'Nenhum processo posterior'}</p>}
    </div>
  );

  return (
    <section className="pub-secao" id="mapa-de-conexoes">
      <div className="pub-secao-topo">
        <h2>Mapa de conexões</h2>
        <div className="pub-mapa-acoes">
          <button type="button" className="btn btn-ghost" onClick={() => setAmpliado(true)}><Icone nome="expandir" tamanho={16} />Ampliar</button>
          <button type="button" className="btn btn-ghost" onClick={() => void baixar()} disabled={baixando}><Icone nome="baixar" tamanho={16} />{baixando ? 'Gerando imagem…' : 'Baixar imagem'}</button>
        </div>
      </div>
      <p className="pub-mapa-texto">Os processos que acontecem antes e depois deste, na sequência em que se encaixam.</p>
      {/* Clicar no mapa (fora dos links) abre a visualização ampliada. */}
      <div className="pub-mapa" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) setAmpliado(true); }} title="Clique para ampliar">
        <div className="mapa-conexoes">
          <div className="mapa-grade" ref={grade}>
            <svg className="mapa-linhas" aria-hidden="true">
              <defs><marker id="mapa-ponta" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M2.5 2.2 10 6l-7.5 3.8a1 1 0 0 1-1.4-1.1L2.2 6 1.1 3.3a1 1 0 0 1 1.4-1.1Z" /></marker></defs>
              <g ref={linhas} />
            </svg>
            {ramo('anterior', mapa.anteriores)}
            <div className="mapa-centro">
              <div className="mapa-central">
                <span className="mapa-central-rotulo">Este processo</span>
                <span className="mapa-central-nome"><Quadro cores={mapa.cores} icone={mapa.icone} tamanho={18} /><strong>{processo.nome}</strong></span>
                <span className="mapa-central-conta">{mapa.sem_anterior ? 'Sem anterior' : plural(mapa.anteriores.length, 'anterior', 'anteriores')} · {mapa.sem_posterior ? 'sem posterior' : plural(mapa.posteriores.length, 'posterior', 'posteriores')}</span>
              </div>
            </div>
            {ramo('posterior', mapa.posteriores)}
          </div>
        </div>
      </div>
      <p className="pub-mapa-dica"><Icone nome="expandir" tamanho={14} />Clique no mapa para ampliar e navegar com zoom.</p>
      {ampliado && <VisualizadorDoMapa dados={dados} aoFechar={() => setAmpliado(false)} />}
    </section>
  );
}
