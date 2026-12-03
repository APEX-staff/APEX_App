namespace APEXApp.Functions;

public static class F_Holiday
{
    public static IReadOnlyList<string> AllNames { get; } =
        ["Christmas", "New Year Dark", "Tet", "Halloween Dark", "Valentine", "National Day"];

    public static IReadOnlyList<string> VisibleNames(bool includeHidden)
    {
        if (includeHidden)
        {
            return AllNames;
        }

        var today = DateTime.Today;
        return AllNames.Where(name => InWindow(name, today)).ToList();
    }

    public static bool IsSnow(string? theme) =>
        string.Equals(theme, "Christmas", StringComparison.OrdinalIgnoreCase)
        || string.Equals(theme, "Winter Dark", StringComparison.OrdinalIgnoreCase);

    public static bool IsPetal(string? theme) =>
        string.Equals(theme, "Tet", StringComparison.OrdinalIgnoreCase)
        || string.Equals(theme, "Valentine", StringComparison.OrdinalIgnoreCase);

    public static bool IsSpark(string? theme) =>
        string.Equals(theme, "New Year Dark", StringComparison.OrdinalIgnoreCase);

    public static bool IsEmber(string? theme) =>
        string.Equals(theme, "Halloween Dark", StringComparison.OrdinalIgnoreCase)
        || string.Equals(theme, "National Day", StringComparison.OrdinalIgnoreCase);

    private static bool InWindow(string name, DateTime today)
    {
        var year = today.Year;
        return name switch
        {
            "Christmas" => InRange(today, new DateTime(year, 12, 20), new DateTime(year, 12, 26)),
            "New Year Dark" => today.Month == 12 && today.Day >= 29 || today.Month == 1 && today.Day <= 2,
            "Tet" => InRange(today, new DateTime(year, 2, 12), new DateTime(year, 2, 17)),
            "Halloween Dark" => InRange(today, new DateTime(year, 10, 27), new DateTime(year, 10, 31)),
            "Valentine" => InRange(today, new DateTime(year, 2, 10), new DateTime(year, 2, 14)),
            "National Day" => InRange(today, new DateTime(year, 8, 28), new DateTime(year, 9, 2)),
            _ => false
        };
    }

    private static bool InRange(DateTime day, DateTime start, DateTime end) =>
        day.Date >= start.Date && day.Date <= end.Date;
}
