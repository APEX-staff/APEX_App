using System.Globalization;
using System.Net.Http;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    private static readonly TimeSpan MachineOffAt = new(17, 30, 0);
    private static Guid _clockUser;
    private static DateTime _offSavedDay = DateTime.MinValue;
    private static CancellationTokenSource? _clock;

    public static Task<IReadOnlyList<APEX_TaskTypeDto>> GetTaskTypesAsync(CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_TaskTypeDto>("APEX_Task_Type?select=id,name,team,team_id,sort&order=sort.asc", cancellationToken);

    public static async Task MarkMachineOnAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var day = DateTime.Today;
        var row = await FindTimeAsync(userId, day, cancellationToken);
        if (row is null)
        {
            await InsertTimeAsync(userId, day, DateTimeOffset.Now, null, cancellationToken);
        }
        else if (row.FirstOn is null)
        {
            await PatchTimeAsync(row.Id, new { first_on = DateTimeOffset.Now }, cancellationToken);
        }

        if (_clockUser != userId)
        {
            _offSavedDay = DateTime.MinValue;
        }

        StartClock(userId);
    }

    public static void StopClock()
    {
        _clock?.Cancel();
    }

    private static void StartClock(Guid userId)
    {
        _clockUser = userId;
        _clock?.Cancel();
        _clock = new CancellationTokenSource();
        _ = ClockAsync(_clock.Token);
    }

    private static async Task ClockAsync(CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            try
            {
                if (!await FlushSavedOffAsync(cancellationToken))
                {
                    await Task.Delay(TimeSpan.FromMinutes(1), cancellationToken);
                    continue;
                }

                var now = DateTime.Now;
                var cutoff = now.Date.Add(MachineOffAt);
                if (now < cutoff)
                {
                    await Task.Delay(cutoff - now, cancellationToken);
                    continue;
                }

                if (_offSavedDay != now.Date && _clockUser != Guid.Empty)
                {
                    var settings = Properties.Settings.Default;
                    var savedToday = string.Equals(settings.OffDay, now.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), StringComparison.Ordinal)
                        && Guid.TryParse(settings.OffUserId, out var savedUser)
                        && savedUser == _clockUser;
                    if (!savedToday)
                    {
                        await MarkMachineOffAsync(_clockUser, now.Date, new DateTimeOffset(now), cancellationToken);
                    }

                    _offSavedDay = now.Date;
                }

                RememberOff(_clockUser, now);
                await Task.Delay(TimeSpan.FromMinutes(1), cancellationToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (Exception) when (!cancellationToken.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(TimeSpan.FromMinutes(1), cancellationToken);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }
    }

    private static void RememberOff(Guid userId, DateTime at)
    {
        if (userId == Guid.Empty)
        {
            return;
        }

        var settings = Properties.Settings.Default;
        settings.OffUserId = userId.ToString();
        settings.OffDay = at.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        settings.OffAt = new DateTimeOffset(at).ToString("o", CultureInfo.InvariantCulture);
        settings.Save();
    }

    private static async Task<bool> FlushSavedOffAsync(CancellationToken cancellationToken)
    {
        var settings = Properties.Settings.Default;
        if (string.IsNullOrWhiteSpace(settings.OffUserId)
            || string.IsNullOrWhiteSpace(settings.OffDay)
            || string.IsNullOrWhiteSpace(settings.OffAt))
        {
            return true;
        }

        if (!Guid.TryParse(settings.OffUserId, out var userId)
            || !DateTime.TryParseExact(settings.OffDay, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day)
            || !DateTimeOffset.TryParse(settings.OffAt, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var at))
        {
            return true;
        }

        if (day.Date >= DateTime.Today)
        {
            return true;
        }

        await MarkMachineOffAsync(userId, day, at, cancellationToken);
        settings.OffUserId = string.Empty;
        settings.OffDay = string.Empty;
        settings.OffAt = string.Empty;
        settings.Save();
        return true;
    }

    private static async Task MarkMachineOffAsync(
        Guid userId,
        DateTime day,
        DateTimeOffset lastOff,
        CancellationToken cancellationToken)
    {
        var row = await FindTimeAsync(userId, day.Date, cancellationToken);
        if (row is null)
        {
            await InsertTimeAsync(userId, day.Date, null, lastOff, cancellationToken);
            return;
        }

        await PatchTimeAsync(row.Id, new { last_off = lastOff }, cancellationToken);
    }

    public static Task<IReadOnlyList<APEX_UserTimeDto>> GetUserTimesAsync(
        DateTime from,
        DateTime to,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_UserTimeDto>(
            "APEX_User_Time?select=id,user_id,day,first_on,last_off&day=gte." + from.ToString("yyyy-MM-dd")
            + "&day=lt." + to.ToString("yyyy-MM-dd")
            + "&order=day.asc",
            cancellationToken);

    private static async Task<APEX_UserTimeDto?> FindTimeAsync(Guid userId, DateTime day, CancellationToken cancellationToken)
    {
        var rows = await GetListAsync<APEX_UserTimeDto>(
            "APEX_User_Time?select=id,user_id,day,first_on,last_off&user_id=eq." + userId
            + "&day=eq." + day.ToString("yyyy-MM-dd")
            + "&limit=1",
            cancellationToken);
        return rows.FirstOrDefault();
    }

    private static async Task InsertTimeAsync(
        Guid userId,
        DateTime day,
        DateTimeOffset? firstOn,
        DateTimeOffset? lastOff,
        CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_User_Time")
        {
            Content = JsonContent(new
            {
                id = Guid.NewGuid(),
                user_id = userId,
                day = day.ToString("yyyy-MM-dd"),
                first_on = firstOn,
                last_off = lastOff
            })
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    private static async Task PatchTimeAsync(Guid id, object payload, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_User_Time?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static Task<IReadOnlyList<APEX_TeamDto>> GetTeamsAsync(CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_TeamDto>("APEX_Team?select=id,name,nas_path&order=name.asc", cancellationToken);

    public static async Task<Guid?> EnsureTeamAsync(string? name, CancellationToken cancellationToken = default)
    {
        var trimmed = name?.Trim();
        if (string.IsNullOrWhiteSpace(trimmed) || trimmed == "-")
        {
            return null;
        }

        var teams = await GetTeamsAsync(cancellationToken);
        var found = teams.FirstOrDefault(team => string.Equals(team.Name, trimmed, StringComparison.OrdinalIgnoreCase));
        if (found is not null)
        {
            return found.Id;
        }

        var created = await InsertReturningAsync<APEX_TeamDto>("APEX_Team", new { name = trimmed }, cancellationToken);
        return created.Id == Guid.Empty ? null : created.Id;
    }

    public static async Task PatchTeamAsync(Guid id, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Team?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchTaskTypeAsync(Guid id, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Task_Type?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task InsertTaskTypeAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_Type")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteTeamAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Team?id=eq." + id);
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteTaskTypeAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Task_Type?id=eq." + id);
        await SendAsync(request, cancellationToken);
    }

    public static Task<IReadOnlyList<APEX_AppSettingDto>> GetAppSettingsAsync(CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_AppSettingDto>("APEX_App_Setting?select=key,value", cancellationToken);

    public static async Task UpsertAppSettingAsync(string key, string value, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_App_Setting")
        {
            Content = JsonContent(new { key, value })
        };
        request.Headers.Add("Prefer", "resolution=merge-duplicates,return=minimal");
        await SendAsync(request, cancellationToken);
    }
}
