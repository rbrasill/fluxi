'use client';
import { useState } from 'react';
import { FREQUENCIAS_COMUNS, UNIDADES_DE_FREQUENCIA, UNIDADES_DE_TEMPO, frequenciaComum, nomeDaUnidade, textoDaFrequencia, textoDoTempo, type Frequencia, type Tempo, type UnidadeDeFrequencia, type UnidadeDeTempo } from '@/lib/pop/tempo';

// Tempo e frequência do POP (decisão 212), na coluna lateral: quanto tempo a atividade leva e de quanto em quanto
// tempo ela acontece, na percepção de quem executa. Quem edita o POP informa; quem só vê, lê.

const numero = (texto: string) => { const n = Number(texto.replace(',', '.')); return texto.trim() && Number.isFinite(n) ? n : null; };
const chave = (f: { cada: number; unidade: UnidadeDeFrequencia }) => `${f.unidade}:${f.cada}`;

export function TempoEFrequencia({ tempo, frequencia, bloqueado, aoMudar }: {
  tempo: Tempo | undefined;
  frequencia: Frequencia | undefined;
  /** Quem só vê o POP: mostra os valores, sem os campos. */
  bloqueado: boolean;
  /** `undefined` tira a informação do POP. */
  aoMudar: (novo: { tempo?: Tempo | undefined; frequencia?: Frequencia | undefined }) => void;
}) {
  // O que a pessoa digitou no tempo, mesmo que ainda não seja um número válido (ex.: campo vazio enquanto troca o valor).
  const [valorDigitado, setValorDigitado] = useState<string | null>(null);
  const [unidadeDoTempo, setUnidadeDoTempo] = useState<UnidadeDeTempo>(tempo?.unidade ?? 'minuto');
  // "Outra": a pessoa escolheu informar "a cada N …", mesmo que o valor coincida com uma das frequências comuns.
  const [outra, setOutra] = useState(false);
  const [cadaDigitado, setCadaDigitado] = useState<string | null>(null);

  if (bloqueado) {
    if (!tempo && !frequencia) return null;
    return (
      <section className="cartao cartao-lateral tempo-frequencia" aria-labelledby="titulo-tempo-frequencia">
        <h3 id="titulo-tempo-frequencia">Tempo e frequência</h3>
        <dl className="tempo-frequencia-leitura">
          <div><dt>Tempo de execução</dt><dd>{textoDoTempo(tempo) || 'Não informado'}</dd></div>
          <div><dt>Frequência</dt><dd>{textoDaFrequencia(frequencia) || 'Não informada'}</dd></div>
        </dl>
      </section>
    );
  }

  const valor = valorDigitado ?? (tempo ? String(tempo.valor).replace('.', ',') : '');
  const unidade = tempo?.unidade ?? unidadeDoTempo;
  const tempoInvalido = valor.trim() !== '' && !((numero(valor) ?? 0) > 0 && (numero(valor) ?? 0) <= 9999);
  function mudarTempo(texto: string, u: UnidadeDeTempo) {
    setValorDigitado(texto); setUnidadeDoTempo(u);
    const n = numero(texto);
    if (!texto.trim()) aoMudar({ tempo: undefined });
    else if (n !== null && n > 0 && n <= 9999) aoMudar({ tempo: { valor: Math.round(n * 100) / 100, unidade: u } });
  }

  const comum = frequenciaComum(frequencia);
  const sobDemanda = !!frequencia && 'sob_demanda' in frequencia;
  const personalizada = !!frequencia && 'cada' in frequencia && (outra || !comum);
  const escolha = !frequencia ? '' : sobDemanda ? 'sob_demanda' : personalizada ? 'outra' : chave(comum!);
  const acada = frequencia && 'cada' in frequencia ? frequencia : { cada: 2, unidade: 'dia' as UnidadeDeFrequencia };
  const cada = cadaDigitado ?? String(acada.cada);
  const cadaInvalido = personalizada && !(Number.isInteger(numero(cada)) && numero(cada)! >= 1 && numero(cada)! <= 999);
  function escolher(v: string) {
    setCadaDigitado(null);
    setOutra(v === 'outra');
    if (v === '') return aoMudar({ frequencia: undefined });
    if (v === 'sob_demanda') return aoMudar({ frequencia: { sob_demanda: true } });
    if (v === 'outra') return aoMudar({ frequencia: { cada: acada.cada, unidade: acada.unidade } });
    const f = FREQUENCIAS_COMUNS.find((x) => chave(x) === v)!;
    aoMudar({ frequencia: { cada: f.cada, unidade: f.unidade } });
  }
  function mudarCada(texto: string, u: UnidadeDeFrequencia) {
    setCadaDigitado(texto);
    const n = numero(texto);
    if (n !== null && Number.isInteger(n) && n >= 1 && n <= 999) aoMudar({ frequencia: { cada: n, unidade: u } });
    else if (u !== acada.unidade) aoMudar({ frequencia: { cada: acada.cada, unidade: u } });
  }

  return (
    <section className="cartao cartao-lateral tempo-frequencia" aria-labelledby="titulo-tempo-frequencia">
      <h3 id="titulo-tempo-frequencia">Tempo e frequência</h3>
      <p className="lateral-texto">Estimativa de quem executa a atividade.</p>

      <div className="tempo-campo" role="group" aria-labelledby="rotulo-tempo">
        <span className="tempo-rotulo" id="rotulo-tempo">Tempo de execução</span>
        <div className="tempo-linha">
          <input type="text" inputMode="decimal" className="tempo-numero" value={valor} placeholder="Ex.: 30" aria-label="Quanto tempo leva" aria-invalid={tempoInvalido} aria-describedby={tempoInvalido ? 'erro-tempo' : undefined}
            onChange={(e) => mudarTempo(e.target.value, unidade)} onBlur={() => !tempoInvalido && setValorDigitado(null)} />
          <select value={unidade} aria-label="Unidade do tempo" onChange={(e) => mudarTempo(valor, e.target.value as UnidadeDeTempo)}>
            {UNIDADES_DE_TEMPO.map((u) => <option key={u} value={u}>{nomeDaUnidade(u, 2)}</option>)}
          </select>
        </div>
        {tempoInvalido && <p className="tempo-erro" id="erro-tempo" role="alert">Informe um número maior que zero.</p>}
      </div>

      <div className="tempo-campo" role="group" aria-labelledby="rotulo-frequencia">
        <span className="tempo-rotulo" id="rotulo-frequencia">Frequência</span>
        <select value={escolha} aria-label="Com que frequência acontece" onChange={(e) => escolher(e.target.value)}>
          <option value="">Não informada</option>
          {FREQUENCIAS_COMUNS.map((f) => <option key={chave(f)} value={chave(f)}>{f.nome}</option>)}
          <option value="outra">Outra (a cada…)</option>
          <option value="sob_demanda">Sob demanda</option>
        </select>
        {personalizada && (
          <div className="tempo-linha tempo-a-cada">
            <span>A cada</span>
            <input type="text" inputMode="numeric" className="tempo-numero" value={cada} aria-label="A cada quantos" aria-invalid={cadaInvalido} aria-describedby={cadaInvalido ? 'erro-frequencia' : undefined}
              onChange={(e) => mudarCada(e.target.value, acada.unidade)} onBlur={() => !cadaInvalido && setCadaDigitado(null)} />
            <select value={acada.unidade} aria-label="Unidade da frequência" onChange={(e) => mudarCada(cada, e.target.value as UnidadeDeFrequencia)}>
              {UNIDADES_DE_FREQUENCIA.map((u) => <option key={u} value={u}>{nomeDaUnidade(u, 2)}</option>)}
            </select>
          </div>
        )}
        {cadaInvalido && <p className="tempo-erro" id="erro-frequencia" role="alert">Informe um número inteiro, de 1 a 999.</p>}
      </div>
    </section>
  );
}
