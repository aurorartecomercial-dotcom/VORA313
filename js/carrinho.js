import { escapeHTML, extrairValorNumerico, formatarMoeda, imagemProdutoSegura, mostrarToast, validarCliente } from './utils.js';
import { auth, CONFIG, functions } from './config.js';
import { signInAnonymously } from './supabase-compat.js';
import { httpsCallable } from './supabase-compat.js';
import { obterCodigoAfiliado } from './afiliado-ref.mjs';
import { ZONAS_ENTREGA_ADICIONAIS } from './zonas-entrega.js';

let carrinho = [];
let carrinhoCarregado = false;
let interfaceInicializada = false;
let listaProdutosHTML;
let totalHTML;
let badgeContador;
let sidebar;
let overlay;
let modalCliente;
let modalPagamento;
let inputNome;
let inputTelefone;
let inputNif;
let inputMorada;
let selectBairro;
let selectProvincia;
let selectMunicipio;
let selectModalidadeEnvio;
let inputObservacao;
let btnSalvarCliente;
let cupomAplicado = '';
let pedidoEmPagamento = null;
let metodoPagamentoSelecionado = 'transferencia_manual';
let sessaoAnonimaIndisponivel = false;
const CHECKOUT_IDEMPOTENCY_KEY = 'vora313_checkout_idempotency';
const PAYMENT_IDEMPOTENCY_PREFIX = 'vora313_payment_idempotency_';
// Estes valores repetem a tabela usada no servidor apenas para a proforma
// provisória. O pedido definitivo continua a ser calculado no servidor.
const FRETES_PROFORMA = Object.freeze({
  'Luanda Centro': 1000, Ingombota: 1000, Maianga: 1200, Rangel: 1500,
  Cazenga: 2000, Viana: 3500, Talatona: 4000, Kilamba: 4500, Benfica: 3000,
  'Ondjiva (Cunene)': 1500, 'Cuanhama (Ondjiva)': 1500,
  'Ombadja (Xangongo)': 2500, 'Cuvelai (Cunene)': 2500,
  'Namacunde (Santa Clara)': 2000, 'Curoca (Cunene)': 3500,
  'Cahama (Cunene)': 3000, 'Outro (Cunene)': 4000,
  ...Object.fromEntries(ZONAS_ENTREGA_ADICIONAIS.map((zona) => [zona.bairro, zona.taxaBaseAoa]))
});
const ZONAS_ENTREGA = [
  { provincia: 'Luanda', municipio: 'Luanda', bairro: 'Luanda Centro' },
  { provincia: 'Luanda', municipio: 'Ingombota', bairro: 'Ingombota' },
  { provincia: 'Luanda', municipio: 'Maianga', bairro: 'Maianga' },
  { provincia: 'Luanda', municipio: 'Rangel', bairro: 'Rangel' },
  { provincia: 'Luanda', municipio: 'Cazenga', bairro: 'Cazenga' },
  { provincia: 'Luanda', municipio: 'Viana', bairro: 'Viana' },
  { provincia: 'Luanda', municipio: 'Talatona', bairro: 'Talatona' },
  { provincia: 'Luanda', municipio: 'Kilamba', bairro: 'Kilamba' },
  { provincia: 'Luanda', municipio: 'Benfica', bairro: 'Benfica' },
  { provincia: 'Cunene', municipio: 'Cuanhama', bairro: 'Ondjiva (Cunene)' },
  { provincia: 'Cunene', municipio: 'Ombadja', bairro: 'Ombadja (Xangongo)' },
  { provincia: 'Cunene', municipio: 'Cuvelai', bairro: 'Cuvelai (Cunene)' },
  { provincia: 'Cunene', municipio: 'Namacunde', bairro: 'Namacunde (Santa Clara)' },
  { provincia: 'Cunene', municipio: 'Curoca', bairro: 'Curoca (Cunene)' },
  { provincia: 'Cunene', municipio: 'Cahama', bairro: 'Cahama (Cunene)' },
  { provincia: 'Cunene', municipio: 'Outra zona', bairro: 'Outro (Cunene)' },
  ...ZONAS_ENTREGA_ADICIONAIS
];

function normalizarVariacaoCarrinho(variacao) {
  if (!variacao || typeof variacao !== 'object' || Array.isArray(variacao)) return {};
  return Object.entries(variacao).reduce((saida, [nome, valor]) => {
    const chave = String(nome || '').trim();
    const opcao = String(valor || '').trim();
    if (chave && opcao) saida[chave] = opcao;
    return saida;
  }, {});
}

function chaveVariacaoCarrinho(variacao) {
  return JSON.stringify(Object.entries(normalizarVariacaoCarrinho(variacao)).sort(([a], [b]) => a.localeCompare(b, 'pt-AO')));
}

function textoVariacaoCarrinho(variacao) {
  return Object.entries(normalizarVariacaoCarrinho(variacao)).map(([nome, valor]) => `${nome}: ${valor}`).join(' · ');
}

function invalidarTentativaCheckout() {
  localStorage.removeItem(CHECKOUT_IDEMPOTENCY_KEY);
}

function obterChavePedido() {
  const existente = localStorage.getItem(CHECKOUT_IDEMPOTENCY_KEY);
  if (existente && /^[a-zA-Z0-9_-]{16,128}$/.test(existente)) return existente;
  const nova = crypto.randomUUID ? crypto.randomUUID() : `vora_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
  localStorage.setItem(CHECKOUT_IDEMPOTENCY_KEY, nova);
  return nova;
}

function obterChavePagamento(pedidoId, metodo) {
  const banco = metodo === 'cartao' ? (document.getElementById('pagBanco')?.value || 'visa') : 'geral';
  const escopo = `${metodo}_${banco}`.replace(/[^a-z0-9_-]/gi, '_');
  const chave = `${PAYMENT_IDEMPOTENCY_PREFIX}${pedidoId}_${escopo}`;
  const existente = localStorage.getItem(chave);
  if (existente && /^[a-zA-Z0-9_-]{16,128}$/.test(existente)) return existente;
  const nova = crypto.randomUUID ? crypto.randomUUID() : `pay_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
  localStorage.setItem(chave, nova);
  return nova;
}

