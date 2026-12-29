'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SoAdministradores } from '@/components/SoAdministradores';
import { ListaDeTestes, porAtividade } from '@/components/demonstracao/ListaDeTestes';
import { criarTeste, listarTestes } from '@/lib/demonstracao';
import { LIMITES_DA_DEMONSTRACAO, aparelhoDe, type Aparelho, type Modo, type TesteNaLista } from '@/lib/demonstracao/tipos';

// Demonstração com a câmera (protótipo), só administradores e sem item no menu: os testes feitos, agrupados por atividade,
// e, no telefone, o começo de um teste novo. O teste nasce aqui (atividade e modo); o aviso e o "Ligar" ficam na página do
// teste, para quem vai falar ler antes de começar.

const TITULO = 'Demonstração com a câmera';

function Inicio() {
  const router = useRouter();
  const [testes, setTestes] = useState<TesteNaLista[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aparelho, setAparelho] = useState<Aparelho | null>(null);
  const [atividade, setAtividade] = useState('');
  const [modo, setModo] = useState<Modo>('com_camera');
  const [criando, setCriando] = useState(false);
  const carregar = () => { setErro(null); listarTestes().then(setTestes).catch((e) => setErro(e instanceof Error ? e.message : 'Não foi possível carregar os testes.')); };
  useEffect(() => { setAparelho(aparelhoDe(navigator.userAgent)); carregar(); }, []);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCriando(true);
    try { router.push(`/app/laboratorio/demonstracao/${(await criarTeste({ atividade, modo })).id}`); }
    catch (x) { setCriando(false); setErro(x instanceof Error ? x.message : 'Não foi possível criar o teste.'); }
  }

  return (
    <div className="page page-estreita demo">
      <div className="page-head"><div><h1>{TITULO}</h1></div></div>
      {erro && <p className="aviso erro" role="alert">{erro} <button type="button" className="btn" onClick={carregar}>Tentar de novo</button></p>}
      {aparelho === 'Outro' && <p className="aviso">Abra esta página no telefone para fazer um teste.</p>}
      {aparelho && aparelho !== 'Outro' && (
        <form className="cartao" onSubmit={criar}>
          <h2>Novo teste</h2>
          <label className="field">Qual é a atividade?
            <input value={atividade} onChange={(e) => setAtividade(e.target.value)} maxLength={LIMITES_DA_DEMONSTRACAO.atividade_max} list="demo-atividades" required autoComplete="off" />
          </label>
          <datalist id="demo-atividades">{porAtividade(testes ?? []).map((g) => <option key={g.atividade} value={g.atividade} />)}</datalist>
          <fieldset className="demo-modos">
            <legend>Conversa</legend>
            <label><input type="radio" name="modo" checked={modo === 'com_camera'} onChange={() => setModo('com_camera')} /> Com câmera</label>
            <label><input type="radio" name="modo" checked={modo === 'sem_camera'} onChange={() => setModo('sem_camera')} /> Sem câmera</label>
          </fieldset>
          <div className="demo-acoes"><button type="submit" className="btn btn-primary" disabled={criando || !atividade.trim()}>{criando ? 'Criando…' : 'Criar teste'}</button></div>
        </form>
      )}
      {testes === null ? (!erro && <p className="notice">Carregando…</p>) : <ListaDeTestes testes={testes} />}
    </div>
  );
}

export default function Pagina() {
  return <SoAdministradores titulo={TITULO}><Inicio /></SoAdministradores>;
}
