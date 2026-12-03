// ── Paleta de cores do Stash (Modern Fintech: Carbon & Emerald) ──
// Tema claro e escuro com tokens semânticos para toda a aplicação.

export const lightColors = {
    // Fundos
    background: '#F4F6F9',
    cardBg: '#FFFFFF',
    inputBg: '#F1F5F9',
    chipBg: '#EEF2F6',

    // Texto
    textDark: '#111827',
    textMuted: '#4B5563',
    textLight: '#6B7280',
    textDisabled: '#9CA3AF',

    // Marca / Acento (Carbon & Emerald)
    primary: '#111827',
    primaryLight: '#10B981',
    primarySoft: '#D1FAE5',

    // Semânticos
    danger: '#EF4444',
    dangerSoft: '#FEE2E2',
    success: '#10B981',
    successSoft: '#D1FAE5',
    warning: '#F59E0B',
    warningSoft: '#FEF3C7',

    // Bordas e separadores (Superfícies suaves estilo fintech)
    border: '#E5E7EB',
    borderSubtle: '#F1F5F9',
    shadowColor: '#0F172A',
    trackBg: '#E5E7EB',      // Fundo de barras de progresso

    // Header
    headerBg: '#F4F6F9',
    headerText: '#111827',
    headerSubtext: '#6B7280',
    headerAccent: '#10B981',

    // Modal
    modalFundo: 'rgba(15, 23, 42, 0.45)',
    modalContent: '#FFFFFF',

    // Cores para cards especiais (poupança / resgate)
    savingsBorder: '#A7F3D0',
    savingsBg: '#ECFDF5',
    refundBorder: '#A7F3D0',
    refundBg: '#F0FDF4',

    // Ícones com fundo translúcido
    iconExpenseBg: 'rgba(17, 24, 39, 0.06)',
    iconSavingsBg: 'rgba(16, 185, 129, 0.14)',
    iconRefundBg: 'rgba(5, 150, 105, 0.14)',
};

export const darkColors = {
    // Fundos
    background: '#0B0F19',
    cardBg: '#111827',
    inputBg: '#1F2937',
    chipBg: '#1F2937',

    // Texto
    textDark: '#F9FAFB',
    textMuted: '#D1D5DB',
    textLight: '#9CA3AF',
    textDisabled: '#6B7280',

    // Marca / Acento
    primary: '#10B981',
    primaryLight: '#34D399',
    primarySoft: 'rgba(16, 185, 129, 0.16)',

    // Semânticos
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.14)',
    success: '#34D399',
    successSoft: 'rgba(52, 211, 153, 0.14)',
    warning: '#FBBF24',
    warningSoft: 'rgba(251, 191, 36, 0.14)',

    // Bordas e separadores
    border: '#1F2937',
    borderSubtle: '#1E293B',
    shadowColor: '#000000',
    trackBg: '#1F2937',        // Fundo de barras de progresso (visível em dark)

    // Header
    headerBg: '#0B0F19',
    headerText: '#F9FAFB',
    headerSubtext: '#9CA3AF',
    headerAccent: '#34D399',

    // Modal
    modalFundo: 'rgba(0, 0, 0, 0.72)',
    modalContent: '#111827',

    // Cores para cards especiais (poupança / resgate)
    savingsBorder: '#065F46',
    savingsBg: '#064E3B',
    refundBorder: '#065F46',
    refundBg: '#022C22',

    // Ícones com fundo translúcido
    iconExpenseBg: 'rgba(248, 113, 113, 0.14)',
    iconSavingsBg: 'rgba(52, 211, 153, 0.14)',
    iconRefundBg: 'rgba(16, 185, 129, 0.14)',
};

// ── Cores de categorias (partilhadas, bom contraste em ambos os modos) ──
export const CATEGORY_COLORS = [
    '#059669', '#0D9488', '#D97706', '#4F46E5',
    '#E11D48', '#2563EB', '#7C3AED', '#475569',
];

// Exportação para compatibilidade com imports diretos (evitar)
// Usar sempre useTheme() nos componentes.
export const Colors = lightColors;
