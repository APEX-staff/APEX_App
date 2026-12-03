using System.Text.Json.Serialization;

namespace APEX.Core.Models;

public sealed class UserDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("email")]
    public string? Email { get; set; }

    [JsonPropertyName("password")]
    public string? Password { get; set; }

    [JsonPropertyName("image")]
    public string? Image { get; set; }

    [JsonPropertyName("full_name")]
    public string? FullName { get; set; }

    [JsonPropertyName("team")]
    public string? Team { get; set; }

    [JsonPropertyName("layout")]
    public string? Layout { get; set; }

    public string DisplayName =>
        string.IsNullOrWhiteSpace(Name) ? (FullName ?? Email ?? "-") : Name;

    public bool IsDeleted =>
        string.Equals(Layout, "delete", StringComparison.OrdinalIgnoreCase);
}

public sealed class MessageRoomDto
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

    [JsonPropertyName("image")]
    public string? Image { get; set; }
}

public sealed class MessageMemberDto
{
    [JsonPropertyName("room_id")]
    public Guid RoomId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("is_admin")]
    public bool IsAdmin { get; set; }

    [JsonPropertyName("pinned")]
    public bool Pinned { get; set; }
}

public sealed class MessageDirectDto
{
    [JsonPropertyName("user_lo")]
    public Guid UserLo { get; set; }

    [JsonPropertyName("user_hi")]
    public Guid UserHi { get; set; }

    [JsonPropertyName("room_id")]
    public Guid RoomId { get; set; }
}

public sealed class MessageLineDto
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
}

public sealed class MessageFileDto
{
    [JsonPropertyName("line_id")]
    public Guid LineId { get; set; }

    [JsonPropertyName("file_name")]
    public string? FileName { get; set; }

    [JsonPropertyName("public_url")]
    public string? PublicUrl { get; set; }

    [JsonPropertyName("file_kind")]
    public string? FileKind { get; set; }
}

public sealed class ProjectDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("key")]
    public string? Key { get; set; }

    [JsonPropertyName("layout")]
    public string? Layout { get; set; }

    public string Display =>
        string.IsNullOrWhiteSpace(Key) ? (Name ?? "-") : Key + " · " + (Name ?? "");

    public bool IsDeleted =>
        string.Equals(Layout, "delete", StringComparison.OrdinalIgnoreCase);
}

public sealed class TaskDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("detail")]
    public string? Detail { get; set; }

    [JsonPropertyName("folder")]
    public string? Folder { get; set; }

    [JsonPropertyName("project_id")]
    public Guid? ProjectId { get; set; }

    [JsonPropertyName("assigned_to_id")]
    public Guid? AssignedToId { get; set; }

    [JsonPropertyName("assigned_by_id")]
    public Guid? AssignedById { get; set; }

    [JsonPropertyName("status")]
    public int Status { get; set; }

    [JsonPropertyName("planned_start")]
    public DateTimeOffset? PlannedStart { get; set; }

    [JsonPropertyName("planned_end")]
    public DateTimeOffset? PlannedEnd { get; set; }

    [JsonPropertyName("hours_planned")]
    public double? HoursPlanned { get; set; }

    [JsonPropertyName("area")]
    public double? Area { get; set; }

    [JsonPropertyName("layout")]
    public string? Layout { get; set; }
}

