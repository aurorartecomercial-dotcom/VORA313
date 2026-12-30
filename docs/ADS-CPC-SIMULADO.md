# Campanhas patrocinadas CPC — simulação

## O que entra nesta fase

A migration `045_ads_cpc_simulado.sql` acrescenta campanhas por produto, orçamento diário, oferta por clique e eventos únicos de impressão/clique por visitante e dia. A página inicial mostra campanhas activas com o rótulo “Patrocinado · CPC simulado”; a ordem de entrega usa a oferta CPC, com o limite diário aplicado aos cliques. O painel do vendedor mostra impressões, cliques, CTR e custo estimado de hoje.

Não há débito, cobrança à carteira, compra de anúncios ou faturação. O orçamento e o CPC são apenas parâmetros de demonstração. O máximo de uma campanha activa por produto reduz duplicações.

## API

- `criarCampanhaAds`: vendedor autenticado, produto próprio publicado, orçamento de 1.000 a 5.000.000 AOA e CPC de 50 AOA ao orçamento.
- `listarCampanhasAds`: dados e agregados dos últimos 30 dias do vendedor autenticado.
- `atualizarCampanhaAds`: pausar ou retomar campanha própria; retomar exige produto publicado.
- `obterAnunciosPatrocinados`: lista pública limitada às campanhas e produtos actualmente publicados.
- `registrarEventoAnuncio`: valida identificadores, usa hash anónimo, elimina repetição por visitante/dia e aplica o limite CPC no banco.

As tabelas de eventos não podem ser lidas ou escritas pelo navegador. O anúncio público expõe só os campos do produto e loja necessários à compra.

## Aplicação e aceitação

Aplicar migration 045 depois de 044 e publicar a Edge Function e as páginas estáticas. Campanhas pausadas, produtos ocultos e lojas inactivas não aparecem. Repetir uma impressão/clique no mesmo dia não duplica o evento. O custo mostrado corresponde a cliques únicos multiplicados pelo CPC e nunca altera saldo real.

Teste: `node --test tests/*.test.mjs`.
