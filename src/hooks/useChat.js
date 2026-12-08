import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
    collection,
    query,
    where,
    onSnapshot,
    doc,
    getDoc,
    setDoc,
    addDoc,
    deleteDoc,
    updateDoc,
    writeBatch,
} from 'firebase/firestore';
import * as Haptics from 'expo-haptics';
import { db } from '../services/Firebase';
import { enviarMensagemAssistente } from '../services/ChatApiService';

export function useChat(uid, familyId) {
    const [mensagensRemotas, setMensagensRemotas] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [aProcessar, setAProcessar] = useState(false);
    const [mensagemOtimista, setMensagemOtimista] = useState(null);
    const [respostaRecente, setRespostaRecente] = useState(null);

    // Mapas em tempo real dos movimentos existentes no orçamento (para detetar edições/remoções feitas na Home)
    const [mapaGastos, setMapaGastos] = useState(() => new Map());
    const [mapaEntradas, setMapaEntradas] = useState(() => new Map());
    const [gastosSincronizados, setGastosSincronizados] = useState(false);
    const [entradasSincronizadas, setEntradasSincronizadas] = useState(false);

    const vistosAtivosRef = useRef(new Set());
    const sincronizadosExternosRef = useRef(new Set());

    // 1. Escuta mensagens do chat do utilizador
    useEffect(() => {
        if (!uid || !familyId) {
            setMensagensRemotas([]);
            setCarregando(false);
            return;
        }

        setCarregando(true);
        const consulta = query(
            collection(db, 'chat_mensagens'),
            where('uid', '==', uid),
            where('familyId', '==', familyId)
        );

        const unsubscribe = onSnapshot(
            consulta,
            (snapshot) => {
                const lista = snapshot.docs.map((d) => ({
                    id: d.id,
                    ...d.data(),
                }));
                lista.sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
                setMensagensRemotas(lista);
                setCarregando(false);
            },
            (err) => {
                console.error('Erro ao escutar mensagens do chat:', err);
                setCarregando(false);
            }
        );

        return () => unsubscribe();
    }, [uid, familyId]);

    // 2. Escuta em tempo real gastos_variaveis e entradas da família para reconciliar cartões do chat com a Home
    useEffect(() => {
        if (!familyId) {
            setMapaGastos(new Map());
            setMapaEntradas(new Map());
            setGastosSincronizados(false);
            setEntradasSincronizadas(false);
            return;
        }

        setGastosSincronizados(false);
        setEntradasSincronizadas(false);

        const qGastos = query(
            collection(db, 'gastos_variaveis'),
            where('familyId', '==', familyId)
        );
        const qEntradas = query(
            collection(db, 'entradas'),
            where('familyId', '==', familyId)
        );

        const unsubGastos = onSnapshot(
            qGastos,
            (snapshot) => {
                const novoMapa = new Map();
                snapshot.docs.forEach((d) => {
                    const data = d.data();
                    vistosAtivosRef.current.add(d.id);
                    novoMapa.set(d.id, {
                        tipo: 'despesa',
                        colecao: 'gastos_variaveis',
                        titulo: data.loja || data.descricao || 'Despesa',
                        valor: Number(data.valor) || 0,
                        categoria: data.categoria || 'Outros',
                        data: data.data || '',
                        mesReferencia: data.mesReferencia || '',
                        quem: data.quem || '',
                        quemUid: data.quemUid || '',
                    });
                });
                setMapaGastos(novoMapa);
                setGastosSincronizados(true);
            },
            (err) => {
                console.error('Erro ao sincronizar gastos no chat:', err);
            }
        );

        const unsubEntradas = onSnapshot(
            qEntradas,
            (snapshot) => {
                const novoMapa = new Map();
                snapshot.docs.forEach((d) => {
                    const data = d.data();
                    vistosAtivosRef.current.add(d.id);
                    novoMapa.set(d.id, {
                        tipo: 'entrada',
                        colecao: 'entradas',
                        titulo: data.descricao || data.loja || 'Entrada',
                        valor: Number(data.valor) || 0,
                        categoria: data.categoria || 'Outros',
                        data: data.data || '',
                        mesReferencia: data.mesReferencia || '',
                        quem: data.quem || '',
                        quemUid: data.quemUid || '',
                    });
                });
                setMapaEntradas(novoMapa);
                setEntradasSincronizadas(true);
            },
            (err) => {
                console.error('Erro ao sincronizar entradas no chat:', err);
            }
        );

        return () => {
            unsubGastos();
            unsubEntradas();
        };
    }, [familyId]);

    // 3. Se um movimento foi apagado na Home, persiste automaticamente anulado=true em chat_mensagens
    useEffect(() => {
        if (!gastosSincronizados || !entradasSincronizadas || !mensagensRemotas.length) return;

        const agora = Date.now();

        mensagensRemotas.forEach((msg) => {
            if (!Array.isArray(msg.movimentos) || msg.movimentos.length === 0 || !msg.id) return;

            let precisaAtualizarDoc = false;
            const movimentosAtualizados = msg.movimentos.map((mov) => {
                if (!mov?.movimentoId || mov.anulado) return mov;

                const existe =
                    mapaGastos.has(mov.movimentoId) || mapaEntradas.has(mov.movimentoId);

                if (existe) return mov;

                const jaVistoOuEstavel =
                    vistosAtivosRef.current.has(mov.movimentoId) ||
                    agora - Number(msg.timestamp || 0) > 8000;

                if (!jaVistoOuEstavel) return mov;

                const chaveSync = `${msg.id}_${mov.movimentoId}`;
                if (!sincronizadosExternosRef.current.has(chaveSync)) {
                    sincronizadosExternosRef.current.add(chaveSync);
                    precisaAtualizarDoc = true;
                }

                return {
                    ...mov,
                    acao: 'anulado',
                    anulado: true,
                };
            });

            if (precisaAtualizarDoc) {
                updateDoc(doc(db, 'chat_mensagens', msg.id), {
                    movimentos: movimentosAtualizados,
                }).catch(() => {});
            }
        });
    }, [gastosSincronizados, entradasSincronizadas, mensagensRemotas, mapaGastos, mapaEntradas]);

    // Limpa o cache temporário da resposta HTTP assim que o onSnapshot trouxer os documentos gravados
    useEffect(() => {
        if (!respostaRecente) return;
        const jaChegouUser = mensagensRemotas.some((m) => m.id === respostaRecente.userMsg?.id);
        const jaChegouBot = mensagensRemotas.some((m) => m.id === respostaRecente.botMsg?.id);
        if (jaChegouUser && jaChegouBot) {
            setRespostaRecente(null);
        }
    }, [mensagensRemotas, respostaRecente]);

    const enviarTexto = useCallback(
        async (texto) => {
            const limpo = (texto || '').trim();
            if (!limpo || !uid || !familyId || aProcessar) return null;

            setAProcessar(true);
            setMensagemOtimista({
                id: `temp_${Date.now()}`,
                autor: 'utilizador',
                origemInput: 'texto',
                texto: limpo,
                timestamp: Date.now(),
                movimentos: [],
                pendente: true,
            });

            try {
                const resultado = await enviarMensagemAssistente({ texto: limpo });
                setMensagemOtimista(null);
                if (resultado?.mensagemUtilizador && resultado?.mensagemAssistente) {
                    setRespostaRecente({
                        userMsg: resultado.mensagemUtilizador,
                        botMsg: resultado.mensagemAssistente,
                    });
                }
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                return resultado;
            } catch (err) {
                setMensagemOtimista(null);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
                throw err;
            } finally {
                setAProcessar(false);
            }
        },
        [uid, familyId, aProcessar]
    );

    const enviarAudio = useCallback(
        async ({ uri, mimeType, limparAudioTemporario }) => {
            if (!uri || !uid || !familyId || aProcessar) return null;

            setAProcessar(true);
            setMensagemOtimista({
                id: `temp_audio_${Date.now()}`,
                autor: 'utilizador',
                origemInput: 'audio',
                texto: 'A transcrever mensagem de voz...',
                timestamp: Date.now(),
                movimentos: [],
                pendente: true,
            });

            try {
                const resultado = await enviarMensagemAssistente({
                    audioUri: uri,
                    audioMimeType: mimeType,
                });
                setMensagemOtimista(null);
                if (resultado?.mensagemUtilizador && resultado?.mensagemAssistente) {
                    setRespostaRecente({
                        userMsg: resultado.mensagemUtilizador,
                        botMsg: resultado.mensagemAssistente,
                    });
                }
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                return resultado;
            } catch (err) {
                setMensagemOtimista(null);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
                throw err;
            } finally {
                setAProcessar(false);
                if (typeof limparAudioTemporario === 'function') {
                    await limparAudioTemporario(uri);
                }
            }
        },
        [uid, familyId, aProcessar]
    );

    const sincronizarCartoesNoHistorico = useCallback(
        async (movimentoIdOriginal, atualizador) => {
            const mensagensAfetadas = mensagensRemotas.filter(
                (msg) =>
                    Array.isArray(msg.movimentos) &&
                    msg.movimentos.some((m) => m.movimentoId === movimentoIdOriginal)
            );

            await Promise.all(
                mensagensAfetadas.map((msg) => {
                    const novosMovimentos = msg.movimentos.map((m) =>
                        m.movimentoId === movimentoIdOriginal ? atualizador(m) : m
                    );
                    return updateDoc(doc(db, 'chat_mensagens', msg.id), {
                        movimentos: novosMovimentos,
                    });
                })
            );
        },
        [mensagensRemotas]
    );

    const editarMovimentoNoChat = useCallback(
        async ({
            movimento,
            novoTipo,
            novoTitulo,
            novoValor,
            novaCategoria,
            novoQuem,
            novoQuemUid,
        }) => {
            if (!familyId || !movimento?.movimentoId) return false;

            const colecaoAntiga =
                movimento.colecao || (movimento.tipo === 'entrada' ? 'entradas' : 'gastos_variaveis');
            const colecaoNova = novoTipo === 'entrada' ? 'entradas' : 'gastos_variaveis';

            const docAntigoRef = doc(db, colecaoAntiga, movimento.movimentoId);
            const snapAntigo = await getDoc(docAntigoRef);
            if (!snapAntigo.exists()) {
                await sincronizarCartoesNoHistorico(movimento.movimentoId, (atual) => ({
                    ...atual,
                    acao: 'anulado',
                    anulado: true,
                }));
                throw new Error('MOVIMENTO_JA_REMOVIDO');
            }

            const payloadFinanceiro = {
                familyId,
                ...(novoTipo === 'entrada'
                    ? { descricao: novoTitulo.trim() }
                    : { loja: novoTitulo.trim() }),
                valor: novoValor,
                data: movimento.data,
                quem: novoQuem,
                quemUid: novoQuemUid,
                categoria: novaCategoria,
                mesReferencia: movimento.mesReferencia,
                timestamp: Date.now(),
                origem: 'chat',
            };

            let idFinal = movimento.movimentoId;

            if (colecaoAntiga === colecaoNova) {
                await setDoc(doc(db, colecaoNova, movimento.movimentoId), payloadFinanceiro);
            } else {
                await deleteDoc(docAntigoRef);
                const novoDoc = await addDoc(collection(db, colecaoNova), payloadFinanceiro);
                idFinal = novoDoc.id;
            }

            await sincronizarCartoesNoHistorico(movimento.movimentoId, (atual) => ({
                ...atual,
                movimentoId: idFinal,
                colecao: colecaoNova,
                tipo: novoTipo,
                titulo: novoTitulo.trim(),
                valor: novoValor,
                categoria: novaCategoria,
                quem: novoQuem,
                quemUid: novoQuemUid,
                anulado: false,
            }));

            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            return true;
        },
        [familyId, sincronizarCartoesNoHistorico]
    );

    const anularMovimentoNoChat = useCallback(
        async (movimento) => {
            if (!familyId || !movimento?.movimentoId || movimento.anulado) return false;

            const colecaoAlvo =
                movimento.colecao || (movimento.tipo === 'entrada' ? 'entradas' : 'gastos_variaveis');

            const docRef = doc(db, colecaoAlvo, movimento.movimentoId);
            const jaExisteLocal =
                mapaGastos.has(movimento.movimentoId) || mapaEntradas.has(movimento.movimentoId);

            if (jaExisteLocal) {
                const snap = await getDoc(docRef);
                if (snap.exists()) {
                    await deleteDoc(docRef);
                }
            }

            await sincronizarCartoesNoHistorico(movimento.movimentoId, (atual) => ({
                ...atual,
                acao: 'anulado',
                anulado: true,
            }));

            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            return true;
        },
        [familyId, mapaGastos, mapaEntradas, sincronizarCartoesNoHistorico]
    );

    const limparConversa = useCallback(async () => {
        if (!mensagensRemotas.length) return;

        const tamanhoLote = 400;
        for (let i = 0; i < mensagensRemotas.length; i += tamanhoLote) {
            const fatia = mensagensRemotas.slice(i, i + tamanhoLote);
            const batch = writeBatch(db);
            fatia.forEach((msg) => {
                batch.delete(doc(db, 'chat_mensagens', msg.id));
            });
            await batch.commit();
        }

        setRespostaRecente(null);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, [mensagensRemotas]);

    // Combina e reconcilia em tempo real os cartões do chat com o estado real dos movimentos na Home
    const mensagens = useMemo(() => {
        const base = [...mensagensRemotas];
        if (respostaRecente) {
            if (
                respostaRecente.userMsg?.id &&
                !base.some((m) => m.id === respostaRecente.userMsg.id)
            ) {
                base.push(respostaRecente.userMsg);
            }
            if (
                respostaRecente.botMsg?.id &&
                !base.some((m) => m.id === respostaRecente.botMsg.id)
            ) {
                base.push(respostaRecente.botMsg);
            }
            base.sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
        }

        const sincronizadoComOrcamento = gastosSincronizados && entradasSincronizadas;
        const agora = Date.now();

        const reconciliadas = base.map((msg) => {
            if (!sincronizadoComOrcamento || !Array.isArray(msg.movimentos) || msg.movimentos.length === 0) {
                return msg;
            }

            const movsReconciliados = msg.movimentos.map((mov) => {
                if (!mov?.movimentoId || mov.anulado) return mov;

                const vivo =
                    mapaGastos.get(mov.movimentoId) || mapaEntradas.get(mov.movimentoId);

                if (vivo) {
                    return {
                        ...mov,
                        tipo: vivo.tipo,
                        colecao: vivo.colecao,
                        titulo: vivo.titulo,
                        valor: vivo.valor,
                        categoria: vivo.categoria,
                        data: vivo.data || mov.data,
                        mesReferencia: vivo.mesReferencia || mov.mesReferencia,
                        quem: vivo.quem || mov.quem,
                        quemUid: vivo.quemUid || mov.quemUid,
                        anulado: false,
                    };
                }

                const jaVistoOuEstavel =
                    vistosAtivosRef.current.has(mov.movimentoId) ||
                    agora - Number(msg.timestamp || 0) > 8000;

                if (jaVistoOuEstavel) {
                    return {
                        ...mov,
                        acao: 'anulado',
                        anulado: true,
                    };
                }

                return mov;
            });

            return {
                ...msg,
                movimentos: movsReconciliados,
            };
        });

        if (mensagemOtimista) {
            reconciliadas.push(mensagemOtimista);
        }

        return reconciliadas;
    }, [
        mensagensRemotas,
        respostaRecente,
        mensagemOtimista,
        gastosSincronizados,
        entradasSincronizadas,
        mapaGastos,
        mapaEntradas,
    ]);

    return {
        mensagens,
        carregando,
        aProcessar,
        enviarTexto,
        enviarAudio,
        editarMovimentoNoChat,
        anularMovimentoNoChat,
        limparConversa,
    };
}
