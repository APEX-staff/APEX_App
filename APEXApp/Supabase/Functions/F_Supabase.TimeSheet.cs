using System.Net.Http;
using APEXApp.Supabase.Models;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public static Task<IReadOnlyList<APEX_ProjectDto>> GetTimeSheetProjectsAsync(CancellationToken cancellationToken = default) =>
        GetPagedAsync<APEX_ProjectDto>("APEX_Project?select=id,name,key,layout&order=key.asc", cancellationToken);

    public static Task<IReadOnlyList<APEX_TimeSheetDto>> GetTimeSheetsAsync(CancellationToken cancellationToken = default) =>
        GetPagedAsync<APEX_TimeSheetDto>("APEX_TimeSheet?select=*", cancellationToken);

    public static Task<IReadOnlyList<APEX_TimeSheetTypeDto>> GetTimeSheetTypesAsync(CancellationToken cancellationToken = default) =>
        GetPagedAsync<APEX_TimeSheetTypeDto>("APEX_TimeSheetType?select=*&order=type.asc", cancellationToken);

    public static Task<IReadOnlyList<APEX_TaskLinkDto>> GetTaskLinksAsync(CancellationToken cancellationToken = default) =>
        GetPagedAsync<APEX_TaskLinkDto>(
            "APEX_Task?select=id,name,parent_id,assigned_to_id,assigned_by_id,project_id,status,planned_start,planned_end,started_at,checked_at,completed_at,hours_planned,hours_complete,hours_ot,ot_note,check_only&or=(layout.is.null,layout.neq.delete)",
            cancellationToken);

    public static event Action? TimeSheetTypesChanged;

    public static void NotifyTimeSheetTypesChanged() => TimeSheetTypesChanged?.Invoke();

    public static event Action? TimeSheetProjectsChanged;

    public static void NotifyTimeSheetProjectsChanged() => TimeSheetProjectsChanged?.Invoke();

    public static async Task InsertTimeSheetTypeAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/APEX_TimeSheetType")
        {
            Content = JsonContent(payload)
        };
        await SendAsync(request, cancellationToken);
    }

    public static async Task PatchTimeSheetTypeAsync(Guid id, object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, "rest/v1/APEX_TimeSheetType?id=eq." + id)
        {
            Content = JsonContent(payload)
        };
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteTimeSheetTypeAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_TimeSheetType?id=eq." + id);
        await SendAsync(request, cancellationToken);
    }

    public static async Task UpsertTimeSheetAsync(object payload, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            "rest/v1/APEX_TimeSheet?on_conflict=id")
        {
            Content = JsonContent(payload)
        };
        request.Headers.TryAddWithoutValidation("Prefer", "resolution=merge-duplicates,return=minimal");
        await SendAsync(request, cancellationToken);
    }

    public static async Task DeleteTimeSheetAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "rest/v1/APEX_TimeSheet?id=eq." + id);
        await SendAsync(request, cancellationToken);
    }
}
