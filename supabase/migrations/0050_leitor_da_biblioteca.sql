-- Leitor da biblioteca (decisão 328): o papel que só consulta, na Biblioteca, o que está publicado, sem entrar no
-- INCFlow. Enquanto esta migração não for aplicada, nada muda: o papel não pode ser dado, e o acesso padrão segue
-- como está.

-- A tabela de acessos passa a aceitar o papel novo.
alter table public.acessos drop constraint if exists acessos_papel_check;
alter table public.acessos add constraint acessos_papel_check check (papel in ('gestor', 'editor', 'colaborador', 'leitor', 'leitor_biblioteca'));

-- O acesso padrão das organizações que hoje é Leitor vira Leitor da biblioteca: quem só tinha o acesso padrão deixa
-- de ver o INCFlow e passa a ver só a Biblioteca. O Leitor dado à mão, a uma pessoa ou a um grupo, fica como está,
-- e o acesso padrão definido numa área, num processo ou num POP também.
-- ANTES DE APLICAR: dê o papel Leitor a quem precisa continuar vendo o INCFlow sem editar.
update public.acessos a
set papel = 'leitor_biblioteca', atualizado_em = now()
from public.grupos g
where a.grupo_id = g.id and g.padrao and a.recurso_tipo = 'organizacao' and a.papel = 'leitor';

-- OPCIONAL. Organização sem acesso padrão continua sem. Para toda pessoa cadastrada passar a consultar a Biblioteca
-- de todas as organizações, tire o comentário do bloco abaixo antes de rodar (ou escolha "Leitor da biblioteca" em
-- Organização › Acessos › Acesso padrão, uma organização por vez).
-- insert into public.acessos (tenant_id, recurso_tipo, recurso_id, grupo_id, papel)
-- select o.tenant_id, 'organizacao', o.id, g.id, 'leitor_biblioteca'
-- from public.organizacoes o
-- join public.grupos g on g.tenant_id = o.tenant_id and g.padrao
-- on conflict do nothing;
