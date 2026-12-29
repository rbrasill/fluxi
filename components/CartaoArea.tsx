import Link from 'next/link';
import { IconeDaArea } from '@/components/IconeDaArea';
import type { IconeDoProcesso } from '@/lib/icones';
import { corDoAvatar } from '@/lib/iniciais';

// Cartão da área (decisão 88): cartão simples, sem forma de pasta (a pasta é só dos processos).
// Usado na lista de Áreas e na página da organização.
export function CartaoArea({ id, nome, icone, totalProcessos }: { id: string; nome: string; icone?: IconeDoProcesso | null; totalProcessos: number }) {
  return (
    <Link href={`/app/areas/${id}`} className="cartao-area" title={nome}>
      <span className={`cartao-area-icone avatar-${corDoAvatar(id)}`} aria-hidden="true"><IconeDaArea icone={icone} tamanho={20} /></span>
      <strong>{nome}</strong>
      <span className="cartao-area-conta">{totalProcessos} {totalProcessos === 1 ? 'processo' : 'processos'}</span>
    </Link>
  );
}
