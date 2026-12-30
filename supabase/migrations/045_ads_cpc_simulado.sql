-- VORA 313 — campanhas patrocinadas em modo CPC simulado.
begin;

create table if not exists public.campanhas_ads (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores(id) on delete cascade,
  produto_id text not null references public.produtos(id) on delete cascade,
  orcamento_diario_aoa numeric(14,2) not null check (orcamento_diario_aoa between 1000 and 5000000),
  cpc_oferta_aoa numeric(14,2) not null check (cpc_oferta_aoa between 50 and 100000),
  estado text not null default 'ativa' check (estado in ('ativa', 'pausada', 'encerrada')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (cpc_oferta_aoa <= orcamento_diario_aoa)
);

create unique index if not exists uq_campanha_ads_ativa_produto
  on public.campanhas_ads(produto_id) where estado = 'ativa';
create index if not exists idx_campanhas_ads_vendedor
  on public.campanhas_ads(vendedor_id, criado_em desc);

create table if not exists public.campanhas_ads_eventos (
  id bigint generated always as identity primary key,
  campanha_id uuid not null references public.campanhas_ads(id) on delete cascade,
  tipo text not null check (tipo in ('impressao', 'clique')),
  visitante_hash text not null check (visitante_hash ~ '^[0-9a-f]{64}$'),
  dia date not null default current_date,
  criado_em timestamptz not null default now(),
  unique (campanha_id, tipo, visitante_hash, dia)
);
create index if not exists idx_campanhas_ads_eventos_dia
  on public.campanhas_ads_eventos(campanha_id, dia, tipo);

alter table public.campanhas_ads enable row level security;
alter table public.campanhas_ads_eventos enable row level security;
revoke all on public.campanhas_ads, public.campanhas_ads_eventos from public, anon, authenticated;
grant select on public.campanhas_ads to authenticated;
grant select, insert, update, delete on public.campanhas_ads, public.campanhas_ads_eventos to service_role;
drop policy if exists campanhas_ads_vendedor_admin_select on public.campanhas_ads;
create policy campanhas_ads_vendedor_admin_select on public.campanhas_ads
for select to authenticated using (vendedor_id = auth.uid() or public.is_admin());

create or replace function public.registrar_evento_campanha_ads(
  p_campanha_id uuid,
  p_tipo text,
  p_visitante_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  campanha public.campanhas_ads%rowtype;
  gasto_hoje numeric(14,2);
  novo_id bigint;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Registo de métricas de anúncios restrito ao serviço.' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('impressao', 'clique') then raise exception 'Tipo de métrica inválido.' using errcode = '22023'; end if;
  if p_visitante_hash is null or p_visitante_hash !~ '^[0-9a-f]{64}$' then raise exception 'Visitante inválido.' using errcode = '22023'; end if;
  select * into campanha from public.campanhas_ads where id = p_campanha_id for update;
  if not found or campanha.estado <> 'ativa' then return jsonb_build_object('ok', false, 'ignorado', true); end if;
  if not exists (
    select 1 from public.produtos p join public.vendedores v on v.id = p.vendedor_id
    where p.id = campanha.produto_id and p.vendedor_id = campanha.vendedor_id
      and p.ativo = true and p.vendedor_ativo = true and p.status_aprovacao = 'aprovado'
      and v.status = 'aprovado' and v.ativo = true
  ) then return jsonb_build_object('ok', false, 'ignorado', true); end if;
  if p_tipo = 'clique' then
    select coalesce(count(*) * campanha.cpc_oferta_aoa, 0) into gasto_hoje
    from public.campanhas_ads_eventos
    where campanha_id = campanha.id and tipo = 'clique' and dia = current_date;
    if gasto_hoje + campanha.cpc_oferta_aoa > campanha.orcamento_diario_aoa then
      return jsonb_build_object('ok', false, 'limite', true);
    end if;
  end if;
  insert into public.campanhas_ads_eventos (campanha_id, tipo, visitante_hash)
  values (campanha.id, p_tipo, p_visitante_hash)
  on conflict (campanha_id, tipo, visitante_hash, dia) do nothing
  returning id into novo_id;
  return jsonb_build_object('ok', true, 'registado', novo_id is not null);
end;
$$;
revoke all on function public.registrar_evento_campanha_ads(uuid, text, text) from public, anon, authenticated;
grant execute on function public.registrar_evento_campanha_ads(uuid, text, text) to service_role;

create or replace view public.anuncios_patrocinados_publicos
with (security_barrier = true)
as
select
  c.id as campanha_id,
  c.cpc_oferta_aoa,
  p.id as produto_id,
  p.nome,
  p.categoria,
  p.preco,
  p.preco_valor,
  p.descricao,
  p.imagens,
  p.estoque,
  p.frete_gratis,
  p.parcelas,
  p.vendedor_id,
  p.vendedor_nome,
  p.marca
from public.campanhas_ads c
join public.produtos p on p.id = c.produto_id and p.vendedor_id = c.vendedor_id
join public.vendedores v on v.id = c.vendedor_id
where c.estado = 'ativa' and v.status = 'aprovado' and v.ativo = true
  and p.ativo = true and p.vendedor_ativo = true and p.status_aprovacao = 'aprovado'
  and coalesce((
    select count(*) * c.cpc_oferta_aoa
    from public.campanhas_ads_eventos ae
    where ae.campanha_id = c.id and ae.tipo = 'clique' and ae.dia = current_date
  ), 0) < c.orcamento_diario_aoa;

revoke all on public.anuncios_patrocinados_publicos from public;
grant select on public.anuncios_patrocinados_publicos to anon, authenticated;

notify pgrst, 'reload schema';
commit;
