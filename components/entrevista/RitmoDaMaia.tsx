'use client';
import { RITMOS, type Ritmo } from '@/lib/entrevista/topicos';

// O ritmo da conversa com a Maia (decisão 289): três opções lado a lado e a explicação só da que está marcada.
// Quem convida deixa uma escolhida; a pessoa entrevistada confirma ou troca antes de ligar. O título vem de fora.
export function RitmoDaMaia({ valor, aoMudar, desabilitado = false }: { valor: Ritmo; aoMudar: (r: Ritmo) => void; desabilitado?: boolean }) {
  return (
    <div className="ritmo">
      <div className="ritmo-opcoes">
        {RITMOS.map((r) => (
          <label key={r.id} className={`ritmo-opcao${valor === r.id ? ' marcada' : ''}`}>
            <input type="radio" name="ritmo-da-maia" value={r.id} checked={valor === r.id} disabled={desabilitado} onChange={() => aoMudar(r.id)} />
            {r.nome}
          </label>
        ))}
      </div>
      <p className="ritmo-texto" aria-live="polite">{RITMOS.find((r) => r.id === valor)!.explicacao}</p>
    </div>
  );
}
