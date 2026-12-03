using System.Globalization;
using System.Windows.Media;
using APEXApp.Models;

namespace APEXApp.Functions;

public static class F_Dashboard
{
    public static void Rebuild(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks, APEX_M_Task filter)
    {
        var total = tasks.Count;
        var complete = tasks.Count(item => item.Status == 0);
        var hold = tasks.Count(item => item.Status == 5);
        var open = tasks.Count(item => item.Status is not 0 and not 5);
        var only = tasks.Count(item => item.CheckOnly);
        var hours = tasks.Sum(item => item.HoursReport ?? 0);
        var ot = tasks.Sum(item => item.HoursOt ?? 0);
        var planned = tasks.Sum(item => item.HoursPlanned ?? 0);
        var perfItems = tasks.Where(item => item.Performance > 0).ToList();
        var avgPerf = perfItems.Count == 0 ? 0 : Math.Round(perfItems.Average(item => item.Performance), 0);
        var avgProg = total == 0 ? 0 : Math.Round(tasks.Average(item => item.Progress), 0);
        var confidence = Confidence(complete, total, avgProg, avgPerf);

        dash.HasTasks = total > 0;
        dash.Stamp = DateTime.Now.ToString("yyyy.MM.dd", CultureInfo.InvariantCulture);
        dash.ScopeText = Scope(filter);
        dash.SampleText = total == 0
            ? "No tasks in this filter"
            : total.ToString("N0", CultureInfo.InvariantCulture) + " tasks · same as Task table";
        dash.AvgPerformance = avgPerf;
        dash.AvgProgress = avgProg;
        dash.Confidence = confidence;
        dash.ConfidenceText = confidence.ToString("0.0", CultureInfo.InvariantCulture) + "%";
        dash.ConfidenceHint = Hint(confidence);

        FillKpis(dash, total, open, complete, hold, only, hours, ot, planned, avgPerf, avgProg, confidence);
        FillStatus(dash, tasks, total);
        FillProjects(dash, tasks);
        FillPerf(dash, tasks);
        FillFolders(dash, tasks);
        FillWeek(dash, tasks);
        FillHours(dash, planned, hours, ot);
        FillFeed(dash, tasks);
        FillRanks(dash, tasks);
    }

    private static double Confidence(int complete, int total, double avgProg, double avgPerf)
    {
        if (total == 0)
        {
            return 0;
        }

        var done = complete / (double)total;
        var prog = Math.Clamp(avgProg / 100d, 0, 1);
        var perf = Math.Clamp(avgPerf / 100d, 0, 1.2) / 1.2;
        return Math.Round(Math.Clamp((done * 0.42) + (prog * 0.28) + (perf * 0.30), 0, 1) * 100, 1);
    }

    private static string Hint(double confidence) =>
        confidence switch
        {
            >= 80 => "High close-out probability on this frame.",
            >= 55 => "Stable trajectory. Watch hold and recheck load.",
            >= 30 => "Mixed signal. Throughput is constrained.",
            _ => "Low confidence. Filter is thin or work is stalled."
        };

    private static string Scope(APEX_M_Task filter)
    {
        var parts = new List<string> { "LIVE FILTER" };
        if (!string.IsNullOrWhiteSpace(filter.SearchText))
        {
            parts.Add("Q=" + filter.SearchText.Trim().ToUpperInvariant());
        }

        if (filter.FilterProject is { Key: { Length: > 0 } key } && key != "-")
        {
            parts.Add("PRJ=" + key);
        }

        parts.Add(filter.IsAssignedToMe ? "ASSIGNED TO ME" : "ASSIGNED BY ME");
        if (filter.FilterToday)
        {
            parts.Add("TODAY");
        }

        if (filter.FilterWeek is > 0)
        {
            parts.Add("W" + filter.FilterWeek);
        }

        if (filter.FilterMonth is > 0)
        {
            parts.Add("M" + filter.FilterMonth);
        }

        if (filter.FilterYear is > 0)
        {
            parts.Add("Y" + filter.FilterYear);
        }

        var statuses = filter.StatusFilters
            .Where(item => item.IsChecked && item.Status is int)
            .Select(item => item.Name.ToUpperInvariant())
            .ToList();
        if (statuses.Count is > 0 and < 6)
        {
            parts.Add(string.Join("+", statuses));
        }

        return string.Join("  ·  ", parts);
    }

