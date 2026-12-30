// ============================================================
// FASE 4 - ESCALA INTERNACIONAL (PAGAMENTOS, LOGÍSTICA, EMAIL, BACKUP)
// ============================================================
import { db, CONFIG } from './config.js';
import { collection, getDocs, doc, updateDoc } from './supabase-compat.js';
import { mostrarToast } from './utils.js';
import { calcularFrete, calcularPesoTotal } from './transportadoras.js';
export { calcularFrete, calcularPesoTotal };

// --- 1. PAGAMENTO COM CARTÃO ---
// Pagamentos são processados exclusivamente por Cloud Functions.
export async function iniciarPagamentoCartao() {
    throw new Error('Use o fluxo de pagamento do checkout; credenciais de pagamento não ficam no navegador.');
}

// --- 3. EMAIL (EmailJS) ---
export async function enviarEmailConfirmacao(dados) {
    try {
        // Simulação (implementar com EmailJS ou Edge Function)
        console.info('Confirmação de pedido preparada para envio.');
        return true;
    } catch (e) {
        console.error('Erro ao enviar email:', e);
        return false;
    }
}

// --- 4. BACKUP ---
export async function exportarBackupCompleto() {
    try {
        const [produtos, vendas, clientes, cupons] = await Promise.all([
            getDocs(collection(db, 'produtos')),
            getDocs(collection(db, 'vendas')),
            getDocs(collection(db, 'clientes')),
            getDocs(collection(db, 'cupons'))
        ]);

        const data = {
            exportadoEm: new Date().toISOString(),
            produtos: produtos.docs.map(d => d.data()),
            vendas: vendas.docs.map(d => d.data()),
            clientes: clientes.docs.map(d => d.data()),
            cupons: cupons.docs.map(d => d.data())
        };

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `VORA313_Backup_${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
        mostrarToast('Backup exportado com sucesso!', 'sucesso');
    } catch (e) {
        console.error('Erro no backup:', e);
        mostrarToast('Erro ao exportar backup.', 'info');
    }
}

// --- 5. RELATÓRIOS AVANÇADOS ---
export function gerarRelatorioVendasPeriodo(inicio, fim) {
    // Esta função seria chamada no admin-vendas.js
    console.info('Relatório administrativo solicitado.');
}
