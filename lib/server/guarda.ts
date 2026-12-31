import 'server-only';
import type { Capacidade } from '@/lib/acesso/papeis';
import { Acesso, acessoDe, type Exigencia, type Recurso } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';

// A regra de acesso de cada rota de API (decisões 178, 179 e 180), num lugar só. O porteiro (proxy.ts) chama `guardar` antes de
// qualquer rota: sem regra aqui, a rota responde 403. Rota nova precisa entrar nesta tabela.
//
// Cada regra diz o que a pessoa precisa para aquele método:
// - [recurso, capacidade]: a capacidade no processo (ou área, ou organização) a que o recurso do `[id]` pertence;
// - [recurso, capacidade, 'proprio']: o mesmo, ou ser a pessoa convidada daquela entrevista;
// - { algum: [...] }: ter uma das capacidades em algum lugar (o que não pertence a um recurso);
// - 'admin': só administradores;
// - 'livre': qualquer pessoa logada. A própria rota confere o que vem no corpo e mostra só o que a pessoa pode ver.

export type Regra = 'livre' | 'admin' | { algum: Capacidade[] } | [Recurso, Exigencia] | [Recurso, Exigencia, 'proprio'];
type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const editarPop: Regra = ['pop', 'editar'];
const editarGravacao: Regra = ['gravacao', 'editar'];
/** Só a pessoa convidada conversa com a Maia; quem gerencia as conversas do processo também passa (a rota confere o resto). */
const participar: Regra = ['entrevista', 'entrevistas', 'proprio'];

