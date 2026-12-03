using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public const string PrimaryUrl = "https://cvecpplwoduujrvoduku.supabase.co";
    public const string PrimaryAnonKey = "sb_publishable_lxGJVSk8ESGalxlV9svi8g_lwPPYayD";

    public const string SecondaryUrl = "https://enmhmvlngohnyjyqcuvn.supabase.co";
    public const string SecondaryAnonKey = "sb_publishable_sDmARtkkan3eswfKiUIlfA_ZMSs-QS3";

    public static string Url { get; private set; } =
#if DEBUG
        PrimaryUrl;
#else
        PrimaryUrl;
#endif

    public static string Key { get; private set; } =
#if DEBUG
        PrimaryAnonKey;
#else
        PrimaryAnonKey;
#endif

    public static bool IsPrimary => string.Equals(Url, PrimaryUrl, StringComparison.OrdinalIgnoreCase);

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.AllowReadingFromString,
        Converters = { new F_JsonGuid(), new F_JsonInt() }
    };

    private static readonly object _clientLock = new();
    private static HttpClient _client = CreateClient();

    private static HttpClient CurrentClient
    {
        get
        {
            lock (_clientLock)
            {
                return _client;
            }
        }
    }

    public static void SetAccount(bool isPrimary)
    {
        lock (_clientLock)
        {
            var targetUrl = isPrimary ? PrimaryUrl : SecondaryUrl;
            var targetKey = isPrimary ? PrimaryAnonKey : SecondaryAnonKey;

            if (string.Equals(Url, targetUrl, StringComparison.OrdinalIgnoreCase) &&
                string.Equals(Key, targetKey, StringComparison.Ordinal))
            {
                return;
            }

            Url = targetUrl;
            Key = targetKey;

            var oldClient = _client;
            _client = CreateClient();
            try
            {
                oldClient.Dispose();
            }
            catch
            {
            }
        }

        F_Live.Reconnect();
    }

    public static async Task<IReadOnlyList<APEX_UserDto>> GetUsersAsync(CancellationToken cancellationToken = default)
    {
        return await GetPagedAsync<APEX_UserDto>(
            "APEX_User?select=id,created_at,update_at,name,team,email,create_by,update_by,create_by_id,update_by_id,user_role,location,image,full_name,position,manager_id,level,layout&order=name.asc",
            cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_RoleDto>> GetRolesAsync(CancellationToken cancellationToken = default)
    {
        return await GetListAsync<APEX_RoleDto>(
            "APEX_Role?select=id,code,name,sort_order,rank,see_all,see_tasks,interact,can_assign,can_write,can_delete,can_setup,see_deleted,can_purge,can_manage_admins,can_approve,can_cc,show_approved,show_quota,project_add,project_edit,project_delete,user_add,user_edit,user_delete&order=name.asc",
            cancellationToken);
    }

    public static async Task InsertRoleAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Role")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchRoleAsync(Guid id, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Role?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteRoleAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Role?id=eq." + id);
        await SendAsync(request, cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_UserRoleDto>> GetUserRolesAsync(CancellationToken cancellationToken = default)
    {
        return await GetPagedAsync<APEX_UserRoleDto>("APEX_User_Role?select=user_id,role_id", cancellationToken);
    }

    public static async Task InsertUserAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_User")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchUserAsync(Guid userId, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_User?id=eq." + userId)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteUserAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_User?id=eq." + userId);
        await SendAsync(request, cancellationToken);
    }

    public static async Task ReplaceUserRolesAsync(Guid userId, IReadOnlyList<Guid> roleIds, CancellationToken cancellationToken = default)
    {
        using var delete = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_User_Role?user_id=eq." + userId);
        await SendAsync(delete, cancellationToken);
        if (roleIds.Count == 0)
        {
            return;
        }

        using var insert = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_User_Role")
        {
            Content = JsonContent(roleIds.Select(roleId => new { user_id = userId, role_id = roleId }).ToArray())
        };
        insert.Headers.Add("Prefer", "return=minimal");
        await SendAsync(insert, cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_ProjectDto>> GetProjectsAsync(CancellationToken cancellationToken = default)
    {
        return await GetListAsync<APEX_ProjectDto>("APEX_Project?select=*&order=name.asc", cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_TaskDto>> GetActiveTasksAsync(CancellationToken cancellationToken = default)
    {
        return await GetListAsync<APEX_TaskDto>("APEX_Task?select=id,assigned_to_id,status,layout&status=in.(2,4)", cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_TaskDto>> GetTasksAsync(
        DateTimeOffset windowStart,
        DateTimeOffset windowEnd,
        CancellationToken cancellationToken = default)
    {
        var start = windowStart.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'");
        var end = windowEnd.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'");
        var url =
            $"APEX_Task?select=*&or=(and(planned_start.gte.{start},planned_start.lt.{end}),and(planned_end.gte.{start},planned_end.lt.{end}),and(created_at.gte.{start},created_at.lt.{end}))&order=created_at.asc";
        return await GetPagedAsync<APEX_TaskDto>(url, cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_TaskDto>> GetAllTasksAsync(CancellationToken cancellationToken = default)
    {
        return await GetPagedAsync<APEX_TaskDto>("APEX_Task?select=*&order=created_at.asc", cancellationToken);
    }

    public static Task<IReadOnlyList<APEX_TaskDto>> GetTasksByIdsAsync(
        IEnumerable<Guid> taskIds,
        CancellationToken cancellationToken = default) =>
        GetInChunksAsync<APEX_TaskDto>(taskIds.ToList(), "APEX_Task?select=*&id=in.", cancellationToken);

    public static async Task InsertTaskAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchTaskAsync(Guid taskId, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Task?id=eq." + taskId)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteTaskAsync(Guid taskId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Task?id=eq." + taskId);
        await SendAsync(request, cancellationToken);
    }

    public static async Task InsertTaskHoldAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_Hold")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task<APEX_TaskHoldDto?> GetOpenHoldAsync(Guid taskId, CancellationToken cancellationToken = default)
    {
        var rows = await GetListAsync<APEX_TaskHoldDto>(
            "APEX_Task_Hold?select=*&task_id=eq." + taskId + "&end=is.null&order=start.desc&limit=1",
            cancellationToken);
        return rows.FirstOrDefault();
    }

    public static async Task CloseTaskHoldAsync(Guid holdId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Task_Hold?id=eq." + holdId)
        {
            Content = JsonContent(new Dictionary<string, object?> { ["end"] = DateTimeOffset.Now })
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_TaskHoldDto>> GetTaskHoldsAsync(
        IEnumerable<Guid> taskIds,
        CancellationToken cancellationToken = default)
    {
        var ids = taskIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return [];
        }

        var rows = new List<APEX_TaskHoldDto>();
        foreach (var chunk in ids.Chunk(40))
        {
            var filter = "task_id=in.(" + string.Join(",", chunk) + ")";
            rows.AddRange(await GetListAsync<APEX_TaskHoldDto>(
                "APEX_Task_Hold?select=*&" + filter + "&order=start.asc",
                cancellationToken));
        }

        return rows;
    }

    public static async Task<IReadOnlyList<APEX_TaskFileDto>> GetTaskFilesAsync(Guid taskId, CancellationToken cancellationToken = default)
    {
        return await GetListAsync<APEX_TaskFileDto>(
            "APEX_Task_File?select=*&task_id=eq." + taskId + "&order=created_at.asc,file_name.asc",
            cancellationToken);
    }

    public static async Task InsertTaskFileAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_File")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteTaskFileAsync(Guid fileId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Task_File?id=eq." + fileId);
        await SendAsync(request, cancellationToken);
    }

    public static async Task<string> LatestStampAsync(string table, string column, CancellationToken cancellationToken = default)
    {
        try
        {
            var rows = await GetListAsync<System.Text.Json.JsonElement>(
                table + "?select=" + column + "&order=" + column + ".desc.nullslast&limit=1",
                cancellationToken);
            if (rows.Count == 0 || rows[0].ValueKind != System.Text.Json.JsonValueKind.Object)
            {
                return string.Empty;
            }

            return rows[0].TryGetProperty(column, out var value) ? value.ToString() : string.Empty;
        }
        catch
        {
            return string.Empty;
        }
    }

    public static async Task<IReadOnlyList<APEX_TaskReadDto>> GetTaskReadsAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        return await GetListAsync<APEX_TaskReadDto>(
            "APEX_Task_Read?select=*&user_id=eq." + userId,
            cancellationToken);
    }

    public static async Task UpsertTaskReadAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_Read")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "resolution=merge-duplicates,return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchTaskReadAsync(Guid userId, Guid taskId, Dictionary<string, object?> payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(
            HttpMethod.Patch,
            "rest/v1/APEX_Task_Read?user_id=eq." + userId + "&task_id=eq." + taskId)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        try
        {
            await SendAsync(request, cancellationToken);
        }
        catch (HttpRequestException)
        {
            payload["user_id"] = userId;
            payload["task_id"] = taskId;
            await UpsertTaskReadAsync(payload, cancellationToken);
        }
    }

    public static async Task<IReadOnlyList<APEX_TaskChatDto>> GetTaskChatMetaAsync(IReadOnlyList<Guid> taskIds, CancellationToken cancellationToken = default)
    {
        if (taskIds.Count == 0)
        {
            return [];
        }

        var all = new List<APEX_TaskChatDto>();
        for (var i = 0; i < taskIds.Count; i += 40)
        {
            var ids = string.Join(",", taskIds.Skip(i).Take(40));
            all.AddRange(await GetListAsync<APEX_TaskChatDto>(
                "APEX_Task_Chat?select=id,task_id,user_id,created_at&task_id=in.(" + ids + ")",
                cancellationToken));
        }

        return all;
    }

    public static async Task<IReadOnlyList<APEX_TaskFileDto>> GetTaskFileMetaAsync(IReadOnlyList<Guid> taskIds, CancellationToken cancellationToken = default)
    {
        if (taskIds.Count == 0)
        {
            return [];
        }

        var all = new List<APEX_TaskFileDto>();
        for (var i = 0; i < taskIds.Count; i += 40)
        {
            var ids = string.Join(",", taskIds.Skip(i).Take(40));
            all.AddRange(await GetListAsync<APEX_TaskFileDto>(
                "APEX_Task_File?select=id,task_id,created_at&task_id=in.(" + ids + ")",
                cancellationToken));
        }

        return all;
    }

    public static async Task<IReadOnlyList<APEX_TaskReactionDto>> GetTaskReactionsAsync(
        IReadOnlyList<Guid> taskIds,
        CancellationToken cancellationToken = default)
    {
        if (taskIds.Count == 0)
        {
            return [];
        }

        var all = new List<APEX_TaskReactionDto>();
        for (var i = 0; i < taskIds.Count; i += 80)
        {
            var chunk = taskIds.Skip(i).Take(80);
            var ids = string.Join(",", chunk);
            try
            {
                var rows = await GetListAsync<APEX_TaskReactionDto>(
                    "APEX_Task_Reaction?select=*&task_id=in.(" + ids + ")",
                    cancellationToken);
                all.AddRange(rows);
            }
            catch (HttpRequestException)
            {
                return all;
            }
        }

        return all;
    }

    public static async Task SetTaskReactionAsync(Guid taskId, Guid userId, string kind, CancellationToken cancellationToken = default)
    {
        using var delete = new HttpRequestMessage(
            HttpMethod.Delete,
            "rest/v1/APEX_Task_Reaction?task_id=eq." + taskId + "&user_id=eq." + userId);
        await SendAsync(delete, cancellationToken);
        using var insert = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_Reaction")
        {
            Content = JsonContent(new { task_id = taskId, user_id = userId, kind })
        };
        insert.Headers.Add("Prefer", "return=minimal");
        await SendAsync(insert, cancellationToken);
    }

    public static async Task DeleteTaskReactionAsync(Guid taskId, Guid userId, CancellationToken cancellationToken = default)
    {
        using var delete = new HttpRequestMessage(
            HttpMethod.Delete,
            "rest/v1/APEX_Task_Reaction?task_id=eq." + taskId + "&user_id=eq." + userId);
        await SendAsync(delete, cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_TaskChatDto>> GetTaskChatAsync(Guid taskId, CancellationToken cancellationToken = default)
    {
        return await GetListAsync<APEX_TaskChatDto>(
            "APEX_Task_Chat?select=*&task_id=eq." + taskId + "&order=created_at.asc",
            cancellationToken);
    }

    public static async Task<IReadOnlyList<APEX_TaskChatReactionDto>> GetTaskChatReactionsAsync(
        IReadOnlyList<Guid> chatIds,
        CancellationToken cancellationToken = default)
    {
        if (chatIds.Count == 0)
        {
            return [];
        }

        var all = new List<APEX_TaskChatReactionDto>();
        for (var i = 0; i < chatIds.Count; i += 80)
        {
            var ids = string.Join(",", chatIds.Skip(i).Take(80));
            try
            {
                all.AddRange(await GetListAsync<APEX_TaskChatReactionDto>(
                    "APEX_Task_Chat_Reaction?select=*&chat_id=in.(" + ids + ")",
                    cancellationToken));
            }
            catch (HttpRequestException)
            {
                return all;
            }
        }

        return all;
    }

    public static async Task SetTaskChatReactionAsync(Guid chatId, Guid userId, string kind, CancellationToken cancellationToken = default)
    {
        using var delete = new HttpRequestMessage(
            HttpMethod.Delete,
            "rest/v1/APEX_Task_Chat_Reaction?chat_id=eq." + chatId + "&user_id=eq." + userId);
        await SendAsync(delete, cancellationToken);
        using var insert = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_Chat_Reaction")
        {
            Content = JsonContent(new { chat_id = chatId, user_id = userId, kind })
        };
        insert.Headers.Add("Prefer", "return=minimal");
        await SendAsync(insert, cancellationToken);
    }

    public static async Task DeleteTaskChatReactionAsync(Guid chatId, Guid userId, CancellationToken cancellationToken = default)
    {
        using var delete = new HttpRequestMessage(
            HttpMethod.Delete,
            "rest/v1/APEX_Task_Chat_Reaction?chat_id=eq." + chatId + "&user_id=eq." + userId);
        await SendAsync(delete, cancellationToken);
    }

    public static async Task InsertTaskChatAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_Chat")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task InsertProjectAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Project")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchProjectAsync(Guid projectId, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Project?id=eq." + projectId)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteProjectAsync(Guid projectId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Project?id=eq." + projectId);
        await SendAsync(request, cancellationToken);
    }

    public static Task<IReadOnlyList<APEX_ProjectUserDto>> GetProjectUsersAsync(CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_ProjectUserDto>("APEX_Project_User?select=id,project_id,user_id", cancellationToken);

    public static async Task ReplaceProjectUsersAsync(Guid projectId, IReadOnlyList<Guid> userIds, CancellationToken cancellationToken = default)
    {
        using (var delete = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Project_User?project_id=eq." + projectId))
        {
            await SendAsync(delete, cancellationToken);
        }

        if (userIds.Count == 0)
        {
            return;
        }

        var rows = userIds.Distinct().Select(userId => new
        {
            id = Guid.NewGuid(),
            project_id = projectId,
            user_id = userId
        }).ToArray();
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Project_User")
        {
            Content = JsonContent(rows)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task ReplaceUserProjectsAsync(Guid userId, IReadOnlyList<Guid> projectIds, CancellationToken cancellationToken = default)
    {
        using (var delete = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Project_User?user_id=eq." + userId))
        {
            await SendAsync(delete, cancellationToken);
        }

        if (projectIds.Count == 0)
        {
            return;
        }

        var rows = projectIds.Distinct().Select(projectId => new
        {
            id = Guid.NewGuid(),
            project_id = projectId,
            user_id = userId
        }).ToArray();
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Project_User")
        {
            Content = JsonContent(rows)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    private static HttpClient CreateClient()
    {
        var client = new HttpClient { BaseAddress = new Uri(Url.TrimEnd('/') + "/") };
        client.DefaultRequestHeaders.Add("apikey", Key);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Key);
        client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        return client;
    }

    public static T? FromJson<T>(JsonElement element)
    {
        try
        {
            return JsonSerializer.Deserialize<T>(element.GetRawText(), JsonOptions);
        }
        catch
        {
            return default;
        }
    }

    private static async Task<IReadOnlyList<T>> GetPagedAsync<T>(string relativeUrl, CancellationToken cancellationToken)
    {
        var all = new List<T>();
        const int page = 1000;
        for (var from = 0; ; from += page)
        {
            var to = from + page - 1;
            using var request = new HttpRequestMessage(HttpMethod.Get, "rest/v1/" + relativeUrl);
            request.Headers.TryAddWithoutValidation("Range", $"{from}-{to}");
            request.Headers.TryAddWithoutValidation("Prefer", "count=exact");
            using var response = await CurrentClient.SendAsync(request, cancellationToken);
            var json = await response.Content.ReadAsStringAsync(cancellationToken);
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

    private static async Task<IReadOnlyList<T>> GetListAsync<T>(string relativeUrl, CancellationToken cancellationToken)
    {
        using var response = await CurrentClient.GetAsync("rest/v1/" + relativeUrl, cancellationToken);
        var json = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"{(int)response.StatusCode} {response.ReasonPhrase}: {json}");
        }

        return JsonSerializer.Deserialize<List<T>>(json, JsonOptions) ?? [];
    }

    private static async Task SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        using var response = await CurrentClient.SendAsync(request, cancellationToken);
        var json = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"{(int)response.StatusCode} {response.ReasonPhrase}: {json}");
        }
    }

    private static StringContent JsonContent(object value) =>
        new(JsonSerializer.Serialize(value, JsonOptions), System.Text.Encoding.UTF8, "application/json");
}
