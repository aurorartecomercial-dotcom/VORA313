import { carregarCatalogo, criarCardProduto } from './catalogo.js?v=10-vitrines-rotativas';
import { CATEGORIAS_VORA } from './categorias-vora.js';
import { auth, functions, supabase } from './config.js';
import { extrairValorNumerico, escapeHTML, formatarMoeda, imagemProdutoSegura } from './utils.js';
import { obterIdentificadorVisitante } from './metricas-acesso.js';

const LIMITE_PRODUTOS_HOME = 8;
const LIMITE_RECENTES_VARIAVEIS = 24;
const INTERVALO_ANUNCIOS_BENEFICIO_MS = 6500;
let produtosHomepagePromise = null;
const anunciosBeneficioHome = { produtos: [], indice: 0, intervalo: null, pausado: false };
const IMAGENS_CATEGORIA = {
  eletronicos: 'assets/category-cards/eletronicos.jpg',
  moda: 'assets/category-cards/moda.jpg',
  beleza: 'assets/category-cards/beleza.jpg',
  casa: 'assets/category-cards/casa.jpg',
  games: 'assets/category-cards/games.jpg',
  automotivo: 'assets/category-cards/automotivo.jpg',
  'ferramentas-construcao': 'assets/category-cards/ferramentas-construcao.jpg',
  'livros-papelaria': 'assets/category-cards/livros-papelaria.jpg',
  'saude-bem-estar': 'assets/category-cards/saude-bem-estar.jpg',
  'jardim-exterior': 'assets/category-cards/jardim-exterior.jpg',
  'artesanato-festas': 'assets/category-cards/artesanato-festas.jpg',
  viagem: 'assets/category-cards/viagem.jpg',
  outros: 'assets/category-cards/outros.jpg'
};
const vitrinesRotativas = {
  ofertas: {
    produtos: [],
    inicio: 0,
    containerId: 'ofertasReaisGrid',
    botaoId: 'verOutrasOfertas',
    mensagemVazia: 'Não existem ofertas publicadas neste momento.',
    textoBotao: '↻ Ver outras ofertas'
  },
  novos: {
    produtos: [],
    inicio: 0,
    containerId: 'novosProdutosGrid',
    botaoId: 'verOutrosNovos',
    mensagemVazia: 'Ainda não existem produtos com data de publicação disponível.',
    textoBotao: '↻ Ver outros produtos novos'
  }
};

