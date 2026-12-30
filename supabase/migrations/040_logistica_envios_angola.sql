-- VORA 313 — logística por município, expedições por vendedor e tracking mock.
-- Tarifas existentes são preservadas; as taxas por kg começam em zero até
-- a equipa comercial confirmar um tarifário por modalidade e zona.
begin;

alter table public.produtos
  add column if not exists peso_kg numeric(10,3) not null default 0.5
    check (peso_kg > 0 and peso_kg <= 10000),
  add column if not exists comprimento_cm numeric(10,2)
    check (comprimento_cm is null or (comprimento_cm > 0 and comprimento_cm <= 5000)),
  add column if not exists largura_cm numeric(10,2)
    check (largura_cm is null or (largura_cm > 0 and largura_cm <= 5000)),
  add column if not exists altura_cm numeric(10,2)
    check (altura_cm is null or (altura_cm > 0 and altura_cm <= 5000));

alter table public.venda_itens
  add column if not exists peso_kg numeric(10,3) not null default 0.5
    check (peso_kg > 0 and peso_kg <= 10000),
  add column if not exists comprimento_cm numeric(10,2),
  add column if not exists largura_cm numeric(10,2),
  add column if not exists altura_cm numeric(10,2);

alter table public.produtos
  drop constraint if exists produtos_dimensoes_embalagem_completas_check;
alter table public.produtos
  add constraint produtos_dimensoes_embalagem_completas_check
  check (
    (comprimento_cm is null and largura_cm is null and altura_cm is null)
    or (comprimento_cm is not null and largura_cm is not null and altura_cm is not null)
  );

alter table public.venda_itens
  drop constraint if exists venda_itens_dimensoes_embalagem_completas_check;
alter table public.venda_itens
  add constraint venda_itens_dimensoes_embalagem_completas_check
  check (
    (comprimento_cm is null and largura_cm is null and altura_cm is null)
    or (comprimento_cm is not null and largura_cm is not null and altura_cm is not null)
  );

alter table public.vendas
  add column if not exists provincia text,
  add column if not exists municipio text,
  add column if not exists modalidade_envio text not null default 'padrao'
    check (modalidade_envio in ('full', 'flex', 'padrao'));

create table if not exists public.tarifas_entrega (
  id uuid primary key default gen_random_uuid(),
  chave_legado text not null unique,
  provincia text not null,
  municipio text not null,
  taxa_base_aoa numeric(14,2) not null check (taxa_base_aoa >= 0),
  taxa_por_kg_aoa numeric(14,2) not null default 0 check (taxa_por_kg_aoa >= 0),
  peso_incluido_kg numeric(10,3) not null default 0 check (peso_incluido_kg >= 0),
  divisor_volumetrico numeric(10,2) not null default 5000 check (divisor_volumetrico > 0),
  padrao_ativo boolean not null default true,
  flex_ativo boolean not null default false,
  taxa_flex_base_aoa numeric(14,2),
  taxa_flex_por_kg_aoa numeric(14,2),
  adicional_flex_aoa numeric(14,2) not null default 0 check (adicional_flex_aoa >= 0),
  prazo_flex text,
  full_ativo boolean not null default false,
  taxa_full_base_aoa numeric(14,2),
  prazo_full text,
  prazo_padrao text not null default '3–5 dias úteis',
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint tarifas_entrega_taxa_flex_check
    check (taxa_flex_base_aoa is null or taxa_flex_base_aoa >= 0),
  constraint tarifas_entrega_taxa_full_check
    check (taxa_full_base_aoa is null or taxa_full_base_aoa >= 0),
  constraint tarifas_entrega_zona_unica unique (provincia, municipio, chave_legado)
);

insert into public.tarifas_entrega
  (chave_legado, provincia, municipio, taxa_base_aoa, taxa_por_kg_aoa,
   peso_incluido_kg, flex_ativo, taxa_flex_base_aoa, taxa_flex_por_kg_aoa,
   prazo_flex, prazo_padrao)
