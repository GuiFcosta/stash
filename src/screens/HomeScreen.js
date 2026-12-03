import React, { useState, useEffect } from 'react';
import { Text, View, SafeAreaView, ScrollView, TouchableOpacity, Modal, TextInput, KeyboardAvoidingView, Platform, Alert, RefreshControl, LayoutAnimation } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import EmptyState from '../components/EmptyState';
import { SkeletonExpenseCard, SkeletonHeader } from '../components/SkeletonLoader';
import ExpenseCard from '../components/ExpenseCard';
import CategoryDonutChart from '../components/CategoryDonutChart';
import { CATEGORIAS_DE_GASTO, CATEGORIAS_DE_ENTRADA, obterMetaCategoria } from '../constants/Categories';
import { collection, query, where, getDocs, orderBy, limit } from 'firebase/firestore';
import { db } from '../services/Firebase';
import { alterarMes, chaveDoMes, inicioDoMes, rotuloDoMes } from '../utils/Month';
import { useMonth } from '../context/MonthContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { hexToRgba } from '../utils/Colors';
import { useExpenses } from '../hooks/useExpenses';
import { useIncomes } from '../hooks/useIncomes';
import { useFixedExpenses } from '../hooks/useFixedExpenses';
import {
    calcularGastoTotal,
    calcularTotalFixasPagas,
    agruparGastosPorCategoria,
    despesaFixaFoiPagaNoMes,
    obterQuemPagouFixoNoMes,
    obterTimestamp
} from '../utils/Calculations';
import { formatarMoeda } from '../utils/Formatters';
import { styles } from "./styles/HomeScreenStyles";

