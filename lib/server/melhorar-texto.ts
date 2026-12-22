import 'server-only';
import { z } from 'zod';
import { INSTRUCAO_DADOS_DE_ACESSO, contemAlgum, contemTodos, dadosNoTexto, ocultarDados, type DadoDeAcesso } from '@/lib/pop/dados-de-acesso';
import { TIPOS_DE_TERMO, avisosDeDigitacao } from '@/lib/pop/digitacao';
import { termosAlterados } from '@/lib/pop/termos-protegidos';
import { lerTexto, mapearTrechos, normalizarHtml, paraHtml, textoPuro } from '@/lib/pop/texto-rico';
import { chaveRef } from '@/lib/referencias';
import { completarJson, type GastoDoTexto } from './ia-texto';
import { ErroApi } from './http';

// Revisão de texto com IA: um passo ou o objetivo do POP, ou a descrição do processo. Corrige e
// deixa mais claro, sem inventar nada e mantendo a formatação e as referências. A pessoa vê a
// sugestão e decide se usa (decisão 30).

export type PedidoMelhoria = {
  campo: 'passo' | 'objetivo' | 'descricao' | 'atividades';
  texto: string;
  processo?: string; // nome do processo (descrição)
  area?: string; // área do processo (descrição)
  organizacao?: string; // organização do processo (descrição)
  pop?: string; // nome do POP
  procedimento?: string; // nome do procedimento do passo
  numero?: number; // número do passo
  anterior?: string; // texto do passo anterior (contexto)
  seguinte?: string; // texto do passo seguinte (contexto)
};

const Resposta = z.object({ texto: z.string(), mudancas: z.array(z.string()), acessos: z.array(z.object({ tipo: z.string(), trecho: z.string() })).default([]), digitacao: z.array(z.object({ tipo: z.enum(TIPOS_DE_TERMO).catch('termo'), termo: z.string(), comparado: z.string() })).default([]) });

const SCHEMA = {
  nome: 'texto_revisado',
  definicao: {
    type: 'object',
    properties: {
      texto: { type: 'string', description: 'O texto revisado, em HTML com as mesmas tags permitidas do original.' },
      mudancas: { type: 'array', items: { type: 'string' }, description: 'O que foi mudado, em frases curtas (vazio se nada mudou).' },
      acessos: {
        type: 'array',
        description: 'Dados de acesso a sistemas escritos no texto original (vazio se não houver).',
        items: {
          type: 'object',
          properties: {
            tipo: { type: 'string', description: 'senha, login, PIN, token, chave...' },
            trecho: { type: 'string', description: 'Só o valor, copiado exatamente como está no texto original.' },
          },
          required: ['tipo', 'trecho'],
          additionalProperties: false,
        },
      },
      digitacao: {
        type: 'array',
        description: 'Nomes de tela que você manteve iguais, mas que parecem ter erro de digitação (vazio se não houver).',
        items: {
          type: 'object',
          properties: {
            tipo: { type: 'string', enum: [...TIPOS_DE_TERMO], description: 'O que o nome é; "termo" quando não der para saber.' },
            termo: { type: 'string', description: 'O nome que parece errado, copiado exatamente como está no texto, sem as aspas.' },
            comparado: { type: 'string', description: 'O outro nome parecido, do texto ou dos passos vizinhos, que mostra o erro, copiado exatamente e sem as aspas; vazio se não houver.' },
          },
          required: ['tipo', 'termo', 'comparado'],
          additionalProperties: false,
        },
      },
    },
    required: ['texto', 'mudancas', 'acessos', 'digitacao'],
    additionalProperties: false,
  },
};

