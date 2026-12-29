-- Leitor da biblioteca (decisão 328): o papel que só consulta, na Biblioteca, o que está publicado, sem entrar no
-- INCFlow. Enquanto esta migração não for aplicada, nada muda: o papel não pode ser dado, e o acesso padrão segue
-- como está.
--
-- SÓ APLIQUE COM O CÓDIGO DA ETAPA 3 (decisão 328) JÁ EM PRODUÇÃO. A versão anterior não conhece o papel novo. Se
-- ela encontrar um acesso "leitor_biblioteca" gravado, mostra a organização, as áreas e o fluxograma de trabalho a
-- quem só devia consultar, e dá erro no INCFlow para quem depende desse acesso. Por isso:
-- 1. enquanto a produção estiver na versão anterior, não dê o papel novo nem crie organização pela prévia, se ela
--    usar o mesmo banco;
-- 2. antes de voltar a produção para uma versão anterior à etapa 3, tire esses acessos (quem só tinha esse papel
--    fica sem acesso até receber outro): delete from public.acessos where papel = 'leitor_biblioteca';
--
-- ANTES DE APLICAR: dê o papel Leitor a quem precisa continuar vendo o INCFlow sem editar.

-- Na primeira vez, a tabela de acessos passa a aceitar o papel novo, e o acesso padrão das organizações que hoje é
-- Leitor vira Leitor da biblioteca: quem só tinha o acesso padrão deixa de ver o INCFlow e passa a ver só a
-- Biblioteca. O Leitor dado à mão, a uma pessoa ou a um grupo, fica como está, e o acesso padrão definido numa área,
-- num processo ou num POP também. Rodar de novo não muda nada: o Leitor escolhido como acesso padrão depois continua
-- Leitor.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.acessos'::regclass and conname = 'acessos_papel_check'
      and pg_get_constraintdef(oid) like '%leitor_biblioteca%'
  ) then
    return;
  end if;
  alter table public.acessos drop constraint if exists acessos_papel_check;
  alter table public.acessos add constraint acessos_papel_check check (papel in ('gestor', 'editor', 'colaborador', 'leitor', 'leitor_biblioteca'));
  update public.acessos a
  set papel = 'leitor_biblioteca', atualizado_em = now()
  from public.grupos g
  where a.grupo_id = g.id and g.padrao and a.recurso_tipo = 'organizacao' and a.papel = 'leitor';
end $$;

-- OPCIONAL. Organização sem acesso padrão continua sem. Para toda pessoa cadastrada passar a consultar a Biblioteca
-- de todas as organizações, tire o comentário do bloco abaixo antes de rodar, ou rode só ele depois (ou escolha
-- "Leitor da biblioteca" em Organização › Acessos › Acesso padrão, uma organização por vez). Vale o aviso do
-- começo: só com o código da etapa 3 em produção.
-- insert into public.acessos (tenant_id, recurso_tipo, recurso_id, grupo_id, papel)
-- select o.tenant_id, 'organizacao', o.id, g.id, 'leitor_biblioteca'
-- from public.organizacoes o
-- join public.grupos g on g.tenant_id = o.tenant_id and g.padrao
-- on conflict do nothing;
