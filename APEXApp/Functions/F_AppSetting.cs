using System.Text.Json;
using APEXApp.Supabase.Functions;

namespace APEXApp.Functions;

public static class F_AppSetting
{
    public static string NasPath { get; private set; } = string.Empty;

    public static string EmailDomain { get; private set; } = "@apexscengineering.com";

    public static bool MailEnabled { get; private set; }

    public static bool NasEnabled { get; private set; }

    public static IReadOnlyList<string> TimeSheetTypes { get; private set; } = ["Draft", "Quality", "Design"];

    public static event Action? Changed;

    public static int LeaveApproverRank { get; private set; } = 4;

    public static int LeaveCcRank { get; private set; } = 3;

    public static async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            var rows = await F_Supabase.GetAppSettingsAsync(cancellationToken);
            foreach (var row in rows)
            {
                if (string.Equals(row.Key, "nas_path", StringComparison.OrdinalIgnoreCase))
                {
                    NasPath = row.Value?.Trim() ?? string.Empty;
                }
                else if (string.Equals(row.Key, "leave_approver_rank", StringComparison.OrdinalIgnoreCase))
                {
                    LeaveApproverRank = ParseRank(row.Value, 4);
                }
                else if (string.Equals(row.Key, "leave_cc_rank", StringComparison.OrdinalIgnoreCase))
                {
                    LeaveCcRank = ParseRank(row.Value, 3);
                }
                else if (string.Equals(row.Key, "email_domain", StringComparison.OrdinalIgnoreCase)
                    && !string.IsNullOrWhiteSpace(row.Value))
                {
                    var domain = row.Value.Trim();
                    EmailDomain = domain.StartsWith('@') ? domain : "@" + domain;
                }
                else if (string.Equals(row.Key, "timesheet_types", StringComparison.OrdinalIgnoreCase))
                {
                    TimeSheetTypes = ParseTypes(row.Value);
                }
                else
                {
                    ApplyFlag(row.Key, row.Value);
                }
            }

            Changed?.Invoke();
        }
        catch
        {
        }
    }

    public static async Task SaveFlagAsync(string key, bool value, CancellationToken cancellationToken = default)
    {
        await F_Supabase.UpsertAppSettingAsync(key, value ? "true" : "false", cancellationToken);
        ApplyFlag(key, value ? "true" : "false");
        Changed?.Invoke();
    }

    public static async Task SaveAsync(string nasPath, string emailDomain, CancellationToken cancellationToken = default)
    {
        var domain = emailDomain.Trim();
        if (domain.Length > 0 && !domain.StartsWith('@'))
        {
            domain = "@" + domain;
        }

        if (domain.Length == 0)
        {
            domain = "@apexscengineering.com";
        }

        await F_Supabase.UpsertAppSettingAsync("nas_path", nasPath.Trim(), cancellationToken);
        await F_Supabase.UpsertAppSettingAsync("email_domain", domain, cancellationToken);
        NasPath = nasPath.Trim();
        EmailDomain = domain;
    }

    public static void Apply(JsonElement record)
    {
        var key = record.TryGetProperty("key", out var keyEl) ? keyEl.GetString() : null;
        var value = record.TryGetProperty("value", out var valueEl) ? valueEl.GetString() : null;
        if (string.Equals(key, "nas_path", StringComparison.OrdinalIgnoreCase))
        {
            NasPath = value?.Trim() ?? string.Empty;
        }
        else if (string.Equals(key, "email_domain", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(value))
        {
            var domain = value.Trim();
            EmailDomain = domain.StartsWith('@') ? domain : "@" + domain;
        }
        else if (string.Equals(key, "timesheet_types", StringComparison.OrdinalIgnoreCase))
        {
            TimeSheetTypes = ParseTypes(value);
        }
        else
        {
            ApplyFlag(key, value);
        }

        Changed?.Invoke();
    }

    private static void ApplyFlag(string? key, string? value)
    {
        if (string.Equals(key, "mail", StringComparison.OrdinalIgnoreCase))
        {
            MailEnabled = IsOn(value);
        }
        else if (string.Equals(key, "nas", StringComparison.OrdinalIgnoreCase))
        {
            NasEnabled = IsOn(value);
        }
    }

    public static async Task SaveTimeSheetTypesAsync(IEnumerable<string> types, CancellationToken cancellationToken = default)
    {
        var list = types
            .Select(item => item.Trim())
            .Where(item => item.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (list.Count == 0)
        {
            list.Add("Draft");
        }

        var value = string.Join("\n", list);
        await F_Supabase.UpsertAppSettingAsync("timesheet_types", value, cancellationToken);
        TimeSheetTypes = list;
        Changed?.Invoke();
    }

    public static List<string> ParseTypes(string? value)
    {
        var list = (value ?? "")
            .Split(['\n', '\r', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        return list.Count == 0 ? ["Draft", "Quality", "Design"] : list;
    }

    private static bool IsOn(string? value) =>
        string.Equals(value, "true", StringComparison.OrdinalIgnoreCase)
        || value == "1";

    public static async Task SaveRanksAsync(int approverRank, int ccRank, CancellationToken cancellationToken = default)
    {
        LeaveApproverRank = approverRank;
        LeaveCcRank = ccRank;
        await F_Supabase.UpsertAppSettingAsync("leave_approver_rank", approverRank.ToString(), cancellationToken);
        await F_Supabase.UpsertAppSettingAsync("leave_cc_rank", ccRank.ToString(), cancellationToken);
    }

    private static int ParseRank(string? value, int fallback) =>
        int.TryParse(value, out var rank) ? rank : fallback;
}
