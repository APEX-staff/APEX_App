using System.Globalization;

namespace APEXApp.Functions;

public static class F_TaskCalendar
{
    public static (DateTimeOffset Start, DateTimeOffset End) QueryWindow(int year, DateTime now)
    {
        var y = year == 0 ? now.Year : year;
        var start = new DateTime(y, 1, 1);
        return (new DateTimeOffset(start), new DateTimeOffset(start.AddYears(1)));
    }

    public readonly struct DateFilter
    {
        public bool Today { get; init; }
        public DateTime TodayDate { get; init; }
        public int Month { get; init; }
        public int Year { get; init; }
        public DateTime? WeekStart { get; init; }
        public DateTime? WeekEnd { get; init; }
        public bool WeekInvalid { get; init; }
        public bool HasCalendar { get; init; }
    }

    public static (DateTimeOffset Start, DateTimeOffset End) AdjacentMonths(int month, int year)
    {
        var center = new DateTime(year, month, 1);
        return (new DateTimeOffset(center.AddMonths(-1)), new DateTimeOffset(center.AddMonths(2)));
    }

    public static (DateTimeOffset Start, DateTimeOffset End) NeededWindow(int? week, int? month, int? year, DateTime now)
    {
        var y = year is > 0 ? year.Value : now.Year;
        if (week is > 0)
        {
            try
            {
                var monday = ISOWeek.ToDateTime(y, week.Value, DayOfWeek.Monday).Date;
                return (new DateTimeOffset(monday), new DateTimeOffset(monday.AddDays(7)));
            }
            catch (ArgumentOutOfRangeException)
            {
                return AdjacentMonths(month is > 0 ? month.Value : now.Month, y);
            }
        }

        if (month is > 0)
        {
            var start = new DateTime(y, month.Value, 1);
            return (new DateTimeOffset(start), new DateTimeOffset(start.AddMonths(1)));
        }

        return (new DateTimeOffset(new DateTime(y, 1, 1)), new DateTimeOffset(new DateTime(y + 1, 1, 1)));
    }

    public static bool ContainsRange((DateTimeOffset Start, DateTimeOffset End) loaded, (DateTimeOffset Start, DateTimeOffset End) need) =>
        need.Start >= loaded.Start && need.End <= loaded.End;

    public static List<(DateTimeOffset Start, DateTimeOffset End)> MissingSlices(
        IReadOnlyList<(DateTimeOffset Start, DateTimeOffset End)> loaded,
        (DateTimeOffset Start, DateTimeOffset End) need)
    {
        var open = new List<(DateTimeOffset Start, DateTimeOffset End)> { need };
        foreach (var have in loaded)
        {
            var next = new List<(DateTimeOffset Start, DateTimeOffset End)>();
            foreach (var slice in open)
            {
                if (slice.End <= have.Start || slice.Start >= have.End)
                {
                    next.Add(slice);
                    continue;
                }

                if (slice.Start < have.Start)
                {
                    next.Add((slice.Start, have.Start));
                }

                if (slice.End > have.End)
                {
                    next.Add((have.End, slice.End));
                }
            }

            open = next;
            if (open.Count == 0)
            {
                break;
            }
        }

        return open;
    }

    public static void UnionRange(
        List<(DateTimeOffset Start, DateTimeOffset End)> ranges,
        (DateTimeOffset Start, DateTimeOffset End) add)
    {
        ranges.Add(add);
        ranges.Sort(static (a, b) => a.Start.CompareTo(b.Start));
        var i = 0;
        while (i < ranges.Count - 1)
        {
            var a = ranges[i];
            var b = ranges[i + 1];
            if (b.Start <= a.End)
            {
                ranges[i] = (a.Start, a.End > b.End ? a.End : b.End);
                ranges.RemoveAt(i + 1);
            }
            else
            {
                i++;
            }
        }
    }

    public static DateFilter Create(bool today, int week, int month, int year, DateTime now)
    {
        DateTime? weekStart = null;
        DateTime? weekEnd = null;
        var weekInvalid = false;
        var applyMonth = month;
        var applyYear = year;
        if (week != 0)
        {
            applyMonth = 0;
            var isoYear = year != 0 ? year : ISOWeek.GetYear(now);
            applyYear = isoYear;
            try
            {
                var monday = ISOWeek.ToDateTime(isoYear, week, DayOfWeek.Monday).Date;
                weekStart = monday;
                weekEnd = monday.AddDays(6);
            }
            catch (ArgumentOutOfRangeException)
            {
                weekInvalid = true;
            }
        }
        else if (month == 0)
        {
            applyMonth = 0;
        }

        return new DateFilter
        {
            Today = today,
            TodayDate = now.Date,
            Month = applyMonth,
            Year = applyYear,
            WeekStart = weekStart,
            WeekEnd = weekEnd,
            WeekInvalid = weekInvalid,
            HasCalendar = today || week != 0 || month != 0 || year != 0
        };
    }

    public static bool Matches(
        DateTimeOffset? plannedStart,
        DateTimeOffset? plannedEnd,
        DateTimeOffset? createdAt,
        in DateFilter filter)
    {
        var from = (plannedStart ?? createdAt)?.LocalDateTime.Date;
        if (from is null)
        {
            return !filter.HasCalendar;
        }

        var start = from.Value;
        var end = (plannedEnd ?? plannedStart ?? createdAt)?.LocalDateTime.Date ?? start;
        if (end < start)
        {
            (start, end) = (end, start);
        }

        if (filter.Today)
        {
            return filter.TodayDate >= start && filter.TodayDate <= end;
        }

        if (filter.Year != 0 && start.Year != filter.Year && end.Year != filter.Year)
        {
            return false;
        }

        if (filter.Month != 0 && start.Month != filter.Month && end.Month != filter.Month)
        {
            return false;
        }

        if (filter.WeekInvalid)
        {
            return false;
        }

        if (filter.WeekStart is DateTime monday && filter.WeekEnd is DateTime sunday
            && (end < monday || start > sunday))
        {
            return false;
        }

        return true;
    }

    public static string Stamp(DateTimeOffset? value) =>
        value is DateTimeOffset time ? time.ToLocalTime().ToString("HH:mm dd/MM/yyyy") : "-";

    public static string Emoji(string? kind) =>
        kind switch
        {
            "like" => "👍",
            "love" => "❤️",
            "haha" => "😂",
            "wow" => "😮",
            "sad" => "😢",
            "angry" => "😡",
            _ => "👍"
        };
}
