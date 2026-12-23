import { confirmar } from '@/components/Dialogos';
import { ErroCliente } from '@/lib/fluxogramas';
import type { EtapaDoProcesso, EtapasGuardadas } from '@/lib/processo/etapas';
import { salvarEtapas } from '@/lib/processos';

/** Grava as etapas. Se o texto cita o nome de alguém, pergunta antes de manter. Devolve nulo quando a pessoa volta atrás. */
export async function gravarEtapas(id: string, etapas: EtapaDoProcesso[], antes: string | null): Promise<EtapasGuardadas | null> {
  try {
    return await salvarEtapas(id, { etapas, antes });
  } catch (e) {
    if (!(e instanceof ErroCliente) || e.codigo !== 'nome_de_pessoa') throw e;
    if (!(await confirmar({ titulo: 'Há nome de pessoa nas etapas', mensagem: `${e.message} Se não for o nome de alguém, você pode salvar assim.`, acao: 'Salvar assim' }))) return null;
    return salvarEtapas(id, { etapas, antes, com_nomes: true });
  }
}
