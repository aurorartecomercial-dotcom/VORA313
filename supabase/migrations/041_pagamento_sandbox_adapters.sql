-- VORA 313 — adapters locais de pagamento sandbox.
-- Nenhum gateway real é chamado e nenhum pagamento é confirmado pelo browser.
begin;

create or replace function public.iniciar_pagamento_sandbox(
  p_venda_id text,
  p_uid_cliente uuid,
  p_metodo text,
  p_provedor text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pedido public.vendas%rowtype;
  v_pagamento public.pagamentos%rowtype;
  agora timestamptz := now();
  metodo_valido boolean := false;
  referencia_mock text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Criação do pagamento sandbox restrita ao serviço.' using errcode = '42501';
  end if;
  metodo_valido :=
    (p_metodo = 'multicaixa_express' and p_provedor = 'mock_multicaixa_express')
    or (p_metodo = 'multicaixa_referencia' and p_provedor = 'mock_multicaixa_referencia')
    or (p_metodo = 'cartao' and p_provedor in ('mock_bai', 'mock_bfa', 'mock_bic', 'mock_visa'));
  if not metodo_valido then raise exception 'Adapter sandbox incompatível com o método.' using errcode = '22023'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 16
     or length(trim(p_idempotency_key)) > 128
     or trim(p_idempotency_key) !~ '^[a-zA-Z0-9_-]+$' then
    raise exception 'Chave de pagamento inválida.' using errcode = '22023';
  end if;

  select * into pedido from public.vendas where id = p_venda_id for update;
  if not found then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  if pedido.uid_cliente <> p_uid_cliente then raise exception 'O pedido não pertence ao cliente informado.' using errcode = '42501'; end if;
  if pedido.status <> 'aguardando_pagamento' then raise exception 'Este pedido já não está disponível para pagamento.' using errcode = '23514'; end if;
  if pedido.expira_em is not null and pedido.expira_em < agora then raise exception 'Este pedido expirou. Crie um novo pedido.' using errcode = '23514'; end if;

  select * into v_pagamento from public.pagamentos
  where venda_id = pedido.id and idempotency_key = trim(p_idempotency_key)
  limit 1 for update;
  if found then return jsonb_build_object('ok', true, 'idempotente', true, 'pagamento', to_jsonb(v_pagamento)); end if;

  select * into v_pagamento from public.pagamentos
  where venda_id = pedido.id and status in ('criado', 'aguarda_cliente', 'aguarda_comprovativo', 'processando')
  order by criado_em desc limit 1 for update;
  if found then
    if v_pagamento.metodo <> p_metodo or v_pagamento.provedor <> p_provedor then
      raise exception 'Já existe uma tentativa de pagamento ativa para este pedido.' using errcode = '23514';
    end if;
    return jsonb_build_object('ok', true, 'idempotente', true, 'pagamento', to_jsonb(v_pagamento));
  end if;

  referencia_mock := 'VORA-SBX-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.pagamentos (
    venda_id, uid_cliente, codigo_rastreio, numero_fatura, valor, moeda, metodo,
    provedor, referencia, status, expira_em, idempotency_key, metadados
  ) values (
    pedido.id, pedido.uid_cliente, pedido.codigo_rastreio, pedido.numero_fatura,
    pedido.valor_total, 'AOA', p_metodo, p_provedor, referencia_mock,
    'aguarda_cliente', least(coalesce(pedido.expira_em, agora + interval '1 hour'), agora + interval '1 hour'),
    trim(p_idempotency_key), jsonb_build_object('sandbox', true, 'adapter', 'mock', 'criadoVia', 'checkout_web', 'criadoEm', agora)
  ) returning * into v_pagamento;

  insert into public.pagamentos_eventos (pagamento_id, uid_cliente, origem, tipo, detalhes)
  values (v_pagamento.id, pedido.uid_cliente, 'cliente', 'pagamento_sandbox_iniciado',
    jsonb_build_object('metodo', p_metodo, 'provedor', p_provedor, 'sandbox', true));

  update public.vendas as v set
    pagamento = coalesce(v.pagamento, '{}'::jsonb) || jsonb_build_object(
      'metodo', p_metodo, 'status', 'aguarda_cliente', 'pagamentoId', v_pagamento.id,
      'referencia', referencia_mock, 'sandbox', true, 'atualizadoEm', agora
    ),
    atualizado_em = agora
  where id = pedido.id;

  return jsonb_build_object('ok', true, 'idempotente', false, 'pagamento', to_jsonb(v_pagamento));
end;
$$;