    private static void FillKpis(
        APEX_M_Dashboard dash,
        int total, int open, int complete, int hold, int only,
        double hours, double ot, double planned,
        double avgPerf, double avgProg, double confidence)
    {
        dash.Kpis.Clear();
        var max = Math.Max(total, 1);
        dash.Kpis.Add(Kpi("TASKS", "In filter", total.ToString("N0"), "", 100, Accent(0, 122, 255)));
        dash.Kpis.Add(Kpi("OPEN", "Active", open.ToString("N0"), "", open * 100d / max, Accent(175, 82, 222)));
        dash.Kpis.Add(Kpi("DONE", "Complete", complete.ToString("N0"), "", complete * 100d / max, Accent(52, 199, 89)));
        dash.Kpis.Add(Kpi("HOLD", "Paused", hold.ToString("N0"), "", hold * 100d / max, Accent(255, 59, 48)));
        dash.Kpis.Add(Kpi("CHECK", "Only check", only.ToString("N0"), "", only * 100d / max, Accent(255, 149, 0)));
        dash.Kpis.Add(Kpi("HOURS", "Logged", hours.ToString("0.#"), planned > 0 ? "/ " + planned.ToString("0.#") : "", planned <= 0 ? 0 : Math.Clamp(hours / planned * 100, 0, 100), Accent(90, 200, 250)));
        dash.Kpis.Add(Kpi("OT", "Overtime", ot.ToString("0.#"), "h", Math.Clamp(ot * 8, 0, 100), Accent(255, 159, 10)));
        dash.Kpis.Add(Kpi("PERF", "Average", avgPerf.ToString("0"), "%", Math.Clamp(avgPerf, 0, 100), F_Color.ForPerformance(avgPerf)));
        dash.Kpis.Add(Kpi("PROGRESS", "Average", avgProg.ToString("0"), "%", avgProg, Accent(52, 199, 89)));
        dash.Kpis.Add(Kpi("P(CLOSE)", "Probability", confidence.ToString("0.0"), "%", confidence, Accent(0, 199, 190)));
    }

    private static APEX_M_DashKpi Kpi(string code, string label, string value, string unit, double ring, Brush accent) =>
        new()
        {
            Code = code,
            Label = label,
            Value = value,
            Unit = unit,
            Ring = Math.Clamp(ring, 0, 100),
            Accent = accent
        };

    private static void FillStatus(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks, int total)
    {
        dash.StatusSlices.Clear();
        var max = Math.Max(total, 1);
        var angle = -90d;
        foreach (var code in new[] { 1, 2, 3, 4, 5, 0 })
        {
            var count = tasks.Count(item => item.Status == code);
            var sweep = count / (double)max * 360d;
            dash.StatusSlices.Add(new APEX_M_DashSlice
            {
                Name = APEX_M_TaskStatus.Label(code),
                Count = count,
                Ratio = count / (double)max,
                PercentText = (count * 100d / max).ToString("0") + "%",
                Fill = F_Color.ForTaskStatus(code),
                StartAngle = angle,
                EndAngle = angle + sweep
            });
            angle += sweep;
        }
    }

