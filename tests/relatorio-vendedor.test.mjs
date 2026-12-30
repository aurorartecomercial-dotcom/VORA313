import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { gerarCsvPedidosVendedor, pedidoComPagamentoConfirmado, valorPedidoVendedor } from '../js/relatorio-vendedor.mjs';

const html = fs.readFileSync('vendedor.html', 'utf8');
const js = fs.readFileSync('js/vendedor.js', 'utf8');

test('relatório exporta apenas pedidos com pagamento confirmado e usa valor líquido do vendedor', () => {
  const pedidos = [
    { id: 'PAGO-1', status: 'pago', valor_vendedor: 2500, produtos_resumo: 'Produto A' },
    { id: 'PEND-1', status: 'aguardando_pagamento', valor_vendedor: 9900 },
    { id: 'CANC-1', status: 'cancelado', valor_vendedor: 1000 },
    { id: 'ENTR-1', status: 'entregue', valorVendedor: 500 }
  ];
  assert.equal(pedidoComPagamentoConfirmado(pedidos[0]), true);
  assert.equal(valorPedidoVendedor(pedidos[0]), 2500);
  const resultado = gerarCsvPedidosVendedor(pedidos, '2026-10-21');
  assert.equal(resultado.quantidade, 2);
  assert.equal(resultado.nomeFicheiro, 'vora313-vendas-2026-10-21.csv');
  assert.match(resultado.conteudo, /^\uFEFF/);
  assert.match(resultado.conteudo, /PAGO-1/);
  assert.match(resultado.conteudo, /ENTR-1/);
  assert.doesNotMatch(resultado.conteudo, /PEND-1|CANC-1/);
});

test('CSV escapa campos e neutraliza fórmulas de spreadsheet', () => {
  const resultado = gerarCsvPedidosVendedor([{ status: 'pago', id: 'A', produtosResumo: '=IMPORTXML("x")', valorVendedor: 1 }]);
  assert.match(resultado.conteudo, /'=IMPORTXML\(""x""\)/);
  assert.match(resultado.conteudo, /"1\.00"/);
});

test('estatísticas de vendedor têm conversão estimada e botão de exportação', () => {
  assert.match(html, /id="estConversao"/);
  assert.match(html, /id="btnExportarEstatisticas"/);
  assert.match(js, /gerarCsvPedidosVendedor/);
  assert.match(html, /Pedidos pagos ÷ visualizações únicas/);
});
