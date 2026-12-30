-- VORA 313 — comparação pública de ofertas do mesmo GTIN.
begin;

create or replace function public.gtin_valido(p_gtin text)
returns boolean
language plpgsql
immutable
strict
set search_path = public, pg_temp
as $$
declare
  codigo text := trim(p_gtin);
  soma integer := 0;
  peso integer := 3;
  indice integer;
begin
  if codigo !~ '^(\d{8}|\d{12}|\d{13}|\d{14})$' then return false; end if;
  for indice in reverse length(codigo) - 1..1 loop
    soma := soma + substr(codigo, indice, 1)::integer * peso;
    peso := case when peso = 3 then 1 else 3 end;
  end loop;
  return ((10 - (soma % 10)) % 10) = substr(codigo, length(codigo), 1)::integer;
end;
$$;

alter table public.produtos add column if not exists gtin text;
alter table public.produtos drop constraint if exists produtos_gtin_valido_chk;
alter table public.produtos add constraint produtos_gtin_valido_chk
  check (gtin is null or public.gtin_valido(gtin));
create index if not exists idx_produtos_gtin_publico
  on public.produtos(gtin) where gtin is not null and ativo = true and status_aprovacao = 'aprovado';

create or replace view public.catalogo_ofertas_publico
with (security_barrier = true)
as
with produtos_publicos as (
  select
    p.id as produto_id,
    p.gtin,
    p.nome,
    p.marca,
    p.categoria,
    p.preco,
    p.preco_valor,
    p.estoque,
    p.frete_gratis,
    p.parcelas,
    p.imagens,
    p.vendedor_id,
    p.vendedor_nome,
    coalesce(pr.media, 0)::numeric(5,2) as avaliacao_media,
    coalesce(pr.total, 0)::integer as avaliacao_total,
    coalesce(vr.pontuacao, 0)::numeric(5,1) as reputacao_vendedor
  from public.produtos p
  left join public.produto_avaliacoes_resumo pr on pr.produto_id = p.id
  left join public.vendedor_reputacao vr on vr.vendedor_id = p.vendedor_id
  where p.gtin is not null and public.gtin_valido(p.gtin)
    and p.vendedor_id is not null
    and p.ativo = true and p.vendedor_ativo = true and p.status_aprovacao = 'aprovado'
), grupos as (
  select gtin, count(distinct vendedor_id)::integer as total_vendedores
  from produtos_publicos
  group by gtin
  having count(distinct vendedor_id) >= 2
)
select
  p.produto_id,
  p.gtin,
  p.nome,
  p.marca,
  p.categoria,
  p.preco,
  p.preco_valor,
  p.estoque,
  p.frete_gratis,
  p.parcelas,
  p.imagens,
  p.vendedor_id,
  p.vendedor_nome,
  p.avaliacao_media,
  p.avaliacao_total,
  p.reputacao_vendedor,
  g.total_vendedores
from produtos_publicos p
join grupos g on g.gtin = p.gtin;

revoke all on public.catalogo_ofertas_publico from public;
grant select on public.catalogo_ofertas_publico to anon, authenticated;
revoke all on function public.gtin_valido(text) from public, anon, authenticated;
grant execute on function public.gtin_valido(text) to service_role;

notify pgrst, 'reload schema';
commit;
