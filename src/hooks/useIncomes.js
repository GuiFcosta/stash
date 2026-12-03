import { useState, useEffect } from 'react';
import { collection, addDoc, query, where, onSnapshot, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../services/Firebase';
import { chaveDoMes } from '../utils/Month';
import { obterTimestamp } from '../utils/Calculations';
import * as Haptics from 'expo-haptics';

/**
 * Hook para gerir entradas de dinheiro (salários, extras, vendas, reembolsos) em tempo real no Firestore.
 */
export function useIncomes(familyId, mesSelecionado) {
    const [entradas, setEntradas] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState(null);

    useEffect(() => {
        if (!familyId) {
            setEntradas([]);
            setCarregando(false);
            return;
        }

        setCarregando(true);
        const q = query(
            collection(db, 'entradas'),
            where('familyId', '==', familyId),
            where('mesReferencia', '==', chaveDoMes(mesSelecionado))
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const itens = snapshot.docs.map(docItem => ({
                id: docItem.id,
                ...docItem.data(),
                tipo: 'entrada',
            }));
            itens.sort((a, b) => obterTimestamp(b) - obterTimestamp(a));
            setEntradas(itens);
            setCarregando(false);
        }, (error) => {
            console.error("Erro ao carregar entradas:", error);
            setErro(error);
            setCarregando(false);
        });

        return () => unsubscribe();
    }, [familyId, mesSelecionado]);

    const adicionarEntrada = async (entradaData) => {
        try {
            const docRef = await addDoc(collection(db, 'entradas'), {
                ...entradaData,
                timestamp: entradaData.timestamp || Date.now()
            });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            return docRef.id;
        } catch (error) {
            console.error("Erro ao adicionar entrada:", error);
            throw error;
        }
    };

    const editarEntrada = async (id, dadosAtualizados) => {
        try {
            await updateDoc(doc(db, 'entradas', id), dadosAtualizados);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            return true;
        } catch (error) {
            console.error("Erro ao editar entrada:", error);
            throw error;
        }
    };

    const eliminarEntrada = async (id) => {
        try {
            await deleteDoc(doc(db, 'entradas', id));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            return true;
        } catch (error) {
            console.error("Erro ao apagar entrada:", error);
            throw error;
        }
    };

    return {
        entradas,
        carregando,
        erro,
        adicionarEntrada,
        editarEntrada,
        eliminarEntrada
    };
}
