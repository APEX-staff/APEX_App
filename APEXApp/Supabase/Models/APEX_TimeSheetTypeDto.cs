using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_TimeSheetTypeDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("type")]
    public string? Type { get; set; }
}
