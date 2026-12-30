const ESTADOS_PAGOS = new Set(['pago', 'em_preparacao', 'enviado', 'entregue']);

export function pedidoComPagamentoConfirmado(pedido) {
  return ESTADOS_PAGOS.has(String(pedido?.status || '').toLowerCase());
}

export function valorPedidoVendedor(pedido) {
  return Number(pedido?.valorVenda ?? pedido?.valor_venda ?? pedido?.valorVendedor ?? pedido?.valor_vendedor ?? 0);
}

function csvSeguro(valor) {
  let texto = String(valor ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replaceAll('"', '""')}"`;
}

export function gerarCsvPedidosVendedor(pedidos, dataHoje = new Date().toISOString().slice(0, 10)) {
  const dataFicheiro = /^\d{4}-\d{2}-\d{2}$/.test(String(dataHoje)) ? String(dataHoje) : new Date().toISOString().slice(0, 10);
  const cabecalho = ['codigo_pedido', 'data', 'estado', 'produtos', 'valor_liquido_vendedor_aoa'];
  const linhas = (Array.isArray(pedidos) ? pedidos : []).filter(pedidoComPagamentoConfirmado).map((pedido) => [
    pedido.codigoRastreio || pedido.codigo_rastreio || pedido.id || '',
    pedido.dataHora || pedido.data_hora || pedido.criadoEm || pedido.criado_em || '',
    pedido.status || '',
    pedido.produtosResumo || pedido.produtos_resumo || '',
    valorPedidoVendedor(pedido).toFixed(2)
  ]);
  const csv = [cabecalho, ...linhas].map((linha) => linha.map(csvSeguro).join(',')).join('\r\n');
  return { nomeFicheiro: `vora313-vendas-${dataFicheiro}.csv`, conteudo: `\ufeff${csv}`, quantidade: linhas.length };
}
