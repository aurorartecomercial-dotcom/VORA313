import { auth, db, CONFIG, functions } from './config.js';
import { doc, getDoc, httpsCallable, onAuthStateChanged } from './supabase-compat.js';

let utilizadorAtual = auth.currentUser;
let codigoExpedicaoAtual = '';
let podeSolicitarDevolucao = false;

const ESTADOS = {
  aguardando_pagamento: { progresso: 5, texto: 'Aguardando confirmação do pagamento' },
  pago: { progresso: 20, texto: 'Pagamento confirmado' },
  preparacao: { progresso: 40, texto: 'A expedição está em preparação' },
  em_preparacao: { progresso: 40, texto: 'O pedido está em preparação' },
  enviado: { progresso: 65, texto: 'A expedição foi marcada como enviada' },
  em_transito: { progresso: 82, texto: 'A expedição está em trânsito' },
  entregue: { progresso: 100, texto: 'A expedição foi entregue' },
  devolvido: { progresso: 100, texto: 'A expedição foi devolvida' },
  cancelado: { progresso: 0, texto: 'O pedido foi cancelado' }
};

document.addEventListener('DOMContentLoaded', () => {
  const button = document.getElementById('btnRastrear');
  const input = document.getElementById('inputRastreio');
  const formDevolucao = document.getElementById('formDevolucaoRastreio');
  button?.addEventListener('click', () => buscarPedido(input?.value.trim().toUpperCase()));
  input?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') buscarPedido(input.value.trim().toUpperCase());
  });
  formDevolucao?.addEventListener('submit', solicitarDevolucao);
  onAuthStateChanged(auth, (user) => {
    utilizadorAtual = user;
    atualizarControloDevolucao();
  });
  const codigoUrl = new URLSearchParams(location.search).get('codigo');
  if (codigoUrl && input) {
    input.value = codigoUrl.toUpperCase();
    buscarPedido(input.value);
  }
});

async function buscarPedido(codigo) {
  const erro = document.getElementById('erroRastreio');
  const resultado = document.getElementById('resultadoRastreio');
  const mapa = document.getElementById('mapaRastreio');
  const button = document.getElementById('btnRastrear');
  erro.style.display = 'none';
  resultado.style.display = 'none';
  mapa.style.display = 'none';
  const prefixo = String(CONFIG.RASTREIO_PREFIXO || 'VORA').replace(/[^A-Z0-9]/g, '');
  const codigoPedidoValido = new RegExp(`^${prefixo}-[A-F0-9]{20}$`).test(codigo);
  const codigoEnvioValido = /^ENV-[A-F0-9]{20}$/.test(codigo);
  if (!codigoPedidoValido && !codigoEnvioValido) return mostrarErro('Código de rastreio inválido.');

  button.disabled = true;
  button.textContent = 'A consultar…';
  try {
    if (codigoEnvioValido) {
      const { data } = await httpsCallable(functions, 'consultarRastreioEnvio')({ codigo });
      renderizarRastreio(data, true);
    } else {
      // O registo legado só devolve o estado público mínimo do pedido.
      const snapshot = await getDoc(doc(db, 'rastreiosPublicos', codigo));
      if (!snapshot.exists()) return mostrarErro('Pedido não encontrado. Verifique o código.');
      renderizarRastreio({ codigoRastreio: codigo, ...snapshot.data(), eventos: [] }, false);
    }
  } catch (error) {
    console.error('Erro ao consultar rastreio:', error);
    mostrarErro(error?.message || 'Não foi possível consultar o rastreio. Tente novamente.');
  } finally {
    button.disabled = false;
    button.textContent = '🔍 Rastrear';
  }
}

