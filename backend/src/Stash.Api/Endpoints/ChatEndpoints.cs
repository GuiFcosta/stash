using System.Globalization;
using System.Security.Claims;
using Stash.Api.Models;
using Stash.Api.Services;

namespace Stash.Api.Endpoints;

public static class ChatEndpoints
{
    private const long MaxAudioBytes = 5 * 1024 * 1024; // 5 MB (~60s de voz)
    private const int RecentContextMessages = 10;

    public static void MapChatEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/health", (FirebaseProvider firebase, GeminiAssistantService gemini) =>
            Results.Ok(new
            {
                status = firebase.IsConfigured && gemini.IsConfigured ? "healthy" : "degraded",
                firebaseConfigured = firebase.IsConfigured,
                firebaseProjectId = firebase.ProjectId,
                geminiConfigured = gemini.IsConfigured,
                timestampUtc = DateTimeOffset.UtcNow
            }))
            .AllowAnonymous();

        app.MapPost("/api/chat/messages", HandlePostMessageAsync)
            .RequireAuthorization()
            .RequireRateLimiting("chat-per-user")
            .DisableAntiforgery();
    }

    private static async Task<IResult> HandlePostMessageAsync(
        HttpContext httpContext,
        FirebaseProvider firebaseProvider,
        FirestoreTransactionService firestoreService,
        GeminiAssistantService geminiService,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
    {
        var logger = loggerFactory.CreateLogger("ChatEndpoints");

        if (!firebaseProvider.IsConfigured)
        {
            return Results.Json(
                new { erro = firebaseProvider.ConfigurationError ?? "Firebase não configurado no servidor." },
                statusCode: StatusCodes.Status503ServiceUnavailable);
        }

        if (!geminiService.IsConfigured)
        {
            return Results.Json(
                new { erro = "GEMINI_API_KEY não configurada no servidor." },
                statusCode: StatusCodes.Status503ServiceUnavailable);
        }

        var uid = httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                  ?? httpContext.User.FindFirstValue("uid");

        if (string.IsNullOrWhiteSpace(uid))
        {
            return Results.Json(new { erro = "Utilizador não autenticado." }, statusCode: StatusCodes.Status401Unauthorized);
        }

        var fallbackName = httpContext.User.FindFirstValue(ClaimTypes.Name);

        string? userText = null;
        string? timezone = null;
        string? dataLocalIso = null;
        byte[]? audioBytes = null;
        string? audioMimeType = null;

        if (httpContext.Request.HasFormContentType)
        {
            var form = await httpContext.Request.ReadFormAsync(cancellationToken);
            userText = form["texto"].FirstOrDefault();
            timezone = form["timezone"].FirstOrDefault();
            dataLocalIso = form["dataLocalIso"].FirstOrDefault();

            var audioFile = form.Files.GetFile("audio");
            if (audioFile is not null && audioFile.Length > 0)
            {
                if (audioFile.Length > MaxAudioBytes)
                {
                    return Results.Json(
                        new { erro = "O ficheiro de áudio excede o limite de 5 MB (máx. 60 segundos)." },
                        statusCode: StatusCodes.Status400BadRequest);
                }

                audioMimeType = ResolveAudioMimeType(audioFile.ContentType, audioFile.FileName);
                using var ms = new MemoryStream((int)audioFile.Length);
                await audioFile.CopyToAsync(ms, cancellationToken);
                audioBytes = ms.ToArray();
            }
        }
        else
        {
            var jsonBody = await httpContext.Request.ReadFromJsonAsync<SendChatTextJsonRequest>(cancellationToken);
            if (jsonBody is not null)
            {
                userText = jsonBody.Texto;
                timezone = jsonBody.Timezone;
                dataLocalIso = jsonBody.DataLocalIso;
            }
        }

        var hasAudio = audioBytes is { Length: > 0 };
        var hasText = !string.IsNullOrWhiteSpace(userText);

        if (!hasAudio && !hasText)
        {
            return Results.Json(
                new { erro = "Envia uma mensagem de texto ou um áudio." },
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (userText is { Length: > 1500 })
        {
            return Results.Json(
                new { erro = "A mensagem de texto não pode exceder 1500 caracteres." },
                statusCode: StatusCodes.Status400BadRequest);
        }

        try
        {
            var localDate = ResolveLocalDate(dataLocalIso, timezone);
            var familyContext = await firestoreService.GetUserFamilyContextAsync(uid, fallbackName, cancellationToken);
            var recentHistory = await firestoreService.GetRecentChatHistoryAsync(
                uid, familyContext.FamilyId, RecentContextMessages, cancellationToken);

            var extraction = await geminiService.AnalyzeInputAsync(
                familyContext,
                recentHistory,
                userText,
                audioBytes,
                audioMimeType,
                localDate,
                cancellationToken);

            var origemInput = hasAudio ? "audio" : "texto";
            var savedTurn = await firestoreService.ApplyActionsAndSaveTurnAsync(
                familyContext,
                recentHistory,
                extraction,
                origemInput,
                localDate,
                cancellationToken);

            return Results.Ok(savedTurn);
        }
        catch (UnauthorizedAccessException ex)
        {
            logger.LogWarning(ex, "Acesso recusado para uid={Uid}", uid);
            return Results.Json(new { erro = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "Falha ao comunicar com o serviço de IA para uid={Uid}", uid);
            return Results.Json(
                new { erro = "Não foi possível contactar o assistente de IA neste momento. Tenta novamente." },
                statusCode: StatusCodes.Status502BadGateway);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Erro inesperado ao processar mensagem de chat para uid={Uid}", uid);
            return Results.Json(
                new { erro = "Ocorreu um erro interno ao processar a tua mensagem." },
                statusCode: StatusCodes.Status500InternalServerError);
        }
    }

    private static DateOnly ResolveLocalDate(string? dataLocalIso, string? timezone)
    {
        if (DateOnly.TryParseExact(
                dataLocalIso?.Trim(),
                "yyyy-MM-dd",
                CultureInfo.InvariantCulture,
                DateTimeStyles.None,
                out var parsed))
        {
            return parsed;
        }

        if (!string.IsNullOrWhiteSpace(timezone))
        {
            try
            {
                var tz = TimeZoneInfo.FindSystemTimeZoneById(timezone.Trim());
                var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
                return DateOnly.FromDateTime(localNow);
            }
            catch
            {
                // Fallback para UTC se o identificador de fuso horário não for reconhecido no SO
            }
        }

        return DateOnly.FromDateTime(DateTime.UtcNow);
    }

    private static string ResolveAudioMimeType(string? contentType, string? fileName)
    {
        if (!string.IsNullOrWhiteSpace(contentType) &&
            !contentType.Equals("application/octet-stream", StringComparison.OrdinalIgnoreCase))
        {
            return contentType;
        }

        var ext = Path.GetExtension(fileName ?? string.Empty).ToLowerInvariant();
        return ext switch
        {
            ".webm" => "audio/webm",
            ".ogg" => "audio/ogg",
            ".wav" => "audio/wav",
            ".mp3" => "audio/mp3",
            ".aac" => "audio/aac",
            ".3gp" => "audio/3gpp",
            _ => "audio/mp4"
        };
    }
}
