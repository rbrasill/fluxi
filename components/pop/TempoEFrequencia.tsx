'use client';
import { useState } from 'react';
import { FREQUENCIAS_COMUNS, UNIDADES_DE_FREQUENCIA, frequenciaComum, nomeDaUnidade, textoDaFrequencia, textoDoTempo, type Frequencia, type Tempo, type UnidadeDeFrequencia } from '@/lib/pop/tempo';

// Tempo e frequência do POP (decisão 212), na coluna lateral: quanto tempo a atividade leva e de quanto em quanto
// tempo ela acontece, na percepção de quem executa. Quem edita o POP informa; quem só vê, lê. Os dois são
// obrigatórios para publicar (decisão 232): `faltaTempo` e `faltaFrequencia` mostram o aviso embaixo de cada um.

const numero = (texto: string) => { const n = Number(texto.replace(',', '.')); return texto.trim() && Number.isFinite(n) ? n : null; };
const chave = (f: { cada: number; unidade: UnidadeDeFrequencia }) => `${f.unidade}:${f.cada}`;

export function TempoEFrequencia({ tempo, frequencia, bloqueado, faltaTempo = false, faltaFrequencia = false, aoMudar }: {
  tempo: Tempo | undefined;
  frequencia: Frequencia | undefined;
  /** Quem só vê o POP: mostra os valores, sem os campos. */
  bloqueado: boolean;
  /** Tentou publicar sem o tempo ou sem a frequência. */
  faltaTempo?: boolean;
  faltaFrequencia?: boolean;
  /** `undefined` tira a informação do POP. */
  aoMudar: (novo: { tempo?: Tempo | undefined; frequencia?: Frequencia | undefined }) => void;
}) {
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

  // Três números inteiros, cada um com o seu nome: ninguém precisa converter nem usar vírgula (decisão 213).
  const atual = tempo ?? { dias: 0, horas: 0, minutos: 0 };
  function mudarTempo(campo: 'dias' | 'horas' | 'minutos', texto: string) {
    const n = Math.min(999, Number(texto.replace(/\D/g, '').slice(0, 3)) || 0);
    let novo = { ...atual, [campo]: n };
    // 90 minutos viram 1 hora e 30 minutos.
    if (novo.minutos > 59) novo = { ...novo, horas: Math.min(999, novo.horas + Math.floor(novo.minutos / 60)), minutos: novo.minutos % 60 };
    aoMudar({ tempo: novo.dias + novo.horas + novo.minutos > 0 ? novo : undefined });
  }
  const CAMPOS = [['dias', 'Dias'], ['horas', 'Horas'], ['minutos', 'Minutos']] as const;

  const comum = frequenciaComum(frequencia);
  const sobDemanda = !!frequencia && 'sob_demanda' in frequencia;
  const vezes = !!frequencia && 'vezes' in frequencia;
  const personalizada = !!frequencia && 'cada' in frequencia && (outra || !comum);
  const escolha = !frequencia ? '' : sobDemanda ? 'sob_demanda' : vezes ? 'vezes' : personalizada ? 'outra' : chave(comum!);
  const qtd = frequencia && 'vezes' in frequencia ? frequencia : { vezes: 2, por: 'semana' as UnidadeDeFrequencia };
  const vezesDigitado = cadaDigitado ?? String(qtd.vezes);
  const vezesInvalido = vezes && !(Number.isInteger(numero(vezesDigitado)) && numero(vezesDigitado)! >= 1 && numero(vezesDigitado)! <= 999);
  const acada = frequencia && 'cada' in frequencia ? frequencia : { cada: 2, unidade: 'dia' as UnidadeDeFrequencia };
  const cada = cadaDigitado ?? String(acada.cada);
  const cadaInvalido = personalizada && !(Number.isInteger(numero(cada)) && numero(cada)! >= 1 && numero(cada)! <= 999);
  function escolher(v: string) {
    setCadaDigitado(null);
    setOutra(v === 'outra');
    if (v === 'vezes') return aoMudar({ frequencia: { vezes: qtd.vezes, por: qtd.por } });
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

  function mudarVezes(texto: string, u: UnidadeDeFrequencia) {
    setCadaDigitado(texto);
    const n = numero(texto);
    if (n !== null && Number.isInteger(n) && n >= 1 && n <= 999) aoMudar({ frequencia: { vezes: n, por: u } });
    else if (u !== qtd.por) aoMudar({ frequencia: { vezes: qtd.vezes, por: u } });
  }

  return (
    <section className="cartao cartao-lateral tempo-frequencia" aria-labelledby="titulo-tempo-frequencia">
      <h3 id="titulo-tempo-frequencia">Tempo e frequência</h3>
      <p className="lateral-texto">Estimativa de quem executa a atividade. Os campos com <span className="obrigatorio">*</span> são obrigatórios para publicar.</p>

      <div className="tempo-campo" role="group" aria-labelledby="rotulo-tempo">
        <span className="tempo-rotulo" id="rotulo-tempo">Tempo de execução <span className="obrigatorio" aria-hidden="true">*</span></span>
        <div className="tempo-partes">
 {CAMPOS.map(([campo, nome]) => (
            <label key={campo} className="tempo-parte">
              <input id={`tempo-${campo}`} aria-required="true" aria-invalid={faltaTempo && !tempo} aria-describedby={faltaTempo && !tempo ? 'erro-tempo' : undefined} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} placeholder="0" value={atual[campo] ? String(atual[campo]) : ''}
                onChange={(e) => mudarTempo(campo, e.target.value)} onFocus={(e) => e.target.select()} />
              <span>{nome}</span>
            </label>
          ))}
        </div>
        <p className="tempo-resumo" aria-live="polite">{tempo ? textoDoTempo(tempo) : 'Preencha só o que precisar. Ex.: 1 hora e 50 minutos.'}</p>
        {faltaTempo && !tempo && <p className="tempo-erro" id="erro-tempo" role="alert">Informe o tempo de execução para publicar o POP.</p>}
      </div>

      <div className="tempo-campo" role="group" aria-labelledby="rotulo-frequencia">
        <span className="tempo-rotulo" id="rotulo-frequencia">Frequência <span className="obrigatorio" aria-hidden="true">*</span></span>
        <select id="frequencia" value={escolha} aria-label="Com que frequência acontece" aria-required="true" aria-invalid={faltaFrequencia && !frequencia} aria-describedby={faltaFrequencia && !frequencia ? 'erro-frequencia-falta' : undefined} onChange={(e) => escolher(e.target.value)}>
          <option value="">Escolha a frequência…</option>
          {FREQUENCIAS_COMUNS.map((f) => <option key={chave(f)} value={chave(f)}>{f.nome}</option>)}
          <option value="vezes">Vezes por semana, mês…</option>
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
        {vezes && (
          <div className="tempo-linha tempo-a-cada">
            <input type="text" inputMode="numeric" className="tempo-numero" value={vezesDigitado} aria-label="Quantas vezes" aria-invalid={vezesInvalido} aria-describedby={vezesInvalido ? 'erro-frequencia' : undefined}
              onChange={(e) => mudarVezes(e.target.value, qtd.por)} onBlur={() => !vezesInvalido && setCadaDigitado(null)} />
            <span>{qtd.vezes >= 2 ? 'vezes' : 'vez'} por</span>
            <select value={qtd.por} aria-label="Período" onChange={(e) => mudarVezes(vezesDigitado, e.target.value as UnidadeDeFrequencia)}>
              {UNIDADES_DE_FREQUENCIA.map((u) => <option key={u} value={u}>{nomeDaUnidade(u, 1)}</option>)}
            </select>
          </div>
        )}
        {faltaFrequencia && !frequencia && <p className="tempo-erro" id="erro-frequencia-falta" role="alert">Escolha a frequência para publicar o POP.</p>}
        {vezesInvalido && <p className="tempo-erro" id="erro-frequencia" role="alert">Informe um número inteiro, de 1 a 999.</p>}
        {cadaInvalido && <p className="tempo-erro" id="erro-frequencia" role="alert">Informe um número inteiro, de 1 a 999.</p>}
      </div>
    </section>
  );
}
