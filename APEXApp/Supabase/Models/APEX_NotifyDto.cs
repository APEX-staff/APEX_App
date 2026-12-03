using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_NotifyDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset CreatedAt { get; set; }

    [JsonPropertyName("update_at")]
    public DateTimeOffset? UpdateAt { get; set; }

    [JsonPropertyName("send_to_id")]
    public Guid SendToId { get; set; }

    [JsonPropertyName("create_by_id")]
    public Guid? CreateById { get; set; }

    [JsonPropertyName("kind")]
    public string? Kind { get; set; }

    [JsonPropertyName("title")]
    public string? Title { get; set; }

    [JsonPropertyName("body")]
    public string? Body { get; set; }

    [JsonPropertyName("is_read")]
    public bool IsRead { get; set; }

    [JsonPropertyName("task_id")]
    public Guid? TaskId { get; set; }

    [JsonPropertyName("room_id")]
    public Guid? RoomId { get; set; }

    [JsonPropertyName("line_id")]
    public Guid? LineId { get; set; }

    [JsonPropertyName("borrow_id")]
    public Guid? BorrowId { get; set; }
}
