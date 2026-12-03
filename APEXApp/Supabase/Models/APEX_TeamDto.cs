using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TeamDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("nas_path")]
    public string? NasPath { get; set; }
}

public sealed class APEX_AppSettingDto
{
    [JsonPropertyName("key")]
    public string? Key { get; set; }

    [JsonPropertyName("value")]
    public string? Value { get; set; }
}
