using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TaskHoldDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("task_id")]
    public Guid TaskId { get; set; }

    [JsonPropertyName("caused_by_task_id")]
    public Guid? CausedByTaskId { get; set; }

    [JsonPropertyName("status")]
    public int Status { get; set; }

    [JsonPropertyName("start")]
    public DateTimeOffset? Start { get; set; }

    [JsonPropertyName("end")]
    public DateTimeOffset? End { get; set; }
}