function renderizarRastreio(rastreio, expedicao) {
  const estadoAtual = rastreio.estado || rastreio.status;
  const estado = ESTADOS[estadoAtual] || ESTADOS.aguardando_pagamento;
  codigoExpedicaoAtual = expedicao ? String(rastreio.codigoRastreio || '') : '';
  podeSolicitarDevolucao = expedicao && estadoAtual === 'entregue';
  document.getElementById('resultadoRastreio').style.display = 'block';
  document.getElementById('mapaRastreio').style.display = 'none';
  document.getElementById('rastreioNome').textContent = `Expedição ${rastreio.codigoRastreio || rastreio.codigo || ''}`;
  const eventos = Array.isArray(rastreio.eventos) ? rastreio.eventos : [];
  const atualizado = eventos.at(-1)?.criadoEm || eventos.at(-1)?.criado_em || rastreio.atualizadoEm || rastreio.atualizado_em;
  document.getElementById('rastreioData').textContent = atualizado
    ? `Última actualização: ${new Date(atualizado).toLocaleString('pt-AO')}`
    : 'Ainda não há actualizações de transporte.';
  document.getElementById('rastreioProdutos').textContent = expedicao
    ? `${rastreio.modalidade === 'flex' ? 'Flex · demonstração' : rastreio.modalidade === 'full' ? 'Full · demonstração' : 'Envio Padrão'}${rastreio.municipio ? ` · ${rastreio.municipio}` : ''}${rastreio.provincia ? `, ${rastreio.provincia}` : ''}. Estado de transporte simulado.`
    : 'Os detalhes do pedido são privados e estão disponíveis na sua conta.';
  document.getElementById('barraProgresso').style.width = `${estado.progresso}%`;
  document.getElementById('statusAtualTexto').textContent = estado.texto;
  atualizarPontos(rastreio.estado || rastreio.status);
  renderizarEventos(eventos);
  atualizarControloDevolucao();
}

function atualizarControloDevolucao() {
  const secao = document.getElementById('devolucaoRastreio');
  const botao = document.getElementById('btnSolicitarDevolucao');
  const avisoLogin = document.getElementById('devolucaoLoginAviso');
  if (secao) secao.hidden = !podeSolicitarDevolucao;
  if (botao) botao.hidden = !(podeSolicitarDevolucao && utilizadorAtual);
  if (avisoLogin) avisoLogin.hidden = Boolean(utilizadorAtual);
}

async function solicitarDevolucao(event) {
  event.preventDefault();
  if (!utilizadorAtual) {
    document.getElementById('estadoDevolucaoRastreio').textContent = 'Inicie sessão com a conta usada na compra para solicitar a análise.';
    return;
  }
  if (!codigoExpedicaoAtual || !podeSolicitarDevolucao) return;
  const botao = document.getElementById('btnSolicitarDevolucao');
  const estado = document.getElementById('estadoDevolucaoRastreio');
  botao.disabled = true;
  estado.textContent = 'A enviar o pedido…';
  try {
    const { data } = await httpsCallable(functions, 'solicitarDevolucao')({
      codigoRastreio: codigoExpedicaoAtual,
      motivo: document.getElementById('motivoDevolucaoRastreio').value,
      descricao: document.getElementById('descricaoDevolucaoRastreio').value.trim()
    });
    estado.textContent = data?.repetida
      ? 'Já existe um pedido de devolução em análise para esta expedição.'
      : 'Pedido recebido. A VORA 313 vai analisar a devolução antes de decidir o reembolso.';
    botao.hidden = true;
  } catch (error) {
    estado.textContent = error?.message || 'Não foi possível enviar o pedido. Tente novamente.';
  } finally {
    botao.disabled = false;
  }
}

function atualizarPontos(status) {
  const progresso = ESTADOS[status]?.progresso ?? 0;
  const pontos = [
    ['ponto-pago', 20], ['ponto-preparacao', 40], ['ponto-enviado', 65],
    ['ponto-transito', 82], ['ponto-entregue', 100]
  ];
  for (const [id, limite] of pontos) {
    document.getElementById(id)?.classList.toggle('active', progresso >= limite && progresso > 0);
  }
}

function renderizarEventos(eventos) {
  const lista = document.getElementById('rastreioEventos');
  if (!lista) return;
  lista.replaceChildren();
  for (const evento of eventos) {
    const item = document.createElement('li');
    const titulo = document.createElement('strong');
    titulo.textContent = ESTADOS[evento.estado]?.texto || 'Actualização da expedição';
    const detalhe = document.createElement('span');
    const data = evento.criadoEm || evento.criado_em;
    detalhe.textContent = [evento.descricao, data ? new Date(data).toLocaleString('pt-AO') : ''].filter(Boolean).join(' · ');
    item.append(titulo, detalhe);
    lista.append(item);
  }
}

function mostrarErro(texto) {
  const erro = document.getElementById('erroRastreio');
  erro.textContent = texto;
  erro.style.display = 'block';
}
