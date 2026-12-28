// A exigência `consultar` do controle de acesso (lib/server/acesso.ts): quem pode ler cada documento na Biblioteca.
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
}
