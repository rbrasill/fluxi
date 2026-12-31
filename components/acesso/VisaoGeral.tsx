'use client';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChipDoPapel } from '@/components/acesso/ChipDoPapel';
import { Icone } from '@/components/Icone';
import { NOME_DO_PAPEL } from '@/lib/acesso/papeis';
import { detalheDaCasa, visaoGeral, type Casa, type DetalheDaCasa, type VisaoGeral as Dados } from '@/lib/acessos';
import { corDoAvatar, iniciais } from '@/lib/iniciais';

// Aba "Visão geral" do Controle de acesso (decisão 334): as pessoas nas linhas, as áreas de uma organização nas colunas, e
// em cada casa o papel da pessoa na área. Só consulta. Administradores acessam tudo e não entram.
//
// A casa diz o papel que vale na área, ou "2 POPs" para quem só tem itens de dentro. O "+2" ao lado do papel avisa que a
// pessoa tem mais em itens da área (um papel maior, ou a confirmação das regras): sem ele, com o acesso padrão ligado,
// quem cuida de um POP pareceria só Leitor da biblioteca. O clique abre o detalhe, com o motivo de cada coisa.
//
// No celular a tabela não cabe: a pessoa escolhe a área e vê quem tem acesso nela.

type Ref = { id: string; nome: string };
type Pessoa = Dados['pessoas'][number];
/** A casa aberta: de quem, em que área, e se foi aberta na tabela (painel ao lado) ou na lista do celular (embaixo da linha). */
type Aberta = { pessoa: Ref; area: Ref; onde: 'tabela' | 'lista' };

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Tente de novo em instantes.');
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const conta = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const textoDaParte = (p: { processos: number; pops: number }) => [p.processos && conta(p.processos, 'processo', 'processos'), p.pops && conta(p.pops, 'POP', 'POPs')].filter(Boolean).join(' e ');
/** O que a casa diz, por extenso, para o nome do botão. */
const porExtenso = (c: Casa) => ('papel' in c ? `${NOME_DO_PAPEL[c.papel]}${c.mais ? `, com mais acesso em ${conta(c.mais, 'item', 'itens')}` : ''}` : textoDaParte(c.parte));

function Marca({ casa }: { casa: Casa }) {
  if ('parte' in casa) return <span className="visao-parte">{textoDaParte(casa.parte)}</span>;
  return <><ChipDoPapel papel={casa.papel} curto />{!!casa.mais && <span className="visao-mais">+{casa.mais}</span>}</>;
}

function Detalhe({ dados, erro }: { dados: DetalheDaCasa | null; erro: string }) {
  if (erro) return <p className="form-erro" role="alert">{erro}</p>;
  if (!dados) return <p className="visao-espera">Carregando…</p>;
  if (!dados.naArea && !dados.itens.length) return <p className="visao-espera">Sem acesso.</p>;
  return (
    <>
      {dados.naArea && (
        <p className="visao-na-area">
          <ChipDoPapel papel={dados.naArea.papel} />
          <span>{dados.naArea.detalhe}{dados.naArea.onde && <small>{dados.naArea.onde}</small>}</span>
        </p>
      )}
      {dados.itens.length > 0 && (
        <ul className="visao-itens">
          {dados.itens.map((i) => (
            <li key={`${i.tipo}:${i.id}`}><strong>{i.nome}</strong><small>{[i.papel && NOME_DO_PAPEL[i.papel], i.detalhe].filter(Boolean).join(' · ')}</small></li>
          ))}
        </ul>
      )}
    </>
  );
}

