import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ConteudoPop } from '@/lib/pop/schema';
import { textoPuro } from '@/lib/pop/texto-rico';
import { textoDoDesenho } from '@/lib/processo/desenho';
import { LIMITES_DAS_ETAPAS, equipeDaAtividade, lacunaDe, lacunasDe, lacunasNoLugar, nomesNasEtapas, ondeDaAtividade, repeteAEtapa, semLacunas, type Divergencia, type EtapaDoProcesso, type OpcaoDaDivergencia, type Passo, type PropostaDeEtapas } from '@/lib/processo/etapas';
import { registrarUso } from './custos';
import { custoAnalise, textoParaFluxograma } from './entrevistas';
import { blocoDasRegrasConfirmadas, type QuemNasRegras } from './regras';
import * as guardadas from './etapas-guardadas';
import * as fluxogramas from './fluxogramas';
import { ErroApi } from './http';
import { MODELO_FLUXO, chamarEstruturado, type UsoIa } from './ia';
import { completarJson } from './ia-texto';
import { TENANT_PADRAO, supabase } from './supabase';

// As etapas do processo geradas pela Maia (decisão 299), em duas partes:
// 1. O Claude Opus lê todas as fontes (as conversas e, se a pessoa quiser, o fluxograma e os POPs), junta o que várias
//    pessoas contaram, põe em ordem, lista as atividades de cada etapa (decisão 307) e aponta onde as fontes não concordam.
// 2. O GPT-6 Luna reescreve os textos em linguagem simples, sem mudar os fatos. Se ele não responder bem, ficam os
//    textos do Opus, que já são completos.
// Nada é salvo aqui: a pessoa confere, responde às divergências e só então grava.

const L = LIMITES_DAS_ETAPAS;
const LIMITE_JUNTAR_MS = 200_000;
const LIMITE_ESCREVER_MS = 45_000; // por modelo (são até três); com as atividades há mais itens para reescrever (decisão 307)
const LIMITE_DA_ROTA_MS = 280_000; // a rota tem 300 s: a reescrita só usa o tempo que sobrar da leitura
const NAO_COUBE = 'A Maia não conseguiu ler tudo de uma vez. Desmarque algumas conversas ou os POPs e gere de novo.';

const campoMantem = z.string().describe('O id da etapa ou atividade de <etapas_editadas> que esta representa; texto vazio quando não representa nenhuma');
const campoNome = z.string().describe('Verbo no infinitivo + objeto, até 8 palavras. Ex.: "Conferir o pedido"');
const EtapaDaMaia = z.object({
  mantem: campoMantem, nome: campoNome,
  equipe: z.string().describe('Quem executa a etapa: o cargo ou a equipe, sem a área. Ex.: "Analista", "Supervisor", "Equipe de manutenção". Vazio quando as fontes só dizem a área. Nunca o nome de uma pessoa'),
  onde: z.string().describe('Onde a etapa acontece: a área ou o setor, com o nome que as fontes usam (ex.: "Compras", "Manutenção", "Loja"); fora da organização, quem é de fora (ex.: "Cliente", "Fornecedor", "Transportadora"). Vazio quando as fontes não dizem'),
  texto: z.string().describe('O que é feito na etapa e quem faz, com verbo de ação, em uma ou duas frases curtas; depois, a condição ou o prazo que valem para ela inteira; por último, uma frase para cada desvio, começando por "Se" ou "Quando". Na terceira pessoa do presente'),
});
// Para a Maia, a lista se chama "atividades"; no que o processo guarda, continua `subetapas` (ver lib/processo/etapas.ts).
const AtividadeDaMaia = z.object({
  mantem: campoMantem, nome: campoNome,
  equipe: z.string().describe('Vazio quando quem executa é o mesmo da etapa. Preenchido só quando outro cargo ou outra equipe executa esta atividade. Quando é outra pessoa e as fontes não dizem o cargo, vazio, e o texto diz quem faz. Nunca o nome de uma pessoa'),
  onde: z.string().describe('Vazio quando a atividade acontece no mesmo lugar da etapa. Preenchido só quando ela acontece em outra área ou fora da organização'),
  texto: z.string().describe('Nunca vazio. Uma ou duas frases curtas: quem faz e o que é feito, com o que o nome não diz (com o quê, para quê, para quem vai, a condição, o prazo ou o valor). Quando a ação muda conforme o caso, uma frase curta para cada caso'),
});
const EtapasDaMaiaSchema = z.object({
  pessoas_citadas: z.array(z.string()).describe('Os nomes de todas as pessoas citadas nas fontes. Servem só para o sistema conferir que nenhum foi parar no texto'),
  descricao: z.string().describe('Descrição breve do processo, em duas a quatro frases: para que serve, quando começa e como termina. Sem detalhar as etapas'),
  etapas: z.array(EtapaDaMaia.extend({ atividades: z.array(AtividadeDaMaia).describe('As ações feitas dentro da etapa, uma depois da outra. Só ações em sequência: regra, caso e desvio não são atividade. Vazia quando a etapa tem uma ação só') })).describe('O caminho principal, na ordem em que acontece. No fim, se houver, a etapa do desvio que tem trabalho próprio'),
  divergencias: z.array(z.object({
    pergunta: z.string().describe('A pergunta que resolve a dúvida, curta e direta, como se pergunta a um colega, dizendo do que se trata. Ex.: "Em quantos dias o pedido é aprovado?"'),
    contexto: z.string().describe('A explicação da diferença para quem vai decidir, em uma a três frases curtas: o que cada fonte disse, pelo cargo; quem é que executa aquela parte do processo, quando isso ajuda a pesar; e, se for o caso, que as fontes podem estar falando de coisas diferentes (um prazo total e o prazo de uma parte, por exemplo). Com as suas palavras, sem copiar falas das conversas, sem dizer qual está certa e sem nome de pessoa'),
    etapa: z.number().int().describe('O número da etapa a que a resposta pertence, a partir de 1'),
    atividade: z.number().int().describe('O número da atividade dentro da etapa, a partir de 1; 0 quando a resposta pertence à própria etapa'),
    frase_do_texto: z.string().describe('Só quando a dúvida é com um texto de <etapas_editadas>: a frase desse texto que traz a informação em dúvida, copiada exatamente como está, inteira. Vazia nos outros casos'),
    opcoes: z.array(z.object({
      resposta: z.string().describe('A resposta em si, em poucas palavras, na mesma forma das outras opções da pergunta. Ex.: "Dois dias" e "Cinco dias"; "No mesmo dia" e "No dia seguinte". Nunca "Manter como está" nem outra frase que não diga a resposta'),
      origem: z.string().describe('Quem disse, pelo cargo ou pela área, nunca pelo nome. Ex.: "Analista de compras", "Supervisora de produção". Para as outras fontes: "Fluxograma", "POP" ou a regra com o código ("Regra RN-03"). Vazio quando a resposta só está no texto editado e nenhuma fonte diz o mesmo'),
      conversa: z.number().int().describe('O número da conversa de onde a resposta veio (o atributo "numero" de <conversa>); 0 quando não veio de uma conversa'),
      no_texto: z.boolean().describe('Verdadeiro na opção que diz o que o texto editado já traz (ver "frase_do_texto"). Falso nas outras'),
      frase: z.string().describe('A frase completa que entra no texto da etapa ou da atividade se a pessoa escolher esta resposta: no lugar da marca da divergência ou, no texto editado, no lugar de "frase_do_texto". Vazia na opção com "no_texto" verdadeiro'),
    })),
  })),
});
type DaMaia = z.infer<typeof EtapasDaMaiaSchema>;