export function initCarrinho() {
  // O carrinho também é usado pelas páginas de detalhe e pelas lojas dos
  // vendedores. Carregar o estado antes de procurar a interface garante que
  // um produto adicionado numa dessas páginas não se perde.
  carregarCarrinho();
  listaProdutosHTML = document.getElementById('itensCarrinhoLoja');
  totalHTML = document.getElementById('totalCarrinhoLoja');
  badgeContador = document.getElementById('badgeContador');
  sidebar = document.getElementById('carrinhoSidebar');
  overlay = document.getElementById('carrinhoOverlay');
  modalCliente = document.getElementById('modalCliente');
  modalPagamento = document.getElementById('modalPagamento');
  inputNome = document.getElementById('inputNome');
  inputTelefone = document.getElementById('inputTelefone');
  inputNif = document.getElementById('inputNif');
  inputMorada = document.getElementById('inputMorada');
  selectBairro = document.getElementById('selectBairro');
  selectProvincia = document.getElementById('selectProvincia');
  selectMunicipio = document.getElementById('selectMunicipio');
  selectModalidadeEnvio = document.getElementById('selectModalidadeEnvio');
  inputObservacao = document.getElementById('inputObservacao');
  btnSalvarCliente = document.getElementById('btnSalvarCliente');
  adicionarOpcoesZonasLegadas();

  if (!listaProdutosHTML || !totalHTML || !badgeContador || !sidebar || !overlay) return false;

  atualizarCarrinho();
  if (interfaceInicializada) return true;
  interfaceInicializada = true;
  document.getElementById('abrirCarrinhoFlutuante')?.addEventListener('click', abrirCarrinho);
  document.getElementById('btnFecharCarrinho')?.addEventListener('click', fecharCarrinho);
  overlay.addEventListener('click', fecharCarrinho);
  document.getElementById('btnFinalizarWhatsApp')?.addEventListener('click', () => {
    if (!carrinho.length) return mostrarToast('A sua sacola está vazia.', 'info');
    // No telemóvel a sacola ocupa toda a tela. Fechá-la antes de abrir o
    // formulário evita que o cliente tenha de sair manualmente da sacola.
    fecharCarrinho();
    requestAnimationFrame(abrirModalCliente);
  });

  const inputCupom = document.getElementById('inputCupom');
  document.getElementById('btnAplicarCupom')?.addEventListener('click', () => aplicarCupom(inputCupom?.value));
  document.getElementById('btnFecharModal')?.addEventListener('click', fecharModalCliente);
  document.getElementById('btnFecharPagamento')?.addEventListener('click', fecharModalPagamento);
  document.getElementById('btnImprimirFatura')?.addEventListener('click', imprimirFaturaPendente);
  document.getElementById('toastFechar')?.addEventListener('click', () => {
    document.getElementById('toast-notificacao').style.top = '-100px';
  });
  btnSalvarCliente?.addEventListener('click', finalizarPedido);
  selectProvincia?.addEventListener('change', atualizarMunicipiosEntrega);
  selectMunicipio?.addEventListener('change', atualizarZonaSelecionada);
  document.querySelectorAll('[data-metodo-pagamento]').forEach((botao) => {
    botao.addEventListener('click', () => definirMetodoPagamento(botao.dataset.metodoPagamento));
  });
  document.getElementById('pagBanco')?.addEventListener('change', atualizarEstimativaParcelas);
  document.getElementById('pagParcelas')?.addEventListener('change', atualizarEstimativaParcelas);

  modalCliente?.addEventListener('click', (event) => {
    if (event.target === modalCliente) fecharModalCliente();
  });
  modalPagamento?.addEventListener('click', (event) => {
    if (event.target === modalPagamento) fecharModalPagamento();
  });
  listaProdutosHTML.addEventListener('click', (event) => {
    const remover = event.target.closest('button[data-remover]');
    const alterar = event.target.closest('button[data-index][data-mudanca]');
    if (remover) {
      carrinho.splice(Number(remover.dataset.remover), 1);
      invalidarTentativaCheckout();
      atualizarCarrinho();
    } else if (alterar) {
      alterarQuantidade(Number(alterar.dataset.index), Number(alterar.dataset.mudanca));
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      fecharCarrinho();
      fecharModalCliente();
      fecharModalPagamento();
    }
  });
  configurarGPS();
  return true;
}

function atualizarMunicipiosEntrega() {
  if (!selectMunicipio || !selectProvincia) return;
  const zonas = [...new Map(ZONAS_ENTREGA
    .filter((zona) => zona.provincia === selectProvincia.value)
    .map((zona) => [zona.municipio, zona])).values()];
  selectMunicipio.replaceChildren();
  const inicial = document.createElement('option');
  inicial.value = '';
  inicial.textContent = zonas.length ? 'Selecione o município...' : 'Seleccione primeiro a província';
  selectMunicipio.append(inicial);
  for (const zona of zonas) {
    const opcao = document.createElement('option');
    opcao.value = zona.municipio;
    opcao.textContent = zona.municipio;
    selectMunicipio.append(opcao);
  }
  selectMunicipio.disabled = !zonas.length;
  selectBairro.value = '';
  atualizarZonaSelecionada();
}

function adicionarOpcoesZonasLegadas() {
  if (!selectBairro || selectBairro.tagName !== 'SELECT' || selectProvincia || selectMunicipio) return;
  const existentes = new Set([...selectBairro.options].map((opcao) => opcao.value));
  for (const zona of ZONAS_ENTREGA_ADICIONAIS) {
    if (existentes.has(zona.bairro)) continue;
    const opcao = document.createElement('option');
    opcao.value = zona.bairro;
    opcao.textContent = `${zona.municipio} (${zona.provincia}) (${zona.taxaBaseAoa.toLocaleString('pt-AO')} Kz)`;
    selectBairro.append(opcao);
  }
}