// Regras ajustadas lendo os POPs reais (decisão 30): autores usam imperativo ou infinitivo (os dois
// aparecem em POPs publicados), alguns narram ("acessamos", "seguimos"); números nos textos costumam
// apontar os números marcados no print ou continuar a lista do passo anterior; há títulos dentro do
// passo, links, caminhos de pasta e de menu, códigos do eSocial e rótulos de tela em MAIÚSCULAS.
const REGRAS_CAMPO = {
  passo: `É a instrução de UM passo do procedimento. O passo acompanha um print da tela, que você não vê.
- Escreva como instrução direta. Se o autor usa imperativo ("Acesse", "Clique") ou infinitivo ("Acessar", "Clicar"), mantenha a forma dele e a dos passos vizinhos. Texto narrado ("acessamos", "seguimos", "iremos coletar") ou na voz passiva ("deverá ser realizada a conferência") vira instrução direta nessa mesma forma; se não houver forma definida, use o imperativo.
- Uma ação por frase, na ordem em que acontecem.
- Sequência lógica (decisão 236): o autor nem sempre escreve na ordem em que as coisas são feitas. Leia o passo inteiro e confira se a ordem faz sentido para quem vai executar: abrir ou acessar antes de preencher, preencher antes de salvar ou enviar, conferir antes de aprovar, a condição ("se o valor for maior que…") junto da ação que ela controla. Quando a ordem estiver trocada ou confusa, reorganize as frases na ordem de execução, sem mudar o que cada uma diz. Se a ordem já faz sentido, não mexa.
- Listas do editor (<ol> ou <ul> com <li>) entram nessa revisão: os números de uma <ol> são gerados sozinhos, então você pode trocar a ordem dos <li> quando a sequência estiver errada (cada item continua com o mesmo conteúdo e a lista com a mesma quantidade de itens). Ao trocar itens de uma <ol>, acrescente em "mudancas" a frase "Atenção: se os números da lista correspondem a marcas no print, confira o print."
- Números digitados no próprio texto (parágrafos que começam com "1 -", "1.", "4.") são a exceção: apontam marcas no print, então a ordem deles fica como está, mesmo que pareça estranha.
- Não leve nada para outro passo nem traga nada dos vizinhos: o passo anterior e o seguinte servem para manter a continuidade (não repetir o que o anterior já fez, não antecipar o que o seguinte fará, usar os mesmos nomes de tela e a mesma forma verbal). Se este passo parecer fora de lugar na sequência (ex.: salva algo que só é preenchido no passo seguinte), não mude por isso; avise em "mudancas" com uma frase que comece por "Atenção:".
- Números digitados no texto ("1 -", "1.", "4.") costumam corresponder aos números marcados no print ou continuar a numeração do passo anterior: mantenha os mesmos números, a mesma ordem e a mesma quantidade de itens, um por linha, no formato que o autor usou. Não renumere, não junte nem divida itens e não crie numeração onde não havia.
- Títulos e subtítulos dentro do texto (ex.: "Validação da Assinatura Digital", "Resultado da Validação") continuam em linha própria; se o texto começa com um título, deixe-o em negrito.
- Referências ao print ("na tela abaixo", "ícones destacados", "na aba sinalizada") continuam no texto.`,
  objetivo: `É o OBJETIVO do processo: para que serve o procedimento e qual resultado ele garante. Escreva em frases completas, sem descrever os passos. Não resuma nem encurte um objetivo longo e não perca nenhuma informação: reescreva para ficar claro e bem escrito. Se for só um título ou um fragmento, transforme numa frase completa com as mesmas informações.`,
  atividades: `É o texto em que UMA PESSOA conta o que faz no trabalho, com as palavras dela, no perfil dela (decisão 84). Mantenha a primeira pessoa ("mapeio", "reviso", "atendo") e o jeito dela de falar; corrija e reescreva para ficar mais claro, em frases curtas. Não invente atividades, sistemas, áreas nem responsabilidades que ela não escreveu, não transforme em lista se ela escreveu em frases e não use tom de currículo.`,
  descricao: `É a DESCRIÇÃO de um PROCESSO (não de um POP): o que o processo é, para que serve, onde começa e onde termina, os sistemas e as áreas envolvidos e o resultado. Escreva em frases completas e bem pontuadas; se for uma frase longa demais, divida em frases menores na mesma ordem. Não transforme em lista de passos, não resuma nem encurte e não perca nenhuma informação: reescreva para ficar claro e bem escrito. Se for só um título ou um fragmento, transforme numa frase completa com as mesmas informações.`,
};

