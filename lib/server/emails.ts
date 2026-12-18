import 'server-only';

// Os e-mails do INCFlow (decisão 273): o código de login (decisão 50) e o convite para entrevista com a Maia
// (decisões 53 e 89). Antes ficavam nos workflows do Pipedream; agora o próprio servidor confere os dados, monta o
// e-mail e entrega pelo carteiro (lib/server/carteiro.ts). Os mesmos HTMLs estão em docs/login-email-codigo.html e
// docs/convite-email.html, para visualizar.
//
// HTML à prova do Outlook desktop (motor do Word): tudo em tabela, forma no <td> (bgcolor + padding), cores em HEX,
// sem SVG. O e-mail do código não tem link; o do convite tem um botão que só aponta para o próprio app.

export type Codigo = { email: string; nome: string; codigo: string };
export type Convite = { email: string; nome: string; processo: string; convidado_por: string; nota: string; link: string; finalidade: 'processo' | 'regras' };
export type Email = { para: string; assunto: string; html: string; texto: string };

const VERSAO_CODIGO = 'codigo-v1';
const VERSAO_CONVITE = 'convite-v2';

/** Convites só vão para e-mails da empresa (como no workflow antigo). O login aceita qualquer domínio (decisão 148). */
export const DOMINIO_DOS_CONVITES = '@meuinc.com.br';
const HOST_DO_APP = 'incflow.vercel.app';

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Nome, processo, quem convidou e a nota vêm do cadastro: escapa antes de virar HTML.
const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Assunto e texto simples: sem quebras de linha nem caracteres de controle vindos do cadastro.
const linha = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Recusa dados fora do esperado antes de qualquer envio. A mensagem vai para o log: nunca leva o código. */
const recusar = (motivo: string): never => { throw new Error(`e-mail não enviado: ${motivo}`); };

function emailDe(bruto: unknown) {
  const email = String(bruto ?? '').trim().toLowerCase();
  if (!EMAIL_VALIDO.test(email) || email.length > 254) recusar('e-mail inválido');
  return email;
}

/** Os hosts para onde o botão do convite pode apontar: o app em produção e o de INC_APP_URL. */
function hostsDoApp() {
  const hosts = new Set([HOST_DO_APP]);
  try { if (process.env.INC_APP_URL) hosts.add(new URL(process.env.INC_APP_URL).hostname); } catch { /* INC_APP_URL malformada: fica só o host do app */ }
  return hosts;
}

/** O link do convite só pode abrir uma entrevista no próprio app: o e-mail nunca vira encaminhador de links. */
function linkDoConvite(bruto: unknown) {
  let link: URL;
  try { link = new URL(String(bruto ?? '')); } catch { return recusar('link inválido'); }
  const local = process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(link.hostname);
  if (!local && (link.protocol !== 'https:' || !hostsDoApp().has(link.hostname))) recusar('link fora do app');
  if (!link.pathname.startsWith('/app/entrevistas/')) recusar('link fora das entrevistas');
  return link.href;
}

// Os textos que mudam com a finalidade da entrevista (decisão 89). Já em HTML (com as entidades).
const TEXTOS = {
  processo: {
    assunto: (processo: string) => `Convite: entrevista com a Maia sobre ${processo}`,
    convite: "sobre o processo:",
    rotulo: "Processo",
    como: "&Eacute; uma liga&ccedil;&atilde;o por voz, no seu tempo: a Maia pergunta como o processo funciona e voc&ecirc; responde falando, como numa conversa.",
    gravada: "A conversa &eacute; gravada e processada por servi&ccedil;os de IA para gerar a descri&ccedil;&atilde;o do processo.",
  },
  regras: {
    assunto: (processo: string) => `Convite: conversa com a Maia sobre as regras de negócio de ${processo}`,
    convite: "sobre as <strong style=\"color: #0f172a;\">regras de neg&oacute;cio</strong> do processo:",
    rotulo: "Regras de neg&oacute;cio do processo",
    como: "&Eacute; uma liga&ccedil;&atilde;o por voz, no seu tempo. O objetivo n&atilde;o &eacute; mapear o passo a passo do processo: &eacute; entender e documentar as regras que valem nele, ou seja, o que pode, o que n&atilde;o pode, os limites, os prazos e em que condi&ccedil;&otilde;es. A Maia pergunta, pede exemplos de casos reais e repete cada regra para voc&ecirc; confirmar.",
    gravada: "A conversa &eacute; gravada e processada por servi&ccedil;os de IA para separar as regras de neg&oacute;cio. Nenhuma regra passa a valer sozinha: elas ficam &agrave; espera da confirma&ccedil;&atilde;o de quem cuida do processo.",
  },
};

