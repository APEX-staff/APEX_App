using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Windows.Data;
using System.Windows.Media;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using APEXApp.Supabase.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class LeaveViewModel : ObservableObject
{
    private bool _loaded;

    [ObservableProperty]
    private APEX_M_Leave model = new();

    [ObservableProperty]
    private APEX_M app = new();

    public APEX_M_LeaveForm Form { get; } = new();

    public ListCollectionView ItemsView { get; private set; }

    public ObservableCollection<APEX_M_UserItem> People { get; } = [];

    public ObservableCollection<APEX_M_LeaveKind> Kinds { get; } = [];

    public ObservableCollection<APEX_M_LeaveKind> Parts { get; } = [];

    public ObservableCollection<APEX_M_LeaveDayCell> Days { get; } = [];

    public ObservableCollection<string> Weekdays { get; } = [];

    [ObservableProperty]
    private string calendarTitle = "";

    private DateTime _calendarMonth = new(DateTime.Today.Year, DateTime.Today.Month, 1);

    public bool CanCreate => App.CanInteract;

    public bool IsReview
    {
        get => !Model.IsMine;
        set => Model.IsMine = !value;
    }

    [ObservableProperty]
    private string mineLabel = "";

    [ObservableProperty]
    private string reviewLabel = "";

    [ObservableProperty]
    private APEX_M_LeaveItem? selected;

    [ObservableProperty]
    private string approverSearch = "";

    [ObservableProperty]
    private string ccSearch = "";

    public ListCollectionView ApproverView { get; }

    public ListCollectionView CcView { get; }

    public ObservableCollection<APEX_M_LeaveCcPick> CcPicks { get; } = [];

    public ListCollectionView CcPicksView { get; }

    public string SelectedCcSummary
    {
        get
        {
            var count = CcPicks.Count(p => p.IsPicked);
            return count > 0 ? $" ({count})" : "";
        }
    }

    public bool CanSendSelected => Selected?.CanSend == true;

    public bool ShowUser => !Model.IsMine;

    public bool ShowApprover => Model.IsMine;

    public bool ShowBalance => Model.IsMine;

    public bool ShowApprovedToggle => !Model.IsMine && F_Permission.CanShowApproved(App.Settings.SelectedRole);

    public bool ShowQuotaButton => !Model.IsMine && F_Permission.CanShowQuota(App.Settings.SelectedRole);

    public ListCollectionView QuotaView { get; private set; }

    [ObservableProperty]
    private string yearText = DateTime.Today.Year.ToString();

    private APEX_M_LeaveItem? _rejectItem;
    private readonly HashSet<Guid> _sendingApplicantMails = [];

    [ObservableProperty]
    private string formTitle = "";

    public LeaveViewModel()
    {
        ItemsView = CreateView(Model);
        QuotaView = CreateQuotaView(Model);
        ApproverView = CreatePeopleView(approve: true);
        CcView = CreatePeopleView(approve: false);
        CcPicksView = CreateCcPicksView();
        FillKinds();
        BuildCalendar();
        F_Lang.Changed += ApplyLabels;
        F_Presence.Changed += MarkAway;
    }

    public void Bind(APEX_M app, APEX_M_Leave model)
    {
        App = app;
        Model = model;
        ItemsView = CreateView(model);
        QuotaView = CreateQuotaView(model);
        OnPropertyChanged(nameof(ItemsView));
        OnPropertyChanged(nameof(QuotaView));
        app.PropertyChanged += (_, args) =>
        {
            if (args.PropertyName == nameof(APEX_M.CurrentUser) && app.CurrentUser is not null)
            {
                _ = ReloadAsync(CancellationToken.None);
            }

            if (args.PropertyName is nameof(APEX_M.CanInteract) or nameof(APEX_M.CurrentUser))
            {
                OnPropertyChanged(nameof(CanCreate));
                ApplyAll();
                ItemsView.Refresh();
            }
        };
        app.Settings.PropertyChanged += (_, args) =>
        {
            if (args.PropertyName == nameof(APEX_M_Settings.SelectedRole))
            {
                NotifyLeaveTools();
                ApproverView.Refresh();
                CcView.Refresh();
            }
        };
        if (app.CurrentUser is not null)
        {
            _ = ReloadAsync(CancellationToken.None);
        }
    }

    partial void OnModelChanged(APEX_M_Leave? oldValue, APEX_M_Leave newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnModelPropertyChanged;
        }

        newValue.PropertyChanged += OnModelPropertyChanged;
        ItemsView = CreateView(newValue);
        QuotaView = CreateQuotaView(newValue);
        OnPropertyChanged(nameof(ItemsView));
        OnPropertyChanged(nameof(QuotaView));
    }

    private void OnModelPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_Leave.IsMine))
        {
            OnPropertyChanged(nameof(IsReview));
            OnPropertyChanged(nameof(ShowUser));
            OnPropertyChanged(nameof(ShowApprover));
            OnPropertyChanged(nameof(ShowBalance));
            NotifyLeaveTools();
            ItemsView.Refresh();
        }

        if (e.PropertyName is nameof(APEX_M_Leave.SearchText) or nameof(APEX_M_Leave.ShowApproved))
        {
            ItemsView.Refresh();
        }
    }

    partial void OnYearTextChanged(string value)
    {
        if (int.TryParse(value, out var year) && year is >= 2000 and <= 2100 && Model.Year != year)
        {
            Model.Year = year;
            _ = ReloadAsync(CancellationToken.None);
        }
    }

    [RelayCommand]
    private Task LoadAsync(CancellationToken cancellationToken) => ReloadAsync(cancellationToken);

    [RelayCommand]
    private Task RefreshAsync(CancellationToken cancellationToken) => ReloadAsync(cancellationToken);

    [RelayCommand]
    private void ShiftMonth(string? step)
    {
        _calendarMonth = _calendarMonth.AddMonths(step == "prev" ? -1 : 1);
        BuildCalendar();
    }

    [RelayCommand]
    private void PickDay(APEX_M_LeaveDayCell? cell)
    {
        if (cell is null || !cell.InMonth)
        {
            return;
        }

        var existing = Form.Spans.FirstOrDefault(span => span.StartDate.Date == cell.Date.Date);
        if (existing is not null)
        {
            Form.Spans.Remove(existing);
        }
        else
        {
            Form.Spans.Add(NewSpan(cell.Date));
            var ordered = Form.Spans.OrderBy(span => span.StartDate).ToList();
            Form.Spans.Clear();
            foreach (var span in ordered)
            {
                Form.Spans.Add(span);
            }
        }

        SyncCalendar();
    }

    [RelayCommand]
    private void OpenNew()
    {
        if (!App.CanInteract)
        {
            return;
        }

        Form.Id = null;
        Form.Kind = "annual";
        Form.Reason = "";
        Form.Approver = null;
        Form.Cc = null;
        ApproverSearch = "";
        CcSearch = "";
        Form.Spans.Clear();
        Form.Spans.Add(NewSpan(DateTime.Today));
        FillPeople();
        foreach (var pick in CcPicks)
        {
            pick.IsPicked = false;
        }
        OnPropertyChanged(nameof(SelectedCcSummary));
        FillKinds();
        FormTitle = F_Lang.Get("L.NewLeave");
        _calendarMonth = new DateTime(DateTime.Today.Year, DateTime.Today.Month, 1);
        BuildCalendar();
        Model.IsFormOpen = true;
    }

    [RelayCommand]
    private void OpenEdit(APEX_M_LeaveItem? item)
    {
        if (item is null || !item.CanEdit)
        {
            return;
        }

        Form.Id = item.Id;
        Form.Kind = item.Kind;
        Form.Reason = item.Reason;
        FillPeople();
        Form.Approver = People.FirstOrDefault(user => user.Id == item.ApproverId);
        ApproverSearch = Form.Approver?.Name ?? "";
        CcSearch = "";
        var ccIds = item.GetCcIds().ToHashSet();
        foreach (var pick in CcPicks)
        {
            pick.IsPicked = ccIds.Contains(pick.User.Id);
        }
        Form.Cc = CcPicks.FirstOrDefault(p => p.IsPicked)?.User;
        OnPropertyChanged(nameof(SelectedCcSummary));
        Form.Spans.Clear();
        foreach (var span in item.Spans)
        {
            var start = span.StartAt.ToLocalTime().ToString("HH:mm");
            var end = span.EndAt.ToLocalTime().ToString("HH:mm");
            Form.Spans.Add(new APEX_M_LeaveSpan
            {
                Id = span.Id,
                StartDate = span.StartAt.LocalDateTime.Date,
                StartTime = start,
                EndTime = end,
                Part = InferPart(start, end),
                StartAt = span.StartAt,
                EndAt = span.EndAt
            });
        }

        if (Form.Spans.Count == 0)
        {
            Form.Spans.Add(NewSpan(DateTime.Today));
        }

        FormTitle = F_Lang.Get("L.EditLeave");
        FillKinds();
        var first = Form.Spans.FirstOrDefault()?.StartDate ?? DateTime.Today;
        _calendarMonth = new DateTime(first.Year, first.Month, 1);
        BuildCalendar();
        Model.IsFormOpen = true;
    }

    [RelayCommand]
    private void CloseForm() => Model.IsFormOpen = false;

    [RelayCommand]
    private void AddSpan() => Form.Spans.Add(NewSpan(DateTime.Today));

    [RelayCommand]
    private void RemoveSpan(APEX_M_LeaveSpan? span)
    {
        if (span is not null)
        {
            Form.Spans.Remove(span);
            SyncCalendar();
        }
    }

    [RelayCommand]
    private async Task SaveAsync(CancellationToken cancellationToken)
    {
        ApplyCc();
        if (!TryReadSpans(out var spans, out var error))
        {
            F_Toast.Push(App, error);
            return;
        }

        await StoreAsync(spans, "draft", cancellationToken);
    }

    [RelayCommand]
    private async Task SendFormAsync(CancellationToken cancellationToken)
    {
        ApplyCc();
        if (Form.Approver is null)
        {
            F_Toast.Push(App, F_Lang.Get("L.NeedApprover"));
            return;
        }

        if (string.IsNullOrWhiteSpace(Form.Reason))
        {
            F_Toast.Push(App, F_Lang.Get("L.NeedReason"));
            return;
        }

        if (!TryReadSpans(out var spans, out var error))
        {
            F_Toast.Push(App, error);
            return;
        }

        if (App.CurrentUser is { } me && Remaining(me.Id, spans.Select(span => span.Start.LocalDateTime.Date), true) is < 50)
        {
            F_Toast.Push(App, F_Lang.Get("L.TeamLow"));
            return;
        }

        await StoreAsync(spans, "pending", cancellationToken);
    }

    [RelayCommand]
    private Task SendAsync(APEX_M_LeaveItem? item, CancellationToken cancellationToken) =>
        SetStatusAsync(item, "pending", item?.CanSend == true, cancellationToken);

    [RelayCommand]
    private Task SendSelectedAsync(CancellationToken cancellationToken) =>
        SendAsync(Selected, cancellationToken);

    [RelayCommand]
    private Task ApproveAsync(APEX_M_LeaveItem? item, CancellationToken cancellationToken) =>
        SetStatusAsync(item, "approved", item?.CanDecide == true, cancellationToken);

    [RelayCommand]
    private void OpenReject(APEX_M_LeaveItem? item)
    {
        if (item is null || !item.CanDecide)
        {
            return;
        }

        _rejectItem = item;
        Model.RejectNote = "";
        Model.IsRejectOpen = true;
    }

    [RelayCommand]
    private void CloseReject() => Model.IsRejectOpen = false;

    [RelayCommand]
    private async Task ConfirmRejectAsync(CancellationToken cancellationToken)
    {
        if (_rejectItem is null || !_rejectItem.CanDecide)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(Model.RejectNote))
        {
            F_Toast.Push(App, F_Lang.Get("L.NeedReason"));
            return;
        }

        var item = _rejectItem;
        try
        {
            item.IsRowBusy = true;
            var note = Model.RejectNote.Trim();
            await F_Supabase.PatchLeaveAsync(item.Id, new
            {
                status = "rejected",
                reply = note,
                updated_at = DateTimeOffset.UtcNow
            }, cancellationToken);
            item.Status = "rejected";
            item.Reply = note;
            var title = F_Lang.Get("L.LeaveRejected");
            await NotifyAsync(item.UserId, title, note, cancellationToken);
            foreach (var ccId in item.GetCcIds())
            {
                await NotifyAsync(ccId, title, note, cancellationToken);
            }

            Model.IsRejectOpen = false;
            ApplyAll();
            ItemsView.Refresh();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            item.IsRowBusy = false;
        }
    }

    [RelayCommand]
    private Task WithdrawAsync(APEX_M_LeaveItem? item, CancellationToken cancellationToken) =>
        SetStatusAsync(item, "draft", item?.CanWithdraw == true, cancellationToken);

    [RelayCommand]
    private async Task DeleteAsync(APEX_M_LeaveItem? item, CancellationToken cancellationToken)
    {
        if (item is null || !item.CanDelete)
        {
            return;
        }

        try
        {
            item.IsRowBusy = true;
            await F_Supabase.DeleteLeaveAsync(item.Id, cancellationToken);
            Model.Items.Remove(item);
            RefreshBadge();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            item.IsRowBusy = false;
        }
    }

    public void Live(F_LiveHit hit)
    {
        if (!_loaded || hit.Table is not ("APEX_Leave" or "APEX_Leave_Span"))
        {
            return;
        }

        _ = ReloadAsync(CancellationToken.None);
    }

    private async Task ReloadAsync(CancellationToken cancellationToken)
    {
        if (App.CurrentUser is null)
        {
            return;
        }

        try
        {
            Model.IsBusy = true;
            var me = App.CurrentUser.Id;
            var filter = "or=(user_id.eq." + me + ",approver_id.eq." + me + ",cc_id.ilike.*" + me + "*)";
            var rows = await F_Supabase.GetLeavesAsync(filter, cancellationToken);
            var ids = string.Join(",", rows.Select(row => row.Id));
            var spans = rows.Count == 0
                ? []
                : await F_Supabase.GetLeaveSpansAsync(ids, cancellationToken);
            var byLeave = spans.GroupBy(span => span.LeaveId).ToDictionary(group => group.Key, group => group.ToList());
            Model.Items.Clear();
            foreach (var row in rows)
            {
                var item = Map(row);
                if (byLeave.TryGetValue(row.Id, out var parts))
                {
                    foreach (var part in parts)
                    {
                        item.Spans.Add(MapSpan(part));
                    }
                }

                if (InYear(item))
                {
                    Model.Items.Add(item);
                }
            }

            await LoadCoverageAsync(cancellationToken);
            ApplyAll();
            await CheckPendingApplicantMailsAsync(cancellationToken);
            _loaded = true;
            ItemsView.Refresh();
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

    private async Task StoreAsync(IReadOnlyList<(DateTimeOffset Start, DateTimeOffset End)> spans, string status, CancellationToken cancellationToken)
    {
        if (App.CurrentUser is null || !App.CanInteract)
        {
            return;
        }

        try
        {
            Model.IsBusy = true;
            var id = Form.Id ?? Guid.NewGuid();
            var pickedUsers = CcPicks.Where(p => p.IsPicked).Select(p => p.User).ToList();
            var pickedIds = pickedUsers.Select(u => u.Id).Distinct().ToList();
            string? ccIdsText = pickedIds.Count > 0 ? string.Join(",", pickedIds) : null;
            Form.Cc = pickedUsers.FirstOrDefault();
            var payload = new
            {
                id,
                user_id = App.CurrentUser.Id,
                approver_id = Form.Approver?.Id,
                cc_id = ccIdsText,
                kind = Form.Kind,
                reason = Form.Reason.Trim(),
                status,
                updated_at = DateTimeOffset.UtcNow
            };
            if (Form.Id is null)
            {
                await F_Supabase.InsertLeaveAsync(payload, cancellationToken);
            }
            else
            {
                await F_Supabase.PatchLeaveAsync(id, new
                {
                    approver_id = Form.Approver?.Id,
                    cc_id = ccIdsText,
                    kind = Form.Kind,
                    reason = Form.Reason.Trim(),
                    status,
                    reply = "",
                    updated_at = DateTimeOffset.UtcNow
                }, cancellationToken);
                await F_Supabase.DeleteLeaveSpansAsync(id, cancellationToken);
            }

            if (spans.Count > 0)
            {
                await F_Supabase.InsertLeaveSpansAsync(spans.Select(span => new
                {
                    id = Guid.NewGuid(),
                    leave_id = id,
                    start_at = span.Start,
                    end_at = span.End
                }).ToArray(), cancellationToken);
            }

            if (status == "pending")
            {
                var title = F_Lang.Get("L.LeavePending");
                var body = Form.Reason.Trim();
                if (Form.Approver is not null)
                {
                    await NotifyAsync(Form.Approver.Id, title, body, cancellationToken);
                }

                foreach (var user in pickedUsers)
                {
                    await NotifyAsync(user.Id, title, body, cancellationToken);
                }
            }

            Model.IsFormOpen = false;
            await ReloadAsync(cancellationToken);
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

    private async Task SetStatusAsync(APEX_M_LeaveItem? item, string status, bool allowed, CancellationToken cancellationToken)
    {
        if (item is null || !allowed || !App.CanInteract)
        {
            return;
        }

        try
        {
            var replyValue = status switch
            {
                "pending" => "",
                "approved" => "mail_approver",
                _ => item.Reply
            };

            await F_Supabase.PatchLeaveAsync(item.Id, new
            {
                status,
                reply = replyValue,
                updated_at = DateTimeOffset.UtcNow
            }, cancellationToken);
            item.Status = status;
            if (status == "pending")
            {
                item.Reply = "";
            }
            else if (status == "approved")
            {
                item.MailState = "mail_approver";
                SendApproverMail(item);
                if (item.UserId == App.CurrentUser?.Id)
                {
                    _sendingApplicantMails.Add(item.Id);
                    SendApplicantMail(item);
                    item.MailState = "mail_done";
                    _ = F_Supabase.PatchLeaveAsync(item.Id, new { reply = "mail_done" });
                }
            }

            if (status == "pending" && item.ApproverId is Guid approver)
            {
                await NotifyAsync(approver, F_Lang.Get("L.LeavePending"), item.Reason, cancellationToken);
                foreach (var ccId in item.GetCcIds())
                {
                    await NotifyAsync(ccId, F_Lang.Get("L.LeavePending"), item.Reason, cancellationToken);
                }
            }

            if (status is "approved" or "rejected")
            {
                var title = status == "approved" ? F_Lang.Get("L.LeaveApproved") : F_Lang.Get("L.LeaveRejected");
                await NotifyAsync(item.UserId, title, item.Reason, cancellationToken);
                foreach (var ccId in item.GetCcIds())
                {
                    await NotifyAsync(ccId, title, item.Reason, cancellationToken);
                }
            }

            ApplyAll();
            ItemsView.Refresh();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            item.IsRowBusy = false;
        }
    }

    private async Task NotifyAsync(Guid userId, string title, string body, CancellationToken cancellationToken)
    {
        if (App.CurrentUser is null || userId == App.CurrentUser.Id)
        {
            return;
        }

        await F_Supabase.InsertNotifyAsync(new
        {
            send_to_id = userId,
            create_by_id = App.CurrentUser.Id,
            kind = "leave",
            title,
            body,
            is_read = false
        }, cancellationToken);
    }

    private void ApplyAll()
    {
        foreach (var item in Model.Items)
        {
            Apply(item);
        }

        RefreshBadge();
        MarkAway();
        Model.BalanceText = BalanceText();
        if (Model.IsFormOpen)
        {
            FillKinds();
        }

        BuildQuotas();
        OnPropertyChanged(nameof(CanSendSelected));
    }

    [ObservableProperty]
    private string quotaSearch = "";

    partial void OnQuotaSearchChanged(string value) => QuotaView.Refresh();

    private void NotifyLeaveTools()
    {
        OnPropertyChanged(nameof(ShowApprovedToggle));
        OnPropertyChanged(nameof(ShowQuotaButton));
    }

    [RelayCommand]
    private void OpenBalance()
    {
        BuildQuotas();
        Model.IsBalanceOpen = true;
    }

    [RelayCommand]
    private void CloseBalance() => Model.IsBalanceOpen = false;

    partial void OnSelectedChanged(APEX_M_LeaveItem? value) => OnPropertyChanged(nameof(CanSendSelected));

    partial void OnApproverSearchChanged(string value) => ApproverView.Refresh();

    partial void OnCcSearchChanged(string value)
    {
        CcView.Refresh();
        CcPicksView.Refresh();
    }

    private void Apply(APEX_M_LeaveItem item)
    {
        var me = App.CurrentUser?.Id;
        var users = App.User.Users;
        item.User = users.FirstOrDefault(user => user.Id == item.UserId);
        item.Approver = users.FirstOrDefault(user => user.Id == item.ApproverId);
        item.CcUsers.Clear();
        var ccIds = item.GetCcIds();
        foreach (var ccId in ccIds)
        {
            var u = users.FirstOrDefault(user => user.Id == ccId);
            if (u is not null)
            {
                item.CcUsers.Add(u);
            }
        }
        item.Cc = item.CcUsers.FirstOrDefault();
        item.HasMultipleCc = item.CcUsers.Count > 1;
        item.CcExtraText = item.CcUsers.Count > 1 ? $"+{item.CcUsers.Count - 1}" : "";
        item.CcSummaryTip = string.Join(", ", item.CcUsers.Select(u => u.Name));
        item.KindLabel = KindLabel(item.Kind);
        item.StatusLabel = StatusLabel(item.Status);
        var ordered = item.Spans.OrderBy(span => span.StartAt).ToList();
        item.HasDetail = ordered.Count > 1;
        item.IsFrozen = item.Status is "pending" or "approved";
        item.WhenText = ordered.Count == 0
            ? "-"
            : string.Join("\n", ordered.Select(span => span.WhenText));
        item.HoursText = ordered.Count switch
        {
            0 => "-",
            1 => ordered[0].WhenText,
            _ => ordered[0].StartAt.ToLocalTime().ToString("dd/MM/yyyy")
                + " - "
                + ordered[^1].StartAt.ToLocalTime().ToString("dd/MM/yyyy")
        };
        var days = item.Spans.Select(span => span.StartAt.LocalDateTime.Date).ToHashSet();
        var names = Model.Items
            .Where(other => other.Id != item.Id && other.Status is "approved" or "pending")
            .Where(other => other.Spans.Any(span => days.Contains(span.StartAt.LocalDateTime.Date)))
            .Select(other => other.User?.Name)
            .Where(name => !string.IsNullOrWhiteSpace(name))
            .Distinct()
            .ToList();
        item.ApproverText = item.Approver is null ? "" : F_Lang.Get("L.To") + " " + item.Approver.Name;
        item.OverlapText = names.Count == 0 ? "" : F_Lang.Get("L.AlsoAway") + " " + string.Join(", ", names);
        var mine = me is Guid id && item.UserId == id;
        var reviewer = me is Guid approver && item.ApproverId == approver;
        var editable = item.Status is "draft" or "rejected";
        item.CanEdit = App.CanInteract && mine && editable;
        item.CanDelete = App.CanInteract && mine && item.Status == "draft";
        var remain = Remaining(item.UserId, item.Spans.Select(span => span.StartAt.LocalDateTime.Date), true);
        item.TeamValue = remain ?? 0;
        item.TeamPercent = remain is double shown ? shown.ToString("0") + "%" : "-";
        item.TeamBrush = LevelBrush(item.TeamValue);
        item.CanSend = item.CanEdit
            && item.ApproverId is not null
            && item.Spans.Count > 0
            && !string.IsNullOrWhiteSpace(item.Reason)
            && remain is not < 50;
        item.CanWithdraw = App.CanInteract && mine && item.Status == "pending";
        item.CanDecide = App.CanInteract && reviewer && item.Status == "pending";
        item.Group = item.Status switch
        {
            "pending" => APEX_M_LeaveGroup.Pending,
            "approved" => APEX_M_LeaveGroup.Approved,
            "rejected" => APEX_M_LeaveGroup.Rejected,
            _ => APEX_M_LeaveGroup.Draft
        };
        item.StatusBrush = item.Group.Order switch
        {
            1 => Freeze(0xD9, 0x77, 0x06),
            2 => Freeze(0xDC, 0x26, 0x26),
            3 => Freeze(0x15, 0x80, 0x3D),
            _ => Freeze(0x64, 0x74, 0x8B)
        };
    }

    private static SolidColorBrush Freeze(byte red, byte green, byte blue)
    {
        var brush = new SolidColorBrush(Color.FromRgb(red, green, blue));
        brush.Freeze();
        return brush;
    }

    private void ApplyLabels()
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(ApplyLabels);
            return;
        }

        FillKinds();
        BuildCalendar();
        ApplyAll();
    }

    private void FillKinds()
    {
        var selected = Form.Kind;
        var includeAnnual = AnnualLeft() > 0 || (Form.Id is not null && selected == "annual");
        Kinds.Clear();
        foreach (var code in new[] { "annual", "sick", "unpaid", "public", "personal", "parental", "compassionate" })
        {
            if (code == "annual" && !includeAnnual)
            {
                continue;
            }

            Kinds.Add(new APEX_M_LeaveKind { Code = code, Label = KindLabel(code) });
        }

        if (string.IsNullOrWhiteSpace(selected) || !Kinds.Any(kind => kind.Code == selected))
        {
            Form.Kind = Kinds.FirstOrDefault()?.Code ?? "sick";
        }
        else
        {
            Form.Kind = selected;
        }
        Parts.Clear();
        Parts.Add(new APEX_M_LeaveKind { Code = "full", Label = F_Lang.Get("L.FullDay") });
        Parts.Add(new APEX_M_LeaveKind { Code = "morning", Label = F_Lang.Get("L.Morning") });
        Parts.Add(new APEX_M_LeaveKind { Code = "afternoon", Label = F_Lang.Get("L.Afternoon") });
        Parts.Add(new APEX_M_LeaveKind { Code = "custom", Label = F_Lang.Get("L.Custom") });
        APEX_M_LeaveGroup.Draft.Label = F_Lang.Get("L.NotSent");
        APEX_M_LeaveGroup.Pending.Label = F_Lang.Get("L.NotApproved");
        APEX_M_LeaveGroup.Rejected.Label = F_Lang.Get("L.Rejected");
        APEX_M_LeaveGroup.Approved.Label = F_Lang.Get("L.ApprovedLeave");
        MineLabel = F_Lang.Get("L.MyLeave");
        ReviewLabel = F_Lang.Get("L.ToReview");
        Weekdays.Clear();
        foreach (var name in F_Lang.Code switch
        {
            "vi" => new[] { "T2", "T3", "T4", "T5", "T6", "T7", "CN" },
            "ja" => new[] { "月", "火", "水", "木", "金", "土", "日" },
            _ => new[] { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" }
        })
        {
            Weekdays.Add(name);
        }
    }

    private void RefreshBadge()
    {
        var me = App.CurrentUser?.Id;
        App.LeaveBadge = Model.Items.Count(item => item.Status == "pending" && item.ApproverId == me);
    }

    private void MarkAway()
    {
        ApplyAway(App.User.Users);
        ApplyAway(App.Task.Users);
    }

    private void ApplyAway(IEnumerable<APEX_M_UserItem> users)
    {
        var now = DateTimeOffset.Now;
        foreach (var user in users)
        {
            if (user.IsDeleted || string.Equals(user.Layout, "delete", StringComparison.OrdinalIgnoreCase))
            {
                user.Status = APEX_M_UserStatus.Delete;
                continue;
            }

            var away = Model.IsAway(user.Id, now);
            var busy = user.Status == APEX_M_UserStatus.Busy;
            user.Status = F_Presence.Resolve(user.Id, away, busy, user.Layout);
        }
    }

    private void ApplyCc()
    {
        Form.Cc = CcPicks.FirstOrDefault(p => p.IsPicked)?.User;
    }

    private void FillPeople()
    {
        People.Clear();
        CcPicks.Clear();
        var me = App.CurrentUser?.Id;
        foreach (var user in App.User.Users.Where(user => !user.IsDeleted && user.Id != me)
                     .OrderBy(user => user.Name))
        {
            People.Add(user);
            if (F_Permission.Any(user.Roles.Append(user.UserRole), F_Permission.CanCcLeave))
            {
                var pick = new APEX_M_LeaveCcPick { User = user };
                pick.PropertyChanged += (_, args) =>
                {
                    if (args.PropertyName == nameof(APEX_M_LeaveCcPick.IsPicked))
                    {
                        OnPropertyChanged(nameof(SelectedCcSummary));
                    }
                };
                CcPicks.Add(pick);
            }
        }

        ApproverView.Refresh();
        CcView.Refresh();
        CcPicksView.Refresh();
        OnPropertyChanged(nameof(SelectedCcSummary));
    }

    private ListCollectionView CreateCcPicksView()
    {
        var view = new ListCollectionView(CcPicks)
        {
            Filter = value =>
            {
                if (value is not APEX_M_LeaveCcPick pick)
                {
                    return false;
                }

                var text = CcSearch?.Trim();
                if (string.IsNullOrWhiteSpace(text))
                {
                    return true;
                }

                return pick.User?.Name?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false;
            }
        };
        view.SortDescriptions.Add(new SortDescription("User.Name", ListSortDirection.Ascending));
        return view;
    }

    private ListCollectionView CreatePeopleView(bool approve)
    {
        var view = new ListCollectionView(People)
        {
            Filter = value => value is APEX_M_UserItem user
                && F_Permission.Any(user.Roles.Append(user.UserRole), approve ? F_Permission.CanApproveLeave : F_Permission.CanCcLeave)
        };
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_UserItem.Name), ListSortDirection.Ascending));
        return view;
    }

    private ListCollectionView CreateQuotaView(APEX_M_Leave model)
    {
        var view = new ListCollectionView(model.Quotas)
        {
            Filter = value =>
            {
                if (value is not APEX_M_LeaveQuota row)
                {
                    return false;
                }

                var text = QuotaSearch?.Trim();
                return string.IsNullOrWhiteSpace(text)
                    || row.Name.Contains(text, StringComparison.OrdinalIgnoreCase)
                    || row.Team.Contains(text, StringComparison.OrdinalIgnoreCase);
            }
        };
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_LeaveQuota.Team)));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_LeaveQuota.Team), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_LeaveQuota.Name), ListSortDirection.Ascending));
        return view;
    }

    private void BuildQuotas()
    {
        Model.Quotas.Clear();
        foreach (var user in App.User.Users.Where(item => !item.IsDeleted))
        {
            var used = Model.Coverage
                .Where(cover => cover.UserId == user.Id && cover.Status == "approved" && cover.Kind == "annual")
                .Sum(CoverWeight);
            var left = Math.Max(0, 15 - used);
            Model.Quotas.Add(new APEX_M_LeaveQuota
            {
                User = user,
                Team = string.IsNullOrWhiteSpace(user.Team) ? "-" : user.Team,
                Name = user.Name ?? "",
                Left = left,
                Value = left / 15d * 100d,
                Brush = LevelBrush(left / 15d * 100d),
                LeftText = left.ToString("0.#")
            });
        }

        QuotaView.Refresh();
    }

    private static double CoverWeight(APEX_M_LeaveCover cover)
    {
        var hours = Math.Max(0, (cover.End - cover.Start).TotalHours);
        if (hours >= 7)
        {
            return 1;
        }

        return hours >= 3 ? 0.5 : Math.Min(1, hours / 8d);
    }

    private bool Filter(object value)
    {
        if (value is not APEX_M_LeaveItem item || App.CurrentUser is not { } me)
        {
            return false;
        }

        if (item.Status == "draft" && item.UserId != me.Id)
        {
            return false;
        }

        if (!Model.IsMine && !Model.ShowApproved && item.Status == "approved")
        {
            return false;
        }

        var isReviewer = item.ApproverId == me.Id;
        var isCc = item.IsCc(me.Id);
        if (!(Model.IsMine ? item.UserId == me.Id : (isReviewer || isCc)))
        {
            return false;
        }

        var text = Model.SearchText?.Trim();
        if (string.IsNullOrWhiteSpace(text))
        {
            return true;
        }

        return (item.Reason?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false)
            || (item.KindLabel?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false)
            || (item.User?.Name?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false)
            || (item.Approver?.Name?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false)
            || (item.Cc?.Name?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false)
            || item.CcUsers.Any(user => user.Name?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false)
            || (item.Reply?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false);
    }

    private ListCollectionView CreateView(APEX_M_Leave model)
    {
        var view = new ListCollectionView(model.Items)
        {
            Filter = Filter,
            CustomSort = new LeaveItemSort()
        };
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_LeaveItem.Group)));
        return view;
    }

    private bool InYear(APEX_M_LeaveItem item) =>
        item.Spans.Any(span => span.StartAt.LocalDateTime.Year == Model.Year)
        || (item.Spans.Count == 0 && item.CreatedAt.Year == Model.Year);

    private async Task LoadCoverageAsync(CancellationToken cancellationToken)
    {
        Model.Coverage.Clear();
        var rows = await F_Supabase.GetLeavesAsync("status=in.(pending,approved)", cancellationToken);
        if (rows.Count == 0)
        {
            return;
        }

        var ids = string.Join(",", rows.Select(row => row.Id));
        var spans = await F_Supabase.GetLeaveSpansAsync(ids, cancellationToken);
        var status = rows.ToDictionary(row => row.Id, row => row.Status ?? "");
        var kind = rows.ToDictionary(row => row.Id, row => row.Kind ?? "");
        var owner = rows.ToDictionary(row => row.Id, row => row.UserId);
        foreach (var span in spans.Where(span => span.StartAt.LocalDateTime.Year == Model.Year))
        {
            if (!owner.TryGetValue(span.LeaveId, out var userId))
            {
                continue;
            }

            Model.Coverage.Add(new APEX_M_LeaveCover
            {
                UserId = userId,
                Day = span.StartAt.LocalDateTime.Date,
                Status = status.GetValueOrDefault(span.LeaveId) ?? "",
                Kind = kind.GetValueOrDefault(span.LeaveId) ?? "",
                Start = span.StartAt,
                End = span.EndAt
            });
        }
    }

    private double? Remaining(Guid userId, IEnumerable<DateTime> days, bool includeSelf)
    {
        var dates = days.Distinct().ToList();
        if (dates.Count == 0)
        {
            return null;
        }

        var team = TeamOf(userId);
        if (string.IsNullOrWhiteSpace(team))
        {
            return null;
        }

        var members = App.User.Users
            .Where(user => !user.IsDeleted && string.Equals(user.Team, team, StringComparison.OrdinalIgnoreCase))
            .Select(user => user.Id)
            .ToHashSet();
        if (members.Count == 0)
        {
            return null;
        }

        double worst = 100;
        foreach (var day in dates)
        {
            var away = Model.Coverage
                .Where(cover => cover.Day == day && (cover.Status is "pending" or "approved") && members.Contains(cover.UserId))
                .Select(cover => cover.UserId)
                .ToHashSet();
            if (includeSelf)
            {
                away.Add(userId);
            }

            worst = Math.Min(worst, 100d * (members.Count - away.Count) / members.Count);
        }

        return worst;
    }

    private static Brush LevelBrush(double value)
    {
        var key = value switch
        {
            >= 75 => "StatusCompleteForeground",
            >= 50 => "StatusRecheckForeground",
            >= 25 => "StatusCheckForeground",
            _ => "StatusHoldForeground"
        };
        return System.Windows.Application.Current?.TryFindResource(key) as Brush ?? Brushes.Gray;
    }

    private string? TeamOf(Guid id) =>
        App.User.Users.FirstOrDefault(user => user.Id == id)?.Team
        ?? App.Task.Users.FirstOrDefault(user => user.Id == id)?.Team;

    private double AnnualLeft()
    {
        var me = App.CurrentUser?.Id;
        var used = Model.Items
            .Where(item => item.UserId == me && item.Kind == "annual" && item.Status == "approved")
            .SelectMany(item => item.Spans.Where(span => span.StartAt.LocalDateTime.Year == Model.Year))
            .Sum(DayWeight);
        return Math.Max(0, 15 - used);
    }

    private string BalanceText()
    {
        var me = App.CurrentUser?.Id;
        var used = Model.Items
            .Where(item => item.UserId == me && item.Kind == "annual" && item.Status == "approved")
            .SelectMany(item => item.Spans.Where(span => span.StartAt.LocalDateTime.Year == Model.Year))
            .Sum(DayWeight);
        var left = AnnualLeft();
        var ratio = left / 15d * 100d;
        Model.BalanceWidth = 200d * left / 15d;
        Model.BalanceBrush = LevelBrush(ratio);
        return string.Format(F_Lang.Get("L.LeaveBalance"), left.ToString("0.#"), used.ToString("0.#"));
    }

    private static double DayWeight(APEX_M_LeaveSpan span)
    {
        var hours = Math.Max(0, (span.EndAt - span.StartAt).TotalHours);
        if (hours >= 7)
        {
            return 1;
        }

        return hours >= 3 ? 0.5 : Math.Min(1, hours / 8d);
    }

    private static APEX_M_LeaveItem Map(APEX_LeaveDto row) => new()
    {
        Id = row.Id,
        UserId = row.UserId,
        ApproverId = row.ApproverId,
        CcId = row.CcId,
        Kind = row.Kind ?? "annual",
        Reason = row.Reason ?? "",
        Status = row.Status ?? "draft",
        Reply = row.Status == "rejected" ? (row.Reply ?? "") : "",
        MailState = row.Reply ?? "",
        CreatedAt = row.CreatedAt
    };

    private static string? ResolveEmail(APEX_M_UserItem? user)
    {
        if (user is null)
        {
            return null;
        }

        var email = user.Email?.Trim();
        if (string.IsNullOrWhiteSpace(email))
        {
            return null;
        }

        return email.Contains('@') ? email : email + F_AppSetting.EmailDomain;
    }

    private static string? FormatCcEmails(IEnumerable<APEX_M_UserItem> ccUsers)
    {
        var emails = ccUsers
            .Select(u => ResolveEmail(u))
            .Where(e => !string.IsNullOrWhiteSpace(e))
            .Distinct()
            .ToList();

        return emails.Count > 0 ? string.Join("; ", emails) : null;
    }

    private void SendApproverMail(APEX_M_LeaveItem item)
    {
        var toEmail = ResolveEmail(item.User);
        var ccEmail = FormatCcEmails(item.CcUsers);
        var applicantName = item.User?.Name ?? "Nhân viên";
        var approverName = item.Approver?.Name ?? App.CurrentUser?.Name ?? "Người duyệt";
        F_Mail.SendLeaveApproved(toEmail, ccEmail, applicantName, approverName, item.KindLabel, item.WhenText, item.HoursText, item.Reason);
    }

    private void SendApplicantMail(APEX_M_LeaveItem item)
    {
        var toEmail = ResolveEmail(item.Approver);
        var ccEmail = FormatCcEmails(item.CcUsers);
        var applicantName = item.User?.Name ?? App.CurrentUser?.Name ?? "Nhân viên";
        var approverName = item.Approver?.Name ?? "Người duyệt";
        F_Mail.SendLeaveRequest(toEmail, ccEmail, applicantName, approverName, item.KindLabel, item.WhenText, item.HoursText, item.Reason);
    }

    private async Task CheckPendingApplicantMailsAsync(CancellationToken cancellationToken)
    {
        if (App.CurrentUser is null)
        {
            return;
        }

        var me = App.CurrentUser.Id;
        var myPending = Model.Items
            .Where(item => item.UserId == me
                && item.Status == "approved"
                && item.MailState == "mail_approver")
            .ToList();

        foreach (var item in myPending)
        {
            if (!_sendingApplicantMails.Add(item.Id))
            {
                continue;
            }

            SendApplicantMail(item);
            item.MailState = "mail_done";
            try
            {
                await F_Supabase.PatchLeaveAsync(item.Id, new
                {
                    reply = "mail_done",
                    updated_at = DateTimeOffset.UtcNow
                }, cancellationToken);
            }
            catch
            {
            }
        }
    }

    private static APEX_M_LeaveSpan MapSpan(APEX_LeaveSpanDto row) => new()
    {
        Id = row.Id,
        StartAt = row.StartAt,
        EndAt = row.EndAt,
        StartDate = row.StartAt.LocalDateTime.Date,
        StartTime = row.StartAt.ToLocalTime().ToString("HH:mm"),
        EndTime = row.EndAt.ToLocalTime().ToString("HH:mm")
    };

    private static APEX_M_LeaveSpan NewSpan(DateTime day)
    {
        var start = new DateTimeOffset(day.Date.AddHours(8).AddMinutes(30), DateTimeOffset.Now.Offset);
        var end = new DateTimeOffset(day.Date.AddHours(17).AddMinutes(30), DateTimeOffset.Now.Offset);
        return new APEX_M_LeaveSpan
        {
            StartDate = day.Date,
            Part = "full",
            StartTime = "08:30",
            EndTime = "17:30",
            StartAt = start,
            EndAt = end
        };
    }

    private void BuildCalendar()
    {
        CalendarTitle = _calendarMonth.ToString("MMMM yyyy");
        Days.Clear();
        var first = _calendarMonth;
        var offset = ((int)first.DayOfWeek + 6) % 7;
        var start = first.AddDays(-offset);
        for (var index = 0; index < 42; index++)
        {
            var date = start.AddDays(index);
            Days.Add(new APEX_M_LeaveDayCell
            {
                Date = date,
                Text = date.Day.ToString(),
                InMonth = date.Month == first.Month,
                IsToday = date.Date == DateTime.Today
            });
        }

        SyncCalendar();
    }

    private void SyncCalendar()
    {
        var picked = Form.Spans.Select(span => span.StartDate.Date).ToHashSet();
        foreach (var cell in Days)
        {
            cell.IsSelected = cell.InMonth && picked.Contains(cell.Date.Date);
        }
    }

    private static string InferPart(string start, string end) => (start, end) switch
    {
        ("08:30", "17:30") => "full",
        ("08:30", "12:30") => "morning",
        ("13:30", "17:30") => "afternoon",
        _ => "custom"
    };

    private sealed class LeaveItemSort : System.Collections.IComparer
    {
        public int Compare(object? x, object? y)
        {
            if (x is not APEX_M_LeaveItem left || y is not APEX_M_LeaveItem right)
            {
                return 0;
            }

            var group = left.Group.Order.CompareTo(right.Group.Order);
            if (group != 0)
            {
                return group;
            }

            var time = left.CreatedAt.CompareTo(right.CreatedAt);
            return time != 0
                ? time
                : string.Compare(left.Reason, right.Reason, StringComparison.CurrentCultureIgnoreCase);
        }
    }

    private bool TryReadSpans(out List<(DateTimeOffset Start, DateTimeOffset End)> spans, out string error)
    {
        spans = [];
        foreach (var span in Form.Spans)
        {
            if (!TimeSpan.TryParse(span.StartTime, out var startClock) || !TimeSpan.TryParse(span.EndTime, out var endClock))
            {
                error = F_Lang.Get("L.BadTime");
                return false;
            }

            var start = new DateTimeOffset(span.StartDate.Date + startClock, DateTimeOffset.Now.Offset);
            var end = new DateTimeOffset(span.StartDate.Date + endClock, DateTimeOffset.Now.Offset);
            if (end <= start)
            {
                error = F_Lang.Get("L.BadTime");
                return false;
            }

            spans.Add((start, end));
        }

        if (spans.Count == 0)
        {
            error = F_Lang.Get("L.NeedSpan");
            return false;
        }

        error = "";
        return true;
    }

    private static string KindLabel(string kind) => kind switch
    {
        "sick" => F_Lang.Get("L.Sick"),
        "unpaid" => F_Lang.Get("L.Unpaid"),
        "public" => F_Lang.Get("L.PublicHoliday"),
        "personal" => F_Lang.Get("L.Personal"),
        "parental" => F_Lang.Get("L.Parental"),
        "compassionate" => F_Lang.Get("L.Compassionate"),
        _ => F_Lang.Get("L.Annual")
    };

    private static string StatusLabel(string status) => status switch
    {
        "pending" => F_Lang.Get("L.Pending"),
        "approved" => F_Lang.Get("L.Approved"),
        "rejected" => F_Lang.Get("L.Rejected"),
        _ => F_Lang.Get("L.Draft")
    };
}
