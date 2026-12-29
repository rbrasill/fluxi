import 'server-only';
import { NextResponse } from 'next/server';
import { ErroApi, respostaDeErro } from './http';

const TIPOS = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

/**
 * Resposta de download do arquivo gerado (PDF ou planilha do Excel), com o erro em JSON se falhar.
 * Exige a pessoa logada (decisão 50), menos nas páginas públicas (`publico`).
 */
export async function baixar(tipo: keyof typeof TIPOS, gerar: () => Promise<{ arquivo: Uint8Array | Buffer; nomeArquivo: string }>, opcoes: { publico?: boolean } = {}) {
  if (!opcoes.publico) {
    try { await (await import('./sessao')).pessoaLogada(); } catch (e) { return respostaDeErro(e); }
  }
  try {
    const { arquivo, nomeArquivo } = await gerar();
    return new NextResponse(new Uint8Array(arquivo), {
      headers: {
        'content-type': TIPOS[tipo],
        ...(tipo === 'xlsx' ? { 'cache-control': 'no-store' } : {}), // o relatório é o retrato da hora: nunca vem de cache
        'content-disposition': `attachment; filename="documento.${tipo}"; filename*=UTF-8''${encodeURIComponent(nomeArquivo.replace(/\p{Surrogate}/gu, ''))}`,
      },
    });
  } catch (e) {
    const status = e instanceof ErroApi ? e.status : 500;
    if (status >= 500) console.error(e);
    // Num erro inesperado, a mensagem de dentro (um caminho de arquivo, um erro do banco) fica só no registro do servidor.
    return NextResponse.json({ erro: e instanceof ErroApi ? e.message : `Erro ao gerar o ${tipo.toUpperCase()}` }, { status });
  }
}
