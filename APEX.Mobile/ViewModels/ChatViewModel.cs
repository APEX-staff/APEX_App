using System.Collections.ObjectModel;
using APEX.Core.Models;
using APEX.Core.Services;
using APEX.Mobile.Services;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEX.Mobile.ViewModels;

public partial class ChatViewModel(MessageService messages, AppSession session) : ObservableObject
{
    public ObservableCollection<ChatLineItem> Lines { get; } = [];

    [ObservableProperty]
    private string title = "Chat";

    [ObservableProperty]
    private string draft = "";

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string error = "";

    private Dictionary<Guid, string> _names = [];

    public async Task LoadAsync()
    {
        var me = session.User;
        var thread = session.SelectedThread;
        if (me is null || thread is null)
        {
            return;
        }

        Title = thread.Title;
        if (IsBusy)
        {
            return;
        }

        IsBusy = true;
        Error = "";
        try
        {
            if (_names.Count == 0)
            {
                _names = await messages.LoadNamesAsync();
                _names[me.Id] = me.Name;
            }

            var rows = await messages.LoadLinesAsync(me, thread.RoomId, _names);
            Lines.Clear();
            foreach (var row in rows)
            {
                Lines.Add(row);
            }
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

    [RelayCommand]
    private async Task SendAsync()
    {
        var me = session.User;
        var thread = session.SelectedThread;
        if (me is null || thread is null || string.IsNullOrWhiteSpace(Draft))
        {
            return;
        }

        var text = Draft.Trim();
        try
        {
            await messages.SendTextAsync(me, thread, text);
            Draft = "";
            await LoadAsync();
        }
        catch (Exception ex)
        {
            Error = ex.Message;
        }
    }
}
