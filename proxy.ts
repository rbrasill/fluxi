import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_SESSAO, lerSessao } from '@/lib/auth/sessao';
import { naBibliotecaEmVezDe } from '@/lib/biblioteca/enderecos';
import { acessoDe, acessosAtivos } from '@/lib/server/acesso';
import { usaOIncflow } from '@/lib/server/entrada';
import { guardar } from '@/lib/server/guarda';
import { ErroApi } from '@/lib/server/http';
import { pessoaDaSessao } from '@/lib/server/login';

// O porteiro do login (decisão 50), roda antes de toda página e rota de API. É a primeira camada: confere
// só a assinatura e a validade do cookie; as rotas conferem de novo com o banco (pessoa ainda cadastrada,
// sessão não revogada). Sem INC_AUTH_SECRET, em produção tudo responde 503: o app nunca abre sozinho.

// Abertos sem login: a tela de login e suas rotas, as páginas públicas de POP, fluxograma e processo, e as rotinas
// agendadas da Vercel (decisão 268), que conferem o próprio segredo (CRON_SECRET).
const PUBLICAS = [/^\/login\/?$/, /^\/api\/auth\//, /^\/p\//, /^\/f\//, /^\/pr\//, /^\/api\/publico\//, /^\/api\/rotinas\//];
// Arquivos estáticos da pasta public, por extensão conhecida (fora de /api: "/api/x/qualquer.svg" não passa).
const ESTATICO = /^\/(?!api\/)[^?]*\.(svg|png|jpg|jpeg|webp|gif|ico|woff2|txt|xml|webmanifest|mp3)$/i;
const ESCRITA = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Endereço aberto no navegador (digitado, favorito, link, volta do login), e não um pedido feito pela tela. */
function abreNoNavegador(req: NextRequest) {
  const modo = req.headers.get('sec-fetch-mode');
  return req.method === 'GET' && (modo ? modo === 'navigate' : (req.headers.get('accept') ?? '').includes('text/html'));
}

/**
 * Download aberto direto no navegador (decisão 272): sem login, em vez da mensagem técnica em JSON, a pessoa vai para a
 * tela de login e, depois de entrar, volta para a tela de onde o arquivo se baixa. Pedidos feitos pelo app (fetch)
 * continuam recebendo o 401 em JSON.
 */
const DOWNLOADS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^\/api\/organizacoes\/([0-9a-f-]{36})\/relatorio\/?$/i, (m) => `/app/organizacoes/${m[1]}`],
  [/^\/api\/biblioteca\/processos\/([0-9a-f-]{36})\/pdf\/?$/i, (m) => `/biblioteca/processo/${m[1]}`],
  [/^\/api\/biblioteca\/pops\/([0-9a-f-]{36})\/pdf\/?$/i, (m) => `/biblioteca/pop/${m[1]}`],
];
function paraOLogin(req: NextRequest) {
  if (!abreNoNavegador(req)) return null;
  for (const [rota, tela] of DOWNLOADS) {
    const m = req.nextUrl.pathname.match(rota);
    if (!m) continue;
    const login = new URL('/login', req.url);
    login.searchParams.set('next', tela(m));
    return NextResponse.redirect(login);
  }
  return null;
}

const json = (status: number, erro: string) => NextResponse.json({ erro }, { status, headers: { 'Cache-Control': 'no-store' } });

/** Escrita na API só vinda do próprio site (Origin igual ao host, ou Sec-Fetch-Site same-origin). */
function mesmaOrigem(req: NextRequest) {
  if (req.headers.get('sec-fetch-site') === 'same-origin') return true;
  const origem = req.headers.get('origin');
  if (!origem) return false;
  try {
    return new URL(origem).host === (req.headers.get('x-forwarded-host') || req.headers.get('host'));
  } catch {
    return false;
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const segredo = process.env.INC_AUTH_SECRET || '';
  if (!segredo) {
    if (process.env.NODE_ENV === 'production') return json(503, 'O login ainda não está configurado (falta INC_AUTH_SECRET).');
    return NextResponse.next(); // desenvolvimento sem login: aberto
  }
  const api = pathname.startsWith('/api/');
  if (api && ESCRITA.has(req.method) && !mesmaOrigem(req)) return json(403, 'Pedido de outra origem recusado.');
  if (PUBLICAS.some((r) => r.test(pathname)) || ESTATICO.test(pathname)) return NextResponse.next();
  const token = req.cookies.get(COOKIE_SESSAO)?.value;
  if (await lerSessao(token, segredo)) return (api ? await conferirAcesso(req, pathname, token) : await desviarPagina(req, pathname, token)) ?? NextResponse.next();
  if (api) return paraOLogin(req) ?? json(401, 'Faça login para continuar.');
  return NextResponse.redirect(loginComVolta(req));
}

/** A tela de login que, depois de entrar, volta para o endereço pedido. */
function loginComVolta(req: NextRequest) {
  const login = new URL('/login', req.url);
  login.searchParams.set('next', req.nextUrl.pathname + req.nextUrl.search);
  return login;
}

/**
 * Quem não tem nada no INCFlow e abre uma página dele vai para a Biblioteca, no mesmo documento quando há um (decisões 328
 * e 333), antes de a tela sair do servidor. Só na abertura pelo navegador: a troca de tela dentro do app não passa por aqui,
 * para não custar uma leitura a cada link, e fica com components/DesvioParaABiblioteca.tsx. As páginas não levam dados, que
 * vêm das rotas de API e são conferidos lá: por isso a conferência que falha deixa a página abrir. `null`: segue.
 * Sessão que deixou de valer (nível mudado, saiu, foi removida) vai para o login: a página abriria presa em "Carregando…".
 */
async function desviarPagina(req: NextRequest, caminho: string, token: string | undefined) {
  if (!/^\/app(\/|$)/.test(caminho) || !abreNoNavegador(req)) return null;
  try {
    const pessoa = await pessoaDaSessao(token);
    if (pessoa && await usaOIncflow(pessoa, await acessoDe(pessoa))) return null;
    const desvio = NextResponse.redirect(pessoa ? new URL(naBibliotecaEmVezDe(caminho), req.url) : loginComVolta(req));
    desvio.headers.set('Cache-Control', 'no-store'); // quem ganhar acesso depois não fica preso na resposta de hoje
    return desvio;
  } catch (e) {
    console.error('Não foi possível conferir se a pessoa usa o INCFlow:', e instanceof Error ? e.message : (e as { message?: string })?.message);
    return null;
  }
}

/**
 * Controle de acesso por papéis (decisão 178): toda rota de API passa por aqui antes de rodar. A tabela de regras
 * fica em lib/server/guarda.ts; rota sem regra é recusada. Antes da migração 0039, nada muda (as rotas seguem
 * conferindo os níveis antigos). Devolve a recusa, ou `null` para seguir.
 */
async function conferirAcesso(req: NextRequest, caminho: string, token: string | undefined) {
  try {
    if (!(await acessosAtivos())) return null;
    const pessoa = await pessoaDaSessao(token);
    // Sessão com assinatura válida, mas revogada (saiu, foi removida): também vai para o login.
    if (!pessoa) return paraOLogin(req) ?? json(401, 'Faça login para continuar.');
    await guardar(caminho, req.method, pessoa);
    return null;
  } catch (e) {
    if (e instanceof ErroApi) return json(e.status, e.message);
    console.error(e);
    return json(500, 'Não foi possível conferir o acesso. Tente de novo em instantes.');
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
