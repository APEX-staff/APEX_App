using System.Collections.ObjectModel;
using APEXApp.Functions;
using APEXApp.Supabase.Functions;
using APEXApp.Supabase.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class SetupViewModel
{
    private readonly List<Guid> _sheetRemoved = [];
    private readonly List<Guid> _sheetTypesRemoved = [];
    private bool _sheetDirty;
    private bool _sheetLoaded;

    public ObservableCollection<APEX_M_SheetType> SheetTypes { get; } = [];

    public ObservableCollection<APEX_M_SheetProject> SheetProjects { get; } = [];

    [ObservableProperty]
    private string newSheetType = string.Empty;

    [ObservableProperty]
    private string newSheetProject = string.Empty;

    [RelayCommand]
    private void ShowSheet()
    {
        if (!CanEditSheetSetup)
        {
            return;
        }

        SetupPage = "Sheet";
    }

    public void LiveSheet(F_LiveHit hit)
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(() => LiveSheet(hit));
            return;
        }

        if (!_sheetLoaded || _sheetDirty)
        {
            return;
        }

        var dto = F_Supabase.FromJson<APEX_ProjectDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var have = SheetProjects.FirstOrDefault(item => item.Id == dto.Id);
        var timesheet = string.Equals(dto.Layout, "timesheet", StringComparison.OrdinalIgnoreCase);
        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase)
            || !timesheet)
        {
            if (have is not null)
            {
                SheetProjects.Remove(have);
            }

            return;
        }

        if (have is null)
        {
            SheetProjects.Add(SheetProject(dto.Id, dto.Name, dto.Key));
            return;
        }

        have.Quiet = true;
        have.Name = dto.Name ?? "";
        have.OriginalKey = dto.Key;
        have.Quiet = false;
    }

    public void LiveType(F_LiveHit hit)
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(() => LiveType(hit));
            return;
        }

        if (!_sheetLoaded || _sheetDirty)
        {
            return;
        }

        var dto = F_Supabase.FromJson<APEX_TimeSheetTypeDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            _ = PullSheetTypesAsync();
            return;
        }

        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase);
        var have = SheetTypes.FirstOrDefault(item => item.Id == dto.Id);
        if (isDelete)
        {
            if (have is not null)
            {
                SheetTypes.Remove(have);
            }

            return;
        }

        if (have is null)
        {
            SheetTypes.Add(SheetType(dto.Id, dto.Type ?? ""));
            return;
        }

        have.Quiet = true;
        have.Name = dto.Type ?? "";
        have.Quiet = false;
    }

    private async Task LoadSheetAsync()
    {
        try
        {
            _sheetDirty = false;
            _sheetRemoved.Clear();
            _sheetTypesRemoved.Clear();
            await PullSheetTypesAsync();
            var projects = await F_Supabase.GetProjectsAsync();

            var dispatcher = System.Windows.Application.Current?.Dispatcher;
            Action apply = () =>
            {
                SheetProjects.Clear();
                foreach (var project in projects
                    .Where(item => string.Equals(item.Layout, "timesheet", StringComparison.OrdinalIgnoreCase))
                    .OrderBy(item => item.Name))
                {
                    SheetProjects.Add(SheetProject(project.Id, project.Name, project.Key));
                }
            };

            if (dispatcher is not null && !dispatcher.CheckAccess())
            {
                dispatcher.Invoke(apply);
            }
            else
            {
                apply();
            }

            _sheetLoaded = true;
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task PullSheetTypesAsync()
    {
        var types = await F_Supabase.GetTimeSheetTypesAsync();
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        Action apply = () =>
        {
            SheetTypes.Clear();
            foreach (var type in types.OrderBy(item => item.Type))
            {
                SheetTypes.Add(SheetType(type.Id, type.Type ?? ""));
            }
        };

        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(apply);
        }
        else
        {
            apply();
        }
    }

    [RelayCommand]
    private void AddSheetType()
    {
        var name = NewSheetType.Trim();
        if (name.Length == 0 || SheetTypes.Any(item => string.Equals(item.Name, name, StringComparison.OrdinalIgnoreCase)))
        {
            return;
        }

        var type = SheetType(Guid.NewGuid(), name);
        type.IsNew = true;
        SheetTypes.Add(type);
        NewSheetType = string.Empty;
        _sheetDirty = true;
    }

    [RelayCommand]
    private void RemoveSheetType(APEX_M_SheetType? type)
    {
        if (type is null)
        {
            return;
        }

        if (!type.IsNew)
        {
            _sheetTypesRemoved.Add(type.Id);
        }

        SheetTypes.Remove(type);
        _sheetDirty = true;
    }

    [RelayCommand]
    private void AddSheetProject()
    {
        var name = NewSheetProject.Trim();
        if (name.Length == 0 || SheetProjects.Any(item => string.Equals(item.Name, name, StringComparison.OrdinalIgnoreCase)))
        {
            return;
        }

        var project = SheetProject(Guid.NewGuid(), name, null);
        project.IsNew = true;
        SheetProjects.Add(project);
        NewSheetProject = string.Empty;
        _sheetDirty = true;
    }

    [RelayCommand]
    private void DeleteSheetProject(APEX_M_SheetProject? project)
    {
        if (project is null)
        {
            return;
        }

        if (!project.IsNew)
        {
            _sheetRemoved.Add(project.Id);
        }

        SheetProjects.Remove(project);
        _sheetDirty = true;
    }

    [RelayCommand]
    private async Task SaveSheetAsync()
    {
        try
        {
            foreach (var id in _sheetTypesRemoved.Distinct())
            {
                await F_Supabase.DeleteTimeSheetTypeAsync(id);
            }

            _sheetTypesRemoved.Clear();

            foreach (var type in SheetTypes.ToList())
            {
                var name = type.Name.Trim();
                if (name.Length == 0)
                {
                    continue;
                }

                if (type.IsNew)
                {
                    await F_Supabase.InsertTimeSheetTypeAsync(new { id = type.Id, type = name });
                    type.IsNew = false;
                }
                else
                {
                    await F_Supabase.PatchTimeSheetTypeAsync(type.Id, new { type = name });
                }
            }

            F_Supabase.NotifyTimeSheetTypesChanged();

            foreach (var id in _sheetRemoved.Distinct())
            {
                await F_Supabase.DeleteProjectAsync(id);
            }

            _sheetRemoved.Clear();
            foreach (var project in SheetProjects.ToList())
            {
                var name = project.Name.Trim();
                if (name.Length == 0)
                {
                    continue;
                }

                var key = SheetKey(name, project.OriginalKey);
                if (project.IsNew)
                {
                    await F_Supabase.InsertProjectAsync(new { id = project.Id, name, key, layout = "timesheet" });
                    project.IsNew = false;
                }
                else
                {
                    await F_Supabase.PatchProjectAsync(project.Id, new { name, key, layout = "timesheet" });
                }

                project.Quiet = true;
                project.Name = name;
                project.OriginalKey = key;
                project.Quiet = false;
            }

            F_Supabase.NotifyTimeSheetProjectsChanged();

            _sheetDirty = false;
            await PullSheetTypesAsync();
            F_Toast.Push(App, F_Lang.Get("L.Save"));
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private APEX_M_SheetType SheetType(Guid id, string name)
    {
        var type = new APEX_M_SheetType { Id = id, Name = name };
        type.Edited = MarkSheetDirty;
        return type;
    }

    private APEX_M_SheetProject SheetProject(Guid id, string? name, string? key)
    {
        var project = new APEX_M_SheetProject
        {
            Id = id,
            Name = name ?? "",
            OriginalKey = key
        };
        project.Edited = MarkSheetDirty;
        return project;
    }

    private void MarkSheetDirty() => _sheetDirty = true;

    private static string SheetKey(string name, string? originalKey)
    {
        if (string.Equals(originalKey?.Trim(), "APEX", StringComparison.OrdinalIgnoreCase)
            || string.Equals(name?.Trim(), "APEX", StringComparison.OrdinalIgnoreCase))
        {
            return "APEX";
        }

        if (string.Equals(originalKey?.Trim(), "LEARNING", StringComparison.OrdinalIgnoreCase))
        {
            return "LEARNING";
        }

        var key = new string((name ?? "").Trim().ToUpperInvariant().Where(char.IsLetterOrDigit).ToArray());
        return key.Length == 0 ? "SHEET" : key;
    }
}

public partial class APEX_M_SheetType : ObservableObject
{
    public Guid Id { get; set; }

    public bool IsNew { get; set; }

    public bool Quiet { get; set; }

    public Action? Edited { get; set; }

    [ObservableProperty]
    private string name = string.Empty;

    partial void OnNameChanged(string value)
    {
        if (!Quiet && !string.IsNullOrEmpty(value))
        {
            Edited?.Invoke();
        }
    }
}

public partial class APEX_M_SheetProject : ObservableObject
{
    public Guid Id { get; set; }

    public bool IsNew { get; set; }

    public string? OriginalKey { get; set; }

    public bool Quiet { get; set; }

    public Action? Edited { get; set; }

    [ObservableProperty]
    private string name = string.Empty;

    partial void OnNameChanged(string value) 
    {
        if (!Quiet)
        {
            Edited?.Invoke();
        }
    }
}
