-- VORA 313 — municípios da Huíla e de Benguela.
-- Fretes padrão simulados e uniformes por província nesta fase:
-- Huíla: 5.000 Kz; Benguela: 4.000 Kz.
begin;

with zonas (provincia, municipio) as (
  values
    ('Huíla', 'Caconda'),
    ('Huíla', 'Cacula'),
    ('Huíla', 'Caluquembe'),
    ('Huíla', 'Gambos'),
    ('Huíla', 'Chibia'),
    ('Huíla', 'Chicomba'),
    ('Huíla', 'Chipindo'),
    ('Huíla', 'Cuvango'),
    ('Huíla', 'Humpata'),
    ('Huíla', 'Lubango'),
    ('Huíla', 'Matala'),
    ('Huíla', 'Quilengues'),
    ('Huíla', 'Quipungo'),
    ('Huíla', 'Jamba Mineira'),
    ('Huíla', 'Dongo'),
    ('Huíla', 'Hoque'),
    ('Huíla', 'Capelongo'),
    ('Huíla', 'Chituto'),
    ('Huíla', 'Capunda Cavilongo'),
    ('Huíla', 'Viti Vivali'),
    ('Huíla', 'Galangue'),
    ('Huíla', 'Palanca'),
    ('Huíla', 'Chicungo'),
    ('Benguela', 'Baía Farta'),
    ('Benguela', 'Balombo'),
    ('Benguela', 'Benguela'),
    ('Benguela', 'Bocoio'),
    ('Benguela', 'Caimbambo'),
    ('Benguela', 'Catumbela'),
    ('Benguela', 'Chongorói'),
    ('Benguela', 'Cubal'),
    ('Benguela', 'Ganda'),
    ('Benguela', 'Lobito'),
    ('Benguela', 'Egito Praia'),
    ('Benguela', 'Chindumbo'),
    ('Benguela', 'Dombe Grande'),
    ('Benguela', 'Capupa'),
    ('Benguela', 'Biópio'),
    ('Benguela', 'Chila'),
    ('Benguela', 'Chicuma'),
    ('Benguela', 'Babaera'),
    ('Benguela', 'Iambala'),
    ('Benguela', 'Catengue'),
    ('Benguela', 'Bolonguera'),
    ('Benguela', 'Canhamela'),
    ('Benguela', 'Navegantes')
)
insert into public.tarifas_entrega (
  chave_legado, provincia, municipio, taxa_base_aoa, taxa_por_kg_aoa,
  peso_incluido_kg, divisor_volumetrico, padrao_ativo, flex_ativo,
  prazo_padrao, ativo
)
select
  municipio || ' (' || provincia || ')',
  provincia,
  municipio,
  case when provincia = 'Huíla' then 5000 else 4000 end,
  0,
  0,
  5000,
  true,
  false,
  '3–5 dias úteis',
  true
from zonas
on conflict (chave_legado) do update set
  provincia = excluded.provincia,
  municipio = excluded.municipio,
  taxa_base_aoa = excluded.taxa_base_aoa,
  taxa_por_kg_aoa = excluded.taxa_por_kg_aoa,
  peso_incluido_kg = excluded.peso_incluido_kg,
  divisor_volumetrico = excluded.divisor_volumetrico,
  padrao_ativo = excluded.padrao_ativo,
  flex_ativo = excluded.flex_ativo,
  prazo_padrao = excluded.prazo_padrao,
  ativo = excluded.ativo,
  atualizado_em = now();

notify pgrst, 'reload schema';
commit;
