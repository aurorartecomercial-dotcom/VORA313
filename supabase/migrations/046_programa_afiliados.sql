-- VORA 313 — atribuição de vendas e comissões internas de afiliados.
begin;

create table if not exists public.afiliados (
  id uuid primary key default gen_random_uuid(),
  uid_afiliado uuid not null unique references auth.users(id) on delete cascade,
  codigo text not null unique check (codigo ~ '^[A-Z0-9]{8,16}$'),
  percentual numeric(5,2) not null default 1.00 check (percentual > 0 and percentual <= 5),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.vendas add column if not exists afiliado_id uuid references public.afiliados(id) on delete set null;
create index if not exists idx_vendas_afiliado on public.vendas(afiliado_id, criado_em desc) where afiliado_id is not null;

create table if not exists public.comissoes_afiliados (
  id uuid primary key default gen_random_uuid(),
  venda_id text not null unique references public.vendas(id) on delete restrict,
  afiliado_id uuid not null references public.afiliados(id) on delete restrict,
  base_aoa numeric(14,2) not null check (base_aoa >= 0),
  percentual numeric(5,2) not null check (percentual > 0 and percentual <= 5),
  valor_aoa numeric(14,2) not null check (valor_aoa >= 0),
  estado text not null default 'pendente' check (estado in ('pendente', 'retido', 'disponivel', 'cancelado')),
  liberavel_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists idx_comissoes_afiliado_data
  on public.comissoes_afiliados(afiliado_id, criado_em desc);
create index if not exists idx_comissoes_afiliado_liberacao
  on public.comissoes_afiliados(estado, liberavel_em) where estado = 'retido';

alter table public.afiliados enable row level security;
alter table public.comissoes_afiliados enable row level security;
revoke all on public.afiliados, public.comissoes_afiliados from public, anon, authenticated;
grant select on public.afiliados, public.comissoes_afiliados to authenticated;
grant select, insert, update, delete on public.afiliados, public.comissoes_afiliados to service_role;

drop policy if exists afiliados_proprio_admin_select on public.afiliados;
create policy afiliados_proprio_admin_select on public.afiliados
for select to authenticated using (uid_afiliado = auth.uid() or public.is_admin());
drop policy if exists comissoes_afiliado_proprio_admin_select on public.comissoes_afiliados;
create policy comissoes_afiliado_proprio_admin_select on public.comissoes_afiliados
for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.afiliados a
    where a.id = comissoes_afiliados.afiliado_id and a.uid_afiliado = auth.uid()
  )
);

create or replace function public.atualizar_comissao_afiliado_por_pedido()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  afiliado public.afiliados%rowtype;
  base numeric(14,2);
  teto_vora numeric(14,2);
  valor_comissao numeric(14,2);
  status_anterior text;
begin
  if tg_op = 'UPDATE' then
    status_anterior := old.status;
  end if;
  if new.status = 'pago' and status_anterior is distinct from 'pago' and new.afiliado_id is not null then
    select * into afiliado from public.afiliados where id = new.afiliado_id and ativo = true;
    if found then
      base := greatest(coalesce(new.subtotal, 0) - coalesce(new.valor_desconto, 0), 0);
      select coalesce(sum(vi.comissao_vora), 0) into teto_vora
      from public.venda_itens vi where vi.venda_id = new.id;
      valor_comissao := least(round(base * afiliado.percentual / 100, 2), greatest(teto_vora, 0));
      if valor_comissao > 0 then
        insert into public.comissoes_afiliados (venda_id, afiliado_id, base_aoa, percentual, valor_aoa, estado)
        values (new.id, afiliado.id, base, afiliado.percentual, valor_comissao, 'pendente')
        on conflict (venda_id) do nothing;
      end if;
    end if;
  elsif new.status = 'entregue' and status_anterior is distinct from 'entregue' then
    update public.comissoes_afiliados ca set
      estado = 'retido',
      liberavel_em = case when exists (
        select 1 from public.disputas_vendas d where d.venda_id = new.id and d.status in ('aberta', 'aguardando_provas')
      ) then null else now() + interval '72 hours' end,
      atualizado_em = now()
    where ca.venda_id = new.id and ca.estado = 'pendente';
  elsif new.status = 'cancelado' and status_anterior is distinct from 'cancelado' then
    update public.comissoes_afiliados ca set estado = 'cancelado', liberavel_em = null, atualizado_em = now()
    where ca.venda_id = new.id and ca.estado in ('pendente', 'retido', 'disponivel');
  end if;
  return new;
