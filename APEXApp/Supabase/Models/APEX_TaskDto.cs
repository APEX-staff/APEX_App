using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TaskDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset? CreatedAt { get; set; }

    [JsonPropertyName("update_at")]
    public DateTimeOffset? UpdateAt { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("detail")]
    public string? Detail { get; set; }

    [JsonPropertyName("folder")]
    public string? Folder { get; set; }

    [JsonPropertyName("project_id")]
    public Guid? ProjectId { get; set; }

    [JsonPropertyName("parent_id")]
    public Guid? ParentId { get; set; }

    [JsonPropertyName("assigned_to_id")]
    public Guid? AssignedToId { get; set; }

    [JsonPropertyName("assigned_by_id")]
    public Guid? AssignedById { get; set; }

    [JsonPropertyName("create_by_id")]
    public Guid? CreateById { get; set; }

    [JsonPropertyName("update_by_id")]
    public Guid? UpdateById { get; set; }

    [JsonPropertyName("progress")]
    public double? Progress { get; set; }

    [JsonPropertyName("review_comment")]
    public string? ReviewComment { get; set; }

    [JsonPropertyName("status")]
    public int Status { get; set; }

    [JsonPropertyName("check_only")]
    public bool CheckOnly { get; set; }

    [JsonPropertyName("area")]
    public double? Area { get; set; }

    [JsonPropertyName("planned_start")]
    public DateTimeOffset? PlannedStart { get; set; }

    [JsonPropertyName("planned_end")]
    public DateTimeOffset? PlannedEnd { get; set; }

    [JsonPropertyName("started_at")]
    public DateTimeOffset? StartedAt { get; set; }

    [JsonPropertyName("checked_at")]
    public DateTimeOffset? CheckedAt { get; set; }

    [JsonPropertyName("completed_at")]
    public DateTimeOffset? CompletedAt { get; set; }

    [JsonPropertyName("seen_at")]
    public DateTimeOffset? SeenAt { get; set; }

    [JsonPropertyName("hours_planned")]
    public double? HoursPlanned { get; set; }

    [JsonPropertyName("hours_complete")]
    public double? HoursComplete { get; set; }

    [JsonPropertyName("hours_ot")]
    public double? HoursOt { get; set; }

    [JsonPropertyName("ot_note")]
    public string? OtNote { get; set; }

    [JsonPropertyName("borrow_info")]
    public string? BorrowInfo { get; set; }

    [JsonPropertyName("layout")]
    public string? Layout { get; set; }
}
