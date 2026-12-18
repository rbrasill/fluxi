import { redirect } from 'next/navigation';

// A entrada da plataforma (e o destino depois do login) é "Minhas tarefas" (decisão 187).
export default function Home() {
  redirect('/app/tarefas');
}
