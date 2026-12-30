import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const repair = fs.readFileSync('supabase/repair/REPARAR-AVALIACOES-VENDEDOR.sql', 'utf8');
const reputation = fs.readFileSync('supabase/migrations/042_reputacao_vendedores.sql', 'utf8');

test('reparação acrescenta tabela, função e views em falta sem apagar dados existentes', () => {
  assert.match(repair, /create table if not exists public\.avaliacoes_vendedores/);
  assert.match(repair, /create or replace function public\.registrar_avaliacao_vendedor/);
  assert.match(repair, /create or replace view public\.vendedor_avaliacoes_resumo/);
  assert.match(repair, /grant execute on function public\.registrar_avaliacao_vendedor/);
  assert.doesNotMatch(repair, /drop table|truncate|delete from/i);
  assert.match(reputation, /public\.vendedor_avaliacoes_resumo/);
});