const SISTEMA = `Você organiza processos de trabalho. Recebe conversas em que pessoas de uma empresa contaram como um processo acontece, cada uma do seu ponto de vista, e às vezes também o fluxograma e os procedimentos (POPs) do processo. Devolve uma descrição breve e as etapas do processo inteiro, com as atividades de cada uma, para quem precisa entender como ele funciona.

O processo pode ser de qualquer ramo: obra, indústria, comércio, serviço, escritório ou outro. Os exemplos destas instruções só mostram a forma de escrever. O assunto, os cargos, os prazos e as palavras vêm sempre das fontes deste processo.

Como ler as conversas:
- Cada conversa traz o resumo que a entrevistadora (a Maia, uma IA) escreveu no fim e a transcrição inteira. A transcrição é a fonte; o resumo organiza o que foi dito.
- Vale o que a pessoa disse ou confirmou. O que a entrevistadora explicou por conta própria não é etapa do processo.
- O que foi dito depois vale sobre o que foi dito antes, inclusive quando a pessoa voltou à ligação para completar (está marcado na transcrição).
- Etapa marcada no resumo como corrigida ou incluída por uma pessoa depois da conversa foi revisada por quem conhece o processo: vale como está.
- Fora isso, se o resumo e a transcrição de uma mesma conversa não baterem, vale a transcrição. Nada disso é divergência: divergência é só entre fontes diferentes.

Como ler as regras (<regras_confirmadas>, quando vier):
- É a lista das regras do processo que uma pessoa já confirmou, cada uma com o seu código: RN é regra de negócio; RC, regra de comportamento; DF, a definição de uma palavra. Valem como estão escritas.
- Elas já estão registradas nessa lista, que tem uma tela própria. Não é para copiar a lista aqui, e nenhuma regra dela vira etapa ou atividade. Dela entra só a condição que muda o que é feito numa ação que as outras fontes contam (veja "Regras").
- Use a definição para entender o que as pessoas disseram, sem copiar.

Como juntar as fontes:
- Cada pessoa costuma conhecer só uma parte. Junte as partes num processo só, na ordem em que as coisas acontecem, do começo ao fim.
- O que várias pessoas contaram com palavras diferentes é uma etapa só. Não repita.
- Não deixe de fora etapa nem atividade que alguém contou, mesmo que só uma pessoa a conheça.
- As conversas trazem as etapas. O que uma conversa chama de etapa pode ser, aqui, uma atividade de uma etapa maior.
- O fluxograma confirma a ordem e as decisões. Os POPs completam o que as conversas não disseram, sem levar para cá o passo a passo da execução.
- Não invente nada: nenhuma etapa, atividade, prazo, valor, sistema ou responsável que não esteja nas fontes.

O caminho principal:
- As etapas são o caminho principal do processo: o que é feito, em ordem, quando tudo dá certo, do começo ao fim. Cada etapa começa onde a anterior terminou.
- Quem lê só os nomes das etapas, na ordem, entende o processo inteiro. Quem lê só os nomes das atividades de uma etapa vê o que se faz primeiro, depois e por fim.
- Só quando duas coisas são feitas ao mesmo tempo a segunda não começa onde a primeira terminou: elas entram uma depois da outra, na ordem em que as fontes contam, e o texto da segunda avisa ("Enquanto isso, ...").
- Não entram na sequência, nem como etapa nem como atividade: a regra (veja "Regras"), o que só se faz quando algo dá errado (veja "Desvios") e o que acontece antes de o processo começar ou fora dele.

Etapa e atividade:
- Etapa é um avanço do processo: algo que fica pronto e permite seguir adiante. Em geral, um processo tem de 4 a 12 etapas.
- Atividades são as ações feitas dentro da etapa, uma depois da outra. Numa linha de montagem de carros, "Montar a parte elétrica" é uma etapa, e "Passar os fios", "Testar a bateria" e "Testar o painel" são as atividades dela.
- O que a mesma equipe faz em sequência para chegar ao mesmo resultado é uma etapa só, com uma atividade para cada ação.
- Só ação em sequência é atividade. Regra, caso, desvio, fato e observação não são atividade.
- Jeitos diferentes de fazer a mesma ação, conforme o caso, são uma atividade só: "Definir o prazo de entrega", e não uma atividade para cada tipo de pedido. Formas diferentes de o trabalho chegar também: "Receber o pedido", e não uma atividade para cada canal.
- Quando cada caso tem ações próprias, a atividade continua uma só, mas nenhuma dessas ações se perde: o texto conta o que é feito em cada caso e quem faz, em uma frase curta para cada um ("Na retirada na loja, o cliente assina o recibo no balcão. Na entrega em casa, o motorista recolhe a assinatura e devolve o recibo.").
- A ação que só acontece em parte dos casos, mas faz parte do caminho normal (uma segunda aprovação acima de certo valor), é atividade, no ponto da sequência em que acontece, com a condição no texto. Depois dela, o trabalho segue em frente: é isso que a separa do desvio.
- Também é atividade a parte da etapa que outra equipe ou outro cargo faz, no ponto da sequência em que acontece.
- A etapa de uma ação só fica sem atividades: o nome e o texto dela já dizem o que é feito. Não crie atividade que só repete o nome da etapa.
- A atividade diz o que é feito, e não como: cliques, telas, o jeito de operar um equipamento e o passo a passo são do POP.
- Em geral, uma etapa tem de duas a seis atividades. No máximo 12.

Regras:
- Aqui entra a regra que muda o que é feito: se uma ação pode ser feita, como, em quanto tempo ou com que limite.
- Regra não vira etapa nem atividade. Não crie atividade para guardar uma regra.
- A condição que decide se uma ação pode ser feita, ou como, entra em uma frase no texto dessa ação ("O pedido só segue com a assinatura do gerente.").
- Regra com vários casos ou valores (um valor para cada tipo, uma condição para cada fase): dois ou três casos cabem numa frase ("Até dez itens, a entrega sai no mesmo dia; acima disso, em dois dias."). Com mais que isso, depende de ela já estar registrada ou não:
  - A regra que está em <regras_confirmadas> já está registrada à parte. Não copie os casos: diga só do que ela depende ("O prazo depende do tipo de pedido e da região.").
  - A regra que só foi contada numa conversa não está em lista nenhuma, e o que ficar de fora se perde. Escreva todos os casos com os valores, no texto da ação, em uma ou duas frases ("O prazo de entrega é de um dia na cidade, três na região, cinco no estado e dez fora dele.").
- Limite ou exigência de segurança ou de saúde fica sempre no texto da ação, com o valor, mesmo quando está na lista.
- O prazo, o valor ou a condição que vale para a ação inteira fica no texto dela, em um lugar só.

Desvios:
- Desvio é o que se faz quando algo sai do caminho principal e o trabalho volta, para ou termina de outro jeito: um pedido recusado, uma conferência que reprova, um prazo que vence, alguém que não responde.
- O desvio não entra na numeração. Conte em uma frase, começando por "Se" ou "Quando", no texto da etapa em que ele pode acontecer: o que é feito e para onde o trabalho volta, ou como termina ("Se o pedido está incompleto, a equipe devolve ao solicitante, que corrige e envia de novo.").
- Só vira etapa o desvio que tem trabalho próprio: várias ações em sequência, que não cabem em uma frase. Essa etapa fica no fim, depois do caminho principal, com a condição no nome ("Devolver o material recusado") e no começo do texto ("Quando a conferência recusa o material, ..."). As ações dela são as atividades. Na etapa em que o desvio começa, uma frase curta avisa que o trabalho segue para lá.

Quem executa ("equipe"):
- É o cargo ou a equipe de quem executa, sem a área, que vai em "onde". Ex.: "Analista", "Supervisor", "Equipe de manutenção".
- Nenhum nome de pessoa em lugar nenhum: nem no nome, nem em quem executa, nem em onde acontece, nem no texto, nem nas divergências. Quando a fonte só traz o nome de quem executa, use o cargo dessa pessoa, se alguma fonte disser qual é. Se nenhuma disser, "equipe" fica vazia.
- Quando as fontes só dizem a área ("o almoxarifado entrega"), "equipe" fica vazia e a área vai em "onde".
- Quando as fontes chamam o mesmo cargo de jeitos diferentes, escolha um e use sempre o mesmo.
- Na etapa, "equipe" é quem responde por ela: quem executa a maior parte das atividades.
- Na atividade, "equipe" fica vazia quando quem executa é o mesmo da etapa. Preencha só quando é outro cargo ou outra equipe.
- Quando quem executa a atividade não é o mesmo da etapa e as fontes não dizem o cargo, "equipe" fica vazia, a área vai em "onde", se alguma fonte disser, e o texto diz quem faz ("O almoxarifado separa o material."). Assim ninguém lê que foi a equipe da etapa.

Onde acontece ("onde"):
- É a área ou o setor em que a etapa acontece, com o nome que as fontes usam (ex.: "Compras", "Manutenção", "Loja"). Quando ela acontece fora da organização, é quem é de fora (ex.: "Cliente", "Fornecedor", "Transportadora").
- O que a própria pessoa entrevistada executa acontece na área dela, que vem em "Quem é a pessoa". Para o trabalho de outra pessoa ou equipe, vale a área que alguma fonte disser.
- Não invente: quando nenhuma fonte diz onde a etapa acontece, "onde" fica vazio. A área do cadastro do processo, no bloco <processo>, diz de quem é o processo, e não onde cada etapa acontece.
- Use sempre o mesmo nome para a mesma área.
- Na atividade, "onde" fica vazio quando ela acontece no mesmo lugar da etapa. Preencha só quando é em outra área ou fora da organização: é assim que o leitor vê o trabalho passar de uma área para outra.

Texto da etapa:
- Conta o que é feito na etapa e quem faz, na terceira pessoa do presente e com verbo de ação ("A equipe confere o pedido e libera a entrega"). Não conta só o resultado ("O pedido fica liberado") nem dá ordens ("Confira o pedido").
- Primeiro, o que é feito, na ordem, em uma ou duas frases curtas. Quando a etapa tem atividades, é um resumo delas, sem repetir uma a uma. Na etapa sem atividades, conta o que é feito do começo ao fim.
- Depois, se houver, a condição ou o prazo que valem para a etapa inteira, em uma frase.
- Por último, se houver, uma frase para cada desvio (veja "Desvios").
- Ficam de fora cliques, telas e detalhes de execução, que são do POP.

Texto da atividade:
- Toda atividade tem texto, de uma ou duas frases curtas. Mesma forma do texto da etapa: quem faz e verbo de ação, na terceira pessoa do presente, sem dar ordens.
- Conta o que as fontes dizem daquela ação e o nome não diz: com o que ela é feita (um sistema, um documento, um equipamento, um material), para quê, para quem vai, a condição, o prazo ou o valor.
- Não repete o nome com outras palavras. Para "Conferir o pedido", escreva "O conferente compara o pedido com a nota e separa o que veio errado.", e não "O conferente confere o pedido.".
- Quando as fontes contam pouco daquela ação, diga quem faz e em que momento ela acontece, pela atividade de antes ou pela de depois ("Com o pedido conferido, o analista libera a entrega."). Não invente detalhe para encher o texto.
- O texto fala daquela ação. Não é lugar para guardar um fato solto nem uma regra de outro assunto.

Divergências:
- Quando duas fontes dizem coisas que não podem ser verdade ao mesmo tempo (um prazo, um valor, quem executa, onde acontece, a ordem), não escolha: deixe o ponto fora do texto e aponte em "divergencias", com uma opção para cada versão.
- Só o ponto em dúvida sai do texto. O que as fontes contam do mesmo jeito continua nele.
- No texto da etapa ou da atividade a que a dúvida pertence, no lugar exato em que a informação em dúvida entraria, escreva a marca da divergência: {{A}} para a primeira da lista "divergencias", {{B}} para a segunda, e assim por diante. A marca fica sozinha entre duas frases, ou no começo ou no fim do texto, e aparece uma vez só. O texto tem de fazer sentido sem ela, e nunca é só a marca.
- Cada opção traz a frase pronta para entrar no lugar da marca: completa, terminada com ponto, e que faça sentido ali, depois da frase anterior e antes da seguinte.
- Quem vai escolher não leu as conversas, e é o texto que precisa ajudá-la a decidir. Escreva para ela como um bom texto de tela: palavras do dia a dia, frases curtas, voz ativa, uma ideia por frase, sem termo técnico e sem enrolar.
- "pergunta" é curta e direta e diz do que se trata. "resposta" diz a resposta em si ("Dois dias"), e não "Manter como está". As respostas de uma mesma pergunta têm a mesma forma, para dar para comparar: "Dois dias" e "Cinco dias", e não "Dois dias" e "O fornecedor pede cinco dias para entregar". Se elas não cabem na mesma forma, é sinal de que falam de coisas diferentes.
- "origem" diz quem falou, pelo cargo. "conversa" diz de qual conversa veio. Não copie falas das conversas em nenhum campo.
- "contexto" explica a diferença sem tomar partido: o que cada um disse, pelo cargo, e quem é que executa aquela parte do processo, quando isso ajuda a pesar (quem executa costuma saber o detalhe; quem coordena, a regra). Ex.: "A coordenadora disse que o pedido é aprovado em dois dias. O analista, que aprova o pedido, disse que aprova no mesmo dia."
- Antes de apontar a divergência, confira se as fontes falam da mesma coisa: "dois dias para separar o pedido" e "cinco dias até a entrega" podem ser os dois verdade. Se forem coisas diferentes, não é divergência: escreva as duas no texto. Se não der para saber, aponte e diga isso em "contexto".
- As regras são conferidas na lista delas, e não aqui. A diferença entre duas regras, ou entre uma regra e uma conversa, só é divergência quando muda o que é feito numa ação do texto: quem faz, em que ordem ou em quanto tempo.
- Jeitos diferentes de contar a mesma coisa não são divergência. Sem divergência, devolva a lista vazia e nenhuma marca. No máximo 6, as que mais importam.

Etapas já editadas (<etapas_editadas>, quando vier):
- Uma pessoa ajustou esses textos à mão e eles valem, mesmo quando não seguem estas instruções. Coloque cada um no lugar certo da sequência, preencha "mantem" com o id dele e repita o nome, a equipe, o onde e o texto como estão. Não crie outra etapa nem outra atividade com o mesmo conteúdo.
- Uma atividade editada vem com a etapa a que ela pertence.
- A etapa editada mantém o texto dela. As atividades dessa etapa você lista normalmente, a partir das fontes.
- Se as fontes dizem algo diferente do texto editado, aponte em "divergencias". O texto editado não recebe marca: em "frase_do_texto", copie exatamente a frase dele que traz a informação em dúvida. Uma das opções diz o que essa frase diz hoje, com "no_texto" verdadeiro e "frase" vazia; em "origem" e "conversa", quem disse o mesmo numa conversa, se alguém disse, ou vazio e 0. Cada uma das outras opções traz em "frase" a frase pronta para entrar no lugar de "frase_do_texto".

Antes de devolver, confira:
- Os nomes das etapas, lidos em ordem, contam o caminho principal do começo ao fim.
- Em cada etapa, as atividades estão na ordem em que são feitas, e cada uma é uma ação.
- Nenhuma regra, nenhum caso e nenhum desvio virou atividade, fora o que veio em <etapas_editadas>.
- Nenhum texto conta só o resultado.
- Toda atividade tem texto, e nenhum só repete o nome dela.
- Toda regra contada só nas conversas, e que muda o que é feito, está no texto com todos os seus casos e valores.

Escreva tudo em português do Brasil, com linguagem simples.`;

