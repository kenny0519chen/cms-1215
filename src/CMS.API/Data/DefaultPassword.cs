using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace CMS.API.Data;

/// <summary>The appConfig row of SysConfig does not contain a usable defaultPassword.</summary>
public class DefaultPasswordNotConfiguredException()
    : Exception("SysConfig 'appConfig' has no usable defaultPassword.");

public static class DefaultPassword
{
    /// <summary>
    /// Hashes the defaultPassword property of the appConfig JSON: SHA-256 of the UTF-8 text, as lowercase hex.
    /// </summary>
    public static string Hash(string? appConfigJson)
    {
        var password = Read(appConfigJson);
        if (string.IsNullOrEmpty(password)) throw new DefaultPasswordNotConfiguredException();
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(password)));
    }

    private static string? Read(string? json)
    {
        if (json is null) return null;
        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.TryGetProperty("defaultPassword", out var value)
                && value.ValueKind == JsonValueKind.String
                    ? value.GetString()
                    : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
