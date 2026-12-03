using System.Net.Http;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public static Task<IReadOnlyList<APEX_NotifyDto>> GetNotifiesAsync(
        Guid userId,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_NotifyDto>(
            "APEX_Notify?select=*&send_to_id=eq." + userId + "&order=created_at.desc&limit=200",
            cancellationToken);

    public static async Task InsertNotifyAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Notify")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchNotifyAsync(Guid id, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Notify?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task MarkNotifiesReadAsync(
        Guid userId,
        Guid? roomId,
        Guid? taskId,
        CancellationToken cancellationToken = default)
    {
        var filter = "rest/v1/APEX_Notify?send_to_id=eq." + userId + "&is_read=eq.false";
        if (roomId is Guid room)
        {
            filter += "&room_id=eq." + room;
        }
        else if (taskId is Guid task)
        {
            filter += "&task_id=eq." + task;
        }

        using var request = new HttpRequestMessage(HttpMethod.Patch, filter)
        {
            Content = JsonContent(new { is_read = true })
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }
}
