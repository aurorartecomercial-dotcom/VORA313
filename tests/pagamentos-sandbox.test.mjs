import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { assinarPayloadHmac, validarAssinaturaHmac } from '../supabase/functions/_shared/payment-webhook.mjs';

const migration = fs.readFileSync('supabase/migrations/041_pagamento_sandbox_adapters.sql', 'utf8');
const api = fs.readFileSync('supabase/functions/api/index.ts', 'utf8');
const checkout = fs.readFileSync('index.html', 'utf8');
const carrinho = fs.readFileSync('js/carrinho.js', 'utf8');
const admin = fs.readFileSync('js/admin-vendas.js', 'utf8');

test('valida HMAC SHA-256 do corpo bruto', async () => {
  const body = JSON.stringify({ eventId: 'event-1', status: 'pago' });
  const signature = await assinarPayloadHmac(body, 'segredo-teste-local');
  assert.match(signature, /^sha256=[0-9a-f]{64}$/);
  assert.equal(await validarAssinaturaHmac(body, signature, 'segredo-teste-local'), true);
});

test('rejeita assinatura adulterada, formato inválido e ausência de segredo', async () => {
  const body = '{"status":"pago"}';
  const signature = await assinarPayloadHmac(body, 'segredo-teste-local');
  assert.equal(await validarAssinaturaHmac(`${body} `, signature, 'segredo-teste-local'), false);
  assert.equal(await validarAssinaturaHmac(body, 'sha256=nao-e-hex', 'segredo-teste-local'), false);
  assert.equal(await validarAssinaturaHmac(body, signature, ''), false);
});

test('migração limita adapters a provedores mock e protege as RPCs com service_role', () => {
  assert.match(migration, /iniciar_pagamento_sandbox/);
  assert.match(migration, /processar_pagamento_sandbox_webhook/);
  assert.match(migration, /mock_multicaixa_express/);
  assert.match(migration, /mock_multicaixa_referencia/);
  assert.match(migration, /mock_visa/);
  assert.match(migration, /from public, anon, authenticated/);
  assert.match(migration, /to service_role/);
  assert.match(migration, /p_valor <> v_pagamento\.valor/);
  assert.match(migration, /p_moeda is distinct from 'AOA'/);
});

test('webhook exige segredo, HMAC e encaminha a validação para RPC de serviço', () => {
  assert.match(api, /VORA_SANDBOX_PAYMENT_WEBHOOK_SECRET/);
  assert.match(api, /validarAssinaturaHmac\(bruto/);
  assert.match(api, /\/webhooks\/payment-sandbox/);
  assert.match(api, /processar_pagamento_sandbox_webhook/);
  assert.match(api, /Pagamentos sandbox só podem ser confirmados por webhook assinado/);
});

test('checkout avisa que sandbox e parcelamento são apenas simulações', () => {
  assert.match(checkout, /sandbox · sem débito/);
  assert.match(checkout, /Parcelas \(simulação\)/);
  assert.match(carrinho, /não envia dinheiro nem confirma o pedido/);
  assert.match(carrinho, /Sem crédito aprovado ou cobrança/);
  assert.match(admin, /Sandbox · aguarda webhook assinado/);
});
