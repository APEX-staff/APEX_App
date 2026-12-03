using System.Collections.ObjectModel;
using APEX.Core.Models;
using APEX.Core.Services;
using APEX.Mobile.Services;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEX.Mobile.ViewModels;

public partial class TasksViewModel(TaskService tasks, AppSession session) : ObservableObject
{
    public ObservableCollection<TaskItem> Items { get; } = [];

    [ObservableProperty]
    private bool assignedToMe = true;

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string hint = "";

    [RelayCommand]
    private async Task LoadAsync()
    {
        var me = session.User;
        if (me is null)
        {
            App.ShowLogin();
            return;
        }

        if (IsBusy)
        {
            return;
        }

        IsBusy = true;
        Hint = "";
        try
        {
            var rows = await tasks.LoadAsync(me, AssignedToMe);
            Items.Clear();
            foreach (var row in rows)
            {
                Items.Add(row);
            }

            Hint = Items.Count == 0
                ? (AssignedToMe ? "No tasks assigned to you." : "You have not assigned any tasks.")
                : "";
        }
        catch (Exception ex)
        {
            Hint = ex.Message;
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private async Task ShowToMeAsync()
    {
        AssignedToMe = true;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task ShowByMeAsync()
    {
        AssignedToMe = false;
        await LoadAsync();
    }

    [RelayCommand]
    private Task AssignAsync() => Shell.Current.GoToAsync("assign");

    [RelayCommand]
    private void Theme()
    {
        ThemeService.Toggle();
        OnPropertyChanged(nameof(AssignedToMe));
    }
}
