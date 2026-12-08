# Modelo de cobrança: estudo

Estudo de 08/12/2026, pedido pelo Rafael para quando o INCFlow for vendido a várias empresas (ver `docs/multitenant.md`). **Ainda não é decisão:** os valores são exemplos para discutir, e nada no sistema foi mudado.

## Resumo

- **Recomendado: faixas de usuários (modelo 2)**, contando só quem edita ou gerencia, com leitores sem custo dentro de um limite alto e um pacote de créditos da Maia já incluído em cada plano.
- **A IA é cobrada à parte, em créditos**, em todos os modelos: é o único custo que cresce de verdade com o uso.
- Mensalidade fixa (modelo 1) e cobrança por usuário (modelo 3) ficam registradas abaixo como alternativas, com os casos em que valeriam mais.

## De onde vem o custo

O custo que cresce é o uso da Maia, não a quantidade de usuários. Quem só lê processos e POPs custa quase nada (hospedagem, banco, e-mail).

**Entrevistas reais concluídas (banco de produção, 08/12/2026, só as com mais de 2 minutos):**

| Tipo | Entrevistas | Duração média | Mediana | Maior | Custo médio |
|---|---|---|---|---|---|
| Mapeamento de processo | 11 | 13,6 min | 12,6 min | 30,1 min | US$ 0,85 |
| Regras de negócio | 3 | 9,4 min | 10,8 min | 10,9 min | US$ 0,52 |

Composição do custo de uma entrevista:

- **Ligação (GPT-Live 1.1):** US$ 0,05 por minuto ativo; é a maior parte.
- **Análise ao final (Claude):** US$ 0,05 a 0,15 por entrevista.
- **Consultas durante a conversa:** cerca de US$ 0,004 cada.

Com tudo somado, o **minuto de entrevista custa cerca de US$ 0,06**, algo como **R$ 0,35 a R$ 0,40** com o dólar entre R$ 5,50 e R$ 6 (câmbio é suposição).

**Ainda não medido:** o custo das outras funções de IA (gerar POP e fluxograma a partir da gravação, transcrição no AssemblyAI, IA de texto) e da infraestrutura por cliente (Vercel, Supabase, Backblaze). Precisa ser medido antes de fechar os preços.

## Os três modelos

| Modelo | Viável? | Ponto forte | Ponto fraco |
|---|---|---|---|
| 1. Mensalidade fixa | Sim, porque usuário custa pouco | Simples de vender; a empresa cadastra todo mundo sem medo | Uma empresa de 15 pessoas paga igual a uma de 800; o suporte cresce e a receita não |
| 2. Faixas de usuários | Sim | Preço acompanha o tamanho do cliente; previsível para os dois lados | Atrito na virada de faixa |
| 3. Por usuário | Sim | Receita cresce junto com o cliente; fácil de entender | A empresa economiza cadastro, e POP que pouca gente lê perde valor |

### 1. Mensalidade fixa

Um valor por mês, sem limite de usuários.

- **Vale mais quando:** o público é de empresas pequenas (até uns 20 usuários) e a venda precisa ser simples. Dois ou três planos fixos, diferenciados por créditos e número de organizações, resolvem.
- **Risco:** o cliente grande paga o mesmo que o pequeno, mas gera mais suporte, mais armazenamento de gravações e mais pedidos.

### 2. Faixas de usuários (recomendado)

Detalhado na próxima seção.

### 3. Por usuário

Um valor por usuário por mês (por exemplo, R$ 8,90 a R$ 11,90).

- **Vale mais quando:** a venda é para grandes empresas, com contrato anual e desconto por volume. Compradores corporativos esperam esse formato.
- **Risco:** o valor da plataforma depende de toda a operação consultar processos e POPs. Se cada leitor custa, o gestor cadastra só os líderes e o produto fica menos útil, o que aumenta o cancelamento.
- **Se for adotado:** manter leitores sem custo e cobrar só quem edita.

## Faixas de usuários em detalhe

### Quem conta como usuário

