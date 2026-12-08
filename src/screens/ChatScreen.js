import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    ScrollView,
    TextInput,
    TouchableOpacity,
    Modal,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
    Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
    CATEGORIAS_DE_GASTO,
    CATEGORIAS_DE_ENTRADA,
    obterMetaCategoria,
} from '../constants/Categories';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useChat } from '../hooks/useChat';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { formatarMoeda } from '../utils/Formatters';
import { styles } from './styles/ChatScreenStyles';

const SUGESTOES_RAPIDAS = [
    { icone: 'restaurant-outline', texto: 'Gastei 14,50€ no almoço hoje' },
    { icone: 'basket-outline', texto: 'Supermercado Continente 48,90€ ontem' },
    { icone: 'trending-up-outline', texto: 'Recebi 120€ de reembolso' },
    { icone: 'car-outline', texto: 'Uber 8,50€ e farmácia 16€' },
];

function formatarHora(timestamp) {
    if (!timestamp) return '';
    try {
        const d = new Date(Number(timestamp));
        return d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    } catch {
        return '';
    }
}

function formatarCronometro(ms) {
    const totalSeg = Math.max(0, Math.floor((ms || 0) / 1000));
    const min = String(Math.floor(totalSeg / 60)).padStart(2, '0');
    const seg = String(totalSeg % 60).padStart(2, '0');
    return `${min}:${seg}`;
}