function atualizarZonaSelecionada() {
  const zona = ZONAS_ENTREGA.find((item) => item.provincia === selectProvincia?.value && item.municipio === selectMunicipio?.value);
  if (selectBairro) selectBairro.value = zona?.bairro || '';
  const opcaoFlex = selectModalidadeEnvio?.querySelector('option[value="flex"]');
  if (!opcaoFlex) return;
  opcaoFlex.disabled = zona?.provincia !== 'Luanda';
  if (opcaoFlex.disabled && selectModalidadeEnvio.value === 'flex') selectModalidadeEnvio.value = 'padrao';
}

function configurarGPS() {
  const button = document.getElementById('btnGPS');
  if (!button || !inputMorada) return;
  button.addEventListener('click', () => {
    if (!navigator.geolocation) return alert('O seu navegador não suporta GPS.');
    button.disabled = true;
    button.textContent = '⏳ Buscando…';
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const url = `https://nominatim.openstreetmap.org/reverse?lat=${coords.latitude}&lon=${coords.longitude}&format=json`;
          const response = await fetch(url);
          const data = await response.json();
          inputMorada.value = data.display_name || `${coords.latitude}, ${coords.longitude}`;
        } catch {
          inputMorada.value = `${coords.latitude}, ${coords.longitude}`;
        } finally {
          button.disabled = false;
          button.textContent = '📍 GPS';
        }
      },
      () => {
        button.disabled = false;
        button.textContent = '📍 GPS';
        alert('Não foi possível obter a localização.');
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  });
}

function carregarCarrinho() {
  if (carrinhoCarregado) return;
  try {
    const salvo = JSON.parse(localStorage.getItem('carrinho_aurora') || '[]');
    carrinho = Array.isArray(salvo) ? salvo.filter((item) =>
      typeof item?.produtoId === 'string' && item.produtoId &&
      Number.isInteger(item.quantidade) && item.quantidade > 0
    ) : [];
  } catch {
    carrinho = [];
  }
  carrinhoCarregado = true;
}

function salvarCarrinho() {
  localStorage.setItem('carrinho_aurora', JSON.stringify(carrinho));
}

function atualizarBadge() {
  const total = carrinho.reduce((soma, item) => soma + item.quantidade, 0);
  if (badgeContador) {
    badgeContador.textContent = total;
    badgeContador.style.display = total ? 'inline' : 'none';
  }
}

export function atualizarCarrinho() {
  carregarCarrinho();
  let total = 0;
  carrinho.forEach((item) => {
    total += extrairValorNumerico(item.preco) * item.quantidade;
  });

  if (listaProdutosHTML) {
    listaProdutosHTML.replaceChildren();
    if (!carrinho.length) {
      const vazio = document.createElement('li');
      vazio.textContent = 'A sua sacola está vazia.';
      vazio.style.cssText = 'text-align:center;color:#999;margin-top:40px;font-size:15px;';
      listaProdutosHTML.append(vazio);
    }
    carrinho.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = 'item-carrinho-loja';
    const imagem = document.createElement('div');
    imagem.className = 'v32-cart-thumb';
    const imagemUrl = imagemProdutoSegura(item.imagem, '');
    if (imagemUrl) {
      const img = document.createElement('img');
      img.src = imagemUrl;
      img.alt = item.nome;
      img.loading = 'lazy';
      img.addEventListener('error', () => imagem.classList.add('sem-imagem'));
      imagem.append(img);
    } else {
      imagem.textContent = '🛍️';
      imagem.classList.add('sem-imagem');
    }
    const info = document.createElement('div');
    info.className = 'item-info-loja';
    const nome = document.createElement('h4');
    nome.textContent = item.nome;
    const preco = document.createElement('p');
    preco.textContent = item.preco;
    info.append(nome, preco);
    if (item.observacao) {
      const observacao = document.createElement('small');
      observacao.style.color = '#888';
      observacao.textContent = `📝 ${item.observacao}`;
      info.append(observacao);
    }
    const variacao = textoVariacaoCarrinho(item.variacao);
    if (variacao) {
      const opcoes = document.createElement('small');
      opcoes.style.color = '#477168';
      opcoes.textContent = `Opções: ${variacao}`;
      info.append(opcoes);
    }
    const controles = document.createElement('div');
    controles.className = 'item-controles';
    controles.style.cssText = 'display:flex;align-items:center;gap:4px;background:#f0f0f0;padding:4px 8px;border-radius:20px;';
    controles.append(
      criarBotao('−', { index, mudanca: -1 }),
      criarQuantidade(item.quantidade),
      criarBotao('+', { index, mudanca: 1 }),
      criarBotao('🗑️', { remover: index }, 'Remover do carrinho')
    );
    li.append(imagem, info, controles);
    listaProdutosHTML.append(li);
    });
  }
  if (totalHTML) totalHTML.textContent = formatarMoeda(total).replace(/\s*Kz$/, '');
  const subtotalResumo = document.getElementById('v32CartSubtotal');
  if (subtotalResumo) subtotalResumo.textContent = formatarMoeda(total);
  atualizarBadge();
  salvarCarrinho();
}

function criarQuantidade(quantidade) {
  const span = document.createElement('span');
  span.style.cssText = 'font-weight:600;min-width:20px;text-align:center;';
  span.textContent = quantidade;
  return span;
}

function criarBotao(texto, dados, title = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = texto;
  button.title = title;
  button.style.cssText = 'background:none;border:none;font-size:16px;cursor:pointer;padding:4px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:50%;';
  Object.entries(dados).forEach(([chave, valor]) => { button.dataset[chave] = String(valor); });
  return button;
}

function alterarQuantidade(index, mudanca) {
  const item = carrinho[index];
  if (!item || !Number.isInteger(mudanca)) return;
  item.quantidade += mudanca;
  if (item.quantidade <= 0) carrinho.splice(index, 1);
  invalidarTentativaCheckout();
  atualizarCarrinho();
}