revoke all on function public.iniciar_pagamento_sandbox(text, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.iniciar_pagamento_sandbox(text, uuid, text, text, text)
  to service_role;

create or replace function public.processar_pagamento_sandbox_webhook(
  p_pagamento_id uuid,
  p_evento_externo_id text,
  p_provedor text,
  p_status text,
  p_valor numeric,
  p_moeda text,
  p_provedor_pagamento_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pagamento public.pagamentos%rowtype;
  evento_existente public.pagamentos_eventos%rowtype;
  resultado jsonb;
  evento_id text := trim(coalesce(p_evento_externo_id, ''));
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Webhook de pagamento restrito ao serviço.' using errcode = '42501';
  end if;
  if p_provedor is null or p_provedor not in ('mock_multicaixa_express', 'mock_multicaixa_referencia', 'mock_bai', 'mock_bfa', 'mock_bic', 'mock_visa') then
    raise exception 'Provedor sandbox inválido.' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('pago', 'falhou') then
    raise exception 'Estado de pagamento inválido.' using errcode = '22023';
  end if;
  if evento_id = '' or length(evento_id) > 128 or evento_id !~ '^[a-zA-Z0-9._:-]+$' then
    raise exception 'Identificador do evento inválido.' using errcode = '22023';
  end if;

  select * into v_pagamento from public.pagamentos where id = p_pagamento_id for update;
  if not found then raise exception 'Pagamento não encontrado.' using errcode = 'P0002'; end if;
  if coalesce((v_pagamento.metadados ->> 'sandbox')::boolean, false) is distinct from true
     or v_pagamento.provedor <> p_provedor then
    raise exception 'Pagamento não pertence ao adapter sandbox informado.' using errcode = '23514';
  end if;
  if p_valor is null or p_moeda is distinct from 'AOA' or v_pagamento.moeda <> 'AOA' or p_valor <> v_pagamento.valor then
    raise exception 'Valor ou moeda do webhook não corresponde ao pagamento.' using errcode = '23514';
  end if;

  select * into evento_existente from public.pagamentos_eventos
  where evento_externo_id = evento_id limit 1;
  if found then
    if evento_existente.pagamento_id = v_pagamento.id then
      return jsonb_build_object('ok', true, 'idempotente', true, 'pagamentoId', v_pagamento.id, 'status', v_pagamento.status);
    end if;
    raise exception 'O evento já pertence a outro pagamento.' using errcode = '23505';
  end if;

  if p_status = 'pago' then
    resultado := public.confirmar_pagamento_vora(
      v_pagamento.id, evento_id, nullif(trim(coalesce(p_provedor_pagamento_id, '')), ''), 'provedor',
      jsonb_build_object('sandbox', true, 'adapter', 'mock', 'provedor', p_provedor, 'status', p_status)
    );
    return resultado || jsonb_build_object('sandbox', true);
  end if;

  if v_pagamento.status = 'pago' then
    raise exception 'Um pagamento confirmado não pode ser marcado como falhado.' using errcode = '23514';
  end if;
  if v_pagamento.status in ('falhou', 'expirado', 'cancelado', 'reembolsado') then
    raise exception 'Este pagamento já está encerrado.' using errcode = '23514';
  end if;

  update public.pagamentos set
    status = 'falhou',
    provedor_pagamento_id = coalesce(nullif(trim(coalesce(p_provedor_pagamento_id, '')), ''), provedor_pagamento_id),
    metadados = coalesce(metadados, '{}'::jsonb) || jsonb_build_object('falhouEm', now())
  where id = v_pagamento.id;
  update public.vendas as pedido_venda set
    pagamento = coalesce(pedido_venda.pagamento, '{}'::jsonb) || jsonb_build_object('status', 'falhou', 'pagamentoId', v_pagamento.id),
    atualizado_em = now()
  where pedido_venda.id = v_pagamento.venda_id;
  insert into public.pagamentos_eventos (pagamento_id, uid_cliente, origem, tipo, evento_externo_id, detalhes)
  values (v_pagamento.id, v_pagamento.uid_cliente, 'provedor', 'pagamento_sandbox_falhou', evento_id,
    jsonb_build_object('sandbox', true, 'adapter', 'mock', 'provedor', p_provedor));
  return jsonb_build_object('ok', true, 'idempotente', false, 'pagamentoId', v_pagamento.id, 'status', 'falhou', 'sandbox', true);
end;
$$;

revoke all on function public.processar_pagamento_sandbox_webhook(uuid, text, text, text, numeric, text, text)
  from public, anon, authenticated;
grant execute on function public.processar_pagamento_sandbox_webhook(uuid, text, text, text, numeric, text, text)
  to service_role;

notify pgrst, 'reload schema';
commit;
