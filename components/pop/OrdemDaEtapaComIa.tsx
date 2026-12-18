'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icone } from '@/components/Icone';
import { IconeIa } from '@/components/IconeIa';
import { MASCARA, contemAlgum, ocultarDados, tiposDoAviso } from '@/lib/pop/dados-de-acesso';
import { textoPuro } from '@/lib/pop/texto-rico';
import { revisarOrdemComIa, type SugestaoOrdem } from '@/lib/pops';

// "Revisar a ordem" de uma etapa (decisão 237): a IA lê os passos juntos e sugere outra sequência, se a atual
// estiver trocada. Mostra a ordem nova (com o número antigo de cada passo) e só mexe se a pessoa aplicar.
// Cada passo se move inteiro, com o print e os comentários.
// A janela vai para o fim da página (portal): o botão mora na faixa escura da etapa, e a janela herdaria o texto
// branco e os botões claros dela.
// Se a Maia achar login, senha ou outro dado de acesso nos passos (decisão 270), o servidor já grava a troca por
// asteriscos no POP, a tela troca nos passos abertos (mesmo com a janela fechada) e a janela só avisa.

type Passo = { texto: string; imagem_caminho?: string };
type Estado = { fase: 'carregando' } | { fase: 'pronto'; sugestao: SugestaoOrdem } | { fase: 'erro'; mensagem: string };

const resumo = (html: string) => {
  const t = textoPuro(html).replace(/\s+/g, ' ').trim();
  return t.length > 180 ? `${t.slice(0, 180)}…` : t;
};

