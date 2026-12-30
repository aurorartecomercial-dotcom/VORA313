-- Reparação aditiva para a parte de avaliações de vendedores ausente.
-- Executar uma vez no projecto Supabase correcto antes de repetir 042-044.
-- Não altera avaliações de produtos, vendas existentes nem dados de clientes.
begin;

create table if not exists public.avaliacoes_vendedores (
  id uuid primary key default gen_random_uuid(),
  venda_id text not null references public.vendas(id) on delete restrict,
  vendedor_id uuid not null references public.vendedores(id) on delete restrict,
  uid_cliente uuid not null references auth.users(id) on delete restrict,
  nota integer not null check (nota between 1 and 5),
  comentario text,
  verificada boolean not null default true,
  data timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  constraint avaliacoes_vendedores_comentario_tamanho_chk
    check (comentario is null or char_length(comentario) <= 1000),
  constraint uq_avaliacao_vendedor_pedido
    unique (venda_id, vendedor_id, uid_cliente)
);

create index if not exists idx_avaliacoes_vendedores_vendedor
  on public.avaliacoes_vendedores(vendedor_id, data desc)
  where verificada = true;
create index if not exists idx_avaliacoes_vendedores_cliente
  on public.avaliacoes_vendedores(uid_cliente, data desc);

alter table public.avaliacoes_vendedores enable row level security;
revoke all on table public.avaliacoes_vendedores from public, anon, authenticated;
drop policy if exists avaliacoes_vendedores_public_select on public.avaliacoes_vendedores;
create policy avaliacoes_vendedores_public_select on public.avaliacoes_vendedores
for select to anon, authenticated using (verificada = true);
drop policy if exists avaliacoes_vendedores_admin_select on public.avaliacoes_vendedores;
create policy avaliacoes_vendedores_admin_select on public.avaliacoes_vendedores
for select to authenticated using (public.is_admin());

create or replace function public.registrar_avaliacao_vendedor(
  p_venda_id text,
  p_vendedor_id uuid,
  p_nota integer,
  p_comentario text default null
)
returns public.avaliacoes_vendedores
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_pedido public.vendas%rowtype;
  v_comentario text := nullif(left(trim(coalesce(p_comentario, '')), 1000), '');
  v_result public.avaliacoes_vendedores;
begin
  if v_uid is null then
    raise exception 'Inicie sessão para avaliar.' using errcode = '42501';
  end if;
  if p_nota is null or p_nota < 1 or p_nota > 5 then
    raise exception 'Nota inválida.' using errcode = '22023';
  end if;
  if p_venda_id is null or trim(p_venda_id) = '' or p_vendedor_id is null then
    raise exception 'Pedido e vendedor são obrigatórios.' using errcode = '22023';
  end if;

  select * into v_pedido
  from public.vendas
  where id = p_venda_id and uid_cliente = v_uid and status = 'entregue';
  if not found then
    raise exception 'Só é possível avaliar vendedores de pedidos entregues da sua conta.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.venda_itens vi
    where vi.venda_id = p_venda_id and vi.vendedor_id = p_vendedor_id
  ) then
    raise exception 'Este vendedor não pertence ao pedido indicado.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.avaliacoes_vendedores av
    where av.venda_id = p_venda_id and av.vendedor_id = p_vendedor_id and av.uid_cliente = v_uid
  ) then
    raise exception 'Este vendedor já foi avaliado neste pedido.' using errcode = '23505';
  end if;

  insert into public.avaliacoes_vendedores (
    venda_id, vendedor_id, uid_cliente, nota, comentario, verificada, data, criado_em
  ) values (
    p_venda_id, p_vendedor_id, v_uid, p_nota, v_comentario, true, now(), now()
  ) returning * into v_result;
  return v_result;
end;
$$;
revoke all on function public.registrar_avaliacao_vendedor(text, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.registrar_avaliacao_vendedor(text, uuid, integer, text) to authenticated;

create or replace view public.vendedor_avaliacoes_resumo as
select
  vendedor_id,
  round(avg(nota)::numeric, 2) as media,
  count(*)::integer as total,
  count(*) filter (where nota = 5)::integer as estrelas_5,
  count(*) filter (where nota = 4)::integer as estrelas_4,
  count(*) filter (where nota = 3)::integer as estrelas_3,
  count(*) filter (where nota = 2)::integer as estrelas_2,
  count(*) filter (where nota = 1)::integer as estrelas_1
from public.avaliacoes_vendedores
where verificada = true
group by vendedor_id;

create or replace view public.vendedor_avaliacoes_recentes as
select vendedor_id, nota, comentario, data, verificada
from public.avaliacoes_vendedores
where verificada = true
order by data desc;

revoke all on public.vendedor_avaliacoes_resumo, public.vendedor_avaliacoes_recentes from public;
grant select on public.vendedor_avaliacoes_resumo, public.vendedor_avaliacoes_recentes to anon, authenticated;

notify pgrst, 'reload schema';
commit;
