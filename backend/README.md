# Stash Assistant API (.NET 10 + Gemini 2.5 Flash + Firestore)

Backend do assistente conversacional (áudio e texto) do **Stash**, responsável por validar tokens do Firebase Auth, processar voz/texto multimodalmente com o **Google Gemini 2.5 Flash** e registar/editar/anular despesas e entradas diretamente no Cloud Firestore.

---

## 1. Pré-requisitos

1. **Chave da API Google Gemini** (`GEMINI_API_KEY`) criada no Google AI Studio.
2. **Service Account do Firebase Admin**:
   - Consola do Firebase -> *Definições do Projeto* -> *Contas de serviço* -> *Gerar nova chave privada* (`.json`).
3. **Regras de Segurança do Firestore (`chat_mensagens`)**:
   Adiciona a regra abaixo nas regras do teu Firestore na Consola do Firebase:

   ```javascript
   match /chat_mensagens/{msgId} {
     allow read, update, delete: if request.auth != null
                                 && resource.data.uid == request.auth.uid;
     allow create: if request.auth != null
                   && request.resource.data.uid == request.auth.uid;
   }
   ```

4. **Índice Composto Recomendado no Firestore** *(opcional no arranque graças ao fallback automático da API, mas recomendado em produção)*:
   - Coleção: `chat_mensagens`
   - Campos: `uid` (Ascendente), `familyId` (Ascendente), `timestamp` (Descendente)

---

## 2. Executar Localmente (.NET 10)

No PowerShell (na raiz do repositório):

```powershell
$env:GEMINI_API_KEY="A_TUA_GEMINI_API_KEY"
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\caminho\para\service-account.json"
dotnet run --project backend/src/Stash.Api/Stash.Api.csproj
```

A API ficará disponível em `http://localhost:5080` (`GET http://localhost:5080/api/health`).

No `.env` na raiz do projeto Expo, garante:

```env
EXPO_PUBLIC_API_URL=http://localhost:5080
```

> **Nota para testes em telemóvel físico na mesma rede Wi-Fi:** usa o IP local da tua máquina em `EXPO_PUBLIC_API_URL` (ex.: `http://192.168.1.50:5080`). Para gravar áudio na versão Web fora de `localhost`, o browser exige HTTPS.

---

## 3. Deploy em VPS Própria (Docker Compose)

1. Copia a pasta `backend/` para a tua VPS.
2. Cria um ficheiro `backend/.env` baseado em `backend/.env.example`:

   ```env
   GEMINI_API_KEY=...
   GEMINI_MODEL=gemini-2.5-flash
   FIREBASE_PROJECT_ID=o-teu-projeto
   FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
   RATE_LIMIT_PER_MINUTE=20
   ```

3. Sobe o contentor:

   ```bash
   cd backend
   docker compose up -d --build
   ```

4. Coloca o teu Reverse Proxy (Nginx / Caddy / Traefik) a apontar HTTPS (ex.: `https://api.teudominio.pt`) para `http://127.0.0.1:5080` e define `EXPO_PUBLIC_API_URL=https://api.teudominio.pt` antes de correr `npx expo export --platform web` para o Firebase Hosting.
