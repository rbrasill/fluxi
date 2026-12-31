// O título da aba de cada tela da biblioteca. O Next volta a escrever o título do layout depois de uma navegação por dentro
// do aplicativo, então a tela mantém o seu enquanto está aberta. Só a última tela que pediu escreve: duas telas montadas
// ao mesmo tempo não disputam o título.
let dono: symbol | null = null;

/** Escreve o título e o mantém até a função devolvida ser chamada (use como retorno de um `useEffect`). */
export function fixarTitulo(titulo: string): () => void {
  const eu = Symbol('titulo');
  dono = eu;
  const escrever = () => { if (dono === eu && document.title !== titulo) document.title = titulo; };
  escrever();
  const vigia = new MutationObserver(escrever);
  vigia.observe(document.head, { childList: true, subtree: true, characterData: true });
  return () => { vigia.disconnect(); if (dono === eu) dono = null; };
}
