import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { capturarCodigoAfiliado, obterCodigoAfiliado } from '../js/afiliado-ref.mjs';

const migration = fs.readFileSync('supabase/migrations/046_programa_afiliados.sql', 'utf8');
const api = fs.readFileSync('supabase/functions/api/index.ts', 'utf8');
const checkout = fs.readFileSync('js/carrinho.js', 'utf8');
const page = fs.readFileSync('afiliados.html', 'utf8');
const dashboard = fs.readFileSync('js/afiliados.js', 'utf8');

function armazenamentoFake() {
  const dados = new Map();
  return {
    setItem: (chave, valor) => dados.set(chave, String(valor)),
    getItem: (chave) => dados.get(chave) ?? null,
    removeItem: (chave) => dados.delete(chave)
  };
}

test('referral válido persiste por 30 dias e um parâmetro inválido não substitui o código guardado', () => {
  const storage = armazenamentoFake();
  const now = 1000;
  assert.equal(capturarCodigoAfiliado({ href: 'https://vora.ao/index.html?ref=voraABCD1234', storage, now }), 'VORAABCD1234');
  assert.equal(obterCodigoAfiliado({ href: 'https://vora.ao/index.html?ref=<bad>', storage, now: now + 1 }), 'VORAABCD1234');
  assert.equal(obterCodigoAfiliado({ href: 'https://vora.ao/', storage, now: now + 30 * 24 * 60 * 60 * 1000 }), '');
});

test('checkout envia a atribuição, enquanto o servidor valida código activo e impede auto-referência', () => {
  assert.match(checkout, /codigoAfiliado:\s*obterCodigoAfiliado\(\)/);
  assert.match(api, /codigoAfiliado=text\(input\?\.codigoAfiliado/);
  assert.match(api, /eq\('codigo',codigoAfiliado\)\.eq\('ativo',true\)/);
  assert.match(api, /afiliado\.uid_afiliado===user\.id/);
  assert.match(api, /case 'obterDashboardAfiliado': return obterDashboardAfiliado\(req\)/);
});

test('comissões são limitadas à receita da VORA, retidas por 72 horas e protegidas por RPC service role', () => {
  assert.match(migration, /create table if not exists public\.afiliados/);
  assert.match(migration, /alter table public\.vendas add column if not exists afiliado_id/);
  assert.match(migration, /least\(round\(base \* afiliado\.percentual \/ 100, 2\), greatest\(teto_vora, 0\)\)/);
  assert.match(migration, /now\(\) \+ interval '72 hours'/);
  assert.match(migration, /obter_dashboard_afiliado/);
  assert.match(migration, /auth\.role\(\) is distinct from 'service_role'/);
  assert.match(migration, /estado in \('pendente', 'retido', 'disponivel'\)/);
});

test('painel mostra ligação, vendas, comissões por estado e condições de pagamento', () => {
  assert.match(page, /id="affiliateLink"/);
  assert.match(page, /id="affiliateSales"/);
  assert.match(page, /id="affiliatePending"/);
  assert.match(page, /id="affiliateHeld"/);
  assert.match(dashboard, /obterDashboardAfiliado/);
  assert.match(dashboard, /signInWithPassword/);
  assert.match(dashboard, /72 h/);
  assert.match(dashboard, /textContent/);
});