export function adicionarProdutoCarrinho(produto, observacao = '', variacao = {}) {
  carregarCarrinho();
  const produtoId = String(produto?.id || '').trim();
  if (!produtoId) {
    mostrarToast('Este produto precisa ser atualizado antes de ser comprado.', 'info');
    return false;
  }
  const estoque = Number(produto?.estoque);
  const estoqueConhecido = Number.isFinite(estoque);
  // Produtos antigos do catálogo não têm stock no ficheiro local. Eles podem
  // entrar na sacola; o servidor confirma o stock verdadeiro antes de criar
  // o pedido. Um stock explícito igual a zero continua bloqueado.
  if (estoqueConhecido && estoque <= 0) {
    mostrarToast('🚫 Produto esgotado!', 'info');
    return false;
  }
  const variacaoSegura = normalizarVariacaoCarrinho(variacao);
  const chaveVariacao = chaveVariacaoCarrinho(variacaoSegura);
  const existente = carrinho.find((item) => item.produtoId === produtoId && item.observacao === observacao && chaveVariacaoCarrinho(item.variacao) === chaveVariacao);
  if (existente && estoqueConhecido && existente.quantidade >= estoque) {
    mostrarToast('🚫 Estoque esgotado!', 'info');
    return false;
  }
  if (existente) existente.quantidade += 1;
  else carrinho.push({
    produtoId,
    nome: String(produto.nome || 'Produto'),
    preco: String(produto.preco || ''),
    imagem: imagemProdutoSegura(produto.imagem || produto.imagemUrl || produto.foto || produto.image || produto.imagens?.[0] || '', ''),
    quantidade: 1,
    observacao: String(observacao || '').slice(0, 500),
    variacao: variacaoSegura
  });
  invalidarTentativaCheckout();
  atualizarCarrinho();
  mostrarToast('Produto adicionado!', 'sucesso');
  return true;
}

export function quantidadeItensCarrinho() {
  carregarCarrinho();
  return carrinho.reduce((total, item) => total + Number(item.quantidade || 0), 0);
}

export function aplicarCupom(valor) {
  const codigo = String(valor || '').trim().toUpperCase();
  if (!codigo) return mostrarToast('Digite o código do cupom.', 'info');
  if (!/^[A-Z0-9_-]{3,60}$/.test(codigo)) return mostrarToast('Formato de cupom inválido.', 'info');
  cupomAplicado = codigo;
  invalidarTentativaCheckout();
  mostrarToast('Cupom será validado com segurança ao finalizar o pedido.', 'info');
}

function abrirCarrinho() {
  sidebar?.classList.add('ativo');
  if (overlay) overlay.style.display = 'block';
  document.body.style.overflow = 'hidden';
}

export function abrirSacola() {
  if (!sidebar || !overlay) return false;
  abrirCarrinho();
  return true;
}

function fecharCarrinho() {
  sidebar?.classList.remove('ativo');
  if (overlay) overlay.style.display = 'none';
  document.body.style.overflow = '';
}

function abrirModalCliente() {
  if (!modalCliente) return;
  modalCliente.style.display = 'flex';
  inputNome?.focus();
}

function fecharModalCliente() {
  if (modalCliente) modalCliente.style.display = 'none';
}

function fecharModalPagamento() {
  if (modalPagamento) modalPagamento.style.display = 'none';
}

async function garantirSessao() {
  if (auth.currentUser) return auth.currentUser;
  return (await signInAnonymously(auth)).user;
}

function sessaoAnonimaFoiDesativada(error) {
  const codigo = String(error?.code || '').toLowerCase();
  const mensagem = String(error?.message || '').toLowerCase();
  return codigo === 'auth/operation-not-allowed'
    || codigo === 'auth/admin-restricted-operation'
    || mensagem.includes('anonymous sign-ins are disabled')
    || mensagem.includes('anonymous sign-in is disabled');
}

function referenciaProformaManual() {
  const momento = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  const aleatorio = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()
    : Math.random().toString(36).slice(2, 10).toUpperCase();
  return `PRO-${momento}-${aleatorio}`;
}

function criarProformaManual(cliente) {
  const itens = carrinho.map((item) => ({
    produtoId: item.produtoId,
    nome: String(item.nome || 'Produto'),
    preco: extrairValorNumerico(item.preco),
    quantidade: Math.max(1, Number(item.quantidade) || 1),
    observacao: String(item.observacao || ''),
    variacao: normalizarVariacaoCarrinho(item.variacao)
  }));
  const subtotal = itens.reduce((soma, item) => soma + (Number(item.preco) * Number(item.quantidade)), 0);
  const frete = Number(FRETES_PROFORMA[cliente.bairro] || 0);
  const agora = new Date();
  const referencia = referenciaProformaManual();
  return {
    // Não existe uma venda gravada neste modo. A equipa confirma a solicitação
    // recebida pelo WhatsApp antes de pedir qualquer pagamento.
    pedidoId: null,
    codigoRastreio: 'A confirmar pela VORA',
    numeroFatura: referencia,
    status: 'aguardando_validacao',
    modalidadeEnvio: cliente.modalidadeEnvio || 'padrao',
    subtotal,
    frete,
    valorDesconto: 0,
    valorTotal: subtotal + frete,
    itens,
    cliente,
    emitidoEm: agora.toISOString(),
    expiraEm: new Date(agora.getTime() + (2 * 60 * 60 * 1000)).toISOString(),
    cupomAplicado: null,
    proformaManual: true
  };
}

function abrirFluxoProformaManual(cliente) {
  const pedido = criarProformaManual(cliente);
  fecharModalCliente();
  abrirModalPagamento(pedido);
  const avisoCupom = cupomAplicado ? ' O cupom será validado pela equipa.' : '';
  mostrarToast(`Fatura proforma provisória pronta para imprimir.${avisoCupom}`, 'info');
}

