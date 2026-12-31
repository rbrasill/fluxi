import 'server-only';
import nodemailer from 'nodemailer';
import { emailDoCodigo, emailDoConvite, type Email } from './emails';

// O "carteiro" (decisão 273): entrega os e-mails do INCFlow por SMTP, com usuário e senha de uma caixa do e-mail da
// empresa (Titan). Os dois tipos de mensagem saem pela mesma caixa:
//   · `codigo`  → o código de login (decisão 50; docs/login.md)
//   · `convite` → o convite para entrevista com a Maia (decisões 53 e 89; docs/convites.md)
// O servidor confere os dados e monta o e-mail (lib/server/emails.ts); aqui só a entrega.
//
// Variáveis (só na Vercel, nunca no repositório):
//   SMTP_USUARIO   a caixa que envia, com o endereço completo (de preferência uma caixa só para isso, como nao-responda@…)
//   SMTP_SENHA     a senha dela
//   SMTP_REMETENTE opcional: o endereço do "De", se for outro (a caixa precisa poder enviar por ele)
//   SMTP_HOST      opcional, padrão smtp.titan.email
//   SMTP_PORTA     opcional, padrão 587 (STARTTLS obrigatório; 465 usa TLS direto)
//
// Trocar de serviço de e-mail é só mudar as variáveis; trocar de forma de envio, só a função `entregar`.

export type Mensagem =
  | { tipo: 'codigo'; email: string; nome: string; codigo: string }
  | { tipo: 'convite'; email: string; nome: string; processo: string; convidado_por: string; link: string; nota: string; finalidade: 'processo' | 'regras' };

const configuracao = () => {
  const usuario = process.env.SMTP_USUARIO?.trim() || '';
  const host = process.env.SMTP_HOST?.trim() || 'smtp.titan.email';
  const porta = Number(process.env.SMTP_PORTA || 587);
  return { usuario, senha: process.env.SMTP_SENHA || '', remetente: process.env.SMTP_REMETENTE?.trim() || usuario, host, porta };
};

/** Há como enviar e-mail? O mesmo carteiro entrega o código e o convite. */
export const carteiroConfigurado = () => { const c = configuracao(); return !!(c.usuario && c.senha); };

/** O endereço do app para montar links em e-mails: INC_APP_URL ou a origem do próprio pedido. */
export const origemDoApp = (req: Request) => (process.env.INC_APP_URL || new URL(req.url).origin).replace(/\/$/, '');

/** Erros do servidor de e-mail com a causa provável, para quem lê o log. Nunca leva a senha nem o código. */
function explicar(e: unknown) {
  const err = e as { message?: string; responseCode?: number; code?: string };
  const msg = String(err?.message || e);
  if (err?.responseCode === 535 || err?.code === 'EAUTH') return `${msg} (usuário ou senha recusados: confira SMTP_USUARIO, com o endereço completo, e SMTP_SENHA)`;
  if (err?.code === 'ECONNECTION' || err?.code === 'ETIMEDOUT' || err?.code === 'ESOCKET') return `${msg} (não conectou ao servidor de e-mail: confira SMTP_HOST e SMTP_PORTA; tente 587 ou 465)`;
  return msg;
}

/** Entrega um e-mail já montado. É o único ponto que fala com o servidor de e-mail. */
async function entregar(e: Email) {
  const c = configuracao();
  const transporte = nodemailer.createTransport({
    host: c.host,
    port: c.porta,
    secure: c.porta === 465,
    requireTLS: c.porta !== 465,
    auth: { user: c.usuario, pass: c.senha },
    tls: { minVersion: 'TLSv1.2', servername: c.host },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transporte.sendMail({
      from: { name: 'INCFlow', address: c.remetente },
      to: e.para,
      subject: e.assunto,
      html: e.html,
      text: e.texto,
      // E-mail automático: sem respostas automáticas ("fora do escritório") de volta para a caixa de serviço.
      headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' },
    });
  } catch (err) {
    throw new Error(explicar(err));
  } finally {
    transporte.close();
  }
}

/**
 * Confere os dados, monta e entrega a mensagem. Sem carteiro configurado, escreve no log do servidor
 * (só em desenvolvimento: em produção, quem chama confere `carteiroConfigurado` antes).
 */
export async function enviarEmail(m: Mensagem) {
  // Os dados são conferidos sempre, com ou sem carteiro: o que não passaria no envio também falha em desenvolvimento.
  const email = m.tipo === 'codigo' ? emailDoCodigo(m) : emailDoConvite(m);
  if (!carteiroConfigurado()) {
    console.info(m.tipo === 'codigo'
      ? `[login] código de ${m.email}: ${m.codigo} (sem carteiro configurado; só em desenvolvimento)`
      : `[convite] ${m.email}: ${m.link} (sem carteiro configurado; só em desenvolvimento)`);
    return;
  }
  await entregar(email);
}
