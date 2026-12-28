import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('js/app.js', 'utf8');
const vendedor = fs.readFileSync('js/vendedor.js', 'utf8');
const vendedorHtml = fs.readFileSync('vendedor.html', 'utf8');
const loja = fs.readFileSync('loja.html', 'utf8');
const lojaPublica = fs.readFileSync('js/loja-publica.js', 'utf8');
const estilos = fs.readFileSync('style.css', 'utf8');

assert.match(app, /const secao = grid\.closest\('section'\)/);
assert.match(app, /secao\?\.setAttribute\('hidden', ''\)/);
assert.match(app, /\.limit\(60\)/);
assert.match(app, /\}\)\.slice\(0, 12\)/);

assert.match(vendedorHtml, /id="vendImagemQualidade"/);
assert.match(vendedorHtml, /id="vendImagemPreview"/);
assert.match(vendedor, /const LIMITE_IMAGENS_PRODUTO = 8/);
assert.match(vendedor, /async function atualizarPreviewImagensProduto\(\)/);
assert.match(vendedor, /imagens\.length > LIMITE_IMAGENS_PRODUTO/);
assert.match(vendedor, /vendImagemUpload'\)\.addEventListener\('change'/);
assert.match(estilos, /\.seller-image-preview/);
assert.match(estilos, /\.seller-image-help/);
assert.match(estilos, /\.produto-imagem::after/);

const imagensOtimizadas = [
  'oferta-1-tecnologia-otimizada.jpg',
  'oferta-2-moda-otimizada.jpg',
  'oferta-4-smartphones-otimizada.jpg',
  'oferta-5-beleza-otimizada.jpg',
  'oferta-6-semana-otimizada.jpg'
];
imagensOtimizadas.forEach((imagem) => {
  assert.ok(fs.existsSync(`assets/visual/${imagem}`), `${imagem} deve existir`);
  assert.match(loja + lojaPublica, new RegExp(imagem.replace('.', '\\.')));
});

console.log('OK: conversão, imagens promocionais e fotografias de produtos protegidas.');
