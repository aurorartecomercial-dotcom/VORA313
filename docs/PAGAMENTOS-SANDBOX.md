# Pagamentos sandbox do VORA 313

## Escopo

A migração `041_pagamento_sandbox_adapters.sql` acrescenta adapters de demonstração para Multicaixa Express, referência Multicaixa e cartões BAI, BFA, BIC e Visa. Nenhum adapter contacta um banco, cria uma cobrança real ou confirma o pagamento a partir do browser. A transferência manual continua a usar o fluxo existente.

O parcelamento é apenas uma estimativa visual em AOA. Não é crédito aprovado e não cria um plano de prestações.

## Aplicação

1. Verifique no Supabase se as migrações anteriores estão aplicadas. Se a `040_logistica_envios_angola.sql` ainda não estiver no histórico, aplique-a primeiro.
2. Aplique `041_pagamento_sandbox_adapters.sql` uma vez.
3. Configure um segredo aleatório fora do repositório e publique a Edge Function `api`:

```powershell
supabase secrets set VORA_SANDBOX_PAYMENT_WEBHOOK_SECRET="<segredo-aleatorio-longo>"
supabase functions deploy api
```

Não reutilize a chave `service_role` como segredo do webhook. Não grave o segredo no código nem no site estático.

## Webhook

Endpoint:

```text
POST https://<project-ref>.supabase.co/functions/v1/api/webhooks/payment-sandbox
Content-Type: application/json
X-Vora-Signature: sha256=<HMAC-SHA256 do corpo bruto>
```

Exemplo de corpo:

```json
{
  "eventId": "sandbox-event-001",
  "paymentId": "<uuid do pagamento criado no checkout>",
  "provider": "mock_multicaixa_express",
  "status": "pago",
  "amount": 15000,
  "currency": "AOA",
  "providerPaymentId": "sandbox-ref-001"
}
```

A assinatura é calculada sobre os bytes UTF-8 exatos enviados no corpo, usando HMAC-SHA256 e o segredo configurado. O cabeçalho usa `sha256=` seguido por 64 caracteres hexadecimais. Os únicos estados aceites são `pago` e `falhou`; valor, moeda, pagamento sandbox e provedor são validados no servidor e na base de dados. IDs de evento repetidos são idempotentes.

O cliente consegue criar e consultar uma tentativa sandbox, mas não consegue aprová-la. A fila administrativa identifica essas tentativas como sandbox e não mostra a ação de confirmação manual. Uma confirmação `pago` válida usa a rotina de pagamento já existente, que inicia as transições do pedido e os registos financeiros.

## Verificação

`node --test tests/*.test.mjs` testa assinatura HMAC, rejeição de assinatura inválida e guardas estruturais do endpoint e da migração. Os testes não contactam Supabase nem bancos. Antes de publicar, confirme a migration no projecto Supabase e configure o segredo do webhook no ambiente da Edge Function.
