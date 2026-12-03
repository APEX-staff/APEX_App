using APEX.Core.Api;
using APEX.Core.Models;

namespace APEX.Core.Services;

public sealed class TaskService(ApexClient client)
{
    public static IReadOnlyList<string> Folders { get; } =
    [
        "YYMMDD",
        "_FULL SET",
        "_GA PLAN",
        "_COLUMN",
        "_ELEVATION WALL",
        "_LOADING PLAN",
        "_SECTION DETAILS",
        "_SITE RETENTION",
        "_FOUNDATION",
        "_GENERAL NOTE",
        "_MTO",
        "_PRINT",
        "_STEEL"
    ];

    public async Task<IReadOnlyList<TaskItem>> LoadAsync(SessionUser me, bool assignedToMe, CancellationToken ct = default)
    {
        var users = (await client.GetUsersAsync(ct)).Where(u => !u.IsDeleted).ToList();
        var names = users.GroupBy(u => u.Id).ToDictionary(g => g.Key, g => g.First().DisplayName);
        var projects = (await client.GetProjectsAsync(ct))
            .Where(p => !p.IsDeleted)
            .GroupBy(p => p.Id)
            .ToDictionary(g => g.Key, g => g.First());
        var rows = await client.GetMyTasksAsync(me.Id, ct);
        return rows
            .Where(t => !string.Equals(t.Layout, "delete", StringComparison.OrdinalIgnoreCase))
            .Where(t => assignedToMe ? t.AssignedToId == me.Id : t.AssignedById == me.Id)
            .Select(t =>
            {
                projects.TryGetValue(t.ProjectId ?? Guid.Empty, out var project);
                var hours = t.HoursPlanned;
                var hoursText = hours is > 0 ? hours.Value.ToString("0.##") + " h" : "-";
                var status = StatusLabel(t.Status);
                var when = When(t.PlannedStart, t.PlannedEnd);
                return new TaskItem
                {
                    Id = t.Id,
                    Name = string.IsNullOrWhiteSpace(t.Name) ? "-" : t.Name,
                    Detail = t.Detail ?? "",
                    Folder = t.Folder ?? "",
                    Project = project?.Display ?? "-",
                    ProjectKey = string.IsNullOrWhiteSpace(project?.Key) ? "-" : project!.Key!,
                    Assignee = t.AssignedToId is Guid to && names.TryGetValue(to, out var an) ? an : "-",
                    Assigner = t.AssignedById is Guid by && names.TryGetValue(by, out var bn) ? bn : "-",
                    StatusName = status,
                    StatusColor = StatusColor(t.Status),
                    HoursText = hoursText,
                    DeadlineText = when,
                    Meta = status + " · " + hoursText + " · " + (string.IsNullOrWhiteSpace(when) ? "-" : when),
                    ToMe = t.AssignedToId == me.Id
                };
            })
            .ToList();
    }

    public async Task<IReadOnlyList<ProjectDto>> ProjectsAsync(CancellationToken ct = default) =>
        (await client.GetProjectsAsync(ct)).Where(p => !p.IsDeleted).ToList();

    public async Task<IReadOnlyList<PersonPick>> PeopleAsync(CancellationToken ct = default) =>
        (await client.GetUsersAsync(ct))
            .Where(u => !u.IsDeleted)
            .Select(u => new PersonPick
            {
                Id = u.Id,
                Name = u.DisplayName,
                Email = u.Email ?? "",
                Initials = MessageService.Initials(u.DisplayName)
            })
            .OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