values
  ('Luanda Centro', 'Luanda', 'Luanda', 1000, 0, 0, true, 1000, 0, 'No mesmo dia · simulado', '24–48 horas'),
  ('Ingombota', 'Luanda', 'Ingombota', 1000, 0, 0, true, 1000, 0, 'No mesmo dia · simulado', '24–48 horas'),
  ('Maianga', 'Luanda', 'Maianga', 1200, 0, 0, true, 1200, 0, 'No mesmo dia · simulado', '24–48 horas'),
  ('Rangel', 'Luanda', 'Rangel', 1500, 0, 0, true, 1500, 0, 'No mesmo dia · simulado', '24–48 horas'),
  ('Cazenga', 'Luanda', 'Cazenga', 2000, 0, 0, true, 2000, 0, 'No mesmo dia · simulado', '48 horas'),
  ('Viana', 'Luanda', 'Viana', 3500, 0, 0, true, 3500, 0, 'No mesmo dia · simulado', '48 horas'),
  ('Talatona', 'Luanda', 'Talatona', 4000, 0, 0, true, 4000, 0, 'No mesmo dia · simulado', '24 horas'),
  ('Kilamba', 'Luanda', 'Kilamba', 4500, 0, 0, true, 4500, 0, 'No mesmo dia · simulado', '24–48 horas'),
  ('Benfica', 'Luanda', 'Benfica', 3000, 0, 0, true, 3000, 0, 'No mesmo dia · simulado', '24–48 horas'),
  ('Ondjiva (Cunene)', 'Cunene', 'Cuanhama', 1500, 0, 0, false, null, null, null, '3–5 dias úteis'),
  ('Cuanhama (Ondjiva)', 'Cunene', 'Cuanhama', 1500, 0, 0, false, null, null, null, '3–5 dias úteis'),
  ('Ombadja (Xangongo)', 'Cunene', 'Ombadja', 2500, 0, 0, false, null, null, null, '3–5 dias úteis'),
  ('Cuvelai (Cunene)', 'Cunene', 'Cuvelai', 2500, 0, 0, false, null, null, null, '3–5 dias úteis'),
  ('Namacunde (Santa Clara)', 'Cunene', 'Namacunde', 2000, 0, 0, false, null, null, null, '3–5 dias úteis'),
  ('Curoca (Cunene)', 'Cunene', 'Curoca', 3500, 0, 0, false, null, null, null, '3–5 dias úteis'),
  ('Cahama (Cunene)', 'Cunene', 'Cahama', 3000, 0, 0, false, null, null, null, '3–5 dias úteis'),
  ('Outro (Cunene)', 'Cunene', 'Outra zona', 4000, 0, 0, false, null, null, null, '3–5 dias úteis')
on conflict (chave_legado) do update set
  provincia = excluded.provincia,
  municipio = excluded.municipio,
  taxa_base_aoa = excluded.taxa_base_aoa,
  taxa_por_kg_aoa = excluded.taxa_por_kg_aoa,
  peso_incluido_kg = excluded.peso_incluido_kg,
  flex_ativo = excluded.flex_ativo,
  taxa_flex_base_aoa = excluded.taxa_flex_base_aoa,
  taxa_flex_por_kg_aoa = excluded.taxa_flex_por_kg_aoa,
  prazo_flex = excluded.prazo_flex,
  prazo_padrao = excluded.prazo_padrao,
  atualizado_em = now();

create table if not exists public.centros_logisticos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  provincia text not null,
  municipio text not null,
  modo text not null default 'mock' check (modo in ('mock', 'operacional')),
  ativo boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.stock_logistico (
  id uuid primary key default gen_random_uuid(),
  centro_logistico_id uuid not null references public.centros_logisticos(id) on delete restrict,
  produto_id text not null references public.produtos(id) on delete restrict,
  vendedor_id uuid not null references public.vendedores(id) on delete restrict,
  quantidade_disponivel integer not null default 0 check (quantidade_disponivel >= 0),
  quantidade_reservada integer not null default 0 check (quantidade_reservada >= 0),
  atualizado_em timestamptz not null default now(),
  unique (centro_logistico_id, produto_id)
);

