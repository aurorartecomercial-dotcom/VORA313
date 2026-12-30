import { calcularPlanoFrete } from './assinatura-frete.mjs';

const ids = ['freteMensalidade', 'freteEntregas', 'freteMedio'];
const moeda = (valor) => `${Number(valor || 0).toLocaleString('pt-AO', { maximumFractionDigits: 2 })} Kz`;

function atualizarSimulacao() {
  const [mensalidadeAoa, entregasMes, freteMedioAoa] = ids.map((id) => document.getElementById(id).value);
  const resultado = calcularPlanoFrete({ mensalidadeAoa, entregasMes, freteMedioAoa });
  const erro = document.getElementById('freteErro');
  if (!resultado.valido) {
    erro.textContent = resultado.erro;
    document.getElementById('freteEstimado').textContent = '—';
    document.getElementById('freteSaldo').textContent = '—';
    document.getElementById('freteEquilibrio').textContent = '—';
    document.getElementById('freteConclusao').textContent = '';
    return;
  }
  erro.textContent = '';
  document.getElementById('freteEstimado').textContent = moeda(resultado.freteEstimadoAoa);
  document.getElementById('freteSaldo').textContent = `${resultado.saldoDepoisDaMensalidadeAoa >= 0 ? '+' : '−'}${moeda(Math.abs(resultado.saldoDepoisDaMensalidadeAoa))}`;
  document.getElementById('freteEquilibrio').textContent = resultado.entregasParaEquilibrio == null ? 'Sem frete' : String(resultado.entregasParaEquilibrio);
  document.getElementById('freteConclusao').textContent = resultado.vantagemEstimada
    ? 'Com estes valores, o frete estimado supera a mensalidade. É uma comparação hipotética.'
    : 'Com estes valores, a mensalidade não é coberta pelo frete estimado. É uma comparação hipotética.';
}

ids.forEach((id) => document.getElementById(id).addEventListener('input', atualizarSimulacao));
atualizarSimulacao();
