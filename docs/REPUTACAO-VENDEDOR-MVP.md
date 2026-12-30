# Reputação do vendedor — MVP

## Dados e cálculo

As migrações `042_reputacao_vendedores.sql` e `043_reputacao_ordenacao_catalogo.sql` acrescentam a view pública agregada `vendedor_reputacao` e usam a sua pontuação como critério secundário da ordenação por relevância. A pesquisa textual continua em primeiro lugar. Outras ordenações explícitas, como preço, data e aleatória, mantêm o seu comportamento.

A pontuação só é publicada depois de pelo menos 5 vendas, 3 avaliações de vendedor verificadas e 3 expedições com prazo mensurável. A fórmula dá 50% à média das avaliações, 20% à taxa de reclamações, 15% aos cancelamentos e 15% aos atrasos de manuseio. A taxa usa os dados acumulados. O prazo de referência é 24 horas para Flex e 48 horas para as restantes modalidades. Cor: verde a partir de 85, amarelo a partir de 70, laranja a partir de 50 e vermelho abaixo. Selos: Prata a partir de 75, Ouro a partir de 85 e Platina a partir de 95.

O tempo médio de resposta permanece sem valor porque as conversas ainda são encaminhadas pelo WhatsApp, sem eventos de perguntas e respostas guardados pela plataforma. O painel informa isso sem fabricar métricas.

## Interface e permissões

- `vendedor.html` e `js/vendedor.js`: diagnóstico privado do próprio vendedor, com amostra, taxas e recomendação.
- `loja.html` e `js/loja-publica.js`: selo público quando a amostra mínima está cumprida. A sugestão aparece no texto de ajuda do selo.
- `vendedor_reputacao` contém apenas contagens, taxas, pontuação e recomendações; não expõe pedido, cliente ou comentário.
- As permissões da view são apenas de leitura para visitante autenticado ou anónimo. As fontes continuam a ser escritas pelos fluxos seguros existentes.

## Aplicação e critérios

Aplicar 042 depois de 041 e 043 depois de 042. Nenhum segredo ou variável de ambiente novo é necessário.

Critérios de aceitação: sem dados suficientes, não há pontuação ou selo de mérito; com amostra suficiente, cores e selos acompanham as taxas calculadas; nenhuma métrica de resposta é apresentada como conhecida; a busca textual preserva prioridade sobre a reputação; a migração mantém as ordenações explícitas existentes.

Teste: `node --test tests/*.test.mjs`.
