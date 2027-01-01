// Zonas adicionais de entrega VORA 313.
// As tarifas são simuladas e iguais dentro de cada província nesta fase.
export const ZONAS_ENTREGA_ADICIONAIS = Object.freeze([
  ...[
    'Caconda', 'Cacula', 'Caluquembe', 'Gambos', 'Chibia', 'Chicomba',
    'Chipindo', 'Cuvango', 'Humpata', 'Lubango', 'Matala', 'Quilengues',
    'Quipungo', 'Jamba Mineira', 'Dongo', 'Hoque', 'Capelongo', 'Chituto',
    'Capunda Cavilongo', 'Viti Vivali', 'Galangue', 'Palanca', 'Chicungo'
  ].map((municipio) => ({
    provincia: 'Huíla',
    municipio,
    bairro: `${municipio} (Huíla)`,
    taxaBaseAoa: 5000
  })),
  ...[
    'Baía Farta', 'Balombo', 'Benguela', 'Bocoio', 'Caimbambo', 'Catumbela',
    'Chongorói', 'Cubal', 'Ganda', 'Lobito', 'Egito Praia', 'Chindumbo',
    'Dombe Grande', 'Capupa', 'Biópio', 'Chila', 'Chicuma', 'Babaera',
    'Iambala', 'Catengue', 'Bolonguera', 'Canhamela', 'Navegantes'
  ].map((municipio) => ({
    provincia: 'Benguela',
    municipio,
    bairro: `${municipio} (Benguela)`,
    taxaBaseAoa: 4000
  }))
]);
