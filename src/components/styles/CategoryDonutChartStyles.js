import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
    totalBox: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderWidth: 1,
        borderRadius: 14,
        marginBottom: 16,
    },
    totalBoxLabel: {
        fontSize: 12,
        fontFamily: 'Inter_500Medium',
        letterSpacing: 0.1,
    },
    totalBoxValue: {
        fontSize: 17,
        fontFamily: 'SpaceGrotesk_700Bold',
        fontVariant: ['tabular-nums'],
    },
    totalBoxRubricas: {
        fontSize: 12,
        fontFamily: 'Inter_500Medium',
    },
    legenda: {
        gap: 14,
    },
    blocoCategoria: {
        gap: 6,
    },
    linhaLegenda: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    leftRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
    },
    rightRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    corLegenda: {
        width: 10,
        height: 10,
        borderRadius: 999,
        marginRight: 8,
    },
    nomeCategoria: {
        fontSize: 13.5,
        fontFamily: 'Inter_600SemiBold',
    },
    valorCategoria: {
        fontSize: 13.5,
        fontFamily: 'Inter_600SemiBold',
        fontVariant: ['tabular-nums'],
    },
    limiteTexto: {
        fontSize: 12,
        fontFamily: 'Inter_400Regular',
        fontVariant: ['tabular-nums'],
    },
    pctBadge: {
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderWidth: 0,
        borderRadius: 999,
        marginLeft: 2,
    },
    pctBadgeText: {
        fontSize: 10.5,
        fontFamily: 'Inter_600SemiBold',
        fontVariant: ['tabular-nums'],
    },
    barraFundo: {
        height: 8,
        borderRadius: 999,
        borderWidth: 0,
        overflow: 'hidden',
        padding: 0,
    },
    barraProgresso: {
        height: '100%',
        borderRadius: 999,
    },
    semDados: {
        fontFamily: 'Inter_400Regular',
        fontSize: 13,
        textAlign: 'center',
        paddingVertical: 20,
    },
});
