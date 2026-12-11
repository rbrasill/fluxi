'use client';
import { useEu } from '@/lib/auth/eu';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { DialogoNome } from '@/components/DialogoNome';
import { Icone } from '@/components/Icone';
import { criarOrganizacao, listarOrganizacoes, type OrganizacaoResumo } from '@/lib/organizacoes';

export default function OrganizacoesPage() {
  const router = useRouter();
  const [itens, setItens] = useState<OrganizacaoResumo[] | null>(null);
  const [erro, setErro] = useState('');
  const [nova, setNova] = useState(false);
  const eu = useEu();
  // Com papéis (decisão 178), só administradores criam organizações.
  const podeCriar = !eu?.enabled || !eu.papeis || eu.nivel === 'admin';

  useEffect(() => { listarOrganizacoes().then(setItens).catch((e) => { setErro(e.message); setItens([]); }); }, []);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Organizações</h1>
          <p>As empresas cujos processos você modela. Cada uma tem suas áreas, e cada área, seus processos.</p>
        </div>
        <div className="actions">
          {podeCriar && <button className="btn btn-primary" onClick={() => setNova(true)}><Icone nome="mais" />Nova organização</button>}
        </div>
      </div>
      {erro && <div className="aviso erro">{erro}</div>}
      {itens === null && <p className="notice">Carregando…</p>}
      {itens?.length === 0 && !erro && (
        <div className="empty">
          <h2>{podeCriar ? 'Nenhuma organização ainda' : 'Nenhuma organização disponível'}</h2>
          <p>{podeCriar ? 'Cadastre a empresa, depois as áreas dela e os processos de cada área.' : 'Você ainda não recebeu acesso a nenhuma organização. Fale com um administrador.'}</p>
          {podeCriar && <button className="btn btn-primary" onClick={() => setNova(true)}><Icone nome="mais" />Criar a primeira</button>}
        </div>
      )}
      <div className="grid grid-areas">
        {itens?.map((o) => (
          <Link key={o.id} href={`/app/organizacoes/${o.id}`} className="card card-area">
            <span className="pop-icone"><Icone nome="empresa" tamanho={22} /></span>
            <strong>{o.nome}</strong>
            <span className="notice">{o.total_areas} {o.total_areas === 1 ? 'área' : 'áreas'}</span>
          </Link>
        ))}
      </div>
      {nova && (
        <DialogoNome titulo="Nova organização" rotulo="Nome da empresa" exemplo="Nome da empresa" aoFechar={() => setNova(false)}
          aoCriar={async (nome) => { const o = await criarOrganizacao(nome); router.push(`/app/organizacoes/${o.id}`); }} />
      )}
    </div>
  );
}
