namespace APEX.Core.Models;

public sealed class SessionUser
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string? Email { get; set; }
    public string? Image { get; set; }
}
