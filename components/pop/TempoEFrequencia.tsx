'use client';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';
import { FREQUENCIAS_COMUNS, UNIDADES_DE_FREQUENCIA, avisoDoLimite, dentroDosLimites, frequenciaComum, nomeDaUnidade, textoDaFrequencia, textoDoTempo, type Frequencia, type Tempo, type UnidadeDeFrequencia } from '@/lib/pop/tempo';

// Tempo e frequência do POP (decisão 212), num cartão abaixo da Identificação (decisão 298): quanto tempo a atividade
// leva e de quanto em quanto tempo ela acontece, na percepção de quem executa. Quem edita o POP informa; quem só vê,
// lê. Os dois são obrigatórios para publicar (decisão 232): `faltaTempo` e `faltaFrequencia` mostram o aviso embaixo
// de cada um.

const numero = (texto: string) => { const n = Number(texto.replace(',', '.')); return texto.trim() && Number.isFinite(n) ? n : null; };
const chave = (f: { cada: number; unidade: UnidadeDeFrequencia }) => `${f.unidade}:${f.cada}`;
const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const CAMPOS = ['dias', 'horas', 'minutos'] as const;
type Partes = { dias: number; horas: number; minutos: number };

/** Quem só vê o POP: os valores, sem os campos. Sem nada informado, o cartão não aparece. */
export function TempoEFrequenciaLeitura({ tempo, frequencia }: { tempo: Tempo | undefined; frequencia: Frequencia | undefined }) {
  if (!tempo && !frequencia) return null;
  return (
    <section className="cartao pop-sec" id="pos-tempo" aria-labelledby="titulo-tempo-frequencia">
      <h2 id="titulo-tempo-frequencia">Tempo e frequência</h2>
      <div className="pop-identificacao">
        <div className="campo-fixo"><span className="campo-fixo-rotulo">Tempo de execução</span><span className="campo-fixo-valor">{textoDoTempo(tempo) || 'Não informado'}</span></div>
        <div className="campo-fixo"><span className="campo-fixo-rotulo">Frequência</span><span className="campo-fixo-valor">{textoDaFrequencia(frequencia) || 'Não informada'}</span></div>
      </div>
    </section>
  );
}

