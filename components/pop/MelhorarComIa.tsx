'use client';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import { IconeIa } from '@/components/IconeIa';
import { MASCARA, contemAlgum, ocultarDados, tiposDoAviso } from '@/lib/pop/dados-de-acesso';
import { normalizarHtml } from '@/lib/pop/texto-rico';
import { melhorarTextoComIa, type PedidoMelhoria, type SugestaoIa } from '@/lib/pops';

// Botão de IA ao lado do texto (passo ou objetivo do POP, descrição do processo): pede a revisão,
// mostra o antes e a sugestão lado a lado e só troca o texto se a pessoa escolher "Usar sugestão"
// (decisão 30). A exceção são login, senha e outros dados de acesso (decisão 270): assim que a Maia os acha,
// o servidor já grava a troca por asteriscos no POP, a tela troca no texto aberto (mesmo com a janela fechada)
// e a janela só avisa.

type Estado = { fase: 'carregando' } | { fase: 'pronto'; sugestao: SugestaoIa } | { fase: 'erro'; mensagem: string };

export function MelhorarComIa({ pedido, aoAplicar, vazio, variante = 'icone', rotulo }: {
  /** Monta o pedido na hora do clique (com o texto atual). */
  pedido: () => PedidoMelhoria;
  aoAplicar: (texto: string) => void;
  vazio: boolean;
  variante?: 'icone' | 'botao';
  rotulo: string;
}) {
  const [aberto, setAberto] = useState<{ original: string; campo: PedidoMelhoria['campo'] } | null>(null);
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  // Cada pedido ganha um número: resposta que chega depois de fechar ou de "Gerar outra" é ignorada.
  const vez = useRef(0);
  // A resposta chega depois: a troca dos dados de acesso usa o texto e a função da tela como estão nessa hora.
  const atuais = useRef({ pedido, aoAplicar });
  atuais.current = { pedido, aoAplicar };

  async function pedir(p = pedido()) {
    const minha = ++vez.current;
    setEstado({ fase: 'carregando' });
    let novo: Estado;
    try {
      novo = { fase: 'pronto', sugestao: await melhorarTextoComIa(p) };
    } catch (e) {
      novo = { fase: 'erro', mensagem: e instanceof Error ? e.message : 'A Maia não respondeu agora. Tente de novo.' };
    }
    // Dados de acesso (decisão 270): troca no texto aberto, mesmo que a janela tenha sido fechada ou outra
    // sugestão pedida. Usa o texto de agora, não o do pedido: o que a pessoa escreveu enquanto isso fica.
    const trechos = novo.fase === 'pronto' ? (novo.sugestao.acessos ?? []).map((a) => a.trecho) : [];
    if (trechos.length) {
      const agora = atuais.current.pedido().texto;
      if (contemAlgum(agora, trechos)) atuais.current.aoAplicar(ocultarDados(agora, trechos));
    }
    if (minha !== vez.current) return;
    if (trechos.length) setAberto((a) => a && { ...a, original: ocultarDados(a.original, trechos) });
    setEstado(novo);
  }

  function abrir() {
    const p = pedido();
    setAberto({ original: p.texto, campo: p.campo });
    void pedir(p);
  }

  function fechar() {
    vez.current++;
    setAberto(null);
  }

  // Esc fecha (mesmo enquanto a IA revisa); os atalhos da tela por baixo não recebem a tecla.
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      vez.current++;
      setAberto(null);
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [aberto]);

  // "O que mudou" explica a sugestão; "Para conferir" pede uma conferência na tela (decisão 292). Sem mudança no texto,
  // o que vem em "mudancas" são só os avisos da Maia, que também são para conferir.
  const sugestao = estado.fase === 'pronto' ? estado.sugestao : null;
  const mudou = sugestao && !sugestao.igual ? sugestao.mudancas : [];
  const conferir = sugestao ? [...(sugestao.conferir ?? []), ...(sugestao.igual ? sugestao.mudancas : [])] : [];
  const titulo = vazio ? 'Escreva o texto para a Maia revisar' : `Melhorar com a Maia: ${rotulo}`;
  return (
    <>
      <button type="button" className={variante === 'icone' ? 'btn btn-ghost btn-icon btn-ia btn-ia-grad' : 'btn btn-ghost btn-ia btn-ia-grad'} onClick={abrir} disabled={vazio}
        title={titulo} aria-label={titulo}>
        <IconeIa tipo="texto" tamanho={variante === 'icone' ? 20 : 18} />{variante === 'botao' && 'Melhorar com a Maia'}
      </button>

      {aberto && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="ia-titulo" onClick={() => estado.fase !== 'carregando' && fechar()}>
          <div className="dialog dialog-lg dialogo-ia" onClick={(e) => e.stopPropagation()}>
            <div className="ia-cabecalho">
              <span className="ia-selo"><IconeIa tipo="texto" tamanho={20} /></span>
              <div>
                <h2 id="ia-titulo">Sugestão da Maia · {rotulo}</h2>
                <p className="notice">Corrige e deixa o texto mais claro, sem inventar informação. Confira antes de usar.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={fechar} title="Fechar (Esc)" aria-label="Fechar">
                <Icone nome="fechar" tamanho={20} />
              </button>
            </div>

            {estado.fase === 'carregando' && <p className="form-etapa"><span className="spinner" />Revisando o texto…</p>}

            {estado.fase === 'erro' && (
              <>
                <p className="form-erro" role="alert">{estado.mensagem}</p>
                <div className="dialog-actions">
                  <button type="button" className="btn" onClick={fechar}>Fechar</button>
                  <button type="button" className="btn btn-primary" onClick={() => void pedir()}>Tentar de novo</button>
                </div>
              </>
            )}

            {estado.fase === 'pronto' && (
              <>
                {!!estado.sugestao.acessos?.length && (
                  <div className="aviso aviso-acesso" role="alert">
                    <Icone nome="cadeado" tamanho={20} />
                    <span>
                      <strong>A Maia identificou dados de acesso neste {aberto.campo === 'passo' ? 'passo' : 'texto'} ({tiposDoAviso(estado.sugestao.acessos)}) e
                      realizou automaticamente a substituição por {MASCARA}, garantindo a proteção dos dados.</strong>{' '}
                      O POP circula pela empresa e não deve levar dados de acesso a sistemas.
                    </span>
                  </div>
                )}
                {estado.sugestao.igual ? (
                  <p className="aviso">{conferir.length > 0 ? 'A Maia não sugeriu mudanças no texto.' : 'O texto já está bom: a Maia não sugeriu mudanças.'}</p>
                ) : (
                  <div className="ia-comparacao">
                    <div>
                      <span className="ia-rotulo">Antes</span>
                      {/* HTML passado pelo filtro do editor: só as tags e cores permitidas */}
                      <div className="ia-texto" dangerouslySetInnerHTML={{ __html: normalizarHtml(aberto.original) }} />
                    </div>
                    <div>
                      <span className="ia-rotulo ia-rotulo-novo">Sugestão</span>
                      <div className="ia-texto ia-texto-novo" dangerouslySetInnerHTML={{ __html: normalizarHtml(estado.sugestao.texto) }} />
                    </div>
                  </div>
                )}
                {mudou.length > 0 && (
                  <div className="ia-mudancas">
                    <span className="ia-rotulo">O que mudou</span>
                    <ul>{mudou.map((m, i) => <li key={i}>{m}</li>)}</ul>
                  </div>
                )}
                {conferir.length > 0 && (
                  <div className="ia-mudancas">
                    <span className="ia-rotulo">Para conferir</span>
                    <ul>{conferir.map((m, i) => <li key={i}>{m}</li>)}</ul>
                  </div>
                )}
                <div className="dialog-actions ia-acoes">
                  <span className="notice">{estado.sugestao.modelo}</span>
                  <button type="button" className="btn btn-ghost" onClick={() => void pedir()}>Gerar outra</button>
                  <button type="button" className="btn" onClick={fechar}>{estado.sugestao.igual ? 'Fechar' : 'Manter o meu'}</button>
                  {!estado.sugestao.igual && (
                    <button type="button" className="btn btn-primary" autoFocus onClick={() => { aoAplicar(estado.sugestao.texto); fechar(); }}>
                      <Icone nome="check" tamanho={16} />Usar sugestão
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
