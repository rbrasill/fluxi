import { redirect } from 'next/navigation';

// O Início saiu (decisão 187): "Minhas tarefas" é a tela de entrada e faz o papel de "continue de onde parou".
// O endereço antigo continua funcionando para quem o tem salvo.
export default function Inicio() {
  redirect('/app/tarefas');
}
