# Analytics e simulador de assinatura — MVP

## Analytics do vendedor

A Central do Vendedor continua a usar `obterDashboardVendedor` e os pedidos já autorizados para a própria loja. As estatísticas contam apenas pedidos pagos, em preparação, enviados ou entregues; pedidos pendentes e cancelados não entram no ticket médio nem no gráfico de receita.

O indicador “Conversão estimada” divide o número de pedidos pagos pelo total de visualizações únicas de produto da loja. É uma razão agregada, sem atribuição por sessão ou por produto, por isso aparece explicitamente como estimativa. O botão “Exportar relatório CSV” descarrega código do pedido, data, estado, resumo de produtos e valor líquido do vendedor. Não inclui nome, telefone, morada ou NIF do comprador. Os campos do CSV são escapados e entradas que poderiam ser interpretadas como fórmulas recebem prefixo de texto.

## Simulador de assinatura e entregas

`assinatura-frete.html` e `js/assinatura-frete.mjs` calculam o frete mensal hipotético, o saldo depois de uma mensalidade estimada e o número de entregas para equilíbrio. Valores e limites são validados no cliente.

O MVP não cria uma assinatura, não recebe pagamentos e não modifica fretes nem pedidos. Não precisa de migration, API ou credenciais. A simulação serve para recolher uma hipótese comercial e validar a proposta antes de definir preço, cobertura, elegibilidade e financiamento do frete.

## Critérios de aceitação

- Estatísticas ignoram pedidos ainda sem pagamento confirmado e pedidos cancelados.
- A conversão tem rótulo de estimativa e não é apresentada como atribuição exacta.
- O CSV abre em folha de cálculo, neutraliza fórmulas e não exporta dados pessoais do comprador.
- O simulador calcula saldo e ponto de equilíbrio, valida entradas e declara que não activa benefícios nem cobra.

Verificação local: `node --test tests/*.test.mjs`.
