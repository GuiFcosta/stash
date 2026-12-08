using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Stash.Api.Auth;
using Stash.Api.Endpoints;
using Stash.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// Limite de upload de formulários (6 MB para acomodar áudio até 5 MB + metadados)
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 6 * 1024 * 1024;
});

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 6 * 1024 * 1024;
});

// Suporte a Reverse Proxy em VPS (Nginx / Caddy / Traefik)
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

// CORS para Firebase Hosting (.web.app / .firebaseapp.com) e desenvolvimento local Expo
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
var allowAnyFirebasePreview = builder.Configuration.GetValue("Cors:AllowFirebaseHostingWildcard", true);

builder.Services.AddCors(options =>
{
    options.AddPolicy("StashFrontend", policy =>
    {
        policy
            .SetIsOriginAllowed(origin =>
            {
                if (string.IsNullOrWhiteSpace(origin))
                    return false;

                if (allowedOrigins.Contains("*", StringComparer.Ordinal))
                    return true;

                if (allowedOrigins.Any(o => string.Equals(o.TrimEnd('/'), origin.TrimEnd('/'), StringComparison.OrdinalIgnoreCase)))
                    return true;

                if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri))
                    return false;

                if (uri.Host is "localhost" or "127.0.0.1")
                    return true;

                if (allowAnyFirebasePreview &&
                    uri.Scheme == Uri.UriSchemeHttps &&
                    (uri.Host.EndsWith(".web.app", StringComparison.OrdinalIgnoreCase) ||
                     uri.Host.EndsWith(".firebaseapp.com", StringComparison.OrdinalIgnoreCase)))
                {
                    return true;
                }

                return false;
            })
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

// Serviços principais
builder.Services.AddSingleton<FirebaseProvider>();
builder.Services.AddScoped<FirestoreTransactionService>();
builder.Services.AddHttpClient<GeminiAssistantService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(45);
});

// Autenticação Firebase JWT
builder.Services
    .AddAuthentication(FirebaseAuthHandler.SchemeName)
    .AddScheme<AuthenticationSchemeOptions, FirebaseAuthHandler>(FirebaseAuthHandler.SchemeName, _ => { });

builder.Services.AddAuthorization();

// Rate Limiting por Utilizador (UID) para proteger quotas da API Gemini e VPS
var permitLimit = builder.Configuration.GetValue("RateLimiting:PermitsPerMinute", 20);
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { erro = "Demasiados pedidos num curto espaço de tempo. Aguarda alguns segundos antes de enviar outra mensagem." },
            cancellationToken: token);
    };

    options.AddPolicy("chat-per-user", httpContext =>
    {
        var partitionKey = httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                           ?? httpContext.Connection.RemoteIpAddress?.ToString()
                           ?? "anonymous";

        return RateLimitPartition.GetFixedWindowLimiter(partitionKey, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permitLimit,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });
});

var app = builder.Build();

app.UseForwardedHeaders();
app.UseCors("StashFrontend");
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapChatEndpoints();

app.Run();
