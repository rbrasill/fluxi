-- Controle de acesso dentro do processo (decisão 179): o POP passa a ser o quarto nível (organização, área, processo
-- e POP), com acesso próprio e acesso restrito, e a organização da INC nasce com o acesso padrão Leitor.
-- Enquanto esta migração não for aplicada, o POP segue herdando do processo, sem exceções próprias.

-- O POP como recurso que recebe papéis.
alter table public.acessos drop constraint if exists acessos_recurso_tipo_check;
alter table public.acessos add constraint acessos_recurso_tipo_check check (recurso_tipo in ('organizacao', 'area', 'processo', 'pop'));

-- POP com acesso restrito: só vale quem está na lista dele, sem herdar do processo.
alter table public.pops add column if not exists restrito boolean not null default false;

-- POP excluído: os acessos dele saem junto.
drop trigger if exists acessos_do_pop_excluido on public.pops;
create trigger acessos_do_pop_excluido after delete on public.pops for each row execute function public.limpar_acessos_do_recurso('pop');

-- Acesso padrão (definido pelo Rafael em 03/12/2026): toda pessoa cadastrada nasce como Leitor na organização.
-- É o papel do grupo "Todas as pessoas" em cada organização; dá para mudar em Organização › Acessos › Acesso padrão.
insert into public.acessos (tenant_id, recurso_tipo, recurso_id, grupo_id, papel)
select o.tenant_id, 'organizacao', o.id, g.id, 'leitor'
from public.organizacoes o
join public.grupos g on g.tenant_id = o.tenant_id and g.padrao
on conflict do nothing;
