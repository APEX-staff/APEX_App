using APEXApp.Models;

namespace APEXApp.Functions;

public static class F_Date
{
    public static readonly TimeSpan WorkMorningStart = new(8, 30, 0);
    public static readonly TimeSpan WorkMorningEnd = new(12, 30, 0);
    public static readonly TimeSpan WorkAfternoonStart = new(13, 30, 0);
    public static readonly TimeSpan WorkAfternoonEnd = new(17, 30, 0);

    public const string WeekendOtNote = "Working on the weekend";

    public static DateTime SkipWeekend(DateTime day)
    {
        if (day.DayOfWeek == DayOfWeek.Saturday)
        {
            return day.AddDays(2);
        }

        if (day.DayOfWeek == DayOfWeek.Sunday)
        {
            return day.AddDays(1);
        }

        return day;
    }

    public static DateTime EndDayNotWeek(DateTime start, int day)
    {
        var minDay = SkipWeekend(start.Date);
        if (day <= 1)
        {
            return minDay;
        }

        for (var i = 1; i < day;)
        {
            minDay = minDay.AddDays(1);
            if (minDay.DayOfWeek is not DayOfWeek.Saturday and not DayOfWeek.Sunday)
            {
                i++;
            }
        }

        return minDay;
    }

    public static int WorkDays(DateTime start, DateTime end, bool includeWeekend = false)
    {
        if (end < start)
        {
            return 1;
        }

        if (includeWeekend)
        {
            return Math.Max(1, (int)(end.Date - start.Date).TotalDays + 1);
        }

        var count = 0;
        var cur = start.Date;
        while (cur <= end.Date)
        {
            if (cur.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))
            {
                count++;
            }

            cur = cur.AddDays(1);
        }

