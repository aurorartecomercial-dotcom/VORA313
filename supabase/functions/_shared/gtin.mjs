export function normalizarGtin(valor) {
  const bruto = String(valor ?? '').trim();
  if (!bruto) return null;
  const gtin = bruto.replace(/[\s-]/g, '');
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(gtin)) {
    throw new Error('GTIN deve ter 8, 12, 13 ou 14 algarismos.');
  }
  let soma = 0;
  let peso = 3;
  for (let indice = gtin.length - 2; indice >= 0; indice -= 1) {
    soma += Number(gtin[indice]) * peso;
    peso = peso === 3 ? 1 : 3;
  }
  if ((10 - (soma % 10)) % 10 !== Number(gtin.at(-1))) {
    throw new Error('O dígito de controlo do GTIN não é válido.');
  }
  return gtin;
}
