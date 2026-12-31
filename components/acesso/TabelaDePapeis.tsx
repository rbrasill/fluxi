import { Icone } from '@/components/Icone';
import { CAPACIDADES, PACOTE, PAPEIS } from '@/lib/acesso/papeis';

// O que cada papel pode fazer (decisões 178 a 181): a mesma tabela que o servidor confere (lib/acesso/papeis.ts).
// Aparece em Controle de acesso › Papéis e no popup Acessos, onde o papel é escolhido.

export function TabelaDePapeis() {
  return (
    <div className="papeis-rolagem">
      <table className="tabela-papeis">
        <thead>
          <tr><th scope="col">Capacidade</th>{PAPEIS.map((p) => <th key={p.id} scope="col">{p.nome}</th>)}</tr>
        </thead>
        <tbody>
          {CAPACIDADES.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.nome}</th>
              {PAPEIS.map((p) => {
                const sim = PACOTE[p.id].includes(c.id);
                // O POP próprio: o Colaborador edita e publica os POPs que criou ou recebeu; os dois Leitores, só o que receberam.
                const proprio = c.id === 'editar' || c.id === 'publicar' ? (p.id === 'colaborador' ? 'Só os próprios POPs' : p.id === 'leitor' || p.id === 'leitor_biblioteca' ? 'Só o POP atribuído' : '') : '';
                return <td key={p.id}>{sim ? <span className="papel-sim"><Icone nome="check" tamanho={16} /><span className="sr-only">Sim</span></span> : proprio ? <span className="papel-parcial">{proprio}</span> : <span className="papel-nao" aria-label="Não">–</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const NOTA_DOS_PAPEIS = 'Vale o papel mais específico: o do POP, depois o do processo, o da área e o da organização. Se há alguém escolhido para validar um POP ou confirmar as regras de um processo, só essa pessoa faz; sem ninguém escolhido, vale o papel.';
