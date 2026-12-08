import { useState, useEffect, useRef, useCallback } from 'react';
import { Platform } from 'react-native';
import {
    useAudioRecorder,
    useAudioRecorderState,
    RecordingPresets,
    getRecordingPermissionsAsync,
    requestRecordingPermissionsAsync,
    setAudioModeAsync,
} from 'expo-audio';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';

const DURACAO_MAXIMA_SEGUNDOS = 60;

function normalizarAudioUriNativo(uri) {
    if (!uri || typeof uri !== 'string') return null;
    if (Platform.OS === 'web') return uri;
    if (uri.startsWith('file://') || uri.startsWith('content://')) return uri;
    if (uri.startsWith('/')) return `file://${uri}`;
    return uri;
}

export function useVoiceRecorder({ onMaxDurationReached } = {}) {
    const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
    const recorderState = useAudioRecorderState(recorder, 200);
    const [aPreparar, setAPreparar] = useState(false);
    const autoStopDisparadoRef = useRef(false);

    const limparAudioTemporario = useCallback(async (uri) => {
        if (!uri) return;
        try {
            if (Platform.OS === 'web') {
                if (typeof URL !== 'undefined' && uri.startsWith('blob:')) {
                    URL.revokeObjectURL(uri);
                }
            } else {
                const uriLimpa = normalizarAudioUriNativo(uri);
                if (uriLimpa) {
                    await FileSystemLegacy.deleteAsync(uriLimpa, { idempotent: true });
                }
            }
        } catch {
            // Limpeza silenciosa de cache temporária
        }
    }, []);

    const garantirPermissaoMicrofone = useCallback(async () => {
        const atual = await getRecordingPermissionsAsync();
        if (atual.granted) return true;

        const pedido = await requestRecordingPermissionsAsync();
        return Boolean(pedido.granted);
    }, []);

    const iniciarGravacao = useCallback(async () => {
        if (aPreparar || recorderState.isRecording) return false;

        try {
            setAPreparar(true);
            autoStopDisparadoRef.current = false;

            const permitido = await garantirPermissaoMicrofone();
            if (!permitido) {
                throw new Error('PERMISSAO_NEGADA');
            }

            await setAudioModeAsync({
                allowsRecording: true,
                playsInSilentMode: true,
            });

            await recorder.prepareToRecordAsync();
            recorder.record({ forDuration: DURACAO_MAXIMA_SEGUNDOS });
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            return true;
        } finally {
            setAPreparar(false);
        }
    }, [aPreparar, recorderState.isRecording, garantirPermissaoMicrofone, recorder]);

    const pararGravacao = useCallback(async () => {
        const duracaoAntesDeParar = recorderState.durationMillis || 0;

        try {
            if (recorderState.isRecording || recorder.isRecording) {
                await recorder.stop();
            }
        } catch {
            // Caso o limite forDuration já tenha parado internamente o gravador
        }

        // Pequena pausa em iOS/Android para garantir que o container .m4a foi fechado em disco
        if (Platform.OS !== 'web') {
            await new Promise((resolve) => setTimeout(resolve, 120));
        }

        let rawUri = recorder.uri;
        if (!rawUri && typeof recorder.getStatus === 'function') {
            try {
                rawUri = recorder.getStatus()?.url || null;
            } catch {
                rawUri = null;
            }
        }

        const uri = normalizarAudioUriNativo(rawUri);
        const mimeType = Platform.OS === 'web' ? 'audio/webm' : 'audio/mp4';

        // Libertar modo de gravação no iOS após terminar captura
        if (Platform.OS === 'ios') {
            setAudioModeAsync({
                allowsRecording: false,
                playsInSilentMode: true,
            }).catch(() => {});
        }

        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

        return {
            uri,
            mimeType,
            durationMillis: duracaoAntesDeParar,
        };
    }, [recorder, recorderState.isRecording, recorderState.durationMillis]);

    const cancelarGravacao = useCallback(async () => {
        try {
            if (recorderState.isRecording || recorder.isRecording) {
                await recorder.stop();
            }
        } catch {
            // Ignorar erro ao cancelar
        }

        if (Platform.OS === 'ios') {
            setAudioModeAsync({
                allowsRecording: false,
                playsInSilentMode: true,
            }).catch(() => {});
        }

        const uri = normalizarAudioUriNativo(recorder.uri);
        await limparAudioTemporario(uri);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }, [recorder, recorderState.isRecording, limparAudioTemporario]);

    // Se atingir 60s, notifica opcionalmente o componente pai
    useEffect(() => {
        if (
            recorderState.isRecording &&
            recorderState.durationMillis >= DURACAO_MAXIMA_SEGUNDOS * 1000 &&
            !autoStopDisparadoRef.current
        ) {
            autoStopDisparadoRef.current = true;
            if (typeof onMaxDurationReached === 'function') {
                onMaxDurationReached();
            }
        }
    }, [recorderState.isRecording, recorderState.durationMillis, onMaxDurationReached]);

    return {
        aGravar: Boolean(recorderState.isRecording),
        aPreparar,
        duracaoMs: recorderState.durationMillis || 0,
        duracaoMaximaSegundos: DURACAO_MAXIMA_SEGUNDOS,
        iniciarGravacao,
        pararGravacao,
        cancelarGravacao,
        limparAudioTemporario,
    };
}
