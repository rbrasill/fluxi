import 'server-only';
import { cookies } from 'next/headers';
import { COOKIE_SESSAO, DURACAO_SESSAO_S } from '@/lib/auth/sessao';
import { acessoDe, acessosAtivos, type Acesso, type Exigencia, type Recurso } from './acesso';
import { ErroApi } from './http';
import { emProducao, pessoaDaSessao, segredo, type Pessoa } from './login';

// A sessão nas rotas: o porteiro (proxy.ts) já barra quem não tem cookie válido, mas toda rota que lê ou
// grava dado confere de novo, agora com o banco (a pessoa ainda existe? a sessão não foi revogada?).

/**
 * A pessoa logada. Sem INC_AUTH_SECRET: em produção, 503 (o app nunca abre sozinho); em desenvolvimento,
 * null (modo aberto, só para `npm run dev`).
 */
export async function pessoaLogada(): Promise<Pessoa | null> {
  if (!segredo()) {
    if (emProducao()) throw new ErroApi(503, 'O login ainda não está configurado (falta INC_AUTH_SECRET).');
    return null;
  }
  const p = await pessoaDaSessao((await cookies()).get(COOKIE_SESSAO)?.value);
  if (!p) throw new ErroApi(401, 'Faça login para continuar.', 'sessao');
  return p;
}

export async function exigirAdmin(): Promise<Pessoa | null> {
  const p = await pessoaLogada();
  if (p && p.nivel !== 'admin') throw new ErroApi(403, 'Só administradores podem fazer isso.');
  return p;
}

/** Gestor ou administrador (convidar para entrevistas, por exemplo). */
export async function exigirGestor(): Promise<Pessoa | null> {
  const p = await pessoaLogada();
  // Com o controle por papéis ligado (decisão 178), o porteiro já conferiu a capacidade no recurso da rota.
  if (p && p.nivel === 'comum' && !(await acessosAtivos())) throw new ErroApi(403, 'Só gestores e administradores podem fazer isso.');
  return p;
}

/** O acesso da pessoa logada (decisão 178): o que ela vê e pode fazer em cada organização, área e processo. */
export async function meuAcesso(): Promise<Acesso> {
  return acessoDe(await pessoaLogada());
}

/** Exige a capacidade num recurso que veio no corpo do pedido (o porteiro só confere o recurso do endereço). */
export async function exigirEm(recurso: Recurso, id: string | null | undefined, exigencia: Exigencia) {
  await (await meuAcesso()).exigir(recurso, id, exigencia);
}

/**
 * A pessoa logada, com o nível que ela tem para as conversas com a Maia daquele recurso: quem pode gerenciar as
 * conversas do processo entra como gestor. As regras antigas das entrevistas (quem vê as arquivadas, quem corrige
 * etapas) seguem valendo sobre esse nível.
 */
export async function pessoaEm(recurso: Recurso, id: string): Promise<Pessoa | null> {
  const p = await pessoaLogada();
  if (!p || p.nivel === 'admin' || !(await acessosAtivos())) return p;
  const gerencia = await (await acessoDe(p)).permite(recurso, id, 'entrevistas');
  return { ...p, nivel: gerencia ? 'gestor' : 'comum' };
}

const atributos = () => ({ httpOnly: true, secure: emProducao(), sameSite: 'lax' as const, path: '/' });

export async function gravarCookieDeSessao(token: string) {
  (await cookies()).set(COOKIE_SESSAO, token, { ...atributos(), maxAge: DURACAO_SESSAO_S });
}

export async function apagarCookieDeSessao() {
  (await cookies()).set(COOKIE_SESSAO, '', { ...atributos(), maxAge: 0 });
}

export async function tokenDoCookie() {
  return (await cookies()).get(COOKIE_SESSAO)?.value;
}

/**
 * A pessoa logada, para as regras de negócio (decisão 180): `papel_nas_regras` diz se o papel dela no processo
 * permite propor e confirmar regras. Se há alguém escolhido para confirmar, só essa pessoa confirma (regras.ts).
 */
export async function pessoaNasRegras(recurso: 'processo' | 'regra', id: string): Promise<(Pessoa & { papel_nas_regras?: boolean; gere_regras?: boolean; ve_pop?: (popId: string) => boolean }) | null> {
  const p = await pessoaLogada();
  if (!p || p.nivel === 'admin') return p;
  const a = await acessoDe(p);
  if (!a.ativo) return p;
  // `gere_regras`: gerencia os acessos do processo, e por isso vê todas as regras e mexe no cadeado delas (decisão 190).
  const [papel_nas_regras, gere_regras] = await Promise.all([a.permite(recurso, id, 'confirmar'), a.permite(recurso, id, 'acessos')]);
  return { ...p, papel_nas_regras, gere_regras, ve_pop: (popId: string) => a.visivel('pop', popId) };
}

/** A pessoa logada, para a validação do POP (decisão 180): se o papel dela no POP permite validar. */
export async function euNoPop(popId: string): Promise<{ id: string; valida_pelo_papel: boolean; edita: boolean; gerencia: boolean } | null> {
  const a = await meuAcesso();
  // `gerencia`: Administrador ou Gestor do POP (a capacidade de escolher responsáveis), para comentar os passos (decisão 211).
  return a.pessoa && { id: a.pessoa.id, valida_pelo_papel: a.ativo && a.pode('pop', popId, 'validar'), edita: a.pode('pop', popId, 'editar'), gerencia: a.pode('pop', popId, 'atribuir') };
}