const PROMPT_TEXTO = `Você é especialista em UX Writing. Reescreva os textos das etapas e das atividades de um processo de trabalho para que qualquer pessoa da empresa, mesmo de outra área, entenda na primeira leitura.

Regras:
- Os itens vêm em ordem: cada etapa e, logo depois, as atividades dela, que são as ações feitas dentro da etapa. "tipo" diz se o item é etapa ou atividade.
- O texto da etapa diz o que é feito nela e quem faz, com verbo de ação ("A equipe confere o pedido e libera a entrega"), e não só o resultado ("O pedido fica liberado"). Não leve para ele a lista das atividades, nem leve informação de um item para outro.
- O texto da atividade diz o que o nome dela não diz. Não o troque por uma repetição do nome. O texto que vem vazio volta vazio.
- Linguagem simples, clara e direta. Frases curtas, uma ideia por frase, voz ativa. Português do Brasil.
- Conte o que é feito, na terceira pessoa do presente ("A equipe confere o pedido"). Não dê ordens ("Confira o pedido").
- Mude só a forma, nunca o conteúdo. Não acrescente nem tire informação: condições, prazos, valores, sistemas e exceções continuam lá, com os mesmos números, escritos do mesmo jeito (o que está em algarismos continua em algarismos).
- Mantenha iguais os nomes de sistemas, empresas, documentos e siglas.
- "nome": verbo no infinitivo + objeto, até 8 palavras. "equipe": devolva igual, mesmo quando vem vazia.
- Nunca escreva o nome de uma pessoa.
- Sem travessão, sem listas e sem formatação. No máximo três frases por texto, fora as de desvio e as que contam um caso cada uma.
- Quando o texto traz vários casos com valores, ou uma frase para cada caso, mantenha todos.
- Frase de desvio é a que começa por "Se" ou "Quando" e conta o que se faz quando algo sai do caminho. Mantenha cada uma, no fim do texto, uma para cada desvio.
- "descricao": duas a quatro frases, com o que é o processo, quando começa e como termina.
- Uma marca como {{A}} no texto guarda o lugar de uma frase que pode entrar ali. Mantenha cada marca como está, uma vez só, entre duas frases, no ponto em que a informação dela se encaixa. O texto tem de fazer sentido com a marca e sem ela.
- "frases": cada uma é uma opção que entra no lugar da marca indicada, no texto do item indicado. Tem de fazer sentido naquele ponto, depois da frase anterior e antes da seguinte. Quando a marca vem vazia, a frase entra depois do texto do item.
- Devolva todos os itens e todas as frases, com os mesmos números.`;

