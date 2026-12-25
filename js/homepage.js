import { carregarCatalogo, criarCardProduto } from './catalogo.js?v=10-vitrines-rotativas';
import { CATEGORIAS_VORA } from './categorias-vora.js';
import { auth } from './config.js';
import { extrairValorNumerico, escapeHTML } from './utils.js';

const LIMITE_PRODUTOS_HOME = 8;
const LIMITE_RECENTES_VARIAVEIS = 24;
let produtosHomepagePromise = null;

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

function renderizarCategorias(produtos) {
  const container = document.getElementById('categoriasHomeGrid');
  if (!container) return;
  const categorias = CATEGORIAS_VORA
    .map((categoria) => ({ ...categoria, total: produtos.filter((produto) => correspondeCategoria(produto, categoria)).length }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'pt-AO'));

  // As categorias são navegação, não dependem de uma resposta momentânea do
  // catálogo. Assim não desaparecem durante uma sincronização da vitrine.
  container.innerHTML = categorias.map((categoria) => `
    <a class="vora-home-category-card" href="categoria.html?cat=${encodeURIComponent(categoria.id)}" aria-label="Ver ${escapeHTML(categoria.label)}">
      <span class="vora-home-category-icon" aria-hidden="true">${categoria.icon}</span>
      <strong>${escapeHTML(categoria.label)}</strong>
      <small>${categoria.total > 0 ? `${categoria.total} ${categoria.total === 1 ? 'produto publicado' : 'produtos publicados'}` : 'Explorar categoria'}</small>
    </a>`).join('');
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
  renderizarCards(document.getElementById('novosProdutosGrid'), recentes, 'Ainda não existem produtos com data de publicação disponível.');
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
  renderizarCards(document.getElementById('ofertasReaisGrid'), ofertas, 'Não existem ofertas publicadas neste momento.');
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

function atualizarCtaAutenticacao(user) {
  const cta = document.getElementById('homeSellerCta');
  if (!cta) return;
  cta.textContent = user ? '🏪 Abrir área de vendedor' : '🏪 Quero vender na VORA';
}

async function iniciarHomepage() {
  ligarPesquisaHero();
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
