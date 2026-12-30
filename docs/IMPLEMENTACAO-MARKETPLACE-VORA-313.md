# VORA 313 — implementação do marketplace

## Diagnóstico da base

O projeto recebido é um site estático com módulos JavaScript, CSS e HTML, ligado ao Supabase Auth, Postgres, RLS, Storage e a uma Edge Function Deno em `supabase/functions/api/index.ts`. As migrations locais existentes antes desta evolução vão até `039`. Já estavam no produto catálogo, pesquisa, carrinho, checkout, pedidos, avaliações, Central do Vendedor, stock/preços básicos, promoções simples, carteira/financeiro, disputas e métricas de acesso.

As migrations `040` a `046` e o código associado foram acrescentados localmente. Não foi usada uma sessão nem uma chave de serviço para consultar ou alterar o projecto remoto. Por isso, a aplicação destas migrations no Supabase precisa de ser confirmada antes de publicar a nova Edge Function.

## Plano por fases e esforço de referência

| Fase | Prioridade e escopo | Estado no código local | Esforço de referência |
| --- | --- | --- | --- |
| 1. Logística e devoluções | MVP: tarifa por zona/peso, expedição, etiqueta e rastreio; devolução. Avançado: transportador real, GPS e centro Full operacional. | MVP mock implementado; Full permanece indisponível sem centro logístico real. | 4–6 dias |
| 2. Pagamentos e protecção | MVP: adapters sandbox, webhook assinado, estados e conciliação. Avançado: contratos e credenciais reais, crédito e payout automático. | Sandbox implementado; não movimenta dinheiro. | 4–6 dias |
| 3. Reputação e catálogo | MVP: reputação, diagnóstico, ordenação secundária e ofertas por GTIN. Avançado: catálogo editorial e moderação automatizada. | Implementado; resposta média não é medida porque o produto não tem chat com eventos. | 3–5 dias |
| 4. Promoção patrocinada | MVP: campanha, CPC, orçamento diário e relatório demonstrativo. Avançado: leilão facturado, antifraude e cobrança real. | CPC simulado implementado. | 3–5 dias |
| 5. Afiliados | MVP: link, atribuição de pedido, comissão, retenção e painel. Avançado: payout automático e regras comerciais configuráveis. | Implementado; pagamento de comissão é tratado manualmente pela VORA. | 2–3 dias |
| 6. Analytics e entregas | MVP: exportação CSV, conversão identificada como estimativa e simulador de plano. Avançado: funil por sessão, coortes e assinatura com benefício financiado. | Implementado localmente; simulador não altera o checkout. | 1–2 dias |

As estimativas cobrem implementação e validação no código. Aprovação depende de dados reais, decisões comerciais, operação de logística e eventuais contratos externos.

## Modelo de dados

- **Base existente:** `produtos`, `vendedores`, `vendas`, `venda_itens`, `pagamentos`, `pagamentos_eventos`, `vendas_vendedor`, `disputas_vendas` e as tabelas existentes de avaliações e métricas.
- **Logística (040):** `tarifas_entrega` define zona e modalidade; `centros_logisticos` e `stock_logistico` suportam a futura modalidade Full; `envios` liga o pedido e vendedor às opções, tracking e etiqueta; `envio_eventos` guarda histórico; `devolucoes` e `devolucao_eventos` guardam o pedido de devolução e o seu histórico. O pacote do produto recebe peso e dimensões; o pedido guarda uma cotação/endereço de entrega.
- **Pagamento (041):** reutiliza `pagamentos` e `pagamentos_eventos`, adicionando RPCs para iniciar e conciliar apenas provedores mock.
- **Reputação (042–043):** view `vendedor_reputacao` deriva métricas de vendas, avaliações, disputas e expedições. A ordenação usa reputação apenas como desempate depois da relevância.
- **Comparação (044):** `produtos.gtin` identifica o catálogo comum; `catalogo_ofertas_publico` expõe ofertas públicas válidas de pelo menos dois vendedores.
- **Ads (045):** `campanhas_ads` guarda produto, CPC, orçamento e estado; `campanhas_ads_eventos` guarda impressões/cliques deduplicados por visitante e dia.
- **Afiliados (046):** `afiliados` guarda código e percentual; `vendas.afiliado_id` atribui o pedido; `comissoes_afiliados` guarda base, valor, prazo e estado. A comissão tem um tecto igual à comissão de plataforma desse pedido.
- **Assinatura:** nesta fase não se grava subscrição; o simulador trabalha no navegador e não cria benefício financeiro real.

## API, eventos e webhooks

Todas as acções são expostas pela Edge Function existente `api` e usam autenticação, permissões, validação e limites existentes ou adicionados.

