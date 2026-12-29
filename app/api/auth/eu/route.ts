import { usaOIncflow } from '@/lib/server/entrada';
import { responderPublico } from '@/lib/server/http';
import { segredo } from '@/lib/server/login';
import { meuAcesso } from '@/lib/server/sessao';

/** Quem está logado (nome e nível lidos do cadastro a cada chamada, não do token). */
export const GET = () =>
  responderPublico(async () => {
    if (!segredo() && process.env.NODE_ENV !== 'production') return { enabled: false };
    // A pessoa vem junto com o acesso: uma leitura só do cadastro.
    const a = await meuAcesso(), p = a.pessoa;
    // Com papéis (decisão 178), o nível antigo "gestor" passa a ser: gerencia algo em algum lugar. Serve só para a
    // tela mostrar as ações de gestão; quem decide é o servidor, em cada processo.
    let nivel = p!.nivel;
    if (a.ativo && nivel !== 'admin') nivel = a.temAlgum('entrevistas', 'atribuir', 'acessos') ? 'gestor' : 'comum';
    // Sem como conferir, `true`: ninguém é desviado por engano, e a rota não cai por causa disso.
    let incflow = true;
    try {
      incflow = await usaOIncflow(p, a);
    } catch (e) {
      console.error('Não foi possível conferir se a pessoa usa o INCFlow:', e instanceof Error ? e.message : (e as { message?: string })?.message);
    }
    return { enabled: true, email: p!.email, personId: p!.id, name: p!.nome, nivel, papeis: a.ativo, incflow };
  }, { semCache: true });
