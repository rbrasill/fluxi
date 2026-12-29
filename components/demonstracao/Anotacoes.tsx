'use client';
import { useState } from 'react';
import { anotarTeste } from '@/lib/demonstracao';
import type { Anotacoes as Dados, Modo, Teste } from '@/lib/demonstracao/tipos';

// O que o Rafael anota sobre cada teste, com ajuda de quem conhece a atividade. Tudo pode ficar em branco: "não respondi"
// é diferente de zero. No teste sem câmera, o que só vale para a câmera não aparece.

const VAZIAS: Dados = { pessoa: null, conversa_n: null, pontos_da_lista: null, surgidos_certos: null, erros_na_conversa: null, erros_no_rascunho: null, passos_certos: null, passos_errados: null, passos_faltando: null, fotos_que_ajudam: null, minutos_para_publicar: null, comparacao: null, observacoes: '' };
type Numerico = { [K in keyof Dados]: Dados[K] extends number | null ? K : never }[keyof Dados];
const NUMEROS: { campo: Exclude<Numerico, 'conversa_n'>; rotulo: string; soComCamera?: boolean }[] = [
  { campo: 'pontos_da_lista', rotulo: 'Pontos da lista cobertos' },
  { campo: 'passos_certos', rotulo: 'Passos certos' },
  { campo: 'passos_errados', rotulo: 'Passos errados' },
  { campo: 'passos_faltando', rotulo: 'Passos faltando' },
  { campo: 'erros_no_rascunho', rotulo: 'Erros que chegaram ao rascunho' },
  { campo: 'minutos_para_publicar', rotulo: 'Minutos para deixar pronto para publicar' },
  { campo: 'surgidos_certos', rotulo: 'Itens que surgiram da imagem, certos e importantes', soComCamera: true },
  { campo: 'erros_na_conversa', rotulo: 'Coisas que a Maia identificou errado na conversa', soComCamera: true },
  { campo: 'fotos_que_ajudam', rotulo: 'Fotos que ajudam a entender o passo', soComCamera: true },
];

export function Anotacoes({ id, modo, iniciais, aoSalvar }: { id: string; modo: Modo; iniciais: Dados | null; aoSalvar: (t: Teste) => void }) {
  const [a, setA] = useState<Dados>(iniciais ?? VAZIAS);
  const [estado, setEstado] = useState<'parado' | 'salvando' | 'salvo'>('parado');
  const [erro, setErro] = useState<string | null>(null);
  const mudar = (parte: Partial<Dados>) => { setA((antes) => ({ ...antes, ...parte })); setEstado('parado'); };
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEstado('salvando');
    try { aoSalvar(await anotarTeste(id, a)); setEstado('salvo'); }
    catch (x) { setEstado('parado'); setErro(x instanceof Error ? x.message : 'Não foi possível salvar as anotações.'); }
  }
  return (
    <form className="demo-anotacoes" onSubmit={salvar}>
      <div className="demo-campos">
        <label className="field">Pessoa
          <select value={a.pessoa ?? ''} onChange={(e) => mudar({ pessoa: (e.target.value || null) as Dados['pessoa'] })}>
            <option value="">Não informada</option><option value="A">Pessoa A</option><option value="B">Pessoa B</option><option value="C">Pessoa C</option>
          </select>
        </label>
        <label className="field">Conversa desta pessoa
          <select value={a.conversa_n ?? ''} onChange={(e) => mudar({ conversa_n: (e.target.value ? Number(e.target.value) : null) as Dados['conversa_n'] })}>
            <option value="">Não informada</option><option value="1">1ª conversa</option><option value="2">2ª conversa</option>
          </select>
        </label>
        {NUMEROS.filter((n) => modo === 'com_camera' || !n.soComCamera).map(({ campo, rotulo }) => (
          <label key={campo} className="field">{rotulo}
            <input type="number" inputMode="numeric" min={0} max={999} value={a[campo] ?? ''} onChange={(e) => mudar({ [campo]: e.target.value === '' ? null : Math.max(0, Math.min(999, Math.round(Number(e.target.value)))) })} />
          </label>
        ))}
        {modo === 'com_camera' && (
          <label className="field">Comparado com o rascunho sem câmera
            <select value={a.comparacao ?? ''} onChange={(e) => mudar({ comparacao: (e.target.value || null) as Dados['comparacao'] })}>
              <option value="">Não comparado</option><option value="melhor">Melhor</option><option value="igual">Igual</option><option value="pior">Pior</option>
            </select>
          </label>
        )}
      </div>
      <label className="field">Observações
        <textarea rows={4} maxLength={4000} value={a.observacoes} onChange={(e) => mudar({ observacoes: e.target.value })} />
      </label>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      <div className="demo-acoes">
        <button type="submit" className="btn btn-primary" disabled={estado === 'salvando'}>{estado === 'salvando' ? 'Salvando…' : 'Salvar anotações'}</button>
        {estado === 'salvo' && <span className="notice" role="status">Anotações salvas</span>}
      </div>
    </form>
  );
}
