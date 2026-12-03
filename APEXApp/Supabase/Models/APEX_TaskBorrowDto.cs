using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TaskBorrowDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("task_id")]
    public Guid? TaskId { get; set; }

    [JsonPropertyName("requester_id")]
    public Guid? RequesterId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid? UserId { get; set; }

    [JsonPropertyName("approver_id")]
    public Guid? ApproverId { get; set; }

    [JsonPropertyName("reason")]
    public string? Reason { get; set; }

    [JsonPropertyName("status")]
    public string? Status { get; set; }

    [JsonPropertyName("task_name")]
    public string? TaskName { get; set; }
}
