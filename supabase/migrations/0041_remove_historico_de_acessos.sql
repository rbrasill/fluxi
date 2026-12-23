-- Decisão 185: o Histórico de mudanças de acesso sai da plataforma por enquanto. Os acessos ainda estão sendo
-- testados, e o histórico volta depois, com uma tabela nova, quando o controle de acesso estiver validado.
-- Apaga a tabela e tudo o que ela guardou (decisão do Rafael em 03/12/2026). Não mexe em acessos, grupos nem pessoas.

drop table if exists public.acesso_eventos;