async function finalizarPedido() {
  const cliente = {
    nome: inputNome?.value.trim() || '',
    telefone: inputTelefone?.value.trim() || '',
    nif: inputNif?.value.trim() || '',
    morada: inputMorada?.value.trim() || '',
    bairro: selectBairro?.value || '',
    provincia: selectProvincia?.value || '',
    municipio: selectMunicipio?.value || '',
    modalidadeEnvio: selectModalidadeEnvio?.value || 'padrao',
    observacao: inputObservacao?.value.trim() || ''
  };
  const erros = validarCliente(cliente.nome, cliente.telefone, cliente.nif);
  for (const campo of ['nome', 'telefone', 'nif']) {
    const alvo = document.getElementById(`erro${campo[0].toUpperCase()}${campo.slice(1)}`);
    if (alvo) alvo.textContent = erros[campo] || '';
  }
  if (Object.keys(erros).length || !cliente.bairro) {
    if (!cliente.bairro) mostrarToast('Selecione a província e o município para entrega.', 'info');
    return;
  }
  try {
    btnSalvarCliente.disabled = true;
    btnSalvarCliente.textContent = '⏳ A validar pedido…';
    if (sessaoAnonimaIndisponivel) {
      abrirFluxoProformaManual(cliente);
      return;
    }
    await garantirSessao();
    const criarPedido = httpsCallable(functions, 'criarPedido');
    const resposta = await criarPedido({
      itens: carrinho.map(({ produtoId, quantidade, variacao }) => ({ produtoId, quantidade, variacao: normalizarVariacaoCarrinho(variacao) })),
      cliente,
      modalidadeEnvio: cliente.modalidadeEnvio,
      cupom: cupomAplicado,
      codigoAfiliado: obterCodigoAfiliado() || null,
      idempotencyKey: obterChavePedido()
    });
    fecharModalCliente();
    invalidarTentativaCheckout();
    limparCarrinho();
    abrirModalPagamento(resposta.data);
  } catch (error) {
    if (sessaoAnonimaFoiDesativada(error)) {
      // A configuração atual do Supabase não permite convidados. Não
      // bloqueamos o cliente: emitimos apenas uma proforma provisória,
      // que não cria pedido nem confirma pagamento.
      sessaoAnonimaIndisponivel = true;
      abrirFluxoProformaManual(cliente);
      return;
    }
    console.error('Erro ao criar pedido:', error);
    mostrarToast(error.message || 'Não foi possível criar o pedido.', 'info');
  } finally {
    btnSalvarCliente.disabled = false;
    btnSalvarCliente.textContent = '✅ Gerar pedido e fatura proforma';
  }
}

function abrirModalPagamento(pedido) {
  if (!modalPagamento || !pedido) return;
  pedidoEmPagamento = pedido;
  metodoPagamentoSelecionado = 'transferencia_manual';
  const parcelas = document.getElementById('pagParcelas');
  if (parcelas) parcelas.value = '1';
  atualizarEstimativaParcelas();
  document.getElementById('pagProdutos').textContent = formatarMoeda(pedido.subtotal);
  document.getElementById('pagFrete').textContent = formatarMoeda(pedido.frete);
  const nomesModalidade = { padrao: 'Envio Padrão', flex: 'Flex · simulação', full: 'Full' };
  const modalidade = pedido.modalidadeEnvio || pedido.cliente?.modalidadeEnvio || 'padrao';
  const resumoEnvio = document.getElementById('pagModalidadeEnvio');
  if (resumoEnvio) resumoEnvio.textContent = nomesModalidade[modalidade] || 'Envio Padrão';
  document.getElementById('pagValor').textContent = formatarMoeda(pedido.valorTotal);
  document.getElementById('pagRef').textContent = pedido.numeroFatura;
  const linhaDesconto = document.getElementById('linhaDesconto');
  if (pedido.valorDesconto > 0) {
    document.getElementById('pagDesconto').textContent = `-${formatarMoeda(pedido.valorDesconto)}`;
    linhaDesconto.style.display = 'block';
  } else linhaDesconto.style.display = 'none';
  const qr = document.getElementById('pagQR');
  if (qr) qr.style.display = 'none';
  document.getElementById('btnCopiarRef').onclick = async () => {
    try {
      await navigator.clipboard.writeText(pedido.numeroFatura);
      mostrarToast('Referência copiada.', 'sucesso');
    } catch {
      mostrarToast(`Referência: ${pedido.numeroFatura}`, 'info');
    }
  };
  definirMetodoPagamento(metodoPagamentoSelecionado);
  document.getElementById('btnConfirmarPagamento').onclick = iniciarPagamentoManual;
  modalPagamento.style.display = 'flex';
}

function imprimirFaturaPendente() {
  if (!pedidoEmPagamento) return;
  const abriu = gerarFaturaHTML(pedidoEmPagamento);
  if (!abriu) {
    mostrarToast('Não foi possível abrir a fatura. Permita janelas pop-up e tente novamente.', 'info');
    return;
  }
  mostrarToast('Fatura proforma aberta. Pode imprimir ou guardar em PDF.', 'sucesso');
}

