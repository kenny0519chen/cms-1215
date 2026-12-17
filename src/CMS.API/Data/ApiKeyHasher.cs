using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace CMS.API.Data;

/// <summary>Keys are 32 random bytes, so a plain SHA-256 is enough: there is nothing to guess.</summary>
public static class ApiKeyHasher
{
    public static string NewKey() => "cms_" + Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));

    public static string Hash(string key) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key)));
}
