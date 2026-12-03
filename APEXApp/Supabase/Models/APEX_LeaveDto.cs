using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_LeaveDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("approver_id")]
    public Guid? ApproverId { get; set; }

    [JsonPropertyName("cc_id")]
    public string? CcId { get; set; }

    [JsonPropertyName("kind")]
    public string? Kind { get; set; }

    [JsonPropertyName("reason")]
    public string? Reason { get; set; }

    [JsonPropertyName("status")]
    public string? Status { get; set; }

    [JsonPropertyName("reply")]
    public string? Reply { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset CreatedAt { get; set; }

    [JsonPropertyName("updated_at")]
    public DateTimeOffset? UpdatedAt { get; set; }
}

public sealed class APEX_LeaveSpanDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("leave_id")]
    public Guid LeaveId { get; set; }

    [JsonPropertyName("start_at")]
    public DateTimeOffset StartAt { get; set; }

    [JsonPropertyName("end_at")]
    public DateTimeOffset EndAt { get; set; }
}
