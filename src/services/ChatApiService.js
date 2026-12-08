import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { fetch as expoFetch } from 'expo/fetch';
import { File as ExpoFile } from 'expo-file-system';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { auth } from './Firebase';

function extrairHostLanExpo() {
    const candidatos = [
        Constants.expoConfig?.hostUri,
        Constants.expoGoConfig?.debuggerHost,
        Constants.manifest2?.extra?.expoGo?.debuggerHost,
        Constants.experienceUrl,
    ];

    for (const bruto of candidatos) {
        if (!bruto || typeof bruto !== 'string') continue;
        const semProtocolo = bruto.replace(/^[a-zA-Z]+:\/\//, '');
        const host = semProtocolo.split('/')[0].split(':')[0].trim();
        if (host && host !== 'localhost' && host !== '127.0.0.1') {
            return host;
        }
    }

    return null;
}

export function obterApiBaseUrl() {
    const configurada = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:5080')
        .trim()
        .replace(/\/+$/, '');

    if (Platform.OS === 'web') {
        return configurada;
    }

    // No iPhone/Android físico, "localhost" refere-se ao próprio telemóvel e não ao PC.
    // Em modo LAN do Expo Go, substituímos automaticamente pelo IP local da máquina anfitriã.
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(configurada)) {
        const lanHost = extrairHostLanExpo();
        if (lanHost) {
            return configurada.replace(/\/\/(localhost|127\.0\.0\.1)/i, `//${lanHost}`);
        }
    }

    return configurada;
}

function obterDataLocalIso() {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = String(agora.getMonth() + 1).padStart(2, '0');
    const dia = String(agora.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function obterTimezoneLocal() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Lisbon';
    } catch {
        return 'Europe/Lisbon';
    }
}

function obterExtensaoPorMime(mimeType) {
    const base = (mimeType || '').split(';')[0].trim().toLowerCase();
    if (base.includes('webm')) return 'webm';
    if (base.includes('ogg')) return 'ogg';
    if (base.includes('wav')) return 'wav';
    if (base.includes('mpeg') || base.includes('mp3')) return 'mp3';
    return 'm4a';
}

async function enviarAudioNativo({ endpointUrl, idToken, audioUri, audioMimeType, texto, timezone, dataLocalIso }) {
    const uriFormatada = audioUri.startsWith('file://') || audioUri.startsWith('content://')
        ? audioUri
        : `file://${audioUri}`;

    // Confirma que o ficheiro gravado existe e não está vazio antes do upload
    const info = await FileSystemLegacy.getInfoAsync(uriFormatada);
    if (!info.exists || (typeof info.size === 'number' && info.size === 0)) {
        throw new Error('AUDIO_VAZIO');
    }

    const parametros = {
        timezone,
        dataLocalIso,
    };
    if (texto && texto.trim()) {
        parametros.texto = texto.trim();
    }

    try {
        // 1. Upload multipart nativo via URLSession/OkHttp (evita falhas de FormData do React Native em iOS)
        const resUpload = await FileSystemLegacy.uploadAsync(endpointUrl, uriFormatada, {
            httpMethod: 'POST',
            uploadType: FileSystemLegacy.FileSystemUploadType.MULTIPART,
            fieldName: 'audio',
            mimeType: audioMimeType || 'audio/mp4',
            parameters: parametros,
            headers: {
                Authorization: `Bearer ${idToken}`,
            },
            sessionType: FileSystemLegacy.FileSystemSessionType.FOREGROUND,
        });

        let dados = null;
        try {
            dados = resUpload.body ? JSON.parse(resUpload.body) : null;
        } catch {
            dados = null;
        }

        return {
            ok: resUpload.status >= 200 && resUpload.status < 300,
            status: resUpload.status,
            dados,
        };
    } catch (uploadErr) {
        // 2. Fallback para expo/fetch + ExpoFile (SDK 58 WinterCG Fetch)
        const ficheiro = new ExpoFile(uriFormatada);
        const formData = new FormData();
        formData.append('timezone', timezone);
        formData.append('dataLocalIso', dataLocalIso);
        if (texto && texto.trim()) {
            formData.append('texto', texto.trim());
        }
        formData.append('audio', ficheiro);

        const resposta = await expoFetch(endpointUrl, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${idToken}`,
            },
            body: formData,
        });

        let dados = null;
        try {
            dados = await resposta.json();
        } catch {
            dados = null;
        }

        return {
            ok: resposta.ok,
            status: resposta.status,
            dados,
        };
    }
}

export async function enviarMensagemAssistente({ texto, audioUri, audioMimeType }) {
    const currentUser = auth.currentUser;
    if (!currentUser) {
        throw new Error('Sessão expirada. Inicia sessão novamente.');
    }

    const apiBaseUrl = obterApiBaseUrl();
    const endpointUrl = `${apiBaseUrl}/api/chat/messages`;
    const idToken = await currentUser.getIdToken();
    const timezone = obterTimezoneLocal();
    const dataLocalIso = obterDataLocalIso();

    // Caso 1: Áudio em iOS / Android nativo
    if (audioUri && Platform.OS !== 'web') {
        let resultadoNativo;
        try {
            resultadoNativo = await enviarAudioNativo({
                endpointUrl,
                idToken,
                audioUri,
                audioMimeType,
                texto,
                timezone,
                dataLocalIso,
            });
        } catch (err) {
            if (err?.message === 'AUDIO_VAZIO') {
                throw new Error('A gravação de áudio ficou vazia. Tenta falar mais perto do microfone.');
            }
            console.error('Erro no envio de áudio nativo:', err);
            throw new Error(
                `Falha ao enviar o áudio para o Assistente (${apiBaseUrl}). ${err?.message || ''}`.trim()
            );
        }

        if (!resultadoNativo.ok) {
            const msgErro =
                resultadoNativo.dados?.erro || `Erro do servidor (${resultadoNativo.status}).`;
            throw new Error(msgErro);
        }

        return resultadoNativo.dados;
    }

    // Caso 2: Áudio na Web ou Texto simples (Web + Mobile)
    const headers = {
        Authorization: `Bearer ${idToken}`,
    };

    let body;
    if (audioUri && Platform.OS === 'web') {
        const formData = new FormData();
        formData.append('timezone', timezone);
        formData.append('dataLocalIso', dataLocalIso);
        if (texto && texto.trim()) {
            formData.append('texto', texto.trim());
        }

        const blobResponse = await fetch(audioUri);
        const rawBlob = await blobResponse.blob();
        const tipoFinal = rawBlob.type || audioMimeType || 'audio/webm';
        const ext = obterExtensaoPorMime(tipoFinal);
        const ficheiroWeb = new Blob([rawBlob], { type: tipoFinal });
        formData.append('audio', ficheiroWeb, `mensagem_voz.${ext}`);
        body = formData;
    } else {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify({
            texto: (texto || '').trim(),
            timezone,
            dataLocalIso,
        });
    }

    let resposta;
    try {
        resposta = await fetch(endpointUrl, {
            method: 'POST',
            headers,
            body,
        });
    } catch (networkErr) {
        throw new Error(
            `Não foi possível ligar ao servidor do Assistente (${apiBaseUrl}). Verifica se o telemóvel e o PC estão na mesma rede Wi-Fi e se a API está ativa.`
        );
    }

    let dados = null;
    try {
        dados = await resposta.json();
    } catch {
        dados = null;
    }

    if (!resposta.ok) {
        const msgErro = dados?.erro || `Erro do servidor (${resposta.status}).`;
        throw new Error(msgErro);
    }

    return dados;
}
