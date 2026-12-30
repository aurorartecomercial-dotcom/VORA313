import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const migration = fs.readFileSync('supabase/migrations/045_ads_cpc_simulado.sql', 'utf8');
const api = fs.readFileSync('supabase/functions/api/index.ts', 'utf8');
const seller = fs.readFileSync('js/vendedor.js', 'utf8');
const sellerHtml = fs.readFileSync('vendedor.html', 'utf8');
const homepage = fs.readFileSync('js/homepage.js', 'utf8');
const homeHtml = fs.readFileSync('index.html', 'utf8');

test('campanhas guardam orçamento e eventos únicos com RPC protegida', () => {
  assert.match(migration, /create table if not exists public\.campanhas_ads/);
  assert.match(migration, /unique \(campanha_id, tipo, visitante_hash, dia\)/);
  assert.match(migration, /registrar_evento_campanha_ads/);
  assert.match(migration, /auth\.role\(\) is distinct from 'service_role'/);
  assert.match(migration, /gasto_hoje \+ campanha\.cpc_oferta_aoa > campanha\.orcamento_diario_aoa/);
  assert.match(migration, /anuncios_patrocinados_publicos/);
});

test('API valida propriedade do produto, publicações e eventos anónimos', () => {
  assert.match(api, /async function criarCampanhaAds/);
  assert.match(api, /Só é possível promover produtos publicados/);
  assert.match(api, /async function listarCampanhasAds/);
  assert.match(api, /async function atualizarCampanhaAds/);
  assert.match(api, /async function obterAnunciosPatrocinados/);
  assert.match(api, /async function registrarEventoAnuncio/);
});

test('homepage identifica publicidade e vendedor acompanha métricas simuladas', () => {
  assert.match(homeHtml, /PUBLICIDADE IDENTIFICADA/);
  assert.match(homepage, /Patrocinado · CPC simulado/);
  assert.match(homepage, /registrarEventoAnuncio/);
  assert.match(sellerHtml, /id="vendCampanhasAds"/);
  assert.match(seller, /impressoes30Dias/);
  assert.match(seller, /custo estimado hoje/);
});
