namespace CMS.API.Models;

/// <summary>The only response that carries the plain key.</summary>
public record CreatedApiKey(int Pkid, string Name, string Key);