const EXEMPLOS = `Exemplos (antes → depois):
<p>Iniciamos o processo pela planilha de admissão do RH, onde iremos coletar NOME, CPF e DATA DE ADMISSÃO.</p>
→ <p>Inicie o processo pela planilha de admissão do RH e colete NOME, CPF e DATA DE ADMISSÃO.</p>
<p>1 - Faça a pesquisa pelo seu nome dos itens  aprovados.</p><p>2 - Selecione o box</p><p>3 - Clique em aplicar</p>
→ <p>1 - Pesquise pelo seu nome os itens aprovados.</p><p>2 - Selecione o box.</p><p>3 - Clique em Aplicar.</p>
<p>4.	Clique em Sistemas Gerais e Portais.</p><p>5.	Selecione a opção Fluig.</p>
→ igual (já está bom; a numeração continua a do passo anterior).
<p>O pedido de pagamento quando chega no financeiro, que confere se esta tudo certo com a nota e se o valor bate com o contrato e depois que confere ele manda pra aprovação.</p>
→ <p>Quando o pedido de pagamento chega ao Financeiro, confira se a nota está correta e se o valor bate com o contrato. Depois da conferência, envie o pedido para aprovação.</p>
<p>Clique em Salvar. Antes disso preencha o campo Data de Vencimento e escolha o Centro de Custo. Acesse a tela Lançamentos no RM.</p>
→ <p>Acesse a tela Lançamentos no RM. Preencha o campo Data de Vencimento e escolha o Centro de Custo. Clique em Salvar.</p> (mudancas: "Reorganizei as ações na ordem de execução: acessar a tela, preencher os campos e salvar.")`;

