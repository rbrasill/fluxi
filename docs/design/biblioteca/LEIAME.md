# Biblioteca: protótipo aprovado

Referência de desenho da Biblioteca de processos e POPs (decisão 323), aprovada pelo Rafael em 28/12/2026. É um protótipo de navegação: não faz parte do produto e não é carregado por ele.

## Como abrir

```
python3 docs/design/biblioteca/montar.py
```

O comando junta tudo num arquivo só, `docs/design/biblioteca/exemplo/biblioteca.html`, que abre direto no navegador, sem servidor e sem rede. Esse arquivo não é guardado no repositório.

Para montar com outros dados, passe a pasta que tem `dados.json` e `svgs.json`:

```
python3 docs/design/biblioteca/montar.py /caminho/da/pasta
```

## Arquivos

| Arquivo | O que tem |
|---|---|
| `estilo.css` | Todo o desenho: topo, início, listas, cabeçalho do processo e do POP, etapas, passos e busca |
| `base.js` | Ícones e as peças comuns |
| `paginas.js` | Início, área, processo, POP, busca e a troca de tela pelo endereço |
| `_busca.js` | Busca por nome, código, identificação, área e texto, sem acento e com um erro de digitação |
| `_sug.js` | Sugestões enquanto a pessoa digita |
| `_visor.js` | Fluxograma ampliado, com zoom e arrastar |
| `fim.js` | Cliques e atalhos |
| `montar.py` | Junta os arquivos, a fonte, o logo e as texturas do PDF do processo |
| `exemplo/` | Dados fictícios: uma empresa, duas áreas, dois processos e dois POPs |

## Dados

Os dados do exemplo são inventados. O protótipo que o Rafael aprovou usou dois processos e dois POPs reais, que ficaram fora do repositório.

O protótipo não tem login, mostra um espaço reservado no lugar das imagens dos passos e não gera o PDF.