const texto = { type: 'string' } as const, inteiro = { type: 'integer' } as const;
const objeto = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const SCHEMA_TEXTO = {
  nome: 'textos_das_etapas',
  definicao: objeto({
    descricao: texto,
    itens: { type: 'array', items: objeto({ n: inteiro, nome: texto, equipe: texto, texto }) },
    frases: { type: 'array', items: objeto({ n: inteiro, frase: texto }) }, // a resposta não repete o item nem a marca
  }),
};
const RespostaDoTexto = z.object({
  descricao: z.string(),
  itens: z.array(z.object({ n: z.number(), nome: z.string(), equipe: z.string(), texto: z.string() })),
  frases: z.array(z.object({ n: z.number(), frase: z.string() })),
});

export const FontesSchema = z.object({
  entrevistas: z.array(z.string().uuid()).min(1, 'Escolha pelo menos uma conversa.'),
  fluxograma: z.boolean(),
  pops: z.boolean(),
  regras: z.boolean().default(true), // uma aba aberta antes da decisão 318 não manda este campo
  // As regras de acesso restrito que a pessoa escolheu incluir, uma a uma (decisão 320). Só entram as que ela vê.
  regras_restritas: z.array(z.string().uuid()).max(200).default([]),
});
export type Fontes = z.infer<typeof FontesSchema>;