    private static void FillProjects(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks)
    {
        dash.ProjectBars.Clear();
        var groups = tasks
            .GroupBy(item => string.IsNullOrWhiteSpace(item.ProjectKey) ? item.ProjectName : item.ProjectKey)
            .Select(group => new { Name = group.Key ?? "-", Count = group.Count(), Hours = group.Sum(item => item.HoursReport ?? 0) })
            .OrderByDescending(item => item.Count)
            .Take(8)
            .ToList();
        var peak = Math.Max(groups.FirstOrDefault()?.Count ?? 1, 1);
        var palette = new[]
        {
            Accent(0, 122, 255),
            Accent(52, 199, 89),
            Accent(255, 149, 0),
            Accent(88, 86, 214),
            Accent(255, 45, 85),
            Accent(90, 200, 250),
            Accent(175, 82, 222),
            Accent(48, 176, 199)
        };
        var index = 0;
        foreach (var item in groups)
        {
            dash.ProjectBars.Add(new APEX_M_DashBar
            {
                Name = item.Name,
                ValueText = item.Count + " · " + item.Hours.ToString("0.#") + "h",
                Ratio = item.Count / (double)peak,
                ColumnHeight = item.Count / (double)peak * 120,
                Fill = palette[index++ % palette.Length]
            });
        }
    }

    private static void FillPerf(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks)
    {
        dash.PerfBars.Clear();
        var buckets = new (string Name, Func<APEX_M_TaskItem, bool> Match, Brush Fill)[]
        {
            ("Quiet", item => item.Performance <= 0, Accent(142, 142, 147)),
            ("<30", item => item.Performance is > 0 and <= 30, Accent(255, 59, 48)),
            ("31–70", item => item.Performance is > 30 and <= 70, Accent(255, 149, 0)),
            ("71–100", item => item.Performance is > 70 and <= 100, Accent(0, 122, 255)),
            (">100", item => item.Performance > 100, Accent(52, 199, 89))
        };
        var peak = 1;
        var rows = buckets.Select(bucket =>
        {
            var count = tasks.Count(bucket.Match);
            peak = Math.Max(peak, count);
            return (bucket.Name, count, bucket.Fill);
        }).ToList();
        foreach (var row in rows)
        {
            dash.PerfBars.Add(new APEX_M_DashBar
            {
                Name = row.Name,
                ValueText = row.count.ToString(),
                Ratio = row.count / (double)peak,
                ColumnHeight = row.count / (double)peak * 120,
                Fill = row.Fill
            });
        }
    }

    private static void FillFolders(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks)
    {
        dash.FolderBars.Clear();
        var groups = tasks
            .GroupBy(item => string.IsNullOrWhiteSpace(item.Folder) ? "General" : item.Folder)
            .Select(group => new { Name = group.Key, Count = group.Count() })
            .OrderByDescending(item => item.Count)
            .Take(6)
            .ToList();
        var peak = Math.Max(groups.FirstOrDefault()?.Count ?? 1, 1);
        foreach (var item in groups)
        {
            dash.FolderBars.Add(new APEX_M_DashBar
            {
                Name = item.Name,
                ValueText = item.Count.ToString(),
                Ratio = item.Count / (double)peak,
                Fill = Accent(0, 122, 255)
            });
        }
    }

    private static void FillWeek(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks)
    {
        dash.WeekDays.Clear();
        var names = new[] { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };
        var counts = new int[7];
        foreach (var item in tasks)
        {
            var stamp = item.PlannedEnd ?? item.PlannedStart ?? item.CreatedAt;
            if (stamp is null)
            {
                continue;
            }

            var i = ((int)stamp.Value.DayOfWeek + 6) % 7;
            counts[i]++;
        }

        var peak = Math.Max(counts.Max(), 1);
        for (var i = 0; i < 7; i++)
        {
            dash.WeekDays.Add(new APEX_M_DashBar
            {
                Name = names[i],
                ValueText = counts[i].ToString(),
                Ratio = counts[i] / (double)peak,
                ColumnHeight = counts[i] / (double)peak * 56,
                Fill = Accent(0, 122, 255)
            });
        }
    }

    private static void FillHours(APEX_M_Dashboard dash, double planned, double hours, double ot)
    {
        dash.HoursMix.Clear();
        var peak = Math.Max(Math.Max(planned, hours), Math.Max(ot, 1));
        dash.HoursMix.Add(Bar("Plan", planned, peak, Accent(174, 174, 178)));
        dash.HoursMix.Add(Bar("Work", hours, peak, Accent(0, 122, 255)));
        dash.HoursMix.Add(Bar("OT", ot, peak, Accent(255, 149, 0)));
    }

