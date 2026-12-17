// Dados de acesso a sistemas escritos no texto do POP (decisão 270): login, senha, PIN, token, chave.
// A Maia aponta os trechos (só o valor, como está escrito) e o app troca por asteriscos na hora, sem perguntar: o
// servidor grava a troca no POP antes de responder, a tela troca no que está aberto, e a janela só avisa.
// A troca é feita aqui, sem IA, trecho por trecho do texto: a formatação e as referências ficam como estão.
// Este arquivo não depende do navegador: o servidor e a tela usam o mesmo.
import { lerTexto, mapearTrechos, paraEditor, paraHtml, textoPuro } from './texto-rico';

export const MASCARA = '*********';

/** O que a Maia encontrou: o tipo (para o aviso) e o valor exato escrito no texto. */
export type DadoDeAcesso = { tipo: string; trecho: string };

const juntarEspacos = (s: string) => s.replace(/\s+/g, ' ').trim();
const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// O valor inteiro, não um pedaço de outra palavra ou número: "4567" não é trocado dentro de "S-45678".
const doValor = (v: string) => new RegExp(`(?<![\\p{L}\\d])${escaparRegex(v)}(?![\\p{L}\\d])`, 'gu');
const tem = (texto: string, v: string) => doValor(v).test(texto);

/**
 * Fica só o que de fato está no texto (a IA às vezes devolve um rótulo ou um valor que não existe), sem
 * repetições e sem os já ocultados. O valor tem de estar inteiro num trecho do texto: um valor partido pela
 * formatação (metade em negrito) não é trocado aqui, e por isso também não entra.
 */
export function dadosNoTexto(html: string, dados: DadoDeAcesso[]): DadoDeAcesso[] {
  const trechos: string[] = [];
  mapearTrechos(lerTexto(paraEditor(html)), (t) => { if (!t.referencia) trechos.push(t.texto); return t; });
  const vistos = new Set<string>();
  return dados
    .map((d) => ({ tipo: juntarEspacos(d.tipo).slice(0, 40) || 'dado de acesso', trecho: d.trecho.trim() }))
    .filter((d) => {
      if (!d.trecho || d.trecho.includes('\n') || /^\*+$/.test(d.trecho) || vistos.has(d.trecho)) return false;
      if (!trechos.some((t) => tem(t, d.trecho))) return false;
      vistos.add(d.trecho);
      return true;
    });
}

/** Troca cada valor por `*********` em todo o texto (os mais longos primeiro, para um valor não estragar outro). */
export function ocultarDados(html: string, trechos: string[]): string {
  const lista = [...new Set(trechos.map((t) => t.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!lista.length) return html;
  const blocos = mapearTrechos(lerTexto(paraEditor(html)), (t) => {
    if (t.referencia) return t;
    let texto = t.texto;
    for (const v of lista) texto = texto.replace(doValor(v), MASCARA);
    return texto === t.texto ? t : { ...t, texto };
  });
  return paraHtml(blocos);
}

/** Todos os valores continuam no texto? (Para conferir se a sugestão da IA não mexeu neles antes de ocultar.) */
export const contemTodos = (html: string, trechos: string[]) => {
  const t = textoPuro(html);
  return trechos.every((v) => tem(t, v.trim()));
};

/** Algum dos valores ainda aparece no texto? (Depois de ocultar, tem de ser não.) */
export const contemAlgum = (html: string, trechos: string[]) => {
  const t = textoPuro(html);
  return trechos.some((v) => v.trim() && tem(t, v.trim()));
};

/** O tipo como aparece no aviso: minúsculo, menos sigla ("senha", "PIN"). */
export const nomeDoTipo = (tipo: string) => (/^[A-Z]{2,}$/.test(tipo.trim()) ? tipo.trim() : tipo.trim().toLowerCase());

/** Frase curta do aviso: "senha e login", "senha, login e token". */
export function tiposDoAviso(dados: { tipo: string }[]): string {
  const tipos = [...new Set(dados.map((d) => nomeDoTipo(d.tipo)))];
  return tipos.length <= 1 ? (tipos[0] ?? '') : `${tipos.slice(0, -1).join(', ')} e ${tipos[tipos.length - 1]}`;
}

/** Instrução comum às duas revisões da Maia (o texto do passo e a ordem da etapa). */
export const INSTRUCAO_DADOS_DE_ACESSO = `Dados de acesso a sistemas (decisão 270): um POP circula pela empresa e não pode levar login e senha. Procure no texto valores de acesso escritos: usuário ou login de um sistema, senha, PIN, token, chave de API, código de acesso. Para cada um, devolva em "acessos" o tipo ("senha", "login", "PIN", "token", "chave"...) e em "trecho" SÓ o valor, copiado exatamente como está escrito (ex.: em "Senha: Abc@123", o trecho é "Abc@123"; em "usuário joao.silva e senha 4567", são dois: "joao.silva" e "4567").
- Não conta: o nome do sistema, do campo ou do botão ("campo Senha", "clique em Entrar"), instruções sem o valor ("digite a sua senha", "use o seu login de rede"), links e caminhos, e-mails de contato que não são login.
- Se não houver nenhum, devolva "acessos" vazio.`;