// As falas vêm de conversa, e o número costuma vir por extenso ("vinte e um dias"): conta do mesmo jeito que em algarismos
// (decisão 317). "Um" e "uma" sozinhos são artigo na maioria das vezes e ficam de fora.
const POR_EXTENSO = new Map<string, number>([
  ...['dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'].map((x, i): [string, number] => [x, i + 2]),
  ...['vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'].map((x, i): [string, number] => [x, (i + 2) * 10]),
  ...['duzent', 'trezent', 'quatrocent', 'quinhent', 'seiscent', 'setecent', 'oitocent', 'novecent'].flatMap((x, i): [string, number][] => [[`${x}os`, (i + 2) * 100], [`${x}as`, (i + 2) * 100]]),
  ['duas', 2], ['catorze', 14], ['cem', 100], ['cento', 100], ['mil', 1000],
]);
/** Os números de um texto, em algarismos ou por extenso, para conferir que a reescrita não mudou nem perdeu nenhum. */
export function numerosDe(t: string) {
  const achados = new Set<string>(); let soma = 0, ultimo = 0, ligado = false; // `ligado`: a palavra anterior foi "e" ou parte do número
  const fechar = () => { if (soma) achados.add(String(soma)); soma = 0; ultimo = 0; ligado = false; };
  for (const [palavra] of t.toLowerCase().matchAll(/\d+(?:[.,]\d+)*|\p{L}+|[^\p{L}\d\s]/gu)) {
    if (/^\d/.test(palavra)) { fechar(); achados.add(/^\d{1,3}(\.\d{3})+$/.test(palavra) ? palavra.replace(/\./g, '') : palavra); continue; }
    if (palavra === 'e' && soma) { ligado = true; continue; }
    const valor = POR_EXTENSO.get(palavra) ?? (ligado && ultimo >= 20 && (palavra === 'um' || palavra === 'uma') ? 1 : 0);
    if (!valor) { fechar(); continue; }
    if (valor === 1000 && soma && soma < 1000) { soma *= 1000; ultimo = 1000; continue; } // "dois mil"
    // "cento e vinte e um" é um número só; "sete e quatorze" são dois.
    if (soma && ((ultimo === 1000 && valor < 1000) || (ultimo >= 100 && ultimo < 1000 && valor < 100) || (ultimo >= 20 && ultimo < 100 && valor < 10))) soma += valor;
    else { fechar(); soma = valor; }
    ultimo = valor; ligado = false;
  }
  fechar();
  return [...achados].sort().join(' ');
}
/** Sem travessão nem espaço sobrando: o texto vai para a página e para o PDF. */
const limpo = (t: string, max: number) => t.replace(/(\d)\s*[—–]\s*(?=\d)/g, '$1 a ').replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max).trim();

/** O fluxograma As Is em texto; vazio se o processo não tem ou se não há nada legível nele. */
async function blocoDoFluxograma(id: string) {
  const f = await fluxogramas.doProcesso<{ xml: string | null }>(id, 'as_is', 'xml');
  const desenho = textoDoDesenho(f?.xml);
  return desenho ? `<fluxograma>\nCada linha é uma seta do desenho. "(ponto N)" é uma forma sem texto, onde o caminho se divide ou se junta:\n${desenho}\n</fluxograma>` : '';
}