const FONTE = "font-family: 'Helvetica Neue', Arial, sans-serif;";

function htmlDoCodigo(nome: string, codigo: string) {
  return `<!-- incflow-login ${VERSAO_CODIGO} -->
<html lang="pt" xmlns="http://www.w3.org/1999/xhtml">
<body width="100%" bgcolor="#F0F2F3" style="margin: 0;">
<center style="width: 100%; background: #F0F2F3; text-align: left;">
  <div style="margin: auto; max-width: 600px; padding: 50px 0 30px 0;">
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="max-width: 600px;">
      <tr>
        <td bgcolor="#f94700" style="background: #f94700; background: linear-gradient(105deg,#f94700 0%,#e0559a 45%,#9f60b7 72%,#40419f 100%); border-radius: 6px 6px 0 0; padding: 28px 35px; text-align: center;">
          <div style="font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 24px; font-weight: 800; letter-spacing: -0.02em; color: #FFFFFF; line-height: 1;">INCFlow</div>
          <div style="font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 13px; font-weight: 600; color: #FFFFFF; margin-top: 7px;">INC Empreendimentos</div>
        </td>
      </tr>
    </table>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="border-bottom: 1px solid #D6D6D6; max-width: 600px; table-layout: fixed;">
      <tr>
        <td style="background-color: #FFFFFF; color: #334155; font-family: 'Helvetica Neue', Roboto, Arial, sans-serif; font-size: 15px; line-height: 155%; padding: 34px 35px 30px 35px;">
          <div style="font-size: 16px; color: #0f172a;">Ol&aacute;, ${esc(nome)}!</div>
          <p style="margin: 18px 0 0 0;">Use o c&oacute;digo abaixo para acessar o <strong style="color: #0f172a;">INCFlow</strong>, a plataforma de processos da INC:</p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="margin: 26px 0;">
            <tr>
              <td align="center" bgcolor="#FFF2EC" style="background-color: #FFF2EC; border: 1px solid #FFD9C6; border-radius: 14px; padding: 26px 20px;">
                <div style="font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 11px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: #f94700;">Seu c&oacute;digo de acesso</div>
                <div style="font-family: 'Courier New', Consolas, monospace; font-size: 44px; font-weight: 700; letter-spacing: 0.20em; color: #1D2026; margin-top: 12px; line-height: 1;">${esc(codigo)}</div>
              </td>
            </tr>
          </table>
          <p style="margin: 0 0 0 0; font-size: 14px; color: #475569;">
            Este c&oacute;digo &eacute; v&aacute;lido por <b>10 minutos</b> e s&oacute; pode ser usado uma vez.
            Depois de entrar, sua sess&atilde;o dura <b>6 horas</b>.
          </p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin: 22px 0 0 0;">
            <tr>
              <td style="border-top: 1px solid #EEF1F7; padding-top: 18px; font-size: 13px; line-height: 150%; color: #64748b;">
                Se voc&ecirc; n&atilde;o tentou acessar o INCFlow, pode ignorar este e-mail com seguran&ccedil;a &mdash; nenhuma a&ccedil;&atilde;o &eacute; necess&aacute;ria.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="max-width: 600px;">
      <tr>
        <td style="padding: 18px 35px; text-align: center; font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 11px; color: #94a3b8;">
          INCFlow &middot; uma plataforma INC Empreendimentos<br>
          Mensagem autom&aacute;tica &mdash; por favor, n&atilde;o responda.
        </td>
      </tr>
    </table>
  </div>
</center>
</body>
</html>`;
}

