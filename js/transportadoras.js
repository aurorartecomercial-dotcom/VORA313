import { calcularFrete as calcularFreteTarifado, calcularPacote } from '../supabase/functions/_shared/logistica.mjs';
import { ZONAS_ENTREGA_ADICIONAIS } from './zonas-entrega.js';

const ZONAS = {
  luanda: ['Luanda', 'Luanda', 1000],
  'luanda centro': ['Luanda', 'Luanda', 1000],
  ingombota: ['Luanda', 'Ingombota', 1000],
  maianga: ['Luanda', 'Maianga', 1200],
  rangel: ['Luanda', 'Rangel', 1500],
  cazenga: ['Luanda', 'Cazenga', 2000],
  viana: ['Luanda', 'Viana', 3500],
  talatona: ['Luanda', 'Talatona', 4000],
  kilamba: ['Luanda', 'Kilamba', 4500],
  benfica: ['Luanda', 'Benfica', 3000],
  'ondjiva (Cunene)': ['Cunene', 'Cuanhama', 1500],
  'cuanhama (ondjiva)': ['Cunene', 'Cuanhama', 1500],
  'ombadja (xangongo)': ['Cunene', 'Ombadja', 2500],
  'cuvelai (cunene)': ['Cunene', 'Cuvelai', 2500],
  'namacunde (santa clara)': ['Cunene', 'Namacunde', 2000],
  'curoca (cunene)': ['Cunene', 'Curoca', 3500],
  'cahama (cunene)': ['Cunene', 'Cahama', 3000],
  'outro (cunene)': ['Cunene', 'Outra zona', 4000],
  ...Object.fromEntries(ZONAS_ENTREGA_ADICIONAIS.map((zona) => [
    zona.bairro.toLocaleLowerCase('pt-AO'),
    [zona.provincia, zona.municipio, zona.taxaBaseAoa]
  ]))
};

function zonaPorNome(nome) {
  const dados = ZONAS[String(nome || '').trim().toLocaleLowerCase('pt-AO')];
  if (!dados) throw new Error('Ainda não há tarifa configurada para esta zona.');
  return {
    provincia: dados[0], municipio: dados[1], taxa_base_aoa: dados[2], taxa_por_kg_aoa: 0,
    peso_incluido_kg: 0, divisor_volumetrico: 5000, padrao_ativo: true,
    flex_ativo: dados[0] === 'Luanda', taxa_flex_base_aoa: dados[2], taxa_flex_por_kg_aoa: 0,
    prazo_padrao: dados[0] === 'Luanda' ? '24–48 horas' : '3–5 dias úteis',
    prazo_flex: 'No mesmo dia · simulado'
  };
}

export function calcularFrete(bairro, pesoTotal, dimensoes = {}, modalidade = 'padrao') {
  const tarifa = zonaPorNome(bairro);
  const itens = Array.isArray(pesoTotal)
    ? pesoTotal
    : [{ quantidade: 1, pesoKg: Number(pesoTotal) || 0.5, ...dimensoes }];
  const cotacao = calcularFreteTarifado(tarifa, itens, modalidade);
  return { ...cotacao, transportadora: 'VORA · demonstração', provincia: tarifa.provincia, municipio: tarifa.municipio, sandbox: true };
}

export function calcularPesoTotal(itens) {
  const linhas = (Array.isArray(itens) ? itens : []).map((item) => ({
    quantidade: Number(item.quantidade || 1),
    pesoKg: Number(item.pesoKg ?? item.peso_kg ?? 0.5),
    comprimentoCm: Number(item.comprimentoCm ?? item.comprimento_cm ?? 0),
    larguraCm: Number(item.larguraCm ?? item.largura_cm ?? 0),
    alturaCm: Number(item.alturaCm ?? item.altura_cm ?? 0)
  })).filter((item) => item.quantidade > 0);
  return linhas.length ? calcularPacote(linhas).pesoCobravelKg : 0;
}

export function obterTransportadora(bairro) {
  const tarifa = zonaPorNome(bairro);
  return { nome: 'VORA · demonstração', taxaBase: tarifa.taxa_base_aoa, taxaPorKg: tarifa.taxa_por_kg_aoa, prazo: tarifa.prazo_padrao };
}