create table if not exists public.envios (
  id uuid primary key default gen_random_uuid(),
  venda_vendedor_id text not null unique references public.vendas_vendedor(id) on delete restrict,
  venda_id text not null references public.vendas(id) on delete restrict,
  vendedor_id uuid not null references public.vendedores(id) on delete restrict,
  centro_logistico_id uuid references public.centros_logisticos(id) on delete restrict,
  codigo_rastreio text not null unique,
  modalidade text not null default 'padrao' check (modalidade in ('full', 'flex', 'padrao')),
  estado text not null default 'pago'
    check (estado in ('pago', 'preparacao', 'enviado', 'em_transito', 'entregue', 'devolvido')),
  provedor text not null default 'vora_mock',
  sandbox boolean not null default true,
  valor_frete_aoa numeric(14,2) not null default 0 check (valor_frete_aoa >= 0),
  peso_fisico_kg numeric(10,3) not null default 0 check (peso_fisico_kg >= 0),
  peso_volumetrico_kg numeric(10,3) not null default 0 check (peso_volumetrico_kg >= 0),
  peso_cobravel_kg numeric(10,3) not null default 0 check (peso_cobravel_kg >= 0),
  provincia text,
  municipio text,
  etiqueta jsonb not null default '{}'::jsonb check (jsonb_typeof(etiqueta) = 'object'),
  estimativa_entrega timestamptz,
  preparado_em timestamptz,
  enviado_em timestamptz,
  entregue_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_envios_vendedor_estado on public.envios(vendedor_id, estado, criado_em desc);
create index if not exists idx_envios_venda on public.envios(venda_id);
create index if not exists idx_tarifas_entrega_ativas on public.tarifas_entrega(provincia, municipio) where ativo = true;

create table if not exists public.envio_eventos (
  id bigint generated by default as identity primary key,
  envio_id uuid not null references public.envios(id) on delete restrict,
  estado text not null check (estado in ('pago', 'preparacao', 'enviado', 'em_transito', 'entregue', 'devolvido')),
  origem text not null default 'sistema' check (origem in ('sistema', 'vendedor', 'administrador', 'transportadora_mock')),
  ator_id uuid references auth.users(id) on delete set null,
  descricao text not null default '',
  criado_em timestamptz not null default now()
);

create index if not exists idx_envio_eventos_envio_data on public.envio_eventos(envio_id, criado_em desc);

create table if not exists public.devolucoes (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.envios(id) on delete restrict,
  venda_id text not null references public.vendas(id) on delete restrict,
  uid_cliente uuid not null references auth.users(id) on delete restrict,
  estado text not null default 'solicitada'
    check (estado in ('solicitada', 'aprovada', 'recusada', 'em_transito', 'recebida', 'reembolsada', 'encerrada')),
  motivo text not null,
  descricao text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_devolucoes_venda on public.devolucoes(venda_id, criado_em desc);
create unique index if not exists uq_devolucao_aberta_por_envio
  on public.devolucoes(envio_id)
  where estado in ('solicitada', 'aprovada', 'em_transito', 'recebida');

create table if not exists public.devolucao_eventos (
  id bigint generated by default as identity primary key,
  devolucao_id uuid not null references public.devolucoes(id) on delete restrict,
  estado text not null check (estado in ('solicitada', 'aprovada', 'recusada', 'em_transito', 'recebida', 'reembolsada', 'encerrada')),
  origem text not null default 'sistema' check (origem in ('comprador', 'vendedor', 'administrador', 'sistema')),
  ator_id uuid references auth.users(id) on delete set null,
  descricao text not null default '',
  criado_em timestamptz not null default now()
);
create index if not exists idx_devolucao_eventos_registo on public.devolucao_eventos(devolucao_id, criado_em desc);

alter table public.tarifas_entrega enable row level security;
alter table public.centros_logisticos enable row level security;
alter table public.stock_logistico enable row level security;
alter table public.envios enable row level security;
alter table public.envio_eventos enable row level security;
alter table public.devolucoes enable row level security;
alter table public.devolucao_eventos enable row level security;

revoke all on public.tarifas_entrega, public.centros_logisticos, public.stock_logistico,
  public.envios, public.envio_eventos, public.devolucoes, public.devolucao_eventos from anon, authenticated;
grant all on public.tarifas_entrega, public.centros_logisticos, public.stock_logistico,
  public.envios, public.envio_eventos, public.devolucoes, public.devolucao_eventos to service_role;

create or replace function public.criar_envio_venda_vendedor()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pedido public.vendas%rowtype;
  tarifa public.tarifas_entrega%rowtype;
  peso_vendedor numeric(10,3) := 0;
  volume_vendedor numeric(16,2) := 0;
  peso_total numeric(10,3) := 0;
  frete_alocado numeric(14,2) := 0;
  codigo text;
begin
  select * into pedido from public.vendas where id = new.pedido_id;
  if not found then return new; end if;

  select * into tarifa
  from public.tarifas_entrega
  where ativo = true
    and (chave_legado = pedido.bairro
      or (provincia = pedido.provincia and municipio = pedido.municipio))
  order by case when chave_legado = pedido.bairro then 0 else 1 end
  limit 1;

  select
    coalesce(sum(coalesce(i.peso_kg, 0.5) * i.quantidade), 0),
    coalesce(sum(coalesce(i.comprimento_cm, 0) * coalesce(i.largura_cm, 0)
      * coalesce(i.altura_cm, 0) * i.quantidade), 0)
  into peso_vendedor, volume_vendedor
  from public.venda_itens i
  where i.venda_id = new.pedido_id and i.vendedor_id = new.uid_vendedor;

  select coalesce(sum(coalesce(i.peso_kg, 0.5) * i.quantidade), 0)
  into peso_total from public.venda_itens i where i.venda_id = new.pedido_id;

  if peso_total > 0 then
    frete_alocado := round(coalesce(pedido.frete, 0) * peso_vendedor / peso_total, 2);
  elsif new.valor_venda > 0 then
    frete_alocado := round(coalesce(pedido.frete, 0) * new.valor_venda
      / greatest((select sum(valor_venda) from public.vendas_vendedor where pedido_id = new.pedido_id), 1), 2);
  end if;

  codigo := 'ENV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));
  insert into public.envios (
    venda_vendedor_id, venda_id, vendedor_id, codigo_rastreio, modalidade,
    estado, valor_frete_aoa, peso_fisico_kg, peso_volumetrico_kg,
    peso_cobravel_kg, provincia, municipio, estimativa_entrega
  ) values (
    new.id, new.pedido_id, new.uid_vendedor, codigo,
    coalesce(pedido.modalidade_envio, 'padrao'), 'pago', frete_alocado,
    peso_vendedor,
    case when coalesce(tarifa.divisor_volumetrico, 5000) > 0
      then round(volume_vendedor / coalesce(tarifa.divisor_volumetrico, 5000), 3) else 0 end,
    greatest(peso_vendedor, case when coalesce(tarifa.divisor_volumetrico, 5000) > 0
      then round(volume_vendedor / coalesce(tarifa.divisor_volumetrico, 5000), 3) else 0 end),
    coalesce(pedido.provincia, tarifa.provincia), coalesce(pedido.municipio, tarifa.municipio),
    now() + case when pedido.modalidade_envio = 'flex' then interval '1 day' else interval '5 days' end
  ) on conflict (venda_vendedor_id) do nothing;

  insert into public.envio_eventos (envio_id, estado, origem, descricao)
  select id, 'pago', 'sistema', 'Pagamento confirmado; expedição criada em modo de demonstração.'
  from public.envios where venda_vendedor_id = new.id
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists vendas_vendedor_criar_envio on public.vendas_vendedor;
create trigger vendas_vendedor_criar_envio
after insert on public.vendas_vendedor
for each row execute procedure public.criar_envio_venda_vendedor();

-- Pedidos ainda em curso recebem uma expedição sem alterar pagamentos, saldos
-- ou estados históricos. Pedidos já entregues mantêm o rastreio público antigo.
with pacotes as (
  select i.venda_id, i.vendedor_id,
    coalesce(sum(coalesce(i.peso_kg, 0.5) * i.quantidade), 0)::numeric(10,3) as peso_fisico,
    coalesce(sum(coalesce(i.comprimento_cm, 0) * coalesce(i.largura_cm, 0)
      * coalesce(i.altura_cm, 0) * i.quantidade), 0)::numeric(16,2) as volume_cm3
  from public.venda_itens i
  where i.vendedor_id is not null
  group by i.venda_id, i.vendedor_id
), totais as (
  select venda_id, sum(peso_fisico)::numeric(10,3) as peso_total
  from pacotes group by venda_id
)
insert into public.envios (
  venda_vendedor_id, venda_id, vendedor_id, codigo_rastreio, modalidade,
  estado, provedor, sandbox, valor_frete_aoa, peso_fisico_kg,
  peso_volumetrico_kg, peso_cobravel_kg, provincia, municipio, estimativa_entrega
)
select vv.id, vv.pedido_id, vv.uid_vendedor,
  'ENV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)),
  coalesce(v.modalidade_envio, 'padrao'),
  case vv.status when 'em_preparacao' then 'preparacao' when 'enviado' then 'enviado' else 'pago' end,
  'vora_mock', true,
  case when coalesce(t.peso_total, 0) > 0
    then round(coalesce(v.frete, 0) * coalesce(p.peso_fisico, 0) / t.peso_total, 2)
    else 0 end,
  coalesce(p.peso_fisico, 0),
  case when coalesce(z.divisor_volumetrico, 5000) > 0
    then round(coalesce(p.volume_cm3, 0) / coalesce(z.divisor_volumetrico, 5000), 3) else 0 end,
  greatest(coalesce(p.peso_fisico, 0), case when coalesce(z.divisor_volumetrico, 5000) > 0
    then round(coalesce(p.volume_cm3, 0) / coalesce(z.divisor_volumetrico, 5000), 3) else 0 end),
  coalesce(v.provincia, z.provincia), coalesce(v.municipio, z.municipio),
  now() + interval '5 days'
from public.vendas_vendedor vv
join public.vendas v on v.id = vv.pedido_id
left join pacotes p on p.venda_id = vv.pedido_id and p.vendedor_id = vv.uid_vendedor
left join totais t on t.venda_id = vv.pedido_id
left join lateral (
  select tarifa.divisor_volumetrico, tarifa.provincia, tarifa.municipio
  from public.tarifas_entrega tarifa
  where tarifa.ativo = true and tarifa.chave_legado = v.bairro
  limit 1
) z on true
where vv.status in ('pago', 'em_preparacao', 'enviado')
  and v.status in ('pago', 'em_preparacao', 'enviado')
  and not exists (select 1 from public.envios e where e.venda_vendedor_id = vv.id)
on conflict (venda_vendedor_id) do nothing;

insert into public.envio_eventos (envio_id, estado, origem, descricao, criado_em)
select e.id, e.estado, 'sistema', 'Estado importado do pedido existente.', e.criado_em
from public.envios e
where not exists (select 1 from public.envio_eventos ev where ev.envio_id = e.id);

create or replace function public.atualizar_envio_autorizado(
  p_envio_id uuid,
  p_actor_id uuid,
  p_estado text,
  p_origem text default 'vendedor',
  p_descricao text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  envio public.envios%rowtype;
  perfil public.profiles%rowtype;
  pedido public.vendas%rowtype;
  todos_preparados boolean;
  todos_enviados boolean;
  todos_entregues boolean;
  novo_estado_pedido text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Atualização de expedição restrita ao serviço.' using errcode = '42501';
  end if;
  if p_estado not in ('preparacao', 'enviado', 'em_transito', 'entregue') then
    raise exception 'Estado de expedição inválido.' using errcode = '22023';
  end if;
  if p_origem not in ('vendedor', 'administrador', 'transportadora_mock') then
    raise exception 'Origem do evento inválida.' using errcode = '22023';
  end if;
  select * into envio from public.envios where id = p_envio_id for update;
  if not found then raise exception 'Expedição não encontrada.' using errcode = 'P0002'; end if;
  select * into perfil from public.profiles where id = p_actor_id;
  if not found or perfil.ativo = false then
    raise exception 'Utilizador sem permissão para atualizar esta expedição.' using errcode = '42501';
  end if;
  if perfil.role <> 'admin' and envio.vendedor_id <> p_actor_id then
    raise exception 'Esta expedição não pertence à sua loja.' using errcode = '42501';
  end if;
  if perfil.role <> 'admin' and not exists (
    select 1 from public.vendedores where id = p_actor_id and status = 'aprovado' and ativo = true
  ) then
    raise exception 'A conta de vendedor não está ativa.' using errcode = '42501';
  end if;
  if not (
    (envio.estado = 'pago' and p_estado = 'preparacao')
    or (envio.estado = 'preparacao' and p_estado = 'enviado')
    or (envio.estado = 'enviado' and p_estado in ('em_transito', 'entregue'))
    or (envio.estado = 'em_transito' and p_estado = 'entregue')
  ) then
    raise exception 'A expedição não pode avançar de % para %.', envio.estado, p_estado using errcode = '23514';
  end if;

  update public.envios set
    estado = p_estado,
    preparado_em = case when p_estado = 'preparacao' then coalesce(preparado_em, now()) else preparado_em end,
    enviado_em = case when p_estado in ('enviado', 'em_transito') then coalesce(enviado_em, now()) else enviado_em end,
    entregue_em = case when p_estado = 'entregue' then now() else entregue_em end,
    atualizado_em = now()
  where id = p_envio_id;
  insert into public.envio_eventos (envio_id, estado, origem, ator_id, descricao)
  values (p_envio_id, p_estado, p_origem, p_actor_id, left(coalesce(p_descricao, ''), 500));

  select * into pedido from public.vendas where id = envio.venda_id;
  update public.vendas_vendedor set status = case
    when p_estado = 'preparacao' then 'em_preparacao'
    when p_estado in ('enviado', 'em_transito') then 'enviado'
    when p_estado = 'entregue' then 'entregue'
    else status end, atualizado_em = now()
  where id = envio.venda_vendedor_id;

  select
    bool_and(estado in ('preparacao', 'enviado', 'em_transito', 'entregue')),
    bool_and(estado in ('enviado', 'em_transito', 'entregue')),
    bool_and(estado = 'entregue')
  into todos_preparados, todos_enviados, todos_entregues
  from public.envios where venda_id = envio.venda_id;

  novo_estado_pedido := case
    when todos_entregues then 'entregue'
    when todos_enviados then 'enviado'
    when todos_preparados then 'em_preparacao'
    else null end;
  if novo_estado_pedido is not null and pedido.status <> novo_estado_pedido then
    if (pedido.status = 'pago' and novo_estado_pedido in ('em_preparacao', 'enviado', 'entregue'))
      or (pedido.status = 'em_preparacao' and novo_estado_pedido in ('enviado', 'entregue'))
      or (pedido.status = 'enviado' and novo_estado_pedido = 'entregue') then
      perform public.atualizar_estado_pedido(pedido.codigo_rastreio, novo_estado_pedido);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'envioId', envio.id, 'estado', p_estado);
end;
$$;

create or replace function public.alterar_modalidade_envio_autorizada(
  p_envio_id uuid,
  p_actor_id uuid,
  p_modalidade text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  envio public.envios%rowtype;
  perfil public.profiles%rowtype;
  tarifa public.tarifas_entrega%rowtype;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Alteração de modalidade restrita ao serviço.' using errcode = '42501';
  end if;
  if p_modalidade not in ('full', 'flex', 'padrao') then
    raise exception 'Modalidade de envio inválida.' using errcode = '22023';
  end if;
  select * into envio from public.envios where id = p_envio_id for update;
  if not found then raise exception 'Expedição não encontrada.' using errcode = 'P0002'; end if;
  select * into perfil from public.profiles where id = p_actor_id;
  if not found or perfil.ativo = false or (perfil.role <> 'admin' and envio.vendedor_id <> p_actor_id) then
    raise exception 'Sem permissão para alterar esta expedição.' using errcode = '42501';
  end if;
  if perfil.role <> 'admin' and not exists (
    select 1 from public.vendedores where id = p_actor_id and status = 'aprovado' and ativo = true
  ) then
    raise exception 'A conta de vendedor não está ativa.' using errcode = '42501';
  end if;
  if envio.estado <> 'pago' then
    raise exception 'A modalidade só pode ser alterada antes da preparação.' using errcode = '23514';
  end if;
  select * into tarifa from public.tarifas_entrega
  where ativo = true and provincia = envio.provincia and municipio = envio.municipio
  limit 1;
  if not found then raise exception 'Tarifa desta zona não encontrada.' using errcode = 'P0002'; end if;
  if p_modalidade = 'full' and not tarifa.full_ativo then
    raise exception 'Full ainda não está configurado para esta zona.' using errcode = '23514';
  elsif p_modalidade = 'flex' and not tarifa.flex_ativo then
    raise exception 'Flex não está disponível para esta zona.' using errcode = '23514';
  elsif p_modalidade = 'padrao' and not tarifa.padrao_ativo then
    raise exception 'Envio Padrão não está disponível para esta zona.' using errcode = '23514';
  end if;
  if p_modalidade = 'full' then
    raise exception 'Full exige stock reservado num centro logístico.' using errcode = '23514';
  end if;
  update public.envios set modalidade = p_modalidade, atualizado_em = now() where id = p_envio_id;
  return jsonb_build_object('ok', true, 'envioId', p_envio_id, 'modalidade', p_modalidade);
end;
$$;

revoke all on function public.criar_envio_venda_vendedor() from public, anon, authenticated;
revoke all on function public.atualizar_envio_autorizado(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.alterar_modalidade_envio_autorizada(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.atualizar_envio_autorizado(uuid, uuid, text, text, text) to service_role;
grant execute on function public.alterar_modalidade_envio_autorizada(uuid, uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
