using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TaskTypeDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("team")]
    public string? Team { get; set; }

    [JsonPropertyName("team_id")]
    public Guid? TeamId { get; set; }

    [JsonPropertyName("sort")]
    public int Sort { get; set; }
}
