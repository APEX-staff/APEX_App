namespace APEX.Core.Models;

public sealed class TaskItem
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string Detail { get; set; } = "";
    public string Folder { get; set; } = "";
    public string Project { get; set; } = "";
    public string ProjectKey { get; set; } = "-";
    public string Assignee { get; set; } = "";
    public string Assigner { get; set; } = "";
    public string StatusName { get; set; } = "";
    public string StatusColor { get; set; } = "#9CA3AF";
    public string HoursText { get; set; } = "-";
    public string DeadlineText { get; set; } = "";
    public string Meta { get; set; } = "";
    public bool ToMe { get; set; }
}

public sealed class PersonPick
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string Initials { get; set; } = "?";
}

public sealed class AssignDraft
{
    public string Name { get; set; } = "";
    public string Detail { get; set; } = "";
    public string Folder { get; set; } = "YYMMDD";
    public double? Area { get; set; }
    public required ProjectDto Project { get; init; }
    public required PersonPick Person { get; init; }
    public DateTime Start { get; set; }
    public DateTime End { get; set; }
    public int HourStart { get; set; }
    public int MinutesStart { get; set; }
    public int HourEnd { get; set; }
    public int MinutesEnd { get; set; }
}
