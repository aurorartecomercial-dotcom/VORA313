import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { calcularFrete, calcularPacote, transicaoEnvioPermitida } from '../supabase/functions/_shared/logistica.mjs';

const migracao = fs.readFileSync('supabase/migrations/040_logistica_envios_angola.sql', 'utf8');
const api = fs.readFileSync('supabase/functions/api/index.ts', 'utf8');
const rastreio = fs.readFileSync('js/rastreio.js', 'utf8');
const central = fs.readFileSync('js/vendedor.js', 'utf8');
const checkoutRastreio = fs.readFileSync('rastreio.html', 'utf8');

const tarifa = {
  ativo: true,
  taxa_base_aoa: 1000,
  taxa_por_kg_aoa: 250,
  peso_incluido_kg: 1,
  divisor_volumetrico: 5000,
  padrao_ativo: true,
  flex_ativo: true,
  taxa_flex_base_aoa: 1500,
  adicional_flex_aoa: 200,
  prazo_flex: 'No mesmo dia · simulado'
};

test('calcula o maior entre peso físico e peso volumétrico', () => {
  const pacote = calcularPacote([{ quantidade: 1, pesoKg: 1, comprimentoCm: 50, larguraCm: 40, alturaCm: 30 }], 5000);
  assert.equal(pacote.pesoFisicoKg, 1);
  assert.equal(pacote.pesoVolumetricoKg, 12);
  assert.equal(pacote.pesoCobravelKg, 12);
});

test('calcula frete padrão e flex com tarifas configuradas', () => {
  const itens = [{ quantidade: 2, pesoKg: 1, comprimentoCm: 10, larguraCm: 10, alturaCm: 10 }];
  assert.equal(calcularFrete(tarifa, itens, 'padrao').valor, 1250);
  assert.equal(calcularFrete(tarifa, itens, 'flex').valor, 1950);
});

test('rejeita zona sem modalidade e dados de pacote inválidos', () => {
  assert.throws(() => calcularFrete({ ...tarifa, full_ativo: false }, [{ quantidade: 1 }], 'full'), /não está disponível/);
  assert.throws(() => calcularPacote([{ quantidade: 0, pesoKg: 1 }]), /quantidade/);
});

test('permite apenas progressão ordenada da expedição', () => {
  assert.equal(transicaoEnvioPermitida('pago', 'preparacao'), true);
  assert.equal(transicaoEnvioPermitida('preparacao', 'enviado'), true);
  assert.equal(transicaoEnvioPermitida('em_transito', 'preparacao'), false);
  assert.equal(transicaoEnvioPermitida('entregue', 'em_transito'), false);
});

test('migration cria expedições por vendedor com RLS e estados próprios', () => {
  assert.match(migracao, /create table if not exists public\.envios/);
  assert.match(migracao, /venda_vendedor_id text not null unique/);
  assert.match(migracao, /alter table public\.envios enable row level security/);
  assert.match(migracao, /create trigger vendas_vendedor_criar_envio/);
  assert.match(migracao, /em_transito/);
});

test('API autentica o vendedor e expõe só tracking público mínimo', () => {
  assert.match(api, /async function listarEnviosVendedor[\s\S]*?requireSeller\(req\)/);
  assert.match(api, /case 'consultarRastreioEnvio': return consultarRastreioEnvio\(input\)/);
  assert.match(api, /select\('estado,criado_em'\)/);
  assert.doesNotMatch(api.match(/async function consultarRastreioEnvio[\s\S]*?\n}/)?.[0] || '', /nome_cliente|telefone_cliente|morada_cliente/);
});

test('rastreio usa eventos reais registados e não mostra mapa GPS fictício', () => {
  assert.match(rastreio, /consultarRastreioEnvio/);
  assert.match(rastreio, /renderizarEventos/);
  assert.doesNotMatch(rastreio, /L\.map|tileLayer|setView\(/);
  assert.match(central, /gerarEtiquetaEnvio/);
  assert.match(central, /atualizarEnvioVendedor/);
  assert.match(api, /async function solicitarDevolucao[\s\S]*?requireUser\(req\)/);
  assert.match(checkoutRastreio, /formDevolucaoRastreio/);
});
