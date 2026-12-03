using System.Net.Http;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public static Task<IReadOnlyList<APEX_LeaveDto>> GetLeavesAsync(string? filter, CancellationToken cancellationToken = default)
    {
        var url = "APEX_Leave?select=id,user_id,approver_id,cc_id,kind,reason,status,reply,created_at,updated_at&order=created_at.desc";
        if (!string.IsNullOrWhiteSpace(filter))
        {
            url += "&" + filter;
        }

        return GetListAsync<APEX_LeaveDto>(url, cancellationToken);
    }

    public static Task<IReadOnlyList<APEX_LeaveSpanDto>> GetLeaveSpansAsync(string ids, CancellationToken cancellationToken = default) =>
        GetListAsync<APEX_LeaveSpanDto>(
            "APEX_Leave_Span?select=id,leave_id,start_at,end_at&leave_id=in.(" + ids + ")&order=start_at.asc",
            cancellationToken);

    public static async Task InsertLeaveAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Leave")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchLeaveAsync(Guid id, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Leave?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteLeaveAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Leave?id=eq." + id);
        await SendAsync(request, cancellationToken);
    }

    public static async Task InsertLeaveSpansAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Leave_Span")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteLeaveSpansAsync(Guid leaveId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Leave_Span?leave_id=eq." + leaveId);
        await SendAsync(request, cancellationToken);
    }
}