end;
$$;

drop trigger if exists vendas_comissao_afiliado on public.vendas;
create trigger vendas_comissao_afiliado
after insert or update of status on public.vendas
for each row execute function public.atualizar_comissao_afiliado_por_pedido();

create or replace function public.atualizar_comissao_afiliado_por_disputa()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status in ('aberta', 'aguardando_provas') then
    update public.comissoes_afiliados set estado = 'retido', liberavel_em = null, atualizado_em = now()
    where venda_id = new.venda_id and estado in ('pendente', 'retido', 'disponivel');
  elsif new.status = 'resolvida_cliente' then
    update public.comissoes_afiliados set estado = 'cancelado', liberavel_em = null, atualizado_em = now()
    where venda_id = new.venda_id and estado in ('pendente', 'retido', 'disponivel');
  elsif new.status in ('resolvida_vendedor', 'cancelada') and not exists (
    select 1 from public.disputas_vendas d where d.venda_id = new.venda_id and d.status in ('aberta', 'aguardando_provas')
  ) then
    update public.comissoes_afiliados ca set
      estado = 'retido', liberavel_em = now() + interval '72 hours', atualizado_em = now()
    where ca.venda_id = new.venda_id and ca.estado = 'retido'
      and exists (select 1 from public.vendas v where v.id = new.venda_id and v.status = 'entregue');
  end if;
  return new;
end;
$$;
drop trigger if exists disputas_comissao_afiliado on public.disputas_vendas;
create trigger disputas_comissao_afiliado
after insert or update of status on public.disputas_vendas
for each row execute function public.atualizar_comissao_afiliado_por_disputa();

create or replace function public.liberar_comissoes_afiliados_vencidas()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  quantidade integer;
  valor numeric(14,2);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Liberação de comissões restrita ao serviço.' using errcode = '42501';
  end if;
  with liberadas as (
    update public.comissoes_afiliados ca set estado = 'disponivel', atualizado_em = now()
    where ca.estado = 'retido' and ca.liberavel_em <= now()
      and not exists (
        select 1 from public.disputas_vendas d where d.venda_id = ca.venda_id and d.status in ('aberta', 'aguardando_provas')
      )
    returning ca.valor_aoa
  ) select count(*)::integer, coalesce(sum(valor_aoa), 0) into quantidade, valor from liberadas;
  return jsonb_build_object('quantidade', quantidade, 'valorLiberado', valor);
end;
$$;
revoke all on function public.liberar_comissoes_afiliados_vencidas() from public, anon, authenticated;
grant execute on function public.liberar_comissoes_afiliados_vencidas() to service_role;

create or replace function public.obter_dashboard_afiliado(p_afiliado_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  vendas integer;
  pendente numeric(14,2);
  retido numeric(14,2);
  disponivel numeric(14,2);
  recentes jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Consulta de afiliado restrita ao serviço.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.afiliados a where a.id = p_afiliado_id and a.ativo = true) then
    raise exception 'Afiliado não encontrado ou inactivo.' using errcode = 'P0002';
  end if;
  select count(*)::integer into vendas from public.vendas v
  where v.afiliado_id = p_afiliado_id and v.status <> 'cancelado';
  select
    coalesce(sum(c.valor_aoa) filter (where c.estado = 'pendente'), 0),
    coalesce(sum(c.valor_aoa) filter (where c.estado = 'retido'), 0),
    coalesce(sum(c.valor_aoa) filter (where c.estado = 'disponivel'), 0)
  into pendente, retido, disponivel
  from public.comissoes_afiliados c where c.afiliado_id = p_afiliado_id;
  select coalesce(jsonb_agg(to_jsonb(registo)), '[]'::jsonb) into recentes from (
    select c.id, c.venda_id, c.base_aoa, c.percentual, c.valor_aoa, c.estado, c.liberavel_em, c.criado_em
    from public.comissoes_afiliados c where c.afiliado_id = p_afiliado_id
    order by c.criado_em desc limit 100
  ) registo;
  return jsonb_build_object(
    'vendas_atribuidas', vendas,
    'comissao_pendente', pendente,
    'comissao_retida', retido,
    'comissao_disponivel', disponivel,
    'comissoes', recentes
  );
end;
$$;
revoke all on function public.obter_dashboard_afiliado(uuid) from public, anon, authenticated;
grant execute on function public.obter_dashboard_afiliado(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
