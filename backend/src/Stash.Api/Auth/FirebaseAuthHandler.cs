using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Stash.Api.Services;

namespace Stash.Api.Auth;

public sealed class FirebaseAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    FirebaseProvider firebaseProvider)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Firebase";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!firebaseProvider.IsConfigured || firebaseProvider.Auth is null)
        {
            return AuthenticateResult.Fail(
                firebaseProvider.ConfigurationError ?? "Serviço Firebase Auth não configurado no servidor.");
        }

        if (!Request.Headers.TryGetValue("Authorization", out var authHeaderValues))
        {
            return AuthenticateResult.NoResult();
        }

        var authHeader = authHeaderValues.ToString();
        if (string.IsNullOrWhiteSpace(authHeader) ||
            !authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        {
            return AuthenticateResult.NoResult();
        }

        var token = authHeader["Bearer ".Length..].Trim();
        if (string.IsNullOrEmpty(token))
        {
            return AuthenticateResult.Fail("Token de autenticação vazio.");
        }

        try
        {
            var decodedToken = await firebaseProvider.Auth.VerifyIdTokenAsync(token, Context.RequestAborted);

            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, decodedToken.Uid),
                new("uid", decodedToken.Uid)
            };

            if (decodedToken.Claims.TryGetValue("email", out var emailObj) && emailObj is string email)
            {
                claims.Add(new Claim(ClaimTypes.Email, email));
            }

            if (decodedToken.Claims.TryGetValue("name", out var nameObj) && nameObj is string name)
            {
                claims.Add(new Claim(ClaimTypes.Name, name));
            }

            var identity = new ClaimsIdentity(claims, SchemeName);
            var principal = new ClaimsPrincipal(identity);
            var ticket = new AuthenticationTicket(principal, SchemeName);

            return AuthenticateResult.Success(ticket);
        }
        catch (Exception ex)
        {
            Logger.LogWarning(ex, "Token Firebase inválido ou expirado.");
            return AuthenticateResult.Fail("Token Firebase inválido ou expirado.");
        }
    }
}
