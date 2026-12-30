import { supabase, auth, functions } from './config.js';
import { httpsCallable, onAuthStateChanged } from './supabase-compat.js';

const authPanel = document.getElementById('affiliateAuth');
const dashboard = document.getElementById('affiliateDashboard');
const authStatus = document.getElementById('affiliateAuthStatus');
const dashboardStatus = document.getElementById('affiliateDashboardStatus');
const form = document.getElementById('affiliateForm');
const buttons = [...document.querySelectorAll('[data-auth-action]')];

const moedaAOA = (valor) => `${Number(valor || 0).toLocaleString('pt-AO', { maximumFractionDigits: 2 })} Kz`;
const dataAO = (valor) => {
  const data = valor ? new Date(valor) : null;
  return data && !Number.isNaN(data.getTime()) ? new Intl.DateTimeFormat('pt-AO', { dateStyle: 'medium' }).format(data) : '—';
};
const estadoComissao = (estado) => ({
  pendente: 'À espera da entrega', retido: 'Retido · 72 h', disponivel: 'Disponível', cancelado: 'Cancelado'
})[estado] || 'Em processamento';

function definirModo(autenticado) {
  authPanel.hidden = autenticado;
  dashboard.hidden = !autenticado;
}

function mostrarComissoes(lista) {
  const corpo = document.getElementById('affiliateCommissions');
  corpo.replaceChildren();
  if (!lista.length) {
    const linha = document.createElement('tr');
    const celula = document.createElement('td');
    celula.colSpan = 4;
    celula.textContent = 'Ainda não há comissões atribuídas. Partilhe a sua ligação para começar.';
    linha.append(celula);
    corpo.append(linha);
    return;
  }
  for (const item of lista) {
    const linha = document.createElement('tr');
    for (const texto of [String(item.vendaId || '').slice(0, 12) || 'Pedido', dataAO(item.criadoEm), moedaAOA(item.valorAoa)]) {
      const celula = document.createElement('td');
      celula.textContent = texto;
      linha.append(celula);
    }
    const estado = document.createElement('td');
    const selo = document.createElement('span');
    selo.className = 'affiliate-badge';
    selo.textContent = estadoComissao(item.estado);
    estado.append(selo);
    linha.append(estado);
    corpo.append(linha);
  }
}

async function carregarPainel(user) {
  const autenticado = Boolean(user && !user.is_anonymous);
  definirModo(autenticado);
  if (!autenticado) {
    if (user?.is_anonymous) authStatus.textContent = 'A sessão de convidado não pode aderir. Entre com uma conta de e-mail.';
    return;
  }
  authStatus.textContent = '';
  dashboardStatus.textContent = '';
  document.getElementById('affiliateAccount').textContent = user.email || 'Conta autenticada';
  const botao = document.getElementById('affiliateCopy');
  botao.disabled = true;
  try {
    const obterDashboard = httpsCallable(functions, 'obterDashboardAfiliado');
    const resposta = await obterDashboard({});
    const dados = resposta.data || {};
    const link = new URL('index.html', window.location.href);
    link.searchParams.set('ref', dados.codigo || '');
    document.getElementById('affiliateLink').value = link.toString();
    document.getElementById('affiliateCode').textContent = dados.codigo || '—';
    document.getElementById('affiliateRate').textContent = `${Number(dados.percentual || 0)}%`;
    document.getElementById('affiliateSales').textContent = Number(dados.vendasAtribuidas || 0).toLocaleString('pt-AO');
    document.getElementById('affiliatePending').textContent = moedaAOA(dados.comissaoPendente);
    document.getElementById('affiliateHeld').textContent = moedaAOA(dados.comissaoRetida);
    document.getElementById('affiliateAvailable').textContent = moedaAOA(dados.comissaoDisponivel);
    if (dados.aviso) document.getElementById('affiliateNotice').textContent = dados.aviso;
    mostrarComissoes(Array.isArray(dados.comissoes) ? dados.comissoes : []);
  } catch (error) {
    console.error('[VORA afiliados] Falha ao carregar painel:', error);
    dashboardStatus.textContent = error?.message || 'Não foi possível carregar o painel. Tente novamente.';
    dashboardStatus.setAttribute('role', 'alert');
  } finally {
    botao.disabled = false;
  }
}

onAuthStateChanged(auth, (user) => { void carregarPainel(user); });

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  await autenticar('login');
});
buttons.forEach((button) => button.addEventListener('click', () => { void autenticar(button.dataset.authAction); }));

async function autenticar(acao) {
  const email = document.getElementById('affiliateEmail').value.trim();
  const password = document.getElementById('affiliatePassword').value;
  if (!email || password.length < 8) {
    authStatus.textContent = 'Introduza um e-mail válido e uma palavra-passe com pelo menos 8 caracteres.';
    return;
  }
  buttons.forEach((button) => { button.disabled = true; });
  authStatus.textContent = acao === 'signup' ? 'A criar a conta…' : 'A entrar…';
  try {
    const resultado = acao === 'signup'
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    if (resultado.error) throw resultado.error;
    const user = resultado.data.user || resultado.data.session?.user || null;
    if (acao === 'signup' && !resultado.data.session) {
      authStatus.textContent = 'Conta criada. Confirme o e-mail e depois entre para abrir o painel.';
    } else {
      await carregarPainel(user);
    }
  } catch (error) {
    authStatus.textContent = error?.message || 'Não foi possível autenticar esta conta.';
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

document.getElementById('affiliateCopy').addEventListener('click', async () => {
  const campo = document.getElementById('affiliateLink');
  try {
    await navigator.clipboard.writeText(campo.value);
    dashboardStatus.textContent = 'Ligação copiada.';
  } catch (_) {
    campo.select();
    dashboardStatus.textContent = document.execCommand('copy')
      ? 'Ligação copiada.' : 'Seleccione e copie a ligação manualmente.';
  }
});

document.getElementById('affiliateLogout').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();
  if (error) dashboardStatus.textContent = error.message || 'Não foi possível terminar sessão.';
  else carregarPainel(null);
});
