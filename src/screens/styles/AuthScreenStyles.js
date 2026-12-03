import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
        paddingHorizontal: 24,
        paddingVertical: 20,
    },
    scrollContentTeclado: {
        justifyContent: 'flex-start',
        paddingTop: 12,
    },
    brandingBox: {
        alignItems: 'center',
        marginBottom: 28,
    },
    brandingBoxCompact: {
        marginBottom: 12,
    },
    logoImage: {
        width: 72,
        height: 72,
        borderRadius: 20,
        marginBottom: 14,
    },
    logoImageCompact: {
        width: 44,
        height: 44,
        borderRadius: 12,
        marginBottom: 6,
    },
    appTitle: {
        fontSize: 32,
        fontFamily: 'SpaceGrotesk_700Bold',
        letterSpacing: -0.8,
    },
    appTitleCompact: {
        fontSize: 24,
        letterSpacing: -0.5,
    },
    appSubtitle: {
        fontSize: 14,
        fontFamily: 'Inter_400Regular',
        marginTop: 6,
        textAlign: 'center',
        lineHeight: 20,
    },
    tabContainer: {
        flexDirection: 'row',
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.25)',
        padding: 4,
        marginBottom: 22,
    },
    tabButton: {
        flex: 1,
        paddingVertical: 11,
        borderRadius: 999,
        alignItems: 'center',
    },
    tabButtonAtivo: {
        borderWidth: 0,
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
        elevation: 2,
    },
    tabTexto: {
        fontSize: 13.5,
        fontFamily: 'Inter_600SemiBold',
        letterSpacing: 0,
    },
    tabTextoAtivo: {
        fontFamily: 'Inter_600SemiBold',
    },
    formBox: {
        gap: 6,
    },
    inputLabel: {
        fontSize: 12.5,
        fontFamily: 'Inter_500Medium',
        marginTop: 10,
        marginBottom: 4,
    },
    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        paddingHorizontal: 14,
        height: 52,
        borderWidth: 1,
    },
    input: {
        flex: 1,
        fontSize: 15,
        fontFamily: 'Inter_400Regular',
    },
    dicaTexto: {
        fontSize: 12.5,
        fontFamily: 'Inter_400Regular',
        marginTop: 6,
        marginBottom: 8,
        lineHeight: 18,
    },
    btnSubmit: {
        height: 54,
        borderRadius: 999,
        borderWidth: 0,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 20,
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 12,
        elevation: 4,
    },
    btnSubmitTexto: {
        color: '#FFFFFF',
        fontSize: 15,
        fontFamily: 'Inter_600SemiBold',
        letterSpacing: 0.1,
    },
});
