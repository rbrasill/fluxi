'use client';
import { useState } from 'react';
import { Icone } from '@/components/Icone';
import { baixarPdf } from '@/lib/biblioteca/cliente';
import { ErroCliente } from '@/lib/fluxogramas';

// "Baixar em PDF" sem sair da página: um POP com muitas imagens leva alguns segundos, e um link simples trocaria a página
// pelo erro do servidor quando algo falhasse. O botão continua clicável para o leitor de tela enquanto gera, sem fazer nada.

export function BotaoDoPdf({ url }: { url: string }) {
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');

  async function baixar() {
    if (gerando) return;
    setGerando(true);
    setErro('');
    try {
      const { arquivo, nome } = await baixarPdf(url);
      const endereco = URL.createObjectURL(arquivo);
      const a = document.createElement('a');
      a.href = endereco;
      a.download = nome;
      document.body.appendChild(a); // fora da página, alguns navegadores ignoram o clique
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(endereco), 60_000); // o navegador ainda pode estar gravando
    } catch (e) {
      const status = e instanceof ErroCliente ? e.status : 0;
      // Com a sessão vencida, a página já está a caminho do login.
      if (status !== 401) setErro(status === 404 ? 'Este documento não está mais disponível.' : 'Não foi possível gerar o PDF. Tente de novo.');
    } finally { setGerando(false); }
  }

  return (
    <>
      <button type="button" className="btn" aria-disabled={gerando} onClick={() => void baixar()}>
        <Icone nome="baixar" tamanho={20} /><span aria-live="polite">{gerando ? 'Gerando PDF…' : 'Baixar em PDF'}</span>
      </button>
      {erro && <p className="falhou" role="alert">{erro}</p>}
    </>
  );
}