export function TempoEFrequencia({ tempo, frequencia, faltaTempo = false, faltaFrequencia = false, aoMudar, aoInvalidar }: {
  tempo: Tempo | undefined;
  frequencia: Frequencia | undefined;
  /** Tentou publicar sem o tempo ou sem a frequência. */
  faltaTempo?: boolean;
  faltaFrequencia?: boolean;
  /** `undefined` tira a informação do POP. */
  aoMudar: (novo: { tempo?: Tempo | undefined; frequencia?: Frequencia | undefined }) => void;
  /** O id do campo com valor que não vale (fica na tela, mas não é salvo); nulo quando está tudo certo. */
  aoInvalidar: (campo: string | null) => void;
}) {
  // "Outra": a pessoa escolheu informar "a cada N …", mesmo que o valor coincida com uma das frequências comuns.
  const [outra, setOutra] = useState(false);
  const [cadaDigitado, setCadaDigitado] = useState<string | null>(null);

  // Três números inteiros, cada um com o seu nome: ninguém precisa converter nem usar vírgula (decisão 213). Horas vão
  // até 23 e minutos até 59 (decisão 298): acima disso o valor fica na tela com o aviso e não é salvo.
  const [foraDoLimite, setForaDoLimite] = useState<Partes | null>(null);
  const atual: Partes = foraDoLimite ?? (tempo ? dentroDosLimites(tempo) : { dias: 0, horas: 0, minutos: 0 });
  const avisos = (['horas', 'minutos'] as const).map((campo) => ({ campo, texto: avisoDoLimite(campo, atual[campo]) })).filter((a) => a.texto);
  function mudarTempo(campo: keyof Partes, texto: string) {
    const novo = { ...atual, [campo]: Number(texto.replace(/\D/g, '').slice(0, 3)) || 0 };
    if (avisoDoLimite('horas', novo.horas) || avisoDoLimite('minutos', novo.minutos)) return setForaDoLimite(novo);
    setForaDoLimite(null);
    aoMudar({ tempo: novo.dias + novo.horas + novo.minutos > 0 ? novo : undefined });
  }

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

  const campoInvalido = avisos.length ? `tempo-${avisos[0].campo}` : cadaInvalido || vezesInvalido ? 'frequencia-numero' : null;
  useEffect(() => { aoInvalidar(campoInvalido); }, [campoInvalido]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = avisos.length ? '' : textoDoTempo(tempo), f = cadaInvalido || vezesInvalido ? '' : textoDaFrequencia(frequencia);
  const semTempo = faltaTempo && !tempo && !avisos.length;
  return (
    <section className="cartao pop-sec tempo-frequencia" id="pos-tempo" data-pos="tempo" aria-labelledby="titulo-tempo-frequencia">
      <div className="tempo-topo">
        <div className="sec-cabeca">
          <h2 id="titulo-tempo-frequencia">Tempo e frequência</h2>
          <p>Informe quanto tempo leva e com que frequência acontece.</p>
        </div>
        <span className="tempo-selo">Estimativa</span>
      </div>

      <div className="tempo-corpo">
      <div className="tempo-campo" role="group" aria-labelledby="rotulo-tempo">
        <span className="tempo-rotulo" id="rotulo-tempo"><Icone nome="relogio" tamanho={17} /><span>Tempo de execução <span className="obrigatorio" aria-hidden="true">*</span></span></span>
        <div className="tempo-partes">
          {CAMPOS.map((campo) => {
            const aviso = avisos.some((a) => a.campo === campo);
            return (
              <label key={campo} className="tempo-parte" data-invalido={aviso || semTempo || undefined}>
                <input id={`tempo-${campo}`} aria-required="true" aria-invalid={aviso || semTempo} aria-describedby={aviso ? `erro-tempo-${campo}` : semTempo ? 'erro-tempo' : undefined} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} placeholder="0" value={atual[campo] ? String(atual[campo]) : ''}
                  onChange={(e) => mudarTempo(campo, e.target.value)} onFocus={(e) => e.target.select()} />
                <span>{campo}</span>
              </label>
            );
          })}
        </div>
        {avisos.map((a) => <p key={a.campo} className="tempo-erro" id={`erro-tempo-${a.campo}`} role="alert">{a.texto}</p>)}
        {semTempo && <p className="tempo-erro" id="erro-tempo" role="alert">Informe o tempo de execução para publicar o POP.</p>}
      </div>

      <div className="tempo-campo" role="group" aria-labelledby="rotulo-frequencia">
        <span className="tempo-rotulo" id="rotulo-frequencia"><Icone nome="repetir" tamanho={17} /><span>Frequência <span className="obrigatorio" aria-hidden="true">*</span></span></span>
        <select id="frequencia" value={escolha} aria-label="Com que frequência acontece" aria-required="true" aria-invalid={faltaFrequencia && !frequencia} aria-describedby={faltaFrequencia && !frequencia ? 'erro-frequencia-falta' : undefined} onChange={(e) => escolher(e.target.value)}>
          <option value="">Escolha a frequência…</option>
          {FREQUENCIAS_COMUNS.map((f) => <option key={chave(f)} value={chave(f)}>{f.nome}</option>)}
          <option value="vezes">Vezes por semana, mês…</option>
          <option value="outra">Outra (a cada…)</option>
          <option value="sob_demanda">Sob demanda</option>
        </select>
        {personalizada && (
          <div className="tempo-linha">
            <span>A cada</span>
            <input type="text" inputMode="numeric" id="frequencia-numero" className="tempo-numero" value={cada} aria-label="A cada quantos" aria-invalid={cadaInvalido} aria-describedby={cadaInvalido ? 'erro-frequencia' : undefined}
              onChange={(e) => mudarCada(e.target.value, acada.unidade)} onBlur={() => !cadaInvalido && setCadaDigitado(null)} />
            <select value={acada.unidade} aria-label="Unidade da frequência" onChange={(e) => mudarCada(cada, e.target.value as UnidadeDeFrequencia)}>
              {UNIDADES_DE_FREQUENCIA.map((u) => <option key={u} value={u}>{nomeDaUnidade(u, 2)}</option>)}
            </select>
          </div>
        )}
        {vezes && (
          <div className="tempo-linha">
            <input type="text" inputMode="numeric" id="frequencia-numero" className="tempo-numero" value={vezesDigitado} aria-label="Quantas vezes" aria-invalid={vezesInvalido} aria-describedby={vezesInvalido ? 'erro-frequencia' : undefined}
              onChange={(e) => mudarVezes(e.target.value, qtd.por)} onBlur={() => !vezesInvalido && setCadaDigitado(null)} />
            <span>{qtd.vezes >= 2 ? 'vezes' : 'vez'} por</span>
            <select value={qtd.por} aria-label="Período" onChange={(e) => mudarVezes(vezesDigitado, e.target.value as UnidadeDeFrequencia)}>
              {UNIDADES_DE_FREQUENCIA.map((u) => <option key={u} value={u}>{nomeDaUnidade(u, 1)}</option>)}
            </select>
          </div>
        )}
        {faltaFrequencia && !frequencia && <p className="tempo-erro" id="erro-frequencia-falta" role="alert">Escolha a frequência para publicar o POP.</p>}
        {(vezesInvalido || cadaInvalido) && <p className="tempo-erro" id="erro-frequencia" role="alert">Informe um número inteiro, de 1 a 999.</p>}
      </div>
      </div>

      <div className={`tempo-resumo${t && f ? '' : ' falta'}`} aria-live="polite">
        <Icone nome={t && f ? 'check' : 'info'} tamanho={18} />
        {avisos.length ? <p>Corrija o tempo de execução.</p>
          : t && f ? <p><span><strong>{t}</strong> por execução</span><Icone nome="seta-direita" tamanho={16} /><strong>{minuscula(f)}</strong></p>
          : t ? <p><span><strong>{t}</strong> por execução.</span> Falta informar a frequência.</p>
          : f ? <p><strong>{f}.</strong> Falta informar o tempo.</p>
          : <p>Falta informar o tempo e a frequência.</p>}
      </div>
    </section>
  );
}