export default function ChatScreen() {
    const { colors, isDarkMode } = useTheme();
    const { user, userProfile, familyData, isIndividualMode } = useAuth();
    const toast = useToast();
    const insets = useSafeAreaInsets();

    const uid = user?.uid;
    const familyId = familyData?.id;
    const membrosFamilia = familyData?.membros || [];
    const nomesMembros = membrosFamilia.map((m) => m.nome).filter(Boolean);

    const {
        mensagens,
        carregando,
        aProcessar,
        enviarTexto,
        enviarAudio,
        editarMovimentoNoChat,
        anularMovimentoNoChat,
        limparConversa,
    } = useChat(uid, familyId);

    const [textoInput, setTextoInput] = useState('');
    const [aGuardarAcao, setAGuardarAcao] = useState(false);

    // Modal de Edição de Movimento
    const [movimentoEmEdicao, setMovimentoEmEdicao] = useState(null);
    const [editTipo, setEditTipo] = useState('despesa');
    const [editTitulo, setEditTitulo] = useState('');
    const [editValor, setEditValor] = useState('');
    const [editCategoria, setEditCategoria] = useState(CATEGORIAS_DE_GASTO[0]);
    const [editQuem, setEditQuem] = useState('');

    // Modal de Confirmação (Anular Movimento / Limpar Histórico - compatível Web e Mobile)
    const [confirmacaoModal, setConfirmacaoModal] = useState(null);

    const scrollRef = useRef(null);
    const pulseAnim = useRef(new Animated.Value(1)).current;

    const handleEnviarAudioGravadoRef = useRef(null);

    const {
        aGravar,
        aPreparar,
        duracaoMs,
        duracaoMaximaSegundos,
        iniciarGravacao,
        pararGravacao,
        cancelarGravacao,
        limparAudioTemporario,
    } = useVoiceRecorder({
        onMaxDurationReached: () => {
            if (handleEnviarAudioGravadoRef.current) {
                handleEnviarAudioGravadoRef.current();
            }
        },
    });

    // Animação do indicador de gravação ativa
    useEffect(() => {
        if (!aGravar) {
            pulseAnim.setValue(1);
            return;
        }

        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, {
                    toValue: 0.25,
                    duration: 550,
                    useNativeDriver: true,
                }),
                Animated.timing(pulseAnim, {
                    toValue: 1,
                    duration: 550,
                    useNativeDriver: true,
                }),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, [aGravar, pulseAnim]);

    const rolarParaFim = useCallback((animado = true) => {
        setTimeout(() => {
            scrollRef.current?.scrollToEnd({ animated: animado });
        }, 60);
    }, []);

    useEffect(() => {
        if (mensagens.length > 0) {
            rolarParaFim(true);
        }
    }, [mensagens.length, aProcessar, rolarParaFim]);

    const handleEnviarTexto = async (textoOpcional) => {
        const conteudo = typeof textoOpcional === 'string' ? textoOpcional : textoInput;
        const limpo = conteudo.trim();
        if (!limpo || aProcessar || aGravar) return;

        if (typeof textoOpcional !== 'string') {
            setTextoInput('');
        }

        try {
            await enviarTexto(limpo);
        } catch (err) {
            toast.error(err?.message || 'Erro ao enviar mensagem.', 'Assistente');
            if (typeof textoOpcional !== 'string') {
                setTextoInput(limpo);
            }
        }
    };

    const handleIniciarMicrofone = async () => {
        if (aProcessar || aPreparar || aGravar) return;

        try {
            await iniciarGravacao();
        } catch (err) {
            if (err?.message === 'PERMISSAO_NEGADA') {
                toast.warning(
                    'Permite o acesso ao microfone nas definições do dispositivo ou browser.',
                    'Microfone Bloqueado'
                );
            } else {
                toast.error(
                    'Não foi possível iniciar a gravação de áudio neste dispositivo.',
                    'Erro de Áudio'
                );
            }
        }
    };

    const handlePararEEnviarAudio = useCallback(async () => {
        try {
            const { uri, mimeType, durationMillis } = await pararGravacao();
            if (!uri) {
                toast.warning('Não foi captado nenhum áudio.', 'Gravação Curta');
                return;
            }
            if (durationMillis > 0 && durationMillis < 450) {
                await limparAudioTemporario(uri);
                toast.warning('Grava pelo menos 1 segundo de voz.', 'Gravação Muito Curta');
                return;
            }

            await enviarAudio({ uri, mimeType, limparAudioTemporario });
        } catch (err) {
            toast.error(err?.message || 'Falha ao processar a mensagem de voz.', 'Assistente');
        }
    }, [pararGravacao, limparAudioTemporario, enviarAudio, toast]);

    useEffect(() => {
        handleEnviarAudioGravadoRef.current = handlePararEEnviarAudio;
    }, [handlePararEEnviarAudio]);

    const abrirModalEditar = (mov) => {
        Haptics.selectionAsync().catch(() => {});
        const tipoInicial = mov.tipo === 'entrada' ? 'entrada' : 'despesa';
        setMovimentoEmEdicao(mov);
        setEditTipo(tipoInicial);
        setEditTitulo(mov.titulo || '');
        setEditValor(String(mov.valor ?? ''));
        setEditCategoria(
            mov.categoria ||
                (tipoInicial === 'entrada' ? CATEGORIAS_DE_ENTRADA[0] : CATEGORIAS_DE_GASTO[0])
        );
        setEditQuem(mov.quem || userProfile?.nome || nomesMembros[0] || 'Eu');
    };

    const alternarTipoEdicao = (novoTipo) => {
        if (novoTipo === editTipo) return;
        Haptics.selectionAsync().catch(() => {});
        setEditTipo(novoTipo);
        const listaCat = novoTipo === 'entrada' ? CATEGORIAS_DE_ENTRADA : CATEGORIAS_DE_GASTO;
        if (!listaCat.includes(editCategoria)) {
            setEditCategoria(listaCat[0]);
        }
    };

    const confirmarEdicaoMovimento = async () => {
        if (!movimentoEmEdicao) return;
        const valorNum = Number(String(editValor).trim().replace(',', '.'));
        if (!editTitulo.trim() || !Number.isFinite(valorNum) || valorNum <= 0) {
            toast.warning('Indica uma descrição e um valor superior a zero.', 'Dados Inválidos');
            return;
        }

        try {
            setAGuardarAcao(true);
            const nomePadrao = userProfile?.nome || user?.displayName || nomesMembros[0] || 'Eu';
            const quemFinal = nomesMembros.length > 1 ? editQuem || nomePadrao : nomePadrao;
            const membroObj = membrosFamilia.find((m) => m.nome === quemFinal);
            const quemUidFinal = membroObj?.uid || movimentoEmEdicao.quemUid || uid || '';

            await editarMovimentoNoChat({
                movimento: movimentoEmEdicao,
                novoTipo: editTipo,
                novoTitulo: editTitulo,
                novoValor: valorNum,
                novaCategoria: editCategoria,
                novoQuem: quemFinal,
                novoQuemUid: quemUidFinal,
            });

            toast.success('Movimento atualizado com sucesso.', 'Atualizado');
            setMovimentoEmEdicao(null);
        } catch (err) {
            if (err?.message === 'MOVIMENTO_JA_REMOVIDO') {
                toast.warning('Este movimento já tinha sido apagado no ecrã Início.', 'Já Removido');
                setMovimentoEmEdicao(null);
            } else {
                toast.error('Não foi possível guardar as alterações.', 'Erro');
            }
        } finally {
            setAGuardarAcao(false);
        }
    };

    const pedirConfirmacaoAnular = (mov) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setConfirmacaoModal({
            tipo: 'anular',
            titulo: 'Anular Movimento?',
            subtitulo: `O registo "${mov.titulo}" (${formatarMoeda(mov.valor)}) será removido do orçamento.`,
            labelConfirmar: 'Sim, Anular',
            movimento: mov,
        });
    };

    const pedirConfirmacaoLimparChat = () => {
        if (!mensagens.length || aProcessar) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setConfirmacaoModal({
            tipo: 'limpar',
            titulo: 'Limpar Histórico do Chat?',
            subtitulo:
                'Apenas as mensagens desta conversa serão apagadas. As despesas e ganhos já registados no orçamento permanecem intactos.',
            labelConfirmar: 'Limpar Conversa',
        });
    };

    const executarConfirmacaoModal = async () => {
        if (!confirmacaoModal) return;
        try {
            setAGuardarAcao(true);
            if (confirmacaoModal.tipo === 'anular' && confirmacaoModal.movimento) {
                await anularMovimentoNoChat(confirmacaoModal.movimento);
                toast.success('Movimento anulado do orçamento.', 'Anulado');
            } else if (confirmacaoModal.tipo === 'limpar') {
                await limparConversa();
                toast.info('Histórico de mensagens limpo.', 'Chat Limpo');
            }
            setConfirmacaoModal(null);
        } catch (err) {
            toast.error('Não foi possível concluir a operação.', 'Erro');
        } finally {
            setAGuardarAcao(false);
        }
    };

    const categoriasModal = editTipo === 'entrada' ? CATEGORIAS_DE_ENTRADA : CATEGORIAS_DE_GASTO;
    const temTexto = textoInput.trim().length > 0;

    return (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
            <StatusBar style={isDarkMode ? 'light' : 'dark'} />

            {/* CABEÇALHO SWISS MINIMAL */}
            <View
                style={[
                    styles.header,
                    {
                        backgroundColor: colors.cardBg,
                        borderBottomColor: colors.border,
                        paddingTop:
                            Platform.OS === 'web'
                                ? 'calc(env(safe-area-inset-top, 0px) + 14px)'
                                : Math.max(insets.top + 6, 14),
                    },
                ]}
            >
                <View style={styles.headerLeft}>
                    <View style={[styles.aiBadgeBox, { backgroundColor: colors.primary }]}>
                        <Ionicons name="sparkles" size={19} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={[styles.headerOverline, { color: colors.textLight }]} numberOfLines={1}>
                            {isIndividualMode
                                ? 'ASSISTENTE • INDIVIDUAL'
                                : `ASSISTENTE • ${(familyData?.nome || 'FAMÍLIA').toUpperCase()}`}
                        </Text>
                        <Text style={[styles.headerTitle, { color: colors.textDark }]} numberOfLines={1}>
                            Registo por Voz & Texto
                        </Text>
                    </View>
                </View>

                {mensagens.length > 0 && (
                    <TouchableOpacity
                        accessibilityLabel="Limpar histórico do chat"
                        style={[
                            styles.clearBtn,
                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                        ]}
                        onPress={pedirConfirmacaoLimparChat}
                        disabled={aProcessar}
                    >
                        <Ionicons name="trash-outline" size={18} color={colors.textLight} />
                    </TouchableOpacity>
                )}
            </View>

            <KeyboardAvoidingView
                style={{ flex: 1 }}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                keyboardVerticalOffset={0}
            >
                {/* ÁREA DE MENSAGENS */}
                {carregando ? (
                    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                        <ActivityIndicator size="large" color={colors.primaryLight} />
                    </View>
                ) : (
                    <ScrollView
                        ref={scrollRef}
                        contentContainerStyle={styles.messagesContent}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        onContentSizeChange={() => rolarParaFim(true)}
                    >
                        {mensagens.length === 0 && !aProcessar ? (
                            <View style={styles.emptyContainer}>
                                <View
                                    style={[
                                        styles.emptyHeroIcon,
                                        {
                                            backgroundColor: colors.primarySoft,
                                            borderColor: isDarkMode ? '#065F46' : '#A7F3D0',
                                        },
                                    ]}
                                >
                                    <Ionicons name="mic-outline" size={30} color={colors.primaryLight} />
                                </View>
                                <Text style={[styles.emptyTitle, { color: colors.textDark }]}>
                                    Fala ou escreve os teus movimentos
                                </Text>
                                <Text style={[styles.emptySubtitle, { color: colors.textLight }]}>
                                    Envia um áudio ou frase simples. O assistente identifica despesas, ganhos,
                                    categorias e datas automaticamente.
                                </Text>

                                <Text style={[styles.suggestionsHeader, { color: colors.textMuted }]}>
                                    EXPERIMENTA TOCAR NUM EXEMPLO
                                </Text>
                                <View style={styles.suggestionsGrid}>
                                    {SUGESTOES_RAPIDAS.map((sug, idx) => (
                                        <TouchableOpacity
                                            key={idx}
                                            style={[
                                                styles.suggestionChip,
                                                {
                                                    backgroundColor: colors.cardBg,
                                                    borderColor: colors.border,
                                                },
                                            ]}
                                            activeOpacity={0.78}
                                            onPress={() => handleEnviarTexto(sug.texto)}
                                        >
                                            <View style={styles.suggestionChipLeft}>
                                                <Ionicons
                                                    name={sug.icone}
                                                    size={18}
                                                    color={colors.primaryLight}
                                                />
                                                <Text
                                                    style={[
                                                        styles.suggestionText,
                                                        { color: colors.textDark },
                                                    ]}
                                                >
                                                    "{sug.texto}"
                                                </Text>
                                            </View>
                                            <Ionicons
                                                name="arrow-forward"
                                                size={16}
                                                color={colors.textLight}
                                            />
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>
                        ) : (
                            mensagens.map((msg) => {
                                const eUtilizador = msg.autor === 'utilizador';
                                const movimentosMsg = Array.isArray(msg.movimentos) ? msg.movimentos : [];

                                if (eUtilizador) {
                                    return (
                                        <View key={msg.id} style={styles.messageRowUser}>
                                            <View
                                                style={[
                                                    styles.userBubble,
                                                    {
                                                        backgroundColor: isDarkMode
                                                            ? '#065F46'
                                                            : colors.primary,
                                                        opacity: msg.pendente ? 0.78 : 1,
                                                    },
                                                ]}
                                            >
                                                {msg.origemInput === 'audio' && (
                                                    <View style={styles.voiceBadge}>
                                                        <Ionicons name="mic" size={11} color="#34D399" />
                                                        <Text style={styles.voiceBadgeText}>
                                                            Mensagem de voz
                                                        </Text>
                                                    </View>
                                                )}
                                                <Text style={styles.userText}>{msg.texto}</Text>
                                                <Text
                                                    style={[
                                                        styles.timestampText,
                                                        { color: 'rgba(255,255,255,0.65)' },
                                                    ]}
                                                >
                                                    {msg.pendente ? 'A enviar...' : formatarHora(msg.timestamp)}
                                                </Text>
                                            </View>
                                        </View>
                                    );
                                }

                                return (
                                    <View key={msg.id} style={styles.messageRowAssistant}>
                                        <View
                                            style={[
                                                styles.assistantAvatar,
                                                { backgroundColor: colors.primarySoft },
                                            ]}
                                        >
                                            <Ionicons
                                                name="sparkles"
                                                size={14}
                                                color={colors.primaryLight}
                                            />
                                        </View>

                                        <View style={styles.assistantColumn}>
                                            <View
                                                style={[
                                                    styles.assistantBubble,
                                                    {
                                                        backgroundColor: colors.cardBg,
                                                        borderColor: colors.border,
                                                    },
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.assistantText,
                                                        { color: colors.textDark },
                                                    ]}
                                                >
                                                    {msg.texto}
                                                </Text>
                                                <Text
                                                    style={[
                                                        styles.timestampText,
                                                        { color: colors.textLight },
                                                    ]}
                                                >
                                                    {formatarHora(msg.timestamp)}
                                                </Text>
                                            </View>

                                            {/* CARTÕES INTERATIVOS DOS MOVIMENTOS */}
                                            {movimentosMsg.map((mov, idx) => {
                                                const metaCat = obterMetaCategoria(mov.categoria);
                                                const eEntrada = mov.tipo === 'entrada';
                                                const estaAnulado = Boolean(mov.anulado);

                                                return (
                                                    <View
                                                        key={`${mov.movimentoId || idx}_${idx}`}
                                                        style={[
                                                            styles.movementCard,
                                                            {
                                                                backgroundColor: colors.cardBg,
                                                                borderColor: estaAnulado
                                                                    ? colors.border
                                                                    : eEntrada
                                                                      ? colors.savingsBorder
                                                                      : colors.border,
                                                                opacity: estaAnulado ? 0.62 : 1,
                                                            },
                                                        ]}
                                                    >
                                                        <View style={styles.movementTopRow}>
                                                            <View style={styles.movementLeftRow}>
                                                                <View
                                                                    style={[
                                                                        styles.catIconCircle,
                                                                        {
                                                                            backgroundColor:
                                                                                metaCat.fundo,
                                                                            borderColor:
                                                                                metaCat.borda,
                                                                        },
                                                                    ]}
                                                                >
                                                                    <Ionicons
                                                                        name={metaCat.icone}
                                                                        size={18}
                                                                        color={metaCat.cor}
                                                                    />
                                                                </View>
                                                                <View style={{ flex: 1 }}>
                                                                    <Text
                                                                        style={[
                                                                            styles.movementTitle,
                                                                            {
                                                                                color: colors.textDark,
                                                                                textDecorationLine:
                                                                                    estaAnulado
                                                                                        ? 'line-through'
                                                                                        : 'none',
                                                                            },
                                                                        ]}
                                                                        numberOfLines={1}
                                                                    >
                                                                        {mov.titulo}
                                                                    </Text>
                                                                    <Text
                                                                        style={[
                                                                            styles.movementMeta,
                                                                            { color: colors.textLight },
                                                                        ]}
                                                                        numberOfLines={1}
                                                                    >
                                                                        {mov.categoria}
                                                                        {mov.data ? ` • ${mov.data}` : ''}
                                                                        {!isIndividualMode && mov.quem
                                                                            ? ` • ${mov.quem}`
                                                                            : ''}
                                                                    </Text>
                                                                </View>
                                                            </View>

                                                            <Text
                                                                style={[
                                                                    styles.movementAmount,
                                                                    {
                                                                        color: estaAnulado
                                                                            ? colors.textLight
                                                                            : eEntrada
                                                                              ? '#059669'
                                                                              : colors.textDark,
                                                                        textDecorationLine: estaAnulado
                                                                            ? 'line-through'
                                                                            : 'none',
                                                                    },
                                                                ]}
                                                            >
                                                                {eEntrada ? '+' : '-'}
                                                                {formatarMoeda(mov.valor)}
                                                            </Text>
                                                        </View>

                                                        <View
                                                            style={[
                                                                styles.movementActionsRow,
                                                                {
                                                                    borderTopColor:
                                                                        colors.borderSubtle ||
                                                                        colors.border,
                                                                },
                                                            ]}
                                                        >
                                                            <View
                                                                style={[
                                                                    styles.statusBadge,
                                                                    {
                                                                        backgroundColor: estaAnulado
                                                                            ? colors.dangerSoft
                                                                            : colors.successSoft,
                                                                    },
                                                                ]}
                                                            >
                                                                <Ionicons
                                                                    name={
                                                                        estaAnulado
                                                                            ? 'close-circle'
                                                                            : 'checkmark-circle'
                                                                    }
                                                                    size={13}
                                                                    color={
                                                                        estaAnulado
                                                                            ? colors.danger
                                                                            : colors.success
                                                                    }
                                                                />
                                                                <Text
                                                                    style={[
                                                                        styles.statusBadgeText,
                                                                        {
                                                                            color: estaAnulado
                                                                                ? colors.danger
                                                                                : colors.success,
                                                                        },
                                                                    ]}
                                                                >
                                                                    {estaAnulado
                                                                        ? 'Anulado'
                                                                        : mov.acao === 'atualizado'
                                                                          ? 'Atualizado'
                                                                          : 'Registado'}
                                                                </Text>
                                                            </View>

                                                            {!estaAnulado && Boolean(mov.movimentoId) && (
                                                                <View style={styles.cardButtonsGroup}>
                                                                    <TouchableOpacity
                                                                        style={[
                                                                            styles.cardActionBtn,
                                                                            {
                                                                                backgroundColor:
                                                                                    colors.inputBg,
                                                                                borderColor:
                                                                                    colors.border,
                                                                            },
                                                                        ]}
                                                                        onPress={() =>
                                                                            abrirModalEditar(mov)
                                                                        }
                                                                    >
                                                                        <Ionicons
                                                                            name="create-outline"
                                                                            size={13.5}
                                                                            color={colors.textDark}
                                                                        />
                                                                        <Text
                                                                            style={[
                                                                                styles.cardActionBtnText,
                                                                                {
                                                                                    color: colors.textDark,
                                                                                },
                                                                            ]}
                                                                        >
                                                                            Editar
                                                                        </Text>
                                                                    </TouchableOpacity>

                                                                    <TouchableOpacity
                                                                        style={[
                                                                            styles.cardActionBtn,
                                                                            {
                                                                                backgroundColor:
                                                                                    colors.dangerSoft,
                                                                                borderColor:
                                                                                    'transparent',
                                                                            },
                                                                        ]}
                                                                        onPress={() =>
                                                                            pedirConfirmacaoAnular(mov)
                                                                        }
                                                                    >
                                                                        <Ionicons
                                                                            name="arrow-undo-outline"
                                                                            size={13.5}
                                                                            color={colors.danger}
                                                                        />
                                                                        <Text
                                                                            style={[
                                                                                styles.cardActionBtnText,
                                                                                {
                                                                                    color: colors.danger,
                                                                                },
                                                                            ]}
                                                                        >
                                                                            Anular
                                                                        </Text>
                                                                    </TouchableOpacity>
                                                                </View>
                                                            )}
                                                        </View>
                                                    </View>
                                                );
                                            })}
                                        </View>
                                    </View>
                                );
                            })
                        )}

                        {aProcessar && (
                            <View style={styles.messageRowAssistant}>
                                <View
                                    style={[
                                        styles.assistantAvatar,
                                        { backgroundColor: colors.primarySoft },
                                    ]}
                                >
                                    <Ionicons name="sparkles" size={14} color={colors.primaryLight} />
                                </View>
                                <View
                                    style={[
                                        styles.typingBubble,
                                        {
                                            backgroundColor: colors.cardBg,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                >
                                    <ActivityIndicator size="small" color={colors.primaryLight} />
                                    <Text style={[styles.typingText, { color: colors.textMuted }]}>
                                        A analisar e a registar no orçamento...
                                    </Text>
                                </View>
                            </View>
                        )}
                    </ScrollView>
                )}

                {/* BARRA INFERIOR DE COMPOSIÇÃO / GRAVAÇÃO */}
                <View
                    style={[
                        styles.composerWrapper,
                        {
                            backgroundColor: colors.cardBg,
                            borderTopColor: colors.border,
                        },
                    ]}
                >
                    {aGravar ? (
                        <View
                            style={[
                                styles.recordingBar,
                                {
                                    backgroundColor: colors.inputBg,
                                    borderColor: colors.primaryLight,
                                },
                            ]}
                        >
                            <TouchableOpacity
                                accessibilityLabel="Cancelar gravação de áudio"
                                style={[
                                    styles.cancelRecordBtn,
                                    { backgroundColor: colors.dangerSoft },
                                ]}
                                onPress={cancelarGravacao}
                            >
                                <Ionicons name="trash-outline" size={19} color={colors.danger} />
                            </TouchableOpacity>

                            <View style={styles.recordingCenter}>
                                <Animated.View
                                    style={[styles.recordingDot, { opacity: pulseAnim }]}
                                />
                                <Text
                                    style={[
                                        styles.recordingTimerText,
                                        { color: colors.textDark },
                                    ]}
                                >
                                    {formatarCronometro(duracaoMs)}
                                </Text>
                                <Text
                                    style={[
                                        styles.recordingLabelText,
                                        { color: colors.textLight },
                                    ]}
                                >
                                    / 01:00 • A gravar
                                </Text>
                            </View>

                            <TouchableOpacity
                                accessibilityLabel="Enviar mensagem de voz"
                                style={styles.sendRecordBtn}
                                onPress={handlePararEEnviarAudio}
                            >
                                <Text style={styles.sendRecordBtnText}>Enviar</Text>
                                <Ionicons name="arrow-up" size={16} color="#FFFFFF" />
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={styles.composerRow}>
                            <TextInput
                                style={[
                                    styles.inputBox,
                                    {
                                        backgroundColor: colors.inputBg,
                                        borderColor: colors.border,
                                        color: colors.textDark,
                                    },
                                ]}
                                placeholder="Ex: Gastei 22€ em combustível..."
                                placeholderTextColor={colors.textLight}
                                value={textoInput}
                                onChangeText={setTextoInput}
                                multiline
                                maxLength={1500}
                                editable={!aProcessar}
                                onSubmitEditing={() => {
                                    if (Platform.OS === 'web' && temTexto) {
                                        handleEnviarTexto();
                                    }
                                }}
                            />

                            <TouchableOpacity
                                accessibilityLabel={
                                    temTexto ? 'Enviar mensagem de texto' : 'Gravar mensagem de voz'
                                }
                                style={[
                                    styles.sendOrMicBtn,
                                    {
                                        backgroundColor: temTexto ? '#10B981' : colors.primary,
                                        opacity: aProcessar || aPreparar ? 0.55 : 1,
                                    },
                                ]}
                                activeOpacity={0.82}
                                disabled={aProcessar || aPreparar}
                                onPress={() => {
                                    if (temTexto) {
                                        handleEnviarTexto();
                                    } else {
                                        handleIniciarMicrofone();
                                    }
                                }}
                            >
                                {aPreparar ? (
                                    <ActivityIndicator size="small" color="#FFFFFF" />
                                ) : (
                                    <Ionicons
                                        name={temTexto ? 'arrow-up' : 'mic'}
                                        size={21}
                                        color="#FFFFFF"
                                    />
                                )}
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            </KeyboardAvoidingView>

            {/* MODAL DE EDIÇÃO RÁPIDA DE MOVIMENTO */}
            <Modal
                visible={Boolean(movimentoEmEdicao)}
                transparent
                animationType="fade"
                onRequestClose={() => setMovimentoEmEdicao(null)}
            >
                <View style={[styles.modalOverlay, { backgroundColor: colors.modalFundo }]}>
                    <View
                        style={[
                            styles.modalCard,
                            {
                                backgroundColor: colors.modalContent,
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                            Editar Movimento
                        </Text>

                        <View
                            style={[
                                styles.tipoSwitchRow,
                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                            ]}
                        >
                            <TouchableOpacity
                                style={[
                                    styles.tipoSwitchBtn,
                                    editTipo === 'despesa' && { backgroundColor: colors.cardBg },
                                ]}
                                onPress={() => alternarTipoEdicao('despesa')}
                            >
                                <Text
                                    style={[
                                        styles.tipoSwitchText,
                                        {
                                            color:
                                                editTipo === 'despesa'
                                                    ? colors.textDark
                                                    : colors.textLight,
                                        },
                                    ]}
                                >
                                    Despesa
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.tipoSwitchBtn,
                                    editTipo === 'entrada' && { backgroundColor: '#10B981' },
                                ]}
                                onPress={() => alternarTipoEdicao('entrada')}
                            >
                                <Text
                                    style={[
                                        styles.tipoSwitchText,
                                        {
                                            color:
                                                editTipo === 'entrada'
                                                    ? '#FFFFFF'
                                                    : colors.textLight,
                                        },
                                    ]}
                                >
                                    Entrada
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <Text style={[styles.fieldLabel, { color: colors.textLight }]}>
                            DESCRIÇÃO / LOJA
                        </Text>
                        <TextInput
                            style={[
                                styles.modalInput,
                                {
                                    backgroundColor: colors.inputBg,
                                    borderColor: colors.border,
                                    color: colors.textDark,
                                },
                            ]}
                            value={editTitulo}
                            onChangeText={setEditTitulo}
                            placeholder="Ex: Continente"
                            placeholderTextColor={colors.textLight}
                        />

                        <Text style={[styles.fieldLabel, { color: colors.textLight }]}>
                            VALOR (€)
                        </Text>
                        <TextInput
                            style={[
                                styles.modalInput,
                                {
                                    backgroundColor: colors.inputBg,
                                    borderColor: colors.border,
                                    color: colors.textDark,
                                },
                            ]}
                            value={editValor}
                            onChangeText={setEditValor}
                            keyboardType="decimal-pad"
                            placeholder="0.00"
                            placeholderTextColor={colors.textLight}
                        />

                        <Text style={[styles.fieldLabel, { color: colors.textLight }]}>
                            CATEGORIA
                        </Text>
                        <View style={styles.chipsWrap}>
                            {categoriasModal.map((cat) => {
                                const selecionada = editCategoria === cat;
                                return (
                                    <TouchableOpacity
                                        key={cat}
                                        style={[
                                            styles.catChip,
                                            {
                                                backgroundColor: selecionada
                                                    ? colors.primary
                                                    : colors.inputBg,
                                                borderColor: selecionada
                                                    ? colors.primary
                                                    : colors.border,
                                            },
                                        ]}
                                        onPress={() => setEditCategoria(cat)}
                                    >
                                        <Text
                                            style={[
                                                styles.catChipText,
                                                {
                                                    color: selecionada
                                                        ? '#FFFFFF'
                                                        : colors.textDark,
                                                },
                                            ]}
                                        >
                                            {cat}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {!isIndividualMode && nomesMembros.length > 1 && (
                            <>
                                <Text style={[styles.fieldLabel, { color: colors.textLight }]}>
                                    RESPONSÁVEL
                                </Text>
                                <View style={styles.chipsWrap}>
                                    {nomesMembros.map((nomeMembro) => {
                                        const selecionado = editQuem === nomeMembro;
                                        return (
                                            <TouchableOpacity
                                                key={nomeMembro}
                                                style={[
                                                    styles.catChip,
                                                    {
                                                        backgroundColor: selecionado
                                                            ? '#10B981'
                                                            : colors.inputBg,
                                                        borderColor: selecionado
                                                            ? '#10B981'
                                                            : colors.border,
                                                    },
                                                ]}
                                                onPress={() => setEditQuem(nomeMembro)}
                                            >
                                                <Text
                                                    style={[
                                                        styles.catChipText,
                                                        {
                                                            color: selecionado
                                                                ? '#FFFFFF'
                                                                : colors.textDark,
                                                        },
                                                    ]}
                                                >
                                                    {nomeMembro}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </>
                        )}

                        <View style={styles.modalFooterRow}>
                            <TouchableOpacity
                                style={[
                                    styles.modalSecondaryBtn,
                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                ]}
                                onPress={() => setMovimentoEmEdicao(null)}
                                disabled={aGuardarAcao}
                            >
                                <Text style={[styles.modalBtnText, { color: colors.textDark }]}>
                                    Cancelar
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[styles.modalPrimaryBtn, { backgroundColor: '#10B981' }]}
                                onPress={confirmarEdicaoMovimento}
                                disabled={aGuardarAcao}
                            >
                                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                                    {aGuardarAcao ? 'A guardar...' : 'Guardar'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* MODAL DE CONFIRMAÇÃO (ANULAR / LIMPAR CONVERSA) */}
            <Modal
                visible={Boolean(confirmacaoModal)}
                transparent
                animationType="fade"
                onRequestClose={() => setConfirmacaoModal(null)}
            >
                <View style={[styles.modalOverlay, { backgroundColor: colors.modalFundo }]}>
                    <View
                        style={[
                            styles.modalCard,
                            {
                                backgroundColor: colors.modalContent,
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                            {confirmacaoModal?.titulo}
                        </Text>
                        <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
                            {confirmacaoModal?.subtitulo}
                        </Text>

                        <View style={styles.modalFooterRow}>
                            <TouchableOpacity
                                style={[
                                    styles.modalSecondaryBtn,
                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                ]}
                                onPress={() => setConfirmacaoModal(null)}
                                disabled={aGuardarAcao}
                            >
                                <Text style={[styles.modalBtnText, { color: colors.textDark }]}>
                                    Cancelar
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[
                                    styles.modalPrimaryBtn,
                                    { backgroundColor: colors.danger },
                                ]}
                                onPress={executarConfirmacaoModal}
                                disabled={aGuardarAcao}
                            >
                                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                                    {aGuardarAcao ? 'A processar...' : confirmacaoModal?.labelConfirmar}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}
