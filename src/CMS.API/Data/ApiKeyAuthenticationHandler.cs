using System.Security.Claims;
using System.Text.Encodings.Web;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace CMS.API.Data;

/// <summary>
/// Authenticates the usage hook by its X-Api-Key header. Only endpoints that name this scheme accept it, and they
/// accept nothing else.
/// </summary>
public class ApiKeyAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder,
    IApiKeyRepository repository)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "ApiKey";
    private const string Header = "X-Api-Key";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var key = Request.Headers[Header].ToString();
        if (key.Length == 0) return AuthenticateResult.NoResult();

        var userId = await repository.AuthenticateAsync(key, Context.RequestAborted);
        if (userId is null) return AuthenticateResult.Fail("Unknown or revoked key.");

        var identity = new ClaimsIdentity([new Claim("sub", userId)], SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }
}