| Perfil | Conta na faixa? | Por quê |
|---|---|---|
| Administrador, Gestor, Editor | Sim | Criam e mantêm processos, POPs e entrevistas: é quem extrai mais valor |
| Leitor (só consulta processos e POPs publicados) | Não, até o limite do plano | Leitura custa quase nada e espalha o uso pela empresa |
| Entrevistado convidado só para uma entrevista | Não | O custo dele já está no crédito da entrevista |

### Planos de exemplo

Valores para discussão, a validar com custo de infraestrutura, impostos e mercado.

| | Essencial | Equipe | Empresa | Corporativo |
|---|---|---|---|---|
| **Mensalidade** | R$ 390 | R$ 990 | R$ 2.490 | Sob consulta |
| Quem edita ou gerencia | Até 5 | Até 20 | Até 60 | Acima de 60 |
| Leitores | Até 50 | Até 300 | Sem limite | Sem limite |
| Organizações | 1 | Até 3 | Até 10 | Sem limite |
| Créditos da Maia por mês | 120 | 400 | 1.200 | Negociado |
| Equivale a (entrevistas de ~13 min) | ~9 | ~30 | ~90 | |
| Suporte | E-mail | E-mail, prioridade | Atendimento dedicado | Contrato com SLA |

Comparação com a cobrança por usuário: no plano Equipe, 20 editores e 300 leitores a R$ 9,90 por usuário dariam R$ 3.168 por mês, contra R$ 990 na faixa. A faixa fica mais barata para quem tem muitos leitores, que é justamente quem mais aproveita os POPs.

### Créditos da Maia

- **Unidade que o cliente entende:** 1 crédito = 1 minuto de entrevista com a Maia. As outras funções de IA (gerar POP pela gravação, fluxograma, transcrição) ganham um valor fixo em créditos depois de medidas.
- **Carteira da empresa, não do usuário.** O administrador pode limitar o gasto por organização. Crédito individual vira burocracia de reembolso.
- **Créditos do plano** renovam todo mês e não acumulam.
- **Créditos avulsos** (exemplo: 100 créditos por R$ 149) valem por 12 meses e são usados depois dos do plano.
- **Margem:** o crédito custa cerca de R$ 0,36 e sai a R$ 1,49 no avulso, cerca de 4 vezes. A margem cobre câmbio, impostos, entrevistas refeitas e o armazenamento das gravações.

Custo dos créditos incluídos em cada plano (a R$ 0,36 por crédito, se o cliente usar tudo):

| Plano | Mensalidade | Créditos incluídos | Custo de IA | Fatia da mensalidade |
|---|---|---|---|---|
| Essencial | R$ 390 | 120 | ~R$ 43 | ~11% |
| Equipe | R$ 990 | 400 | ~R$ 144 | ~15% |
| Empresa | R$ 2.490 | 1.200 | ~R$ 432 | ~17% |

Fora da IA ainda saem impostos (no Simples, de 6% a 15%, conforme o anexo e o faturamento), taxa do meio de pagamento (3% a 5%) e infraestrutura.

### Margem no crédito

O cliente compra crédito em reais e a margem está embutida no preço do crédito: ele nunca paga o custo da IA, e sim um valor acima dele.

**Custo real de 1 crédito (1 minuto de entrevista):**

| Item | Valor |
|---|---|
| Custo da IA por minuto (médio, entrevistas reais) | US$ 0,065 |
| Dólar de referência | R$ 5,80 (suposição) |
| IOF e spread do cartão internacional (pagamento à OpenAI e à Anthropic) | +5,5% |
| Folga para entrevistas refeitas, análise refeita e gravações guardadas | +10% |
| **Custo por crédito** | **R$ 0,44** |

**Quanto sobra em cada preço de crédito** (descontando 10% de impostos e 4% da taxa de pagamento; a entrevista média gasta 14 créditos):

| Preço do crédito | Sobra por crédito | Margem | Vezes o custo | Preço da entrevista média | Sobra por entrevista |
|---|---|---|---|---|---|
| R$ 0,79 | R$ 0,24 | 31% | 1,8x | R$ 11,06 | R$ 3,39 |
| R$ 0,99 | R$ 0,41 | 42% | 2,3x | R$ 13,86 | R$ 5,79 |
| R$ 1,19 | R$ 0,59 | 49% | 2,7x | R$ 16,66 | R$ 8,20 |
| R$ 1,29 | R$ 0,67 | 52% | 2,9x | R$ 18,06 | R$ 9,41 |
| R$ 1,49 | R$ 0,84 | 57% | 3,4x | R$ 20,86 | R$ 11,81 |
| R$ 1,99 | R$ 1,27 | 64% | 4,5x | R$ 27,86 | R$ 17,83 |

