import { Icone } from '@/components/Icone';
import { DesenhoDoIcone } from '@/components/IconeDoProcesso';
import type { IconeDoProcesso } from '@/lib/icones';

/** O ícone escolhido para a área (decisão 330) ou, sem ele, o ícone padrão de área. A cor é a do lugar onde aparece. */
export function IconeDaArea({ icone, tamanho = 18 }: { icone?: IconeDoProcesso | null; tamanho?: number }) {
  return icone ? <DesenhoDoIcone nos={icone.nos} tamanho={tamanho} /> : <Icone nome="areas" tamanho={tamanho} />;
}
