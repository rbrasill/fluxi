'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icone } from '@/components/Icone';

// O campo de busca da Biblioteca, nos três lugares: no topo, grande no início (com o botão "Buscar") e grande na página
// de busca. Sem `aoMudar`, o Enter leva a /biblioteca/busca?q=; com `aoMudar`, a busca é a cada letra e o Enter só
// recolhe o teclado.

export function CampoDeBusca({ id, grande, valorInicial, aoMudar }: { id: string; grande?: boolean; valorInicial?: string; aoMudar?: (valor: string) => void }) {
  const router = useRouter();
  const campo = useRef<HTMLInputElement>(null);
  const [valor, setValor] = useState(valorInicial ?? '');
  // O que a própria pessoa digitou e a tela devolve em `valorInicial` (pelo endereço) não pode apagar o que veio depois.
  const emitidos = useRef<string[]>([]);
  useEffect(() => {
    const novo = valorInicial ?? '';
    const i = emitidos.current.findIndex((v) => v.trim() === novo.trim());
    if (i >= 0) { emitidos.current.splice(0, i + 1); return; }
    emitidos.current = [];
    setValor(novo);
  }, [valorInicial]);

  function mudar(v: string) {
    setValor(v);
    if (!aoMudar) return;
    emitidos.current.push(v);
    aoMudar(v);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (aoMudar) { campo.current?.blur(); return; }
    const q = valor.trim();
    if (q) router.push(`/biblioteca/busca?q=${encodeURIComponent(q)}`);
    else campo.current?.focus();
  }

  return (
    <form className={grande ? 'busca g' : 'busca'} role="search" onSubmit={enviar}>
      <label className="vh" htmlFor={id}>Buscar processo ou POP</label>
      <div className="campo">
        <Icone nome="busca" tamanho={20} />
        <input ref={campo} id={id} type="search" placeholder="Nome, código ou assunto" autoComplete="off" enterKeyHint="search" value={valor} onChange={(e) => mudar(e.target.value)} />
        {valor && (
          <button type="button" className="limpa" aria-label="Limpar busca" onClick={() => { mudar(''); campo.current?.focus(); }}>
            <Icone nome="fechar" tamanho={18} />
          </button>
        )}
      </div>
      {grande && !aoMudar && <button type="submit" className="btn">Buscar</button>}
    </form>
  );
}