const curto = (s: string | undefined, n = 400) => {
  const t = textoPuro(s ?? '');
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

// Referências a outros documentos (decisão 35) não passam pela IA: cada uma vira um marcador
// [[REF1]], [[REF2]]… e volta no lugar dele depois. Se a IA perder ou repetir um marcador, a
// sugestão é recusada (assim um chip nunca some ao "Usar sugestão").
const MARCADOR = /\[\[REF(\d+)\]\]/g;
const escaparHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function protegerReferencias(html: string) {
  const refs: string[] = [];
  const blocos = mapearTrechos(lerTexto(html), (t) => {
    if (!t.referencia) return t;
    refs.push(`<a data-ref="${chaveRef(t.referencia)}" data-rel="${t.referencia.relacao}">${escaparHtml(t.texto)}</a>`);
    const { referencia: _r, ...resto } = t;
    return { ...resto, texto: `[[REF${refs.length}]]` };
  });
  return { html: refs.length ? paraHtml(blocos) : html, refs };
}

export function restaurarReferencias(html: string, refs: string[]) {
  const vistos = [...html.matchAll(MARCADOR)].map((m) => Number(m[1]));
  const faltando = refs.map((_, i) => i + 1).filter((n) => vistos.filter((v) => v === n).length !== 1);
  if (faltando.length || vistos.some((v) => v < 1 || v > refs.length)) {
    throw new ErroApi(422, 'A Maia mexeu nas referências a outros documentos e a sugestão foi descartada. Tente de novo.');
  }
  return refs.length ? normalizarHtml(html.replace(MARCADOR, (_, n) => refs[Number(n) - 1])) : html;
}

function montarPrompt(p: PedidoMelhoria, html: string, comReferencias: boolean) {
  const contexto = [
    p.processo && `Processo: ${p.processo}`,
    p.organizacao && `Organização: ${p.organizacao}`,
    p.area && `Área: ${p.area}`,
    p.pop && `POP: ${p.pop}`,
    p.procedimento && `Procedimento: ${p.procedimento}`,
    p.numero && `Passo número ${p.numero}`,
    p.anterior && `Passo anterior (só contexto, não reescreva): ${curto(p.anterior)}`,
    p.seguinte && `Passo seguinte (só contexto, não reescreva): ${curto(p.seguinte)}`,
  ].filter(Boolean).join('\n');
  return `Você revisa textos de processos e de POPs (Procedimentos Operacionais Padrão) de uma empresa brasileira. Revise o texto abaixo.

${REGRAS_CAMPO[p.campo]}

Regras:
- Corrija ortografia, acentuação, gramática, concordância e pontuação.
- Melhore o texto de verdade, não só a ortografia: reescreva frases confusas, truncadas ou cheias de rodeios para que quem lê entenda de primeira; corte repetições e palavras que não acrescentam nada; ponha as ideias na ordem em que fazem sentido; troque palavras vagas ou informais por termos profissionais e simples. Frases curtas, uma ideia por frase, sem gírias. Português do Brasil.
- Melhorar é reescrever a forma, nunca o conteúdo: toda informação do texto original tem de continuar no texto novo, e nada pode ser acrescentado.
- NÃO invente nada: nada de passos, campos, valores, prazos, nomes ou regras que não estejam no texto. Não remova informação.
- Mantenha exatamente como estão: nomes de sistemas e portais (ex.: RM, TOTVS, Fluig, Agidesk, eSocial, Approvo, Gov.br), telas, abas, menus, botões, campos e opções; siglas e códigos (ex.: ASO, CID, S-2220, B31, NR-7, "02 - Alteração de Função"); textos em MAIÚSCULAS ou entre aspas (costumam ser o nome exato na tela: não mude nem a acentuação); links, caminhos de pasta (ex.: Z:\\Pasta\\Arquivo) e de menu (ex.: "Administração de Pessoal > Funcionário", "A → B").
- Erro de digitação num desses nomes: não corrija no texto, porque o nome pode estar assim na tela e você não vê o print. Aponte em "digitacao" quando for evidente que uma letra foi trocada, faltou ou sobrou, principalmente quando outro nome parecido mostra a forma certa (ex.: o texto cita os campos "CODGO DO CLIENTE" e "CÓDIGO DO PRODUTO": o termo é "CODGO DO CLIENTE" e o comparado, "CÓDIGO DO PRODUTO"). Não aponte abreviação (PAGTO, NUM, QTD, DT), sigla, código, palavra em outro idioma, falta de acento em MAIÚSCULAS nem nome que você só não conhece. Na dúvida, não aponte. Não fale disso em "mudancas".
- Texto muito curto ou que é só uma referência ao print (ex.: "2", "caminho pasta"): devolva igual.
- Mantenha a estrutura: títulos e linhas em branco (<p></p>). A ordem do conteúdo só muda para deixar a sequência lógica, como dito acima, e o que estava sob um título continua sob ele.
- Mantenha a formatação: devolva HTML usando só estas tags: <p>, <br>, <strong>, <em>, <u>, <s>, <ul>, <ol>, <li>, <table>, <tbody>, <tr>, <th>, <td>, <span style="color: #RRGGBB"> e <mark data-color="#RRGGBB">. Trechos em negrito, coloridos ou marcados continuam assim; listas continuam listas; tabelas mantêm as linhas e colunas.
${comReferencias ? '- Os marcadores [[REF1]], [[REF2]]… são referências a outros documentos: mantenha cada um exatamente uma vez, escrito igual, no mesmo ponto da frase.\n' : ''}- Se o texto já estiver bom, devolva-o igual e "mudancas" vazio.
- ${INSTRUCAO_DADOS_DE_ACESSO}
- No texto revisado, deixe esses valores exatamente como estão (o app é que os troca por asteriscos) e não fale deles em "mudancas".
- Em "mudancas", diga em até 5 frases curtas o que mudou (ex.: "Corrigi a concordância em 'os campos obrigatório'"). Se mudou a ordem, diga o que foi para antes do quê (ex.: "Passei 'Preencha a data' para antes de 'Clique em Salvar'").

${EXEMPLOS}
${contexto ? `\nContexto:\n${contexto}\n` : ''}
Texto a revisar (HTML):
${html}`;
}

export async function melhorarTexto(p: PedidoMelhoria, aoGastar?: (gasto: GastoDoTexto) => void | Promise<void>) {
  const original = normalizarHtml(p.texto);
  if (!textoPuro(original)) throw new ErroApi(400, 'Escreva o texto antes de pedir a melhoria.');
  const { html, refs } = protegerReferencias(original);
  const { resultado, modelo } = await completarJson(
    // Textos longos (títulos, listas, vários itens) pedem mais cuidado com a estrutura: raciocínio médio.
    { prompt: montarPrompt(p, html, refs.length > 0), schema: SCHEMA, esforco: html.length > 1200 ? 'medium' : 'low', maxTokens: 6000, temperatura: 0.3 },
    (bruto) => {
      const r = Resposta.parse(bruto);
      // O que a IA devolve passa pelo mesmo filtro do editor: só as tags e cores permitidas.
      const texto = normalizarHtml(r.texto);
      if (!textoPuro(texto)) throw new Error('texto revisado vazio');
      // Mesmo instruído, o modelo às vezes deforma um nome ("Fluig" → "FluFlig"): descarta e tenta o próximo.
      const alterados = termosAlterados(textoPuro(html), textoPuro(texto));
      if (alterados.length) {
        throw new ErroApi(422, `A Maia alterou ${alterados.length > 1 ? 'termos que precisam ficar iguais' : 'um termo que precisa ficar igual'} (${alterados.slice(0, 3).join('; ')}) e a sugestão foi descartada. Se for erro de digitação no seu texto, corrija lá e peça de novo; senão, tente de novo.`);
      }
      // Dados de acesso (decisão 270): só os que estão no texto original e continuam na sugestão; se a IA
      // mexeu num deles (a senha some ou muda), não daria para ocultar com segurança: tenta o próximo modelo.
      const acessos = dadosNoTexto(original, r.acessos);
      const trechos = acessos.map((a) => a.trecho);
      if (!contemTodos(texto, trechos)) throw new Error('a sugestão alterou um dado de acesso');
      const final = restaurarReferencias(texto, refs);
      // A troca é por trecho de texto: um valor que a sugestão partiu na formatação não sairia inteiro.
      if (trechos.length && contemAlgum(ocultarDados(final, trechos), trechos)) throw new Error('a sugestão partiu um dado de acesso');
      return { texto: final, mudancas: r.mudancas.map((m) => m.trim()).filter(Boolean).slice(0, 6), acessos, conferir: avisosDeDigitacao(r.digitacao, { original: textoPuro(html), sugestao: textoPuro(texto), contexto: `${curto(p.anterior)}\n${curto(p.seguinte)}`, ocultos: trechos }) };
    },
    aoGastar,
  );
  // Quando volta igual, a IA às vezes ainda descreve uma "mudança" (ex.: um ponto final que já existia): essas saem.
  // Ficam só os avisos ("Atenção: …", decisão 236), que valem mesmo sem mudança no texto.
  const igual = textoPuro(resultado.texto) === textoPuro(original);
  const mudancas = igual ? resultado.mudancas.filter((m) => /^aten[çc][ãa]o\b/i.test(m)) : resultado.mudancas;
  // Com dados de acesso (decisão 270), a sugestão já vem com os valores trocados por asteriscos. Os valores voltam
  // para a tela (são do próprio texto da pessoa) para ela trocar no texto aberto; quem grava a troca no POP é a rota.
  const acessos: DadoDeAcesso[] = resultado.acessos;
  return { texto: ocultarDados(resultado.texto, acessos.map((a) => a.trecho)), mudancas, conferir: resultado.conferir, igual, modelo, acessos };
}
