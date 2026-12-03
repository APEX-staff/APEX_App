using System.Net.Http;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public static Task<IReadOnlyList<APEX_TaskShareDto>> GetTaskSharesAsync(
        Guid userId,
        CancellationToken cancellationToken = default) =>
        GetPagedAsync<APEX_TaskShareDto>(
            "APEX_Task_Share?select=id,task_id,user_id,is_read_only,message,create_by_id,created_at&or=(user_id.eq." + userId + ",create_by_id.eq." + userId + ")&order=created_at.desc",
            cancellationToken);

    public static Task<IReadOnlyList<APEX_TaskShareDto>> GetTaskSharesForTaskAsync(
        Guid taskId,
        CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_TaskShareDto>(
            "APEX_Task_Share?select=id,task_id,user_id,is_read_only,message,create_by_id,created_at&task_id=eq." + taskId,
            cancellationToken);

    public static async Task DeleteTaskSharesAsync(Guid taskId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Task_Share?task_id=eq." + taskId);
        await SendAsync(request, cancellationToken);
    }

    public static async Task InsertTaskSharesAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Task_Share")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }
}
