'use client';
import { CartaoComChave, type VersaoNoCartao } from '@/components/CartaoComChave';
import { Icone } from '@/components/Icone';

// Cartão "Página pública" do processo e do POP (decisões 34 e 77): uma chave liga (online) ou desliga (offline) o link
// público, sem mexer na versão publicada. Embaixo, copiar e abrir o link.

export type EstadoPaginaPublica = 'rascunho' | 'online' | 'offline' | 'arquivado';

export function PaginaPublica({ tipo, estado, publicada, url, alterando, copiado, aoAlternar, aoCopiar }: {
  tipo: 'pop' | 'processo';
  estado: EstadoPaginaPublica;
  publicada: VersaoNoCartao | null;
  url: string;
  alterando: boolean;
  copiado: boolean;
  aoAlternar: () => void;
  aoCopiar: () => void;
}) {
  const online = estado === 'online', comLink = online || estado === 'offline', nome = tipo === 'processo' ? 'processo' : 'POP';
  const dica = estado === 'rascunho' ? `Publique o ${nome} para poder colocar a página pública no ar.`
    : estado === 'arquivado' ? `${tipo === 'processo' ? 'Processo' : 'POP'} arquivado: a página pública fica fora do ar.`
    : online ? 'Desligar: a página pública sai do ar' : 'Ligar: a página pública volta ao ar';
  return (
    <CartaoComChave rotulo={`Página pública do ${nome}`} icone="globo" titulo="Página pública" situacao={estado === 'rascunho' ? 'Não publicado' : online ? 'Online' : 'Offline'}
      ligada={online} apagada={!comLink || alterando} nomeDaChave="Página pública online" dica={dica} aviso="Acesso sem login. Link público." publicada={publicada} aoAlternar={aoAlternar}>
      {comLink && (
        <>
          <button type="button" className="btn" onClick={aoCopiar} title="Copia o endereço da página pública">
            <Icone nome={copiado ? 'check' : 'link'} tamanho={16} />{copiado ? 'Link copiado' : 'Copiar link'}
          </button>
          <a className="btn btn-icon" href={url} target="_blank" rel="noopener" aria-label="Abrir a página pública" title="Abrir a página pública numa nova aba">
            <Icone nome="externo" tamanho={16} />
          </a>
        </>
      )}
    </CartaoComChave>
  );
}