/** `ativa`: a aba está à vista. A cada volta, os dados são pedidos de novo: os acessos mudam nas outras abas. */
export function VisaoGeral({ ativa = true }: { ativa?: boolean }) {
  const id = useId();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [escolhida, setEscolhida] = useState<string | null>(null); // a organização escolhida; vale na hora, antes de os dados dela chegarem
  const [busca, setBusca] = useState('');
  const [areaEscolhida, setAreaEscolhida] = useState<string | null>(null); // no celular
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [detalhe, setDetalhe] = useState<DetalheDaCasa | null>(null);
  const [erroDoDetalhe, setErroDoDetalhe] = useState('');
  const org = useRef<string | null>(null); // a mesma escolha, para o pedido; sem escolha, o servidor dá a primeira
  const pedido = useRef(0), pedidoDoDetalhe = useRef(0); // a resposta atrasada não toma o lugar da atual
  const gatilho = useRef<HTMLButtonElement | null>(null), painel = useRef<HTMLDivElement>(null);

  const fechar = useCallback((devolverFoco = false) => {
    pedidoDoDetalhe.current++;
    setAberta(null); setDetalhe(null); setErroDoDetalhe('');
    if (devolverFoco) gatilho.current?.focus();
  }, []);
  const carregar = useCallback(() => {
    const meu = ++pedido.current;
    setCarregando(true);
    // Se o pedido falha, os dados e a escolha de organização que já estavam na tela continuam: dá para tentar de novo ou voltar.
    visaoGeral(org.current).then((d) => { if (pedido.current === meu) { setDados(d); setErro(''); org.current = d.organizacao?.id ?? null; setEscolhida(org.current); } })
      .catch((e) => { if (pedido.current === meu) setErro(msg(e)); })
      .finally(() => { if (pedido.current === meu) setCarregando(false); });
  }, []);
  useEffect(() => { if (ativa) carregar(); else fechar(); }, [ativa, carregar, fechar]);

  function trocarOrganizacao(o: string) {
    if (o === org.current && !erro) return;
    org.current = o; setEscolhida(o);
    fechar(); setAreaEscolhida(null); setErro('');
    carregar();
  }
  function abrir(pessoa: Ref, area: Ref, onde: Aberta['onde'], botao: HTMLButtonElement) {
    if (aberta && aberta.pessoa.id === pessoa.id && aberta.area.id === area.id && aberta.onde === onde) { fechar(); return; }
    const meu = ++pedidoDoDetalhe.current;
    gatilho.current = botao;
    setAberta({ pessoa, area, onde }); setDetalhe(null); setErroDoDetalhe('');
    detalheDaCasa(pessoa.id, area.id).then((d) => { if (pedidoDoDetalhe.current === meu) setDetalhe(d); }).catch((e) => { if (pedidoDoDetalhe.current === meu) setErroDoDetalhe(msg(e)); });
  }

  const flutuando = aberta?.onde === 'tabela';
  /** Põe o painel ao lado da casa, sempre dentro da janela: embaixo dela ou, se não couber, em cima. `false`: a casa saiu da vista. */
  const posicionar = useCallback(() => {
    const p = painel.current, b = gatilho.current;
    if (!p || !b) return true;
    // A casa saiu da página (outra organização chegou) ou deixou de ser desenhada (a janela estreitou e a tabela sumiu).
    if (!b.isConnected || !b.offsetWidth) return false;
    const r = b.getBoundingClientRect(), MARGEM = 8, alto = p.offsetHeight, largo = p.offsetWidth;
    // A casa pode ter rolado para fora da janela ou para baixo da coluna das pessoas, que fica presa.
    const quadro = b.closest('.visao-rolagem')?.getBoundingClientRect(), presa = b.closest('tr')?.querySelector('.visao-col-pessoa')?.getBoundingClientRect();
    const meio = r.left + r.width / 2;
    if (r.bottom < 0 || r.top > window.innerHeight || (quadro && (meio > quadro.right || meio < (presa?.right ?? quadro.left)))) return false;
    const embaixo = r.bottom + MARGEM, cabeEmbaixo = embaixo + alto <= window.innerHeight - MARGEM;
    p.style.top = `${Math.max(MARGEM, cabeEmbaixo ? embaixo : r.top - MARGEM - alto)}px`;
    p.style.left = `${Math.max(MARGEM, Math.min(r.left, window.innerWidth - largo - MARGEM))}px`;
    return true;
  }, []);
  useLayoutEffect(() => { if (flutuando) posicionar(); }, [flutuando, aberta, detalhe, erroDoDetalhe, posicionar]);
  // Ao abrir, o foco vai para o painel: o leitor de tela anuncia, e o Esc devolve o foco à casa.
  useEffect(() => { if (flutuando) painel.current?.focus({ preventScroll: true }); }, [flutuando, aberta]);
  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(true); };
    document.addEventListener('keydown', tecla);
    if (aberta.onde !== 'tabela') return () => document.removeEventListener('keydown', tecla);
    const dentro = (alvo: EventTarget | null) => alvo instanceof Node && (!!painel.current?.contains(alvo) || !!gatilho.current?.contains(alvo));
    // O clique na própria casa fecha pelo botão. O painel é fixo na janela: quando algo rola ou a janela muda, ele
    // acompanha a casa, e fecha se ela sair da vista.
    const fora = (e: Event) => { if (!dentro(e.target)) fechar(); };
    const acompanhar = () => { if (!posicionar()) fechar(); };
    document.addEventListener('pointerdown', fora);
    window.addEventListener('scroll', acompanhar, true);
    window.addEventListener('resize', acompanhar);
    return () => { document.removeEventListener('keydown', tecla); document.removeEventListener('pointerdown', fora); window.removeEventListener('scroll', acompanhar, true); window.removeEventListener('resize', acompanhar); };
  }, [aberta, fechar, posicionar]);

  // Enquanto os dados da organização escolhida não chegam, os da anterior não aparecem sob o nome da nova.
  const organizacao = escolhida ?? dados?.organizacao?.id ?? null;
  const trocando = !!dados && organizacao !== (dados.organizacao?.id ?? null);
  const termo = semAcento(busca.trim());
  const areas = dados?.areas ?? [], pessoas = dados?.pessoas ?? [];
  const visiveis = termo ? pessoas.filter((p) => semAcento(`${p.nome} ${p.email}`).includes(termo)) : pessoas;
  const area = areas.find((a) => a.id === areaEscolhida) ?? areas[0] ?? null;
  const daArea = area ? pessoas.filter((p) => p.casas[area.id]) : [];
  const temMais = pessoas.some((p) => Object.values(p.casas).some((c) => 'papel' in c && !!c.mais));
  const variasOrganizacoes = (dados?.organizacoes.length ?? 0) > 1;
  const vazio = !dados || trocando ? '' : !dados.organizacao ? 'Nenhuma organização cadastrada.' : !areas.length ? 'Nenhuma área nesta organização.' : !pessoas.length ? 'Nenhuma pessoa além dos administradores.' : '';
  const ehAberta = (p: Pessoa, a: Ref, onde: Aberta['onde']) => !!aberta && aberta.onde === onde && aberta.pessoa.id === p.id && aberta.area.id === a.id;

  return (
    <section className="cartao visao" aria-label="Visão geral" aria-busy={carregando}>
      {dados && (variasOrganizacoes || (!vazio && !trocando && areas.length > 0)) && (
        <>
          <div className="visao-topo">
            {variasOrganizacoes && (
              <div className="segmented visao-orgs" role="tablist" aria-label="Organização">
                {dados.organizacoes.map((o) => <button key={o.id} type="button" role="tab" aria-selected={o.id === organizacao} onClick={() => trocarOrganizacao(o.id)}>{o.nome}</button>)}
              </div>
            )}
            {!vazio && !trocando && (
              <label className="campo-busca visao-busca">
                <Icone nome="busca" tamanho={18} />
                <input aria-label="Buscar pessoa" placeholder="Buscar pessoa" autoComplete="off" value={busca} onChange={(e) => { setBusca(e.target.value); fechar(); }} />
              </label>
            )}
          </div>
          <div className="visao-escolhas">
            {variasOrganizacoes && (
              <select aria-label="Organização" value={organizacao ?? ''} onChange={(e) => trocarOrganizacao(e.target.value)}>
                {dados.organizacoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            )}
            {!vazio && !trocando && area && (
              <select aria-label="Área" value={area.id} onChange={(e) => { setAreaEscolhida(e.target.value); fechar(); }}>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            )}
          </div>
        </>
      )}

      {erro && (
        <div className="visao-erro">
          <p className="form-erro" role="alert">{erro}</p>
          <button type="button" className="btn" onClick={carregar} disabled={carregando}>Tentar de novo</button>
        </div>
      )}
      {(!dados || trocando) && !erro && <p className="notice">Carregando…</p>}
      {vazio && <p className="notice">{vazio}</p>}
      {dados && !trocando && !vazio && area && (
        <>
          {visiveis.length === 0
            ? <p className="notice visao-so-tabela">Nenhuma pessoa com “{busca.trim()}”.</p>
            : (
              <div className="visao-rolagem" role="region" aria-label="Pessoas por área" tabIndex={0}>
                <table className="visao-tabela">
                  <thead>
                    <tr><th scope="col" className="visao-col-pessoa">Pessoa</th>{areas.map((a) => <th key={a.id} scope="col">{a.nome}</th>)}</tr>
                  </thead>
                  <tbody>
                    {visiveis.map((p) => (
                      <tr key={p.id}>
                        <th scope="row" className="visao-col-pessoa">
                          <span className="visao-pessoa"><span className={`avatar avatar-${corDoAvatar(p.email)}`} aria-hidden="true">{iniciais(p.nome)}</span><span className="visao-nome">{p.nome}</span></span>
                        </th>
                        {areas.map((a) => {
                          const casa = p.casas[a.id];
                          return (
                            <td key={a.id}>
                              {casa
                                ? <button type="button" className="visao-casa" aria-label={`${p.nome} em ${a.nome}: ${porExtenso(casa)}`} aria-haspopup="dialog" aria-expanded={ehAberta(p, a, 'tabela')} aria-controls={ehAberta(p, a, 'tabela') ? `${id}-painel` : undefined} onClick={(e) => abrir(p, a, 'tabela', e.currentTarget)}><Marca casa={casa} /></button>
                                : <span className="visao-sem"><span className="sr-only">Sem acesso</span></span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          {daArea.length === 0
            ? <p className="visao-ninguem">Ninguém com acesso nesta área.</p>
            : (
              <ul className="visao-lista">
                {daArea.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="visao-linha" aria-expanded={ehAberta(p, area, 'lista')} onClick={(e) => abrir(p, area, 'lista', e.currentTarget)}>
                      <span className={`avatar avatar-grande avatar-${corDoAvatar(p.email)}`} aria-hidden="true">{iniciais(p.nome)}</span>
                      <span className="visao-nome">{p.nome}</span>
                      <span className="visao-marca"><Marca casa={p.casas[area.id]} /></span>
                    </button>
                    {ehAberta(p, area, 'lista') && <div className="visao-embaixo"><Detalhe dados={detalhe} erro={erroDoDetalhe} /></div>}
                  </li>
                ))}
              </ul>
            )}

          <p className="visao-rodape">
            <span><span className="visao-parte">2 POPs</span>Só esses itens da área</span>
            {temMais && <span><span className="visao-mais">+2</span>Mais acesso em itens da área</span>}
            <span className="visao-so-tabela"><span className="visao-sem" aria-hidden="true" />Sem acesso</span>
            <span>Administradores acessam tudo e não aparecem aqui.</span>
          </p>
        </>
      )}

      {flutuando && aberta && (
        <div ref={painel} id={`${id}-painel`} className="visao-painel" role="dialog" aria-label={`${aberta.pessoa.nome} em ${aberta.area.nome}`} tabIndex={-1}
          onBlur={(e) => { const novo = e.relatedTarget; if (novo instanceof Node && !e.currentTarget.contains(novo) && novo !== gatilho.current) fechar(); }}>
          <h3>{aberta.pessoa.nome} em {aberta.area.nome}</h3>
          <Detalhe dados={detalhe} erro={erroDoDetalhe} />
        </div>
      )}
    </section>
  );
}
