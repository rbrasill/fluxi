import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_SESSAO, lerSessao } from '@/lib/auth/sessao';
import { acessosAtivos } from '@/lib/server/acesso';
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
  if (req.method !== 'GET') return null;
  const navegacao = req.headers.get('sec-fetch-mode') === 'navigate' || (!req.headers.get('sec-fetch-mode') && (req.headers.get('accept') ?? '').includes('text/html'));
  if (!navegacao) return null;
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
  const { pathname, search } = req.nextUrl;
  const segredo = process.env.INC_AUTH_SECRET || '';
  if (!segredo) {
    if (process.env.NODE_ENV === 'production') return json(503, 'O login ainda não está configurado (falta INC_AUTH_SECRET).');
    return NextResponse.next(); // desenvolvimento sem login: aberto
  }
  const api = pathname.startsWith('/api/');
  if (api && ESCRITA.has(req.method) && !mesmaOrigem(req)) return json(403, 'Pedido de outra origem recusado.');
  if (PUBLICAS.some((r) => r.test(pathname)) || ESTATICO.test(pathname)) return NextResponse.next();
  const token = req.cookies.get(COOKIE_SESSAO)?.value;
  if (await lerSessao(token, segredo)) return api ? (await conferirAcesso(req, pathname, token)) ?? NextResponse.next() : NextResponse.next();
  if (api) return paraOLogin(req) ?? json(401, 'Faça login para continuar.');
  const login = new URL('/login', req.url);
  login.searchParams.set('next', pathname + search);
  return NextResponse.redirect(login);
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
