import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { normalizarGtin } from '../supabase/functions/_shared/gtin.mjs';

const migration = fs.readFileSync('supabase/migrations/044_catalogo_comparacao_gtin.sql', 'utf8');
const api = fs.readFileSync('supabase/functions/api/index.ts', 'utf8');
const sellerHtml = fs.readFileSync('vendedor.html', 'utf8');
const sellerJs = fs.readFileSync('js/vendedor.js', 'utf8');
const detail = fs.readFileSync('js/detalhe-app.js', 'utf8');

test('normaliza GTIN e valida comprimento e dígito de controlo', () => {
  assert.equal(normalizarGtin('4006381333931'), '4006381333931');
  assert.equal(normalizarGtin(' 036000291452 '), '036000291452');
  assert.equal(normalizarGtin(''), null);
  assert.throws(() => normalizarGtin('4006381333932'), /dígito de controlo/);
  assert.throws(() => normalizarGtin('12345'), /8, 12, 13 ou 14/);
});

test('view só compara anúncios públicos de dois ou mais vendedores com GTIN válido', () => {
  assert.match(migration, /create or replace function public\.gtin_valido/);
  assert.match(migration, /check \(gtin is null or public\.gtin_valido\(gtin\)\)/);
  assert.match(migration, /count\(distinct vendedor_id\) >= 2/);
  assert.match(migration, /p\.status_aprovacao = 'aprovado'/);
  assert.match(migration, /catalogo_ofertas_publico/);
});

test('vendedor pode informar GTIN e detalhe mostra comparação de preço e condições', () => {
  assert.match(sellerHtml, /name="gtin"/);
  assert.match(sellerJs, /gtin: dados\.gtin/);
  assert.match(api, /normalizarGtin\(input\?\.gtin\)/);
  assert.match(api, /normalizarGtin\(x\.gtin\)/);
  assert.match(detail, /catalogo_ofertas_publico/);
  assert.match(detail, /Compare ofertas deste produto/);
  assert.match(detail, /Frete calculado no checkout/);
});