function criarSementeVitrine() {
  const valores = new Uint32Array(2);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(valores);
    return `${Date.now().toString(36)}-${valores[0].toString(36)}${valores[1].toString(36)}`;
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// A semente é criada uma vez por abertura. As duas vitrines variam na próxima
// atualização, mas não mudam enquanto a pessoa está a consultar a página.
const sementeVitrines = criarSementeVitrine();

function chaveRotacaoVitrine(produto, sufixo = '') {
  const texto = `${sementeVitrines}:${sufixo}:${String(produto?.id || '')}`;
  let hash = 2166136261;
  for (let indice = 0; indice < texto.length; indice += 1) {
    hash ^= texto.charCodeAt(indice);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function ordenarRotacaoVitrine(produtos, sufixo) {
  return [...produtos].sort((a, b) => {
    const diferenca = chaveRotacaoVitrine(a, sufixo) - chaveRotacaoVitrine(b, sufixo);
    return diferenca || String(a?.id || '').localeCompare(String(b?.id || ''));
  });
}

function produtoValido(produto) {
  return produto?.ativo !== false
    && produto?.vendedorAtivo !== false
    && (!produto?.statusAprovacao || produto.statusAprovacao === 'aprovado');
}

function dataProduto(produto) {
  const valor = produto?.criadoEm || produto?.criado_em || produto?.createdAt || produto?.created_at;
  if (!valor) return 0;
  const data = valor?.toDate ? valor.toDate() : new Date(valor);
  const tempo = data.getTime();
  return Number.isFinite(tempo) ? tempo : 0;
}

function correspondeCategoria(produto, categoria) {
  const valor = String(produto?.categoria || '').trim().toLowerCase();
  if (!valor) return false;
  const valores = [categoria.id, categoria.sellerValue, ...(categoria.legacy || [])].map((item) => String(item).toLowerCase());
  if (valores.includes(valor)) return true;
  return (categoria.subcategorias || []).some(([id, label]) => [id, label].map((item) => String(item).toLowerCase()).includes(valor));
}

function estado(container, mensagem, tipo = 'normal') {
  if (!container) return;
  container.innerHTML = `<div class="vora-home-state ${tipo}">${escapeHTML(mensagem)}</div>`;
}

function renderizarCards(container, produtos, vazio) {
  if (!container) return;
  container.innerHTML = '';
  if (!produtos.length) {
    estado(container, vazio);
    return;
  }
  const fragment = document.createDocumentFragment();
  produtos.slice(0, LIMITE_PRODUTOS_HOME).forEach((produto) => {
    const card = criarCardProduto(produto);
    if (card) fragment.appendChild(card);
  });
  container.appendChild(fragment);
}

async function registarEventoPatrocinado(campanhaId, tipo) {
  try {
    await supabase.functions.invoke(functions.name || 'api', {
      body: { name: 'registrarEventoAnuncio', data: { campanhaId, tipo, visitanteId: obterIdentificadorVisitante() } }
    });
  } catch (error) {
    console.debug('[VORA 313] Métrica patrocinada indisponível:', error?.message || error);
  }
}

async function carregarAnunciosPatrocinados() {
  const section = document.getElementById('secaoAdsPatrocinados');
  const container = document.getElementById('anunciosPatrocinadosGrid');
  if (!section || !container) return;
  try {
    const { data, error } = await supabase.functions.invoke(functions.name || 'api', {
      body: { name: 'obterAnunciosPatrocinados', data: { visitanteId: obterIdentificadorVisitante(), limite: 6 } }
    });
    if (error || data?.error) throw error || new Error(data.error.message || 'Anúncios indisponíveis.');
    const anuncios = Array.isArray(data?.data) ? data.data : [];
    if (!anuncios.length) return;
    container.innerHTML = anuncios.map((anuncio) => {
      const imagem = imagemProdutoSegura(anuncio.imagens?.[0], '');
      const destino = `detalhe.html?id=${encodeURIComponent(anuncio.produtoId)}`;
      return `<article class="vora-sponsored-card"><a href="${destino}" data-campanha-ads="${escapeHTML(anuncio.campanhaId)}"><span class="vora-sponsored-label">Patrocinado · CPC simulado</span>${imagem ? `<img src="${escapeHTML(imagem)}" alt="" loading="lazy">` : ''}<strong>${escapeHTML(anuncio.nome || 'Produto')}</strong><small>${escapeHTML(anuncio.vendedorNome || 'Loja VORA 313')}</small><b>${escapeHTML(formatarMoeda(anuncio.precoValor || anuncio.preco || 0))}</b><small>${anuncio.freteGratis ? 'Frete grátis indicado pelo vendedor' : 'Frete calculado no checkout'}</small><span class="vora-sponsored-cta">Ver produto</span></a></article>`;
    }).join('');
    section.hidden = false;
    const marcarImpressao = (alvo) => {
      if (alvo.dataset.impressaoRegistada === 'true') return;
      alvo.dataset.impressaoRegistada = 'true';
      void registarEventoPatrocinado(alvo.dataset.campanhaAds, 'impressao');
    };
    const cards = [...container.querySelectorAll('[data-campanha-ads]')];
    if ('IntersectionObserver' in window) {
      const observador = new IntersectionObserver((entradas) => {
        entradas.filter((entrada) => entrada.isIntersecting).forEach((entrada) => {
          marcarImpressao(entrada.target);
          observador.unobserve(entrada.target);
        });
      }, { rootMargin: '100px' });
      cards.forEach((card) => observador.observe(card));
    } else cards.forEach(marcarImpressao);
    container.addEventListener('click', async (evento) => {
      const link = evento.target.closest('[data-campanha-ads]');
      if (!link) return;
      evento.preventDefault();
      await registarEventoPatrocinado(link.dataset.campanhaAds, 'clique');
      window.location.assign(link.href);
    });
  } catch (error) {
    section.hidden = true;
    console.debug('[VORA 313] Campanhas patrocinadas não carregadas:', error?.message || error);
  }
}

function atualizarBotaoVitrine(tipo) {
  const vitrine = vitrinesRotativas[tipo];
  const botao = document.getElementById(vitrine?.botaoId);
  if (!vitrine || !botao) return;
  const temMais = vitrine.produtos.length > LIMITE_PRODUTOS_HOME;
  botao.hidden = !temMais;
  botao.disabled = !temMais;
  if (!temMais) return;
  const proximoInicio = vitrine.inicio + LIMITE_PRODUTOS_HOME;
  const vaiRecomecar = proximoInicio >= vitrine.produtos.length;
  botao.textContent = vaiRecomecar ? '↻ Ver produtos novamente' : vitrine.textoBotao;
  botao.setAttribute('aria-label', vaiRecomecar ? 'Recomeçar produtos desta secção' : vitrine.textoBotao.replace('↻ ', ''));
}

function renderizarVitrineRotativa(tipo, produtos, reiniciar = true) {
  const vitrine = vitrinesRotativas[tipo];
  if (!vitrine) return;
  const container = document.getElementById(vitrine.containerId);
  if (!container) return;
  if (reiniciar) {
    vitrine.produtos = Array.isArray(produtos) ? produtos : [];
    vitrine.inicio = 0;
  }
  container.replaceChildren();
  if (!vitrine.produtos.length) {
    estado(container, vitrine.mensagemVazia);
    atualizarBotaoVitrine(tipo);
    return;
  }
  const fragment = document.createDocumentFragment();
  vitrine.produtos
    .slice(vitrine.inicio, vitrine.inicio + LIMITE_PRODUTOS_HOME)
    .forEach((produto) => {
      const card = criarCardProduto(produto);
      if (card) fragment.appendChild(card);
    });
  container.appendChild(fragment);
  atualizarBotaoVitrine(tipo);
}

function mostrarOutrosDaVitrine(tipo) {
  const vitrine = vitrinesRotativas[tipo];
  if (!vitrine || vitrine.produtos.length <= LIMITE_PRODUTOS_HOME) return;
  vitrine.inicio += LIMITE_PRODUTOS_HOME;
  if (vitrine.inicio >= vitrine.produtos.length) vitrine.inicio = 0;
  renderizarVitrineRotativa(tipo, vitrine.produtos, false);
}

function renderizarCategorias(produtos) {
  const container = document.getElementById('categoriasHomeGrid');
  if (!container) return;
  const categorias = CATEGORIAS_VORA
    .map((categoria) => ({ ...categoria, total: produtos.filter((produto) => correspondeCategoria(produto, categoria)).length }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'pt-AO'));

  // As categorias são navegação, não dependem de uma resposta momentânea do
  // catálogo. Assim não desaparecem durante uma sincronização da vitrine.
  container.innerHTML = categorias.map((categoria) => {
    const imagem = IMAGENS_CATEGORIA[categoria.id] || IMAGENS_CATEGORIA.outros;
    return `
      <a class="vora-home-category-card" href="categoria.html?cat=${encodeURIComponent(categoria.id)}" aria-label="Ver ${escapeHTML(categoria.label)}">
        <img class="vora-home-category-photo" src="${escapeHTML(imagem)}" alt="" loading="lazy" decoding="async">
        <strong>${escapeHTML(categoria.label)}</strong>
        <small>${categoria.total > 0 ? `${categoria.total} ${categoria.total === 1 ? 'produto publicado' : 'produtos publicados'}` : 'Explorar categoria'}</small>
      </a>`;
  }).join('');
}

function renderizarNovos(produtos) {
  // Continua a mostrar apenas produtos recentes, mas alterna quais aparecem
  // entre os lançamentos mais novos em cada nova abertura da página.
  const candidatosRecentes = [...produtos]
    .filter(produtoValido)
    .filter((produto) => dataProduto(produto) > 0)
    .sort((a, b) => dataProduto(b) - dataProduto(a))
    .slice(0, LIMITE_RECENTES_VARIAVEIS);
  const recentes = ordenarRotacaoVitrine(candidatosRecentes, 'novos');
  renderizarVitrineRotativa('novos', recentes);
}

function temDescontoReal(produto) {
  const atual = extrairValorNumerico(produto?.preco);
  const antigo = extrairValorNumerico(produto?.precoAntigo || produto?.preco_antigo);
  const desconto = String(produto?.desconto || '').trim();
  return atual > 0 && ((antigo > atual) || /\d/.test(desconto));
}

function renderizarOfertas(produtos) {
  const ofertas = ordenarRotacaoVitrine(produtos.filter(produtoValido).filter(temDescontoReal), 'ofertas');
  const section = document.querySelector('[aria-labelledby="tituloOfertasReais"]');
  if (!ofertas.length) {
    section?.remove();
    return;
  }
  renderizarVitrineRotativa('ofertas', ofertas);
}

function atualizarControloAnunciosBeneficio() {
  document.querySelectorAll('[data-benefit-ads-toggle]').forEach((botao) => {
    botao.textContent = anunciosBeneficioHome.pausado ? '▶ Retomar' : 'Ⅱ Pausar';
    botao.setAttribute('aria-label', anunciosBeneficioHome.pausado ? 'Retomar rotação dos produtos em destaque' : 'Pausar rotação dos produtos em destaque');
    botao.setAttribute('aria-pressed', String(anunciosBeneficioHome.pausado));
  });
}

function criarCartaoAnuncioBeneficio(produto) {
  const imagem = imagemProdutoSegura(produto?.imagens?.[0], '');
  if (!imagem) return '';
  return `<img class="vora-home-benefit-photo" src="${escapeHTML(imagem)}" alt="" loading="lazy" decoding="async">`;
}

function criarInformacaoAnuncioBeneficio(produto) {
  const preco = extrairValorNumerico(produto?.preco);
  const id = String(produto?.id || '');
  if (!id || !preco) return '';
  return `<span class="vora-home-benefit-product-copy"><small>PRODUTO EM DESTAQUE</small><strong>${escapeHTML(produto.nome || 'Produto')}</strong></span>
    <span class="vora-home-benefit-product-price">${escapeHTML(formatarMoeda(preco))}</span>
    <span class="vora-home-benefit-product-cta">Ver produto →</span>`;
}

function renderizarAnunciosBeneficio() {
  const comprador = document.getElementById('benefitBuyerAd');
  const vendedor = document.getElementById('benefitSellerAd');
  const produtoCompradorInfo = document.getElementById('benefitBuyerProduct');
  const produtoVendedorInfo = document.getElementById('benefitSellerProduct');
  const produtos = anunciosBeneficioHome.produtos;
  if (!comprador || !vendedor || !produtoCompradorInfo || !produtoVendedorInfo || !produtos.length) return;

  const produtoComprador = produtos[anunciosBeneficioHome.indice % produtos.length];
  const produtoVendedor = produtos.length > 1
    ? produtos[(anunciosBeneficioHome.indice + 1) % produtos.length]
    : null;
  const controlos = produtos.length > 1
    ? '<div class="vora-home-benefit-ad-controls"><button type="button" data-benefit-ads-toggle aria-pressed="false">Ⅱ Pausar</button></div>'
    : '';
  const cartaoComprador = criarCartaoAnuncioBeneficio(produtoComprador);
  comprador.innerHTML = cartaoComprador ? `${cartaoComprador}${controlos}` : '';
  comprador.hidden = !comprador.innerHTML;
  produtoCompradorInfo.href = `detalhe.html?id=${encodeURIComponent(produtoComprador.id)}`;
  produtoCompradorInfo.setAttribute('aria-label', `Ver ${produtoComprador.nome || 'produto'} por ${formatarMoeda(extrairValorNumerico(produtoComprador.preco))}`);
  produtoCompradorInfo.innerHTML = criarInformacaoAnuncioBeneficio(produtoComprador);
  produtoCompradorInfo.hidden = !produtoCompradorInfo.innerHTML;
  const cartaoVendedor = produtoVendedor ? criarCartaoAnuncioBeneficio(produtoVendedor) : '';
  vendedor.innerHTML = cartaoVendedor ? `${cartaoVendedor}${controlos}` : '';
  vendedor.hidden = !vendedor.innerHTML;
  if (produtoVendedor) {
    produtoVendedorInfo.href = `detalhe.html?id=${encodeURIComponent(produtoVendedor.id)}`;
    produtoVendedorInfo.setAttribute('aria-label', `Ver ${produtoVendedor.nome || 'produto'} por ${formatarMoeda(extrairValorNumerico(produtoVendedor.preco))}`);
    produtoVendedorInfo.innerHTML = criarInformacaoAnuncioBeneficio(produtoVendedor);
    produtoVendedorInfo.hidden = !produtoVendedorInfo.innerHTML;
  } else {
    produtoVendedorInfo.removeAttribute('href');
    produtoVendedorInfo.innerHTML = '';
    produtoVendedorInfo.hidden = true;
  }
  atualizarControloAnunciosBeneficio();
}

function iniciarAnunciosBeneficio(produtos) {
  const candidatos = ordenarRotacaoVitrine(
    produtos
      .filter(produtoValido)
      .filter((produto) => produto?.id && produto?.nome)
      .filter((produto) => extrairValorNumerico(produto?.preco) > 0)
      .filter((produto) => Boolean(imagemProdutoSegura(produto?.imagens?.[0], '')))
      .filter((produto, indice, lista) => lista.findIndex((item) => String(item.id) === String(produto.id)) === indice),
    'anuncios-beneficio-home'
  );
  anunciosBeneficioHome.produtos = candidatos;
  anunciosBeneficioHome.indice = 0;
  anunciosBeneficioHome.pausado = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;
  renderizarAnunciosBeneficio();

  if (anunciosBeneficioHome.intervalo) window.clearInterval(anunciosBeneficioHome.intervalo);
  anunciosBeneficioHome.intervalo = window.setInterval(() => {
    if (anunciosBeneficioHome.pausado || document.visibilityState === 'hidden' || candidatos.length < 2) return;
    anunciosBeneficioHome.indice = (anunciosBeneficioHome.indice + (candidatos.length === 2 ? 1 : 2)) % candidatos.length;
    renderizarAnunciosBeneficio();
  }, INTERVALO_ANUNCIOS_BENEFICIO_MS);
}

function ligarPesquisaHero() {
  const form = document.getElementById('heroBuscaForm');
  const hero = document.getElementById('heroCampoBusca');
  const principal = document.getElementById('campoBusca');
  if (!form || !hero || !principal) return;
  const sincronizar = () => {
    principal.value = hero.value;
    principal.dispatchEvent(new Event('input', { bubbles: true }));
  };
  hero.addEventListener('input', sincronizar);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    sincronizar();
    document.getElementById('gradeProdutos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    principal.focus({ preventScroll: true });
  });
}

function ligarControlesCategorias() {
  const section = document.getElementById('secao-categorias');
  const rail = document.getElementById('categoriasHomeGrid');
  if (!section || !rail) return;
  section.addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-category-scroll]');
    if (!botao) return;
    const direcao = Number(botao.dataset.categoryScroll) < 0 ? -1 : 1;
    rail.scrollBy({ left: direcao * Math.max(230, rail.clientWidth * 0.78), behavior: 'smooth' });
  });
}

