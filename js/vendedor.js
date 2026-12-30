import { auth, db, storage, functions, supabase } from './config.js';
import { collection, doc, getDoc, getDocs, query, where, limit, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, updatePassword, httpsCallable, ref, uploadToSignedUrl, getDownloadURL, validarPalavraPasseSegura } from './supabase-compat.js';
import { escapeHTML, extrairValorNumerico, imagemProdutoSegura, urlSegura } from './utils.js';
import { preencherCategoriaVendedor, preencherSubcategoria, preencherCategoriaProduto, nomeSubcategoria } from './categorias-vora.js';
import { gerarCsvPedidosVendedor, pedidoComPagamentoConfirmado, valorPedidoVendedor } from './relatorio-vendedor.mjs';

const $ = (id) => document.getElementById(id);
const call = (name) => httpsCallable(functions, name);
const RASCUNHO_CHAVE = 'vora313:candidatura-vendedor';
let vendedor = null;
let produtos = [];
let pedidos = [];
let envios = [];
let movimentos = [];
let levantamentos = [];
let destaques = [];
let campanhasAds = [];
let videos = [];
let videoPreviewUrl = '';
let dashboardOperacional = { estado: 'loading', dados: null, erro: '' };
let reputacaoVendedor = null;
const secoesCarregadas = { videos: false, financas: false, promocoes: false };
let viewAtual = 'resumo';
let modoRecuperacao = /(?:^|[?&#])type=recovery(?:&|#|$)/.test(location.href) || new URLSearchParams(location.search).has('code');
const LIMITE_IMAGENS_PRODUTO = 8;
let urlsPreviewImagensProduto = [];

function mensagem(texto, ok = true) {
  const box = $('vendMensagem');
  if (!box) return;
  box.textContent = String(texto || '');
  box.className = `seller-message ${ok ? 'ok' : 'err'}`;
}

function limparMensagem() {
  const box = $('vendMensagem');
  if (!box) return;
  box.textContent = '';
  box.className = 'seller-message';
}

function erroTexto(erro) {
  return String(erro?.message || erro || 'Ocorreu um erro inesperado.');
}

function moeda(valor) {
  return `${new Intl.NumberFormat('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(valor || 0))} Kz`;
}

function dataHora(valor) {
  if (!valor) return 'Sem data';
  const data = valor?.toDate ? valor.toDate() : new Date(valor);
  return Number.isNaN(data.getTime()) ? 'Sem data' : data.toLocaleDateString('pt-AO', { day: '2-digit', month: 'short', year: 'numeric' });
}

function dataValor(valor) {
  const data = valor?.toDate ? valor.toDate() : new Date(valor || 0);
  return Number.isNaN(data.getTime()) ? 0 : data.getTime();
}

function iniciais(valor) {
  const letras = String(valor || 'Loja').trim().split(/\s+/).map((parte) => parte[0]).filter(Boolean).slice(0, 2).join('');
  return (letras || 'L').toUpperCase();
}

function perfilPublico() {
  return vendedor?.perfilPublico && typeof vendedor.perfilPublico === 'object' ? vendedor.perfilPublico : {};
}

function lojaAtiva() {
  return vendedor?.status === 'aprovado' && vendedor?.ativo !== false;
}

function estadoProduto(produto) {
  const estado = String(produto?.statusAprovacao || produto?.status_aprovacao || 'aguardando_aprovacao');
  if (estado === 'aprovado' && produto?.ativo === false) return 'desativado';
  return estado === 'aprovado' ? 'aprovado' : estado;
}

function nomeEstado(estado) {
  return ({ aprovado: 'Publicado', desativado: 'Desativado', aguardando_aprovacao: 'Em aprovação', recusado: 'Recusado', pendente: 'Pendente', suspenso: 'Suspenso', pago: 'Pago', preparacao: 'Em preparação', em_preparacao: 'Em preparação', enviado: 'Enviado', em_transito: 'Em trânsito', entregue: 'Entregue', devolvido: 'Devolvido', cancelado: 'Cancelado', aguardando_pagamento: 'Aguardando pagamento', ativo: 'Ativo', retido: 'Retido', disponivel: 'Disponível', reembolsado: 'Reembolsado', em_disputa: 'Em disputa', reembolso_solicitado: 'Reembolso solicitado', devolucao_em_transito: 'Devolução em trânsito', encerrado: 'Encerrado', concluido: 'Concluído' })[estado] || estado || 'Sem estado';
}

function classeEstado(estado) {
  if (['aprovado', 'entregue', 'pago', 'ativo'].includes(estado)) return 'approved';
  if (['recusado', 'suspenso', 'cancelado'].includes(estado)) return 'refused';
  return 'pending';
}

function alterarVisibilidade(id, mostrar) {
  const elemento = $(id);
  if (elemento) elemento.hidden = !mostrar;
}

function setTexto(id, valor) {
  const elemento = $(id);
  if (elemento) elemento.textContent = valor == null ? '' : String(valor);
}

function setValor(id, valor) {
  const elemento = $(id);
  if (elemento) elemento.value = valor == null ? '' : String(valor);
}

function mostrarImagem(idImagem, idFallback, url, fallback) {
  const imagem = $(idImagem);
  const texto = $(idFallback);
  const segura = urlSegura(url, '');
  if (!imagem || !texto) return;
  if (segura) {
    imagem.src = segura;
    imagem.style.display = 'block';
    texto.style.display = 'none';
  } else {
    imagem.removeAttribute('src');
    imagem.style.display = 'none';
    texto.textContent = fallback;
    texto.style.display = '';
  }
}

function guardarRascunho(dados) {
  try {
    const seguro = { nome: dados.nome || '', nomeLoja: dados.nomeLoja || '', telefone: dados.telefone || '', morada: dados.morada || '', categoria: dados.categoria || '', categoriaSubcategoria: dados.categoriaSubcategoria || '', descricao: dados.descricao || '', email: String(dados.email || '').trim().toLowerCase() };
    sessionStorage.setItem(RASCUNHO_CHAVE, JSON.stringify(seguro));
  } catch (_) {}
}

function obterRascunho() {
  try { return JSON.parse(sessionStorage.getItem(RASCUNHO_CHAVE) || 'null'); } catch (_) { return null; }
}

function limparRascunho() {
  try { sessionStorage.removeItem(RASCUNHO_CHAVE); } catch (_) {}
}

function mostrarCadastro() {
  // Não levar um erro de recuperação de palavra-passe para a candidatura.
  // Isto evita que uma mensagem antiga pareça falha do novo cadastro.
  limparMensagem();
  alterarVisibilidade('vendCadastro', true);
  alterarVisibilidade('vendAuth', false);
  alterarVisibilidade('vendDashboard', false);
  alterarVisibilidade('vendRecuperacao', false);
  prepararFormularioCandidatura();
}

function mostrarLogin() {
  // A mensagem útil, quando existir, é escrita logo após esta transição.
  limparMensagem();
  alterarVisibilidade('vendCadastro', false);
  alterarVisibilidade('vendAuth', true);
  alterarVisibilidade('vendDashboard', false);
  alterarVisibilidade('vendRecuperacao', false);
}

function mostrarRecuperacao() {
  alterarVisibilidade('vendCadastro', false);
  alterarVisibilidade('vendAuth', false);
  alterarVisibilidade('vendDashboard', false);
  alterarVisibilidade('vendRecuperacao', true);
}

function prepararCategoriasVendedor() {
  const candidatura = $('vendCategoria');
  const perfil = $('perfilCategoria');
  if (candidatura && !candidatura.dataset.taxonomia) {
    preencherCategoriaVendedor(candidatura, candidatura.value);
    candidatura.dataset.taxonomia = '1';
  }
  if (perfil && !perfil.dataset.taxonomia) {
    preencherCategoriaVendedor(perfil, perfil.value);
    perfil.dataset.taxonomia = '1';
  }
  preencherSubcategoria($('vendCategoriaSubcategoria'), candidatura?.value || '', $('vendCategoriaSubcategoria')?.value || '');
  preencherSubcategoria($('perfilCategoriaSubcategoria'), perfil?.value || '', $('perfilCategoriaSubcategoria')?.value || '');
  const produto = document.querySelector('#formProdutoVendedor select[name="categoria"]');
  if (produto && !produto.dataset.taxonomia) {
    preencherCategoriaProduto(produto, produto.value);
    produto.dataset.taxonomia = '1';
  }
  preencherSubcategoria($('vendProdutoSubcategoria'), produto?.value || '', $('vendProdutoSubcategoria')?.value || '');
}

function prepararFormularioCandidatura() {
  const user = auth.currentUser;
  const email = $('vendCadastroEmail');
  const senha = $('vendCadastroSenha');
  const senhaCampo = $('vendSenhaCampo');
  const nota = $('vendContaAtual');
  const trocar = $('btnTrocarConta');
  const rascunho = obterRascunho();
  const form = $('formVendedor');
  if (user?.email) {
    if (rascunho?.email && rascunho.email === String(user.email).toLowerCase()) {
      setValor('vendNome', rascunho.nome);
      setValor('vendLoja', rascunho.nomeLoja);
      setValor('vendTelefone', rascunho.telefone);
      setValor('vendMorada', rascunho.morada);
      setValor('vendCategoria', rascunho.categoria);
      preencherCategoriaVendedor($('vendCategoria'), rascunho.categoria || '');
      setValor('vendCategoriaSubcategoria', rascunho.categoriaSubcategoria || '');
      preencherSubcategoria($('vendCategoriaSubcategoria'), rascunho.categoria || '', rascunho.categoriaSubcategoria || '');
      setValor('vendDescricao', rascunho.descricao);
    }
    email.value = user.email;
    email.readOnly = true;
    email.required = false;
    senha.value = '';
    senha.required = false;
    senhaCampo.hidden = true;
    nota.textContent = `A candidatura será associada à conta autenticada: ${user.email}. Para usar outro e-mail, escolha “Usar outro e-mail”.`;
    nota.hidden = false;
    trocar.hidden = false;
  } else {
    email.readOnly = false;
    email.required = true;
    senha.required = true;
    senhaCampo.hidden = false;
    nota.hidden = true;
    trocar.hidden = true;
    if (!form.dataset.preenchido) form.reset();
  }
  form.dataset.preenchido = '1';
}

async function guardarTaxonomiaVendedor(subcategoria = '') {
  const valor = String(subcategoria || '').trim();
  if (!auth.currentUser?.id) return;
  try {
    await supabase.rpc('guardar_taxonomia_vendedor', { p_subcategoria: valor });
  } catch (_) {
    // Compatibilidade: se a migration de taxonomia ainda não foi publicada,
    // a categoria principal continua a funcionar normalmente.
  }
}

async function guardarSubcategoriaProduto(produtoId, subcategoria = '') {
  if (!produtoId) return;
  try {
    await supabase.rpc('guardar_subcategoria_produto_vendedor', { p_produto_id: String(produtoId), p_subcategoria: String(subcategoria || '').trim() });
  } catch (_) {
    // A subcategoria é opcional; falha da migration não impede guardar o produto.
  }
}

async function solicitarCandidatura(dados) {
  try {
    return await call('solicitarVendedor')({
      nome: dados.nome, nomeLoja: dados.nomeLoja, telefone: dados.telefone,
      morada: dados.morada || '', categoria: dados.categoria, descricao: dados.descricao || ''
    });
  } catch (erroEdge) {
    const { data, error } = await supabase.rpc('solicitar_candidatura_vendedor', {
      p_nome: dados.nome, p_nome_loja: dados.nomeLoja, p_telefone: dados.telefone,
      p_morada: dados.morada || '', p_categoria: dados.categoria, p_descricao: dados.descricao || ''
    });
    if (!error) return { data };
    throw new Error(`Não foi possível enviar a candidatura. A alternativa segura também falhou: ${erroTexto(error)}. Confirme que a migration 011 foi executada.`);
  }
}

async function guardarProduto(produto, produtoId) {
  try {
    return produtoId
      ? await call('atualizarProdutoVendedor')({ produtoId, produto })
      : await call('criarProdutoVendedor')(produto);
  } catch (erroEdge) {
    const { data, error } = await supabase.rpc('guardar_produto_vendedor', { p_produto: produto, p_produto_id: produtoId || null });
    if (!error) return { data };
    throw new Error(`Não foi possível guardar o produto. A alternativa segura também falhou: ${erroTexto(error)}. Confirme que a migration 011 foi executada.`);
  }
}

async function lerColecao(nome, filtros = []) {
  const referencia = collection(db, nome);
  const snapshot = await getDocs(filtros.length ? query(referencia, ...filtros) : referencia);
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function normalizarProdutoVendedor(row) {
  if (!row) return null;
  return {
    ...row,
    id: String(row.id || ''),
    vendedorId: row.vendedorId ?? row.vendedor_id ?? '',
    vendedorNome: row.vendedorNome ?? row.vendedor_nome ?? '',
    precoValor: row.precoValor ?? row.preco_valor,
    precoAntigo: row.precoAntigo ?? row.preco_antigo ?? '',
    freteGratis: row.freteGratis ?? row.frete_gratis ?? false,
    statusAprovacao: row.statusAprovacao ?? row.status_aprovacao ?? 'aguardando_aprovacao',
    vendedorAtivo: row.vendedorAtivo ?? row.vendedor_ativo ?? true,
    criadoEm: row.criadoEm ?? row.criado_em ?? null,
    atualizadoEm: row.atualizadoEm ?? row.atualizado_em ?? null,
    variacoes: Array.isArray(row.variacoes) ? row.variacoes : []
  };
}

async function carregarProdutosDoVendedor(vendedorId) {
  try {
    const { data, error } = await supabase
      .from('produtos')
      .select('*')
      .eq('vendedor_id', vendedorId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data || []).map(normalizarProdutoVendedor).filter(Boolean);
  } catch (erroConsultaDireta) {
    // A policy de leitura do próprio vendedor pode estar pendente numa base
    // que foi atualizada parcialmente. A Edge Function autentica o utilizador
    // e lê somente produtos cuja loja é dele, sem abrir a tabela ao browser.
    console.warn('[VORA 313] Consulta direta dos produtos do vendedor indisponível; a usar API segura.', erroConsultaDireta?.message || erroConsultaDireta);
    try {
      const resultado = await call('listarProdutosVendedor')();
      const dados = resultado?.data ?? resultado;
      return (Array.isArray(dados) ? dados : []).map(normalizarProdutoVendedor).filter(Boolean);
    } catch (erroApi) {
      throw new Error(`Não foi possível carregar os produtos da sua loja. ${erroTexto(erroApi)}`);
    }
  }
}

async function carregarDadosLoja() {
  const vendedorId = auth.currentUser?.id;
  if (!vendedorId) return;
  dashboardOperacional = { estado: 'loading', dados: null, erro: '' };
  secoesCarregadas.videos = false;
  secoesCarregadas.financas = false;
  secoesCarregadas.promocoes = false;
  const resultados = await Promise.allSettled([
    carregarProdutosDoVendedor(vendedorId),
    lerColecao('vendasVendedor', [where('uidVendedor', '==', vendedorId)]),
    call('obterDashboardVendedor')(),
    call('listarEnviosVendedor')(),
    (async () => {
      const { data, error } = await supabase.from('vendedor_reputacao').select('*').eq('vendedor_id', vendedorId).maybeSingle();
      if (error) throw error;
      return data;
    })()
  ]);
  const nomes = ['produtos', 'pedidos', 'dashboard', 'envios', 'reputacao'];
  const falhas = [];
  resultados.forEach((resultado, indice) => {
    if (resultado.status === 'fulfilled') {
      if (nomes[indice] === 'produtos') produtos = resultado.value;
      if (nomes[indice] === 'pedidos') pedidos = resultado.value;
      if (nomes[indice] === 'dashboard') dashboardOperacional = { estado: 'ready', dados: resultado.value?.data || resultado.value || null, erro: '' };
      if (nomes[indice] === 'envios') envios = resultado.value?.data || resultado.value || [];
      if (nomes[indice] === 'reputacao') reputacaoVendedor = resultado.value || null;
    } else if (nomes[indice] === 'dashboard') {
      dashboardOperacional = { estado: 'error', dados: null, erro: erroTexto(resultado.reason) };
    } else if (nomes[indice] === 'reputacao') {
      reputacaoVendedor = null;
      console.warn('Indicadores de reputação indisponíveis:', erroTexto(resultado.reason));
    } else falhas.push(nomes[indice]);
  });
  if (falhas.length) mensagem(`Alguns dados não puderam ser atualizados agora: ${falhas.join(', ')}. Atualize a página dentro de instantes.`, false);
}

async function carregarSecaoVendedor(nome) {
  const vendedorId = auth.currentUser?.id;
  if (!vendedorId) return;
  if (nome === 'videos' && !secoesCarregadas.videos) {
    const { data, error } = await supabase.from('videos_vendedores').select('id,titulo,descricao,video_url,produto_id,mime_type,tamanho_bytes,duracao_segundos,visualizacoes,curtidas,status,criado_em,atualizado_em,motivo_recusa,revisado_em,revisado_por_email').eq('vendedor_id', vendedorId).order('criado_em', { ascending: false }).limit(20);
    if (error) throw error;
    videos = Array.isArray(data) ? data : [];
    secoesCarregadas.videos = true;
  }
  if (nome === 'financas' && !secoesCarregadas.financas) {
    const [mov, lev] = await Promise.all([
      lerColecao('movimentosVendedores', [where('uidVendedor', '==', vendedorId)]),
      lerColecao('levantamentos', [where('uidVendedor', '==', vendedorId)])
    ]);
    movimentos = mov;
    levantamentos = lev;
    secoesCarregadas.financas = true;
  }
  if (nome === 'promocoes' && !secoesCarregadas.promocoes) {
    const [resultadoDestaques, resultadoAds] = await Promise.allSettled([
      lerColecao('destaquesSolicitados', [where('uidVendedor', '==', vendedorId)]),
      call('listarCampanhasAds')()
    ]);
    if (resultadoDestaques.status === 'fulfilled') destaques = resultadoDestaques.value;
    else throw resultadoDestaques.reason;
    if (resultadoAds.status === 'fulfilled') campanhasAds = resultadoAds.value?.data?.campanhas || resultadoAds.value?.campanhas || [];
    else {
      campanhasAds = [];
      console.warn('Campanhas CPC indisponíveis:', erroTexto(resultadoAds.reason));
    }
    secoesCarregadas.promocoes = true;
  }
}

async function carregarCentral() {
  const user = auth.currentUser;
  if (!user) return mostrarCadastro();
  const snapshot = await getDoc(doc(db, 'vendedores', user.id));
  if (!snapshot.exists()) {
    vendedor = null;
    mostrarCadastro();
    mensagem('A sua conta existe. Complete a candidatura para ela aparecer no painel do administrador.');
    return;
  }
  vendedor = { id: snapshot.id, ...snapshot.data() };
  alterarVisibilidade('vendCadastro', false);
  alterarVisibilidade('vendAuth', false);
  alterarVisibilidade('vendRecuperacao', false);
  alterarVisibilidade('vendDashboard', true);
  produtos = []; pedidos = []; envios = []; movimentos = []; levantamentos = []; destaques = []; videos = []; dashboardOperacional = { estado: 'loading', dados: null, erro: '' };
  await carregarDadosLoja();
  renderizarCentral();
  abrirView(viewAtual, true);
}

function renderizarCentral() {
  if (!vendedor) return;
  const ativo = lojaAtiva();
  const perfil = perfilPublico();
  const nomeLoja = vendedor.nomeLoja || vendedor.nome || 'A sua loja';
  const letras = iniciais(nomeLoja);
  setTexto('vendNomeTopo', nomeLoja);
  setTexto('vendNomeLateral', nomeLoja);
  setTexto('vendResponsavel', String(vendedor.nome || nomeLoja).split(' ')[0]);
  mostrarImagem('vendTopoLogo', 'vendTopoIniciais', perfil.logoUrl, letras);
  mostrarImagem('perfilLogoPreview', 'perfilLogoFallback', perfil.logoUrl, letras);
  const link = `loja.html?id=${encodeURIComponent(vendedor.id)}`;
  $('vendLinkLoja').href = link;
  $('vendLinkLoja2').href = link;
  $('vendLinkLoja').style.display = ativo ? '' : 'none';
  $('vendLinkLoja2').style.display = ativo ? '' : 'none';
  const aviso = $('vendAviso');
  aviso.textContent = ativo
    ? 'A loja está aprovada e ativa. Produtos novos ou editados ficam em aprovação antes de serem publicados.'
    : vendedor.status === 'recusado'
      ? `A candidatura foi recusada.${vendedor.motivoRecusa ? ` Motivo: ${vendedor.motivoRecusa}` : ' Atualize os dados e contacte a VORA 313 se precisar de orientação.'}`
      : vendedor.status === 'suspenso'
        ? 'A loja está suspensa. Contacte a VORA 313 para saber como reativar o acesso.'
        : 'A candidatura está pendente de aprovação. Pode completar a apresentação da loja enquanto aguarda.';
  preencherPerfil();
  renderizarResumo();
  renderizarProdutos();
  renderizarVideos();
  renderizarPedidos();
  renderizarEnvios();
  renderizarFinancas();
  renderizarPromocoes();
  renderizarEstatisticas();
  renderizarConfiguracoes();
  document.querySelectorAll('[data-requer-loja-ativa]').forEach((item) => { item.disabled = !ativo; });
}

function preencherPerfil() {
  prepararCategoriasVendedor();
  const perfil = perfilPublico();
  setValor('perfilNome', vendedor.nome);
  setValor('perfilNomeLoja', vendedor.nomeLoja);
  setValor('perfilTelefone', vendedor.telefone);
  setValor('perfilMorada', vendedor.morada);
  setValor('perfilCategoria', vendedor.categoria || 'Outros');
  preencherCategoriaVendedor($('perfilCategoria'), vendedor.categoria || 'Outros');
  preencherSubcategoria($('perfilCategoriaSubcategoria'), vendedor.categoria || 'Outros', perfil.categoriaSubcategoria || '');
  setValor('perfilDescricao', vendedor.descricao);
  setValor('perfilLogoUrl', perfil.logoUrl);
  setValor('perfilCapaUrl', perfil.capaUrl);
  setValor('perfilHorario', perfil.horario);
  setValor('perfilInstagram', perfil.instagram);
  setValor('perfilDestaque', perfil.destaque);
  setValor('perfilEstiloVitrine', perfil.estiloVitrine || 'padrao');
  setValor('perfilEditorialColecao', perfil.editorialColecao);
  setValor('perfilEditorialTitulo', perfil.editorialTitulo);
  setValor('perfilEditorialChamada', perfil.editorialChamada);
  preencherProdutosEditorial(perfil.editorialProdutoId);
  atualizarEditorEditorial();
  const recebimento = vendedor.dadosRecebimento || {};
  setValor('vendMetodoRecebimento', recebimento.metodo);
  setValor('vendTitular', recebimento.titular);
  setValor('vendReferencia', recebimento.referencia);
}

function instalarEditorEditorial() {
  const formulario = $('formPerfilVendedor');
  const acoes = formulario?.querySelector('.seller-actions');
  if (!formulario || !acoes || $('perfilEstiloVitrine')) return;
  const bloco = document.createElement('section');
  bloco.className = 'seller-editorial-config seller-span-2';
  bloco.innerHTML = `
    <div class="seller-editorial-head"><div><span class="seller-eyebrow">Nova apresentação</span><h2>Vitrine da loja</h2><p>A cor da categoria é aplicada automaticamente à sua loja pública, com contraste protegido. Escolha o catálogo padrão ou uma apresentação editorial; apenas produtos já publicados podem ser destacados.</p></div><span class="seller-editorial-mark" aria-hidden="true">✦</span></div>
    <label><span>Estilo da loja</span><select id="perfilEstiloVitrine" name="estiloVitrine"><option value="padrao">Catálogo VORA — cor da categoria automática</option><option value="tema_categoria">Tema da categoria — catálogo com mais destaque</option><option value="editorial_moda">Editorial — Moda e roupa</option><option value="editorial_beleza">Editorial — Beleza e cosméticos</option><option value="editorial_livros">Editorial — Livros e cultura</option></select></label>
    <p id="temaCategoriaInfo" class="seller-tema-info" hidden></p>
    <div id="camposEditorial" class="seller-editorial-fields" hidden>
      <p class="seller-editorial-tip">Use na capa uma imagem vertical (proporção 4:5) para mostrar melhor vestidos, looks ou produtos. A imagem de capa da loja será usada aqui.</p>
      <label><span>Nome da edição / coleção</span><input id="perfilEditorialColecao" name="editorialColecao" maxlength="80" placeholder="Ex.: Coleção Primavera 2026"></label>
      <label><span>Primeiro produto da coleção</span><select id="perfilEditorialProdutoId" name="editorialProdutoId"><option value="">Selecionar produto publicado</option></select></label>
      <label class="seller-editorial-span"><span>Título da capa</span><input id="perfilEditorialTitulo" name="editorialTitulo" maxlength="120" placeholder="Ex.: Vestidos para ser vista por inteiro"></label>
      <label class="seller-editorial-span"><span>Texto da capa</span><textarea id="perfilEditorialChamada" name="editorialChamada" maxlength="320" placeholder="Explique em poucas palavras a coleção ou a rotina de produtos."></textarea></label>
    </div>`;
  acoes.before(bloco);
}

function atualizarEditorEditorial() {
  const estilo = $('perfilEstiloVitrine')?.value || 'padrao';
  const campos = $('camposEditorial');
  if (campos) campos.hidden = !estilo.startsWith('editorial_');
  const informacao = $('temaCategoriaInfo');
  if (!informacao) return;
  const categoria = $('perfilCategoria')?.value || vendedor?.categoria || 'a sua categoria';
  const descricoes = {
    Eletrónicos: 'Eletrónicos: azul técnico e superfícies claras, com contraste protegido.',
    Moda: 'Moda: vinho, rosa suave e tons creme, com aparência editorial.',
    Beleza: 'Beleza: rosa e lilás, com aparência leve e elegante.',
    Casa: 'Casa: verde oliva, areia e tons acolhedores.',
    Automotivo: 'Automotivo: grafite e coral, com aparência de showroom.',
    Games: 'Games: índigo e lavanda, com contraste energético.',
    'Ferramentas & Construção': 'Ferramentas: cobre e areia, com leitura clara para uma montra de oficina.',
    'Saúde & Bem-estar': 'Saúde: verde-petróleo e menta, com leitura leve e confiável.',
    'Jardim & Exterior': 'Jardim: verde folha e sálvia, com contraste protegido.'
  };
  informacao.hidden = false;
  informacao.textContent = descricoes[categoria] || `Será aplicado um tema seguro de acordo com a categoria “${categoria}”.`;
}

function preencherProdutosEditorial(idSelecionado = '') {
  const seletor = $('perfilEditorialProdutoId');
  if (!seletor) return;
  const publicados = produtos.filter((produto) => estadoProduto(produto) === 'aprovado');
  seletor.replaceChildren();
  const inicial = document.createElement('option');
  inicial.value = '';
  inicial.textContent = publicados.length ? 'Selecionar produto publicado' : 'Publique um produto para o destacar';
  seletor.append(inicial);
  publicados.forEach((produto) => {
    const opcao = document.createElement('option');
    opcao.value = String(produto.id || '');
    opcao.textContent = String(produto.nome || 'Produto');
    seletor.append(opcao);
  });
  const permitido = publicados.some((produto) => String(produto.id || '') === String(idSelecionado || ''));
  seletor.value = permitido ? String(idSelecionado) : '';
  seletor.disabled = !publicados.length;
}

function valorPedido(pedido) {
  return valorPedidoVendedor(pedido);
}

function exportarRelatorioEstatisticas() {
  const relatorio = gerarCsvPedidosVendedor(pedidos);
  const url = URL.createObjectURL(new Blob([relatorio.conteudo], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = relatorio.nomeFicheiro;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  mensagem(relatorio.quantidade ? `Relatório exportado com ${relatorio.quantidade} pedido(s) pago(s).` : 'Relatório exportado. Ainda não há pedidos pagos.', true);
}

function renderizarResumo() {
  const kpis = dashboardOperacional.dados?.kpis || {};
  const grade = document.querySelector('#viewResumo .seller-kpi-grid');
  grade?.classList.add('seller-kpi-grid-dashboard');
  if (dashboardOperacional.estado === 'loading') {
    if (grade) grade.innerHTML = '<article class="is-loading"><span>Vendas</span><strong>…</strong><small>A carregar dados reais</small></article>'.repeat(8);
  } else if (dashboardOperacional.estado === 'error') {
    if (grade) grade.innerHTML = '<article class="seller-dashboard-state seller-dashboard-error"><strong>Não foi possível carregar o resumo operacional.</strong><small>Os dados detalhados continuam disponíveis nas áreas abaixo. Tente atualizar a página.</small></article>';
  } else if (grade) {
    grade.innerHTML = `<article><span>Vendas</span><strong>${escapeHTML(Number(kpis.vendas || 0).toLocaleString('pt-AO'))}</strong><small>Pedidos com pagamento confirmado</small></article><article><span>Receita</span><strong>${escapeHTML(moeda(kpis.receita))}</strong><small>Valor líquido do vendedor</small></article><article><span>Pedidos pendentes</span><strong>${escapeHTML(Number(kpis.pedidosPendentes || 0).toLocaleString('pt-AO'))}</strong><small>Pago, preparação ou envio</small></article><article><span>Produtos ativos</span><strong>${escapeHTML(Number(kpis.produtosAtivos || 0).toLocaleString('pt-AO'))}</strong><small>Publicados na loja</small></article><article><span>Produtos ocultos</span><strong>${escapeHTML(Number(kpis.produtosOcultos || 0).toLocaleString('pt-AO'))}</strong><small>Aprovados, mas fora da vitrine</small></article><article><span>Sem estoque</span><strong>${escapeHTML(Number(kpis.produtosSemEstoque || 0).toLocaleString('pt-AO'))}</strong><small>Produtos ativos com estoque 0</small></article><article><span>Avaliações</span><strong>${kpis.avaliacoesTotal ? `${Number(kpis.avaliacaoMedia || 0).toLocaleString('pt-AO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ★` : '—'}</strong><small>${kpis.avaliacoesTotal ? `${Number(kpis.avaliacoesTotal).toLocaleString('pt-AO')} avaliações verificadas` : 'Ainda sem avaliações verificadas'}</small></article><article><span>Visualizações</span><strong>${escapeHTML(Number(kpis.visualizacoesProdutos || 0).toLocaleString('pt-AO'))}</strong><small>Tracking real de produtos</small></article>`;
  }
  renderizarPainelOperacional();
  renderizarReputacaoVendedor();
  const fonte = $('dashboardFonteDados');
  if (fonte) {
    fonte.className = `seller-dashboard-source ${dashboardOperacional.estado === 'error' ? 'is-error' : dashboardOperacional.estado === 'loading' ? 'is-loading' : ''}`;
    fonte.textContent = dashboardOperacional.estado === 'ready'
      ? `Dados reais do Supabase · atualizado em ${dataHora(dashboardOperacional.dados?.geradoEm)}`
      : dashboardOperacional.estado === 'error'
        ? `Não foi possível atualizar o resumo operacional agora. ${dashboardOperacional.erro || ''}`
        : 'Dados do Supabase · a carregar métricas reais…';
  }
  const lojaLink = `loja.html?id=${encodeURIComponent(vendedor.id)}`;
  const linkAvaliacoes = `${lojaLink}#avaliacoesLoja`;
  if ($('btnVerAvaliacoes')) $('btnVerAvaliacoes').href = linkAvaliacoes;
  if ($('btnAtalhoAvaliacoes')) $('btnAtalhoAvaliacoes').href = linkAvaliacoes;
  if ($('btnAtalhoLoja')) $('btnAtalhoLoja').href = lojaLink;
  setTexto('navProdutosCount', produtos.length);
  setTexto('navPedidosCount', pedidos.length);
  const logo = urlSegura(perfilPublico().logoUrl, '');
  const status = String(vendedor.status || 'pendente');
  $('resumoLoja').innerHTML = `<div class="seller-logo-summary">${logo ? `<img src="${escapeHTML(logo)}" alt="">` : escapeHTML(iniciais(vendedor.nomeLoja))}</div><div><strong>${escapeHTML(vendedor.nomeLoja || 'A sua loja')}</strong><p>${escapeHTML(vendedor.categoria || 'Categoria não definida')} · ${escapeHTML(vendedor.morada || 'Localização não informada')}</p><span class="seller-status ${classeEstado(status)}">${escapeHTML(nomeEstado(status))}</span></div>`;
  const recentes = [...pedidos].sort((a, b) => dataValor(b.criadoEm || b.criado_em) - dataValor(a.criadoEm || a.criado_em)).slice(0, 4);
  $('resumoPedidos').innerHTML = recentes.length ? recentes.map((pedido) => linhaPedido(pedido)).join('') : vazio('Ainda não há pedidos registados para esta loja.');
}

function renderizarPainelOperacional() {
  const d = dashboardOperacional.dados || {};
  const alertas = Array.isArray(d.alertas) ? d.alertas : [];
  const vendidos = Array.isArray(d.produtosMaisVendidos) ? d.produtosMaisVendidos : [];
  const vistos = Array.isArray(d.produtosMaisVistos) ? d.produtosMaisVistos : [];
  const avaliacoes = Array.isArray(d.avaliacoesRecentes) ? d.avaliacoesRecentes : [];
  const alertasBox = $('dashboardAlertas');
  const vendidosBox = $('dashboardMaisVendidos');
  const vistosBox = $('dashboardMaisVistos');
  const avaliacoesBox = $('dashboardAvaliacoes');
  if (!alertasBox || !vendidosBox || !vistosBox || !avaliacoesBox) return;
  alertasBox.innerHTML = alertas.length ? alertas.map((item) => `<button type="button" class="seller-alert seller-alert-${escapeHTML(item.nivel || 'informacao')}" data-go="${escapeHTML(item.acao || 'produtos')}"><span>${escapeHTML(item.nivel === 'urgente' ? '⚠️' : item.nivel === 'atencao' ? '🔔' : 'ℹ️')}</span><div><strong>${escapeHTML(item.titulo || 'Alerta')}</strong><small>${escapeHTML(item.descricao || '')}${Number(item.quantidade || 0) ? ` · ${Number(item.quantidade).toLocaleString('pt-AO')}` : ''}</small></div></button>`).join('') : vazio('Nenhum alerta operacional no momento.');
  vendidosBox.innerHTML = vendidos.length ? vendidos.map((item, i) => `<div class="seller-ranking-row"><b>${i + 1}</b><div><strong>${escapeHTML(item.nome || 'Produto')}</strong><small>${Number(item.quantidadeVendida || 0).toLocaleString('pt-AO')} unidade${Number(item.quantidadeVendida || 0) === 1 ? '' : 's'}</small></div><span>${escapeHTML(moeda(item.receita))}</span></div>`).join('') : vazio('Ainda não há vendas pagas suficientes para formar este ranking.');
  vistosBox.innerHTML = vistos.length ? vistos.map((item, i) => `<div class="seller-ranking-row"><b>${i + 1}</b><div><strong>${escapeHTML(item.nome || 'Produto')}</strong><small>${Number(item.visualizacoes || 0).toLocaleString('pt-AO')} visualização${Number(item.visualizacoes || 0) === 1 ? '' : 'ões'} únicas</small></div><span>👁️</span></div>`).join('') : vazio('Não há visualizações registadas pelo tracking de produtos.');
  avaliacoesBox.innerHTML = avaliacoes.length ? avaliacoes.map((item) => `<article class="seller-review-mini"><strong>${'★'.repeat(Number(item.nota || 0))}${'☆'.repeat(Math.max(0, 5 - Number(item.nota || 0)))}</strong><p>${escapeHTML(item.comentario || 'Cliente deixou apenas a nota.')}</p><small>${escapeHTML(dataHora(item.data))}</small></article>`).join('') : vazio('Ainda não existem avaliações verificadas da loja.');
}

function renderizarReputacaoVendedor() {
  const box = $('dashboardReputacao');
  if (!box) return;
  const r = reputacaoVendedor;
  if (!r) {
    box.innerHTML = vazio('Os indicadores de reputação estarão disponíveis após a aplicação da migration de reputação.');
    return;
  }
  const vendas = Number(r.total_vendas || 0);
  const avaliacoes = Number(r.total_avaliacoes || 0);
  const expedicoes = Number(r.envios_avaliados || 0);
  const pontuacao = Number(r.pontuacao);
  const selo = r.selo ? `<span class="seller-reputation-seal">${escapeHTML(r.selo)}</span>` : '';
  const avaliacao = avaliacoes ? `${Number(r.media_avaliacoes || 0).toLocaleString('pt-AO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ★ · ${avaliacoes} avaliação(ões)` : 'Sem avaliações verificadas';
  const indicadores = `<div class="seller-reputation-metrics"><span>Vendas <b>${vendas}</b></span><span>Reclamações <b>${escapeHTML(percentagemReputacao(r.taxa_reclamacao))}</b></span><span>Cancelamentos <b>${escapeHTML(percentagemReputacao(r.taxa_cancelamento))}</b></span><span>Atraso na expedição <b>${escapeHTML(percentagemReputacao(r.taxa_atraso_manuseio))}</b></span><span>Expedições avaliadas <b>${expedicoes}</b></span></div>`;
  if (r.em_avaliacao === true || !Number.isFinite(pontuacao)) {
    box.innerHTML = `<div class="seller-reputation-head"><strong>Em avaliação</strong><span>${escapeHTML(avaliacao)}</span></div>${indicadores}<p class="seller-reputation-tip">Para publicar uma faixa de desempenho são necessárias 5 vendas, 3 avaliações verificadas e 3 expedições medidas. ${escapeHTML(r.sugestao || '')}</p><small>Tempo médio de resposta: ainda não medido. Os contactos da loja ainda acontecem pelo WhatsApp.</small>`;
    return;
  }
  box.innerHTML = `<div class="seller-reputation-head seller-reputation-${escapeHTML(r.cor || 'cinza')}"><strong>${pontuacao.toFixed(0)}/100 ${selo}</strong><span>${escapeHTML(avaliacao)}</span></div>${indicadores}<p class="seller-reputation-tip">${escapeHTML(r.sugestao || 'Mantenha os bons indicadores.')}</p><small>Tempo médio de resposta: ainda não medido. Os contactos da loja ainda acontecem pelo WhatsApp.</small>`;
}

function percentagemReputacao(valor) {
  const taxa = Number(valor || 0);
  return Number.isFinite(taxa) ? `${Math.round(taxa * 100)}%` : '—';
}

function vazio(texto) { return `<div class="seller-empty">${escapeHTML(texto)}</div>`; }

function proximoEstadoVendedor(status) {
  return ({ pago: 'em_preparacao', em_preparacao: 'enviado', enviado: 'entregue' })[status] || '';
}

function textoAcaoEstadoVendedor(status) {
  return ({ pago: '📦 Preparar pedido', em_preparacao: '🚚 Marcar como enviado', enviado: '🏠 Confirmar entrega' })[status] || '';
}

function linhaPedido(pedido) {
  const status = String(pedido.status || 'aguardando_pagamento');
  const codigo = pedido.codigoRastreio || pedido.codigo_rastreio || '';
  const temExpedicao = envios.some((envio) => String(envio.pedido?.codigoRastreio || '') === String(codigo));
  const proximo = temExpedicao ? '' : proximoEstadoVendedor(status);
  const acao = proximo
    ? `<button class="seller-btn seller-btn-quiet seller-pedido-acao" type="button" data-avancar-pedido="${escapeHTML(pedido.codigoRastreio || pedido.codigo_rastreio || '')}" data-avancar-status="${proximo}">${textoAcaoEstadoVendedor(status)}</button>`
    : '';
  return `<div class="seller-row seller-pedido-row"><div><strong>${escapeHTML(pedido.codigoRastreio || pedido.codigo_rastreio || pedido.id || 'Pedido')}</strong><small>${escapeHTML(pedido.produtosResumo || pedido.produtos_resumo || 'Produtos da loja')} · ${escapeHTML(dataHora(pedido.criadoEm || pedido.criado_em))}</small></div><div class="seller-pedido-meta"><span class="seller-chip ${classeEstado(status)}">${escapeHTML(nomeEstado(status))}</span><b>${escapeHTML(moeda(valorPedido(pedido)))}</b>${acao}</div></div>`;
}

async function atualizarPedidoVendedor(codigoRastreio, status) {
  if (!codigoRastreio || !status) return;
  const mensagens = { em_preparacao: 'Colocar o pedido em preparação?', enviado: 'Marcar o pedido como enviado?', entregue: 'Confirmar que o pedido foi entregue?' };
  if (!window.confirm(mensagens[status] || 'Atualizar o estado deste pedido?')) return;
  try {
    await call('atualizarEstadoPedidoVendedor')({ codigoRastreio, status });
    mensagem(`Pedido ${codigoRastreio} atualizado para ${nomeEstado(status)}.`);
    await carregarDadosLoja();
    renderizarCentral();
    abrirView('pedidos', true);
  } catch (erro) {
    mensagem(erroTexto(erro), false);
  }
}

function renderizarProdutos() {
  const busca = String($('filtroProdutosVendedor')?.value || '').trim().toLowerCase();
  const filtro = $('filtroEstadoProduto')?.value || 'todos';
  const lista = [...produtos].filter((produto) => {
    const estado = estadoProduto(produto);
    const texto = `${produto.nome || ''} ${produto.marca || ''} ${produto.categoria || ''}`.toLowerCase();
    return (filtro === 'todos' || estado === filtro) && (!busca || texto.includes(busca));
  }).sort((a, b) => dataValor(b.atualizadoEm || b.atualizado_em || b.criadoEm || b.criado_em) - dataValor(a.atualizadoEm || a.atualizado_em || a.criadoEm || a.criado_em));
  const box = $('vendProdutos');
  if (!lista.length) { box.innerHTML = vazio(produtos.length ? 'Nenhum produto corresponde ao filtro.' : 'Ainda não há produtos. Adicione o primeiro produto quando a loja for aprovada.'); return; }
  box.innerHTML = lista.map((produto) => {
    const imagem = imagemProdutoSegura(Array.isArray(produto.imagens) ? produto.imagens[0] : '', '');
    const estado = estadoProduto(produto);
    const motivo = produto.motivoRecusa || produto.motivo_recusa;
    const podeAlternar = ['aprovado', 'desativado'].includes(estado);
    const variacoes = Array.isArray(produto.variacoes) ? produto.variacoes.filter((grupo) => grupo?.nome).map((grupo) => grupo.nome).join(', ') : '';
    return `<article class="seller-product-row"><div class="seller-product-thumb">${imagem ? `<img src="${escapeHTML(imagem)}" alt="">` : '📦'}</div><div><h3>${escapeHTML(produto.nome || 'Produto sem nome')}</h3><p>${escapeHTML(produto.categoria || 'Sem categoria')}${produto.subcategoria ? ` · ${escapeHTML(nomeSubcategoria(produto.subcategoria))}` : ''} · ${escapeHTML(moeda(extrairValorNumerico(produto.preco || 0)))} · estoque ${escapeHTML(produto.estoque ?? 0)}</p><div class="seller-product-meta"><span class="seller-chip ${classeEstado(estado)}">${escapeHTML(nomeEstado(estado))}</span>${variacoes ? `<span class="seller-chip">Opções: ${escapeHTML(variacoes)}</span>` : ''}${produto.freteGratis ? '<span class="seller-chip">Frete grátis</span>' : ''}</div></div><div class="seller-product-actions"><a href="detalhe.html?id=${encodeURIComponent(produto.id)}" target="_blank" rel="noopener">Ver</a><button type="button" data-editar-produto="${escapeHTML(produto.id)}">Editar</button>${estado === 'aprovado' ? `<button type="button" data-destacar-produto="${escapeHTML(produto.id)}">Destacar</button>` : ''}${podeAlternar ? `<button type="button" data-alternar-produto="${escapeHTML(produto.id)}" data-produto-ativo="${estado === 'desativado' ? 'true' : 'false'}">${estado === 'desativado' ? 'Ativar' : 'Desativar'}</button>` : ''}</div>${estado === 'recusado' && motivo ? `<p class="seller-product-reason"><strong>Motivo da recusa:</strong> ${escapeHTML(motivo)}</p>` : ''}</article>`;
  }).join('');
}

function preencherProdutosVideo(produtoSelecionado = '') {
  const seletor = $('vendVideoProduto');
  if (!seletor) return;
  const publicados = produtos
    .filter((produto) => estadoProduto(produto) === 'aprovado' && produto.ativo !== false)
    .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-AO'));
  seletor.innerHTML = '<option value="">Sem produto específico</option>' + publicados
    .map((produto) => `<option value="${escapeHTML(produto.id)}">${escapeHTML(produto.nome || 'Produto')}</option>`)
    .join('');
  if (produtoSelecionado && publicados.some((produto) => String(produto.id) === String(produtoSelecionado))) seletor.value = produtoSelecionado;
}

function limparPreviewVideo() {
  const preview = $('vendVideoPreview');
  if (preview) {
    preview.pause();
    preview.removeAttribute('src');
    preview.load();
  }
  if (videoPreviewUrl) {
    URL.revokeObjectURL(videoPreviewUrl);
    videoPreviewUrl = '';
  }
  const wrap = $('vendVideoPreviewWrap');
  if (wrap) wrap.hidden = true;
  setTexto('vendVideoMeta', 'Pré-visualização');
}

function configurarPreviewVideo() {
  const input = $('vendVideoUpload');
  const preview = $('vendVideoPreview');
  if (!input || !preview) return;
  input.addEventListener('change', () => {
    limparPreviewVideo();
    const arquivo = input.files?.[0];
    if (!arquivo) return;
    if (!['video/mp4', 'video/webm'].includes(arquivo.type)) {
      input.value = '';
      return mensagem('Escolha um vídeo MP4 ou WEBM.', false);
    }
    if (arquivo.size > 100 * 1024 * 1024) {
      input.value = '';
      return mensagem('O vídeo deve ter no máximo 100 MB.', false);
    }
    videoPreviewUrl = URL.createObjectURL(arquivo);
    preview.src = videoPreviewUrl;
    preview.onloadedmetadata = () => {
      const duracao = Number(preview.duration);
      if (!Number.isFinite(duracao) || duracao <= 0 || duracao > 60) {
        limparPreviewVideo();
        input.value = '';
        mensagem('O vídeo deve ter entre 1 e 60 segundos.', false);
        return;
      }
      const minutos = Math.floor(duracao / 60);
      const segundos = Math.round(duracao % 60).toString().padStart(2, '0');
      setTexto('vendVideoMeta', `Duração: ${minutos}:${segundos} · ${(arquivo.size / 1024 / 1024).toFixed(1)} MB`);
      $('vendVideoPreviewWrap').hidden = false;
    };
    preview.onerror = () => {
      limparPreviewVideo();
      input.value = '';
      mensagem('Não foi possível ler este vídeo. Tente outro ficheiro MP4 ou WEBM.', false);
    };
  });
}

function abrirEditorVideo() {
  if (!lojaAtiva()) return mensagem('A loja precisa estar aprovada para publicar vídeos.', false);
  const editor = $('videoEditor');
  const form = $('formVideoVendedor');
  if (!editor || !form) return;
  form.reset();
  limparPreviewVideo();
  preencherProdutosVideo();
  editor.hidden = false;
  $('vendVideoUpload')?.focus();
}

function fecharEditorVideo() {
  const editor = $('videoEditor');
  const form = $('formVideoVendedor');
  limparPreviewVideo();
  if (form) form.reset();
  if (editor) editor.hidden = true;
}

function renderizarVideos() {
  const lista = $('vendVideos');
  const contador = $('navVideosCount');
  const kpi = $('kpiVideos');
  const total = Array.isArray(videos) ? videos.length : 0;
  const emUso = videos.filter((video) => ['pendente', 'publicado', 'oculto'].includes(String(video?.status || 'publicado'))).length;
  if (contador) contador.textContent = String(total);
  if (kpi) kpi.textContent = String(emUso);
  setTexto('kpiVideosAjuda', `${emUso} de 7 em revisão ou publicados`);
  preencherProdutosVideo();
  if (!lista) return;
  if (!total) {
    lista.innerHTML = '<div class="seller-empty"><strong>🎥 Ainda não enviou vídeos.</strong><span>Envie um vídeo curto; a equipa administrativa irá analisá-lo antes de ele aparecer aos clientes.</span></div>';
    return;
  }
  lista.replaceChildren(...videos.map((video) => {
    const artigo = document.createElement('article');
    artigo.className = 'seller-video-card';
    const media = document.createElement('div');
    media.className = 'seller-video-media';
    const player = document.createElement('video');
    player.controls = true;
    player.playsInline = true;
    player.preload = 'metadata';
    const seguro = urlSegura(video.video_url || video.videoUrl, '');
    if (seguro) player.src = seguro;
    player.setAttribute('aria-label', String(video.titulo || 'Vídeo da loja'));
    media.append(player);
    const corpo = document.createElement('div');
    corpo.className = 'seller-video-card-body';
    const titulo = document.createElement('h3');
    titulo.textContent = String(video.titulo || 'Vídeo');
    const produto = produtos.find((item) => String(item.id) === String(video.produto_id || video.produtoId || ''));
    const meta = document.createElement('p');
    meta.textContent = produto ? `🛒 ${produto.nome}` : '🎥 Vídeo da loja';
    const estado = String(video.status || 'publicado');
    const estadoTexto = ({ pendente: 'Em revisão', publicado: 'Publicado', recusado: 'Recusado', oculto: 'Oculto' })[estado] || estado;
    const badge = document.createElement('span');
    badge.className = `seller-chip ${estado === 'publicado' ? 'approved' : estado === 'recusado' ? 'refused' : 'pending'}`;
    badge.textContent = estadoTexto;
    const data = document.createElement('small');
    data.textContent = dataHora(video.criado_em || video.criadoEm);
    const excluir = document.createElement('button');
    excluir.type = 'button';
    excluir.className = 'seller-btn seller-btn-text seller-video-delete';
    excluir.dataset.eliminarVideo = String(video.id);
    excluir.textContent = 'Eliminar';
    corpo.append(titulo, meta, badge, data);
    const motivo = String(video.motivo_recusa || video.motivoRecusa || '').trim();
    if (estado === 'recusado' && motivo) {
      const motivoElemento = document.createElement('small');
      motivoElemento.className = 'seller-video-reason';
      motivoElemento.textContent = `Motivo: ${motivo}`;
      corpo.append(motivoElemento);
    }
    corpo.append(excluir);
    artigo.append(media, corpo);
    return artigo;
  }));
}

async function publicarVideo(evento) {
  evento.preventDefault();
  if (!lojaAtiva()) return mensagem('A loja precisa estar aprovada para publicar vídeos.', false);
  const form = evento.currentTarget;
  const dados = Object.fromEntries(new FormData(form));
  const arquivo = $('vendVideoUpload')?.files?.[0];
  if (!arquivo) return mensagem('Selecione um vídeo.', false);
  if (!['video/mp4', 'video/webm'].includes(arquivo.type)) return mensagem('Use um vídeo MP4 ou WEBM.', false);
  if (arquivo.size > 100 * 1024 * 1024) return mensagem('O vídeo deve ter no máximo 100 MB.', false);
  const emUso = videos.filter((video) => ['pendente', 'publicado', 'oculto'].includes(String(video?.status || 'publicado'))).length;
  if (emUso >= 7) return mensagem('A sua loja já atingiu o limite de 7 vídeos em revisão ou publicados. Elimine um vídeo antes de enviar outro.', false);
  const preview = $('vendVideoPreview');
  const duracao = Number(preview?.duration);
  if (!Number.isFinite(duracao) || duracao < 1 || duracao > 60) return mensagem('O vídeo deve ter entre 1 e 60 segundos. Aguarde a pré-visualização carregar.', false);
  try {
    const botao = form.querySelector('button[type="submit"]');
    if (botao) { botao.disabled = true; botao.textContent = 'A enviar vídeo…'; }
    const { data: autorizacao } = await call('criarUploadAssinado')({ tipo: 'video', mimeType: arquivo.type, tamanho: arquivo.size });
    const destino = ref(storage, autorizacao.caminho);
    await uploadToSignedUrl(destino, autorizacao.token, arquivo, { contentType: arquivo.type });
    await call('criarVideoVendedor')({
      titulo: dados.titulo,
      descricao: dados.descricao || '',
      produtoId: dados.produtoId || '',
      caminho: autorizacao.caminho,
      mimeType: arquivo.type,
      tamanho: arquivo.size,
      duracaoSegundos: Math.round(duracao)
    });
    fecharEditorVideo();
    mensagem('Vídeo enviado para revisão. Ele só aparecerá na loja pública depois da aprovação administrativa.');
    await carregarCentral();
  } catch (erro) {
    mensagem(erroTexto(erro), false);
  } finally {
    const botao = form.querySelector('button[type="submit"]');
    if (botao) { botao.disabled = false; botao.textContent = 'Enviar para revisão'; }
  }
}

async function eliminarVideo(videoId) {
  if (!videoId) return;
  if (!window.confirm('Eliminar este vídeo da sua loja?')) return;
  try {
    await call('eliminarVideoVendedor')({ videoId });
    mensagem('Vídeo eliminado.');
    await carregarCentral();
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

function renderizarPedidos() {
  const estadoFiltro = $('filtroPedidosStatus')?.value || 'todos';
  const dias = Number($('filtroPedidosPeriodo')?.value || 0);
  const limite = dias ? Date.now() - dias * 86400000 : 0;
  const lista = [...pedidos].filter((pedido) => (estadoFiltro === 'todos' || pedido.status === estadoFiltro) && (!limite || dataValor(pedido.criadoEm || pedido.criado_em) >= limite)).sort((a, b) => dataValor(b.criadoEm || b.criado_em) - dataValor(a.criadoEm || a.criado_em));
  $('vendPedidos').innerHTML = lista.length ? lista.map(linhaPedido).join('') : vazio('Não há pedidos para os filtros selecionados.');
}

function nomeModalidadeEnvio(modalidade) {
  return ({ full: 'Full · simulação', flex: 'Flex · simulação', padrao: 'Envio Padrão' })[String(modalidade || 'padrao')] || 'Envio Padrão';
}

function renderizarEnvios() {
  const lista = $('vendEnvios');
  if (!lista) return;
  if (!envios.length) {
    lista.innerHTML = vazio('Ainda não há expedições. Uma expedição é criada automaticamente após a confirmação do pagamento.');
    return;
  }
  lista.innerHTML = [...envios].map((envio) => {
    const pedido = envio.pedido || {};
    const estado = String(envio.estado || 'pago');
    const proximo = estado === 'pago' ? 'preparacao' : estado === 'preparacao' ? 'enviado' : '';
    const eventos = Array.isArray(envio.eventos) ? envio.eventos.slice(0, 3) : [];
    const resumoEventos = eventos.map((evento) => `${nomeEstado(evento.estado)} · ${dataHora(evento.criadoEm)}`).join(' | ');
    const modalidesPossiveis = estado === 'pago' ? `<div class="seller-shipment-modes"><span>Modalidade:</span>${envio.modalidade !== 'padrao' ? `<button class="seller-btn seller-btn-text" type="button" data-mudar-modalidade-envio="${escapeHTML(envio.id)}" data-envio-modalidade="padrao">Usar Padrão</button>` : ''}${String(envio.provincia || envio.pedido?.provincia || '') === 'Luanda' && envio.modalidade !== 'flex' ? `<button class="seller-btn seller-btn-text" type="button" data-mudar-modalidade-envio="${escapeHTML(envio.id)}" data-envio-modalidade="flex">Usar Flex</button>` : ''}</div>` : '';
    const acoes = [
      modalidesPossiveis,
      proximo ? `<button class="seller-btn seller-btn-quiet" type="button" data-atualizar-envio="${escapeHTML(envio.id)}" data-envio-estado="${proximo}">${proximo === 'preparacao' ? '📦 Preparar' : '🚚 Marcar enviado'}</button>` : '',
      `<button class="seller-btn seller-btn-text" type="button" data-etiqueta-envio="${escapeHTML(envio.id)}">Imprimir etiqueta de demonstração</button>`
    ].filter(Boolean).join('');
    return `<article class="seller-shipment-card"><div class="seller-shipment-main"><div><strong>${escapeHTML(envio.codigoRastreio || 'Expedição')}</strong><small>${escapeHTML(pedido.nomeCliente || 'Comprador')} · ${escapeHTML([pedido.municipio || pedido.bairro, pedido.provincia].filter(Boolean).join(', ') || 'Destino registado no pedido')}</small><small>${escapeHTML(nomeModalidadeEnvio(envio.modalidade))} · ${escapeHTML(Number(envio.pesoCobravelKg || 0).toLocaleString('pt-AO', { maximumFractionDigits: 3 }))} kg · ${escapeHTML(dataHora(envio.criadoEm))}</small>${resumoEventos ? `<small>${escapeHTML(resumoEventos)}</small>` : ''}</div><div class="seller-shipment-meta"><span class="seller-chip ${estado === 'entregue' ? 'approved' : estado === 'devolvido' ? 'refused' : 'pending'}">${escapeHTML(nomeEstado(estado))}</span><b>${escapeHTML(moeda(envio.valorFreteAoa || 0))}</b>${acoes}</div></div><a class="seller-shipment-track" href="rastreio.html?codigo=${encodeURIComponent(envio.codigoRastreio || '')}" target="_blank" rel="noopener noreferrer">Abrir rastreio público ↗</a></article>`;
  }).join('');
}

async function atualizarExpedicao(envioId, estado) {
  const acao = estado === 'preparacao' ? 'Colocar esta expedição em preparação?' : 'Marcar esta expedição como enviada?';
  if (!window.confirm(acao)) return;
  try {
    await call('atualizarEnvioVendedor')({ envioId, estado });
    mensagem(`Expedição atualizada: ${nomeEstado(estado)}.`);
    await carregarDadosLoja();
    renderizarCentral();
    abrirView('pedidos', true);
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function mudarModalidadeEnvio(envioId, modalidade) {
  if (!window.confirm(`Alterar esta expedição para ${nomeModalidadeEnvio(modalidade)}? O pedido já pago só permite a mudança se o frete total permanecer igual.`)) return;
  try {
    await call('alterarModalidadeEnvio')({ envioId, modalidade });
    mensagem(`Modalidade actualizada: ${nomeModalidadeEnvio(modalidade)}.`);
    await carregarDadosLoja();
    renderizarCentral();
    abrirView('pedidos', true);
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function imprimirEtiquetaEnvio(envioId) {
  const janela = window.open('', '_blank');
  if (!janela) return mensagem('Permita a abertura de uma janela para imprimir a etiqueta.', false);
  try {
    const resposta = await call('gerarEtiquetaEnvio')({ envioId });
    const etiqueta = resposta?.data || resposta || {};
    const destino = etiqueta.destinatario || {};
    janela.document.open();
    janela.document.write(`<!doctype html><html lang="pt-AO"><meta charset="utf-8"><title>Etiqueta ${escapeHTML(etiqueta.codigoRastreio || '')}</title><style>body{font:16px Arial,sans-serif;color:#143e34;margin:24px}.label{max-width:620px;margin:auto;border:2px solid #143e34;padding:24px}.muted{color:#67736f}.code{font-size:24px;font-weight:800;letter-spacing:2px}.notice{padding:10px;background:#fff4d3}</style><main class="label"><p class="notice">${escapeHTML(etiqueta.modelo || 'ETIQUETA DE DEMONSTRAÇÃO')} · Não é uma etiqueta de transportadora real</p><h1>VORA 313</h1><p class="code">${escapeHTML(etiqueta.codigoRastreio || '')}</p><p><b>Modalidade:</b> ${escapeHTML(nomeModalidadeEnvio(etiqueta.modalidade))}</p><hr><p><b>Destinatário:</b> ${escapeHTML(destino.nome || '')}</p><p><b>Telefone:</b> ${escapeHTML(destino.telefone || '')}</p><p><b>Endereço:</b> ${escapeHTML([destino.morada, destino.municipio, destino.provincia].filter(Boolean).join(' · '))}</p><p class="muted">Gerada em ${escapeHTML(dataHora(etiqueta.criadoEm))}</p></main><script>window.onload=()=>window.print()<\/script></html>`);
    janela.document.close();
  } catch (erro) {
    janela.close();
    mensagem(erroTexto(erro), false);
  }
}

function nomeMovimentoFinanceiro(tipo) {
  return ({
    venda_pendente: 'Venda confirmada', entrega_confirmada: 'Entrega confirmada', venda_liberada: 'Saldo liberado',
    compensacao_divida: 'Compensação de saldo', levantamento_solicitado: 'Levantamento solicitado',
    levantamento_pago: 'Levantamento pago', levantamento_recusado: 'Levantamento recusado',
    disputa_aberta: 'Valor retido para disputa', disputa_liberada: 'Disputa resolvida a seu favor',
    reembolso_aprovado: 'Reembolso aprovado', cancelamento_reembolso: 'Cancelamento e estorno'
  })[tipo] || tipo || 'Movimento financeiro';
}

function nomeEstadoFinanceiro(estado) {
  return ({ pendente: 'Pendente de liberação', retido: 'Retido', disponivel: 'Disponível', reembolsado: 'Reembolsado', cancelado: 'Cancelado' })[estado] || nomeEstado(estado);
}

function renderizarFinancas() {
  const saldoDisponivel = Number(vendedor.saldoDisponivel || 0);
  const saldoPendente = Number(vendedor.saldoPendente || 0);
  const saldoRetido = Number(vendedor.saldoRetido || 0);
  const saldoPago = Number(vendedor.saldoPago || 0);
  const saldoDevedor = Number(vendedor.saldoDevedor || 0);
  setTexto('finSaldoDisponivel', moeda(saldoDisponivel));
  setTexto('finSaldoPendente', moeda(saldoPendente));
  setTexto('finSaldoRetido', moeda(saldoRetido));
  setTexto('finSaldoPago', moeda(saldoPago));

  const aviso = $('finAviso');
  if (saldoDevedor > 0) aviso.textContent = `Existe ${moeda(saldoDevedor)} em regularização por reembolso ou disputa. Este valor será compensado antes de um novo levantamento.`;
  else if (saldoRetido > 0) aviso.textContent = `${moeda(saldoRetido)} está reservado por um levantamento ou por uma análise de pós-venda.`;
  else aviso.textContent = '';

  const mov = [...movimentos].sort((a, b) => dataValor(b.criadoEm || b.criado_em) - dataValor(a.criadoEm || a.criado_em));
  $('vendMovimentos').innerHTML = mov.length ? mov.slice(0, 15).map((item) => {
    const valor = Number(item.valorVendedor ?? item.valor_vendedor ?? 0);
    const prefixo = valor > 0 ? '+' : valor < 0 ? '−' : '';
    const detalhes = item.detalhes && typeof item.detalhes === 'object' ? item.detalhes : {};
    const nota = detalhes.motivo || detalhes.nota || '';
    return `<div class="seller-row"><div><strong>${escapeHTML(nomeMovimentoFinanceiro(item.tipo))}</strong><small>${escapeHTML(item.codigoRastreio || item.codigo_rastreio || 'Sem pedido')} · ${escapeHTML(dataHora(item.criadoEm || item.criado_em))}${nota ? ` · ${escapeHTML(nota)}` : ''}</small></div><div><span class="seller-chip ${classeEstado(String(item.status || 'pendente'))}">${escapeHTML(nomeEstado(String(item.status || 'pendente')))}</span><b>${prefixo}${escapeHTML(moeda(Math.abs(valor)))}</b></div></div>`;
  }).join('') : vazio('Nenhum movimento financeiro foi registado ainda.');

  const pendentes = [...pedidos].filter((pedido) => ['pendente', 'retido'].includes(String(pedido.financeiroStatus || pedido.financeiro_status || 'pendente'))).sort((a, b) => dataValor(a.liberavelEm || a.liberavel_em) - dataValor(b.liberavelEm || b.liberavel_em));
  $('vendValoresPendentes').innerHTML = pendentes.length ? pendentes.map((pedido) => {
    const estado = String(pedido.financeiroStatus || pedido.financeiro_status || 'pendente');
    const liberavel = pedido.liberavelEm || pedido.liberavel_em;
    const detalhe = estado === 'retido' ? 'Aguarda a decisão da análise.' : liberavel ? `Liberação prevista após ${dataHora(liberavel)}.` : 'Aguarda confirmação de entrega.';
    return `<div class="seller-row"><div><strong>${escapeHTML(pedido.codigoRastreio || pedido.codigo_rastreio || 'Pedido')}</strong><small>${escapeHTML(pedido.produtosResumo || pedido.produtos_resumo || 'Produtos da loja')} · ${escapeHTML(detalhe)}</small></div><div><span class="seller-chip ${classeEstado(estado)}">${escapeHTML(nomeEstadoFinanceiro(estado))}</span><b>${escapeHTML(moeda(pedido.valorVendedor ?? pedido.valor_vendedor))}</b></div></div>`;
  }).join('') : vazio('Não há valores pendentes de liberação.');

  const lista = [...levantamentos].sort((a, b) => dataValor(b.criadoEm || b.criado_em) - dataValor(a.criadoEm || a.criado_em));
  $('vendLevantamentos').innerHTML = lista.length ? lista.map((item) => {
    const comprovativo = urlSegura(item.comprovativoUrl || item.comprovativo_url, '');
    const nota = item.notaAdmin || item.nota_admin;
    return `<div class="seller-row"><div><strong>${escapeHTML(moeda(item.valor))}</strong><small>${escapeHTML(dataHora(item.criadoEm || item.criado_em))}${nota ? ` · ${escapeHTML(nota)}` : ''}${comprovativo ? ` · <a href="${escapeHTML(comprovativo)}" target="_blank" rel="noopener">Comprovativo</a>` : ''}</small></div><span class="seller-chip ${classeEstado(String(item.status || 'pendente'))}">${escapeHTML(nomeEstado(String(item.status || 'pendente')))}</span></div>`;
  }).join('') : vazio('Nenhum levantamento foi solicitado.');
}

function renderizarPromocoes() {
  const publicados = produtos.filter((produto) => estadoProduto(produto) === 'aprovado');
  const seletor = $('vendProdutoDestaque');
  seletor.innerHTML = publicados.length ? '<option value="">Selecionar produto</option>' + publicados.map((produto) => `<option value="${escapeHTML(produto.id)}">${escapeHTML(produto.nome)}</option>`).join('') : '<option value="">Ainda não há produto publicado</option>';
  $('btnSolicitarDestaque').disabled = !publicados.length || !lojaAtiva();
  const seletorAds = $('vendProdutoAds');
  if (seletorAds) seletorAds.innerHTML = publicados.length ? '<option value="">Selecionar produto</option>' + publicados.map((produto) => `<option value="${escapeHTML(produto.id)}">${escapeHTML(produto.nome)}</option>`).join('') : '<option value="">Ainda não há produto publicado</option>';
  const botaoAds = $('btnCriarCampanhaAds');
  if (botaoAds) botaoAds.disabled = !publicados.length || !lojaAtiva();
  const lista = [...destaques].sort((a, b) => dataValor(b.criadoEm || b.criado_em) - dataValor(a.criadoEm || a.criado_em));
  $('vendDestaques').innerHTML = lista.length ? lista.map((item) => `<div class="seller-row"><div><strong>${escapeHTML(item.nomeProduto || item.nome_produto || 'Produto')}</strong><small>${escapeHTML(item.dias || '')} dias · ${escapeHTML(moeda(item.valor))}</small></div><span class="seller-chip ${classeEstado(String(item.status || 'pendente'))}">${escapeHTML(nomeEstado(String(item.status || 'pendente')))}</span></div>`).join('') : vazio('Ainda não existe nenhuma solicitação de destaque.');
  renderizarCampanhasAds();
}

function renderizarCampanhasAds() {
  const box = $('vendCampanhasAds');
  if (!box) return;
  box.innerHTML = campanhasAds.length ? campanhasAds.map((campanha) => {
    const estado = String(campanha.estado || 'pausada');
    const nome = produtos.find((produto) => String(produto.id) === String(campanha.produtoId))?.nome || 'Produto';
    return `<article class="seller-row seller-ad-campaign"><div><strong>${escapeHTML(nome)}</strong><small>${Number(campanha.impressoes30Dias || 0)} impressões · ${Number(campanha.cliques30Dias || 0)} cliques · CTR ${Number(campanha.taxaClique || 0).toLocaleString('pt-AO', { maximumFractionDigits: 2 })}%</small><small>Orçamento ${escapeHTML(moeda(campanha.orcamentoDiarioAoa))}/dia · CPC ${escapeHTML(moeda(campanha.cpcOfertaAoa))} · custo estimado hoje ${escapeHTML(moeda(campanha.custoEstimadoAoa))}</small></div><span class="seller-chip ${estado === 'ativa' ? 'approved' : 'pending'}">${estado === 'ativa' ? 'Ativa · sandbox' : 'Pausada'}</span><button class="seller-btn seller-btn-quiet" type="button" data-toggle-campanha-ads="${escapeHTML(campanha.id)}" data-estado-campanha-ads="${estado === 'ativa' ? 'pausada' : 'ativa'}">${estado === 'ativa' ? 'Pausar' : 'Retomar'}</button></article>`;
  }).join('') : vazio('Ainda não há campanhas patrocinadas simuladas.');
}

function renderizarEstatisticas() {
  const vendasValidas = pedidos.filter(pedidoComPagamentoConfirmado);
  const faturamento = vendasValidas.reduce((soma, pedido) => soma + valorPedidoVendedor(pedido), 0);
  setTexto('estTicketMedio', moeda(vendasValidas.length ? faturamento / vendasValidas.length : 0));
  setTexto('estConcluidos', pedidos.filter((pedido) => pedido.status === 'entregue').length);
  setTexto('estPublicados', produtos.filter((produto) => estadoProduto(produto) === 'aprovado').length);
  const visualizacoes = Number(dashboardOperacional.dados?.kpis?.visualizacoesProdutos || 0);
  const conversao = visualizacoes ? (vendasValidas.length / visualizacoes) * 100 : 0;
  setTexto('estConversao', `${conversao.toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
  const dias = Array.from({ length: 7 }, (_, indice) => {
    const data = new Date(); data.setHours(0, 0, 0, 0); data.setDate(data.getDate() - (6 - indice));
    return data;
  });
  const valores = dias.map((dia) => {
    const inicio = dia.getTime(); const fim = inicio + 86400000;
    return vendasValidas.filter((pedido) => { const valor = dataValor(pedido.criadoEm || pedido.criado_em); return valor >= inicio && valor < fim; }).reduce((soma, pedido) => soma + valorPedidoVendedor(pedido), 0);
  });
  const maior = Math.max(...valores, 1);
  $('graficoVendasVendedor').innerHTML = dias.map((dia, indice) => `<div class="seller-bar"><strong>${escapeHTML(moeda(valores[indice]))}</strong><i style="height:${Math.max(4, Math.round((valores[indice] / maior) * 120))}px"></i><small>${escapeHTML(dia.toLocaleDateString('pt-AO', { weekday: 'short' }).replace('.', ''))}</small></div>`).join('');
}

function renderizarConfiguracoes() {
  const email = auth.currentUser?.email || vendedor.email || '—';
  $('vendDadosConta').innerHTML = `<div><dt>E-mail da conta</dt><dd>${escapeHTML(email)}</dd></div><div><dt>Plano</dt><dd>${escapeHTML(vendedor.plano || 'basico')}</dd></div><div><dt>Estado da loja</dt><dd>${escapeHTML(nomeEstado(vendedor.status || 'pendente'))}</dd></div>`;
}

function abrirView(nome, silencioso = false) {
  const existe = document.querySelector(`[data-view-panel="${nome}"]`);
  if (!existe) return;
  const exigeAprovacao = ['produtos', 'videos', 'pedidos', 'financas', 'promocoes', 'estatisticas', 'configuracoes'].includes(nome);
  if (vendedor && exigeAprovacao && !lojaAtiva()) {
    if (!silencioso) mensagem('Esta área será liberada quando a loja for aprovada e ativada pela VORA 313.', false);
    nome = 'loja';
  }
  viewAtual = nome;
  document.querySelectorAll('[data-view-panel]').forEach((painel) => painel.classList.toggle('active', painel.dataset.viewPanel === nome));
  document.querySelectorAll('.seller-nav [data-view]').forEach((botao) => botao.classList.toggle('active', botao.dataset.view === nome));
  $('sellerSidebar').classList.remove('open');
  $('btnMenuVendedor').setAttribute('aria-expanded', 'false');
  if (nome === 'produtos') renderizarProdutos();
  if (nome === 'pedidos') renderizarPedidos();
  if (['videos', 'financas', 'promocoes'].includes(nome)) {
    carregarSecaoVendedor(nome).then(() => {
      if (nome === 'videos') renderizarVideos();
      if (nome === 'financas') renderizarFinancas();
      if (nome === 'promocoes') renderizarPromocoes();
    }).catch((erro) => mensagem(`Não foi possível carregar ${nome}: ${erroTexto(erro)}`, false));
  }
}

async function enviarCadastro(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const dados = Object.fromEntries(new FormData(form));
  try {
    let user = auth.currentUser;
    if (!user) {
      validarPalavraPasseSegura(dados.senha);
      guardarRascunho(dados);
      const criado = await createUserWithEmailAndPassword(auth, dados.email, dados.senha);
      user = criado.user;
      if (!criado.session) {
        form.reset();
        $('vendLoginEmail').value = dados.email || '';
        mostrarLogin();
        mensagem('Conta criada. Confirme o e-mail e entre com a palavra-passe para concluir o envio da candidatura.');
        return;
      }
    }
    if (!user?.id) throw new Error('Não foi possível iniciar a sessão. Entre novamente para enviar a candidatura.');
    await solicitarCandidatura(dados);
    await guardarTaxonomiaVendedor(dados.categoriaSubcategoria || '');
    limparRascunho();
    mensagem('Candidatura enviada com sucesso. Aguarde a aprovação da VORA 313.');
    await carregarCentral();
  } catch (erro) {
    if (erro?.code === 'auth/email-already-in-use') {
      $('vendLoginEmail').value = dados.email || '';
      mostrarLogin();
      mensagem('Este e-mail já possui uma conta. Entre para continuar a candidatura.', false);
      return;
    }
    mensagem(erroTexto(erro), false);
  }
}

async function entrar(evento) {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(evento.currentTarget));
  try { await signInWithEmailAndPassword(auth, dados.email, dados.senha); await carregarCentral(); }
  catch (erro) { mensagem(erroTexto(erro), false); }
}

async function trocarConta() {
  try {
    await signOut(auth); limparRascunho();
    $('formVendedor').reset(); $('formVendedor').dataset.preenchido = '';
    prepararFormularioCandidatura();
    mensagem('Sessão terminada. Agora pode criar ou usar outra conta de e-mail.');
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function recuperarSenha() {
  const email = String($('vendLoginEmail').value || auth.currentUser?.email || '').trim();
  if (!email) return mensagem('Informe o e-mail para receber o link de recuperação.', false);
  try {
    // Usa sempre a página que contém o formulário seguro de nova palavra-passe
    // e remove parâmetros/hash antigos que poderiam tornar a URL inválida.
    const retorno = new URL('vendedor.html', window.location.href);
    retorno.search = '';
    retorno.hash = '';
    await sendPasswordResetEmail(auth, email, retorno.toString());
    mensagem('Enviámos o link de recuperação. Verifique também Spam/Lixo e abra o link no mesmo navegador para definir a nova palavra-passe.');
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function redefinirSenha(evento) {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(evento.currentTarget));
  try { validarPalavraPasseSegura(dados.senha); }
  catch (erro) { return mensagem(erroTexto(erro), false); }
  if (dados.senha !== dados.confirmacao) return mensagem('As palavras-passe não coincidem.', false);
  try {
    await updatePassword(auth, dados.senha);
    modoRecuperacao = false;
    history.replaceState(null, '', location.pathname);
    await signOut(auth); mostrarLogin();
    mensagem('Palavra-passe alterada. Entre com a nova palavra-passe.');
  } catch (_) { mensagem('O link de recuperação expirou ou não é válido. Peça um novo link.', false); }
}

function variacoesParaTexto(variacoes) {
  if (!Array.isArray(variacoes)) return '';
  return variacoes.map((grupo) => {
    const nome = String(grupo?.nome || '').trim();
    const opcoes = Array.isArray(grupo?.opcoes) ? grupo.opcoes.map((opcao) => String(opcao?.nome || opcao || '').trim()).filter(Boolean) : [];
    return nome && opcoes.length ? `${nome}: ${opcoes.join(' | ')}` : '';
  }).filter(Boolean).join('\n');
}

function variacoesDoTexto(valor) {
  const nomes = new Set();
  const grupos = String(valor || '').split(/\r?\n/).map((linha) => linha.trim()).filter(Boolean).map((linha) => {
    const separador = linha.indexOf(':');
    if (separador < 1) throw new Error('Use o formato “Tamanho: P | M | G” para as variações.');
    const nome = linha.slice(0, separador).trim();
    const opcoes = linha.slice(separador + 1).split('|').map((opcao) => opcao.trim()).filter(Boolean);
    if (!nome || !opcoes.length) throw new Error('Cada variação deve ter um nome e pelo menos uma opção.');
    const chave = nome.toLocaleLowerCase('pt-AO');
    if (nomes.has(chave)) throw new Error('Não repita o mesmo tipo de variação.');
    nomes.add(chave);
    return { nome, obrigatoria: true, opcoes: opcoes.map((opcao) => ({ nome: opcao })) };
  });
  if (grupos.length > 3) throw new Error('Use no máximo três tipos de variação por produto.');
  return grupos;
}

function instalarCampoVariacoes(form) {
  if (!form || form.elements.namedItem('variacoes')) return;
  const descricao = form.elements.namedItem('descricao')?.closest('label');
  if (!descricao) return;
  const label = document.createElement('label');
  label.className = 'seller-span-2';
  label.innerHTML = '<span>Variações (opcional)</span><textarea name="variacoes" maxlength="500" placeholder="Uma linha por tipo. Ex.: Tamanho: P | M | G&#10;Cor: Preto | Branco | Azul"></textarea><small>O cliente escolhe as opções antes de adicionar. Nesta fase o estoque é total do produto.</small>';
  descricao.before(label);
}

function imagensDoCampo(valor = $('vendImagens')?.value) {
  return String(valor || '').split(',').map((url) => url.trim()).filter(Boolean);
}

function definirAjudaImagens(texto, alerta = false) {
  const ajuda = $('vendImagemQualidade');
  if (!ajuda) return;
  ajuda.textContent = texto;
  ajuda.classList.toggle('seller-image-help-alert', alerta);
}

function limparPreviewImagensProduto() {
  urlsPreviewImagensProduto.forEach((url) => URL.revokeObjectURL(url));
  urlsPreviewImagensProduto = [];
  const preview = $('vendImagemPreview');
  if (preview) {
    preview.replaceChildren();
    preview.hidden = true;
  }
  definirAjudaImagens('Use imagens nítidas de pelo menos 800 × 800 px. A primeira imagem será mostrada como capa do produto.');
}

function dimensoesDaImagem(arquivo) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(arquivo);
    const imagem = new Image();
    const concluir = (dados) => {
      URL.revokeObjectURL(url);
      resolve(dados);
    };
    imagem.onload = () => concluir({ largura: imagem.naturalWidth, altura: imagem.naturalHeight });
    imagem.onerror = () => concluir(null);
    imagem.src = url;
  });
}

async function atualizarPreviewImagensProduto() {
  limparPreviewImagensProduto();
  const input = $('vendImagemUpload'); const preview = $('vendImagemPreview');
  const ficheiros = Array.from(input?.files || []);
  if (!ficheiros.length || !preview) return;
  const existentes = imagensDoCampo().length;
  const espacosDisponiveis = Math.max(0, LIMITE_IMAGENS_PRODUTO - existentes);
  const selecionados = ficheiros.slice(0, espacosDisponiveis);
  if (!selecionados.length) {
    definirAjudaImagens(`Este produto já tem ${existentes} imagens. O limite é de ${LIMITE_IMAGENS_PRODUTO}.`, true);
    return;
  }
  const detalhes = await Promise.all(selecionados.map(async (arquivo, indice) => ({
    arquivo,
    indice,
    tipoValido: /^image\/(jpeg|png|webp|gif)$/i.test(arquivo.type),
    dimensoes: /^image\/(jpeg|png|webp|gif)$/i.test(arquivo.type) ? await dimensoesDaImagem(arquivo) : null
  })));
  let imagemPequena = false; let tipoInvalido = false;
  detalhes.forEach(({ arquivo, indice, tipoValido, dimensoes }) => {
    const item = document.createElement('article');
    item.className = 'seller-image-preview-item';
    if (tipoValido) {
      const imagem = document.createElement('img');
      const url = URL.createObjectURL(arquivo);
      urlsPreviewImagensProduto.push(url);
      imagem.src = url;
      imagem.alt = `Pré-visualização de ${arquivo.name}`;
      item.append(imagem);
    }
    const texto = document.createElement('div');
    const numero = existentes + indice + 1;
    const papel = numero === 1 ? 'Capa principal' : `Imagem ${numero}`;
    const tamanho = dimensoes ? `${dimensoes.largura} × ${dimensoes.altura} px` : 'Formato não reconhecido';
    texto.innerHTML = `<strong>${papel}</strong><span>${tamanho}</span>`;
    item.append(texto);
    preview.append(item);
    if (!tipoValido) tipoInvalido = true;
    if (dimensoes && (dimensoes.largura < 800 || dimensoes.altura < 800)) imagemPequena = true;
  });
  preview.hidden = false;
  if (ficheiros.length > espacosDisponiveis) {
    definirAjudaImagens(`Só pode adicionar mais ${espacosDisponiveis} imagem(ns); o limite por produto é ${LIMITE_IMAGENS_PRODUTO}.`, true);
  } else if (tipoInvalido) {
    definirAjudaImagens('Use apenas imagens JPG, PNG, WEBP ou GIF.', true);
  } else if (imagemPequena) {
    definirAjudaImagens('Algumas imagens são pequenas. Para um resultado mais nítido, use pelo menos 800 × 800 px.', true);
  } else {
    definirAjudaImagens('Pré-visualização pronta. A primeira imagem será a capa do produto.');
  }
}

function abrirEditorProduto(produto = null) {
  if (!lojaAtiva()) return mensagem('A loja precisa estar aprovada para gerir produtos.', false);
  const editor = $('produtoEditor'); const form = $('formProdutoVendedor');
  instalarCampoVariacoes(form);
  editor.hidden = false;
  form.reset(); form.dataset.editId = '';
  limparPreviewImagensProduto();
  form.elements.namedItem('estoque').value = '1';
  setTexto('vendFormProdutoTitulo', produto ? 'Editar produto' : 'Novo produto');
  if (produto) {
    const dados = { nome: produto.nome, categoria: produto.categoria, subcategoria: produto.subcategoria || produto.categoriaSubcategoria || '', preco: produto.preco, precoAntigo: produto.precoAntigo, marca: produto.marca, sku: produto.sku, gtin: produto.gtin || '', desconto: produto.desconto, parcelas: produto.parcelas, tag: produto.tag, estoque: produto.estoque, pesoKg: produto.pesoKg ?? produto.peso_kg ?? 0.5, comprimentoCm: produto.comprimentoCm ?? produto.comprimento_cm ?? '', larguraCm: produto.larguraCm ?? produto.largura_cm ?? '', alturaCm: produto.alturaCm ?? produto.altura_cm ?? '', descricao: produto.descricao, imagens: (produto.imagens || []).join(', '), variacoes: variacoesParaTexto(produto.variacoes) };
    Object.entries(dados).forEach(([nome, valor]) => { const campo = form.elements.namedItem(nome); if (campo) campo.value = valor || ''; });
    form.elements.namedItem('freteGratis').checked = produto.freteGratis === true;
    form.dataset.editId = produto.id;
  }
  editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function fecharEditorProduto() {
  $('produtoEditor').hidden = true;
  $('formProdutoVendedor').reset();
  $('formProdutoVendedor').dataset.editId = '';
  limparPreviewImagensProduto();
}

async function salvarProduto(evento) {
  evento.preventDefault();
  if (!lojaAtiva()) return mensagem('A loja precisa estar aprovada para guardar produtos.', false);
  const form = evento.currentTarget; const dados = Object.fromEntries(new FormData(form));
  let variacoes;
  try { variacoes = variacoesDoTexto(dados.variacoes); }
  catch (erro) { return mensagem(erroTexto(erro), false); }
  const imagens = imagensDoCampo(dados.imagens);
  if (imagens.length > LIMITE_IMAGENS_PRODUTO) return mensagem(`Use no máximo ${LIMITE_IMAGENS_PRODUTO} imagens por produto.`, false);
  const produto = { nome: dados.nome, categoria: dados.categoria, subcategoria: dados.subcategoria || '', preco: dados.preco, precoAntigo: dados.precoAntigo, desconto: dados.desconto, parcelas: dados.parcelas, marca: dados.marca, sku: dados.sku, gtin: dados.gtin, tag: dados.tag, estoque: Number(dados.estoque), pesoKg: Number(dados.pesoKg || 0.5), comprimentoCm: dados.comprimentoCm ? Number(dados.comprimentoCm) : null, larguraCm: dados.larguraCm ? Number(dados.larguraCm) : null, alturaCm: dados.alturaCm ? Number(dados.alturaCm) : null, descricao: dados.descricao, imagens, variacoes, freteGratis: form.elements.namedItem('freteGratis').checked };
  try {
    const resultado = await guardarProduto(produto, form.dataset.editId || null);
    const produtoId = form.dataset.editId || resultado?.data?.produtoId || resultado?.data?.id || resultado?.produtoId || resultado?.id;
    await guardarSubcategoriaProduto(produtoId, dados.subcategoria || '');
    fecharEditorProduto();
    mensagem('Produto enviado para aprovação. Ele será publicado após a validação da VORA 313.');
    await carregarCentral();
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function enviarImagensProduto() {
  const input = $('vendImagemUpload');
  if (!input.files?.length) return mensagem('Selecione pelo menos uma imagem.', false);
  try {
    const existentes = imagensDoCampo().length;
    if (existentes + input.files.length > LIMITE_IMAGENS_PRODUTO) throw new Error(`Use no máximo ${LIMITE_IMAGENS_PRODUTO} imagens por produto.`);
    const urls = [];
    for (const arquivo of input.files) {
      if (!/^image\/(jpeg|png|webp|gif)$/i.test(arquivo.type)) throw new Error('Use imagem JPG, PNG, WEBP ou GIF.');
      if (arquivo.size > 5 * 1024 * 1024) throw new Error('Cada imagem deve ter no máximo 5 MB.');
      const { data: autorizacao } = await call('criarUploadAssinado')({ tipo: 'produto', mimeType: arquivo.type, tamanho: arquivo.size });
      const destino = ref(storage, autorizacao.caminho);
      await uploadToSignedUrl(destino, autorizacao.token, arquivo, { contentType: arquivo.type });
      urls.push(await getDownloadURL(destino));
    }
    $('vendImagens').value = [$('vendImagens').value, ...urls].filter(Boolean).join(', ');
    input.value = '';
    limparPreviewImagensProduto();
    mensagem('Imagens enviadas. Clique em guardar produto para as associar ao catálogo.');
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function enviarLogo() {
  const input = $('perfilLogoUpload'); const arquivo = input.files?.[0];
  if (!arquivo) return mensagem('Selecione o logótipo da loja.', false);
  try {
    if (!/^image\/(jpeg|png|webp)$/i.test(arquivo.type)) throw new Error('Use imagem JPG, PNG ou WEBP.');
    if (arquivo.size > 2 * 1024 * 1024) throw new Error('O logótipo deve ter no máximo 2 MB.');
    const { data: autorizacao } = await call('criarUploadAssinado')({ tipo: 'logo', mimeType: arquivo.type, tamanho: arquivo.size });
    const destino = ref(storage, autorizacao.caminho);
    await uploadToSignedUrl(destino, autorizacao.token, arquivo, { contentType: arquivo.type });
    const url = await getDownloadURL(destino);
    setValor('perfilLogoUrl', url);
    mostrarImagem('perfilLogoPreview', 'perfilLogoFallback', url, iniciais($('perfilNomeLoja').value || vendedor.nomeLoja));
    input.value = '';
    mensagem('Logótipo enviado. Guarde as informações da loja para o publicar.');
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function salvarPerfil(evento) {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(evento.currentTarget));
  const perfil = {
    logoUrl: dados.logoUrl || '', capaUrl: dados.capaUrl || '', horario: dados.horario || '', instagram: dados.instagram || '', destaque: dados.destaque || '',
    estiloVitrine: dados.estiloVitrine || 'padrao', editorialColecao: dados.editorialColecao || '', editorialTitulo: dados.editorialTitulo || '',
    editorialChamada: dados.editorialChamada || '', editorialProdutoId: dados.editorialProdutoId || '',
    categoriaSubcategoria: dados.categoriaSubcategoria || ''
  };
  const parametros = { p_nome: dados.nome, p_nome_loja: dados.nomeLoja, p_telefone: dados.telefone, p_morada: dados.morada || '', p_categoria: dados.categoria, p_descricao: dados.descricao || '', p_perfil_publico: perfil };
  try {
    const { error } = await supabase.rpc('atualizar_perfil_central_vendedor', parametros);
    if (error) {
      await call('atualizarPerfilVendedor')({ nome: dados.nome, nomeLoja: dados.nomeLoja, telefone: dados.telefone, morada: dados.morada || '', categoria: dados.categoria, descricao: dados.descricao || '', perfilPublico: perfil });
    }
    await guardarTaxonomiaVendedor(dados.categoriaSubcategoria || '');
    mensagem('Informações da loja atualizadas.');
    await carregarCentral();
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function salvarRecebimento(evento) {
  evento.preventDefault();
  if (!lojaAtiva()) return mensagem('A loja precisa estar aprovada para guardar dados de recebimento.', false);
  const metodo = $('vendMetodoRecebimento').value; const titular = $('vendTitular').value.trim(); const referencia = $('vendReferencia').value.trim();
  try {
    const { error } = await supabase.rpc('atualizar_recebimento_central_vendedor', { p_metodo: metodo, p_titular: titular, p_referencia: referencia });
    if (error) await call('atualizarDadosRecebimento')({ metodo, titular, referencia });
    mensagem('Dados de recebimento guardados com segurança.');
    await carregarCentral();
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function solicitarLevantamento() {
  if (!lojaAtiva()) return mensagem('A loja precisa estar aprovada para solicitar levantamentos.', false);
  const campoValor = $('vendValorLevantamento');
  const bruto = String(campoValor?.value || '').trim().replace(',', '.');
  const valor = bruto ? Number(bruto) : null;
  if (bruto && (!Number.isFinite(valor) || valor < 5000)) return mensagem('Informe um valor igual ou superior a 5.000,00 Kz.', false);
  try {
    const resultado = await call('solicitarLevantamento')({ valor });
    const valor = resultado?.data?.valor ?? vendedor.saldoDisponivel;
    if (campoValor) campoValor.value = '';
    mensagem(`Levantamento solicitado: ${moeda(valor)}. A VORA 313 processará o pedido em até 3 dias úteis.`);
    await carregarCentral();
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function solicitarDestaque() {
  const produtoId = $('vendProdutoDestaque').value; const dias = Number($('vendDiasDestaque').value);
  if (!produtoId) return mensagem('Selecione um produto publicado.', false);
  try { await call('solicitarDestaque')({ produtoId, dias }); mensagem('Solicitação de destaque enviada. A ativação depende da confirmação do pagamento.'); await carregarCentral(); }
  catch (erro) { mensagem(erroTexto(erro), false); }
}

async function criarCampanhaAdsVendedor() {
  const produtoId = $('vendProdutoAds')?.value;
  const orcamentoDiarioAoa = Number($('adsOrcamentoDiario')?.value);
  const cpcOfertaAoa = Number($('adsCpcOferta')?.value);
  if (!produtoId) return mensagem('Selecione um produto publicado para a campanha.', false);
  const botao = $('btnCriarCampanhaAds');
  if (botao) { botao.disabled = true; botao.textContent = 'A criar campanha…'; }
  try {
    await call('criarCampanhaAds')({ produtoId, orcamentoDiarioAoa, cpcOfertaAoa });
    await atualizarListaCampanhasAds();
    mensagem('Campanha CPC simulada criada. Não será cobrado dinheiro real.');
  } catch (erro) { mensagem(erroTexto(erro), false); }
  finally { if (botao) { botao.disabled = false; botao.textContent = 'Criar campanha simulada'; } }
}

async function atualizarListaCampanhasAds() {
  const resposta = await call('listarCampanhasAds')();
  campanhasAds = resposta?.data?.campanhas || resposta?.campanhas || [];
  renderizarCampanhasAds();
}

async function alterarCampanhaAdsVendedor(campanhaId, estado) {
  if (!campanhaId || !['ativa', 'pausada'].includes(estado)) return;
  try {
    await call('atualizarCampanhaAds')({ campanhaId, estado });
    await atualizarListaCampanhasAds();
    mensagem(estado === 'ativa' ? 'Campanha simulada retomada.' : 'Campanha simulada pausada.');
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

async function alterarDisponibilidadeProduto(produtoId, ativo) {
  if (!lojaAtiva()) return mensagem('A loja precisa estar aprovada para gerir produtos.', false);
  try {
    const { error } = await supabase.rpc('definir_disponibilidade_produto_vendedor', { p_produto_id: produtoId, p_ativo: ativo });
    if (error) await call('alterarDisponibilidadeProdutoVendedor')({ produtoId, ativo });
    mensagem(ativo ? 'Produto reativado na loja pública.' : 'Produto desativado. Ele deixou de aparecer na loja pública.');
    await carregarCentral();
  } catch (erro) { mensagem(erroTexto(erro), false); }
}

function ligarEventos() {
  prepararCategoriasVendedor();
  instalarEditorEditorial();
  $('formVendedor').addEventListener('submit', enviarCadastro);
  $('formLoginVendedor').addEventListener('submit', entrar);
  $('formRedefinirSenha').addEventListener('submit', redefinirSenha);
  $('formPerfilVendedor').addEventListener('submit', salvarPerfil);
  $('formProdutoVendedor').addEventListener('submit', salvarProduto);
  $('formRecebimento').addEventListener('submit', salvarRecebimento);
  $('btnMostrarLogin').addEventListener('click', mostrarLogin);
  $('btnMostrarCadastro').addEventListener('click', mostrarCadastro);
  $('btnTrocarConta').addEventListener('click', trocarConta);
  $('btnRecuperarSenha').addEventListener('click', recuperarSenha);
  $('btnRecuperarSenhaConfig').addEventListener('click', recuperarSenha);
  $('btnSairVendedor').addEventListener('click', () => signOut(auth));
  $('btnNovoProduto').addEventListener('click', () => abrirEditorProduto());
  $('btnFecharProduto').addEventListener('click', fecharEditorProduto);
  $('btnCancelarProduto').addEventListener('click', fecharEditorProduto);
  $('btnUploadVendedor').addEventListener('click', enviarImagensProduto);
  $('vendImagemUpload').addEventListener('change', () => { void atualizarPreviewImagensProduto(); });
  $('btnLogoUpload').addEventListener('click', enviarLogo);
  $('btnLevantamento').addEventListener('click', solicitarLevantamento);
  $('btnSolicitarDestaque').addEventListener('click', solicitarDestaque);
  $('btnCriarCampanhaAds')?.addEventListener('click', criarCampanhaAdsVendedor);
  $('btnExportarEstatisticas')?.addEventListener('click', exportarRelatorioEstatisticas);
  $('vendCampanhasAds')?.addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-toggle-campanha-ads]');
    if (botao) void alterarCampanhaAdsVendedor(botao.dataset.toggleCampanhaAds, botao.dataset.estadoCampanhaAds);
  });
  $('btnNovoVideo').addEventListener('click', abrirEditorVideo);
  $('btnFecharVideo').addEventListener('click', fecharEditorVideo);
  $('btnCancelarVideo').addEventListener('click', fecharEditorVideo);
  $('formVideoVendedor').addEventListener('submit', publicarVideo);
  configurarPreviewVideo();
  $('filtroProdutosVendedor').addEventListener('input', renderizarProdutos);
  $('filtroEstadoProduto').addEventListener('change', renderizarProdutos);
  $('filtroPedidosStatus').addEventListener('change', renderizarPedidos);
  $('filtroPedidosPeriodo').addEventListener('change', renderizarPedidos);
  $('perfilLogoUrl').addEventListener('input', () => mostrarImagem('perfilLogoPreview', 'perfilLogoFallback', $('perfilLogoUrl').value, iniciais($('perfilNomeLoja').value || vendedor?.nomeLoja)));
  $('perfilEstiloVitrine')?.addEventListener('change', atualizarEditorEditorial);
  $('perfilCategoria')?.addEventListener('change', () => {
    preencherSubcategoria($('perfilCategoriaSubcategoria'), $('perfilCategoria').value);
    atualizarEditorEditorial();
  });
  $('vendCategoria')?.addEventListener('change', () => preencherSubcategoria($('vendCategoriaSubcategoria'), $('vendCategoria').value));
  document.querySelector('#formProdutoVendedor select[name="categoria"]')?.addEventListener('change', (evento) => preencherSubcategoria($('vendProdutoSubcategoria'), evento.currentTarget.value));
  $('btnMenuVendedor').addEventListener('click', () => { const aberto = $('sellerSidebar').classList.toggle('open'); $('btnMenuVendedor').setAttribute('aria-expanded', String(aberto)); });
  document.addEventListener('click', (evento) => {
    const nav = evento.target.closest('[data-view]');
    const ir = evento.target.closest('[data-go]');
    const novoProduto = evento.target.closest('[data-go-novo-produto]');
    const editar = evento.target.closest('[data-editar-produto]');
    const destacar = evento.target.closest('[data-destacar-produto]');
    const alternar = evento.target.closest('[data-alternar-produto]');
    const eliminarVideoBotao = evento.target.closest('[data-eliminar-video]');
    const atualizarEnvio = evento.target.closest('[data-atualizar-envio]');
    const etiquetaEnvio = evento.target.closest('[data-etiqueta-envio]');
    const modalidadeEnvio = evento.target.closest('[data-mudar-modalidade-envio]');
    if (nav) abrirView(nav.dataset.view);
    if (novoProduto) { abrirView('produtos'); abrirEditorProduto(); }
    if (ir) abrirView(ir.dataset.go);
    if (editar) { const produto = produtos.find((item) => String(item.id) === String(editar.dataset.editarProduto)); if (produto) { abrirView('produtos'); abrirEditorProduto(produto); } }
    if (destacar) { abrirView('promocoes'); carregarSecaoVendedor('promocoes').then(() => { renderizarPromocoes(); if ($('vendProdutoDestaque')) $('vendProdutoDestaque').value = destacar.dataset.destacarProduto; }).catch((erro) => mensagem(erroTexto(erro), false)); }
    if (alternar) alterarDisponibilidadeProduto(alternar.dataset.alternarProduto, alternar.dataset.produtoAtivo === 'true');
    const avancarPedido = evento.target.closest('[data-avancar-pedido]');
    if (eliminarVideoBotao) eliminarVideo(eliminarVideoBotao.dataset.eliminarVideo);
    if (avancarPedido) atualizarPedidoVendedor(avancarPedido.dataset.avancarPedido, avancarPedido.dataset.avancarStatus);
    if (atualizarEnvio) atualizarExpedicao(atualizarEnvio.dataset.atualizarEnvio, atualizarEnvio.dataset.envioEstado);
    if (etiquetaEnvio) imprimirEtiquetaEnvio(etiquetaEnvio.dataset.etiquetaEnvio);
    if (modalidadeEnvio) mudarModalidadeEnvio(modalidadeEnvio.dataset.mudarModalidadeEnvio, modalidadeEnvio.dataset.envioModalidade);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  ligarEventos();
  if (modoRecuperacao) mostrarRecuperacao();
  onAuthStateChanged(auth, (user) => {
    if (modoRecuperacao) return mostrarRecuperacao();
    if (user) carregarCentral().catch((erro) => mensagem(erroTexto(erro), false));
    else { vendedor = null; mostrarCadastro(); }
  });
});