- **Logística:** `calcularFreteCheckout`, `consultarRastreioEnvio`, `solicitarDevolucao`, `listarEnviosVendedor`, `gerarEtiquetaEnvio`, `atualizarEnvioVendedor`, `alterarModalidadeEnvio` e `simularEstadoEnvio`.
- **Pagamento sandbox:** `iniciarPagamentoPedido`, `consultarPagamentoPedido` e o webhook `POST /webhooks/payment-sandbox`, autenticado por HMAC do corpo bruto e `VORA_SANDBOX_PAYMENT_WEBHOOK_SECRET`.
- **Vendedor e reputação:** `obterDashboardVendedor` continua a usar RPC com `auth.uid()`. Reputação é leitura protegida da view `vendedor_reputacao`.
- **Ads:** `criarCampanhaAds`, `listarCampanhasAds`, `atualizarCampanhaAds`, `obterAnunciosPatrocinados` e `registrarEventoAnuncio`.
- **Afiliados:** `criarPedido` aceita código opcional e `obterDashboardAfiliado` exige conta não anónima. `liberarSaldosVencidos` também chama a RPC que libera comissões vencidas.
- **Catálogo:** `catalogo_ofertas_publico` é a fonte de comparação; GTIN é validado nos formulários e na API de produto.
- **Eventos persistidos:** mudanças de envio e devolução; tentativa/resultado de pagamento; impressão/clique de anúncio; mudança de estado de venda ou disputa que ajusta a comissão.

## Interface

- `js/carrinho.js`: envio e cotação, métodos sandbox/parcelamento simulado e atribuição do link de afiliado.
- `js/vendedor.js` e `vendedor.html`: expedição, reputação, campanhas, gestão já existente de stock/preço, estatísticas e exportação CSV.
- `js/homepage.js` e `index.html`: anúncio identificado e navegação para afiliados e simulador de entregas.
- `js/detalhe-app.js`: comparação de ofertas do mesmo GTIN.
- `afiliados.html` e `js/afiliados.js`: login, criação de conta, ligação, vendas e comissões.
- `assinatura-frete.html` e `js/assinatura-frete.js`: comparação hipotética de mensalidade e fretes.

Os novos componentes usam português de Angola, AOA/Kz e layout responsivo. A gestão de produto já existente continua a tratar stock, preço, preço antigo, desconto e estado de publicação.

## Critérios de aceitação consolidados

- O checkout continua a recalcular preço, stock e frete no servidor e não aceita pagamento confirmado pelo navegador.
- O rastreio mostra estados registados; não apresenta GPS fictício. Flex é demonstração em zonas configuradas; Full precisa de centro logístico e stock operacional.
- O sandbox nunca debita dinheiro. Webhook sem HMAC válido, valor, moeda ou provedor esperado é rejeitado; reenvio é idempotente.
- Reputação só aparece como classificada quando há volume mínimo; a falta de dados não vira uma nota falsa.
- Comparação só aparece com GTIN válido e anúncios públicos de pelo menos dois vendedores.
- CPC de anúncio só guarda métricas e custo estimado; nenhum saldo real é reduzido.
- Afiliado não pode usar o próprio código. Comissões respeitam o tecto da receita da VORA e ficam retidas na janela de segurança ou disputa.
- Conversão do vendedor é indicada como estimativa; CSV contém só campos do pedido necessários à gestão e neutraliza fórmulas.
- O simulador de assinatura não grava vínculo, não cobra e não altera o total do pedido.

## Configuração e publicação

1. Verificar no histórico Supabase se `040`–`046` já foram aplicadas. Se faltarem, aplicar os ficheiros dessa sequência uma vez, na ordem, depois das migrations existentes.
2. Se `public.envios` existir, mas `public.avaliacoes_vendedores` e `public.vendedor_avaliacoes_resumo` estiverem ausentes, executar `supabase/repair/REPARAR-AVALIACOES-VENDEDOR.sql` antes de repetir as migrations `042`–`044`. Esta reparação repõe a extensão de avaliações de vendedores sem repetir a migration `029` completa.
3. Configurar `VORA_SANDBOX_PAYMENT_WEBHOOK_SECRET` no ambiente da Edge Function se o webhook sandbox for utilizado. Não há credenciais reais de bancos, crédito, transportadoras ou afiliados neste MVP.
4. Publicar a Edge Function `api` e os ficheiros estáticos depois da base estar actualizada.
5. Rever os valores base de frete, áreas Flex, taxa de afiliado e regras comerciais com a operação VORA antes de os apresentar como condições definitivas.

## Verificação realizada

`node --test tests/*.test.mjs` passou com 44 testes. `node --check` passou nos módulos JavaScript alterados. Não foi possível executar validação SQL/Postgres ou type-check Deno neste ambiente, porque não há `psql`, `deno` ou runtime local de Postgres. O CLI Supabase está disponível, mas não foi usado para uma operação remota.
