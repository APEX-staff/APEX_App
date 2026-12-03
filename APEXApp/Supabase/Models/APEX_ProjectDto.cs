using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_ProjectDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset? CreatedAt { get; set; }

    [JsonPropertyName("update_at")]
    public DateTimeOffset? UpdateAt { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("key")]
    public string? Key { get; set; }

    [JsonPropertyName("number")]
    public string? Number { get; set; }

    [JsonPropertyName("color")]
    public string? Color { get; set; }

    [JsonPropertyName("create_by")]
    public string? CreateBy { get; set; }

    [JsonPropertyName("update_by")]
    public string? UpdateBy { get; set; }

    [JsonPropertyName("create_by_id")]
    public Guid? CreateById { get; set; }

    [JsonPropertyName("update_by_id")]
    public Guid? UpdateById { get; set; }

    [JsonPropertyName("description")]
    public string? Description { get; set; }

    [JsonPropertyName("image")]
    public string? Image { get; set; }

    [JsonPropertyName("revit_version")]
    public string? RevitVersion { get; set; }

    [JsonPropertyName("layout")]
    public string? Layout { get; set; }
}

public sealed class APEX_ProjectUserDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("project_id")]
    public Guid ProjectId { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }
}
