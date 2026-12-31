'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import { entraNoIncflow, useEu } from '@/lib/auth/eu';
import { vigiarSessao } from '@/lib/auth/vigiar-sessao';
import { iniciais } from '@/lib/iniciais';
import { CampoDeBusca } from './CampoDeBusca';
import { useBiblioteca } from './Contexto';
import { useVoltarComSecao } from './useVoltarComSecao';

// O topo da Biblioteca: o logo, a busca (menos no início e na própria busca), o seletor de organização (só com mais de
// uma) e o menu da conta. Aqui também fica o atalho "/", que leva o foco à busca da tela.

/** Os campos de busca, na ordem de preferência: o do início, o da página de busca e o do topo. */
const CAMPOS_DE_BUSCA = ['q-inicio', 'q-busca', 'q-topo'];

function useAtalhoDaBusca() {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.defaultPrevented) return;
      // No Windows, o AltGr (que escreve a barra em alguns teclados) chega como Ctrl e Alt apertados.
      if ((e.ctrlKey || e.altKey) && !e.getModifierState('AltGraph')) return;
      const alvo = e.target as HTMLElement;
      if (alvo.isContentEditable || alvo.matches?.('input:not([type=radio], [type=checkbox]), textarea, select')) return; // as opções não recebem texto
      // Com uma janela aberta (imagem ampliada, arquivo), o foco é dela. Procura na página toda, caso saia de `.bib`.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      for (const id of CAMPOS_DE_BUSCA) {
        const campo = document.getElementById(id);
        if (!campo?.getClientRects().length) continue; // escondido não recebe foco
        e.preventDefault(); // a barra não é escrita no campo
        campo.focus();
        return;
      }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, []);
}

function MenuDaConta() {
  const eu = useEu();
  const caminho = usePathname();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => { setAberto(false); }, [caminho]);
  // Fecha ao clicar fora, ao sair com o Tab e com o Esc.
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: Event) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAberto(false); botao.current?.focus(); } };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('focusin', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('focusin', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);

  async function sair() {
    await fetch('/api/auth/sair', { method: 'POST' }).catch(() => {});
    window.location.href = '/login';
  }

  if (!eu) return null;
  // Sem login (desenvolvimento) não há conta: fica só o caminho de volta.
  if (!eu.enabled) return <Link className="elo" href="/app/tarefas">Ir para o INCFlow</Link>;
  return (
    <div className="bib-conta" ref={caixa}>
      <button ref={botao} type="button" className="bib-conta-botao" aria-expanded={aberto} aria-controls="bib-conta-itens" onClick={() => setAberto((a) => !a)}>
        <span className="bib-conta-avatar" aria-hidden="true">{iniciais(eu.name)}</span>
        <span className="bib-conta-nome">{eu.name}</span>
        <Icone nome="seta-baixo" tamanho={16} />
      </button>
      {aberto && (
        <ul id="bib-conta-itens" className="bib-conta-itens">
          <li className="bib-conta-quem" aria-hidden="true">{eu.name}</li>
          {entraNoIncflow(eu) && <li><Link href="/app/tarefas">Ir para o INCFlow</Link></li>}
          <li><button type="button" onClick={() => void sair()}>Sair</button></li>
        </ul>
      )}
    </div>
  );
}

export function Topo() {
  const caminho = usePathname() ?? '';
  const router = useRouter();
  const { catalogo, organizacaoEscolhida, escolherOrganizacao } = useBiblioteca();
  useEffect(() => { vigiarSessao(); }, []);
  useVoltarComSecao();
  useAtalhoDaBusca();
  const semBusca = caminho === '/biblioteca' || caminho === '/biblioteca/busca';

  function trocar(id: string) {
    escolherOrganizacao(id);
    // O documento ou a área abertos são da organização anterior: a troca volta ao início.
    if (!semBusca) router.push('/biblioteca');
  }

  return (
    <>
      {/* O foco vai ao conteúdo sem pôr #conteudo no histórico, que o Next não saberia desfazer. */}
      <a className="pular" href="#conteudo" onClick={(e) => { e.preventDefault(); const m = document.getElementById('conteudo'); m?.scrollIntoView(); m?.focus({ preventScroll: true }); }}>Pular para o conteúdo</a>
      <header className="topo">
        <div className="w">
          <Link className="logo" href="/biblioteca">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-incflow-escuro.png" alt="INCFlow" />
            <span>Biblioteca</span>
          </Link>
          {!semBusca && <CampoDeBusca key={caminho} id="q-topo" />}
          <div className="topo-lado">
            {catalogo && catalogo.organizacoes.length > 1 && (
              <div className="topo-org">
                <label className="vh" htmlFor="topo-organizacao">Organização</label>
                <select id="topo-organizacao" value={organizacaoEscolhida ?? catalogo.organizacao?.id ?? ''} onChange={(e) => trocar(e.target.value)}>
                  {catalogo.organizacoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                </select>
              </div>
            )}
            <MenuDaConta />
          </div>
        </div>
      </header>
    </>
  );
}
