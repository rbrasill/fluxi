'use client';
import { Trilha } from '@/components/Trilha';
import { BotaoDeAcessos } from '@/components/acesso/DialogoDeAcessos';
import { useAcesso } from '@/lib/acessos';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BotaoVoltar } from '@/components/BotaoVoltar';
import { CustosDaMaia } from '@/components/CustosDaMaia';
import { Icone } from '@/components/Icone';
import { IconeDaArea } from '@/components/IconeDaArea';
import { confirmar } from '@/components/Dialogos';
import { ListaDeProcessos } from '@/components/ListaDeProcessos';
import { NovoProcesso } from '@/components/NovoProcesso';
import { SeletorDeIcone } from '@/components/SeletorDeIcone';
import { atualizarArea, excluirArea, obterArea, type Area } from '@/lib/areas';
import { restaurarProcesso } from '@/lib/processos';

export default function AreaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [a, setA] = useState<Area | null | undefined>(undefined);
  const [nome, setNome] = useState('');
  const [novo, setNovo] = useState(false);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<'ativos' | 'arquivados'>('ativos');
  const acesso = useAcesso('area', id);
  const organiza = acesso.pode('organizar'); // criar, renomear, excluir e restaurar (decisão 178)
  const veCustos = acesso.admin; // os custos da Maia são só de administradores (decisão 257)
  const [menu, setMenu] = useState(false);
  const [vendoCustos, setVendoCustos] = useState(false);
  const [personalizando, setPersonalizando] = useState(false); // seletor do ícone da área aberto (decisão 330)

  const carregar = () => obterArea(id).then((d) => { setA(d); setNome(d.nome); }).catch(() => setA(null));
  useEffect(() => { void carregar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (a === undefined) return <div className="page"><p className="notice">Carregando…</p></div>;
  if (a === null) return <div className="page"><div className="empty"><h2>Área não encontrada</h2><Link href="/app/areas" className="btn btn-primary">Voltar</Link></div></div>;

  const personaliza = organiza && a.icone !== undefined; // sem o campo, o banco ainda não tem a migração 0051
  const ativos = a.processos.filter((p) => !p.arquivado_em);
  const arquivados = a.processos.filter((p) => p.arquivado_em);
  // Restaurou o último arquivado: a aba some e a lista volta aos ativos.
  const abaAtual = arquivados.length ? aba : 'ativos';
  const lista = abaAtual === 'ativos' ? ativos : arquivados;

  async function renomear() {
    if (!nome.trim() || nome === a!.nome) return;
    try { await atualizarArea(a!.id, { nome: nome.trim() }); setErro(''); } catch (e) { setErro(e instanceof Error ? e.message : 'Erro'); setNome(a!.nome); }
  }

  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir a área "${a!.nome}"?`, mensagem: 'Só é possível excluir uma área sem processos (contando os arquivados).', acao: 'Excluir', perigo: true }))) return;
    try { await excluirArea(a!.id); router.push(a!.organizacao ? `/app/organizacoes/${a!.organizacao.id}` : '/app/organizacoes'); } catch (e) { setErro(e instanceof Error ? e.message : 'Erro ao excluir'); }
  }

  async function restaurar(pid: string) {
    try { await restaurarProcesso(pid); await carregar(); } catch (e) { setErro(e instanceof Error ? e.message : 'Erro ao restaurar'); }
  }

  return (
    <div className="page">
      {/* Voltar um nível (para a organização) e o caminho até a área. */}
      <div className="topo-voltar">
        <BotaoVoltar destino={a.organizacao ? `/app/organizacoes/${a.organizacao.id}` : '/app/organizacoes'} rotulo={a.organizacao ? 'a organização' : 'as organizações'} />
        <Trilha niveis={[
          ...(a.organizacao ? [{ tipo: 'organizacao' as const, nome: a.organizacao.nome, href: `/app/organizacoes/${a.organizacao.id}` }] : []),
          { tipo: 'area', nome: a.nome },
        ]} />
      </div>
      <div className="page-head">
        <div>
          <input className="titulo-editavel" value={nome} onChange={(e) => setNome(e.target.value)} onBlur={renomear} aria-label="Nome da área" readOnly={!organiza} />
          <p className="page-meta">{ativos.length} {ativos.length === 1 ? 'processo' : 'processos'}{arquivados.length ? ` · ${arquivados.length} ${arquivados.length === 1 ? 'arquivado' : 'arquivados'}` : ''}</p>
        </div>
        <div className="actions">
          <BotaoDeAcessos recurso="area" id={a.id} nome={a.nome} />
          {(veCustos || organiza) && (
            <div className="menu">
              <button type="button" className="btn btn-icon" aria-label="Mais ações" title="Mais ações" aria-haspopup="true" aria-expanded={menu}
                onClick={() => setMenu((m) => !m)} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMenu(false); }}><Icone nome="mais-acoes" /></button>
              {menu && (
                <div className="menu-list menu-com-icones" role="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(false); }}>
                  {personaliza && <button type="button" role="menuitem" onClick={() => { setMenu(false); setPersonalizando(true); }}><IconeDaArea icone={a.icone} tamanho={18} />Personalizar</button>}
                  {veCustos && <button type="button" role="menuitem" onClick={() => { setMenu(false); setVendoCustos(true); }}><Icone nome="moeda" tamanho={18} />Custos da Maia</button>}
                  {(personaliza || veCustos) && organiza && <span className="menu-sep" role="separator" />}
                  {organiza && <button type="button" role="menuitem" className="menu-perigo" onClick={() => { setMenu(false); void excluir(); }}><Icone nome="lixo" tamanho={18} />Excluir área</button>}
                </div>
              )}
            </div>
          )}
          {organiza && <button className="btn btn-primary" onClick={() => setNovo(true)}><Icone nome="mais" />Novo processo</button>}
        </div>
      </div>
      {erro && <div className="aviso erro">{erro}</div>}

      {a.processos.length === 0 && (
        <div className="empty">
          <h2>Nenhum processo nesta área</h2>
          {organiza && <p>Crie o processo e, dentro dele, desenhe o fluxograma e escreva os POPs.</p>}
          {organiza && <button className="btn btn-primary" onClick={() => setNovo(true)}><Icone nome="mais" />Criar o primeiro</button>}
        </div>
      )}
      {/* Busca, ordem e pastas ou lista, como nas áreas (decisão 127); as abas de arquivo ficam entre a barra e a lista. */}
      {a.processos.length > 0 && (
        <ListaDeProcessos titulo="Processos" processos={lista} aoRestaurar={organiza ? restaurar : undefined}
          entre={arquivados.length > 0 && (
            <div className="segmented abas-arquivo" role="tablist" aria-label="Processos">
              <button type="button" role="tab" aria-selected={abaAtual === 'ativos'} onClick={() => setAba('ativos')}>Ativos <span className="conta-aba">{ativos.length}</span></button>
              <button type="button" role="tab" aria-selected={abaAtual === 'arquivados'} onClick={() => setAba('arquivados')}>Arquivados <span className="conta-aba">{arquivados.length}</span></button>
            </div>
          )}
          vazio={<p className="notice">{abaAtual === 'ativos' ? 'Todos os processos desta área estão arquivados.' : 'Nenhum processo arquivado.'}</p>} />
      )}
      {novo && <NovoProcesso areaId={a.id} aoFechar={() => setNovo(false)} />}
      {personalizando && (
        <SeletorDeIcone alvo={{ tipo: 'area', id: a.id, nome: nome.trim() || a.nome, icone: a.icone ?? null }} aoFechar={() => setPersonalizando(false)}
          aoSalvar={(icone) => { setA((x) => x && { ...x, icone }); setPersonalizando(false); }} />
      )}
      {vendoCustos && <CustosDaMaia nivel="area" id={a.id} nome={a.nome} aoFechar={() => setVendoCustos(false)} />}
    </div>
  );
}
