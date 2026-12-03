using System.Collections.ObjectModel;
using APEX.Core.Models;
using APEX.Core.Services;
using APEX.Mobile.Services;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEX.Mobile.ViewModels;

public partial class AssignViewModel(TaskService tasks, AppSession session) : ObservableObject
{
    public IReadOnlyList<string> Folders { get; } = TaskService.Folders;
    public ObservableCollection<ProjectDto> Projects { get; } = [];
    public ObservableCollection<PersonPick> People { get; } = [];

    private List<ProjectDto> _projects = [];
    private List<PersonPick> _people = [];
    private bool _planLock;

    [ObservableProperty]
    private string name = "";

    [ObservableProperty]
    private string projectQuery = "";

    [ObservableProperty]
    private ProjectDto? project;

    [ObservableProperty]
    private string peopleQuery = "";

    [ObservableProperty]
    private PersonPick? person;

    [ObservableProperty]
    private bool showProjects;

    [ObservableProperty]
    private bool showPeople;

    [ObservableProperty]
    private string folder = "YYMMDD";

    [ObservableProperty]
    private string detail = "";

    [ObservableProperty]
    private string area = "";

    [ObservableProperty]
    private DateTime start = DateTime.Today;

    [ObservableProperty]
    private DateTime end = DateTime.Today;

    [ObservableProperty]
    private string dayText = "1";

    [ObservableProperty]
    private string hourStartText = "8";

    [ObservableProperty]
    private string minutesStartText = "0";

    [ObservableProperty]
    private string hourEndText = "17";

    [ObservableProperty]
    private string minutesEndText = "30";

    [ObservableProperty]
    private string hoursPlannedText = "0 h";

    [ObservableProperty]
    private string error = "";

    [ObservableProperty]
    private bool isBusy;

    [RelayCommand]
    private async Task LoadAsync()
    {
        Error = "";
        ApplyNewTimes();
        try
        {
            _projects = (await tasks.ProjectsAsync()).ToList();
            _people = (await tasks.PeopleAsync()).ToList();
            Projects.Clear();
            People.Clear();
            ShowProjects = false;
            ShowPeople = false;
        }
        catch (Exception ex)
        {
            Error = ex.Message;
        }
    }

    [RelayCommand]
    private void PickProject(ProjectDto? pick)
    {
        if (pick is null)
        {
            return;
        }

        Project = pick;
        ProjectQuery = pick.Display;
        Projects.Clear();
        ShowProjects = false;
    }

    [RelayCommand]
    private void PickPerson(PersonPick? pick)
    {
        if (pick is null)
        {
            return;
        }

        Person = pick;
        PeopleQuery = pick.Name;
        People.Clear();
        ShowPeople = false;
    }

    [RelayCommand]
    private async Task SaveAsync()
    {
        var me = session.User;
        if (me is null || IsBusy)
        {
            return;
        }

        if (Project is null || Person is null)
        {
            Error = "Pick a project and a person.";
            return;
        }

        IsBusy = true;
        Error = "";
        try
        {
            double? areaValue = null;
            if (double.TryParse(Area.Trim(), out var parsed))
            {
                areaValue = parsed;
            }

            await tasks.AssignAsync(me, new AssignDraft
            {
                Name = Name,
                Detail = Detail,
                Folder = Folder,
                Area = areaValue,
                Project = Project,
                Person = Person,
                Start = Start,
                End = End,
                HourStart = ParseInt(HourStartText, 8),
                MinutesStart = ParseInt(MinutesStartText, 0),
                HourEnd = ParseInt(HourEndText, 17),
                MinutesEnd = ParseInt(MinutesEndText, 30)
            });
            await Shell.Current.GoToAsync("..");
        }
        catch (Exception ex)
        {
            Error = ex.Message;
        }
        finally
        {
            IsBusy = false;
        }
    }

    partial void OnProjectQueryChanged(string value)
    {
        if (Project is not null && string.Equals(value, Project.Display, StringComparison.OrdinalIgnoreCase))
        {
            Projects.Clear();
            ShowProjects = false;
            return;
        }

        Project = null;
        var q = (value ?? "").Trim();
        Projects.Clear();
        if (q.Length == 0)
        {
            ShowProjects = false;
            return;
        }

        foreach (var item in _projects.Where(p =>
                     Contains(p.Key, q) || Contains(p.Name, q) || Contains(p.Display, q)).Take(8))
        {
            Projects.Add(item);
        }

        ShowProjects = Projects.Count > 0;
    }

    partial void OnPeopleQueryChanged(string value)
    {
        if (Person is not null && string.Equals(value, Person.Name, StringComparison.OrdinalIgnoreCase))
        {
            People.Clear();
            ShowPeople = false;
            return;
        }

        Person = null;
        var q = (value ?? "").Trim();
        People.Clear();
        if (q.Length == 0)
        {
            ShowPeople = false;
            return;
        }

        foreach (var item in _people.Where(p => Contains(p.Name, q) || Contains(p.Email, q)).Take(8))
        {
            People.Add(item);
        }

        ShowPeople = People.Count > 0;
    }

    partial void OnStartChanged(DateTime value) => RefreshPlan(fromStart: true);

    partial void OnDayTextChanged(string value) => RefreshPlan(fromStart: true);

    partial void OnHourStartTextChanged(string value) => RefreshHours();

    partial void OnMinutesStartTextChanged(string value) => RefreshHours();

    partial void OnHourEndTextChanged(string value) => RefreshHours();

    partial void OnMinutesEndTextChanged(string value) => RefreshHours();

    private void ApplyNewTimes()
    {
        _planLock = true;
        var now = DateTime.Now;
        Start = TaskService.SkipWeekend(DateTime.Today);
        DayText = "1";
        End = TaskService.EndDay(Start, 1);
        HourStartText = now.Hour.ToString();
        MinutesStartText = now.Minute.ToString("00");
        if (now.TimeOfDay <= new TimeSpan(12, 30, 0))
        {
            HourEndText = "12";
            MinutesEndText = "30";
        }
        else
        {
            HourEndText = "17";
            MinutesEndText = "30";
        }

        _planLock = false;
        RefreshHours();
    }

    private void RefreshPlan(bool fromStart)
    {
        if (_planLock)
        {
            return;
        }

        _planLock = true;
        if (fromStart)
        {
            Start = TaskService.SkipWeekend(Start);
            End = TaskService.EndDay(Start, Math.Max(1, ParseInt(DayText, 1)));
        }

        _planLock = false;
        RefreshHours();
    }

    private void RefreshHours()
    {
        var start = new DateTimeOffset(Start.Date.AddHours(ParseInt(HourStartText, 8)).AddMinutes(ParseInt(MinutesStartText, 0)));
        var finish = new DateTimeOffset(End.Date.AddHours(ParseInt(HourEndText, 17)).AddMinutes(ParseInt(MinutesEndText, 30)));
        HoursPlannedText = TaskService.WorkHours(start, finish).ToString("0.##") + " h";
    }

    private static int ParseInt(string? value, int fallback) =>
        int.TryParse(value, out var n) ? n : fallback;

    private static bool Contains(string? value, string query) =>
        !string.IsNullOrWhiteSpace(value) && value.Contains(query, StringComparison.OrdinalIgnoreCase);
}
