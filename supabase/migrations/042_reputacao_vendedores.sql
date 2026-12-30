-- VORA 313 — reputação calculada a partir de vendas, avaliações, disputas e expedições.
begin;

create or replace view public.vendedor_reputacao
with (security_barrier = true)
as
with pedidos as (
  select
    uid_vendedor as vendedor_id,
    count(*)::integer as total_vendas,
    count(*) filter (where status = 'cancelado')::integer as cancelamentos
  from public.vendas_vendedor
  group by uid_vendedor
), reclamacoes as (
  select vi.vendedor_id, count(distinct d.id)::integer as total_reclamacoes
  from public.disputas_vendas d
  join public.venda_itens vi on vi.venda_id = d.venda_id
  where vi.vendedor_id is not null and d.status <> 'cancelada'
  group by vi.vendedor_id
), expedicoes as (
  select
    e.vendedor_id,
    count(*) filter (
      where e.enviado_em is not null
        or now() > e.criado_em + case when e.modalidade = 'flex' then interval '24 hours' else interval '48 hours' end
    )::integer as envios_avaliados,
    count(*) filter (
      where (e.enviado_em is not null and e.enviado_em > e.criado_em + case when e.modalidade = 'flex' then interval '24 hours' else interval '48 hours' end)
         or (e.enviado_em is null and now() > e.criado_em + case when e.modalidade = 'flex' then interval '24 hours' else interval '48 hours' end)
    )::integer as atrasos_manuseio
  from public.envios e
  group by e.vendedor_id
), bruto as (
  select
    v.id as vendedor_id,
    coalesce(ar.media, 0)::numeric(5,2) as media_avaliacoes,
    coalesce(ar.total, 0)::integer as total_avaliacoes,
    coalesce(p.total_vendas, 0)::integer as total_vendas,
    coalesce(r.total_reclamacoes, 0)::integer as total_reclamacoes,
    coalesce(p.cancelamentos, 0)::integer as cancelamentos,
    coalesce(e.envios_avaliados, 0)::integer as envios_avaliados,
    coalesce(e.atrasos_manuseio, 0)::integer as atrasos_manuseio,
    case when coalesce(p.total_vendas, 0) > 0 then round(coalesce(r.total_reclamacoes, 0)::numeric / p.total_vendas, 4) else 0 end as taxa_reclamacao,
    case when coalesce(p.total_vendas, 0) > 0 then round(coalesce(p.cancelamentos, 0)::numeric / p.total_vendas, 4) else 0 end as taxa_cancelamento,
    case when coalesce(e.envios_avaliados, 0) > 0 then round(coalesce(e.atrasos_manuseio, 0)::numeric / e.envios_avaliados, 4) else 0 end as taxa_atraso_manuseio
  from public.vendedores v
  left join public.vendedor_avaliacoes_resumo ar on ar.vendedor_id = v.id
  left join pedidos p on p.vendedor_id = v.id
  left join reclamacoes r on r.vendedor_id = v.id
  left join expedicoes e on e.vendedor_id = v.id
  where v.status = 'aprovado' and v.ativo = true
), pontuado as (
  select bruto.*,
    case when total_vendas >= 5 and total_avaliacoes >= 3 and envios_avaliados >= 3 then round((
      (media_avaliacoes / 5.0 * 50.0)
      + ((1.0 - least(taxa_reclamacao, 1.0)) * 20.0)
      + ((1.0 - least(taxa_cancelamento, 1.0)) * 15.0)
      + ((1.0 - least(taxa_atraso_manuseio, 1.0)) * 15.0)
    )::numeric, 1) else null end as pontuacao
  from bruto
)
select
  vendedor_id,
  media_avaliacoes,
  total_avaliacoes,
  total_vendas,
  total_reclamacoes,
  taxa_reclamacao,
  cancelamentos,
  taxa_cancelamento,
  envios_avaliados,
  atrasos_manuseio,
  taxa_atraso_manuseio,
  null::numeric as tempo_resposta_medio_minutos,
  pontuacao,
  (pontuacao is null) as em_avaliacao,
  case when pontuacao is null then 'cinza'
       when pontuacao >= 85 then 'verde'
       when pontuacao >= 70 then 'amarelo'
       when pontuacao >= 50 then 'laranja'
       else 'vermelho' end as cor,
  case when pontuacao >= 95 then 'Platina'
       when pontuacao >= 85 then 'Ouro'
       when pontuacao >= 75 then 'Prata'
       else null end as selo,
  case when total_avaliacoes < 3 then 'Conclua mais vendas e peça avaliações verificadas para formar a reputação.'
       when envios_avaliados < 3 then 'Conclua mais expedições para medir o prazo de preparação da loja.'
       when taxa_reclamacao > 0.05 then 'Responda às reclamações e resolva cada caso com o comprador.'
       when taxa_cancelamento > 0.05 then 'Confirme o stock antes de aceitar pedidos para reduzir cancelamentos.'
       when taxa_atraso_manuseio > 0.10 then 'Prepare e entregue os pedidos à transportadora dentro do prazo.'
       else 'Mantenha o bom atendimento, o stock actualizado e a expedição dentro do prazo.' end as sugestao
from pontuado;

revoke all on public.vendedor_reputacao from public;
grant select on public.vendedor_reputacao to anon, authenticated;

notify pgrst, 'reload schema';
commit;