export const REGRAS: Record<string, Partial<Record<Metodo, Regra>>> = {
  // Estrutura
  'organizacoes': { GET: 'livre', POST: 'admin' },
  'organizacoes/[id]': { GET: ['organizacao', 'navegar'], PATCH: ['organizacao', 'organizar'], DELETE: 'admin' },
  // O relatório da organização em Excel (decisão 272): quem organiza a organização (Gestor). A rota entrega só o que a pessoa vê.
  'organizacoes/[id]/relatorio': { GET: ['organizacao', 'organizar'] },
  'areas': { GET: 'livre', POST: 'livre' },
  'areas/[id]': { GET: ['area', 'navegar'], PATCH: ['area', 'organizar'], DELETE: ['area', 'organizar'] },
  'areas/[id]/icone': { PUT: ['area', 'organizar'] },
  'processos': { GET: 'livre', POST: 'livre' },
  // Abrir o processo: também quem só tem algo dentro dele (um POP, as regras). A rota entrega só o que a pessoa vê.
  'processos/[id]': { GET: ['processo', 'navegar'], PATCH: ['processo', 'editar'], DELETE: ['processo', 'organizar'] },
  'processos/[id]/arquivar': { POST: ['processo', 'organizar'] },
  'processos/[id]/restaurar': { POST: ['processo', 'organizar'] },
  'processos/[id]/copiar': { POST: ['processo', 'ver'] },
  'processos/[id]/icone': { PUT: ['processo', 'editar'] },
  'processos/[id]/fluxograma/tornar-as-is': { POST: ['processo', 'editar'] }, // o To Be vira o As Is (decisão 207)
  'processos/[id]/fluxograma/etapas-novas': { GET: ['processo', 'ver'], POST: ['processo', 'editar'] }, // etapas incluídas à mão que o fluxograma não tem (decisão 279)
  // As etapas do processo (decisão 299): gerar com a Maia, salvar e baixar em PDF.
  'processos/[id]/etapas': { PUT: ['processo', 'editar'] },
  'processos/[id]/etapas/gerar': { POST: ['processo', 'editar'] },
  'processos/[id]/etapas/pdf': { GET: ['processo', 'navegar'] },
  'processos/[id]/arquivos': { GET: ['processo', 'navegar'] },
  'processos/[id]/conexoes': { GET: 'livre', POST: ['processo', 'editar'], PATCH: ['processo', 'editar'], DELETE: ['processo', 'editar'] },
  'processos/[id]/previa': { GET: ['processo', 'ver'] },
  'processos/[id]/publicar': { POST: ['processo', 'publicar'] },
  'processos/[id]/link-publico': { PUT: ['processo', 'publicar'] },
  'processos/[id]/biblioteca': { PUT: ['processo', 'publicar'] },
  'processos/[id]/versoes/[versao]': { GET: ['processo', 'ver'] },
  'processos/[id]/versoes/[versao]/svg': { GET: ['processo', 'ver'] },
  // Regras de negócio: quem tem leitura no processo e quem confirma as regras (o que cada um muda é conferido na rota)
  'processos/[id]/regras': { GET: ['processo', 'regras'], POST: ['processo', 'regras'] },
  'processos/[id]/regras/confirmador': { PUT: ['processo', 'atribuir'] },
  'processos/[id]/regras/pdf': { GET: ['processo', 'regras'] },
  'regras/[id]': { PATCH: ['regra', 'regras'] },
  'regras/[id]/audio': { GET: ['regra', 'regras'] },
  // O cadeado das regras (decisão 190): quem gerencia os acessos do processo
  'regras/[id]/acesso': { GET: ['regra', 'acessos'], PUT: ['regra', 'acessos'] },
  'processos/[id]/regras/acesso': { PUT: ['processo', 'acessos'] },
  'regras/pendentes': { GET: 'livre' },
  // Conversas com a Maia
  'processos/[id]/entrevistas': { GET: ['processo', 'ver'], POST: ['processo', 'entrevistas'] },
  'processos/[id]/entrevistas/iniciar': { POST: ['processo', 'ver'] },
  'entrevistas': { GET: 'livre' },
  // Abrir a conversa de outra pessoa: só quem pode ver conversas (Gestor e Editor); a própria, sempre.
  'entrevistas/[id]': { GET: ['entrevista', 'conversas', 'proprio'], PATCH: participar, DELETE: ['entrevista', 'entrevistas'] },
  'entrevistas/[id]/arquivar': { POST: ['entrevista', 'entrevistas'] },
  'entrevistas/[id]/restaurar': { POST: ['entrevista', 'entrevistas'] },
  'entrevistas/[id]/convite': { POST: ['entrevista', 'entrevistas'] },
  'entrevistas/[id]/situacao': { GET: ['entrevista', 'ver', 'proprio'] },
  'entrevistas/[id]/audio': { POST: participar },
  'entrevistas/[id]/audio/partes': { POST: participar, DELETE: participar },
  'entrevistas/[id]/consulta': { POST: participar },
  'entrevistas/[id]/conversa': { PUT: participar },
  'entrevistas/[id]/duvidas': { PATCH: participar },
  'entrevistas/[id]/encerrar': { POST: participar },
  'entrevistas/[id]/etapas': { PATCH: participar, POST: participar, PUT: participar },
  'entrevistas/[id]/etapas/conferir': { POST: participar }, // a Maia confere a etapa que vai ser incluída (decisão 279)
  'entrevistas/[id]/pulso': { POST: participar, DELETE: participar },
  'entrevistas/[id]/retomar': { POST: participar, DELETE: participar },
  'entrevistas/[id]/sessao': { GET: participar, POST: participar },
  'entrevistas/[id]/supervisao': { POST: participar },
  'maia': { GET: 'admin' },
  'custos': { GET: 'admin' }, // custos da Maia por organização, área e processo (decisão 257)
  // POPs
  'pops': { GET: 'livre', POST: 'livre' },
  'pops/[id]': { GET: ['pop', 'ver'], PATCH: editarPop, DELETE: ['pop', 'organizar'] },
  'pops/[id]/arquivar': { POST: editarPop },
  'pops/[id]/restaurar': { POST: editarPop },
  // Mover e copiar: Gestor ou dono do POP (decisão 230); a rota confere se a pessoa pode criar POPs no destino.
  'pops/[id]/copiar': { POST: ['pop', 'mover'] },
  'pops/[id]/mover': { POST: ['pop', 'mover'] },
  'pops/[id]/pdf': { GET: ['pop', 'ver'] },
  'pops/[id]/previa': { GET: ['pop', 'ver'] },
  'pops/[id]/publicar': { POST: ['pop', 'publicar'] },
  'pops/[id]/link-publico': { PUT: ['pop', 'publicar'] },
  'pops/[id]/biblioteca': { PUT: ['pop', 'publicar'] },
  'pops/[id]/responsavel': { GET: ['pop', 'ver'], PUT: ['pop', 'atribuir'] },
  'pops/[id]/validador': { PUT: ['pop', 'atribuir'], POST: ['pop', 'ver'] },
  // Comentários nos passos (decisão 210): quem vê o POP lê; quem comenta e quem marca "entendi" é conferido na rota.
  'pops/[id]/comentarios': { GET: ['pop', 'ver'], POST: ['pop', 'ver'] },
  'pops/[id]/comentarios/[comentarioId]': { PATCH: ['pop', 'ver'] },
  'pops/[id]/versoes/[versao]': { GET: ['pop', 'ver'] },
  'pops/[id]/versoes/[versao]/pdf': { GET: ['pop', 'ver'] },
  'pops/[id]/arquivos': { POST: editarPop },
  'pops/[id]/arquivos/envio': { POST: editarPop },
  'pops/[id]/arquivos/[arquivoId]': { GET: ['pop', 'ver'], PATCH: editarPop, DELETE: editarPop },
  'pops/[id]/telas': { POST: editarPop },
  'pops/[id]/telas/upload': { POST: editarPop },
  'pops/[id]/telas/da-gravacao': { POST: editarPop },
  'pops/[id]/telas/das-gravacoes': { GET: ['pop', 'ver'] },
  'pops/[id]/telas/[tid]': { DELETE: editarPop },
  'pops/[id]/telas/[tid]/anotacao': { PUT: editarPop, DELETE: editarPop },
  // Fluxogramas e gravações
  'fluxogramas': { GET: 'livre', POST: 'livre' },
  // O fluxograma faz parte do contexto do processo: quem tem um POP nele também vê.
  'fluxogramas/[id]': { GET: ['fluxograma', 'navegar'], PATCH: ['fluxograma', 'editar'], DELETE: ['fluxograma', 'editar'] },
  'fluxogramas/[id]/svg': { GET: ['fluxograma', 'navegar'] },
  'gravacoes': { GET: 'livre', POST: 'livre' },
  'gravacoes/[id]': { GET: ['gravacao', 'ver'], PATCH: editarGravacao, DELETE: editarGravacao },
  'gravacoes/[id]/upload': { POST: editarGravacao },
  'gravacoes/[id]/segmentos': { POST: editarGravacao },
  'gravacoes/[id]/marcacoes': { POST: editarGravacao },
  'gravacoes/[id]/marcacoes/[mid]': { PATCH: editarGravacao, DELETE: editarGravacao },
  'gravacoes/[id]/marcacoes/[mid]/anotacao': { PUT: editarGravacao, DELETE: editarGravacao },
  // O que não pertence a um recurso
  'referencias': { GET: 'livre' },
  'icones': { GET: 'livre' },
  'perfil': { GET: 'livre', PATCH: 'livre' },
  // Só as tarefas da própria pessoa, filtradas pelo que ela vê (a rota confere).
  'tarefas': { GET: 'livre' },
  'ia/fluxograma': { POST: { algum: ['editar'] } },
  // A rota confere: o texto do próprio perfil é de quem usa o INCFlow; os de POP e de processo pedem "editar" em algum lugar.
  'ia/melhorar-texto': { POST: 'livre' },
  'ia/ordem-da-etapa': { POST: 'livre' },
  'transcricoes': { POST: { algum: ['editar'] } },
  'transcricoes/upload': { POST: { algum: ['editar'] } },
  'transcricoes/[id]': { GET: { algum: ['editar'] } },
  // Biblioteca (decisão 323)
  'biblioteca': { GET: 'livre' },
  'biblioteca/indice': { GET: 'livre' }, // só o que a pessoa consulta (a rota filtra)
  'biblioteca/processos/[id]': { GET: ['processo', 'consultar'] },
  'biblioteca/processos/[id]/svg': { GET: ['processo', 'consultar'] },
  'biblioteca/processos/[id]/pdf': { GET: ['processo', 'consultar'] },
  'biblioteca/pops/[id]': { GET: ['pop', 'consultar'] },
  'biblioteca/pops/[id]/pdf': { GET: ['pop', 'consultar'] },
  'biblioteca/pops/[id]/arquivos/[arquivoId]': { GET: ['pop', 'consultar'] },
  // Pessoas, grupos e acessos
  'pessoas': { GET: 'admin', POST: 'admin' },
  'pessoas/[id]': { PATCH: 'admin', DELETE: 'admin' },
  'pessoas/convidaveis': { GET: { algum: ['entrevistas', 'atribuir', 'acessos'] } },
  'grupos': { GET: 'admin', POST: 'admin' },
  'grupos/[id]': { PATCH: 'admin', DELETE: 'admin' },
  'acessos': { GET: 'livre', PUT: 'livre' },
  'acessos/restrito': { PUT: 'livre' },
  'acessos/meu': { GET: 'livre' },
  'acessos/resumo': { GET: 'admin' },
  'acessos/pessoa/[id]': { GET: 'admin' },
  // Quem acessa cada documento (decisão 334): só consulta
  'acessos/documentos': { GET: 'admin' },
  'acessos/quem': { GET: 'admin' },
  'acessos/visao': { GET: 'admin' },
  'acessos/visao/casa': { GET: 'admin' },
  // Laboratório: a demonstração com a câmera (protótipo), só administradores
  'laboratorio/demonstracao/prova/sessao': { POST: 'admin' },
  'laboratorio/demonstracao': { GET: 'admin', POST: 'admin' },
  'laboratorio/demonstracao/[id]': { GET: 'admin', PATCH: 'admin', DELETE: 'admin' },
  'laboratorio/demonstracao/[id]/conversa': { PUT: 'admin' },
  'laboratorio/demonstracao/[id]/sessao': { POST: 'admin' },
  'laboratorio/demonstracao/[id]/fotos': { PUT: 'admin' },
  'laboratorio/demonstracao/[id]/rascunho': { POST: 'admin' },
};