        return Math.Max(1, count);
    }

    public static void ApplyNewTaskTimes(APEX_M_TaskForm form)
    {
        var now = DateTime.Now;
        var startDay = form.CountWeekend ? (form.PlannedStart ?? now).Date : SkipWeekend(form.PlannedStart ?? now);
        form.PlannedStart = startDay.Date;
        form.HourStart = now.Hour;
        form.MinutesStart = now.Minute;
        form.Day = Math.Max(1, form.Day);
        form.PlannedEnd = EndDay(startDay, form.Day, form.CountWeekend);
        var startStamp = startDay.Date.AddHours(form.HourStart).AddMinutes(form.MinutesStart);
        if (startStamp <= startDay.Date.Add(WorkMorningEnd))
        {
            form.HourEnd = 12;
            form.MinutesEnd = 30;
        }
        else
        {
            form.HourEnd = 17;
            form.MinutesEnd = 30;
        }

        form.HoursPlanned = WorkHours(ToOffset(form).Start, ToOffset(form).End, form.CountWeekend);
    }

    public static DateTime EndDay(DateTime start, int day, bool includeWeekend)
    {
        if (!includeWeekend)
        {
            return EndDayNotWeek(start, day);
        }

        return start.Date.AddDays(Math.Max(1, day) - 1);
    }

    public static void RefreshEnd(APEX_M_TaskForm form)
    {
        if (form.PlannedStart is DateTime start)
        {
            if (!form.CountWeekend)
            {
                var day = SkipWeekend(start);
                if (day.Date != start.Date)
                {
                    form.PlannedStart = day.Date;
                    start = day;
                }
            }

            form.PlannedEnd = EndDay(start, Math.Max(1, form.Day), form.CountWeekend);
        }

        form.HoursPlanned = WorkHours(ToOffset(form).Start, ToOffset(form).End, form.CountWeekend);
    }

    public static (DateTimeOffset Start, DateTimeOffset End) ToOffset(APEX_M_TaskForm form)
    {
        var startDay = (form.PlannedStart ?? DateTime.Today).Date;
        var endDay = (form.PlannedEnd ?? startDay).Date;
        var start = new DateTimeOffset(startDay.AddHours(form.HourStart).AddMinutes(form.MinutesStart));
        var end = new DateTimeOffset(endDay.AddHours(form.HourEnd).AddMinutes(form.MinutesEnd));
        return (start, end);
    }

    public static double WorkHours(DateTimeOffset start, DateTimeOffset end, bool includeWeekend = false)
    {
        if (end <= start)
        {
            return 0;
        }

        var total = 0d;
        var current = start.LocalDateTime.Date;
        var last = end.LocalDateTime.Date;
        while (current <= last)
        {
            if (includeWeekend || current.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))
            {
                var morningStart = current.Add(WorkMorningStart);
                var morningEnd = current.Add(WorkMorningEnd);
                var afternoonStart = current.Add(WorkAfternoonStart);
                var afternoonEnd = current.Add(WorkAfternoonEnd);
                var actualStart = start.LocalDateTime > morningStart ? start.LocalDateTime : morningStart;
                var actualEnd = end.LocalDateTime < afternoonEnd ? end.LocalDateTime : afternoonEnd;
                if (actualEnd > actualStart)
                {
                    var amStart = actualStart > morningStart ? actualStart : morningStart;
                    var amEnd = actualEnd < morningEnd ? actualEnd : morningEnd;
                    if (amEnd > amStart)
                    {
                        total += (amEnd - amStart).TotalHours;
                    }

                    var pmStart = actualStart > afternoonStart ? actualStart : afternoonStart;
                    var pmEnd = actualEnd < afternoonEnd ? actualEnd : afternoonEnd;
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

    public static DateTimeOffset AddWorkHours(DateTimeOffset start, double hours)
    {
        if (hours <= 0)
        {
            return start;
        }

        var current = start.LocalDateTime;
        var remain = hours;
        while (remain > 0.0001)
        {
            if (current.DayOfWeek is DayOfWeek.Saturday)
            {
                current = current.Date.AddDays(2).Add(WorkMorningStart);
                continue;
            }

            if (current.DayOfWeek is DayOfWeek.Sunday)
            {
                current = current.Date.AddDays(1).Add(WorkMorningStart);
                continue;
            }

            var morningStart = current.Date.Add(WorkMorningStart);
            var morningEnd = current.Date.Add(WorkMorningEnd);
            var afternoonStart = current.Date.Add(WorkAfternoonStart);
            var afternoonEnd = current.Date.Add(WorkAfternoonEnd);
            DateTime slotStart;
            DateTime slotEnd;
            if (current < morningEnd)
            {
                slotStart = current > morningStart ? current : morningStart;
                slotEnd = morningEnd;
            }
            else if (current < afternoonEnd)
            {
                slotStart = current > afternoonStart ? current : afternoonStart;
                slotEnd = afternoonEnd;
            }
            else
            {
                current = current.Date.AddDays(1).Add(WorkMorningStart);
                continue;
            }

            if (slotEnd <= slotStart)
            {
                current = current < afternoonStart ? afternoonStart : current.Date.AddDays(1).Add(WorkMorningStart);
                continue;
            }

            var slot = (slotEnd - slotStart).TotalHours;
            if (remain <= slot)
            {
                return new DateTimeOffset(slotStart.AddHours(remain));
            }

            remain -= slot;
            current = slotEnd <= morningEnd ? afternoonStart : current.Date.AddDays(1).Add(WorkMorningStart);
        }

        return new DateTimeOffset(current);
    }

    public static double OvertimeHours(DateTimeOffset? startedAt, DateTimeOffset completedAt)
    {
        var done = completedAt.LocalDateTime;
        var cutoff = done.Date.Add(WorkAfternoonEnd);
        if (done <= cutoff)
        {
            return 0;
        }

        return Math.Round((done - cutoff).TotalHours, 2);
    }

    public static double Performance(DateTimeOffset? plannedStart, DateTimeOffset? plannedEnd, DateTimeOffset? startedAt, DateTimeOffset? completedAt, double holdHours = 0)
    {
        if (plannedStart is null || plannedEnd is null || completedAt is null)
        {
            return 0;
        }

        var planned = WorkHours(plannedStart.Value, plannedEnd.Value);
        var actualStart = startedAt ?? plannedStart.Value;
        var regularEnd = completedAt.Value;
        var ot = OvertimeHours(actualStart, completedAt.Value);
        if (ot > 0)
        {
            var cutoff = new DateTimeOffset(completedAt.Value.LocalDateTime.Date.Add(WorkAfternoonEnd));
            regularEnd = cutoff < actualStart ? actualStart : cutoff;
        }

        var actual = Math.Max(0, WorkHours(actualStart, regularEnd) - holdHours);
        if (planned <= 0 || actual <= 0)
        {
            return 0;
        }

        return Math.Clamp(Math.Round(planned / actual * 100, 0), 0, 200);
    }
}