Fórmula para recalcular: **preço do crédito = custo por crédito ÷ (1 − impostos − taxa de pagamento − margem desejada)**. Exemplo: R$ 0,44 ÷ (1 − 0,10 − 0,04 − 0,50) = R$ 1,22.

**Pacotes avulsos com desconto por volume** (o cliente que compra mais paga menos por crédito, e a margem continua saudável):

| Pacote | Preço | Por crédito | Margem | Sobra no pacote |
|---|---|---|---|---|
| 100 créditos | R$ 149 | R$ 1,49 | 57% | R$ 84 |
| 300 créditos | R$ 399 | R$ 1,33 | 53% | R$ 212 |
| 1.000 créditos | R$ 1.190 | R$ 1,19 | 49% | R$ 586 |
| 3.000 créditos | R$ 2.990 | R$ 1,00 | 42% | R$ 1.259 |

**Proteção contra o dólar:** o crédito é vendido em reais e a IA é paga em dólar, então a alta do dólar come a margem. Com o crédito a R$ 1,29, a margem cai de 52% (dólar a R$ 5,80) para 45% (R$ 7,00) e 42% (R$ 7,50). Rever a tabela quando o dólar subir mais de 10% e nunca vender abaixo de cerca de R$ 1,00 por crédito.

**Outros ganhos na conversão:**

- **Arredondar para o minuto de cima:** uma entrevista de 13,6 minutos gasta 14 créditos. É prática comum em ligações e rende cerca de 3%.
- **Taxa fixa por entrevista:** a análise ao final custa o mesmo numa conversa de 4 ou de 30 minutos, então a entrevista curta sai mais cara por minuto (US$ 0,075 em 4 min contra US$ 0,056 em 30 min). Cobrar, por exemplo, 2 créditos de análise por entrevista mais 1 por minuto cobre esse custo fixo.
- **Créditos do plano que não são usados:** renovam todo mês sem acumular, então a parte não usada é receita sem custo.
- **Créditos avulsos com validade:** 12 meses. O que vence sem uso também é receita sem custo.

**Comparação para a venda:** uma entrevista de 14 minutos a R$ 20,86 substitui uma reunião de levantamento de processo com consultor, que costuma custar bem mais por hora. O argumento comercial é o preço por entrevista, não o preço por minuto.

### Regras de uso

- **Aviso aos 80%** dos créditos do mês para o administrador.
- **Créditos zerados:** não deixa começar uma nova entrevista, mas **nunca corta uma ligação em andamento**. O que já existe continua acessível.
- **Passou do limite da faixa:** avisa e dá 30 dias para ajustar ou mudar de plano, sem bloquear ninguém.
- **Anual:** 2 meses de desconto (paga 10, usa 12).
- **Teste grátis:** 14 dias com o plano Equipe e 30 créditos, sem cartão.

## O que já existe no sistema

- **Créditos no banco (decisão 20):** `tenants.creditos_ia`, a tabela `uso_ia` e a função `debitar_creditos` continuam lá, sem uso pelo app, à espera do plano comercial.
- **Custo por entrevista:** já medido e guardado nas métricas de cada entrevista e mostrado no Painel da Maia.
- **Níveis de acesso:** Administrador, Gestor, Editor e Comum existem (decisão 179). O Comum faria o papel de leitor.
- **Falta:** o isolamento entre clientes (`docs/multitenant.md`), o cadastro de planos e assinaturas, a cobrança (meio de pagamento) e o débito de créditos em cada uso da IA.

## Perguntas em aberto

1. Qual o tamanho típico do primeiro cliente-alvo (até 20 pessoas, até 200, ou grandes empresas)?
2. Na maioria das empresas, quantos vão só ler e quantos vão editar?
3. Quanto custam as outras funções de IA e a infraestrutura por cliente? (medir antes de fechar os preços)
4. Qual meio de pagamento (cartão recorrente, boleto, Pix)?