// O endereço fixo vence o com parâmetro: "pessoas/convidaveis" antes de "pessoas/[id]", senão "convidaveis" vira um
// id e a rota fica sem regra (recusada para todos). Só concorrem padrões com o mesmo número de partes; a ordem é
// parte a parte, o trecho fixo antes do parâmetro. Assim a ordem da tabela não importa.
const peso = (padrao: string) => padrao.split('/').map((parte) => (parte.startsWith('[') ? '1' : '0')).join('');
const compiladas = Object.entries(REGRAS)
  .map(([padrao, metodos]) => ({
    padrao,
    metodos,
    peso: peso(padrao),
    re: new RegExp('^' + padrao.replace(/[.*+?^${}()|\\]/g, '\\$&').replace(/\[[^\]]+\]/g, '([^/]+)') + '/?$'),
  }))
  .sort((a, b) => (a.peso < b.peso ? -1 : a.peso > b.peso ? 1 : 0));

/** A regra da rota: `undefined` se a rota (ou o método) não está na tabela. */
export function regraDe(caminho: string, metodo: string): { regra: Regra | undefined; id: string | null } {
  const rota = caminho.replace(/^\/api\//, '');
  const m = metodo === 'HEAD' ? 'GET' : metodo;
  for (const r of compiladas) {
    const achou = r.re.exec(rota);
    if (achou) {
      let id: string | null = achou[1] ?? null;
      try { if (id) id = decodeURIComponent(id); } catch { /* "%" solto: segue como veio, e a conferência do id responde "não encontrado" */ }
      return { regra: r.metodos[m as Metodo], id };
    }
  }
  return { regra: undefined, id: null };
}

/** Confere uma regra da tabela com o acesso da pessoa. Lança `ErroApi` (403 ou 404) quando não pode. */
export async function conferirRegra(regra: Regra, id: string | null, acesso: Acesso, pessoa: Pessoa): Promise<void> {
  if (regra === 'livre') return;
  if (regra === 'admin') {
    if (pessoa.nivel !== 'admin') throw new ErroApi(403, 'Só administradores podem fazer isso.');
    return;
  }
  if ('algum' in regra) {
    if (!acesso.temAlgum(...regra.algum)) throw new ErroApi(403, 'Você não tem acesso.');
    return;
  }
  await acesso.exigir(regra[0], id, regra[1], { proprio: regra[2] === 'proprio' });
}

/** Confere se a pessoa pode chamar a rota. Lança `ErroApi` (403 ou 404) quando não pode. */
export async function guardar(caminho: string, metodo: string, pessoa: Pessoa): Promise<void> {
  if (metodo === 'OPTIONS') return;
  const { regra, id } = regraDe(caminho, metodo);
  if (!regra) throw new ErroApi(403, 'Esta ação não está liberada.');
  // 'livre' e 'admin' não olham o acesso: vai um vazio, que não vê nada, para não ler o banco à toa.
  const acesso = regra === 'livre' || regra === 'admin' ? new Acesso(pessoa, true, null, null) : await acessoDe(pessoa);
  await conferirRegra(regra, id, acesso, pessoa);
}
