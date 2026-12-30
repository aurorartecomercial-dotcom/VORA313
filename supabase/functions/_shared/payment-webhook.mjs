const encoder = new TextEncoder();

export async function assinarPayloadHmac(payload, secret) {
  const chave = await crypto.subtle.importKey(
    'raw', encoder.encode(String(secret || '')),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const assinatura = new Uint8Array(await crypto.subtle.sign('HMAC', chave, encoder.encode(String(payload || ''))));
  return `sha256=${Array.from(assinatura, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export async function validarAssinaturaHmac(payload, assinaturaRecebida, secret) {
  if (!secret || typeof assinaturaRecebida !== 'string') return false;
  const recebida = assinaturaRecebida.trim().toLowerCase();
  if (!/^sha256=[0-9a-f]{64}$/.test(recebida)) return false;
  const esperada = await assinarPayloadHmac(payload, secret);
  let diferenca = 0;
  for (let indice = 0; indice < esperada.length; indice += 1) {
    diferenca |= esperada.charCodeAt(indice) ^ recebida.charCodeAt(indice);
  }
  return diferenca === 0;
}
