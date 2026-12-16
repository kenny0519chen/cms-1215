using System.Text;
using Dapper;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Data;

/// <summary>
/// Validates bearer tokens with the symmetricSecurityKey in SysConfig (configKey = 'appConfig'), the key that
/// <see cref="JwtTokenFactory"/> signs with. The key is read for each request that carries a token, so a changed
/// key takes effect without a restart. Without a usable key no token is valid (401).
/// </summary>
public class JwtBearerSetup(IHttpContextAccessor httpContextAccessor) : IConfigureNamedOptions<JwtBearerOptions>
{
    private const string KeyItem = "CMS.SigningKey";

    public void Configure(JwtBearerOptions options) => Configure(JwtBearerDefaults.AuthenticationScheme, options);

    public void Configure(string? name, JwtBearerOptions options)
    {
        if (name != JwtBearerDefaults.AuthenticationScheme) return;

        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            RequireSignedTokens = true,
            RequireExpirationTime = true,
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = "name",
            RoleClaimType = "role",
            IssuerSigningKeyResolver = (_, _, _, _) =>
                httpContextAccessor.HttpContext?.Items[KeyItem] is string key
                    ? [new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key))]
                    : [],
        };
        options.Events = new JwtBearerEvents
        {
            // The resolver is synchronous, so the key is fetched here, where awaiting is possible.
            OnMessageReceived = async context =>
            {
                var factory = context.HttpContext.RequestServices.GetRequiredService<IDbConnectionFactory>();
                await using var connection = await factory.OpenAsync(context.HttpContext.RequestAborted);
                var appConfig = await connection.QuerySingleOrDefaultAsync<string>(new CommandDefinition(
                    "SELECT configValue FROM SysConfig WHERE configKey = N'appConfig'",
                    cancellationToken: context.HttpContext.RequestAborted));
                if (JwtTokenFactory.ReadSigningKey(appConfig) is { } key)
                    context.HttpContext.Items[KeyItem] = key;
            },
        };
    }
}
