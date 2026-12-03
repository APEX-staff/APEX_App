namespace APEXApp.Functions;

public static class F_TaskType
{
    public sealed record Row(string Name, string Team, int Sort);

    public static IReadOnlyList<string> ForTeam(string? team, IReadOnlyList<Row> rows)
    {
        var key = team?.Trim();
        if (string.IsNullOrEmpty(key))
        {
            return [];
        }

        if (rows.Count == 0)
        {
            return Fallback(key);
        }

        return rows
            .Where(row => string.Equals(row.Team.Trim(), key, StringComparison.OrdinalIgnoreCase))
            .OrderBy(row => row.Sort)
            .Select(row => row.Name)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static IReadOnlyList<string> Fallback(string team) =>
        string.Equals(team, "ENGINEER", StringComparison.OrdinalIgnoreCase)
            ?
            [
                "_PT EXTENSION CHECK",
                "_CONCEPT",
                "_COORDINATION",
                "_VARIATION",
                "_TENDER - MTO",
                "_PT&REO DESIGN",
                "_PEER REVIEW",
                "_INTERNAL QA",
                "_ADJUST DESIGN"
            ]
            :
            [
                "YYMMDD",
                "_FULL SET",
                "_GA PLAN",
                "_COLUMN",
                "_ELEVATION WALL",
                "_LOADING PLAN",
                "_SECTION DETAILS",
                "_SITE RETENTION",
                "_FOUNDATION",
                "_GENERAL NOTE",
                "_MTO",
                "_PRINT",
                "_STEEL"
            ];
}
