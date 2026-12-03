import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
    card: {
        padding: 15,
        borderRadius: 16,
        marginBottom: 10,
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
        elevation: 2,
    },
    iconContainer: {
        width: 42,
        height: 42,
        borderRadius: 999,
        borderWidth: 0,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    info: {
        flex: 1,
        marginRight: 8,
    },
    loja: {
        fontSize: 14.5,
        fontFamily: 'Inter_600SemiBold',
        letterSpacing: -0.1,
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
        flexWrap: 'wrap',
        gap: 6,
    },
    categoriaBadge: {
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderWidth: 0,
        borderRadius: 999,
    },
    categoriaBadgeText: {
        fontSize: 10.5,
        fontFamily: 'Inter_600SemiBold',
        letterSpacing: 0.1,
    },
    detalhe: {
        fontSize: 11.5,
        fontFamily: 'Inter_400Regular',
    },
    valorBox: {
        alignItems: 'flex-end',
    },
    valor: {
        fontSize: 15.5,
        fontFamily: 'SpaceGrotesk_700Bold',
        letterSpacing: -0.3,
        fontVariant: ['tabular-nums'],
    },
    metodoLabel: {
        fontSize: 10,
        fontFamily: 'Inter_500Medium',
        letterSpacing: 0.2,
        marginTop: 2,
    },
});
