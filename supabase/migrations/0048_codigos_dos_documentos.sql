-- Decisão 271: código próprio para cada documento, único na plataforma inteira.
--   Processo: PR-XXX-XXX-XXX   POP: PO-XXX-XXX-XXX   Fluxograma "como deve ser" (To Be): FL-XXX-XXX-XXX
--   (o fluxograma "como é" (As Is) usa o código do processo, como antes).
-- Oito caracteres sorteados e um de conferência, sem os que se confundem (0/O, 1/I/L). A conferência é a soma
-- ponderada dos oito (pesos 1 a 8) módulo 31, a mesma conta de `lib/codigo.ts`.
-- Antes, o POP usava o código do processo (vários POPs com o mesmo código) e o código só era único na organização.
-- Os códigos que já existiam são trocados pelos novos; o antigo fica em `codigo_antigo`, para a busca continuar
-- achando o documento. As versões já publicadas guardam o código da época e não mudam.
-- Enquanto esta migração não for aplicada, o app continua criando códigos no formato antigo.

create or replace function public.incflow_codigo_novo(prefixo text) returns text
language plpgsql volatile set search_path = public as $$
declare
  alfabeto constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  oito text := '';
  soma int := 0;
  k int;
  c text;
begin
  for i in 1..8 loop
    k := floor(random() * 31)::int;           -- 0 a 30
    oito := oito || substr(alfabeto, k + 1, 1);
    soma := soma + i * k;
  end loop;
  c := oito || substr(alfabeto, (soma % 31) + 1, 1);
  return prefixo || '-' || substr(c, 1, 3) || '-' || substr(c, 4, 3) || '-' || substr(c, 7, 3);
end $$;

-- 1. Guardar o código antigo.
alter table public.processos add column if not exists codigo_antigo text;
alter table public.pops add column if not exists codigo_antigo text;
alter table public.fluxogramas add column if not exists codigo_antigo text;

-- 2. Tirar as regras do formato antigo (os nomes vêm do `check` escrito junto da coluna).
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tabela, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.processos'::regclass, 'public.pops'::regclass, 'public.fluxogramas'::regclass)
      and pg_get_constraintdef(c.oid) like '%codigo%'
  loop
    execute format('alter table %s drop constraint %I', r.tabela, r.conname);
  end loop;
end $$;

-- 3. Os códigos novos. Um sorteio repetido (chance desprezível) é sorteado de novo.
do $$
declare r record; novo text;
begin
  for r in select id, codigo from public.processos where codigo !~ '^PR-' loop
    loop
      novo := public.incflow_codigo_novo('PR');
      exit when not exists (select 1 from public.processos where codigo = novo);
    end loop;
    update public.processos set codigo_antigo = r.codigo, codigo = novo where id = r.id;
  end loop;

  for r in select id, codigo from public.pops where codigo !~ '^PO-' loop
    loop
      novo := public.incflow_codigo_novo('PO');
      exit when not exists (select 1 from public.pops where codigo = novo);
    end loop;
    update public.pops set codigo_antigo = r.codigo, codigo = novo where id = r.id;
  end loop;

  -- O As Is que tinha o código do processo continua com ele (o novo). Os outros ganham um FL próprio.
  update public.fluxogramas f set codigo_antigo = f.codigo, codigo = p.codigo
    from public.processos p
    where f.processo_id = p.id and f.tipo = 'as_is' and f.codigo = p.codigo_antigo;
  for r in select id, codigo from public.fluxogramas where codigo !~ '^(PR|FL)-' loop
    loop
      novo := public.incflow_codigo_novo('FL');
      exit when not exists (select 1 from public.fluxogramas where codigo = novo);
    end loop;
    update public.fluxogramas set codigo_antigo = r.codigo, codigo = novo where id = r.id;
  end loop;
end $$;

-- 4. As regras do formato novo e o código único na plataforma inteira (não só na organização).
alter table public.processos add constraint processos_codigo_formato
  check (codigo ~ '^PR-[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$');
alter table public.pops add constraint pops_codigo_formato
  check (codigo ~ '^PO-[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$');
alter table public.fluxogramas add constraint fluxogramas_codigo_formato
  check (codigo ~ '^(PR|FL)-[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$');
create unique index if not exists processos_codigo_unico on public.processos (codigo);
create unique index if not exists pops_codigo_unico on public.pops (codigo);
create unique index if not exists fluxogramas_codigo_unico on public.fluxogramas (codigo);
