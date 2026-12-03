using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TaskFileDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("task_id")]
    public Guid TaskId { get; set; }

    [JsonPropertyName("file_name")]
    public string? FileName { get; set; }

    [JsonPropertyName("storage_key")]
    public string? StorageKey { get; set; }

    [JsonPropertyName("file_group")]
    public string? FileGroup { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset? CreatedAt { get; set; }
}

public sealed class APEX_TaskReactionDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("task_id")]
    public Guid TaskId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("kind")]
    public string? Kind { get; set; }
}
