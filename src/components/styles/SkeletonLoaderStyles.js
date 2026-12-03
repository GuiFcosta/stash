import { StyleSheet } from 'react-native';

export const skeletonStyles = StyleSheet.create({
    card: {
        padding: 15,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.2)',
        marginBottom: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    info: { flex: 1 },
    goalCard: {
        padding: 18,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.2)',
        marginBottom: 14,
    },
    goalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    header: {
        padding: 20,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.2)',
        alignItems: 'flex-start',
    },
});
