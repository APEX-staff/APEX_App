using System.Net.Http;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public static Task<IReadOnlyList<APEX_StatusColorDto>> GetStatusColorsAsync(CancellationToken cancellationToken = default) =>
        GetPagedAsync<APEX_StatusColorDto>("APEX_Status_Color?select=*&order=order_num.asc", cancellationToken);

    public static async Task InsertStatusColorAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Status_Color")
        {
            Content = JsonContent(payload)
        };
        await SendAsync(request, cancellationToken);
    }

    public static async Task UpsertStatusColorAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_Status_Color?on_conflict=category,code")
        {
            Content = JsonContent(payload)
        };
        request.Headers.Add("Prefer", "resolution=merge-duplicates,return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchStatusColorAsync(Guid id, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_Status_Color?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteStatusColorAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_Status_Color?id=eq." + id);
        await SendAsync(request, cancellationToken);
    }

    public static event Action? StatusColorsChanged;

    public static void NotifyStatusColorsChanged() => StatusColorsChanged?.Invoke();
}