function atualizarCtaAutenticacao(user) {
  const cta = document.getElementById('homeSellerCta');
  if (!cta) return;
  cta.textContent = user ? '🏪 Abrir área de vendedor' : '🏪 Quero vender na VORA';
}

async function iniciarHomepage() {
  void carregarAnunciosPatrocinados();
  ligarPesquisaHero();
  ligarControlesCategorias();
  document.getElementById('verOutrasOfertas')?.addEventListener('click', () => mostrarOutrosDaVitrine('ofertas'));
  document.getElementById('verOutrosNovos')?.addEventListener('click', () => mostrarOutrosDaVitrine('novos'));
  document.querySelector('.vora-home-two-columns')?.addEventListener('click', (evento) => {
    if (!evento.target.closest('[data-benefit-ads-toggle]')) return;
    anunciosBeneficioHome.pausado = !anunciosBeneficioHome.pausado;
    atualizarControloAnunciosBeneficio();
  });
  atualizarCtaAutenticacao(auth.currentUser);
  auth._listeners.add(atualizarCtaAutenticacao);
    // A navegação por categoria não depende da rede; ela aparece logo ao
    // abrir a página. Os cartões de ofertas/novidades são carregados apenas
    // ao aproximar-se dessas secções, sem disputar a ligação com o catálogo.
    renderizarCategorias([]);
    carregarProdutosHomepageQuandoNecessario();
}