    public async Task AssignAsync(SessionUser me, AssignDraft draft, CancellationToken ct = default)
    {
        var title = draft.Name.Trim();
        if (title.Length == 0)
        {
            throw new InvalidOperationException("Enter a task name.");
        }

        var startDay = SkipWeekend(draft.Start.Date);
        var endDay = SkipWeekend(draft.End.Date);
        if (endDay < startDay)
        {
            endDay = startDay;
        }

        var start = new DateTimeOffset(startDay.AddHours(draft.HourStart).AddMinutes(draft.MinutesStart));
        var end = new DateTimeOffset(endDay.AddHours(draft.HourEnd).AddMinutes(draft.MinutesEnd));
        if (end <= start)
        {
            end = start.AddHours(8);
        }

        await client.InsertTaskAsync(
            new Dictionary<string, object?>
            {
                ["id"] = Guid.NewGuid(),
                ["name"] = title,
                ["detail"] = draft.Detail.Trim(),
                ["folder"] = string.IsNullOrWhiteSpace(draft.Folder) ? "YYMMDD" : draft.Folder,
                ["area"] = draft.Area,
                ["project_id"] = draft.Project.Id,
                ["assigned_to_id"] = draft.Person.Id,
                ["assigned_by_id"] = me.Id,
                ["create_by_id"] = me.Id,
                ["update_by_id"] = me.Id,
                ["status"] = 1,
                ["check_only"] = false,
                ["progress"] = 0,
                ["planned_start"] = start,
                ["planned_end"] = end,
                ["hours_planned"] = WorkHours(start, end)
            },
            ct);
    }

    public static string StatusLabel(int status) =>
        status switch
        {
            0 => "Complete",
            1 => "New",
            2 => "Start",
            3 => "Checked",
            4 => "ReChecked",
            5 => "Hold",
            _ => status.ToString()
        };

    public static string StatusColor(int status) =>
        status switch
        {
            0 => "#15803D",
            1 => "#22C55E",
            2 => "#7E22CE",
            3 => "#C2410C",
            4 => "#1D4ED8",
            5 => "#DC2626",
            _ => "#9CA3AF"
        };

    public static DateTime SkipWeekend(DateTime day)
    {
        var current = day.Date;
        while (current.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
        {
            current = current.AddDays(1);
        }

        return current;
    }

    public static DateTime EndDay(DateTime start, int dayCount)
    {
        var left = Math.Max(1, dayCount) - 1;
        var current = SkipWeekend(start);
        while (left > 0)
        {
            current = current.AddDays(1);
            if (current.DayOfWeek is not DayOfWeek.Saturday and not DayOfWeek.Sunday)
            {
                left--;
            }
        }

        return current;
    }

    public static double WorkHours(DateTimeOffset start, DateTimeOffset end)
    {
        if (end <= start)
        {
            return 0;
        }

        var total = 0d;
        var current = start.LocalDateTime.Date;
        var last = end.LocalDateTime.Date;
        var morningStart = new TimeSpan(8, 0, 0);
        var morningEnd = new TimeSpan(12, 0, 0);
        var afternoonStart = new TimeSpan(13, 0, 0);
        var afternoonEnd = new TimeSpan(17, 30, 0);
        while (current <= last)
        {
            if (current.DayOfWeek is not DayOfWeek.Saturday and not DayOfWeek.Sunday)
            {
                var actualStart = start.LocalDateTime > current.Add(morningStart) ? start.LocalDateTime : current.Add(morningStart);
                var actualEnd = end.LocalDateTime < current.Add(afternoonEnd) ? end.LocalDateTime : current.Add(afternoonEnd);
                if (actualEnd > actualStart)
                {
                    var amStart = actualStart > current.Add(morningStart) ? actualStart : current.Add(morningStart);
                    var amEnd = actualEnd < current.Add(morningEnd) ? actualEnd : current.Add(morningEnd);
                    if (amEnd > amStart)
                    {
                        total += (amEnd - amStart).TotalHours;
                    }

                    var pmStart = actualStart > current.Add(afternoonStart) ? actualStart : current.Add(afternoonStart);
                    var pmEnd = actualEnd < current.Add(afternoonEnd) ? actualEnd : current.Add(afternoonEnd);
                    if (pmEnd > pmStart)
                    {
                        total += (pmEnd - pmStart).TotalHours;
                    }
                }
            }

            current = current.AddDays(1);
        }

        return Math.Round(total, 2);
    }

    private static string When(DateTimeOffset? start, DateTimeOffset? end)
    {
        if (start is null)
        {
            return "";
        }

        var a = start.Value.ToLocalTime().ToString("dd/MM");
        if (end is null || end.Value.Date == start.Value.Date)
        {
            return a;
        }

        return a + " → " + end.Value.ToLocalTime().ToString("dd/MM");
    }
}