    private static APEX_M_DashBar Bar(string name, double value, double peak, Brush fill) =>
        new()
        {
            Name = name,
            ValueText = value.ToString("0.#"),
            Ratio = value / peak,
            ColumnHeight = value / peak * 88,
            Fill = fill
        };

    private static void FillFeed(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks)
    {
        dash.Feed.Clear();
        foreach (var item in tasks
            .OrderByDescending(task => task.CompletedAt ?? task.StartedAt ?? task.PlannedEnd ?? task.CreatedAt)
            .Take(8))
        {
            dash.Feed.Add(new APEX_M_DashFeed
            {
                Title = string.IsNullOrWhiteSpace(item.Name) ? "-" : item.Name,
                Sub = (item.ProjectKey ?? item.ProjectName) + " · " + item.AssignedToName,
                Tag = item.StatusName,
                TagBrush = item.StatusBackground
            });
        }
    }

    private static void FillRanks(APEX_M_Dashboard dash, IReadOnlyList<APEX_M_TaskItem> tasks)
    {
        dash.Podium.Clear();
        dash.Ranking.Clear();
        var people = tasks
            .Where(item => item.AssignedToId is Guid && !string.IsNullOrWhiteSpace(item.AssignedToName))
            .GroupBy(item => item.AssignedToId!.Value)
            .Select(group =>
            {
                var all = group.ToList();
                var done = all.Count(item => item.Status == 0);
                var perf = all.Where(item => item.Performance > 0).ToList();
                var avgPerf = perf.Count == 0 ? 0 : perf.Average(item => item.Performance);
                var rate = all.Count == 0 ? 0 : done / (double)all.Count;
                var hours = all.Sum(item => item.HoursReport ?? 0);
                var score = (Math.Clamp(avgPerf, 0, 150) / 150d * 50)
                    + (rate * 30)
                    + (Math.Clamp(all.Average(item => item.Progress), 0, 100) / 100d * 20);
                var first = all[0];
                return new APEX_M_DashRank
                {
                    Name = (first.AssignedToName ?? "-").Trim(),
                    Team = first.AssignedToUser?.Team ?? first.AssignedToUser?.Position ?? "—",
                    User = first.AssignedToUser,
                    Score = Math.Round(score, 1),
                    ScoreText = Math.Round(score, 1).ToString("0.0"),
                    Meta = done + "/" + all.Count + " FIN  ·  " + hours.ToString("0.#") + "h  ·  PRF " + avgPerf.ToString("0")
                };
            })
            .OrderByDescending(item => item.Score)
            .ThenBy(item => item.Name)
            .Take(10)
            .ToList();

        dash.HasPeople = people.Count > 0;
        for (var i = 0; i < people.Count; i++)
        {
            var item = people[i];
            item.Place = i + 1;
            item.PlaceText = (i + 1).ToString("00");
            item.IsPodium = i < 3;
            item.Medal = i switch { 0 => "01 GOLD", 1 => "02 SILVER", 2 => "03 BRONZE", _ => item.PlaceText };
            item.MedalBrush = i switch
            {
                0 => Accent(255, 214, 10),
                1 => Accent(174, 174, 178),
                2 => Accent(255, 159, 10),
                _ => Accent(0, 122, 255)
            };
            item.PodiumHeight = i switch { 0 => 56, 1 => 40, 2 => 28, _ => 8 };
            dash.Ranking.Add(item);
        }

        if (people.Count > 1)
        {
            dash.Podium.Add(people[1]);
        }

        if (people.Count > 0)
        {
            dash.Podium.Add(people[0]);
        }

        if (people.Count > 2)
        {
            dash.Podium.Add(people[2]);
        }
    }

    private static SolidColorBrush Accent(byte r, byte g, byte b)
    {
        var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
        if (brush.CanFreeze)
        {
            brush.Freeze();
        }

        return brush;
    }
}
