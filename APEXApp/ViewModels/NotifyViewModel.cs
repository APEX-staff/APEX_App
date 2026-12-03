using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Windows;
using System.Windows.Data;
using System.Windows.Threading;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using APEXApp.Supabase.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class NotifyViewModel : ObservableObject
{
    private Guid? _loadedFor;

    [ObservableProperty]
    private APEX_M_Notify model = new();

    [ObservableProperty]
    private APEX_M app = new();

    public MessageViewModel? Messages { get; set; }

    public TaskViewModel? Tasks { get; set; }

    public ListCollectionView ItemsView { get; private set; }

    public ObservableCollection<NotifyFilterTabItem> FilterTabs { get; } =
    [
        new() { Key = "All" },
        new() { Key = "Task" },
        new() { Key = "TimeSheet" },
        new() { Key = "Leave" },
        new() { Key = "Message" },
        new() { Key = "Other" }
    ];

    [ObservableProperty]
    private NotifyFilterTabItem? selectedFilterTabItem;

    [ObservableProperty]
    private string unreadSummaryText = string.Empty;

    partial void OnSelectedFilterTabItemChanged(NotifyFilterTabItem? value)
    {
        ItemsView?.Refresh();
        RefreshFilteredUnread();
    }

    public NotifyViewModel()
    {
        selectedFilterTabItem = FilterTabs[0];
        ItemsView = CreateView(Model);
        HookModel(null, Model);
        HookApp(null, App);
        ApplyUiLanguage();
        F_Lang.Changed += ApplyUiLanguage;
    }

    public void Bind(APEX_M app, APEX_M_Notify model)
    {
        App = app;
        Model = model;
        ApplyUiLanguage();
        _ = LoadAsync(CancellationToken.None);
    }

    [RelayCommand]
    private async Task RefreshAsync(CancellationToken cancellationToken)
    {
        _loadedFor = null;
        await LoadAsync(cancellationToken);
    }

    [RelayCommand]
    private async Task LoadAsync(CancellationToken cancellationToken)
    {
        var me = App.CurrentUser?.Id;
        if (me is null)
        {
            Model.Items.Clear();
            RefreshUnread();
            return;
        }

        if (_loadedFor == me && Model.Items.Count > 0)
        {
            return;
        }

        Model.IsBusy = true;
        try
        {
            var rows = await F_Supabase.GetNotifiesAsync(me.Value, cancellationToken);
            Model.Items.Clear();
            foreach (var row in rows)
            {
                Model.Items.Add(Map(row));
            }

            _loadedFor = me;
            ItemsView.Refresh();
            RefreshUnread();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            Model.IsBusy = false;
        }
    }

    [RelayCommand]
    private async Task OpenAsync(APEX_M_NotifyItem? item, CancellationToken cancellationToken)
    {
        if (item is null)
        {
            return;
        }

        Model.Banner.Remove(item);
        await MarkReadAsync(item, cancellationToken);
        if (string.Equals(item.SourceTab, "Leave", StringComparison.OrdinalIgnoreCase))
        {
            App.NavKey = "Leave";
            return;
        }

        if (string.Equals(item.SourceTab, "TimeSheet", StringComparison.OrdinalIgnoreCase))
        {
            App.NavKey = "TimeSheet";
            return;
        }

        if (item.RoomId is Guid room)
        {
            App.NavKey = "Message";
            if (Messages is not null)
            {
                await Messages.OpenFromNotifyAsync(room);
            }

            return;
        }

        if (item.TaskId is Guid taskId)
        {
            App.NavKey = "Task";
            if (Tasks is not null)
            {
                await Tasks.OpenFromNotifyAsync(taskId, item.Kind);
            }
        }
    }

    [RelayCommand]
    private async Task ReadAsync(APEX_M_NotifyItem? item, CancellationToken cancellationToken)
    {
        if (item is not null)
        {
            await MarkReadAsync(item, cancellationToken);
        }
    }

    [RelayCommand]
    private async Task ReadAllAsync(CancellationToken cancellationToken)
    {
        var me = App.CurrentUser?.Id;
        if (me is null)
        {
            return;
        }

        try
        {
            await F_Supabase.MarkNotifiesReadAsync(me.Value, null, null, cancellationToken);
            foreach (var item in Model.Items)
            {
                item.IsRead = true;
            }

            ItemsView.Refresh();
            RefreshUnread();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    public void Live(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEX_NotifyDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var me = App.CurrentUser?.Id;
        if (me is null || dto.SendToId != me)
        {
            return;
        }

        var have = Model.Items.FirstOrDefault(item => item.Id == dto.Id);
        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase))
        {
            if (have is not null)
            {
                Model.Items.Remove(have);
                RefreshUnread();
            }

            return;
        }

        if (have is null)
        {
            var item = Map(dto);
            if (dto.Kind == "task_chat" && dto.TaskId is Guid tid && Tasks?.Model.IsChatOpen == true && Tasks.Model.SelectedTask?.Id == tid)
            {
                item.IsRead = true;
                item.FontWeight = FontWeights.Normal;
                _ = F_Supabase.PatchNotifyAsync(item.Id, new { is_read = true });
            }

            Model.Items.Insert(0, item);
            if (!item.IsRead)
            {
                if (dto.Kind == "task_chat" && dto.TaskId is Guid tidChat)
                {
                    var task = Tasks?.Model.Tasks.FirstOrDefault(t => t.Id == tidChat)
                        ?? App.Task.Tasks.FirstOrDefault(t => t.Id == tidChat);
                    if (task is not null)
                    {
                        task.UnreadChatCount++;
                    }
                }

                ShowBanner(item);
                F_TaskBar.Alert(item);
            }
        }
        else
        {
            have.IsRead = dto.IsRead;
            have.Title = dto.Title ?? have.Title;
            have.Body = dto.Body ?? have.Body;
        }

        ItemsView.Refresh();
        RefreshUnread();
    }

    public void MarkRoomRead(Guid roomId)
    {
        var changed = false;
        foreach (var item in Model.Items.Where(row => row.RoomId == roomId && !row.IsRead))
        {
            item.IsRead = true;
            changed = true;
        }

        if (changed)
        {
            ItemsView.Refresh();
        }

        RefreshUnread();
        var me = App.CurrentUser?.Id;
        if (me is Guid id)
        {
            _ = F_Supabase.MarkNotifiesReadAsync(id, roomId, null);
        }
    }

    public void MarkTaskRead(Guid taskId)
    {
        var changed = false;
        foreach (var item in Model.Items.Where(row => row.TaskId == taskId && !row.IsRead))
        {
            item.IsRead = true;
            changed = true;
        }

        var task = Tasks?.Model.Tasks.FirstOrDefault(t => t.Id == taskId)
            ?? App.Task.Tasks.FirstOrDefault(t => t.Id == taskId);
        if (task is not null)
        {
            task.UnreadChatCount = 0;
        }

        if (changed)
        {
            ItemsView.Refresh();
        }

        RefreshUnread();
        var me = App.CurrentUser?.Id;
        if (me is Guid id)
        {
            _ = F_Supabase.MarkNotifiesReadAsync(id, null, taskId);
        }
    }

    private async Task MarkReadAsync(APEX_M_NotifyItem item, CancellationToken cancellationToken)
    {
        if (item.IsRead)
        {
            return;
        }

        try
        {
            await F_Supabase.PatchNotifyAsync(item.Id, new { is_read = true }, cancellationToken);
            item.IsRead = true;
            ItemsView.Refresh();
            RefreshUnread();
            await NotifyReceivedAsync(item, cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task NotifyReceivedAsync(APEX_M_NotifyItem item, CancellationToken cancellationToken)
    {
        if (item.CreateById is not Guid from
            || App.CurrentUser is not { } me
            || from == me.Id
            || string.Equals(item.Kind, "received", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        try
        {
            await F_Supabase.InsertNotifyAsync(new
            {
                id = Guid.NewGuid(),
                send_to_id = from,
                create_by_id = me.Id,
                kind = "received",
                title = (me.Name ?? me.Email) + " " + F_Lang.Get("L.Received"),
                body = item.Title,
                is_read = false,
                task_id = item.TaskId,
                room_id = item.RoomId
            }, cancellationToken);
        }
        catch
        {
        }
    }

    [RelayCommand]
    private void DismissBanner(APEX_M_NotifyItem? item)
    {
        if (item is null)
        {
            Model.Banner.Clear();
            return;
        }

        Model.Banner.Remove(item);
    }

    [RelayCommand]
    private Task ApproveBorrowAsync(APEX_M_NotifyItem? item, CancellationToken cancellationToken) =>
        DecideBorrowAsync(item, true, cancellationToken);

    [RelayCommand]
    private Task RejectBorrowAsync(APEX_M_NotifyItem? item, CancellationToken cancellationToken) =>
        DecideBorrowAsync(item, false, cancellationToken);

    private async Task DecideBorrowAsync(APEX_M_NotifyItem? item, bool approved, CancellationToken cancellationToken)
    {
        if (item?.BorrowId is not Guid borrowId)
        {
            return;
        }

        var me = App.CurrentUser;
        if (me is null)
        {
            return;
        }

        try
        {
            await F_Supabase.PatchBorrowAsync(borrowId, new
            {
                status = approved ? "approved" : "rejected",
                update_at = DateTimeOffset.Now
            }, cancellationToken);
            if (item.CreateById is Guid from && from != me.Id)
            {
                await F_Supabase.InsertNotifyAsync(new
                {
                    id = Guid.NewGuid(),
                    send_to_id = from,
                    create_by_id = me.Id,
                    kind = approved ? "borrow_yes" : "borrow_no",
                    title = approved ? F_Lang.Get("L.Approve") : F_Lang.Get("L.BorrowDenied"),
                    body = item.Body,
                    is_read = false,
                    borrow_id = borrowId,
                    task_id = item.TaskId
                }, cancellationToken);
            }

            item.Kind = approved ? "borrow_yes" : "borrow_no";
            await MarkReadAsync(item, cancellationToken);
            Model.Banner.Remove(item);
            if (Model.BorrowReview?.Id == item.Id)
            {
                Model.IsBorrowReviewOpen = false;
                Model.BorrowReview = null;
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private void ShowBanner(APEX_M_NotifyItem item)
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(() => ShowBanner(item));
            return;
        }

        if (item.IsBorrow)
        {
            Model.BorrowReview = item;
            Model.IsBorrowReviewOpen = true;
            return;
        }

        if (Model.Banner.Any(row => row.Id == item.Id))
        {
            return;
        }

        Model.Banner.Insert(0, item);
        while (Model.Banner.Count > 4)
        {
            Model.Banner.RemoveAt(Model.Banner.Count - 1);
        }

        ArmBanner(item);
    }

    private void ArmBanner(APEX_M_NotifyItem item)
    {
        var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(10) };
        timer.Tick += (_, _) =>
        {
            timer.Stop();
            if (!item.IsFocused)
            {
                Model.Banner.Remove(item);
            }
            else
            {
                ArmBanner(item);
            }
        };
        timer.Start();
    }

    [RelayCommand]
    private void CloseBorrowReview()
    {
        Model.IsBorrowReviewOpen = false;
    }

    private APEX_M_NotifyItem Map(APEX_NotifyDto dto)
    {
        var from = App.User.Users.FirstOrDefault(user => user.Id == dto.CreateById);
        return new APEX_M_NotifyItem
        {
            Id = dto.Id,
            CreatedAt = dto.CreatedAt,
            SendToId = dto.SendToId,
            CreateById = dto.CreateById,
            FromName = from?.Name ?? from?.Email,
            Kind = dto.Kind,
            Title = dto.Title,
            Body = dto.Body,
            IsRead = dto.IsRead,
            TaskId = dto.TaskId,
            RoomId = dto.RoomId,
            LineId = dto.LineId,
            BorrowId = dto.BorrowId,
            FontWeight = dto.IsRead ? System.Windows.FontWeights.Normal : System.Windows.FontWeights.Bold
        };
    }

    private void RefreshUnread()
    {
        Model.UnreadCount = Model.Items.Count(item => !item.IsRead);
        App.NotifyBadge = Model.UnreadCount;
        RefreshFilteredUnread();
    }

    private void RefreshFilteredUnread()
    {
        var count = ItemsView is not null
            ? ItemsView.Cast<APEX_M_NotifyItem>().Count(item => !item.IsRead)
            : Model.UnreadCount;
        UnreadSummaryText = $"{F_Lang.Get("L.Unread")}: {count}";
    }

    private void ApplyUiLanguage()
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(ApplyUiLanguage);
            return;
        }

        foreach (var tab in FilterTabs)
        {
            tab.Label = tab.Key switch
            {
                "All" => F_Lang.Get("L.All"),
                "Task" => F_Lang.Get("L.Task"),
                "TimeSheet" => F_Lang.Get("L.TimeSheet"),
                "Leave" => F_Lang.Get("L.Leave"),
                "Message" => F_Lang.Get("L.Message"),
                "Other" => F_Lang.Get("L.Other"),
                _ => tab.Key
            };
        }

        RefreshFilteredUnread();
    }

    private ListCollectionView CreateView(APEX_M_Notify model)
    {
        var view = new ListCollectionView(model.Items);
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_NotifyItem.IsRead), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_NotifyItem.CreatedAt), ListSortDirection.Descending));
        view.Filter = obj =>
        {
            if (obj is not APEX_M_NotifyItem item)
            {
                return false;
            }

            var key = SelectedFilterTabItem?.Key;
            if (string.IsNullOrEmpty(key) || string.Equals(key, "All", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            return string.Equals(item.SourceTab, key, StringComparison.OrdinalIgnoreCase);
        };
        return view;
    }

    partial void OnModelChanged(APEX_M_Notify? oldValue, APEX_M_Notify newValue)
    {
        HookModel(oldValue, newValue);
        ItemsView = CreateView(newValue);
        OnPropertyChanged(nameof(ItemsView));
        RefreshUnread();
    }

    partial void OnAppChanged(APEX_M? oldValue, APEX_M newValue) => HookApp(oldValue, newValue);

    private void HookModel(APEX_M_Notify? oldValue, APEX_M_Notify newValue)
    {
        _ = oldValue;
        _ = newValue;
    }

    private void HookApp(APEX_M? oldValue, APEX_M newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnAppChangedInner;
        }

        newValue.PropertyChanged += OnAppChangedInner;
    }

    private void OnAppChangedInner(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M.CurrentUser))
        {
            _loadedFor = null;
            _ = LoadAsync(CancellationToken.None);
        }
    }
}

public partial class NotifyFilterTabItem : ObservableObject
{
    public string Key { get; set; } = string.Empty;

    [ObservableProperty]
    private string label = string.Empty;
}
