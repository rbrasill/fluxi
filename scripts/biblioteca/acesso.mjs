// A exigência `consultar` do controle de acesso (lib/server/acesso.ts): quem pode ler cada documento na Biblioteca. E o
// papel Leitor da biblioteca, que consulta e não tem nada à vista no INCFlow.
import { Acesso } from '../../lib/server/acesso.ts';

const O1 = '10000000-0000-4000-8000-000000000001', A1 = '20000000-0000-4000-8000-000000000001', A2 = '20000000-0000-4000-8000-000000000002';
const P1 = '30000000-0000-4000-8000-000000000001', P2 = '30000000-0000-4000-8000-000000000002', P3 = '30000000-0000-4000-8000-000000000003';
const Q1 = '40000000-0000-4000-8000-000000000001', Q2 = '40000000-0000-4000-8000-000000000002', Q3 = '40000000-0000-4000-8000-000000000003';
const EU = '50000000-0000-4000-8000-000000000001';
// O1 > A1 > P1 (Q1), P2 restrito (Q2); O1 > A2 restrita > P3 (Q3)
const estrutura = () => ({
  areas: new Map([[A1, { organizacao_id: O1, restrito: false }], [A2, { organizacao_id: O1, restrito: true }]]),
  processos: new Map([[P1, { area_id: A1, restrito: false, confirmador: null }], [P2, { area_id: A1, restrito: true, confirmador: null }], [P3, { area_id: A2, restrito: false, confirmador: null }]]),
  pops: new Map([[Q1, { processo_id: P1, restrito: false, responsavel: null, validador: null, criador: null }], [Q2, { processo_id: P2, restrito: false, responsavel: EU, validador: null, criador: null }], [Q3, { processo_id: P3, restrito: false, responsavel: null, validador: null, criador: null }]]),
  areasDaOrganizacao: new Map([[O1, [A1, A2]]]), processosDaArea: new Map([[A1, [P1, P2]], [A2, [P3]]]), popsDoProcesso: new Map([[P1, [Q1]], [P2, [Q2]], [P3, [Q3]]]), popComoNivel: true,
});