export default function HomeScreen() {
    const { colors, isDarkMode } = useTheme();
    const { mesSelecionado, setMesSelecionado, mesAnteriorDisponivel, setMesAnteriorDisponivel } = useMonth();
    const { user, userProfile, familyData, isIndividualMode } = useAuth();
    const toast = useToast();
    const insets = useSafeAreaInsets();

    const [atualizando, setAtualizando] = useState(false);
    const [saldoOculto, setSaldoOculto] = useState(false);

    const [modalVisivel, setModalVisivel] = useState(false);
    const [tipoMovimentoModal, setTipoMovimentoModal] = useState('despesa');
    const [novoValor, setNovoValor] = useState('');
    const [novaLoja, setNovaLoja] = useState('');
    const [novaCategoria, setNovaCategoria] = useState(CATEGORIAS_DE_GASTO[0]);
    const [quemGastou, setQuemGastou] = useState(userProfile?.nome || 'Eu');
    const [gastoEmEdicao, setGastoEmEdicao] = useState(null);
    const [gastoSelecionadoAcoes, setGastoSelecionadoAcoes] = useState(null);

    const [despesasFixasExpandidas, setDespesasFixasExpandidas] = useState(true);

    // Estados para Pesquisa e Filtros
    const [textoPesquisa, setTextoPesquisa] = useState('');
    const [filtroTipo, setFiltroTipo] = useState('Todos');
    const [filtroPessoa, setFiltroPessoa] = useState('Todos');

    const familyId = familyData?.id;
    const membrosFamilia = familyData?.membros || [];
    const despesasEssenciais = familyData?.despesasFixas || [];
    const limitesCategorias = familyData?.limitesCategorias || {};

    const {
        gastos: gastosVariaveis,
        carregando: carregandoExpenses,
        adicionarGasto,
        editarGasto,
        eliminarGasto
    } = useExpenses(familyId, mesSelecionado);

    const {
        entradas,
        carregando: carregandoEntradas,
        adicionarEntrada,
        editarEntrada,
        eliminarEntrada
    } = useIncomes(familyId, mesSelecionado);

    const { alternarPagamentoFixo } = useFixedExpenses(familyId, despesasEssenciais);

    const carregando = carregandoExpenses || carregandoEntradas;

    const totalEntradas = calcularGastoTotal(entradas);

    useEffect(() => {
        if (userProfile?.nome) {
            setQuemGastou(userProfile.nome);
        }
    }, [userProfile]);

    useEffect(() => {
        if (!familyId) return;
        let ativo = true;

        const procurarMesAnterior = async () => {
            const mesAtualChave = chaveDoMes(mesSelecionado);
            const consultaGastos = query(
                collection(db, 'gastos_variaveis'),
                where('familyId', '==', familyId),
                where('mesReferencia', '<', mesAtualChave),
                orderBy('mesReferencia', 'desc'),
                limit(1),
            );
            const consultaEntradas = query(
                collection(db, 'entradas'),
                where('familyId', '==', familyId),
                where('mesReferencia', '<', mesAtualChave),
                orderBy('mesReferencia', 'desc'),
                limit(1),
            );

            try {
                const [resGastos, resEntradas] = await Promise.all([
                    getDocs(consultaGastos).catch(() => ({ empty: true, docs: [] })),
                    getDocs(consultaEntradas).catch(() => ({ empty: true, docs: [] })),
                ]);
                if (!ativo) return;

                const candidatos = [];
                if (!resGastos.empty) candidatos.push(resGastos.docs[0].data().mesReferencia);
                if (!resEntradas.empty) candidatos.push(resEntradas.docs[0].data().mesReferencia);

                if (candidatos.length === 0) {
                    setMesAnteriorDisponivel(null);
                    return;
                }

                candidatos.sort((a, b) => b.localeCompare(a));
                const [ano, mes] = candidatos[0].split('-').map(Number);
                setMesAnteriorDisponivel(new Date(ano, mes - 1, 1));
            } catch (error) {
                if (ativo) setMesAnteriorDisponivel(null);
            }
        };

        procurarMesAnterior();
        return () => { ativo = false; };
    }, [mesSelecionado, familyId]);

    const aoAtualizar = () => {
        setAtualizando(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setTimeout(() => setAtualizando(false), 1000);
    };

    const chaveMesSelecionado = chaveDoMes(mesSelecionado);
    const eMesAtual = chaveMesSelecionado === chaveDoMes(new Date());
    const despesaFoiPagaNoMes = (despesa) => despesaFixaFoiPagaNoMes(despesa, chaveMesSelecionado);
    const obterQuemPagouNoMes = (despesa) => obterQuemPagouFixoNoMes(despesa, chaveMesSelecionado);

    const totalEssenciais = calcularTotalFixasPagas(despesasEssenciais, chaveMesSelecionado);
    const totalVariaveis = calcularGastoTotal(gastosVariaveis);
    const totalConsumido = totalEssenciais + totalVariaveis;
    const saldoDisponivel = totalEntradas - totalConsumido;
    const pctConsumida = totalEntradas > 0 ? Math.min(Math.max((totalConsumido / totalEntradas) * 100, 0), 100) : 0;
    const podeAvancarMes = mesSelecionado < inicioDoMes(new Date());

    const despesasFixasPagasNoMes = despesasEssenciais.filter(despesaFoiPagaNoMes);
    const gastosPorCategoria = agruparGastosPorCategoria(gastosVariaveis, despesasFixasPagasNoMes);

    const movimentosUnificados = [
        ...gastosVariaveis.map(g => ({ ...g, tipo: 'despesa' })),
        ...entradas.map(e => ({ ...e, tipo: 'entrada' })),
    ].sort((a, b) => obterTimestamp(b) - obterTimestamp(a));

    const movimentosBaseTipo = movimentosUnificados.filter((item) => {
        if (filtroTipo === 'Despesas') return item.tipo === 'despesa';
        if (filtroTipo === 'Entradas') return item.tipo === 'entrada';
        return true;
    });

    const movimentosFiltrados = movimentosBaseTipo.filter((item) => {
        const termo = textoPesquisa.trim().toLowerCase();
        const titulo = (item.descricao || item.loja || '').toLowerCase();
        const bateTexto = !termo ||
            titulo.includes(termo) ||
            item.categoria?.toLowerCase().includes(termo);
        const batePessoa = filtroPessoa === 'Todos' || item.quem === filtroPessoa;
        return bateTexto && batePessoa;
    });

    const handleAlternarPagamentoFixo = async (id, estadoAtual) => {
        await alternarPagamentoFixo(
            id,
            estadoAtual,
            chaveMesSelecionado,
            eMesAtual,
            userProfile?.nome || user?.displayName || 'Eu',
            user?.uid || ''
        );
    };

    const abrirModalNovoMovimento = (tipoInicial = 'despesa') => {
        if (!eMesAtual) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setGastoEmEdicao(null);
        setTipoMovimentoModal(tipoInicial);
        setNovaLoja('');
        setNovoValor('');
        setNovaCategoria(tipoInicial === 'entrada' ? CATEGORIAS_DE_ENTRADA[0] : CATEGORIAS_DE_GASTO[0]);
        setQuemGastou(userProfile?.nome || user?.displayName || nomesMembros[0] || 'Eu');
        setModalVisivel(true);
    };

    const alternarTipoNoModal = (novoTipo) => {
        if (tipoMovimentoModal === novoTipo) return;
        Haptics.selectionAsync();
        setTipoMovimentoModal(novoTipo);
        setNovaCategoria(novoTipo === 'entrada' ? CATEGORIAS_DE_ENTRADA[0] : CATEGORIAS_DE_GASTO[0]);
    };

    const guardarMovimento = async () => {
        if (!novoValor || !novaLoja || !novaCategoria) {
            toast.warning("Por favor, preenche todos os campos!", "Campos em Falta");
            return;
        }
        if (!familyId) return;

        try {
            const valorFormatado = Number(novoValor.trim().replace(',', '.'));
            if (!Number.isFinite(valorFormatado) || valorFormatado <= 0) {
                toast.warning("Indica um valor superior a zero.", "Valor Inválido");
                return;
            }
            const dataAtual = new Date();
            const diaStr = String(dataAtual.getDate()).padStart(2, '0');
            const mesStr = String(dataAtual.getMonth() + 1).padStart(2, '0');

            const nomePadrao = userProfile?.nome || user?.displayName || nomesMembros[0] || 'Eu';
            const pessoaResponsavel = nomesMembros.length > 1 ? quemGastou : nomePadrao;
            const membroObj = membrosFamilia.find(m => m.nome === pessoaResponsavel);
            const eEntrada = tipoMovimentoModal === 'entrada';

            if (eEntrada) {
                const dadosEntrada = {
                    familyId: familyId,
                    descricao: novaLoja.trim(),
                    valor: valorFormatado,
                    data: gastoEmEdicao?.data || `${diaStr}/${mesStr}`,
                    quem: pessoaResponsavel,
                    quemUid: membroObj?.uid || user?.uid || '',
                    categoria: novaCategoria,
                    mesReferencia: gastoEmEdicao?.mesReferencia || chaveDoMes(mesSelecionado),
                    timestamp: gastoEmEdicao?.timestamp || Date.now(),
                };

                if (gastoEmEdicao) {
                    await editarEntrada(gastoEmEdicao.id, dadosEntrada);
                    toast.success(`Entrada "${novaLoja.trim()}" atualizada.`, "Atualizado");
                } else {
                    await adicionarEntrada(dadosEntrada);
                    toast.success(`Entrada de +${valorFormatado.toFixed(2)} € registada.`, "Entrada Registada");
                }
            } else {
                const dadosGasto = {
                    familyId: familyId,
                    loja: novaLoja.trim(),
                    valor: valorFormatado,
                    data: gastoEmEdicao?.data || `${diaStr}/${mesStr}`,
                    quem: pessoaResponsavel,
                    quemUid: membroObj?.uid || user?.uid || '',
                    categoria: novaCategoria,
                    mesReferencia: gastoEmEdicao?.mesReferencia || chaveDoMes(mesSelecionado),
                    timestamp: gastoEmEdicao?.timestamp || Date.now(),
                };

                if (gastoEmEdicao) {
                    await editarGasto(gastoEmEdicao.id, dadosGasto);
                    toast.success(`Despesa em ${novaLoja.trim()} atualizada.`, "Atualizado");
                } else {
                    await adicionarGasto(dadosGasto);
                    toast.success(`Despesa de ${valorFormatado.toFixed(2)} € registada.`, "Despesa Registada");
                }
            }

            setNovaLoja('');
            setNovoValor('');
            setNovaCategoria(CATEGORIAS_DE_GASTO[0]);
            setQuemGastou(userProfile?.nome || 'Eu');
            setGastoEmEdicao(null);
            setModalVisivel(false);

        } catch (error) {
            console.error("Erro ao guardar movimento:", error);
            if (error?.code === 'permission-denied') {
                toast.error("Sem permissão no Firestore. Verifica as regras de segurança da coleção 'entradas'.", "Permissão Negada");
            } else {
                toast.error(error?.message || "Ocorreu um erro ao guardar o movimento.", "Erro");
            }
        }
    };

    const gerirGasto = (despesa) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setGastoSelecionadoAcoes(despesa);
    };

    const nomesMembros = membrosFamilia.map(m => m.nome);
    const listaFiltrosPessoa = ['Todos', ...nomesMembros];
    const nomeFamilia = isIndividualMode
        ? (userProfile?.nome || user?.displayName || familyData?.nome || 'Meu Orçamento')
        : (familyData?.nome || 'Orçamento Familiar');
    const iniciaisFamilia = nomeFamilia
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(p => p[0].toUpperCase())
        .join('') || 'ST';

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
            <StatusBar style={isDarkMode ? "light" : "dark"} />

            {/* TOP APP BAR: Swiss Minimal Header */}
            <View style={[
                styles.header,
                {
                    backgroundColor: colors.cardBg,
                    borderBottomColor: colors.border,
                    paddingTop: Platform.OS === 'web' ? 'calc(env(safe-area-inset-top, 0px) + 14px)' : Math.max(insets.top + 6, 14),
                }
            ]}>
                <View style={styles.headerBrandRow}>
                    <View style={[styles.monogramBox, { backgroundColor: colors.primary }]}>
                        <Text style={styles.monogramText}>{iniciaisFamilia}</Text>
                    </View>
                    <View style={styles.headerTextCol}>
                        <Text
                            style={[styles.headerOverline, { color: colors.textLight }]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                        >
                            {isIndividualMode ? 'ORÇAMENTO INDIVIDUAL' : 'ORÇAMENTO PARTILHADO'}
                        </Text>
                        <Text style={[styles.headerTitle, { color: colors.textDark }]} numberOfLines={1}>
                            {nomeFamilia}
                        </Text>
                    </View>
                </View>

                <View style={[styles.seletorMes, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                    <TouchableOpacity
                        accessibilityLabel="Ver mês anterior"
                        disabled={!mesAnteriorDisponivel}
                        onPress={() => {
                            Haptics.selectionAsync();
                            setMesSelecionado(mesAnteriorDisponivel);
                        }}
                        style={[styles.botaoMes, !mesAnteriorDisponivel && styles.botaoMesDesativado]}
                    >
                        <Ionicons name="chevron-back" size={16} color={colors.textDark} />
                    </TouchableOpacity>
                    <Text style={[styles.rotuloMes, { color: colors.textDark }]}>
                        {rotuloDoMes(mesSelecionado)}
                    </Text>
                    <TouchableOpacity
                        accessibilityLabel="Ver mês seguinte"
                        disabled={!podeAvancarMes}
                        onPress={() => {
                            Haptics.selectionAsync();
                            setMesSelecionado((mes) => alterarMes(mes, 1));
                        }}
                        style={[styles.botaoMes, !podeAvancarMes && styles.botaoMesDesativado]}
                    >
                        <Ionicons name="chevron-forward" size={16} color={colors.textDark} />
                    </TouchableOpacity>
                </View>
            </View>

            <ScrollView
                style={styles.scrollContainer}
                contentContainerStyle={{ paddingBottom: 120 }}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={atualizando}
                        onRefresh={aoAtualizar}
                        tintColor={colors.primaryLight}
                    />
                }
            >
                {/* BARRA DE AÇÃO RÁPIDA NO TOPO (Swiss Grid High-Contrast) */}
                <View style={styles.topSection}>
                    <TouchableOpacity
                        activeOpacity={0.85}
                        disabled={!eMesAtual}
                        onPress={() => abrirModalNovoMovimento('despesa')}
                        style={[
                            styles.quickActionBanner,
                            {
                                backgroundColor: isDarkMode ? colors.cardBg : '#111827',
                                borderColor: colors.border,
                            },
                            !eMesAtual && styles.fabDesativado
                        ]}
                    >
                        <View style={styles.quickActionLeft}>
                            <View style={[styles.quickActionIconBox, { backgroundColor: '#10B981' }]}>
                                <Ionicons name="flash" size={20} color="#FFFFFF" />
                            </View>
                            <View>
                                <Text style={styles.quickActionOverline}>AÇÃO RÁPIDA</Text>
                                <Text style={styles.quickActionTitle}>Adicionar Movimento</Text>
                            </View>
                        </View>

                        <View style={styles.quickActionBtn}>
                            <Ionicons name="add" size={22} color="#FFFFFF" />
                        </View>
                    </TouchableOpacity>

                    {/* 1. HERO CARD SWISS BENTO */}
                    {carregando ? (
                        <SkeletonHeader />
                    ) : (
                        <View style={[
                            styles.heroBentoCard,
                            {
                                backgroundColor: colors.cardBg,
                                borderColor: colors.border,
                            }
                        ]}>
                            <View style={[styles.heroTopRow, { borderBottomColor: colors.borderSubtle || colors.border }]}>
                                <View style={styles.heroLabelGroup}>
                                    <Text style={[styles.heroLabel, { color: colors.textLight }]}>
                                        {isIndividualMode ? 'SALDO DISPONÍVEL INDIVIDUAL' : 'SALDO DISPONÍVEL FAMILIAR'}
                                    </Text>
                                    <View style={styles.liveBadge}>
                                        <Text style={styles.liveBadgeText}>AO VIVO</Text>
                                    </View>
                                </View>
                                <TouchableOpacity
                                    accessibilityLabel={saldoOculto ? "Mostrar saldo" : "Ocultar saldo"}
                                    onPress={() => {
                                        Haptics.selectionAsync();
                                        setSaldoOculto(!saldoOculto);
                                    }}
                                    style={{ padding: 4 }}
                                >
                                    <Ionicons
                                        name={saldoOculto ? "eye-off-outline" : "eye-outline"}
                                        size={18}
                                        color={colors.textDark}
                                    />
                                </TouchableOpacity>
                            </View>

                            <View style={styles.saldoBaselineRow}>
                                <Text style={[
                                    styles.saldoText,
                                    { color: saldoDisponivel < 0 ? colors.danger : colors.textDark }
                                ]}>
                                    {saldoOculto ? '••••••••' : `${saldoDisponivel.toFixed(2)} €`}
                                </Text>
                                <Text style={[styles.saldoSubMeta, { color: colors.textLight }]}>
                                    de {totalEntradas.toFixed(0)} € recebidos
                                </Text>
                            </View>

                            {/* Indicador de Consumo */}
                            <View style={styles.consumoBlock}>
                                <View style={styles.consumoRowText}>
                                    <Text style={[styles.consumoInfoText, { color: colors.textMuted }]}>
                                        {pctConsumida.toFixed(0)}% consumido • ritmo mensal
                                    </Text>
                                    <Text style={[
                                        styles.consumoRestanteText,
                                        { color: saldoDisponivel >= 0 ? '#047857' : colors.danger }
                                    ]}>
                                        {saldoOculto ? '•••• €' : `${Math.max(saldoDisponivel, 0).toFixed(0)} € restantes`}
                                    </Text>
                                </View>
                                <View style={[
                                    styles.consumoTrack,
                                    {
                                        backgroundColor: colors.trackBg,
                                        borderColor: colors.border,
                                    }
                                ]}>
                                    <View style={[
                                        styles.consumoFill,
                                        {
                                            width: `${pctConsumida}%`,
                                            backgroundColor: pctConsumida > 90 ? colors.danger : '#10B981',
                                        }
                                    ]} />
                                </View>
                            </View>

                            {/* Grid de 2 Mini-Cards Bento */}
                            <View style={styles.bentoMiniRow}>
                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    onPress={() => eMesAtual ? abrirModalNovoMovimento('entrada') : setFiltroTipo('Entradas')}
                                    style={[
                                        styles.bentoMiniCard,
                                        {
                                            backgroundColor: colors.background,
                                            borderColor: colors.borderSubtle || colors.border,
                                        }
                                    ]}
                                >
                                    <View style={styles.bentoMiniHeader}>
                                        <Text style={[styles.bentoMiniLabel, { color: colors.textLight }]}>
                                            ENTRADAS
                                        </Text>
                                        <Ionicons name={eMesAtual ? "add-circle-outline" : "arrow-up"} size={15} color="#059669" />
                                    </View>
                                    <Text style={[styles.bentoMiniValue, { color: '#059669' }]}>
                                        +{totalEntradas.toFixed(2)} €
                                    </Text>
                                    <Text style={[styles.bentoMiniFoot, { color: '#059669' }]}>
                                        {entradas.length} {entradas.length === 1 ? 'entrada' : 'entradas'}{eMesAtual ? ' • Tocar p/ +' : ''}
                                    </Text>
                                </TouchableOpacity>

                                <View style={[
                                    styles.bentoMiniCard,
                                    {
                                        backgroundColor: colors.background,
                                        borderColor: colors.borderSubtle || colors.border,
                                    }
                                ]}>
                                    <View style={styles.bentoMiniHeader}>
                                        <Text style={[styles.bentoMiniLabel, { color: colors.textLight }]}>
                                            FIXAS PAGAS
                                        </Text>
                                        <Ionicons name="lock-closed-outline" size={14} color={colors.textDark} />
                                    </View>
                                    <Text style={[styles.bentoMiniValue, { color: colors.textDark }]}>
                                        -{totalEssenciais.toFixed(2)} €
                                    </Text>
                                    <Text style={[styles.bentoMiniFoot, { color: colors.textLight }]}>
                                        {despesasFixasPagasNoMes.length}/{despesasEssenciais.length} liquidadas
                                    </Text>
                                </View>
                            </View>
                        </View>
                    )}
                </View>

                {/* 2. SECÇÃO DAS DESPESAS FIXAS (CARROSSEL HORIZONTAL SWISS GRID) */}
                <View style={styles.section}>
                    <TouchableOpacity
                        style={styles.sectionHeaderClickable}
                        activeOpacity={0.7}
                        onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            if (Platform.OS !== 'web') {
                                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                            }
                            setDespesasFixasExpandidas(!despesasFixasExpandidas);
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={[styles.sectionTitle, { color: colors.textDark, marginBottom: 0 }]}>
                                DESPESAS MENSAIS FIXAS
                            </Text>
                            {despesasEssenciais.length > 0 && (
                                <View style={[
                                    styles.badgeContagemFixas,
                                    {
                                        backgroundColor: colors.primarySoft,
                                        borderColor: colors.primaryLight,
                                    }
                                ]}>
                                    <Text style={[styles.badgeContagemFixasTexto, { color: '#065F46' }]}>
                                        {despesasFixasPagasNoMes.length} de {despesasEssenciais.length}
                                    </Text>
                                </View>
                            )}
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Text style={[styles.verTodasLink, { color: colors.textDark }]}>
                                {despesasFixasExpandidas ? 'Ocultar' : 'Ver todas'}
                            </Text>
                            <Ionicons
                                name={despesasFixasExpandidas ? "chevron-up" : "chevron-down"}
                                size={16}
                                color={colors.textDark}
                            />
                        </View>
                    </TouchableOpacity>

                    {despesasFixasExpandidas && (
                        <View style={{ marginTop: 10 }}>
                            {despesasEssenciais.length === 0 ? (
                                <View style={[styles.emptyFixasBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                                    <Text style={{ color: colors.textLight, fontSize: 13, textAlign: 'center', fontFamily: 'Inter_500Medium' }}>
                                        Nenhuma despesa mensal configurada no Perfil.
                                    </Text>
                                </View>
                            ) : (
                                <ScrollView
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={styles.fixasCarouselContent}
                                >
                                    {despesasEssenciais.map((item) => {
                                        const estaPaga = despesaFoiPagaNoMes(item);
                                        const quemPagou = obterQuemPagouNoMes(item);
                                        const metaCat = obterMetaCategoria(item.categoria || 'Casa');

                                        return (
                                            <TouchableOpacity
                                                key={item.id}
                                                style={[
                                                    styles.essencialCard,
                                                    {
                                                        backgroundColor: colors.cardBg,
                                                        borderColor: colors.border,
                                                    },
                                                    !estaPaga && styles.essencialCardPendente,
                                                ]}
                                                activeOpacity={0.75}
                                                onPress={() => handleAlternarPagamentoFixo(item.id, estaPaga)}
                                            >
                                                <View style={styles.essencialTopRow}>
                                                    <View style={[
                                                        styles.essencialIconBox,
                                                        {
                                                            backgroundColor: estaPaga ? '#D1FAE5' : '#FEF3C7',
                                                        }
                                                    ]}>
                                                        <Ionicons
                                                            name={metaCat.icone}
                                                            size={18}
                                                            color={estaPaga ? '#065F46' : '#92400E'}
                                                        />
                                                    </View>

                                                    <View style={[
                                                        styles.statusPill,
                                                        estaPaga
                                                            ? { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }
                                                            : { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }
                                                    ]}>
                                                        <Text style={[
                                                            styles.statusPillText,
                                                            { color: estaPaga ? '#065F46' : '#92400E' }
                                                        ]}>
                                                            {estaPaga ? 'PAGO' : 'PENDENTE'}
                                                        </Text>
                                                    </View>
                                                </View>

                                                <View style={styles.essencialBottomGroup}>
                                                    <Text
                                                        style={[
                                                            styles.lojaText,
                                                            { color: colors.textMuted },
                                                            estaPaga && styles.textoRiscado
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {item.nome}
                                                    </Text>

                                                    <View style={styles.essencialValorRow}>
                                                        <Text style={[
                                                            styles.valorFixo,
                                                            { color: colors.textDark },
                                                            estaPaga && styles.textoRiscado
                                                        ]}>
                                                            {Number(item.valor).toFixed(2)} €
                                                        </Text>

                                                        {!estaPaga && (
                                                            <View style={[styles.btnPagarMini, { backgroundColor: colors.primary }]}>
                                                                <Text style={styles.btnPagarMiniText}>PAGAR</Text>
                                                            </View>
                                                        )}
                                                    </View>

                                                    <Text style={[
                                                        styles.detalheText,
                                                        { color: estaPaga ? colors.textLight : '#B45309' }
                                                    ]} numberOfLines={1}>
                                                        {item.diaVencimento ? `Dia ${item.diaVencimento} • ` : ''}
                                                        {estaPaga ? (quemPagou ? `Por ${quemPagou}` : 'Liquidado') : 'Toque p/ liquidar'}
                                                    </Text>
                                                </View>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                            )}
                        </View>
                    )}
                </View>

                {/* 3. SECÇÃO PARA ONDE VAI O DINHEIRO */}
                <View style={styles.section}>
                    <View style={[styles.graficoCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                        <View style={[styles.graficoHeaderRow, { borderBottomColor: colors.borderSubtle || colors.border }]}>
                            <View>
                                <Text style={[styles.sectionTitle, { color: colors.textDark, marginBottom: 2 }]}>
                                    PARA ONDE VAI O DINHEIRO
                                </Text>
                                <Text style={[styles.graficoSubtitle, { color: colors.textLight }]}>
                                    Distribuição de consumo no ciclo atual
                                </Text>
                            </View>
                            <View style={[styles.esteMesTag, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                <Text style={[styles.esteMesTagText, { color: colors.textDark }]}>ESTE MÊS</Text>
                            </View>
                        </View>

                        <CategoryDonutChart dados={gastosPorCategoria} limites={limitesCategorias} />
                    </View>
                </View>

                {/* 4. SECÇÃO DOS GASTOS VARIÁVEIS */}
                <View style={[styles.section, { paddingBottom: 100 }]}>
                    <View style={styles.gastosHeaderRow}>
                        <View>
                            <Text style={[styles.sectionTitle, { color: colors.textDark, marginBottom: 2 }]}>
                                MOVIMENTOS RECENTES
                            </Text>
                            <Text style={[styles.graficoSubtitle, { color: colors.textLight }]}>
                                Entradas e despesas combinadas da família
                            </Text>
                        </View>
                    </View>

                    {/* Barra de Pesquisa e Filtros */}
                    <View style={styles.pesquisaContainer}>
                        <View style={[styles.inputPesquisaBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                            <Ionicons name="search-outline" size={18} color={colors.textLight} style={{ marginRight: 8 }} />
                            <TextInput
                                style={[styles.inputPesquisa, { color: colors.textDark }]}
                                placeholder="Pesquisar transação ou categoria..."
                                placeholderTextColor={colors.textDisabled}
                                value={textoPesquisa}
                                onChangeText={setTextoPesquisa}
                            />
                            {textoPesquisa !== '' && (
                                <TouchableOpacity onPress={() => setTextoPesquisa('')}>
                                    <Ionicons name="close-circle" size={18} color={colors.textDisabled} />
                                </TouchableOpacity>
                            )}
                        </View>

                        {/* Filtro de Tipo: Todos / Despesas / Entradas */}
                        <View style={styles.filtroTipoRow}>
                            {[
                                { label: 'Todos', count: movimentosUnificados.length },
                                { label: 'Despesas', count: gastosVariaveis.length },
                                { label: 'Entradas', count: entradas.length },
                            ].map((tab) => {
                                const ativo = filtroTipo === tab.label;
                                const corAtivo = tab.label === 'Entradas' ? '#059669' : colors.primary;
                                return (
                                    <TouchableOpacity
                                        key={tab.label}
                                        style={[
                                            styles.filtroTipoBtn,
                                            {
                                                backgroundColor: ativo ? corAtivo : colors.cardBg,
                                                borderColor: ativo ? corAtivo : colors.border,
                                            }
                                        ]}
                                        onPress={() => {
                                            Haptics.selectionAsync();
                                            setFiltroTipo(tab.label);
                                        }}
                                    >
                                        <Text style={[
                                            styles.filtroTipoBtnText,
                                            { color: ativo ? '#FFFFFF' : colors.textDark }
                                        ]}>
                                            {tab.label} ({tab.count})
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                            {listaFiltrosPessoa.map((pessoa) => {
                                const ativo = filtroPessoa === pessoa;
                                const contagem = pessoa === 'Todos'
                                    ? movimentosBaseTipo.length
                                    : movimentosBaseTipo.filter(g => g.quem === pessoa).length;

                                return (
                                    <TouchableOpacity
                                        key={pessoa}
                                        style={[
                                            styles.chipPessoa,
                                            {
                                                backgroundColor: ativo ? colors.primary : colors.cardBg,
                                                borderColor: colors.border,
                                            }
                                        ]}
                                        onPress={() => {
                                            Haptics.selectionAsync();
                                            setFiltroPessoa(pessoa);
                                        }}
                                    >
                                        <Text style={[
                                            styles.chipTexto,
                                            { color: ativo ? '#FFFFFF' : colors.textDark }
                                        ]}>
                                            {pessoa} ({contagem})
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>

                    {carregando ? (
                        <View style={{ gap: 10 }}>
                            <SkeletonExpenseCard />
                            <SkeletonExpenseCard />
                            <SkeletonExpenseCard />
                        </View>
                    ) : movimentosUnificados.length === 0 ? (
                        <EmptyState
                            title="Sem movimentos registados"
                            subtitle="Usa o botão Novo Movimento para adicionar a primeira entrada ou despesa deste mês."
                            icon="swap-vertical-outline"
                        />
                    ) : movimentosFiltrados.length === 0 ? (
                        <View style={[styles.semResultadosBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                            <Ionicons name="filter-outline" size={32} color={colors.textDisabled} />
                            <Text style={[styles.semResultadosTexto, { color: colors.textLight }]}>
                                Nenhum movimento encontrado para os filtros aplicados.
                            </Text>
                            <TouchableOpacity
                                style={[styles.btnLimparFiltros, { backgroundColor: colors.primary }]}
                                onPress={() => { setTextoPesquisa(''); setFiltroTipo('Todos'); setFiltroPessoa('Todos'); }}
                            >
                                <Text style={[styles.txtLimparFiltros, { color: '#FFFFFF' }]}>LIMPAR FILTROS</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        movimentosFiltrados.map((item) => (
                            <ExpenseCard key={`${item.tipo}_${item.id}`} expense={item} onTouch={gerirGasto} />
                        ))
                    )}
                </View>
            </ScrollView>

            {/* Botão Flutuante Swiss Grid */}
            <TouchableOpacity
                disabled={!eMesAtual}
                style={[
                    styles.fab,
                    {
                        backgroundColor: '#10B981',
                        borderColor: colors.border,
                    },
                    !eMesAtual && styles.fabDesativado
                ]}
                activeOpacity={0.85}
                onPress={() => abrirModalNovoMovimento('despesa')}
            >
                <Ionicons name="add" size={30} color="#FFFFFF" />
            </TouchableOpacity>

            {/* MODAL DE AÇÕES DA DESPESA (Editar / Apagar / Cancelar) */}
            <Modal
                animationType="fade"
                transparent={true}
                visible={!!gastoSelecionadoAcoes}
                onRequestClose={() => setGastoSelecionadoAcoes(null)}
            >
                <TouchableOpacity
                    style={styles.modalFundo}
                    activeOpacity={1}
                    onPress={() => setGastoSelecionadoAcoes(null)}
                >
                    <View
                        style={[
                            styles.modalContent,
                            {
                                backgroundColor: colors.cardBg,
                                borderColor: colors.border,
                                padding: 20,
                                width: '90%',
                                maxWidth: 380,
                            }
                        ]}
                    >
                        {/* Header com dados do gasto */}
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                            <View style={{ flex: 1, marginRight: 8 }}>
                                <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18, color: colors.textDark }} numberOfLines={1}>
                                    {gastoSelecionadoAcoes?.descricao || gastoSelecionadoAcoes?.loja}
                                </Text>
                                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: colors.textLight, marginTop: 4 }}>
                                    {gastoSelecionadoAcoes?.categoria} • {gastoSelecionadoAcoes?.tipo === 'entrada' ? '+' : '-'}{Math.abs(gastoSelecionadoAcoes?.valor || 0).toFixed(2)} € • {gastoSelecionadoAcoes?.quem}
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => setGastoSelecionadoAcoes(null)} style={{ padding: 4 }}>
                                <Ionicons name="close" size={24} color={colors.textDark} />
                            </TouchableOpacity>
                        </View>

                        {/* Botão EDITAR */}
                        <TouchableOpacity
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                backgroundColor: colors.inputBg,
                                borderColor: colors.border,
                                borderWidth: 1,
                                paddingVertical: 14,
                                paddingHorizontal: 18,
                                borderRadius: 999,
                                marginBottom: 10,
                                gap: 10,
                            }}
                            activeOpacity={0.8}
                            onPress={() => {
                                const item = gastoSelecionadoAcoes;
                                const eEntrada = item.tipo === 'entrada';
                                const listaCats = eEntrada ? CATEGORIAS_DE_ENTRADA : CATEGORIAS_DE_GASTO;
                                setGastoSelecionadoAcoes(null);
                                setTipoMovimentoModal(eEntrada ? 'entrada' : 'despesa');
                                setNovoValor(item.valor.toString().replace('.', ','));
                                setNovaLoja(item.descricao || item.loja || '');
                                setNovaCategoria(listaCats.includes(item.categoria) ? item.categoria : 'Outros');
                                setQuemGastou(item.quem);
                                setGastoEmEdicao(item);
                                setModalVisivel(true);
                            }}
                        >
                            <Ionicons name="create-outline" size={19} color={colors.textDark} />
                            <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, color: colors.textDark }}>
                                {gastoSelecionadoAcoes?.tipo === 'entrada' ? 'Editar Entrada' : 'Editar Despesa'}
                            </Text>
                        </TouchableOpacity>

                        {/* Botão APAGAR */}
                        <TouchableOpacity
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                backgroundColor: colors.dangerSoft,
                                paddingVertical: 14,
                                paddingHorizontal: 18,
                                borderRadius: 999,
                                marginBottom: 6,
                                gap: 10,
                            }}
                            activeOpacity={0.8}
                            onPress={async () => {
                                const item = gastoSelecionadoAcoes;
                                const eEntrada = item.tipo === 'entrada';
                                const tituloItem = item.descricao || item.loja;
                                setGastoSelecionadoAcoes(null);
                                try {
                                    if (eEntrada) {
                                        await eliminarEntrada(item.id);
                                        toast.info(`Entrada "${tituloItem}" apagada.`, "Entrada Removida");
                                    } else {
                                        await eliminarGasto(item.id);
                                        toast.info(`Despesa em ${tituloItem} apagada.`, "Despesa Removida");
                                    }
                                } catch (error) {
                                    toast.error("Não foi possível apagar o movimento.", "Erro");
                                }
                            }}
                        >
                            <Ionicons name="trash-outline" size={19} color={colors.danger} />
                            <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, color: colors.danger }}>
                                {gastoSelecionadoAcoes?.tipo === 'entrada' ? 'Eliminar Entrada' : 'Eliminar Despesa'}
                            </Text>
                        </TouchableOpacity>

                        {/* Botão CANCELAR */}
                        <TouchableOpacity
                            style={{
                                alignItems: 'center',
                                paddingVertical: 10,
                                marginTop: 4,
                            }}
                            onPress={() => setGastoSelecionadoAcoes(null)}
                        >
                            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: colors.textLight }}>
                                Cancelar
                            </Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>

            {/* MODAL ADICIONAR / EDITAR GASTO */}
            <Modal animationType="fade" transparent={true} visible={modalVisivel} onRequestClose={() => setModalVisivel(false)}>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalFundo}>
                    <View style={[styles.modalContent, { backgroundColor: colors.modalContent, borderColor: colors.border, maxHeight: '90%' }]}>
                        <View style={[styles.modalHeader, { borderBottomColor: colors.borderSubtle || colors.border }]}>
                            <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                                {gastoEmEdicao
                                    ? (tipoMovimentoModal === 'entrada' ? "EDITAR ENTRADA" : "EDITAR DESPESA")
                                    : (tipoMovimentoModal === 'entrada' ? "ADICIONAR ENTRADA" : "ADICIONAR DESPESA")}
                            </Text>
                            <TouchableOpacity onPress={() => setModalVisivel(false)}>
                                <Ionicons name="close" size={26} color={colors.textDark} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
                            {!gastoEmEdicao && (
                                <View style={styles.tipoToggleRow}>
                                    <TouchableOpacity
                                        activeOpacity={0.8}
                                        style={[
                                            styles.tipoToggleBtn,
                                            {
                                                backgroundColor: tipoMovimentoModal === 'despesa' ? colors.primary : colors.inputBg,
                                                borderColor: tipoMovimentoModal === 'despesa' ? colors.primary : colors.border,
                                            }
                                        ]}
                                        onPress={() => alternarTipoNoModal('despesa')}
                                    >
                                        <Ionicons
                                            name="remove-circle-outline"
                                            size={16}
                                            color={tipoMovimentoModal === 'despesa' ? '#FFFFFF' : colors.textDark}
                                        />
                                        <Text style={[
                                            styles.tipoToggleBtnText,
                                            { color: tipoMovimentoModal === 'despesa' ? '#FFFFFF' : colors.textDark }
                                        ]}>
                                            DESPESA
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        activeOpacity={0.8}
                                        style={[
                                            styles.tipoToggleBtn,
                                            {
                                                backgroundColor: tipoMovimentoModal === 'entrada' ? '#059669' : colors.inputBg,
                                                borderColor: tipoMovimentoModal === 'entrada' ? '#059669' : colors.border,
                                            }
                                        ]}
                                        onPress={() => alternarTipoNoModal('entrada')}
                                    >
                                        <Ionicons
                                            name="add-circle-outline"
                                            size={16}
                                            color={tipoMovimentoModal === 'entrada' ? '#FFFFFF' : colors.textDark}
                                        />
                                        <Text style={[
                                            styles.tipoToggleBtnText,
                                            { color: tipoMovimentoModal === 'entrada' ? '#FFFFFF' : colors.textDark }
                                        ]}>
                                            ENTRADA
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            )}

                            <TextInput
                                style={[
                                    styles.inputGrande,
                                    {
                                        color: tipoMovimentoModal === 'entrada' ? '#059669' : colors.textDark,
                                        borderBottomColor: tipoMovimentoModal === 'entrada' ? '#059669' : colors.border,
                                    }
                                ]}
                                placeholder="0,00 €"
                                placeholderTextColor={colors.textDisabled}
                                keyboardType="decimal-pad"
                                value={novoValor}
                                onChangeText={setNovoValor}
                                autoFocus={true}
                            />

                            <Text style={[styles.labelPessoa, { color: colors.textMuted }]}>
                                {tipoMovimentoModal === 'entrada' ? 'ORIGEM / DESCRIÇÃO' : 'DESCRIÇÃO / LOJA'}
                            </Text>
                            <TextInput
                                style={[styles.inputNormal, { backgroundColor: colors.inputBg, color: colors.textDark, borderColor: colors.border }]}
                                placeholder={tipoMovimentoModal === 'entrada' ? 'Ex: Salário, Venda Vinted, Bónus' : 'Onde foi a compra? (Ex: Continente)'}
                                placeholderTextColor={colors.textDisabled}
                                value={novaLoja}
                                onChangeText={setNovaLoja}
                            />

                            <Text style={[styles.labelPessoa, { color: colors.textMuted }]}>CATEGORIA</Text>
                            <View style={styles.categoriasGrid}>
                                {(tipoMovimentoModal === 'entrada' ? CATEGORIAS_DE_ENTRADA : CATEGORIAS_DE_GASTO).map((categoria) => {
                                    const selecionada = novaCategoria === categoria;
                                    const meta = obterMetaCategoria(categoria);
                                    return (
                                        <TouchableOpacity
                                            key={categoria}
                                            style={[
                                                styles.chipCategoriaModal,
                                                {
                                                    backgroundColor: selecionada ? colors.primary : colors.inputBg,
                                                    borderColor: selecionada ? colors.primary : colors.borderSubtle || colors.border,
                                                }
                                            ]}
                                            onPress={() => {
                                                Haptics.selectionAsync();
                                                setNovaCategoria(categoria);
                                            }}
                                        >
                                            <Ionicons
                                                name={meta.icone}
                                                size={15}
                                                color={selecionada ? '#10B981' : colors.textMuted}
                                            />
                                            <Text style={[
                                                styles.chipCategoriaModalTexto,
                                                { color: selecionada ? '#FFFFFF' : colors.textDark }
                                            ]}>
                                                {categoria}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            {nomesMembros.length > 1 && (
                                <>
                                    <Text style={[styles.labelPessoa, { color: colors.textMuted }]}>
                                        {tipoMovimentoModal === 'entrada' ? 'QUEM RECEBEU?' : 'QUEM GASTOU?'}
                                    </Text>
                                    <View style={styles.quemContainer}>
                                        {nomesMembros.map((nomeMembro) => {
                                            const eSelecionado = quemGastou === nomeMembro;
                                            return (
                                                <TouchableOpacity
                                                    key={nomeMembro}
                                                    style={[
                                                        styles.btnQuem,
                                                        {
                                                            backgroundColor: eSelecionado ? colors.primary : colors.inputBg,
                                                            borderColor: colors.border,
                                                        }
                                                    ]}
                                                    onPress={() => {
                                                        Haptics.selectionAsync();
                                                        setQuemGastou(nomeMembro);
                                                    }}
                                                >
                                                    <Text style={[
                                                        styles.btnQuemTexto,
                                                        { color: eSelecionado ? '#FFFFFF' : colors.textDark }
                                                    ]}>
                                                        {nomeMembro}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                </>
                            )}

                            <TouchableOpacity
                                style={[styles.btnGuardar, { backgroundColor: '#10B981', borderColor: colors.border }]}
                                onPress={guardarMovimento}
                            >
                                <Text style={styles.btnGuardarTexto}>
                                    {tipoMovimentoModal === 'entrada' ? 'GUARDAR ENTRADA' : 'GUARDAR DESPESA'}
                                </Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
}