function htmlDoConvite({ nome, processo, convidado_por, nota, link, finalidade }: Convite) {
  const url = esc(link);
  const t = TEXTOS[finalidade];
  return `<!-- incflow-convite ${VERSAO_CONVITE} -->
<html lang="pt" xmlns="http://www.w3.org/1999/xhtml">
<body width="100%" bgcolor="#F0F2F3" style="margin: 0;">
<center style="width: 100%; background: #F0F2F3; text-align: left;">
  <div style="margin: auto; max-width: 600px; padding: 50px 0 30px 0;">
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="max-width: 600px;">
      <tr>
        <td bgcolor="#f94700" style="background: #f94700; background: linear-gradient(105deg,#f94700 0%,#e0559a 45%,#9f60b7 72%,#40419f 100%); border-radius: 6px 6px 0 0; padding: 28px 35px; text-align: center;">
          <div style="${FONTE} font-size: 24px; font-weight: 800; letter-spacing: -0.02em; color: #FFFFFF; line-height: 1;">INCFlow</div>
          <div style="${FONTE} font-size: 13px; font-weight: 600; color: #FFFFFF; margin-top: 7px;">INC Empreendimentos</div>
        </td>
      </tr>
    </table>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="border-bottom: 1px solid #D6D6D6; max-width: 600px; table-layout: fixed;">
      <tr>
        <td style="background-color: #FFFFFF; color: #334155; font-family: 'Helvetica Neue', Roboto, Arial, sans-serif; font-size: 15px; line-height: 155%; padding: 34px 35px 30px 35px;">
          <div style="font-size: 16px; color: #0f172a;">Ol&aacute;, ${esc(nome)}!</div>
          <p style="margin: 18px 0 0 0;"><strong style="color: #0f172a;">${esc(convidado_por)}</strong> convidou voc&ecirc; para uma conversa com a <strong style="color: #0f172a;">Maia</strong>, a entrevistadora por voz do INCFlow, ${t.convite}</p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="margin: 22px 0;">
            <tr>
              <td align="center" bgcolor="#FFF2EC" style="background-color: #FFF2EC; border: 1px solid #FFD9C6; border-radius: 14px; padding: 22px 20px;">
                <div style="${FONTE} font-size: 11px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: #f94700;">${t.rotulo}</div>
                <div style="${FONTE} font-size: 22px; font-weight: 700; color: #1D2026; margin-top: 8px; line-height: 1.25;">${esc(processo)}</div>
              </td>
            </tr>
          </table>
          <p style="margin: 0 0 14px 0; font-size: 14px; color: #475569;">
            ${t.como}
            Costuma levar de 15 a 30 minutos. Use fones de ouvido se puder e, se precisar sair no meio, &eacute; s&oacute; dizer: ela pausa e voc&ecirc;s continuam depois.
          </p>
${nota ? `          <p style="margin: 0 0 14px 0; font-size: 14px; color: #475569;">Pontos que ${esc(convidado_por)} pediu para a Maia não deixar de abordar: <em>&ldquo;${esc(nota)}&rdquo;</em>. A conversa vai além deles.</p>\n` : ""}
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin: 24px auto 10px auto;">
            <tr>
              <td align="center" bgcolor="#0f5c63" style="background-color: #0f5c63; border-radius: 10px;">
                <a href="${url}" target="_blank" style="display: inline-block; padding: 14px 28px; ${FONTE} font-size: 15px; font-weight: 700; color: #FFFFFF; text-decoration: none;">Abrir a entrevista</a>
              </td>
            </tr>
          </table>
          <p style="margin: 10px 0 0 0; font-size: 13px; line-height: 150%; color: #64748b; text-align: center;">
            Para entrar, use seu e-mail corporativo: voc&ecirc; recebe um c&oacute;digo de 6 d&iacute;gitos.<br>
            Se o bot&atilde;o n&atilde;o abrir, copie este endere&ccedil;o: <span style="color: #0f5c63; word-break: break-all;">${url}</span>
          </p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin: 22px 0 0 0;">
            <tr>
              <td style="border-top: 1px solid #EEF1F7; padding-top: 18px; font-size: 13px; line-height: 150%; color: #64748b;">
                ${t.gravada} Se n&atilde;o esperava este convite, fale com quem convidou.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" width="100%" style="max-width: 600px;">
      <tr>
        <td style="padding: 18px 35px; text-align: center; ${FONTE} font-size: 11px; color: #94a3b8;">
          INCFlow &middot; uma plataforma INC Empreendimentos<br>
          Mensagem autom&aacute;tica &mdash; por favor, n&atilde;o responda.
        </td>
      </tr>
    </table>
  </div>
</center>
</body>
</html>`;
}

