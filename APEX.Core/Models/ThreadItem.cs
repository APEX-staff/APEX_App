namespace APEX.Core.Models;

public sealed class ThreadItem
{
    public Guid RoomId { get; set; }
    public Guid? PeerId { get; set; }
    public bool IsGroup { get; set; }
    public bool Pinned { get; set; }
    public string Title { get; set; } = "";
    public string Preview { get; set; } = "";
    public string TimeLabel { get; set; } = "";
    public DateTimeOffset? LastAt { get; set; }
    public string Initials { get; set; } = "?";
    public string? Image { get; set; }
    public string Section => IsGroup ? "Groups" : "Users";
}

public sealed class ChatLineItem
{
    public Guid Id { get; set; }
    public string Text { get; set; } = "";
    public string TimeLabel { get; set; } = "";
    public string SenderName { get; set; } = "";
    public bool IsMine { get; set; }
    public bool ShowName { get; set; }
    public string Kind { get; set; } = "text";
    public string? FileUrl { get; set; }
}
