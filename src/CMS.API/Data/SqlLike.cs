namespace CMS.API.Data;

public static class SqlLike
{
    /// <summary>Builds a "contains" LIKE pattern, escaping wildcards so that user input is matched literally.</summary>
    public static string Contains(string keyword) =>
        $"%{keyword.Trim().Replace("[", "[[]").Replace("%", "[%]").Replace("_", "[_]")}%";
}
