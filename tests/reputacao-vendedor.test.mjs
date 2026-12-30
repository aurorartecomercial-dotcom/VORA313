import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const reputationMigration = fs.readFileSync('supabase/migrations/042_reputacao_vendedores.sql', 'utf8');
const catalogMigration = fs.readFileSync('supabase/migrations/043_reputacao_ordenacao_catalogo.sql', 'utf8');
const sellerPage = fs.readFileSync('vendedor.html', 'utf8');
const sellerJs = fs.readFileSync('js/vendedor.js', 'utf8');
const publicStore = fs.readFileSync('js/loja-publica.js', 'utf8');
const publicHtml = fs.readFileSync('loja.html', 'utf8');

test('reputação usa dados de vendas, avaliações, reclamações e prazos reais', () => {
  assert.match(reputationMigration, /public\.vendas_vendedor/);
  assert.match(reputationMigration, /public\.vendedor_avaliacoes_resumo/);
  assert.match(reputationMigration, /public\.disputas_vendas/);
  assert.match(reputationMigration, /public\.envios/);
  assert.match(reputationMigration, /tempo_resposta_medio_minutos/);
  assert.match(reputationMigration, /total_vendas >= 5 and total_avaliacoes >= 3 and envios_avaliados >= 3/);
  assert.match(reputationMigration, /'Platina'/);
  assert.match(reputationMigration, /'Ouro'/);
  assert.match(reputationMigration, /'Prata'/);
  assert.match(reputationMigration, /grant select on public\.vendedor_reputacao to anon, authenticated/);
});

test('ordenamento por relevância usa reputação como critério secundário', () => {
  assert.match(catalogMigration, /left join public\.vendedor_reputacao vr/);
  assert.match(catalogMigration, /case when p_ordenacao = 'relevancia' then f\._reputacao_score end desc/);
});

test('dashboard e loja pública mostram faixa e sugestão da reputação', () => {
  assert.match(sellerPage, /id="dashboardReputacao"/);
  assert.match(sellerJs, /renderizarReputacaoVendedor/);
  assert.match(sellerJs, /tempo médio de resposta: ainda não medido/i);
  assert.match(publicHtml, /id="lojaSeloReputacao"/);
  assert.match(publicStore, /from\('vendedor_reputacao'\)/);
  assert.match(publicStore, /seloReputacao\.title = reputacaoDaLoja\.sugestao/);
});
