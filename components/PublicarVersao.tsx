'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icone } from '@/components/Icone';
import { lerVersao, MAX_O_QUE_MUDOU, MIN_O_QUE_MUDOU, proximaVersao, textoDaVersao, TIPOS_POR_DOCUMENTO, type DocumentoVersionado, type PedidoDePublicacao, type TipoDeAlteracao } from '@/lib/versao';

// Janela de publicar o POP ou o processo (decisões 138, 139 e 195). Na primeira publicação só confirma: sai a versão
// 1.0.0. Nas seguintes, a pessoa diz que tipo de alteração fez (o que define o número da versão) e escreve o que
// mudou, com tamanho mínimo. O topo e o rodapé ficam fixos; só o meio rola.

const TEXTOS: Record<DocumentoVersionado, { o: string; titulo: string; exemplo: string; onde: string }> = {
  pop: { o: 'o POP', titulo: 'Publicar o POP', exemplo: 'Ex.: Incluí o passo de conferir o telefone do cliente.', onde: 'O resumo ficará no histórico de versões, no PDF e na página pública.' },
  processo: { o: 'o processo', titulo: 'Publicar o processo', exemplo: 'Ex.: Incluí a aprovação da diretoria antes da admissão.', onde: 'O resumo ficará no histórico de versões.' },
};

export function PublicarVersao({ documento, atual, publicando, aoPublicar, aoFechar }: {
  documento: DocumentoVersionado;
  /** A versão publicada hoje ("1.2.0"); nula: nunca foi publicado. */
  atual: string | null;
  publicando: boolean;
  aoPublicar: (pedido: PedidoDePublicacao) => void;
  aoFechar: () => void;
}) {
  const numero = lerVersao(atual);
  const txt = TEXTOS[documento];
  const [tipo, setTipo] = useState<TipoDeAlteracao | null>(null);
  const [texto, setTexto] = useState('');
  const campo = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !publicando) aoFechar(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [aoFechar, publicando]);

  const topo = (titulo: string, subtitulo: string) => (
    <div className="versao-topo">
      <div className="versao-topo-texto">
        <h2 id="versao-titulo">{titulo}</h2>
        <p>{subtitulo}</p>
        {atual && numero && <p className="versao-atual">Versão atual <b className="mono">{atual}</b></p>}
      </div>
      <button type="button" className="btn btn-ghost btn-icon dialog-fechar" onClick={aoFechar} disabled={publicando} title="Fechar" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
    </div>
  );
  const rodape = (de: string | null, para: string | null, botao: ReactNode) => (
    <div className="versao-rodape">
      <div className="versao-nova" role="status">
        <small>Nova versão</small>
        <span className="mono">{de && <>{de} <span aria-label="para">→</span> </>}<b>{para ?? '—'}</b></span>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={aoFechar} disabled={publicando}>Cancelar</button>
        {botao}
      </div>
    </div>
  );

  if (!numero) {
    return (
      <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="versao-titulo" onClick={() => !publicando && aoFechar()}>
        <div className="dialog versao-dialogo" onClick={(e) => e.stopPropagation()}>
          {topo(txt.titulo, `Esta é a primeira publicação. Nas próximas, você informa o que mudou.`)}
          {rodape(null, '1.0.0', (
            <button type="button" className="btn btn-primary" onClick={() => aoPublicar({})} disabled={publicando} autoFocus><Icone nome="check" tamanho={16} />{publicando ? 'Publicando…' : 'Publicar versão'}</button>
          ))}
        </div>
      </div>
    );
  }

  const limpo = texto.replace(/\s+/g, ' ').trim();
  const pronto = !!tipo && limpo.length >= MIN_O_QUE_MUDOU;
  const nova = tipo ? textoDaVersao(proximaVersao(numero, tipo)) : null;
  const opcoes = TIPOS_POR_DOCUMENTO[documento];
  const aviso = opcoes.find((t) => t.id === tipo)?.aviso;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="versao-titulo" onClick={() => !publicando && aoFechar()}>
      <div className="dialog dialog-lg versao-dialogo" onClick={(e) => e.stopPropagation()}>
        {topo('Publicar nova versão', 'Informe o que mudou antes de publicar.')}
        <div className="versao-miolo">
          <fieldset className="versao-pergunta">
            <legend id="versao-tipo-pergunta">1. Que tipo de alteração você fez?</legend>
            <div className="versao-tipos" role="radiogroup" aria-labelledby="versao-tipo-pergunta">
              {opcoes.map((t) => (
                <button key={t.id} type="button" className="versao-tipo" role="radio" aria-checked={tipo === t.id} disabled={publicando}
                  onClick={() => setTipo(t.id)}>
                  <span className="versao-radio" aria-hidden="true" />
                  <span className="versao-tipo-texto">
                    <strong>{t.nome}</strong>
                    <span>{t.resumo}</span>
                    <small>{t.exemplo}</small>
                  </span>
                </button>
              ))}
            </div>
            {aviso && <p className="versao-alerta" role="note"><Icone nome="info" tamanho={18} />{aviso}</p>}
          </fieldset>
          <div className="versao-pergunta">
            <label htmlFor="versao-o-que-mudou" className="versao-pergunta-titulo">2. O que mudou?</label>
            <textarea id="versao-o-que-mudou" ref={campo} rows={4} maxLength={MAX_O_QUE_MUDOU} value={texto} onChange={(e) => setTexto(e.target.value)} disabled={publicando}
              placeholder={txt.exemplo} aria-describedby="versao-dica" />
            <small className="versao-dica" id="versao-dica">
              <span>Use pelo menos {MIN_O_QUE_MUDOU} caracteres. {txt.onde}</span>
              <span className="versao-conta" aria-label={`${limpo.length} de ${MAX_O_QUE_MUDOU} caracteres`}>{limpo.length}/{MAX_O_QUE_MUDOU}</span>
            </small>
          </div>
        </div>
        {rodape(atual, nova, (
          <button type="button" className="btn btn-primary" onClick={() => tipo && aoPublicar({ tipo, o_que_mudou: limpo })} disabled={publicando || !pronto}
            title={pronto ? undefined : !tipo ? 'Escolha o tipo de alteração' : `Escreva o que mudou, com pelo menos ${MIN_O_QUE_MUDOU} caracteres`}>
            <Icone nome="check" tamanho={16} />{publicando ? 'Publicando…' : 'Publicar versão'}
          </button>
        ))}
      </div>
    </div>
  );
}
