using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TimeSheetDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("project_id")]
    public Guid ProjectId { get; set; }

    [JsonPropertyName("year")]
    public int Year { get; set; }

    [JsonPropertyName("week")]
    public int Week { get; set; }

    [JsonPropertyName("mon")]
    public double? Mon { get; set; }

    [JsonPropertyName("tue")]
    public double? Tue { get; set; }

    [JsonPropertyName("wed")]
    public double? Wed { get; set; }

    [JsonPropertyName("thu")]
    public double? Thu { get; set; }

    [JsonPropertyName("fri")]
    public double? Fri { get; set; }

    [JsonPropertyName("sat")]
    public double? Sat { get; set; }

    [JsonPropertyName("sun")]
    public double? Sun { get; set; }

    [JsonPropertyName("kind")]
    public string? Kind { get; set; }
}

public sealed class APEX_TaskLinkDto
{
    [JsonPropertyName("assigned_to_id")]
    public Guid? AssignedToId { get; set; }

    [JsonPropertyName("assigned_by_id")]
    public Guid? AssignedById { get; set; }

    [JsonPropertyName("project_id")]
    public Guid? ProjectId { get; set; }

    [JsonPropertyName("planned_start")]
    public DateTimeOffset? PlannedStart { get; set; }

    [JsonPropertyName("planned_end")]
    public DateTimeOffset? PlannedEnd { get; set; }

    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("parent_id")]
    public Guid? ParentId { get; set; }

    [JsonPropertyName("status")]
    public int Status { get; set; }

    [JsonPropertyName("hours_planned")]
    public double? HoursPlanned { get; set; }

    [JsonPropertyName("hours_complete")]
    public double? HoursComplete { get; set; }

    [JsonPropertyName("hours_ot")]
    public double? HoursOt { get; set; }

    [JsonPropertyName("ot_note")]
    public string? OtNote { get; set; }

    [JsonPropertyName("started_at")]
    public DateTimeOffset? StartedAt { get; set; }

    [JsonPropertyName("checked_at")]
    public DateTimeOffset? CheckedAt { get; set; }

    [JsonPropertyName("completed_at")]
    public DateTimeOffset? CompletedAt { get; set; }

    [JsonPropertyName("check_only")]
    public bool CheckOnly { get; set; }
}
