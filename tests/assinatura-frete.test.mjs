import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { calcularPlanoFrete } from '../js/assinatura-frete.mjs';

const page = fs.readFileSync('assinatura-frete.html', 'utf8');
const script = fs.readFileSync('js/assinatura-frete.js', 'utf8');
const home = fs.readFileSync('index.html', 'utf8');

test('simulador calcula saldo e equilíbrio sem efectuar cobrança ou alterar checkout', () => {
  const resultado = calcularPlanoFrete({ mensalidadeAoa: '2500', entregasMes: '4', freteMedioAoa: '1500' });
  assert.equal(resultado.freteEstimadoAoa, 6000);
  assert.equal(resultado.saldoDepoisDaMensalidadeAoa, 3500);
  assert.equal(resultado.entregasParaEquilibrio, 2);
  assert.equal(resultado.vantagemEstimada, true);
  assert.match(page, /não cria uma assinatura, não cobra valores e não altera o frete/);
  assert.doesNotMatch(script, /supabase|checkout|pagamento/);
});

test('simulador valida limites e campos vazios', () => {
  assert.equal(calcularPlanoFrete({ mensalidadeAoa: '', entregasMes: 1, freteMedioAoa: 1000 }).valido, false);
  assert.equal(calcularPlanoFrete({ mensalidadeAoa: 1, entregasMes: 1.2, freteMedioAoa: 1000 }).valido, false);
  assert.equal(calcularPlanoFrete({ mensalidadeAoa: 1, entregasMes: 1, freteMedioAoa: -5 }).valido, false);
});

test('simulador é descobrível no menu principal e tem campos acessíveis', () => {
  assert.match(home, /assinatura-frete\.html/);
  assert.match(page, /for="freteMensalidade"/);
  assert.match(page, /for="freteEntregas"/);
  assert.match(page, /for="freteMedio"/);
  assert.match(page, /aria-live="polite"/);
});