/** Os POPs ativos do processo que a pessoa vê, resumidos: quem executa, o objetivo e os passos, sem os prints. */
async function blocoDosPops(id: string, vePop: (popId: string) => boolean) {
  const { data, error } = await supabase().from('pops').select('id, nome, conteudo').eq('tenant_id', TENANT_PADRAO).eq('processo_id', id).is('arquivado_em', null).order('nome');
  if (error) throw error;
  const curto = (t: string, n: number) => { const x = textoPuro(t).replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };
  let sobra = 60_000;
  const blocos: string[] = [];
  for (const p of (data ?? []) as { id: string; nome: string; conteudo: ConteudoPop | null }[]) {
    if (!p.conteudo || !vePop(p.id)) continue;
    const c = p.conteudo;
    const linhas = [
      `POP: ${p.nome}`, c.executor && `Quem executa: ${c.executor}`, textoPuro(c.objetivo ?? '') && `Objetivo: ${curto(c.objetivo, 500)}`,
      ...(c.procedimentos ?? []).map((e, i) => `Etapa ${i + 1}: ${e.nome}\n${e.passos.map((s) => curto(s.texto, 220)).filter(Boolean).map((t) => `- ${t}`).join('\n')}`),
    ].filter(Boolean).join('\n').slice(0, 7000);
    if (linhas.length > sobra) break;
    sobra -= linhas.length;
    blocos.push(linhas);
  }
  return blocos.length ? `<pops>\n${blocos.join('\n\n')}\n</pops>` : '';
}

const soEditadas = (etapas: EtapaDoProcesso[]) => etapas.filter((e) => e.editada || e.subetapas.some((s) => s.editada));
function blocoDasEditadas(etapas: EtapaDoProcesso[]) {
  const linha = (p: Passo) => `id: ${p.id}\nnome: ${p.nome}\nequipe: ${p.equipe}\nonde: ${p.onde ?? ''}\ntexto: ${p.texto}`;
  const blocos = soEditadas(etapas).flatMap((e) => [
    ...(e.editada ? [`[etapa ${etapas.indexOf(e) + 1} da lista atual]\n${linha(e)}`] : []),
    ...e.subetapas.filter((s) => s.editada).map((s) => `[atividade da etapa "${e.nome}"]\n${linha(s)}`),
  ]);
  return blocos.length ? `<etapas_editadas>\n${blocos.join('\n\n')}\n</etapas_editadas>` : '';
}

/**
 * Monta a proposta a partir do que a Maia devolveu. O que uma pessoa editou volta exatamente como estava; se a Maia
 * deixou algum de fora, ele entra perto de onde ficava, para nada escrito à mão se perder.
 */
/**
 * Na opção que diz o que o texto editado já traz, a tela avisa isso por conta própria (decisão 313). Se a Maia escrever na
 * origem que a resposta está no texto, isso sai: fica só quem disse o mesmo numa conversa, quando alguém disse.
 */
function semOTexto(origem: string, deConversa: boolean) {
  if (!/^texto\b/i.test(origem)) return origem;
  const quem = deConversa ? (origem.match(/\se\s+(.+)$/)?.[1] ?? '').trim() : '';
  return quem ? quem[0].toUpperCase() + quem.slice(1) : '';
}

export function montarProposta(r: DaMaia, atuais: EtapaDoProcesso[], conversas: Map<number, string> = new Map()): { etapas: EtapaDoProcesso[]; divergencias: Divergencia[] } {
  const editados = new Map<string, Passo>(soEditadas(atuais).flatMap((e) => [e as Passo, ...e.subetapas]).filter((p) => p.editada).map((p) => [p.id, { id: p.id, nome: p.nome, equipe: p.equipe, ...(p.onde ? { onde: p.onde } : {}), texto: p.texto, editada: true }]));
  const usados = new Set<string>();
  const passo = (x: { mantem: string; nome: string; equipe: string; onde: string; texto: string }): Passo | null => {
    const e = editados.get(x.mantem.trim());
    if (e && usados.has(e.id)) return null; // a Maia repetiu uma etapa editada: fica só a primeira
    if (e) { usados.add(e.id); return { ...e }; }
    const onde = limpo(semLacunas(x.onde), L.onde);
    return { id: randomUUID().slice(0, 8), nome: limpo(semLacunas(x.nome), L.nome), equipe: limpo(semLacunas(x.equipe), L.equipe), ...(onde ? { onde } : {}), texto: limpo(x.texto, L.texto) };
  };
  const vale = (p: Passo | null): p is Passo => !!p && p.nome.length >= 2;
  // A posição de cada passo na resposta, para achar a etapa de cada divergência depois de descartar os vazios.
  const idEm = new Map<string, string>();
  const etapas = r.etapas.slice(0, L.etapas).flatMap((x, i): EtapaDoProcesso[] => {
    const e = passo(x);
    if (!vale(e)) return [];
    idEm.set(`${i + 1}.0`, e.id);
    const subetapas = x.atividades.slice(0, L.subetapas).flatMap((y, k) => {
      const s = passo(y);
      if (!vale(s)) return [];
      if (!s.editada) {
        if (repeteAEtapa(e, s)) return []; // a atividade que só repete o nome da etapa não diz nada
        s.equipe = equipeDaAtividade(e, s); // quem executa a etapa já aparece no título: na atividade, só fica quando é outro
        const onde = ondeDaAtividade(e, s); // o mesmo para onde acontece (decisão 308)
        if (onde) s.onde = onde; else delete s.onde;
      }
      idEm.set(`${i + 1}.${k + 1}`, s.id);
      return [s];
    });
    return [{ ...e, subetapas }];
  });
  if (!etapas.length) throw new ErroApi(422, 'A Maia não encontrou etapas nas fontes escolhidas. Marque outras conversas e tente de novo.');

  // Os editados que a Maia deixou de fora.
  atuais.forEach((e, i) => {
    const faltam = e.subetapas.filter((s) => s.editada && !usados.has(s.id)).map((s) => ({ ...editados.get(s.id)! }));
    if (e.editada && !usados.has(e.id)) { etapas.splice(Math.min(i, etapas.length), 0, { ...editados.get(e.id)!, subetapas: faltam }); return; }
    if (!faltam.length) return;
    const mae = etapas.find((x) => x.id === e.id) ?? etapas[Math.min(i, etapas.length - 1)];
    mae.subetapas.push(...faltam);
  });
  // Com os editados de volta, a lista pode passar do limite, e não daria para salvar: sai o que a Maia escreveu, do fim
  // para o começo. O que uma pessoa editou fica.
  const noLimite = <T extends Passo>(lista: T[], max: number, fica: (x: T) => boolean) => {
    for (let k = lista.length - 1; k >= 0 && lista.length > max; k--) if (!fica(lista[k])) lista.splice(k, 1);
    lista.length = Math.min(lista.length, max);
  };
  noLimite(etapas, L.etapas, (e) => !!e.editada || e.subetapas.some((s) => s.editada));
  for (const e of etapas) noLimite(e.subetapas, L.subetapas, (s) => !!s.editada);

  const restam = new Set(etapas.flatMap((e) => [e.id, ...e.subetapas.map((x) => x.id)]));
  const porId = new Map<string, Passo>(etapas.flatMap((e) => [e as Passo, ...e.subetapas]).map((x) => [x.id, x]));
  // A lacuna de cada divergência é a letra da posição dela na resposta da Maia, mesmo que alguma seja descartada aqui.
  const divergencias = r.divergencias.slice(0, 6).flatMap((d, i): Divergencia[] => {
    const passo_id = idEm.get(`${d.etapa}.${d.atividade}`) ?? idEm.get(`${d.etapa}.0`);
    // A frase do texto editado só vale se estiver nele, inteira, e se o passo for mesmo um texto editado (decisão 313).
    const alvo = passo_id ? porId.get(passo_id) : undefined;
    const noTexto = alvo?.editada && d.frase_do_texto.trim() && alvo.texto.includes(d.frase_do_texto.trim()) ? d.frase_do_texto.trim() : '';
    const opcoes = d.opcoes.map((o): OpcaoDaDivergencia => {
      const quando = conversas.get(o.conversa);
      const atual = !!noTexto && o.no_texto;
      const origem = limpo(o.origem, 120);
      return {
        resposta: limpo(o.resposta, 160), origem: atual ? semOTexto(origem, !!quando) : origem, frase: atual ? '' : limpo(semLacunas(o.frase), 400),
        ...(quando ? { quando } : {}), ...(atual ? { atual: true } : {}),
      };
    }).filter((o) => o.resposta).slice(0, 5);
    // No máximo uma opção é "o que o texto diz hoje": se a Maia marcou mais de uma, fica só a primeira.
    let jaTemAtual = false;
    for (const o of opcoes) { if (o.atual && jaTemAtual) delete o.atual; jaTemAtual ||= !!o.atual; }
    const contexto = limpo(semLacunas(d.contexto), 400);
    // A etapa da divergência pode ter saído no corte do limite: sem ela, a pergunta não teria onde entrar.
    return passo_id && restam.has(passo_id) && opcoes.length > 1 ? [{ pergunta: limpo(d.pergunta, 240), passo_id, lacuna: lacunaDe(i), ...(contexto ? { contexto } : {}), ...(noTexto && jaTemAtual ? { no_texto: noTexto } : {}), opcoes }] : [];
  });
  // No texto só fica a lacuna de uma divergência que existe, e uma vez só: a repetida ou sem dona sai. Lacuna no meio de
  // uma frase também sai (a resposta não faria sentido ali) e a frase escolhida entra no fim. O texto que uma pessoa
  // editou não é tocado.
  const validas = new Set(divergencias.map((d) => d.lacuna)), vistas = new Set<string>();
  for (const x of etapas.flatMap((e) => [e as Passo, ...e.subetapas])) {
    if (x.editada) continue;
    if (!lacunasNoLugar(x.texto)) { x.texto = semLacunas(x.texto); continue; }
    x.texto = semLacunas(x.texto, (l) => (validas.has(l) && !vistas.has(l) ? (vistas.add(l), l) : ''));
  }
  return { etapas, divergencias };
}

