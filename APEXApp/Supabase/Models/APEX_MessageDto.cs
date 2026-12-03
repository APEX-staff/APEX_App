using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_MessageRoomDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("kind")]
    public string? Kind { get; set; }

    [JsonPropertyName("title")]
    public string? Title { get; set; }

    [JsonPropertyName("last_preview")]
    public string? LastPreview { get; set; }

    [JsonPropertyName("last_at")]
    public DateTimeOffset? LastAt { get; set; }

    [JsonPropertyName("create_by_id")]
    public Guid? CreateById { get; set; }

    [JsonPropertyName("image")]
    public string? Image { get; set; }

    [JsonPropertyName("task_id")]
    public Guid? TaskId { get; set; }
}

public sealed class APEX_MessageMemberDto
{
    [JsonPropertyName("room_id")]
    public Guid RoomId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("is_admin")]
    public bool IsAdmin { get; set; }

    [JsonPropertyName("pinned")]
    public bool Pinned { get; set; }

    [JsonPropertyName("last_read_at")]
    public DateTimeOffset? LastReadAt { get; set; }
}

public sealed class APEX_MessageDirectDto
{
    [JsonPropertyName("user_lo")]
    public Guid UserLo { get; set; }

    [JsonPropertyName("user_hi")]
    public Guid UserHi { get; set; }

    [JsonPropertyName("room_id")]
    public Guid RoomId { get; set; }
}

public sealed class APEX_MessageLineDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("room_id")]
    public Guid RoomId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid? UserId { get; set; }

    [JsonPropertyName("kind")]
    public string? Kind { get; set; }

    [JsonPropertyName("body")]
    public string? Body { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset CreatedAt { get; set; }

    [JsonPropertyName("is_pinned")]
    public bool IsPinned { get; set; }

    [JsonPropertyName("reply_to_id")]
    public Guid? ReplyToId { get; set; }

    [JsonPropertyName("edited_at")]
    public DateTimeOffset? EditedAt { get; set; }
}

public sealed class APEX_MessageFileDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("line_id")]
    public Guid LineId { get; set; }

    [JsonPropertyName("room_id")]
    public Guid RoomId { get; set; }

    [JsonPropertyName("file_name")]
    public string? FileName { get; set; }

    [JsonPropertyName("mime")]
    public string? Mime { get; set; }

    [JsonPropertyName("bytes")]
    public long? Bytes { get; set; }

    [JsonPropertyName("storage_path")]
    public string? StoragePath { get; set; }

    [JsonPropertyName("public_url")]
    public string? PublicUrl { get; set; }

    [JsonPropertyName("file_kind")]
    public string? FileKind { get; set; }
}