export default async function (confere) {
  const pessoa = { id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
  const leitor = new Acesso(pessoa, true, estrutura(), new Map([[`organizacao:${O1}`, { individual: null, grupo: null, padrao: 'leitor' }]]));
  confere('padrão na organização: consulta o processo e o POP', leitor.consulta('processo', P1) && leitor.consulta('pop', Q1));
  confere('processo restrito: não consulta o processo por papel, mas consulta pelo POP atribuído', leitor.papel('processo', P2) === null && leitor.consulta('processo', P2) && leitor.consulta('pop', Q2));
  confere('área restrita: não consulta nada dela', !leitor.consulta('processo', P3) && !leitor.consulta('pop', Q3));
  const semNada = new Acesso(pessoa, true, estrutura(), new Map());
  confere('sem papel: só o POP atribuído e o processo dele', semNada.consulta('pop', Q2) && semNada.consulta('processo', P2) && !semNada.consulta('pop', Q1) && !semNada.consulta('processo', P1));
  const recusa = async (a, r, id) => a.exigir(r, id, 'consultar').then(() => 0, (e) => e.status);
  confere('exigir: 404 para quem não consulta, passa para quem consulta', await recusa(semNada, 'pop', Q1) === 404 && await recusa(semNada, 'processo', P1) === 404 && await recusa(leitor, 'pop', Q1) === 0 && await recusa(semNada, 'processo', P2) === 0);
  confere('administrador consulta tudo', new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null).consulta('pop', Q3));

  const OUTRA = '50000000-0000-4000-8000-000000000002';
  const com = (id, ...concessoes) => new Acesso({ ...pessoa, id }, true, estrutura(), new Map(concessoes));
  const padraoBib = [`organizacao:${O1}`, { individual: null, grupo: null, padrao: 'leitor_biblioteca' }];
  const soConsulta = com(OUTRA, padraoBib);
  const DO_INCFLOW = ['ver', 'validar', 'confirmar', 'criar', 'editar', 'publicar', 'conversas', 'organizar', 'entrevistas', 'atribuir', 'acessos'];
  const status = (a, r, id, e) => a.exigir(r, id, e).then(() => 0, (x) => x.status);

  confere('leitor da biblioteca: consulta o processo e o POP', soConsulta.consulta('processo', P1) && soConsulta.consulta('pop', Q1) && soConsulta.papel('pop', Q1) === 'leitor_biblioteca');
  confere('leitor da biblioteca: nada à vista no INCFlow', !soConsulta.visivel('organizacao', O1) && !soConsulta.visivel('area', A1) && !soConsulta.visivel('processo', P1) && !soConsulta.visivel('pop', Q1));
  confere('leitor da biblioteca: nenhuma capacidade do INCFlow', DO_INCFLOW.every((c) => !soConsulta.pode('processo', P1, c) && !soConsulta.pode('pop', Q1, c)) && !soConsulta.temAlgum(...DO_INCFLOW) && !soConsulta.veRegras(P1) && !soConsulta.moveOuCopia(Q1) && !soConsulta.donoDoPop(Q1));
  confere('leitor da biblioteca: navegar e ver respondem 404, consultar passa', await status(soConsulta, 'processo', P1, 'navegar') === 404 && await status(soConsulta, 'pop', Q1, 'ver') === 404 && await status(soConsulta, 'organizacao', O1, 'navegar') === 404 && await status(soConsulta, 'pop', Q1, 'consultar') === 0 && await status(soConsulta, 'processo', P1, 'consultar') === 0);
  confere('leitor da biblioteca: restrito continua fechado', !soConsulta.consulta('processo', P2) && !soConsulta.consulta('pop', Q2) && !soConsulta.consulta('processo', P3) && await status(soConsulta, 'pop', Q3, 'consultar') === 404);
  // EU é responsável pelo Q2: a tarefa dá o POP e o caminho até ele, e mais nada.
  const comTarefa = com(EU, padraoBib);
  confere('leitor da biblioteca com tarefa: vê só o que a tarefa dá', comTarefa.visivel('pop', Q2) && comTarefa.pode('pop', Q2, 'editar') && comTarefa.visivel('processo', P2) && comTarefa.visivel('area', A1) && !comTarefa.visivel('pop', Q1) && !comTarefa.visivel('processo', P1) && !comTarefa.pode('processo', P2, 'ver'));
  confere('papel individual Leitor vence o padrão da biblioteca no mesmo lugar', com(OUTRA, [`organizacao:${O1}`, { individual: 'leitor', grupo: null, padrao: 'leitor_biblioteca' }]).visivel('pop', Q1));
  const rebaixada = com(OUTRA, [`organizacao:${O1}`, { individual: 'leitor', grupo: null, padrao: null }], [`processo:${P1}`, { individual: 'leitor_biblioteca', grupo: null, padrao: null }]);
  confere('leitor da biblioteca num lugar mais específico: ali só consulta', !rebaixada.visivel('processo', P1) && !rebaixada.visivel('pop', Q1) && rebaixada.consulta('processo', P1) && rebaixada.consulta('pop', Q1) && rebaixada.visivel('organizacao', O1));
  confere('o padrão da biblioteca não rebaixa quem herda um papel maior', com(OUTRA, [`organizacao:${O1}`, { individual: null, grupo: 'editor', padrao: null }], [`area:${A1}`, { individual: null, grupo: null, padrao: 'leitor_biblioteca' }]).pode('pop', Q1, 'editar'));
  confere('usa o INCFlow: quem vê, quem tem tarefa, administrador e modo antigo', !soConsulta.usaOIncflow() && comTarefa.usaOIncflow() && com(OUTRA, [`area:${A1}`, { individual: null, grupo: 'leitor', padrao: null }]).usaOIncflow()
    && new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null).usaOIncflow() && new Acesso(pessoa, false, null, null).usaOIncflow() && !com(OUTRA).usaOIncflow());
  confere('modo antigo: todo mundo consulta', new Acesso(pessoa, false, null, null).pode('pop', Q1, 'consultar'));
  // Com uma tarefa no P1, a pessoa que só consulta usa o INCFlow e chega ao processo dela.
  const validaQ1 = estrutura(), confirmaP1 = estrutura();
  validaQ1.pops.get(Q1).validador = OUTRA;
  confirmaP1.processos.get(P1).confirmador = OUTRA;
  const queValida = new Acesso({ ...pessoa, id: OUTRA }, true, validaQ1, new Map([padraoBib]));
  const queConfirma = new Acesso({ ...pessoa, id: OUTRA }, true, confirmaP1, new Map([padraoBib]));
  confere('leitor da biblioteca que valida um POP: usa o INCFlow, vê o POP e chega ao processo', queValida.usaOIncflow() && queValida.visivel('processo', P1) && queValida.pode('pop', Q1, 'ver') && !queValida.pode('pop', Q1, 'editar') && !queValida.pode('processo', P1, 'ver') && !queValida.visivel('pop', Q2));
  confere('leitor da biblioteca que confirma as regras: usa o INCFlow, vê o processo e as regras, e não os POPs', queConfirma.usaOIncflow() && queConfirma.visivel('processo', P1) && queConfirma.veRegras(P1) && queConfirma.consulta('processo', P1) && !queConfirma.pode('processo', P1, 'ver') && !queConfirma.visivel('pop', Q1));
  const soConfirma = new Acesso({ ...pessoa, id: OUTRA }, true, confirmaP1, new Map());
  confere('quem confirma as regras, sem papel nenhum: consulta o processo, e não os POPs dele', soConfirma.papel('processo', P1) === null && soConfirma.consulta('processo', P1) && !soConfirma.consulta('pop', Q1) && !soConfirma.consulta('processo', P2)
    && await status(soConfirma, 'processo', P1, 'consultar') === 0 && await status(soConfirma, 'pop', Q1, 'consultar') === 404);
  // Sem papel no processo (P2, restrito), o papel num POP de dentro deixa consultar o processo.
  confere('consultar o processo: basta ter qualquer papel num POP dele', com(OUTRA, [`pop:${Q2}`, { individual: 'leitor_biblioteca', grupo: null, padrao: null }]).consulta('processo', P2) && !com(OUTRA, [`pop:${Q2}`, { individual: 'leitor_biblioteca', grupo: null, padrao: null }]).visivel('processo', P2));
  const r = await queValida.resumo('processo', P1);
  confere('leitor da biblioteca que valida um POP: o processo vem como contexto', r.contexto === true && r.papel === 'leitor_biblioteca' && !r.pode.includes('ver') && r.regras === false);
  const rSo = await soConsulta.resumo('processo', P1), rLeitor = await leitor.resumo('processo', P1);
  confere('contexto: não vale para quem só consulta nem para quem é Leitor no processo', rSo.contexto === false && rSo.regras === false && rLeitor.contexto === false && rLeitor.regras === true);
}
