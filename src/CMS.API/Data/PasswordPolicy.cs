namespace CMS.API.Data;

/// <summary>Complexity rule for new passwords: at least 8 characters and at least 3 of 4 character classes.</summary>
public static class PasswordPolicy
{
    public const int MinLength = 8;

    public const string Message =
        "密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號\n" +
        "Password must be at least 8 characters and contain at least 3 of the 4 classes: uppercase / lowercase / digit / symbol.";

    public static bool IsValid(string password)
    {
        if (password.Length < MinLength) return false;
        var classes = 0;
        if (password.Any(c => c is >= 'A' and <= 'Z')) classes++;
        if (password.Any(c => c is >= 'a' and <= 'z')) classes++;
        if (password.Any(c => c is >= '0' and <= '9')) classes++;
        // Anything else that is visible counts as a symbol.
        if (password.Any(c => !char.IsWhiteSpace(c) && !char.IsAsciiLetterOrDigit(c))) classes++;
        return classes >= 3;
    }
}
