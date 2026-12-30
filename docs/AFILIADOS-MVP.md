# Programa de afiliados — MVP

## O que foi acrescentado

A migration `046_programa_afiliados.sql` guarda o perfil e código único do afiliado, atribui o código ao pedido no checkout e regista uma comissão interna quando o pagamento fica confirmado. A comissão inicial é 1% do subtotal após desconto, limitada à comissão que a VORA efectivamente recebeu nesse pedido. Pedido cancelado ou disputa resolvida a favor do comprador cancela a comissão.

O painel em `afiliados.html` permite entrar ou criar conta, copiar uma ligação `index.html?ref=...`, consultar vendas atribuídas e ver as comissões pendentes, retidas ou disponíveis. O código é guardado no navegador durante 30 dias. O servidor valida o código, rejeita código inactivo e bloqueia auto-referência.

Após a entrega, a comissão fica retida por 72 horas. Uma disputa activa suspende a liberação. O botão administrativo de liberação de saldos também processa comissões vencidas. O painel acompanha valores internos; não faz pagamentos nem levantamentos automáticos.

## API e segurança

- `criarPedido`: aceita `codigoAfiliado` opcional e persiste a atribuição no pedido.
- `obterDashboardAfiliado`: requer utilizador autenticado e não anónimo; cria um código de afiliado se ainda não existir e devolve agregados e até 100 registos recentes.
- `liberarSaldosVencidos`: operação administrativa existente, agora também liberta comissões vencidas.
- `obter_dashboard_afiliado` e `liberar_comissoes_afiliados_vencidas`: RPCs restritas a `service_role`.
- RLS permite leitura do perfil e comissões apenas ao próprio afiliado ou administrador. Escrita é feita pelo serviço.

## Aplicação

Aplicar `046_programa_afiliados.sql` depois de `045_ads_cpc_simulado.sql` e publicar a Edge Function e os ficheiros estáticos. Se as migrations da Fase 1 a 5 ainda não estiverem na base de dados, aplicar em ordem `040` a `046`. Não há variável de ambiente ou credenciais externas para esta fase.

## Critérios de aceitação

- Um código válido partilhado por URL fica guardado por 30 dias e é enviado no checkout.
- O servidor ignora a confiança do navegador: valida estado do afiliado e impede auto-referência.
- A comissão é criada apenas quando o pedido passa a pago e nunca excede a receita de comissão da VORA.
- Cancelamentos e disputas reflectem-se no estado da comissão; o saldo só fica disponível depois de entrega, 72 horas e ausência de disputa activa.
- Um utilizador não consulta dados de outro afiliado e um utilizador anónimo não adere.
- O painel identifica valores como internos e não afirma que houve pagamento efectivo.

Verificação local: `node --test tests/*.test.mjs`.
