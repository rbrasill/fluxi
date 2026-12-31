'use client';
import { passosDe, type Item, type Rascunho as Dados } from '@/lib/demonstracao/tipos';
import { textoDaFrequencia, textoDoTempo } from '@/lib/pop/tempo';

// O rascunho de POP que saiu da conversa. `limpo`: sem as fotos e sem a marca de origem, para comparar só o texto de dois
// rascunhos sem saber qual teve câmera.

const Marca = ({ item, limpo }: { item: Item; limpo: boolean }) => (!limpo && item.origem === 'imagem' ? <span className="demo-origem">Surgiu da imagem</span> : null);

function Lista({ titulo, itens, limpo }: { titulo: string; itens: Item[]; limpo: boolean }) {
  if (!itens.length) return null;
  return (
    <section>
      <h3>{titulo}</h3>
      <ul>{itens.map((i, n) => <li key={n}>{i.texto} <Marca item={i} limpo={limpo} /></li>)}</ul>
    </section>
  );
}

export function Rascunho({ rascunho: r, fotos, limpo = false }: { rascunho: Dados; fotos: Map<number, string>; limpo?: boolean }) {
  const passos = passosDe(r), tempo = textoDoTempo(r.tempo), frequencia = textoDaFrequencia(r.frequencia);
  const gerais = r.cuidados.filter((c) => c.passo === null);
  let numero = 0;
  return (
    <article className="demo-rascunho">
      <span className="demo-selo">Rascunho</span>
      <dl className="demo-ficha">
        <div><dt>Executor</dt><dd>{r.executor || 'Para confirmar'}</dd></div>
        <div><dt>Tempo de execução</dt><dd>{tempo ? `${tempo}${r.tempo_para ? `, para ${r.tempo_para}` : ''}` : 'Para confirmar'}</dd></div>
        <div><dt>Frequência</dt><dd>{frequencia || 'Para confirmar'}</dd></div>
      </dl>
      {r.objetivo && <section><h3>Objetivo</h3><p>{r.objetivo}</p></section>}
      {r.envolvidos.length > 0 && (
        <section>
          <h3>Envolvidos</h3>
          <ul>{r.envolvidos.map((e, n) => <li key={n}>{[e.cargo, e.area].filter(Boolean).join(', ')}</li>)}</ul>
        </section>
      )}
      <Lista titulo="Materiais" itens={r.materiais} limpo={limpo} />
      <Lista titulo="Ferramentas" itens={r.ferramentas} limpo={limpo} />
      {r.etapas.map((e, i) => {
        const inicio = numero + 1;
        numero += e.passos.length;
        return (
          <section key={i}>
            <h3>{e.nome}</h3>
            <ol start={inicio} className="demo-passos">
              {e.passos.map((p, j) => {
                const n = inicio + j, url = !limpo && p.foto !== null ? fotos.get(p.foto) : undefined;
                return (
                  <li key={j}>
                    <p>{p.texto} <Marca item={p} limpo={limpo} /></p>
                    {r.cuidados.filter((c) => c.passo === n).map((c, k) => <p key={k} className="demo-cuidado"><strong>Cuidado:</strong> {c.texto} <Marca item={c} limpo={limpo} /></p>)}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {url && <img src={url} alt={`Foto do passo ${n}`} loading="lazy" />}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
      {passos.length === 0 && <p className="notice">A conversa não trouxe passos.</p>}
      <Lista titulo="Cuidados" itens={gerais} limpo={limpo} />
      {r.para_confirmar.length > 0 && (
        <section className="demo-confirmar">
          <h3>Para confirmar</h3>
          <ul>{r.para_confirmar.map((p, n) => <li key={n}>{p}</li>)}</ul>
        </section>
      )}
      {!limpo && r.fotos_sem_passo.some((n) => fotos.has(n)) && (
        <section>
          <h3>Fotos sem passo</h3>
          <div className="demo-soltas">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {r.fotos_sem_passo.filter((n) => fotos.has(n)).map((n) => <img key={n} src={fotos.get(n)} alt={`Foto ${n}, sem passo`} loading="lazy" />)}
          </div>
        </section>
      )}
    </article>
  );
}
