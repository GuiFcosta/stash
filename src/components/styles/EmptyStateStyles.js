import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
    container: {
        alignItems: 'center',
        paddingVertical: 36,
        paddingHorizontal: 20,
    },
    iconCircle: {
        width: 68,
        height: 68,
        borderRadius: 999,
        borderWidth: 0,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 16,
    },
    title: {
        fontSize: 16,
        fontFamily: 'SpaceGrotesk_700Bold',
        letterSpacing: -0.2,
        textAlign: 'center',
        marginBottom: 6,
    },
    subtitle: {
        fontSize: 13.5,
        fontFamily: 'Inter_400Regular',
        textAlign: 'center',
        lineHeight: 20,
    },
    actionContainer: {
        marginTop: 18,
    },
});
