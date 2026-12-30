# Catálogo e comparação de ofertas — MVP

## Como funciona

A migration `044_catalogo_comparacao_gtin.sql` acrescenta GTIN opcional ao anúncio e uma validação do dígito de controlo para GTIN-8, GTIN-12, GTIN-13 e GTIN-14. A view `catalogo_ofertas_publico` agrupa apenas anúncios publicados com o mesmo GTIN e pelo menos dois vendedores distintos.

Na página de detalhe, o comprador compara preço, stock, frete grátis indicado pelo vendedor, condição de parcelas, avaliação verificada e reputação. O frete real continua a ser calculado no checkout de acordo com a província, o município e o pacote. A correspondência usa o código de barras declarado no anúncio; o sistema não afirma que inspeccionou fisicamente o produto.

## Interface e API

- Central do Vendedor: campo GTIN no formulário de produto; o servidor valida antes de guardar e a base de dados aplica uma segunda validação.
- Detalhe do produto: consulta read-only da view `catalogo_ofertas_publico`; não revela dados de comprador nem detalhes privados de stock.
- Não foi criado endpoint de escrita para catálogo: a view é só leitura e a escrita continua no fluxo seguro de criação/edição do produto.

## Aplicação e critérios

Aplicar migration 044 depois de 043. Sem GTIN válido ou sem duas lojas distintas, a ficha de comparação não aparece. Produtos pendentes, ocultos ou de vendedores inactivos nunca entram na view. O botão de cada alternativa abre o anúncio correspondente.

Teste: `node --test tests/*.test.mjs`.