function carregarProdutosHomepage() {
    if (produtosHomepagePromise) return produtosHomepagePromise;
    produtosHomepagePromise = carregarCatalogo({
        limite: 50,
        ordenacao: 'aleatorio',
        semente: sementeVitrines
    })
        .then((produtos) => {
            renderizarCategorias(produtos);
            renderizarNovos(produtos);
            renderizarOfertas(produtos);
            iniciarAnunciosBeneficio(produtos);
            return produtos;
        })
        .catch((error) => {
            produtosHomepagePromise = null;
            console.error('[VORA 313] Falha nas secções da homepage:', error);
            estado(document.getElementById('novosProdutosGrid'), 'Não foi possível carregar as novidades agora.', 'erro');
            document.querySelector('[aria-labelledby="tituloOfertasReais"]')?.remove();
            throw error;
        });
    return produtosHomepagePromise;
}

function carregarProdutosHomepageQuandoNecessario() {
    const secoes = [
        document.getElementById('ofertasReaisGrid')?.closest('section'),
        document.getElementById('novosProdutosGrid')?.closest('section')
    ].filter(Boolean);
    if (!secoes.length) return;

    const iniciar = () => { void carregarProdutosHomepage().catch(() => {}); };
    if (!('IntersectionObserver' in window)) {
        window.setTimeout(iniciar, 300);
        return;
    }
    const observador = new IntersectionObserver((entradas) => {
        if (!entradas.some((entrada) => entrada.isIntersecting)) return;
        observador.disconnect();
        iniciar();
    }, { rootMargin: '700px 0px' });
    secoes.forEach((secao) => observador.observe(secao));
}

document.addEventListener('DOMContentLoaded', iniciarHomepage, { once: true });
