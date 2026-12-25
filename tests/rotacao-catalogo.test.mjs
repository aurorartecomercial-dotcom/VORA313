import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('js/app.js', 'utf8');
const catalogo = fs.readFileSync('js/catalogo.js', 'utf8');
const index = fs.readFileSync('index.html', 'utf8');
const estilos = fs.readFileSync('style.css', 'utf8');
const migration = fs.readFileSync('supabase/migrations/039_rotacao_catalogo_estavel.sql', 'utf8');

assert.match(app, /const sementeRotacao = criarSementeRotacao\(\)/);
assert.match(app, /const ordenacaoCatalogo = termoBusca && ordenacao === 'aleatorio'/);
assert.match(app, /semente: ordenacaoCatalogo === 'aleatorio' \? sementeRotacao : ''/);
assert.match(index, /<option value="aleatorio" selected>Descobrir produtos<\/option>/);
assert.match(catalogo, /function chaveRotacaoEstavel\(produto, semente\)/);
assert.match(catalogo, /entrada\.ordenacao === 'aleatorio'/);
assert.match(catalogo, /p_semente: entrada\.semente \|\| null/);
assert.match(catalogo, /LIMITE_FALLBACK_CATALOGO/);
assert.doesNotMatch(catalogo, /Math\.random\(\).*orden/i);
assert.match(migration, /p_semente text default null/);
assert.match(migration, /p_ordenacao = 'aleatorio'/);
assert.match(migration, /md5\(coalesce\(nullif\(trim\(p_semente\)/);
assert.doesNotMatch(migration, /order by random\(\)/i);
assert.match(estilos, /\.vora-home-hero::before/);
assert.match(estilos, /vora-fundo-hero-produtos\.jpg/);
assert.match(estilos, /\.vora-home-benefit-card\.buyer::before/);
assert.match(estilos, /\.vora-home-benefit-card\.seller::before/);

console.log('OK: rotação estável e fundos de produtos protegidos por contraste.');