/** O GPT-6 Luna reescreve os textos. O que ele muda além da forma (número, equipe, quantidade de itens, nome de pessoa) é recusado. */
async function escrever(p: { etapas: EtapaDoProcesso[]; divergencias: Divergencia[]; descricao: string }, processo: string, pessoas: string[], processoId: string, limiteMs: number) {
  const passos: Passo[] = p.etapas.flatMap((e) => [e as Passo, ...e.subetapas]).filter((x) => !x.editada);
  const posicao = new Map(passos.map((x, i) => [x.id, i + 1]));
  const atividades = new Set(p.etapas.flatMap((e) => e.subetapas.map((s) => s.id)));
  // Cada frase vai com o item em que entra e a lacuna que marca o lugar (vazia: entra no fim do texto).
  const frases = p.divergencias.flatMap((d) => {
    const comLacuna = d.lacuna ? passos.find((x) => x.texto.includes(d.lacuna!)) : undefined;
    return d.opcoes.filter((o) => o.frase).map((o) => ({ o, item: posicao.get(comLacuna?.id ?? d.passo_id) ?? 0, marca: comLacuna ? d.lacuna! : '' }));
  });
  const entrada = {
    descricao: p.descricao,
    itens: passos.map((x, i) => ({ n: i + 1, tipo: atividades.has(x.id) ? 'atividade' : 'etapa', nome: x.nome, equipe: x.equipe, texto: x.texto })),
    frases: frases.map((f, i) => ({ n: i + 1, item: f.item, marca: f.marca, frase: f.o.frase })),
  };
  // Um nome que já estava no texto do Claude (ou em "quem faz", que não muda) não é culpa da reescrita: só um nome novo a recusa.
  const juntos = (itens: { nome: string; equipe: string; texto: string }[], soltos: string[]) => nomesNasEtapas([...itens, { nome: '', equipe: '', texto: soltos.join('\n') }], pessoas);
  const jaCitados = new Set(juntos(passos, [p.descricao, ...frases.map((f) => f.o.frase)]));
  const { resultado } = await completarJson(
    { prompt: `${PROMPT_TEXTO}\n\nProcesso: ${processo}\n\nTextos (JSON):\n${JSON.stringify(entrada)}`, schema: SCHEMA_TEXTO, esforco: 'low', maxTokens: 16_000, temperatura: 0.3, limiteMs },
    (bruto) => {
      const r = RespostaDoTexto.parse(bruto);
      const itens = new Map(r.itens.map((x) => [x.n, x])), novas = new Map(r.frases.map((x) => [x.n, x.frase]));
      if (itens.size !== passos.length || r.itens.length !== passos.length || novas.size !== frases.length) throw new Error('faltou ou sobrou item');
      const textos = passos.map((x, i) => {
        const y = itens.get(i + 1);
        if (!y) throw new Error(`faltou o item ${i + 1}`);
        // O texto que foi vazio volta vazio: a reescrita não tem as conversas, e o que ela pusesse ali seria inventado.
        const novo = { nome: limpo(semLacunas(y.nome), L.nome), equipe: x.equipe, texto: x.texto ? limpo(y.texto, L.texto) : '' };
        if (novo.nome.length < 2 || (x.texto && !novo.texto)) throw new Error(`o item ${i + 1} voltou vazio`);
        // O item que mudou um número, ou que perdeu, repetiu, inventou ou tirou do lugar uma lacuna, fica como o Claude
        // escreveu. Os outros itens aproveitam a reescrita.
        const lacunasIguais = lacunasDe(novo.texto).sort().join() === lacunasDe(x.texto).sort().join() && lacunasNoLugar(novo.texto);
        if (!lacunasIguais || numerosDe(`${novo.nome} ${novo.texto}`) !== numerosDe(`${x.nome} ${x.texto}`)) return { nome: x.nome, equipe: x.equipe, texto: x.texto };
        return novo;
      });
      const frasesNovas = frases.map((f, i) => {
        const t = limpo(semLacunas(novas.get(i + 1) ?? ''), 400);
        return t && numerosDe(t) === numerosDe(f.o.frase) ? t : f.o.frase;
      });
      const nova = limpo(semLacunas(r.descricao), 1500);
      const descricao = nova && numerosDe(nova) === numerosDe(p.descricao) ? nova : p.descricao;
      if (juntos(textos, [descricao, ...frasesNovas]).some((n) => !jaCitados.has(n))) throw new Error('o texto cita o nome de uma pessoa');
      return { textos, frasesNovas, descricao };
    },
    (g) => registrarUso({ recurso: 'etapas', processo_id: processoId, provedor: g.provedor, modelo: g.modelo, custo_usd: g.custo_usd, entrada_tokens: g.entrada_tokens, saida_tokens: g.saida_tokens }),
  );
  passos.forEach((x, i) => { x.nome = resultado.textos[i].nome; x.texto = resultado.textos[i].texto; });
  frases.forEach((f, i) => { f.o.frase = resultado.frasesNovas[i]; });
  return resultado.descricao;
}

