import { responderPublico } from '@/lib/server/http';
import { segredo } from '@/lib/server/login';
import { meuAcesso, pessoaLogada } from '@/lib/server/sessao';

/** Quem está logado (nome e nível lidos do cadastro a cada chamada, não do token). */
export const GET = () =>
  responderPublico(async () => {
    if (!segredo() && process.env.NODE_ENV !== 'production') return { enabled: false };
    const p = await pessoaLogada();
    // Com papéis (decisão 178), o nível antigo "gestor" passa a ser: gerencia algo em algum lugar. Serve só para a
    // tela mostrar as ações de gestão; quem decide é o servidor, em cada processo.
    let nivel = p!.nivel;
    const a = await meuAcesso();
    if (a.ativo && nivel !== 'admin') nivel = a.temAlgum('entrevistas', 'atribuir', 'acessos') ? 'gestor' : 'comum';
    return { enabled: true, email: p!.email, personId: p!.id, name: p!.nome, nivel, papeis: a.ativo };
  }, { semCache: true });
