# Logística do VORA 313 — MVP

## Componentes

- `supabase/migrations/040_logistica_envios_angola.sql`: tarifário, pesos e dimensões dos produtos, expedições por vendedor, eventos, centros/stock logístico e permissões.
- `supabase/functions/_shared/logistica.mjs`: validação de pacote, peso volumétrico, cotação por modalidade e máquina de estados.
- A Edge Function `api` fornece as cotações, o painel de expedições, etiquetas de demonstração, consulta pública de rastreio e pedido autenticado de análise de devolução.
- O adapter atual é `vora_mock`; etiquetas e estados não representam uma transportadora real nem GPS.

## Configuração comercial

A migração preserva os valores base já usados pelo checkout. `taxa_por_kg_aoa` começa em zero para não alterar preços aprovados sem confirmação comercial. A cotação aplica `max(peso físico, peso volumétrico)`, usa o divisor da zona e soma a taxa por kg configurada. `Flex` está disponível nas zonas Luanda existentes e aparece como simulado. `Full` e stock logístico ficam modelados, mas desativados até haver centro e operação confirmados. O comprador autenticado pode pedir análise de devolução depois da entrega; este pedido não inicia reembolso automático.

A migração `046_tarifas_huila_benguela.sql` acrescenta os 23 municípios listados para cada província. Nesta fase, as tarifas padrão são simuladas e uniformes: 5.000 Kz para a Huíla e 4.000 Kz para Benguela; o prazo apresentado é de 3–5 dias úteis. As tarifas por kg e modalidades Flex/Full continuam desativadas para estas zonas até serem configuradas.

## Aplicação

1. Confirmar no Supabase que a migração 039 está registada e que a 040 ainda não foi aplicada.
2. Aplicar `040_logistica_envios_angola.sql` uma única vez.
3. Publicar a Edge Function `api` e o site estático.
4. Não são necessárias chaves de bancos ou transportadoras.

## Segurança e testes

As tabelas de logística não podem ser consultadas ou alteradas diretamente pelo navegador. A Edge Function valida sessão e papel, e a função SQL verifica o vendedor e a progressão do estado. O teste `tests/logistica.test.mjs` cobre cálculo de peso/frete e transições.