function definirMetodoPagamento(metodo) {
  if (!metodo) return;
  metodoPagamentoSelecionado = metodo;
  document.querySelectorAll('[data-metodo-pagamento]').forEach((botao) => {
    const ativo = botao.dataset.metodoPagamento === metodo;
    botao.setAttribute('aria-pressed', String(ativo));
    botao.style.borderColor = ativo ? 'var(--cor-esmeralda)' : '#e4e8e6';
    botao.style.background = ativo ? '#eaf7f2' : '#fff';
    botao.style.color = ativo ? 'var(--cor-esmeralda)' : '#3d4b47';
  });
  const mensagem = document.getElementById('pagMetodoEstado');
  const botaoConfirmar = document.getElementById('btnConfirmarPagamento');
  const opcoesCartao = document.getElementById('pagOpcoesCartao');
  const infoManual = document.getElementById('pagInfoManual');
  if (opcoesCartao) opcoesCartao.style.display = metodo === 'cartao' ? 'block' : 'none';
  if (infoManual) infoManual.style.display = metodo === 'transferencia_manual' ? 'block' : 'none';
  if (metodo === 'transferencia_manual') {
    if (mensagem) {
      mensagem.textContent = pedidoEmPagamento?.proformaManual
        ? '1. Guarde a fatura proforma provisória. 2. Envie a solicitação no WhatsApp. 3. Aguarde a confirmação de stock, total e dados de pagamento da VORA.'
        : '1. Guarde a fatura proforma. 2. Envie o pedido no WhatsApp. 3. Receba os dados bancários e envie o comprovativo com a referência.';
    }
    if (botaoConfirmar) {
      botaoConfirmar.disabled = false;
      botaoConfirmar.textContent = '💬 2. Enviar pedido pelo WhatsApp';
      botaoConfirmar.style.opacity = '1';
      botaoConfirmar.style.cursor = 'pointer';
    }
  } else {
    if (mensagem) {
      mensagem.textContent = 'Modo sandbox: esta tentativa não envia dinheiro nem confirma o pedido. A confirmação só ocorre por webhook assinado ou pela equipa VORA.';
    }
    if (botaoConfirmar) {
      botaoConfirmar.disabled = false;
      botaoConfirmar.textContent = '🧪 Registar tentativa sandbox';
      botaoConfirmar.style.opacity = '1';
      botaoConfirmar.style.cursor = 'pointer';
    }
    atualizarEstimativaParcelas();
  }
}

function atualizarEstimativaParcelas() {
  const linha = document.getElementById('pagEstimativaParcelas');
  const parcelas = Number(document.getElementById('pagParcelas')?.value || 1);
  if (!linha || !pedidoEmPagamento) return;
  const valor = Number(pedidoEmPagamento.valorTotal || 0) / Math.max(1, parcelas);
  linha.textContent = parcelas > 1
    ? `Simulação: ${parcelas} × ${formatarMoeda(valor)}. Sem crédito aprovado ou cobrança.`
    : 'Simulação informativa, sem crédito aprovado ou cobrança.';
}

async function iniciarPagamentoManual() {
  const pedido = pedidoEmPagamento;
  if (!pedido) return;
  if (pedido.proformaManual && metodoPagamentoSelecionado === 'transferencia_manual') {
    enviarPedidoWhatsApp(pedido);
    return;
  }
  if (pedido.proformaManual) {
    mostrarToast('A solicitação provisória ainda não permite pagamento sandbox.', 'info');
    return;
  }
  const botao = document.getElementById('btnConfirmarPagamento');
  if (botao) {
    botao.disabled = true;
    botao.textContent = '⏳ A preparar comprovativo…';
  }
  try {
    await garantirSessao();
    const iniciarPagamento = httpsCallable(functions, 'iniciarPagamentoPedido');
    const resposta = await iniciarPagamento({
      pedidoId: pedido.pedidoId,
      metodo: metodoPagamentoSelecionado,
      banco: document.getElementById('pagBanco')?.value || 'visa',
      idempotencyKey: obterChavePagamento(pedido.pedidoId, metodoPagamentoSelecionado)
    });
    if (metodoPagamentoSelecionado !== 'transferencia_manual') {
      const pagamento = resposta.data || {};
      const mensagem = document.getElementById('pagMetodoEstado');
      if (mensagem) mensagem.textContent = `Tentativa sandbox registada (${pagamento.status || 'aguarda_cliente'}). Nenhum valor foi debitado. Referência: ${pagamento.referencia || pagamento.pagamentoId || '—'}.`;
      mostrarToast('Tentativa sandbox registada. Pagamento não confirmado.', 'info');
      return;
    }
  } catch (error) {
    // A migração ou a nova Edge Function pode ainda não ter sido publicada.
    // Mantemos o fluxo atual por WhatsApp para não bloquear uma venda legítima.
    console.warn('Registo seguro do pagamento ainda indisponível:', error);
    mostrarToast('Pedido criado. O registo do pagamento será concluído pela equipa VORA.', 'info');
  } finally {
    if (botao) {
      botao.disabled = false;
      botao.textContent = metodoPagamentoSelecionado === 'transferencia_manual'
        ? '💬 2. Enviar pedido pelo WhatsApp'
        : '🧪 Registar tentativa sandbox';
    }
  }
  if (metodoPagamentoSelecionado === 'transferencia_manual') enviarPedidoWhatsApp(pedido);
}

function limparCarrinho() {
  carrinho = [];
  carrinhoCarregado = true;
  cupomAplicado = '';
  invalidarTentativaCheckout();
  localStorage.removeItem('carrinho_aurora');
  atualizarCarrinho();
  fecharCarrinho();
}

