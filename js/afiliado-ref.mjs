const CHAVE_ARMAZENAMENTO = 'vora313_afiliado_ref';
const DURACAO_ATRIBUICAO_MS = 30 * 24 * 60 * 60 * 1000;

export function normalizarCodigoAfiliado(valor) {
  const codigo = String(valor || '').trim().toUpperCase();
  return /^[A-Z0-9]{8,16}$/.test(codigo) ? codigo : '';
}

export function capturarCodigoAfiliado({ href = globalThis.location?.href, storage = globalThis.localStorage, now = Date.now() } = {}) {
  try {
    const codigo = normalizarCodigoAfiliado(new URL(href).searchParams.get('ref'));
    if (!codigo || !storage) return '';
    storage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify({ codigo, expiraEm: Number(now) + DURACAO_ATRIBUICAO_MS }));
    return codigo;
  } catch (_) {
    return '';
  }
}

export function obterCodigoAfiliado({ href = globalThis.location?.href, storage = globalThis.localStorage, now = Date.now() } = {}) {
  capturarCodigoAfiliado({ href, storage, now });
  try {
    const salvo = JSON.parse(storage?.getItem(CHAVE_ARMAZENAMENTO) || 'null');
    const codigo = normalizarCodigoAfiliado(salvo?.codigo);
    if (!codigo || !Number.isFinite(Number(salvo?.expiraEm)) || Number(salvo.expiraEm) <= Number(now)) {
      storage?.removeItem(CHAVE_ARMAZENAMENTO);
      return '';
    }
    return codigo;
  } catch (_) {
    return '';
  }
}