export function OrdemDaEtapaComIa({ etapa, numeroEtapa, pop, popId, processoId, passos, aoAplicar, aoOcultar }: {
  etapa: string; numeroEtapa: number; pop: string; passos: Passo[];
  /** O POP: para o servidor gravar a troca dos dados de acesso antes de responder (decisão 270). */
  popId?: string;
  /** O processo do POP: só para o painel de custos da Maia. */
  processoId?: string;
  /** Recebe a ordem nova (índices a partir de 0 dos passos atuais). */
  aoAplicar: (ordem: number[]) => void;
  /** Recebe o texto novo de cada passo, na ordem atual, com os dados de acesso trocados por asteriscos (sem perguntar). */
  aoOcultar: (textos: string[]) => void;
}) {
  const [aberto, setAberto] = useState<Passo[] | null>(null); // os passos como estavam ao pedir
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const vez = useRef(0);
  // A resposta chega depois: ela olha os passos e a função da tela como estão nessa hora, não como estavam ao pedir.
  const atuais = useRef({ passos, aoOcultar });
  atuais.current = { passos, aoOcultar };
  const escritos = passos.filter((s) => textoPuro(s.texto).trim()).length;
  const pode = passos.length >= 2 && escritos >= 2;

  async function pedir(base: Passo[]) {
    const minha = ++vez.current;
    setEstado({ fase: 'carregando' });
    let novo: Estado;
    try {
      novo = { fase: 'pronto', sugestao: await revisarOrdemComIa({ processo_id: processoId, pop_id: popId, etapa_indice: numeroEtapa - 1, pop: pop.slice(0, 300), etapa: etapa.slice(0, 300), passos: base.map((s) => ({ texto: s.texto.slice(0, 20_000), print: !!s.imagem_caminho })) }) };
    } catch (e) {
      novo = { fase: 'erro', mensagem: e instanceof Error ? e.message : 'A Maia não respondeu agora. Tente de novo.' };
    }
    // Dados de acesso (decisão 270): troca nos passos abertos, mesmo que a janela tenha sido fechada ou outra
    // sugestão pedida.
    const trechos = novo.fase === 'pronto' ? (novo.sugestao.acessos ?? []).map((a) => a.trecho) : [];
    if (trechos.length) ocultarNosPassos(trechos);
    if (minha !== vez.current) return;
    // A janela mostra os passos já trocados. Se eles mudaram de outro jeito enquanto a Maia lia, "Aplicar nova
    // ordem" percebe e pede de novo.
    if (trechos.length) setAberto(base.map((p) => (contemAlgum(p.texto, trechos) ? { ...p, texto: ocultarDados(p.texto, trechos) } : p)));
    setEstado(novo);
  }

  // Usa os passos de agora, não os do pedido: o que a pessoa escreveu enquanto isso fica. Um valor achado num passo
  // é trocado em qualquer passo da etapa onde apareça inteiro (um passo pode ter mudado de lugar).
  function ocultarNosPassos(trechos: string[]) {
    const { passos: agora, aoOcultar: trocar } = atuais.current;
    if (!agora.some((p) => contemAlgum(p.texto, trechos))) return;
    trocar(agora.map((p) => (contemAlgum(p.texto, trechos) ? ocultarDados(p.texto, trechos) : p.texto)));
  }

  function abrir() {
    setAberto(passos);
    void pedir(passos);
  }
  function fechar() { vez.current++; setAberto(null); }

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); e.preventDefault();
      vez.current++; setAberto(null);
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [aberto]);

  // Se a etapa mudou enquanto a janela estava aberta, a sugestão não vale mais. Compara o conteúdo, não o objeto:
  // ocultar os dados de acesso troca o texto dos passos e a ordem sugerida continua valendo.
  const mudou = () => !aberto || aberto.length !== passos.length
    || aberto.some((p, i) => p.texto !== passos[i].texto || (p.imagem_caminho ?? '') !== (passos[i].imagem_caminho ?? ''));

  function aplicar(s: SugestaoOrdem) {
    if (mudou()) {
      setEstado({ fase: 'erro', mensagem: 'Os passos mudaram enquanto a sugestão era gerada. Peça de novo.' });
      return;
    }
    aoAplicar(s.ordem.map((n) => n - 1));
    fechar();
  }


  const titulo = pode ? `Revisar a ordem dos passos da etapa ${numeroEtapa} com a Maia` : 'Escreva pelo menos dois passos para a Maia revisar a ordem';
  return (
    <>
      <button type="button" className="btn btn-ghost btn-icon btn-ia btn-ia-grad" onClick={abrir} disabled={!pode} title={titulo} aria-label={titulo}>
        <IconeIa tipo="etapa" tamanho={20} />
      </button>

      {aberto && createPortal(
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="ordem-ia-titulo" onClick={() => estado.fase !== 'carregando' && fechar()}>
          <div className="dialog dialog-lg dialogo-ia" onClick={(e) => e.stopPropagation()}>
            <div className="ia-cabecalho">
              <span className="ia-selo"><IconeIa tipo="etapa" tamanho={20} /></span>
              <div>
                <h2 id="ordem-ia-titulo">Ordem dos passos · Etapa {numeroEtapa}{etapa ? `: ${etapa}` : ''}</h2>
                <p className="notice">A Maia confere se os passos estão na ordem em que são feitos. Ela não muda o texto: só sugere mover passos inteiros, com o print e os comentários.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={fechar} title="Fechar (Esc)" aria-label="Fechar">
                <Icone nome="fechar" tamanho={20} />
              </button>
            </div>

            {estado.fase === 'carregando' && <p className="form-etapa"><span className="spinner" />Lendo os {aberto.length} passos…</p>}

            {estado.fase === 'erro' && (
              <>
                <p className="form-erro" role="alert">{estado.mensagem}</p>
                <div className="dialog-actions">
                  <button type="button" className="btn" onClick={fechar}>Fechar</button>
                  <button type="button" className="btn btn-primary" onClick={() => { setAberto(passos); void pedir(passos); }}>Tentar de novo</button>
                </div>
              </>
            )}

            {estado.fase === 'pronto' && (
              <>
                {!!estado.sugestao.acessos?.length && (
                  <div className="aviso aviso-acesso" role="alert">
                    <Icone nome="cadeado" tamanho={20} />
                    <div className="aviso-acesso-texto">
                      <strong>A Maia identificou dados de acesso nesta etapa e realizou automaticamente a substituição por {MASCARA}, garantindo a proteção dos dados.</strong>{' '}
                      O POP circula pela empresa e não deve levar login e senha de sistemas.
                      <ul>
                        {[...new Set(estado.sugestao.acessos.map((a) => a.passo))].sort((a, b) => a - b).map((n) => (
                          <li key={n}>Passo {numeroEtapa}.{n}: {tiposDoAviso(estado.sugestao.acessos!.filter((a) => a.passo === n))}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                {estado.sugestao.igual ? (
                  <p className="aviso">Os passos já estão numa ordem que faz sentido: a Maia não sugeriu mudanças.</p>
                ) : (
                  <>
                    {estado.sugestao.motivos.length > 0 && (
                      <div className="ia-mudancas">
                        <span className="ia-rotulo">Por que mudar</span>
                        <ul>{estado.sugestao.motivos.map((m, i) => <li key={i}>{m}</li>)}</ul>
                      </div>
                    )}
                    <span className="ia-rotulo ia-rotulo-novo">Ordem sugerida</span>
                    <ol className="ia-ordem">
                      {estado.sugestao.ordem.map((n, i) => {
                        const s = aberto[n - 1];
                        const mudou = n !== i + 1;
                        return (
                          <li key={n} className={mudou ? 'mudou' : ''}>
                            <span className="ia-ordem-num">{numeroEtapa}.{i + 1}</span>
                            <span className="ia-ordem-texto">{resumo(s.texto) || <em>Sem texto</em>}</span>
                            <span className="ia-ordem-meta">
                              {s.imagem_caminho && <span title="Tem print"><Icone nome="imagem" tamanho={14} /></span>}
                              {mudou && <span className="ia-ordem-era">era {numeroEtapa}.{n}</span>}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </>
                )}
                <div className="dialog-actions ia-acoes">
                  <span className="notice">{estado.sugestao.modelo}</span>
                  <button type="button" className="btn btn-ghost" onClick={() => void pedir(aberto)}>Gerar outra</button>
                  <button type="button" className="btn" onClick={fechar}>{estado.sugestao.igual ? 'Fechar' : 'Manter como está'}</button>
                  {!estado.sugestao.igual && (
                    <button type="button" className="btn btn-primary" autoFocus onClick={() => aplicar(estado.sugestao)}>
                      <Icone nome="check" tamanho={16} />Aplicar nova ordem
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
