const MAX_PESO_KG = 10000;
const MAX_DIMENSAO_CM = 5000;

export function validarPacote(itens) {
  if (!Array.isArray(itens) || itens.length < 1 || itens.length > 30) {
    throw new Error('O pacote deve conter entre 1 e 30 linhas de produto.');
  }
  return itens.map((item) => {
    const quantidade = Number(item.quantidade);
    const pesoKg = Number(item.pesoKg ?? item.peso_kg ?? 0.5);
    const comprimentoCm = Number(item.comprimentoCm ?? item.comprimento_cm ?? 0);
    const larguraCm = Number(item.larguraCm ?? item.largura_cm ?? 0);
    const alturaCm = Number(item.alturaCm ?? item.altura_cm ?? 0);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 100) {
      throw new Error('A quantidade do pacote é inválida.');
    }
    if (!Number.isFinite(pesoKg) || pesoKg <= 0 || pesoKg > MAX_PESO_KG) {
      throw new Error('O peso do produto é inválido.');
    }
    for (const [nome, valor] of [['comprimento', comprimentoCm], ['largura', larguraCm], ['altura', alturaCm]]) {
      if (!Number.isFinite(valor) || valor < 0 || valor > MAX_DIMENSAO_CM) {
        throw new Error(`A dimensão ${nome} é inválida.`);
      }
    }
    const dimensoesConhecidas = comprimentoCm > 0 && larguraCm > 0 && alturaCm > 0;
    return {
      quantidade,
      pesoKg,
      comprimentoCm,
      larguraCm,
      alturaCm,
      dimensoesConhecidas
    };
  });
}

export function calcularPacote(itens, divisorVolumetrico = 5000) {
  const pacote = validarPacote(itens);
  const divisor = Number(divisorVolumetrico);
  if (!Number.isFinite(divisor) || divisor < 1 || divisor > 1000000) {
    throw new Error('O divisor volumétrico é inválido.');
  }
  const pesoFisicoKg = pacote.reduce((soma, item) => soma + item.pesoKg * item.quantidade, 0);
  const volumeCm3 = pacote.reduce((soma, item) => {
    if (!item.dimensoesConhecidas) return soma;
    return soma + item.comprimentoCm * item.larguraCm * item.alturaCm * item.quantidade;
  }, 0);
  const pesoVolumetricoKg = volumeCm3 / divisor;
  const pesoCobravelKg = Math.max(pesoFisicoKg, pesoVolumetricoKg);
  return {
    pesoFisicoKg: arredondar(pesoFisicoKg, 3),
    pesoVolumetricoKg: arredondar(pesoVolumetricoKg, 3),
    pesoCobravelKg: arredondar(pesoCobravelKg, 3),
    volumeCm3: Math.round(volumeCm3),
    dimensoesParciais: pacote.some((item) => !item.dimensoesConhecidas)
  };
}

export function calcularFrete(tarifa, itens, modalidade = 'padrao') {
  if (!tarifa || tarifa.ativo === false) throw new Error('Esta zona ainda não tem entrega disponível.');
  const modalidadeSegura = String(modalidade || 'padrao').toLowerCase();
  if (!['full', 'flex', 'padrao'].includes(modalidadeSegura)) throw new Error('Modalidade de envio inválida.');
  const habilitado = modalidadeSegura === 'full'
    ? tarifa.full_ativo
    : modalidadeSegura === 'flex'
      ? tarifa.flex_ativo
      : tarifa.padrao_ativo !== false;
  if (!habilitado) throw new Error(`A modalidade ${modalidadeSegura} não está disponível nesta zona.`);

  const pacote = calcularPacote(itens, tarifa.divisor_volumetrico);
  const pesoIncluido = Math.max(0, Number(tarifa.peso_incluido_kg || 0));
  const kgExcedentes = Math.max(0, pacote.pesoCobravelKg - pesoIncluido);
  const taxaKg = modalidadeSegura === 'flex'
    ? Number(tarifa.taxa_flex_por_kg_aoa ?? tarifa.taxa_por_kg_aoa ?? 0)
    : Number(tarifa.taxa_por_kg_aoa || 0);
  const adicional = modalidadeSegura === 'flex' ? Number(tarifa.adicional_flex_aoa || 0) : 0;
  const base = modalidadeSegura === 'full'
    ? Number(tarifa.taxa_full_base_aoa ?? tarifa.taxa_base_aoa)
    : modalidadeSegura === 'flex'
      ? Number(tarifa.taxa_flex_base_aoa ?? tarifa.taxa_base_aoa)
      : Number(tarifa.taxa_base_aoa);
  if ([base, taxaKg, adicional].some((valor) => !Number.isFinite(valor) || valor < 0)) {
    throw new Error('O tarifário desta zona está inválido.');
  }
  const valor = Math.round((base + adicional + kgExcedentes * taxaKg) * 100) / 100;
  const prazo = modalidadeSegura === 'flex'
    ? String(tarifa.prazo_flex || 'No mesmo dia · modalidade simulada')
    : modalidadeSegura === 'full'
      ? String(tarifa.prazo_full || 'Prazo a confirmar pelo centro logístico')
      : String(tarifa.prazo_padrao || 'Prazo a confirmar');
  return { valor, modalidade: modalidadeSegura, prazo, ...pacote };
}

export function transicaoEnvioPermitida(estadoAtual, estadoNovo) {
  const transicoes = {
    pago: ['preparacao'],
    preparacao: ['enviado'],
    enviado: ['em_transito', 'entregue'],
    em_transito: ['entregue'],
    entregue: [],
    devolvido: []
  };
  return (transicoes[String(estadoAtual || '')] || []).includes(String(estadoNovo || ''));
}

function arredondar(valor, casas) {
  const escala = 10 ** casas;
  return Math.round((valor + Number.EPSILON) * escala) / escala;
}