/** O e-mail com o código de login. */
export function emailDoCodigo(d: Codigo): Email {
  const email = emailDe(d.email);
  const codigo = String(d.codigo ?? '');
  if (!/^\d{6}$/.test(codigo)) recusar('código malformado');
  const nome = linha(d.nome, 120) || email.split('@')[0];
  return {
    para: email,
    assunto: 'Seu código de acesso ao INCFlow',
    html: htmlDoCodigo(nome, codigo),
    texto: [
      `Olá, ${nome}!`,
      '',
      'Use o código abaixo para acessar o INCFlow, a plataforma de processos da INC:',
      '',
      `    ${codigo}`,
      '',
      'Este código é válido por 10 minutos e só pode ser usado uma vez. Depois de entrar, sua sessão dura 6 horas.',
      '',
      'Se você não tentou acessar o INCFlow, pode ignorar este e-mail com segurança: nenhuma ação é necessária.',
      '',
      'INCFlow · uma plataforma INC Empreendimentos. Mensagem automática, por favor, não responda.',
    ].join('\n'),
  };
}

/** O e-mail do convite para entrevista com a Maia. */
export function emailDoConvite(d: Convite): Email {
  const email = emailDe(d.email);
  if (!email.endsWith(DOMINIO_DOS_CONVITES)) recusar('e-mail fora do domínio dos convites');
  const processo = linha(d.processo, 200);
  if (!processo) recusar('convite sem processo');
  const dados: Convite = {
    email,
    nome: linha(d.nome, 120) || email.split('@')[0],
    processo,
    convidado_por: linha(d.convidado_por, 120) || 'A equipe de processos',
    nota: linha(d.nota, 500),
    link: linkDoConvite(d.link),
    finalidade: d.finalidade === 'regras' ? 'regras' : 'processo',
  };
  const regras = dados.finalidade === 'regras';
  return {
    para: email,
    assunto: TEXTOS[dados.finalidade].assunto(processo),
    html: htmlDoConvite(dados),
    texto: [
      `Olá, ${dados.nome}!`,
      '',
      regras
        ? `${dados.convidado_por} convidou você para uma conversa com a Maia, a entrevistadora por voz do INCFlow, sobre as regras de negócio do processo: ${processo}.`
        : `${dados.convidado_por} convidou você para uma conversa com a Maia, a entrevistadora por voz do INCFlow, sobre o processo: ${processo}.`,
      '',
      regras
        ? 'É uma ligação por voz, no seu tempo. O objetivo não é mapear o passo a passo do processo: é entender e documentar as regras que valem nele. A Maia pergunta, pede exemplos de casos reais e repete cada regra para você confirmar.'
        : 'É uma ligação por voz, no seu tempo: a Maia pergunta como o processo funciona e você responde falando, como numa conversa.',
      'Costuma levar de 15 a 30 minutos. Use fones de ouvido se puder e, se precisar sair no meio, é só dizer: ela pausa e vocês continuam depois.',
      ...(dados.nota ? ['', `Pontos que ${dados.convidado_por} pediu para a Maia não deixar de abordar: "${dados.nota}". A conversa vai além deles.`] : []),
      '',
      `Abrir a entrevista: ${dados.link}`,
      'Para entrar, use seu e-mail corporativo: você recebe um código de 6 dígitos.',
      '',
      regras
        ? 'A conversa é gravada e processada por serviços de IA para separar as regras de negócio. Nenhuma regra passa a valer sozinha: elas ficam à espera da confirmação de quem cuida do processo.'
        : 'A conversa é gravada e processada por serviços de IA para gerar a descrição do processo.',
      'Se não esperava este convite, fale com quem convidou.',
      '',
      'INCFlow · uma plataforma INC Empreendimentos. Mensagem automática, por favor, não responda.',
    ].join('\n'),
  };
}
