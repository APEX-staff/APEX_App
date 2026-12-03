using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using APEX.Core.Models;

namespace APEX.Core.Api;

public sealed class ApexClient
{
#if DEBUG
    public const string Url = "https://enmhmvlngohnyjyqcuvn.supabase.co";
    public const string Key = "sb_publishable_sDmARtkkan3eswfKiUIlfA_ZMSs-QS3";
#else
    public const string Url = "https://cvecpplwoduujrvoduku.supabase.co";
    public const string Key = "sb_publishable_lxGJVSk8ESGalxlV9svi8g_lwPPYayD";
#endif

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.AllowReadingFromString,
        Converters = { new JsonGuid(), new JsonInt() }
    };

    private readonly HttpClient _http;

    public ApexClient()
    {
        _http = new HttpClient { BaseAddress = new Uri(Url.TrimEnd('/') + "/") };
        _http.DefaultRequestHeaders.Add("apikey", Key);
        _http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Key);
        _http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
    }

    public Task<IReadOnlyList<UserDto>> GetUsersAsync(CancellationToken cancellationToken = default) =>
        GetListAsync<UserDto>(
            "APEX_User?select=id,name,email,image,full_name,team,layout&order=name.asc",
            cancellationToken);

    public async Task<IReadOnlyList<UserDto>> FindUsersAsync(string email, CancellationToken cancellationToken = default)
    {
        var key = email.Trim();
        var encoded = Uri.EscapeDataString(key);
        var byEmail = await GetListAsync<UserDto>(
            "APEX_User?select=id,name,email,image,full_name,team,layout&email=eq." + encoded,
            cancellationToken);
        if (byEmail.Count > 0)
        {
            return byEmail;
        }

        var byName = await GetListAsync<UserDto>(
            "APEX_User?select=id,name,email,image,full_name,team,layout&name=eq." + encoded,
            cancellationToken);
        if (byName.Count > 0)
        {
            return byName;
        }

        var like = "*" + key.Replace("*", "") + "*";
        return await GetListAsync<UserDto>(
            "APEX_User?select=id,name,email,image,full_name,team,layout&or=(name.ilike." + Uri.EscapeDataString(like) + ",email.ilike." + Uri.EscapeDataString(like) + ",full_name.ilike." + Uri.EscapeDataString(like) + ")",
            cancellationToken);
    }

    public Task<IReadOnlyList<MessageMemberDto>> GetMembersForUserAsync(Guid userId, CancellationToken ct = default) =>
        GetListAsync<MessageMemberDto>("APEX_Message_Member?select=*&user_id=eq." + userId, ct);

    public Task<IReadOnlyList<MessageMemberDto>> GetMembersForRoomsAsync(IReadOnlyList<Guid> roomIds, CancellationToken ct = default) =>
        GetInAsync<MessageMemberDto>(roomIds, "APEX_Message_Member?select=*&room_id=in.", ct);

    public Task<IReadOnlyList<MessageRoomDto>> GetRoomsAsync(IReadOnlyList<Guid> roomIds, CancellationToken ct = default) =>
        GetInAsync<MessageRoomDto>(roomIds, "APEX_Message_Room?select=*&id=in.", ct);

    public Task<IReadOnlyList<MessageDirectDto>> GetDirectPairAsync(Guid lo, Guid hi, CancellationToken ct = default) =>
        GetListAsync<MessageDirectDto>("APEX_Message_Direct?user_lo=eq." + lo + "&user_hi=eq." + hi, ct);

    public Task<IReadOnlyList<MessageLineDto>> GetLinesAsync(Guid roomId, CancellationToken ct = default) =>
        GetListAsync<MessageLineDto>(
            "APEX_Message_Line?select=*&room_id=eq." + roomId + "&order=created_at.asc",
            ct);

    public Task<IReadOnlyList<MessageFileDto>> GetFilesAsync(Guid roomId, CancellationToken ct = default) =>
        GetListAsync<MessageFileDto>(
            "APEX_Message_File?select=*&room_id=eq." + roomId + "&order=created_at.desc",
            ct);

    public Task PatchRoomAsync(Guid roomId, object payload, CancellationToken ct = default) =>
        SendAsync(HttpMethod.Patch, "rest/v1/APEX_Message_Room?id=eq." + roomId, payload, "return=minimal", ct);

    public Task InsertMembersAsync(object payload, CancellationToken ct = default) =>
        SendAsync(HttpMethod.Post, "rest/v1/APEX_Message_Member", payload, "return=minimal", ct);

    public Task InsertDirectAsync(object payload, CancellationToken ct = default) =>
        SendAsync(HttpMethod.Post, "rest/v1/APEX_Message_Direct", payload, "return=minimal", ct);

    public Task<MessageRoomDto> InsertRoomAsync(object payload, CancellationToken ct = default) =>
        InsertReturningAsync<MessageRoomDto>("APEX_Message_Room", payload, ct);

    public Task<MessageLineDto> InsertLineAsync(object payload, CancellationToken ct = default) =>
        InsertReturningAsync<MessageLineDto>("APEX_Message_Line", payload, ct);

    public Task<IReadOnlyList<ProjectDto>> GetProjectsAsync(CancellationToken ct = default) =>
        GetListAsync<ProjectDto>("APEX_Project?select=id,name,key,layout&order=name.asc", ct);

    public Task<IReadOnlyList<TaskDto>> GetMyTasksAsync(Guid userId, CancellationToken ct = default) =>
        GetPagedAsync<TaskDto>(
            "APEX_Task?select=id,name,detail,folder,area,project_id,assigned_to_id,assigned_by_id,status,planned_start,planned_end,hours_planned,layout&or=(assigned_to_id.eq." + userId + ",assigned_by_id.eq." + userId + ")&order=planned_start.desc",
            ct);

    public Task InsertTaskAsync(object payload, CancellationToken ct = default) =>
        SendAsync(HttpMethod.Post, "rest/v1/APEX_Task", payload, "return=minimal", ct);

    public Task PatchTaskAsync(Guid taskId, object payload, CancellationToken ct = default) =>
        SendAsync(HttpMethod.Patch, "rest/v1/APEX_Task?id=eq." + taskId, payload, "return=minimal", ct);

    private async Task<IReadOnlyList<T>> GetInAsync<T>(IReadOnlyList<Guid> ids, string prefix, CancellationToken ct)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var rows = new List<T>();
        foreach (var chunk in ids.Distinct().Chunk(40))
        {
            rows.AddRange(await GetListAsync<T>(prefix + "(" + string.Join(",", chunk) + ")", ct));
        }

        return rows;
    }

    private async Task<IReadOnlyList<T>> GetListAsync<T>(string relativeUrl, CancellationToken ct)
    {
        using var response = await _http.GetAsync("rest/v1/" + relativeUrl, ct);
        var json = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"{(int)response.StatusCode} {response.ReasonPhrase}: {json}");
        }

        return JsonSerializer.Deserialize<List<T>>(json, JsonOptions) ?? [];
    }

    private async Task<IReadOnlyList<T>> GetPagedAsync<T>(string relativeUrl, CancellationToken ct)
    {
        var all = new List<T>();
        const int page = 1000;
        for (var from = 0; ; from += page)
        {
            var to = from + page - 1;
            using var request = new HttpRequestMessage(HttpMethod.Get, "rest/v1/" + relativeUrl);
            request.Headers.TryAddWithoutValidation("Range", $"{from}-{to}");
            using var response = await _http.SendAsync(request, ct);
            var json = await response.Content.ReadAsStringAsync(ct);
            if ((int)response.StatusCode == 416)
            {
                break;
            }

            if (!response.IsSuccessStatusCode)
            {
                throw new HttpRequestException($"{(int)response.StatusCode} {response.ReasonPhrase}: {json}");
            }

            var chunk = JsonSerializer.Deserialize<List<T>>(json, JsonOptions) ?? [];
            all.AddRange(chunk);
            if (chunk.Count < page)
            {
                break;
            }
        }

        return all;
    }

    private async Task SendAsync(HttpMethod method, string path, object payload, string prefer, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(method, path)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload, JsonOptions), Encoding.UTF8, "application/json")
        };
        request.Headers.Add("Prefer", prefer);
        using var response = await _http.SendAsync(request, ct);
        var json = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"{(int)response.StatusCode} {response.ReasonPhrase}: {json}");
        }
    }

    private async Task<T> InsertReturningAsync<T>(string table, object payload, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/" + table)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload, JsonOptions), Encoding.UTF8, "application/json")
        };
        request.Headers.Add("Prefer", "return=representation");
        using var response = await _http.SendAsync(request, ct);
        var json = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"{(int)response.StatusCode} {response.ReasonPhrase}: {json}");
        }

        var rows = JsonSerializer.Deserialize<List<T>>(json, JsonOptions);
        if (rows is null || rows.Count == 0)
        {
            throw new HttpRequestException("Insert returned no row: " + json);
        }

        return rows[0];
    }
}