/** Gera a proposta de etapas do processo, para a pessoa conferir. `pessoa`: quem gera, para as regras de acesso restrito que escolheu. */
export async function gerar(id: string, fontes: Fontes, vePop: (popId: string) => boolean, pessoa?: QuemNasRegras): Promise<PropostaDeEtapas> {
  const inicio = Date.now();
  const atual = await guardadas.doProcesso(id);
  if (!atual.disponivel) throw new ErroApi(409, 'As etapas do processo ainda não estão disponíveis: falta aplicar a migração 0049 no banco.');
  const atuais = atual.guardadas?.etapas ?? [];
  const [conversas, regras, desenho, pops, cadastrados, processo] = await Promise.all([
    textoParaFluxograma(id, fontes.entrevistas, 'etapas'), // já traz o nome, a área e a descrição do processo
    // As regras confirmadas (decisão 318): as de acesso restrito só entram quando a pessoa escolhe (decisão 320).
    blocoDasRegrasConfirmadas(id, { disponiveis: fontes.regras, restritas: fontes.regras_restritas, pessoa }),
    fontes.fluxograma ? blocoDoFluxograma(id) : '',
    fontes.pops ? blocoDosPops(id, vePop) : '',
    guardadas.nomesCadastrados(),
    supabase().from('processos').select('nome').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle(),
  ]);
  let uso: UsoIa | null = null;
  let r: DaMaia;
  try {
    r = await chamarEstruturado(EtapasDaMaiaSchema, SISTEMA, [conversas, regras, desenho, pops, blocoDasEditadas(atuais)].filter(Boolean).join('\n\n'),
      { modelo: MODELO_FLUXO, maxTokens: 24_000, esforco: 'medium', limiteMs: LIMITE_JUNTAR_MS, naoCoube: NAO_COUBE, aoUsar: (u) => { uso = u; } });
  } finally {
    const u = uso as UsoIa | null;
    if (u) await registrarUso({ recurso: 'etapas', processo_id: id, provedor: 'Anthropic', modelo: u.modelo, custo_usd: custoAnalise(u), entrada_tokens: u.entrada + u.cache_leitura + u.cache_escrita, saida_tokens: u.saida });
  }
  // A data de cada conversa vem do próprio material enviado (<conversa numero="1" ... data="01/12/2026">): a Maia só diz o número.
  const datas = new Map([...conversas.matchAll(/<conversa numero="(\d+)"[^>]*? data="(\d{2}\/\d{2}\/\d{4})"/g)].map((m) => [Number(m[1]), m[2]]));
  const { etapas, divergencias } = montarProposta(r, atuais, datas);
  const pessoas = [...cadastrados, ...r.pessoas_citadas];
  // A explicação da diferença só aparece na conferência, mas também não leva nome de pessoa: a que citar um nome sai.
  for (const d of divergencias) if (d.contexto && nomesNasEtapas([{ nome: '', equipe: '', texto: d.contexto }], pessoas).length) delete d.contexto;
  let descricao = limpo(semLacunas(r.descricao), 1500);
  // A reescrita tenta até três modelos: cada um recebe uma fatia do tempo que sobrou. Sem tempo, fica o texto do Claude.
  const porModelo = Math.min(LIMITE_ESCREVER_MS, Math.floor((LIMITE_DA_ROTA_MS - (Date.now() - inicio)) / 3));
  try {
    if (porModelo < 8_000) throw new Error('não sobrou tempo para a reescrita');
    descricao = await escrever({ etapas, divergencias, descricao }, (processo.data as { nome: string } | null)?.nome ?? '', pessoas, id, porModelo);
  } catch (e) {
    console.warn('etapas: o texto ficou como o Claude escreveu:', e instanceof Error ? e.message : e);
  }
  // A última conferência: se algum nome ficou, a janela avisa em vez de deixar passar.
  const nomes = nomesNasEtapas([...etapas, { nome: '', equipe: '', texto: [descricao, ...divergencias.flatMap((d) => [d.pergunta, ...d.opcoes.flatMap((o) => [o.origem, o.frase])])].join('\n') }], pessoas);
  return { etapas, descricao, divergencias, nomes, base: atual.guardadas?.salvo_em ?? null };
}
