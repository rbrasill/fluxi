// A frase com que a Maia avisa que vai registrar a imagem. O app ouve a frase na fala dela e tira a foto.
export const FRASE_DA_FOTO = 'vou registrar essa imagem';

const simples = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** A fala tem a frase combinada? Vale com maiúsculas, pontuação no meio e "esta" no lugar de "essa". */
export const disseQueVaiRegistrar = (fala: string) => /(^| )vou registrar (essa|esta) imagem( |$)/.test(simples(fala));
