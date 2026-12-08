using System.Text.Json;
using FirebaseAdmin;
using FirebaseAdmin.Auth;
using Google.Apis.Auth.OAuth2;
using Google.Cloud.Firestore;

namespace Stash.Api.Services;

public sealed class FirebaseProvider
{
    public FirebaseAuth? Auth { get; }
    public FirestoreDb? Db { get; }
    public string? ProjectId { get; }
    public bool IsConfigured => Auth is not null && Db is not null;
    public string? ConfigurationError { get; }

    public FirebaseProvider(IConfiguration configuration, ILogger<FirebaseProvider> logger)
    {
        try
        {
            var inlineJson = configuration["FIREBASE_SERVICE_ACCOUNT_JSON"]
                             ?? configuration["Firebase:ServiceAccountJson"];

            var credentialsPath = configuration["GOOGLE_APPLICATION_CREDENTIALS"]
                                  ?? configuration["Firebase:ServiceAccountPath"];

            var configuredProjectId = configuration["FIREBASE_PROJECT_ID"]
                                      ?? configuration["Firebase:ProjectId"]
                                      ?? configuration["EXPO_PUBLIC_FIREBASE_PROJECT_ID"];

            GoogleCredential? credential;

            if (!string.IsNullOrWhiteSpace(inlineJson))
            {
                var jsonPayload = inlineJson.Trim();
                var saCredential = CredentialFactory.FromJson<ServiceAccountCredential>(jsonPayload);
                credential = saCredential.ToGoogleCredential();
                configuredProjectId ??= saCredential.ProjectId ?? TryExtractProjectId(jsonPayload);
            }
            else if (!string.IsNullOrWhiteSpace(credentialsPath))
            {
                if (!File.Exists(credentialsPath))
                {
                    ConfigurationError = $"Ficheiro de credenciais Firebase não encontrado em '{credentialsPath}'.";
                    logger.LogWarning("{Error}", ConfigurationError);
                    return;
                }

                var saCredential = CredentialFactory.FromFile<ServiceAccountCredential>(credentialsPath);
                credential = saCredential.ToGoogleCredential();
                configuredProjectId ??= saCredential.ProjectId;
            }
            else
            {
                ConfigurationError =
                    "Credenciais Firebase Admin não configuradas. Define FIREBASE_SERVICE_ACCOUNT_JSON ou GOOGLE_APPLICATION_CREDENTIALS.";
                logger.LogWarning("{Error}", ConfigurationError);
                return;
            }

            if (string.IsNullOrWhiteSpace(configuredProjectId))
            {
                ConfigurationError =
                    "ProjectId do Firebase não encontrado nas credenciais nem em FIREBASE_PROJECT_ID.";
                logger.LogWarning("{Error}", ConfigurationError);
                return;
            }

            ProjectId = configuredProjectId;

            FirebaseApp app;
            if (FirebaseApp.DefaultInstance is not null)
            {
                app = FirebaseApp.DefaultInstance;
            }
            else
            {
                app = FirebaseApp.Create(new AppOptions
                {
                    Credential = credential,
                    ProjectId = configuredProjectId
                });
            }

            Auth = FirebaseAuth.GetAuth(app);

            var firestoreBuilder = new FirestoreDbBuilder
            {
                ProjectId = configuredProjectId,
                GoogleCredential = credential
            };

            Db = firestoreBuilder.Build();
            logger.LogInformation("Firebase Admin e Firestore inicializados com sucesso para o projeto '{ProjectId}'.", ProjectId);
        }
        catch (Exception ex)
        {
            ConfigurationError = $"Falha ao inicializar Firebase Admin/Firestore: {ex.Message}";
            logger.LogError(ex, "Erro ao inicializar FirebaseProvider.");
        }
    }

    private static string? TryExtractProjectId(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("project_id", out var prop) && prop.ValueKind == JsonValueKind.String)
                return prop.GetString();
        }
        catch
        {
            // Ignorar erro de parsing auxiliar
        }

        return null;
    }
}