function enviarPedidoWhatsApp(pedido) {
  const proformaManual = pedido.proformaManual === true;
  const linhas = pedido.itens.map((item) => `• ${item.nome} (x${item.quantidade}) - ${formatarMoeda(item.preco * item.quantidade)}`);
  const texto = [
    `*VORA 313 — ${proformaManual ? 'SOLICITAÇÃO COM FATURA PROFORMA' : 'PEDIDO PARA PAGAMENTO MANUAL'}*`, '',
    `${proformaManual ? 'Solicitação' : 'Pedido'}: ${pedido.codigoRastreio}`,
    `Referência: ${pedido.numeroFatura}`,
    ...linhas, '',
    `Total: ${formatarMoeda(pedido.valorTotal)}`, '',
    proformaManual
      ? 'Guardei a fatura proforma provisória. Peço confirmação de disponibilidade, valor final e dados para pagamento.'
      : 'Guardei a fatura proforma e solicito os dados para efetuar o pagamento.',
    'Enviarei o comprovativo com esta referência depois da transferência.'
  ].join('\n');
  window.open(`https://api.whatsapp.com/send?phone=${CONFIG.NUMERO_WHATSAPP}&text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
  fecharModalPagamento();
  mostrarToast(
    proformaManual
      ? 'Solicitação enviada ao WhatsApp. A equipa confirmará os dados antes do pagamento.'
      : 'Pedido enviado ao WhatsApp. Aguarde as instruções de pagamento.',
    'sucesso'
  );
}

export function gerarFaturaHTML(pedido) {
  const cliente = pedido.cliente || {};
  const pago = String(pedido.status || '').toLowerCase() === 'pago';
  const proformaManual = pedido.proformaManual === true;
  const tipoDocumento = pago ? 'FATURA / RECIBO' : 'FATURA PROFORMA';
  const estadoDocumento = pago ? 'PAGAMENTO CONFIRMADO' : proformaManual ? 'AGUARDANDO VALIDAÇÃO' : 'AGUARDANDO PAGAMENTO';
  const dataEmissao = pedido.emitidoEm
    ? new Date(pedido.emitidoEm).toLocaleString('pt-AO', { dateStyle: 'medium', timeStyle: 'short' })
    : new Date().toLocaleString('pt-AO', { dateStyle: 'medium', timeStyle: 'short' });
  const linhas = (pedido.itens || []).map((item, indice) => {
    const subtotal = Number(item.preco || 0) * Number(item.quantidade || 0);
    const vendedor = item.vendedorNome ? `<small>Vendido por: ${escapeHTML(item.vendedorNome)}</small>` : '';
    const variacoes = Array.isArray(item.variacao)
      ? item.variacao.map((opcao) => `${opcao?.nome || ''}: ${opcao?.valor || ''}`).filter(Boolean).join(' · ')
      : textoVariacaoCarrinho(item.variacao);
    const opcoes = variacoes ? `<small>Opções: ${escapeHTML(variacoes)}</small>` : '';
    return `<tr><td class="linha-numero">${indice + 1}</td><td><strong>${escapeHTML(item.nome || 'Produto')}</strong>${opcoes}${vendedor}</td><td class="centro">${Number(item.quantidade || 0)}</td><td class="valor">${escapeHTML(formatarMoeda(item.preco || 0))}</td><td class="valor"><strong>${escapeHTML(formatarMoeda(subtotal))}</strong></td></tr>`;
  }).join('');
  const desconto = Number(pedido.valorDesconto || 0);
  const cupom = pedido.cupomAplicado?.codigo ? `<div class="total-row desconto"><span>Desconto (${escapeHTML(pedido.cupomAplicado.codigo)})</span><strong>− ${escapeHTML(formatarMoeda(desconto))}</strong></div>` : '';
  const morada = [cliente.morada, cliente.bairro].filter(Boolean).join(' · ') || 'Não informada';
  const avisoPagamento = pago
    ? 'Pagamento confirmado pela VORA 313. Guarde este documento como comprovativo do pedido.'
    : proformaManual
      ? 'Esta é uma fatura proforma provisória, sem pedido registado. A VORA 313 deve confirmar disponibilidade, entrega e valor final antes de qualquer pagamento.'
      : 'Este documento é uma fatura proforma e não comprova pagamento. O pedido será processado somente após a confirmação da VORA 313.';
  const tituloReferenciaPedido = proformaManual ? 'Solicitação' : 'Pedido / rastreio';
  const html = `<!doctype html>
<html lang="pt-AO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${tipoDocumento} ${escapeHTML(pedido.numeroFatura || '')} — VORA 313</title>
<style>
  :root{--verde:#005a4c;--verde-escuro:#003d34;--ouro:#d4af37;--cinza:#667085;--linha:#e4e9e7;--fundo:#f4f8f6}
  *{box-sizing:border-box} body{margin:0;background:var(--fundo);color:#172b25;font-family:Arial,"Helvetica Neue",sans-serif;font-size:13px;line-height:1.45}.toolbar{max-width:210mm;margin:18px auto 10px;display:flex;justify-content:flex-end;gap:8px}.toolbar button{border:0;border-radius:8px;padding:10px 14px;font-weight:700;cursor:pointer}.btn-print{background:var(--verde);color:#fff}.btn-close{background:#fff;color:#46544f;border:1px solid var(--linha)!important}.invoice{width:210mm;min-height:297mm;margin:0 auto 24px;background:#fff;padding:18mm 16mm 16mm;box-shadow:0 10px 28px rgba(24,52,44,.12)}.topo{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;padding-bottom:18px;border-bottom:3px solid var(--ouro)}.marca{display:flex;align-items:center;gap:11px}.marca-sinal{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#f7ce36,#d99f16);color:var(--verde-escuro);font-size:21px;font-weight:900}.marca-nome{font-size:25px;font-weight:900;letter-spacing:-1px;color:var(--verde)}.marca-nome span{color:var(--ouro)}.marca small{display:block;color:var(--cinza);font-size:10px;letter-spacing:.8px;text-transform:uppercase}.documento{text-align:right}.documento h1{margin:0;color:var(--verde);font-size:21px;letter-spacing:.3px}.documento p{margin:3px 0 0;color:var(--cinza);font-size:11px}.selo{display:inline-block;margin-top:8px;padding:5px 9px;border-radius:999px;background:${pago ? '#e3f7ee' : '#fff7da'};color:${pago ? '#087f5b' : '#8b6900'};font-size:10px;font-weight:800;letter-spacing:.4px}.referencias{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}.referencia{border:1px solid var(--linha);border-radius:9px;padding:10px;background:#fbfdfc}.referencia span,.bloco-titulo{display:block;color:var(--cinza);font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.55px}.referencia strong{display:block;margin-top:3px;color:var(--verde-escuro);font-size:12px;word-break:break-word}.dados{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:16px 0 20px}.bloco{border:1px solid var(--linha);border-radius:10px;padding:13px}.bloco-titulo{margin-bottom:6px;color:var(--verde)}.bloco p{margin:2px 0}.bloco p strong{font-size:14px}.tabela-produtos{width:100%;border-collapse:collapse;margin:8px 0 16px}.tabela-produtos th{padding:10px 8px;background:var(--verde);color:#fff;font-size:10px;letter-spacing:.45px;text-align:left;text-transform:uppercase}.tabela-produtos th.valor,.tabela-produtos td.valor{text-align:right}.tabela-produtos th.centro,.tabela-produtos td.centro{text-align:center}.tabela-produtos td{padding:11px 8px;border-bottom:1px solid var(--linha);vertical-align:top}.tabela-produtos small{display:block;margin-top:2px;color:var(--cinza);font-size:10px}.linha-numero{color:var(--cinza);width:28px}.rodape-total{display:flex;justify-content:flex-end;margin-top:8px}.totais{width:270px}.total-row{display:flex;justify-content:space-between;gap:15px;padding:6px 0;color:#4b5b56}.total-row.desconto{color:#b42318}.total-final{margin-top:4px;padding:11px 12px!important;border-radius:8px;background:var(--verde);color:#fff;font-size:16px}.pagamento{margin-top:26px;padding:13px 14px;border-radius:10px;background:#f7faf8;border-left:4px solid var(--ouro)}.pagamento h2{margin:0 0 5px;color:var(--verde);font-size:13px}.pagamento p{margin:0;color:#52615c}.rodape{position:relative;margin-top:34px;padding-top:13px;border-top:1px solid var(--linha);display:flex;justify-content:space-between;gap:16px;color:var(--cinza);font-size:10px}.rodape strong{color:var(--verde)}@page{size:A4;margin:0}@media print{body{background:#fff}.toolbar{display:none}.invoice{width:210mm;min-height:297mm;margin:0;box-shadow:none}}@media(max-width:720px){.toolbar{margin:10px}.invoice{width:100%;min-height:0;padding:22px 16px;margin:0}.topo,.dados{display:block}.documento{text-align:left;margin-top:14px}.referencias{grid-template-columns:1fr}.dados .bloco+.bloco{margin-top:12px}.tabela-produtos{font-size:11px}.tabela-produtos th:nth-child(1),.tabela-produtos td:nth-child(1){display:none}.tabela-produtos th,.tabela-produtos td{padding:8px 4px}.rodape-total{justify-content:stretch}.totais{width:100%}.rodape{display:block}.rodape div+div{margin-top:5px}}
</style></head><body>
<div class="toolbar"><button class="btn-close" onclick="if(location.hash==='#vora-fallback'){history.back()}else{window.close()}">Voltar / fechar</button><button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button></div>
<main class="invoice"><header class="topo"><div class="marca"><div class="marca-sinal">◔</div><div><div class="marca-nome">VORA <span>313</span></div><small>Marketplace angolano</small></div></div><div class="documento"><h1>${tipoDocumento}</h1><p>Emitida em ${escapeHTML(dataEmissao)}</p><span class="selo">${estadoDocumento}</span></div></header>
<section class="referencias"><div class="referencia"><span>Número do documento</span><strong>${escapeHTML(pedido.numeroFatura || '—')}</strong></div><div class="referencia"><span>${tituloReferenciaPedido}</span><strong>${escapeHTML(pedido.codigoRastreio || '—')}</strong></div><div class="referencia"><span>Vencimento</span><strong>${pedido.expiraEm ? escapeHTML(new Date(pedido.expiraEm).toLocaleString('pt-AO', { dateStyle: 'medium', timeStyle: 'short' })) : '—'}</strong></div></section>
<section class="dados"><div class="bloco"><span class="bloco-titulo">Emitente</span><p><strong>VORA 313</strong></p><p>Marketplace · Luanda, Angola</p><p>NIF: 5000048151</p><p>Atendimento: +244 933 677 628</p></div><div class="bloco"><span class="bloco-titulo">Cliente e entrega</span><p><strong>${escapeHTML(cliente.nome || 'Cliente')}</strong></p><p>Tel.: ${escapeHTML(cliente.telefone || '—')} · NIF: ${escapeHTML(cliente.nif || '—')}</p><p>${escapeHTML(morada)}</p></div></section>
<table class="tabela-produtos"><thead><tr><th>#</th><th>Produto</th><th class="centro">Qtd.</th><th class="valor">Preço unit.</th><th class="valor">Total</th></tr></thead><tbody>${linhas}</tbody></table>
<section class="rodape-total"><div class="totais"><div class="total-row"><span>Subtotal dos produtos</span><strong>${escapeHTML(formatarMoeda(pedido.subtotal || 0))}</strong></div>${cupom}<div class="total-row"><span>Entrega</span><strong>${escapeHTML(formatarMoeda(pedido.frete || 0))}</strong></div><div class="total-row total-final"><span>Total a pagar</span><strong>${escapeHTML(formatarMoeda(pedido.valorTotal || 0))}</strong></div></div></section>
<section class="pagamento"><h2>${pago ? 'Pagamento confirmado' : proformaManual ? 'Validação necessária' : 'Instrução de pagamento'}</h2><p>${escapeHTML(avisoPagamento)}</p>${pago ? '' : `<p style="margin-top:6px"><strong>Referência para o comprovativo:</strong> ${escapeHTML(pedido.numeroFatura || '—')}</p>`}</section>
<footer class="rodape"><div><strong>VORA 313</strong> · Compra simples, venda com confiança.</div><div>Documento eletrónico · ${escapeHTML(pedido.numeroFatura || '')}</div></footer></main></body></html>`;
  // A fatura é aberta por um clique direto do cliente. Não usamos `noopener`
  // aqui porque alguns navegadores devolvem `null` e impedem escrever no
  // documento em branco. O conteúdo é estático e removemos o opener logo após
  // criar a janela para não expor a página do checkout.
  const janela = window.open('', '_blank');
  if (janela) {
    try {
      janela.opener = null;
      janela.document.open();
      janela.document.write(html);
      janela.document.close();
      return true;
    } catch (erro) {
      console.warn('A janela da fatura não pôde ser preparada; será usado o separador actual.', erro);
      try { janela.close(); } catch (_) {}
    }
  }

  // Chrome, Edge e navegadores integrados podem bloquear a janela mesmo após
  // um clique. O blob abre a mesma fatura no separador actual sem depender de
  // permissões de pop-up; o botão Voltar regressa à página do checkout.
  try {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    window.location.assign(`${url}#vora-fallback`);
    return true;
  } catch (erro) {
    console.error('Não foi possível abrir a fatura proforma.', erro);
    return false;
  }
}
