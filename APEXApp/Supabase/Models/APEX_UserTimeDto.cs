using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_UserTimeDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("day")]
    public DateTime Day { get; set; }

    [JsonPropertyName("first_on")]
    public DateTimeOffset? FirstOn { get; set; }

    [JsonPropertyName("last_off")]
    public DateTimeOffset? LastOff { get; set; }
}
