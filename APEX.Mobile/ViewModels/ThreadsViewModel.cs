using System.Collections.ObjectModel;
using APEX.Core.Models;
using APEX.Core.Services;
using APEX.Mobile.Services;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEX.Mobile.ViewModels;

public partial class ThreadsViewModel(MessageService messages, AppSession session) : ObservableObject
{
    public ObservableCollection<ThreadItem> Threads { get; } = [];

    [ObservableProperty]
    private string hint = "";

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string userName = "";

    [RelayCommand]
    private async Task LoadAsync()
    {
        var me = session.User;
        if (me is null)
        {
            App.ShowLogin();
            return;
        }

        UserName = me.Name;
        if (IsBusy)
        {
            return;
        }

        IsBusy = true;
        Hint = "";
        try
        {
            var rows = await messages.LoadThreadsAsync(me);
            Threads.Clear();
            foreach (var row in rows)
            {
                Threads.Add(row);
            }

            if (Threads.Count == 0)
            {
                Hint = "No conversations yet.";
            }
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
    private async Task OpenAsync(ThreadItem? thread)
    {
        if (thread is null)
        {
            return;
        }

        session.SelectedThread = thread;
        await Shell.Current.GoToAsync("chat");
    }

    [RelayCommand]
    private void SignOut()
    {
        session.SignOut();
        App.ShowLogin();
    }

    [RelayCommand]
    private void Theme() => ThemeService.Toggle();
}

