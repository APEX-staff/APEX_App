using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public const string MessageBucket = "apex-message";

    public static string MessagePublicUrl(string storagePath) =>
        Url.TrimEnd('/') + "/storage/v1/object/public/" + MessageBucket + "/" + storagePath.TrimStart('/');

    public static Task<IReadOnlyList<APEX_MessageMemberDto>> GetMessageMembersForUserAsync(
        Guid userId,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_MessageMemberDto>(
            "APEX_Message_Member?select=*&user_id=eq." + userId,
            cancellationToken);

    public static Task<IReadOnlyList<APEX_MessageMemberDto>> GetMessageMembersForRoomsAsync(
        IReadOnlyList<Guid> roomIds,
        CancellationToken cancellationToken = default) =>
        GetInChunksAsync<APEX_MessageMemberDto>(roomIds, "APEX_Message_Member?select=*&room_id=in.", cancellationToken);

    public static Task<IReadOnlyList<APEX_MessageRoomDto>> GetTaskRoomAsync(
        Guid taskId,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_MessageRoomDto>(
            "APEX_Message_Room?select=*&task_id=eq." + taskId,
            cancellationToken);

    public static Task<IReadOnlyList<APEX_MessageRoomDto>> GetMessageRoomsAsync(
        IReadOnlyList<Guid> roomIds,
        CancellationToken cancellationToken = default) =>
        GetInChunksAsync<APEX_MessageRoomDto>(roomIds, "APEX_Message_Room?select=*&id=in.", cancellationToken);

    public static Task<IReadOnlyList<APEX_MessageDirectDto>> GetDirectPairAsync(
        Guid lo,
        Guid hi,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_MessageDirectDto>(
            "APEX_Message_Direct?user_lo=eq." + lo + "&user_hi=eq." + hi,
            cancellationToken);

    public static Task<IReadOnlyList<APEX_MessageLineDto>> GetMessageLinesAsync(
        Guid roomId,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_MessageLineDto>(
            "APEX_Message_Line?select=*&room_id=eq." + roomId + "&order=created_at.asc",
            cancellationToken);

    public static Task<IReadOnlyList<APEX_MessageFileDto>> GetMessageFilesAsync(
        Guid roomId,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_MessageFileDto>(
            "APEX_Message_File?select=*&room_id=eq." + roomId + "&order=created_at.desc",
            cancellationToken);

    public static Task PatchMessageRoomAsync(Guid roomId, object payload, CancellationToken cancellationToken = default) =>
        PatchTableAsync("APEX_Message_Room?id=eq." + roomId, payload, cancellationToken);

    public static Task PatchMessageMemberAsync(
        Guid roomId,
        Guid userId,
        object payload,
        CancellationToken cancellationToken = default) =>
        PatchTableAsync(
            "APEX_Message_Member?room_id=eq." + roomId + "&user_id=eq." + userId,
            payload,
            cancellationToken);

    public static Task<APEX_MessageRoomDto> InsertMessageRoomAsync(object payload, CancellationToken cancellationToken = default) =>
        InsertReturningAsync<APEX_MessageRoomDto>("APEX_Message_Room", payload, cancellationToken);

    public static Task InsertMessageMemberAsync(object payload, CancellationToken cancellationToken = default) =>
        InsertMinimalAsync("APEX_Message_Member", payload, cancellationToken);

    public static Task InsertMessageDirectAsync(object payload, CancellationToken cancellationToken = default) =>
        InsertMinimalAsync("APEX_Message_Direct", payload, cancellationToken);

    public static Task<APEX_MessageLineDto> InsertMessageLineAsync(object payload, CancellationToken cancellationToken = default) =>
        InsertReturningAsync<APEX_MessageLineDto>("APEX_Message_Line", payload, cancellationToken);

    public static Task InsertMessageFileRowAsync(object payload, CancellationToken cancellationToken = default) =>
        InsertMinimalAsync("APEX_Message_File", payload, cancellationToken);

    public static Task PatchMessageLineAsync(Guid id, object payload, CancellationToken cancellationToken = default) =>
        PatchTableAsync("APEX_Message_Line?id=eq." + id, payload, cancellationToken);

    public static Task DeleteMessageLineAsync(Guid id, CancellationToken cancellationToken = default) =>
        DeleteTableAsync("APEX_Message_Line?id=eq." + id, cancellationToken);

    public static Task DeleteMessageFilesForLineAsync(Guid lineId, CancellationToken cancellationToken = default) =>
        DeleteTableAsync("APEX_Message_File?line_id=eq." + lineId, cancellationToken);

    public static Task DeleteMessageMemberAsync(
        Guid roomId,
        Guid userId,
        CancellationToken cancellationToken = default) =>
        DeleteTableAsync(
            "APEX_Message_Member?room_id=eq." + roomId + "&user_id=eq." + userId,
            cancellationToken);

    public static Task UploadMessageBlobAsync(
        string storagePath,
        byte[] bytes,
        string? mime,
        CancellationToken cancellationToken = default) =>
        UploadBlobAsync(MessageBucket, storagePath, bytes, mime, cancellationToken);

    private static async Task<IReadOnlyList<T>> GetInChunksAsync<T>(
        IReadOnlyList<Guid> ids,
        string prefix,
        CancellationToken cancellationToken)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var rows = new List<T>();
        foreach (var chunk in ids.Distinct().Chunk(40))
        {
            rows.AddRange(await GetListAsync<T>(prefix + "(" + string.Join(",", chunk) + ")", cancellationToken));
        }

        return rows;
    }

    private static async Task PatchTableAsync(string filter, object payload, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/" + filter)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    private static async Task DeleteTableAsync(string filter, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/" + filter);
        await SendAsync(request, cancellationToken);
    }

    private static async Task InsertMinimalAsync(string table, object payload, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/" + table)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    private static async Task<T> InsertReturningAsync<T>(string table, object payload, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/" + table)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=representation");
        using var response = await CurrentClient.SendAsync(request, cancellationToken);
        var json = await response.Content.ReadAsStringAsync(cancellationToken);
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
