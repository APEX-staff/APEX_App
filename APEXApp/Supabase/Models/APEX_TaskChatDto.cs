using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TaskChatDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("task_id")]
    public Guid TaskId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid? UserId { get; set; }

    [JsonPropertyName("body")]
    public string? Body { get; set; }

    [JsonPropertyName("file_name")]
    public string? FileName { get; set; }

    [JsonPropertyName("storage_key")]
    public string? StorageKey { get; set; }

    [JsonPropertyName("mime")]
    public string? Mime { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class APEX_TaskChatReactionDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("chat_id")]
    public Guid ChatId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("kind")]
    public string? Kind { get; set; }
}

public sealed class APEX_TaskReadDto
{
    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("task_id")]
    public Guid TaskId { get; set; }

    [JsonPropertyName("chat_read_at")]
    public DateTimeOffset? ChatReadAt { get; set; }

    [JsonPropertyName("file_read_at")]
    public DateTimeOffset? FileReadAt { get; set; }
}
