export function calcularPlanoFrete({ mensalidadeAoa, entregasMes, freteMedioAoa }) {
  if ([mensalidadeAoa, entregasMes, freteMedioAoa].some((valor) => String(valor ?? '').trim() === '')) {
    return { valido: false, erro: 'Preencha os três valores para ver a simulação.' };
  }
  const mensalidade = Number(mensalidadeAoa);
  const entregas = Number(entregasMes);
  const frete = Number(freteMedioAoa);
  if (!Number.isFinite(mensalidade) || mensalidade < 0 || mensalidade > 1000000) return { valido: false, erro: 'A mensalidade deve ficar entre 0 e 1.000.000 Kz.' };
  if (!Number.isInteger(entregas) || entregas < 0 || entregas > 100) return { valido: false, erro: 'O número de entregas deve ficar entre 0 e 100.' };
  if (!Number.isFinite(frete) || frete < 0 || frete > 1000000) return { valido: false, erro: 'O frete médio deve ficar entre 0 e 1.000.000 Kz.' };
  const valorFrete = Math.round(entregas * frete * 100) / 100;
  const saldo = Math.round((valorFrete - mensalidade) * 100) / 100;
  return {
    valido: true,
    freteEstimadoAoa: valorFrete,
    saldoDepoisDaMensalidadeAoa: saldo,
    entregasParaEquilibrio: frete > 0 ? Math.ceil(mensalidade / frete) : null,
    vantagemEstimada: saldo > 0
  };
}
