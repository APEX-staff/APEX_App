namespace APEXApp.Functions;

public static class F_NameKey
{
    public static string FromName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return "?";
        }

        var parts = name.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 1)
        {
            return char.ToUpperInvariant(parts[0][0]).ToString();
        }

        return string.Concat(
            char.ToUpperInvariant(parts[0][0]),
            char.ToUpperInvariant(parts[^1][0]));
    }

    public static string FromKey(string? key)
    {
        var value = (key ?? string.Empty).Trim();
        if (value.Length == 0)
        {
            return "?";
        }

        if (value.Length == 1)
        {
            return char.ToUpperInvariant(value[0]).ToString();
        }

        return string.Concat(
            char.ToUpperInvariant(value[0]),
            char.ToUpperInvariant(value[1]));
    }
}
