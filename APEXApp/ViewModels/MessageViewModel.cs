using System.Collections.ObjectModel;
using System.Collections.Specialized;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Data;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using APEXApp.Supabase.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class MessageViewModel : ObservableObject
{
    private int _userTick;
    private bool _pendingLoad;
    private readonly Dictionary<Guid, APEX_M_MessageThread> _taskRooms = [];
    private readonly Dictionary<Guid, Guid> _taskRoomMap = [];
    private readonly MediaPlayer _player = new();

    [ObservableProperty]
    private APEX_M_Message model = new();

    [ObservableProperty]
    private APEX_M app = new();

    public ListCollectionView ThreadsView { get; private set; }

    public ICollectionView? ChatLinesView { get; private set; }

    public ICollectionView? PinnedLinesView { get; private set; }

    public bool HasPinnedLines =>
        Model.Selected?.Lines.Any(static line => line.IsPinned) == true;

    public ICollectionView? TaskLinesView { get; private set; }

    public bool HasTaskPins =>
        _taskRooms.Values.Any(room => room.Lines.Any(static line => line.IsPinned));

    public MessageViewModel()
    {
        ThreadsView = CreateThreadsView(Model);
        HookModel(null, Model);
        HookApp(null, App);
    }

    public void Bind(APEX_M app, APEX_M_Message model)
    {
        App = app;
        Model = model;
        _ = LoadAsync(CancellationToken.None);
    }

    private Guid? _loadedFor;

    [RelayCommand]
    private async Task LoadAsync(CancellationToken cancellationToken)
    {
        if (Model.Threads.Count > 0 && _loadedFor == App.CurrentUser?.Id)
        {
            return;
        }

        if (Model.IsBusy)
        {
            _pendingLoad = true;
            return;
        }

        Model.IsBusy = true;
        try
        {
            var keepRoom = Model.Selected?.Id ?? Guid.Empty;
            var keepPeer = Model.Selected?.PeerId;
            var users = await ResolveUsersAsync(cancellationToken);
            var me = App.CurrentUser;
            var others = users.Where(u => !u.IsDeleted && (me is null || u.Id != me.Id)).ToList();
            IReadOnlyList<APEX_MessageMemberDto> myMembers = [];
            IReadOnlyList<APEX_MessageRoomDto> rooms = [];
            IReadOnlyList<APEX_MessageMemberDto> roomMembers = [];
            if (me is not null)
            {
                try
                {
                    myMembers = await F_Supabase.GetMessageMembersForUserAsync(me.Id, cancellationToken);
                    var roomIds = myMembers.Select(m => m.RoomId).Distinct().ToList();
                    rooms = await F_Supabase.GetMessageRoomsAsync(roomIds, cancellationToken);
                    roomMembers = await F_Supabase.GetMessageMembersForRoomsAsync(roomIds, cancellationToken);
                }
                catch (Exception ex)
                {
                    F_Toast.Push(App, ex.Message);
                }
            }

            users = await ResolveUsersAsync(cancellationToken);
            others = users.Where(u => !u.IsDeleted && (me is null || u.Id != me.Id)).ToList();
            var membersByRoom = roomMembers.GroupBy(m => m.RoomId).ToDictionary(g => g.Key, g => g.ToList());
            var mineByRoom = myMembers.GroupBy(m => m.RoomId).ToDictionary(g => g.Key, g => g.First());

            _taskRoomMap.Clear();
            foreach (var r in rooms)
            {
                if (r.TaskId is Guid tid)
                {
                    _taskRoomMap[r.Id] = tid;
                }
            }

            Model.Threads.Clear();

            foreach (var peer in others)
            {
                var room = rooms.FirstOrDefault(r =>
                    r.TaskId is null
                    && !string.Equals(r.Kind, "task", StringComparison.OrdinalIgnoreCase)
                    && string.Equals(r.Kind, "direct", StringComparison.OrdinalIgnoreCase)
                    && membersByRoom.TryGetValue(r.Id, out var mem)
                    && mem.Any(x => x.UserId == peer.Id)
                    && (me is null || mem.Any(x => x.UserId == me.Id)));
                var mine = room is not null ? mineByRoom.GetValueOrDefault(room.Id) : null;
                Model.Threads.Add(NewThread(peer, room, mine));
            }

            foreach (var room in rooms.Where(r =>
                r.TaskId is null
                && string.Equals(r.Kind, "group", StringComparison.OrdinalIgnoreCase)))
            {
                mineByRoom.TryGetValue(room.Id, out var mine);
                membersByRoom.TryGetValue(room.Id, out var mems);
                Model.Threads.Add(NewGroup(room, mine, mems ?? [], users));
            }

            Model.ListHint = others.Count == 0
                ? "No users yet. Wait for User tab to load, or pick an account in Settings."
                : "";

            APEX_M_MessageThread? selected = null;
            if (keepRoom != Guid.Empty)
            {
                selected = Model.Threads.FirstOrDefault(t => t.Id == keepRoom);
            }

            selected ??= keepPeer is Guid peerId
                ? Model.Threads.FirstOrDefault(t => t.PeerId == peerId)
                : Model.Threads.FirstOrDefault();
            Model.Selected = selected;
            ThreadsView.Refresh();
            _loadedFor = me?.Id;
            if (selected is not null && selected.Id != Guid.Empty)
            {
                await OpenRoomAsync(selected, cancellationToken);
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
            Model.ListHint = ex.Message;
        }
        finally
        {
            Model.IsBusy = false;
            if (_pendingLoad)
            {
                _pendingLoad = false;
                await LoadAsync(cancellationToken);
            }
        }
    }

    private async Task<List<APEX_M_UserItem>> ResolveUsersAsync(CancellationToken cancellationToken)
    {
        var local = App.User.Users.Where(u => !u.IsDeleted).ToList();
        if (local.Count > 0)
        {
            return local;
        }

        var rows = await F_Supabase.GetUsersAsync(cancellationToken);
        var white = App.BackgroundsWhiteText;
        return rows
            .Where(dto => !string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase))
            .Select(dto =>
            {
                var index = dto.Id.GetHashCode();
                return new APEX_M_UserItem
                {
                    Id = dto.Id,
                    Name = dto.Name ?? dto.FullName ?? dto.Email,
                    Email = dto.Email?.Trim(),
                    Layout = dto.Layout,
                    Image = dto.Image,
                    HasImage = F_Image.HasContent(dto.Image),
                    Initials = F_NameKey.FromName(dto.Name ?? dto.FullName),
                    AvatarBackground = F_Color.PickWhite(white, index),
                    AvatarForeground = System.Windows.Media.Brushes.White
                };
            })
            .ToList();
    }

    [RelayCommand]
    private Task SyncAsync() => LoadAsync(CancellationToken.None);

    [RelayCommand]
    private async Task AttachAsync(CancellationToken cancellationToken)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Multiselect = true, Title = "Send files" };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        foreach (var path in dialog.FileNames)
        {
            QueueDraft(path);
        }
    }

    [RelayCommand]
    private void RemoveDraft(APEX_M_ChatAttachment? file)
    {
        if (file is not null)
        {
            Model.DraftFiles.Remove(file);
            SendCommand.NotifyCanExecuteChanged();
        }
    }

    private void QueueDraft(string path)
    {
        if (!File.Exists(path))
        {
            return;
        }

        var files = _queueTarget ?? Model.DraftFiles;
        files.Add(new APEX_M_ChatAttachment
        {
            FileName = Path.GetFileName(path),
            Data = path,
            Mime = F_File.Mime(path)
        });
        SendCommand.NotifyCanExecuteChanged();
        SendTaskCommand.NotifyCanExecuteChanged();
    }

    private ObservableCollection<APEX_M_ChatAttachment>? _queueTarget;

    [RelayCommand]
    private async Task DropFilesAsync(object? paths, CancellationToken cancellationToken)
    {
        if (paths is IEnumerable<string> list)
        {
            foreach (var path in list)
            {
                QueueDraft(path);
            }
        }
    }

    [RelayCommand]
    private async Task PasteAsync(CancellationToken cancellationToken)
    {
        if (Clipboard.ContainsImage())
        {
            var image = Clipboard.GetImage();
            if (image is null)
            {
                return;
            }

            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(image));
            var path = Path.Combine(Path.GetTempPath(), "apex-paste-" + Guid.NewGuid().ToString("N") + ".png");
            await using (var stream = File.Create(path))
            {
                encoder.Save(stream);
            }

            QueueDraft(path);
            return;
        }

        if (Clipboard.ContainsFileDropList())
        {
            foreach (var path in Clipboard.GetFileDropList().Cast<string>())
            {
                QueueDraft(path);
            }

            return;
        }

        if (Clipboard.ContainsText())
        {
            Model.Draft = (Model.Draft + " " + Clipboard.GetText()).Trim();
        }
    }

    [RelayCommand]
    private async Task PullInboxAsync(CancellationToken cancellationToken)
    {
        try
        {
            await MergeRoomsAsync(cancellationToken);
            var thread = Model.Selected;
            if (thread is null || thread.Id == Guid.Empty)
            {
                return;
            }

            var before = thread.Lines.Select(l => l.Id).ToHashSet();
            var lines = await F_Supabase.GetMessageLinesAsync(thread.Id, cancellationToken);
            var files = await F_Supabase.GetMessageFilesAsync(thread.Id, cancellationToken);
            FillLines(thread, lines, files);
            FillFiles(thread, files);
            var added = thread.Lines.Where(l => !before.Contains(l.Id) && !l.IsMine).ToList();
            var call = added.LastOrDefault(l => l.Kind == "call" && l.Text.StartsWith("http", StringComparison.OrdinalIgnoreCase));
            if (call is not null && !Model.IsCallOpen)
            {
                Model.IncomingCallUrl = string.IsNullOrWhiteSpace(call.FileUrl) ? call.Text : call.FileUrl;
                Model.IncomingCallTitle = "Call · " + thread.Title;
                Model.IsIncomingCall = true;
            }
        }
        catch
        {
        }
    }

    [RelayCommand]
    private async Task VoiceAsync(CancellationToken cancellationToken)
    {
        if (!Model.IsRecording)
        {
            if (F_Voice.Start())
            {
                Model.IsRecording = true;
                F_Toast.Push(App, "Recording… tap mic to send");
                return;
            }

            F_Toast.Push(App, "Microphone unavailable");
            return;
        }

        Model.IsRecording = false;
        var wav = F_Voice.StopToWav();
        if (wav is null)
        {
            F_Toast.Push(App, "Could not save recording");
            return;
        }

        await PostFileAsync(wav, voice: true, cancellationToken);
    }

    [RelayCommand]
    private async Task CallAsync(CancellationToken cancellationToken)
    {
        var thread = Model.Selected;
        var me = App.CurrentUser;
        if (thread is null || me is null)
        {
            return;
        }

        try
        {
            var roomId = await EnsureRoomAsync(thread, cancellationToken);
            var url = "https://meet.jit.si/APEX" + roomId.ToString("N") + "#config.prejoinPageEnabled=false";
            await PostLineAsync("call", url, cancellationToken);
            StartInAppCall(url);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private void JoinCall()
    {
        StartInAppCall(Model.IncomingCallUrl);
        Model.IsIncomingCall = false;
    }

    [RelayCommand]
    private void DismissCall() => Model.IsIncomingCall = false;

    [RelayCommand]
    private void HangupCall()
    {
        Model.IsCallOpen = false;
        Model.CallSource = null;
    }

    [RelayCommand]
    private Task ConfirmDraftAsync(CancellationToken cancellationToken)
    {
        if (Model.IsTagOpen && Model.TagHits.Count > 0)
        {
            PickTag(Model.TagHits[0]);
            return Task.CompletedTask;
        }

        return SendAsync(cancellationToken);
    }

    [RelayCommand]
    private void OpenForwardFile(APEX_M_ChatFile? file)
    {
        if (file is null)
        {
            return;
        }

        var line = Model.Selected?.Lines.FirstOrDefault(item => item.Id == file.LineId)
            ?? new APEX_M_ChatLine
            {
                FileUrl = file.PublicUrl,
                FileName = file.FileName,
                Kind = file.FileKind
            };
        OpenForward(line);
    }

    [RelayCommand]
    private async Task DownloadFileAsync(APEX_M_ChatFile? file)
    {
        if (file is null)
        {
            return;
        }

        await F_File.SaveWithDialogAsync(file.FileName, file.PublicUrl);
    }

    [RelayCommand]
    private void OpenForward(APEX_M_ChatLine? line)
    {
        if (line is null)
        {
            return;
        }

        Model.ForwardForTask = IsTaskLine(line);
        if (Model.ForwardLine?.Id == line.Id && Model.ForwardPicks.Count > 0)
        {
            Model.IsForwardOpen = true;
            return;
        }

        Model.ForwardLine = line;
        Model.ForwardPicks.Clear();
        foreach (var thread in Model.Threads
            .Where(t => t != Model.Selected)
            .OrderBy(t => t.SectionOrder)
            .ThenBy(t => t.Title, StringComparer.OrdinalIgnoreCase))
        {
            Model.ForwardPicks.Add(new APEX_M_ForwardPick { Thread = thread });
        }

        ApplyForwardFilter();
        Model.IsForwardOpen = true;
    }

    private void ApplyForwardFilter()
    {
        var view = CollectionViewSource.GetDefaultView(Model.ForwardPicks);
        view.Filter = item => item is APEX_M_ForwardPick pick
            && (string.IsNullOrWhiteSpace(Model.ForwardSearch)
                || (pick.Thread.Title?.Contains(Model.ForwardSearch, StringComparison.OrdinalIgnoreCase) ?? false));
        view.Refresh();
    }

    private void ApplyGroupFilter()
    {
        var view = CollectionViewSource.GetDefaultView(Model.GroupPicks);
        view.Filter = item => item is APEX_M_GroupPick pick
            && (string.IsNullOrWhiteSpace(Model.GroupSearch)
                || ContainsUser(pick.User, Model.GroupSearch));
        view.Refresh();
    }

    private static bool ContainsUser(APEX_M_UserItem user, string query) =>
        (user.Name?.Contains(query, StringComparison.OrdinalIgnoreCase) ?? false)
        || (user.Email?.Contains(query, StringComparison.OrdinalIgnoreCase) ?? false);

    [RelayCommand]
    private void CloseForward() => Model.IsForwardOpen = false;

    [RelayCommand]
    private async Task ConfirmForwardAsync(CancellationToken cancellationToken)
    {
        var line = Model.ForwardLine;
        var targets = Model.ForwardPicks.Where(p => p.IsPicked).Select(p => p.Thread).ToList();
        if (line is null || targets.Count == 0)
        {
            F_Toast.Push(App, "Pick a conversation");
            return;
        }

        var keep = Model.Selected;
        foreach (var target in targets)
        {
            Model.Selected = target;
            if (line.Kind is "text" or "link" or "call")
            {
                await PostLineAsync(line.Kind, line.Text, cancellationToken);
            }
            else
            {
                await ForwardFileAsync(target, line, cancellationToken);
            }
        }

        Model.Selected = keep;
        Model.IsForwardOpen = false;
        Model.ForwardLine = null;
        Model.ForwardPicks.Clear();
        var note = Model.ForwardNote.Trim();
        Model.ForwardNote = "";
        if (note.Length > 0 && keep is not null)
        {
            var restore = Model.Selected;
            foreach (var target in targets)
            {
                Model.Selected = target;
                await PostLineAsync("text", note, cancellationToken);
            }

            Model.Selected = restore;
        }

        F_Toast.Push(App, "Forwarded");
    }

    private async Task ForwardFileAsync(
        APEX_M_MessageThread thread,
        APEX_M_ChatLine line,
        CancellationToken cancellationToken)
    {
        var me = App.CurrentUser;
        if (me is null)
        {
            return;
        }

        var roomId = await EnsureRoomAsync(thread, cancellationToken);
        var kind = line.Kind;
        var body = line.FileName ?? line.Text;
        var row = await F_Supabase.InsertMessageLineAsync(
            new { room_id = roomId, user_id = me.Id, kind, body },
            cancellationToken);
        var url = line.FileUrl ?? line.Image;
        APEX_MessageFileDto? file = null;
        if (!string.IsNullOrWhiteSpace(url))
        {
            file = new APEX_MessageFileDto
            {
                Id = Guid.NewGuid(),
                LineId = row.Id,
                RoomId = roomId,
                FileName = line.FileName ?? body,
                PublicUrl = url,
                FileKind = kind is "image" or "video" or "audio" or "voice" ? (kind == "voice" ? "audio" : kind) : "file"
            };
            await F_Supabase.InsertMessageFileRowAsync(
                new
                {
                    line_id = file.LineId,
                    room_id = file.RoomId,
                    file_name = file.FileName,
                    public_url = file.PublicUrl,
                    file_kind = file.FileKind
                },
                cancellationToken);
        }

        await TouchRoomAsync(roomId, F_Message.Preview(kind, body, line.FileName), cancellationToken);
        PushLine(thread, row, file, me.Id);
    }

    private void StartInAppCall(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return;
        }

        try
        {
            Model.CallSource = new Uri(url, UriKind.Absolute);
            Model.IsCallOpen = true;
        }
        catch
        {
            OpenUrl(url);
        }
    }

    [RelayCommand]
    private async Task OpenGroupAsync(CancellationToken cancellationToken)
    {
        if (Model.GroupEditId is null && Model.GroupPicks.Count > 0)
        {
            Model.IsGroupOpen = true;
            return;
        }

        await FillGroupPicksAsync(null, cancellationToken);
        Model.GroupTitle = "Group chat";
        Model.GroupDialogTitle = "New group";
        Model.GroupEditId = null;
        Model.GroupForTask = false;
        Model.IsGroupOpen = true;
    }

    [RelayCommand]
    private async Task OpenEditGroupAsync(CancellationToken cancellationToken)
    {
        var thread = Model.Selected;
        if (thread is null || !thread.IsGroup)
        {
            return;
        }

        await FillGroupPicksAsync(thread, cancellationToken);
        Model.GroupTitle = thread.Title;
        Model.GroupDialogTitle = "Edit group";
        Model.GroupEditId = thread.Id;
        Model.GroupForTask = false;
        Model.IsGroupOpen = true;
    }

    private async Task FillGroupPicksAsync(APEX_M_MessageThread? edit, CancellationToken cancellationToken, string? team = null)
    {
        var people = await ResolveUsersAsync(cancellationToken);
        var me = App.CurrentUser?.Id;
        var inGroup = edit?.People.ToDictionary(p => p.User.Id, p => p) ?? [];
        var sameTeam = team?.Trim();
        Model.GroupPicks.Clear();
        foreach (var user in people.Where(u =>
            !u.IsDeleted
            && u.Id != me
            && (sameTeam is null || string.Equals(u.Team, sameTeam, StringComparison.OrdinalIgnoreCase))))
        {
            inGroup.TryGetValue(user.Id, out var person);
            Model.GroupPicks.Add(new APEX_M_GroupPick
            {
                User = user,
                IsPicked = person is not null,
                IsMember = person is not null,
                IsAdmin = person?.IsAdmin ?? false
            });
        }

        ApplyGroupFilter();
    }

    [RelayCommand]
    private void CloseGroup() => Model.IsGroupOpen = false;

    [RelayCommand]
    private async Task CreateGroupAsync(CancellationToken cancellationToken)
    {
        var me = App.CurrentUser;
        var picked = Model.GroupPicks.Where(p => p.IsPicked).ToList();
        if (me is null || picked.Count == 0)
        {
            F_Toast.Push(App, "Pick at least one member");
            return;
        }

        try
        {
            var title = string.IsNullOrWhiteSpace(Model.GroupTitle) ? "Group chat" : Model.GroupTitle.Trim();
            if (Model.GroupEditId is Guid editId)
            {
                await SaveGroupEditAsync(editId, title, picked, cancellationToken);
                return;
            }

            var room = await F_Supabase.InsertMessageRoomAsync(
                new { kind = "group", title, create_by_id = me.Id },
                cancellationToken);
            var members = new List<object> { new { room_id = room.Id, user_id = me.Id, is_admin = true } };
            members.AddRange(picked.Select(p => (object)new
            {
                room_id = room.Id,
                user_id = p.User.Id,
                is_admin = p.IsAdmin
            }));
            await F_Supabase.InsertMessageMemberAsync(members.ToArray(), cancellationToken);
            await TouchRoomAsync(room.Id, "Group created", cancellationToken);
            Model.IsGroupOpen = false;
            Model.GroupPicks.Clear();
            var thread = NewGroup(
                room,
                new APEX_MessageMemberDto { RoomId = room.Id, UserId = me.Id, IsAdmin = true },
                picked.Select(p => new APEX_MessageMemberDto
                {
                    RoomId = room.Id,
                    UserId = p.User.Id,
                    IsAdmin = p.IsAdmin
                }).ToList(),
                picked.Select(p => p.User).Concat([me]).ToList());
            Model.Threads.Insert(0, thread);
            Model.Selected = thread;
            ThreadsView.Refresh();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task SaveGroupEditAsync(
        Guid roomId,
        string title,
        List<APEX_M_GroupPick> picked,
        CancellationToken cancellationToken)
    {
        var thread = Model.Threads.FirstOrDefault(t => t.Id == roomId)
            ?? TaskRoom(roomId)
            ?? Model.Selected;
        if (thread is null)
        {
            return;
        }

        await F_Supabase.PatchMessageRoomAsync(roomId, new { title }, cancellationToken);
        thread.Title = title;
        var keep = picked.Select(p => p.User.Id).ToHashSet();
        foreach (var person in thread.People.Where(p => p.User.Id != App.CurrentUser?.Id && !keep.Contains(p.User.Id)).ToList())
        {
            await F_Supabase.DeleteMessageMemberAsync(roomId, person.User.Id, cancellationToken);
            thread.People.Remove(person);
        }

        foreach (var pick in picked)
        {
            var existing = thread.People.FirstOrDefault(p => p.User.Id == pick.User.Id);
            if (existing is null)
            {
                await F_Supabase.InsertMessageMemberAsync(
                    new { room_id = roomId, user_id = pick.User.Id, is_admin = pick.IsAdmin },
                    cancellationToken);
                thread.People.Add(new APEX_M_MessagePerson { User = pick.User, IsAdmin = pick.IsAdmin });
            }
            else if (existing.IsAdmin != pick.IsAdmin)
            {
                await F_Supabase.PatchMessageMemberAsync(
                    roomId,
                    pick.User.Id,
                    new { is_admin = pick.IsAdmin },
                    cancellationToken);
                existing.IsAdmin = pick.IsAdmin;
            }
        }

        thread.MemberSummary = thread.People.Count + " members";
        await TouchRoomAsync(roomId, "Group updated", cancellationToken);
        Model.IsGroupOpen = false;
    }

    private void OpenUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return;
        }

        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private void ToggleInfo() => Model.IsInfoOpen = !Model.IsInfoOpen;

    [RelayCommand]
    private void JumpToLine(APEX_M_ChatLine? line)
    {
        if (line is null)
        {
            return;
        }

        Model.FocusLine = null;
        Model.FocusLine = line;
    }

    [RelayCommand]
    private void JumpToReply(APEX_M_ChatLine? line)
    {
        if (line?.ReplyToId is not Guid id)
        {
            return;
        }

        var target = RoomOf(line)?.Lines.FirstOrDefault(item => item.Id == id);
        JumpToLine(target);
    }

    public void JumpToTag(string name)
    {
        var target = Model.Selected?.Lines.LastOrDefault(item =>
            item.Sender?.Name?.Contains(name, StringComparison.OrdinalIgnoreCase) == true);
        JumpToLine(target);
    }

    [RelayCommand]
    private void ToggleFiles() => Model.FilesExpanded = !Model.FilesExpanded;

    [RelayCommand]
    private void Reply(APEX_M_ChatLine? line)
    {
        if (line is null)
        {
            return;
        }

        var tag = "@" + (line.Sender?.Name ?? "user") + " ";
        var taskRoom = RoomOf(line);
        if (taskRoom is not null && _taskRooms.ContainsValue(taskRoom))
        {
            taskRoom.ComposeReply = line;
            if (!taskRoom.ComposeText.Contains(tag, StringComparison.OrdinalIgnoreCase))
            {
                taskRoom.ComposeText = tag + taskRoom.ComposeText;
            }

            return;
        }

        Model.ReplyTo = line;
        if (!Model.Draft.Contains(tag, StringComparison.OrdinalIgnoreCase))
        {
            Model.Draft = tag + Model.Draft;
        }

        Model.FocusDraft = false;
        Model.FocusDraft = true;
    }

    [RelayCommand]
    private void ClearReply() => Model.ReplyTo = null;

    [RelayCommand]
    private void PickTag(APEX_M_UserItem? user)
    {
        if (user is null)
        {
            return;
        }

        var draft = Model.Draft ?? "";
        var at = draft.LastIndexOf('@');
        var prefix = at < 0 ? draft : draft[..at];
        Model.Draft = prefix + "@" + user.Name + " ";
        Model.IsTagOpen = false;
    }

    [RelayCommand]
    private void StartEdit(APEX_M_ChatLine? line)
    {
        if (line is null || !line.IsMine)
        {
            return;
        }

        line.EditText = line.Text;
        line.IsEditing = true;
    }

    [RelayCommand]
    private async Task SaveEditAsync(APEX_M_ChatLine? line, CancellationToken cancellationToken)
    {
        if (line is null || !line.IsMine)
        {
            return;
        }

        try
        {
            await F_Supabase.PatchMessageLineAsync(
                line.Id,
                new { body = line.EditText, edited_at = DateTimeOffset.UtcNow },
                cancellationToken);
            line.Text = line.EditText;
            line.IsEditing = false;
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task TogglePinMessageAsync(APEX_M_ChatLine? line, CancellationToken cancellationToken)
    {
        if (line is null)
        {
            return;
        }

        try
        {
            var next = !line.IsPinned;
            await F_Supabase.PatchMessageLineAsync(line.Id, new { is_pinned = next }, cancellationToken);
            line.IsPinned = next;
            RefreshPins();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private void DeleteLine(APEX_M_ChatLine? line)
    {
        if (line is null || !line.IsMine)
        {
            return;
        }

        Model.DeleteForTask = IsTaskLine(line);
        Model.PendingDelete = line;
    }

    [RelayCommand]
    private void CancelDelete() => Model.PendingDelete = null;

    [RelayCommand]
    private async Task ConfirmDeleteAsync(CancellationToken cancellationToken)
    {
        var line = Model.PendingDelete;
        Model.PendingDelete = null;
        await RemoveLineAsync(line, cancellationToken);
    }

    private async Task RemoveLineAsync(APEX_M_ChatLine? line, CancellationToken cancellationToken)
    {
        var thread = RoomOf(line);
        if (line is null || thread is null || !line.IsMine)
        {
            return;
        }

        try
        {
            await F_Supabase.DeleteMessageFilesForLineAsync(line.Id, cancellationToken);
            await F_Supabase.DeleteMessageLineAsync(line.Id, cancellationToken);
            thread.Lines.Remove(line);
            F_Message.Cluster(thread.Lines);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task DownloadLineAsync(APEX_M_ChatLine? line)
    {
        if (line is null)
        {
            return;
        }

        await F_File.SaveWithDialogAsync(line.FileName, line.FileUrl ?? line.Image);
    }

    [RelayCommand]
    private void StartRename()
    {
        if (Model.Selected?.IsGroup == true)
        {
            Model.GroupTitle = Model.Selected.Title;
            Model.Selected.IsRenaming = true;
        }
    }

    [RelayCommand]
    private async Task CommitRenameAsync(CancellationToken cancellationToken)
    {
        var thread = Model.Selected;
        if (thread is null || !thread.IsGroup)
        {
            return;
        }

        var title = string.IsNullOrWhiteSpace(Model.GroupTitle) ? thread.Title : Model.GroupTitle.Trim();
        try
        {
            await F_Supabase.PatchMessageRoomAsync(thread.Id, new { title }, cancellationToken);
            thread.Title = title;
            thread.IsRenaming = false;
            if (thread.AvatarUser is not null)
            {
                thread.AvatarUser.Name = title;
                thread.AvatarUser.Initials = thread.KeyLabel;
            }

            ThreadsView.Refresh();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task OpenAddMemberAsync(CancellationToken cancellationToken)
    {
        var thread = Model.Selected;
        if (thread is null || !thread.IsGroup)
        {
            return;
        }

        await FillGroupPicksAsync(thread, cancellationToken);
        Model.GroupTitle = thread.Title;
        Model.GroupDialogTitle = "Add members";
        Model.GroupEditId = thread.Id;
        Model.IsGroupOpen = true;
    }

    [RelayCommand]
    private async Task ChangeGroupIconAsync(CancellationToken cancellationToken)
    {
        var thread = Model.Selected;
        if (thread is null || !thread.IsGroup)
        {
            return;
        }

        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = "Group icon",
            Filter = "Image|*.png;*.jpg;*.jpeg;*.webp;*.gif"
        };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        try
        {
            var bytes = await File.ReadAllBytesAsync(dialog.FileName, cancellationToken);
            var key = await F_Supabase.PutBytesAsync(
                F_Supabase.MessageBucket,
                "group/" + thread.Id.ToString("N") + Path.GetExtension(dialog.FileName).ToLowerInvariant(),
                bytes,
                F_File.Mime(dialog.FileName),
                cancellationToken);
            await F_Supabase.PatchMessageRoomAsync(thread.Id, new { image = key }, cancellationToken);
            thread.Image = key;
            if (thread.AvatarUser is not null)
            {
                thread.AvatarUser.Image = key;
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private void RefreshTags()
    {
        var draft = Model.Draft ?? "";
        var at = draft.LastIndexOf('@');
        if (at < 0 || Model.Selected is null)
        {
            Model.IsTagOpen = false;
            return;
        }

        if (at > 0 && !char.IsWhiteSpace(draft[at - 1]))
        {
            Model.IsTagOpen = false;
            return;
        }

        var query = draft[(at + 1)..];
        if (query.Contains(' '))
        {
            Model.IsTagOpen = false;
            return;
        }

        Model.TagHits.Clear();
        foreach (var person in Model.Selected.People.Select(p => p.User)
                     .Where(u => string.IsNullOrWhiteSpace(query)
                                 || (u.Name?.Contains(query, StringComparison.OrdinalIgnoreCase) ?? false)))
        {
            Model.TagHits.Add(person);
        }

        if (Model.Selected.PeerId is Guid peer
            && App.User.Users.FirstOrDefault(u => u.Id == peer) is { } dm
            && (string.IsNullOrWhiteSpace(query) || (dm.Name?.Contains(query, StringComparison.OrdinalIgnoreCase) ?? false)))
        {
            if (Model.TagHits.All(u => u.Id != dm.Id))
            {
                Model.TagHits.Add(dm);
            }
        }

        Model.IsTagOpen = Model.TagHits.Count > 0;
    }

    [RelayCommand]
    private void ToggleChatSearch() => Model.IsChatSearchOpen = !Model.IsChatSearchOpen;

    [RelayCommand]
    private void CloseImageViewer()
    {
        Model.IsImageViewerOpen = false;
        Model.IsTaskViewerOpen = false;
        Model.TaskViewerTab = string.Empty;
        _taskViewer = false;
        Model.ViewerImage = null;
        Model.ViewerMedia = null;
        Model.ViewerWeb = null;
        Model.ViewerBusy = false;
        Model.ViewerAlbum = [];
        Model.ViewerHasMany = false;
        Model.ViewerLabel = "";
    }

    [RelayCommand]
    private void PrevImage() => StepImage(-1);

    [RelayCommand]
    private void NextImage() => StepImage(1);

    private void StepImage(int delta)
    {
        if ((!Model.IsImageViewerOpen && !Model.IsTaskViewerOpen) || Model.ViewerAlbum.Count == 0)
        {
            return;
        }

        var count = Model.ViewerAlbum.Count;
        Model.ViewerIndex = (Model.ViewerIndex + delta + count) % count;
        ShowViewerAt(Model.ViewerIndex);
    }

    private void OpenAlbum(IReadOnlyList<string> urls, string? current)
    {
        var album = urls
            .Where(url => !string.IsNullOrWhiteSpace(url))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (album.Count == 0 && !string.IsNullOrWhiteSpace(current))
        {
            album.Add(current);
        }

        if (album.Count == 0)
        {
            return;
        }

        var index = album.FindIndex(url => string.Equals(url, current, StringComparison.OrdinalIgnoreCase));
        Model.ViewerAlbum = album;
        _ = ShowViewerAtAsync(index < 0 ? 0 : index);
    }

    private int _viewerGen;

    private async Task ShowViewerAtAsync(int index)
    {
        if (index < 0 || index >= Model.ViewerAlbum.Count)
        {
            return;
        }

        var url = Model.ViewerAlbum[index];
        var gen = ++_viewerGen;
        Model.ViewerIndex = index;
        Model.ViewerKind = F_File.ViewKind(url);
        Model.ViewerHasMany = Model.ViewerAlbum.Count > 1;
        Model.ViewerLabel = (index + 1) + " / " + Model.ViewerAlbum.Count;
        Model.IsTaskViewerOpen = _taskViewer;
        Model.IsImageViewerOpen = !_taskViewer;
        Model.ViewerBusy = F_Cache.Peek(url) is null;
        Model.ViewerImage = Model.ViewerKind == "image" ? (F_Cache.Peek(url) ?? url) : null;
        Model.ViewerMedia = null;
        Model.ViewerWeb = null;

        var view = await F_File.PrepareViewAsync(url);
        if (gen != _viewerGen)
        {
            return;
        }

        Model.ViewerKind = view.Kind;
        Model.ViewerImage = view.Image;
        Model.ViewerMedia = view.Media;
        Model.ViewerWeb = view.Web;
        Model.ViewerBusy = false;
        if (view.Kind == "file")
        {
            if (_taskViewer)
            {
                Model.IsTaskViewerOpen = false;
                Model.TaskViewerTab = string.Empty;
            }
            else
            {
                Model.IsImageViewerOpen = false;
            }

            F_File.OpenExternal(null, view.Local ?? url);
        }
    }

    private void ShowViewerAt(int index) => _ = ShowViewerAtAsync(index);

    private bool _taskViewer;

    private bool IsTaskLine(APEX_M_ChatLine? line) =>
        line is not null && _taskRooms.Values.Any(room => room.Lines.Contains(line));

    private List<string> ThreadMedia(string? group = null, APEX_M_MessageThread? thread = null)
    {
        thread ??= Model.Selected;
        if (thread is null)
        {
            return [];
        }

        var target = NormalizeMediaGroup(group);
        var fromLines = thread.Lines
            .Select(line => (Url: line.Image ?? line.FileUrl, Group: MediaGroup(line.Kind, line.Image ?? line.FileUrl, line.FileName)))
            .Where(item => F_File.CanView(item.Url) && (target is null || item.Group == target))
            .Select(item => item.Url);
        var fromFiles = thread.Files
            .Select(file => (Url: file.PublicUrl, Group: MediaGroup(file.FileKind, file.PublicUrl, file.FileName)))
            .Where(item => F_File.CanView(item.Url, null) && (target is null || item.Group == target))
            .Select(item => item.Url);
        return fromLines.Concat(fromFiles)
            .Where(url => !string.IsNullOrWhiteSpace(url))
            .Select(url => url!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static string? NormalizeMediaGroup(string? kind)
    {
        if (string.IsNullOrWhiteSpace(kind))
        {
            return null;
        }

        return kind.ToLowerInvariant() switch
        {
            "voice" => "audio",
            "image" or "video" or "audio" => kind.ToLowerInvariant(),
            _ => "file"
        };
    }

    private static string MediaGroup(string? kind, string? url, string? fileName)
    {
        var named = NormalizeMediaGroup(kind);
        if (named is "image" or "video" or "audio")
        {
            return named;
        }

        var view = F_File.ViewKind(url, fileName);
        return view is "image" or "video" or "audio" ? view : "file";
    }

    [RelayCommand]
    private void OpenLine(APEX_M_ChatLine? line)
    {
        if (line is null)
        {
            return;
        }

        if (line.Kind is "image" or "video" or "file" or "audio")
        {
            var mediaUrl = line.Image ?? line.FileUrl;
            if (F_File.CanView(mediaUrl, line.FileName))
            {
                var taskRoom = IsTaskLine(line)
                    ? _taskRooms.Values.First(room => room.Lines.Contains(line))
                    : null;
                _taskViewer = taskRoom is not null;
                Model.TaskViewerTab = _taskViewer ? (App?.NavKey ?? "Task") : string.Empty;
                OpenAlbum(ThreadMedia(MediaGroup(line.Kind, mediaUrl, line.FileName), taskRoom), mediaUrl);
                return;
            }

            _ = OpenCachedAsync(line.FileName, mediaUrl);
            return;
        }

        if (line.Kind is "call"
            || (line.Kind is "text" or "link"
                && (line.Text?.StartsWith("http", StringComparison.OrdinalIgnoreCase) ?? false)))
        {
            StartInAppCall(string.IsNullOrWhiteSpace(line.FileUrl) ? line.Text : line.FileUrl);
            return;
        }

        if (line.Kind is "voice" or "audio" && !string.IsNullOrWhiteSpace(line.FileUrl))
        {
            try
            {
                _player.Open(new Uri(line.FileUrl, UriKind.Absolute));
                _player.Play();
            }
            catch (Exception ex)
            {
                F_Toast.Push(App, ex.Message);
            }

            return;
        }

        var url = line.FileUrl ?? (line.Kind == "link" ? line.Text : null);
        F_File.OpenExternal(line.FileName, url);
    }

    [RelayCommand]
    private void OpenThumb(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return;
        }

        if (F_File.CanView(url, null))
        {
            _taskViewer = false;
            Model.TaskViewerTab = string.Empty;
            OpenAlbum(ThreadMedia(MediaGroup(null, url, null)), url);
            return;
        }

        _ = OpenCachedAsync(null, url);
    }

    private static async Task OpenCachedAsync(string? fileName, string? url)
    {
        var local = await F_Cache.GetAsync(url, fileName);
        F_File.OpenExternal(fileName, local ?? url);
    }

    [RelayCommand]
    private void OpenKind(string? kind)
    {
        var thread = Model.Selected;
        if (thread is null || string.IsNullOrWhiteSpace(kind))
        {
            return;
        }

        var files = thread.Files.Where(f => string.Equals(f.FileKind, kind, StringComparison.OrdinalIgnoreCase)).ToList();
        if (kind is "voice")
        {
            var line = thread.Lines.LastOrDefault(l => l.Kind == "voice");
            OpenLine(line);
            return;
        }

        if (kind is "link")
        {
            var line = thread.Lines.LastOrDefault(l => l.Kind == "link" || l.Text.StartsWith("http", StringComparison.OrdinalIgnoreCase));
            if (line is not null)
            {
                F_File.OpenExternal(null, line.FileUrl ?? line.Text);
            }

            return;
        }

        var first = files.FirstOrDefault();
        if (first is null)
        {
            return;
        }

        if (kind is "image" or "video" or "file" or "audio")
        {
            _taskViewer = false;
            Model.TaskViewerTab = string.Empty;
            OpenAlbum(ThreadMedia(kind), first.PublicUrl);
            return;
        }

        _ = OpenCachedAsync(first.FileName, first.PublicUrl);
    }

    [RelayCommand]
    private async Task TogglePinAsync(APEX_M_MessageThread? thread, CancellationToken cancellationToken)
    {
        if (thread is null || App.CurrentUser is null)
        {
            return;
        }

        try
        {
            var next = !thread.Pinned;
            var roomId = thread.Id;
            if (roomId == Guid.Empty)
            {
                roomId = await EnsureRoomAsync(thread, cancellationToken);
            }

            var members = await F_Supabase.GetMessageMembersForRoomsAsync([roomId], cancellationToken);
            if (members.All(m => m.UserId != App.CurrentUser.Id))
            {
                await F_Supabase.InsertMessageMemberAsync(
                    new { room_id = roomId, user_id = App.CurrentUser.Id, is_admin = true, pinned = next },
                    cancellationToken);
            }
            else
            {
                await F_Supabase.PatchMessageMemberAsync(
                    roomId,
                    App.CurrentUser.Id,
                    new { pinned = next },
                    cancellationToken);
            }

            thread.Pinned = next;
            thread.PinnedAt = next ? DateTimeOffset.UtcNow : null;
            if (next)
            {
                await CapPinsAsync(thread, cancellationToken);
            }

            ThreadsView.Refresh();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task CapPinsAsync(APEX_M_MessageThread keep, CancellationToken cancellationToken)
    {
        var extra = Model.Threads
            .Where(item => item.Pinned && item != keep)
            .OrderBy(item => item.PinnedAt ?? DateTimeOffset.MinValue)
            .ToList();
        while (extra.Count >= 10)
        {
            var old = extra[0];
            extra.RemoveAt(0);
            old.Pinned = false;
            old.PinnedAt = null;
            if (old.Id == Guid.Empty || App.CurrentUser is null)
            {
                continue;
            }

            try
            {
                await F_Supabase.PatchMessageMemberAsync(
                    old.Id,
                    App.CurrentUser.Id,
                    new { pinned = false },
                    cancellationToken);
            }
            catch
            {
            }
        }
    }

    private bool CanSend() =>
        App.CurrentUser is not null
        && Model.Selected is not null
        && (!string.IsNullOrWhiteSpace(Model.Draft) || Model.DraftFiles.Count > 0);

    [RelayCommand(CanExecute = nameof(CanSend))]
    private async Task SendAsync(CancellationToken cancellationToken)
    {
        if (!CanSend())
        {
            return;
        }

        var text = Model.Draft.Trim();
        var files = Model.DraftFiles.ToList();
        var reply = Model.ReplyTo;
        Model.Draft = string.Empty;
        Model.DraftFiles.Clear();
        Model.ReplyTo = null;
        Model.IsTagOpen = false;
        if (text.Length > 0)
        {
            var kind = text.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || text.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                ? "link"
                : "text";
            await PostLineAsync(kind, text, cancellationToken, reply?.Id);
        }

        foreach (var file in files)
        {
            if (!string.IsNullOrWhiteSpace(file.Data) && File.Exists(file.Data))
            {
                await PostFileAsync(file.Data, voice: false, cancellationToken);
            }
        }

        SendCommand.NotifyCanExecuteChanged();
    }

    partial void OnModelChanged(APEX_M_Message? oldValue, APEX_M_Message newValue)
    {
        HookModel(oldValue, newValue);
        ThreadsView = CreateThreadsView(newValue);
        OnPropertyChanged(nameof(ThreadsView));
    }

    partial void OnAppChanged(APEX_M? oldValue, APEX_M newValue) => HookApp(oldValue, newValue);

    private ListCollectionView CreateThreadsView(APEX_M_Message model)
    {
        var view = new ListCollectionView(model.Threads) { Filter = MatchThread };
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_MessageThread.Section)));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_MessageThread.SectionOrder), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_MessageThread.Pinned), ListSortDirection.Descending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_MessageThread.Title), ListSortDirection.Ascending));
        return view;
    }

    private bool MatchThread(object item)
    {
        if (item is not APEX_M_MessageThread thread)
        {
            return false;
        }

        var q = Model.SearchText.Trim();
        if (q.Length == 0)
        {
            return true;
        }

        return (thread.Title?.Contains(q, StringComparison.OrdinalIgnoreCase) ?? false)
            || (thread.Preview?.Contains(q, StringComparison.OrdinalIgnoreCase) ?? false);
    }

    private void HookModel(APEX_M_Message? oldValue, APEX_M_Message newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnMessageChanged;
        }

        newValue.PropertyChanged += OnMessageChanged;
    }

    private void HookApp(APEX_M? oldValue, APEX_M newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnAppChangedInner;
            oldValue.User.Users.CollectionChanged -= OnUsersChanged;
        }

        newValue.PropertyChanged += OnAppChangedInner;
        newValue.User.Users.CollectionChanged += OnUsersChanged;
    }

    private void OnUsersChanged(object? sender, NotifyCollectionChangedEventArgs e)
    {
        var tick = ++_userTick;
        _ = ReloadSoonAsync(tick);
    }

    private async Task ReloadSoonAsync(int tick)
    {
        try
        {
            await Task.Delay(400);
            if (tick == _userTick)
            {
                await LoadAsync(CancellationToken.None);
            }
        }
        catch
        {
        }
    }

    private void OnAppChangedInner(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(APEX_M.CurrentUser))
        {
            _loadedFor = null;
            _ = LoadAsync(CancellationToken.None);
        }

        if (e.PropertyName is nameof(APEX_M.NavKey))
        {
            CloseImageViewer();
        }
    }

    private void OnMessageChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_Message.SearchText))
        {
            ThreadsView.Refresh();
        }

        if (e.PropertyName == nameof(APEX_M_Message.ForwardSearch))
        {
            ApplyForwardFilter();
        }

        if (e.PropertyName == nameof(APEX_M_Message.GroupSearch))
        {
            ApplyGroupFilter();
        }

        if (e.PropertyName == nameof(APEX_M_Message.Draft))
        {
            SendCommand.NotifyCanExecuteChanged();
            RefreshTags();
        }

        if (e.PropertyName == nameof(APEX_M_Message.TaskDraft))
        {
            SendTaskCommand.NotifyCanExecuteChanged();
        }

        if (e.PropertyName == nameof(APEX_M_Message.ChatQuery))
        {
            ChatLinesView?.Refresh();
        }

        if (e.PropertyName == nameof(APEX_M_Message.Selected) && Model.Selected is { } thread)
        {
            _ = OpenRoomAsync(thread, CancellationToken.None);
        }
    }

    public async Task<APEX_M_MessageThread?> OpenTaskRoomAsync(APEX_M_TaskItem task, CancellationToken cancellationToken)
    {
        if (_taskRooms.TryGetValue(task.Id, out var cached))
        {
            return cached;
        }

        var me = App.CurrentUser;
        if (me is null)
        {
            return null;
        }

        try
        {
            var rooms = await F_Supabase.GetTaskRoomAsync(task.Id, cancellationToken);
            var room = rooms.FirstOrDefault();
            var users = await ResolveUsersAsync(cancellationToken);
            if (room is null)
            {
                room = await F_Supabase.InsertMessageRoomAsync(
                    new
                    {
                        kind = "task",
                        title = string.IsNullOrWhiteSpace(task.Name) ? "Task" : task.Name.Trim(),
                        create_by_id = me.Id,
                        task_id = task.Id,
                        image = task.ProjectImage
                    },
                    cancellationToken);
                foreach (var userId in new Guid?[] { me.Id, task.AssignedToId, task.AssignedById, task.CreateById }
                    .Where(id => id is Guid)
                    .Select(id => id!.Value)
                    .Distinct())
                {
                    await F_Supabase.InsertMessageMemberAsync(
                        new { room_id = room.Id, user_id = userId, is_admin = userId == me.Id },
                        cancellationToken);
                }
            }

            var members = (await F_Supabase.GetMessageMembersForRoomsAsync([room.Id], cancellationToken)).ToList();
            if (members.All(member => member.UserId != me.Id))
            {
                await F_Supabase.InsertMessageMemberAsync(
                    new { room_id = room.Id, user_id = me.Id, is_admin = true },
                    cancellationToken);
                members = (await F_Supabase.GetMessageMembersForRoomsAsync([room.Id], cancellationToken)).ToList();
            }

            var thread = NewGroup(room, members.FirstOrDefault(member => member.UserId == me.Id), members, users);
            thread.Title = string.IsNullOrWhiteSpace(task.ProjectName) ? thread.Title : task.ProjectName;
            thread.TaskId = task.Id;
            _taskRooms[task.Id] = thread;
            _taskRoomMap[room.Id] = task.Id;
            await OpenRoomAsync(thread, cancellationToken, bindChat: false);
            return thread;
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
            return null;
        }
    }

    [RelayCommand]
    private async Task OpenTaskMembersAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is null || !_taskRooms.TryGetValue(task.Id, out var thread) || !thread.IsGroup)
        {
            return;
        }

        var team = task.AssignedToUser?.Team;
        await FillGroupPicksAsync(thread, cancellationToken, team);
        Model.GroupTitle = thread.Title;
        Model.GroupDialogTitle = "Members";
        Model.GroupEditId = thread.Id;
        Model.GroupForTask = true;
        Model.IsGroupOpen = true;
    }

    [RelayCommand]
    private async Task AttachTaskAsync(APEX_M_MessageThread? thread, CancellationToken cancellationToken)
    {
        if (thread is null)
        {
            return;
        }

        var dialog = new Microsoft.Win32.OpenFileDialog { Multiselect = true, Title = "Send files" };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        _queueTarget = thread.ComposeFiles;
        try
        {
            foreach (var path in dialog.FileNames)
            {
                QueueDraft(path);
            }
        }
        finally
        {
            _queueTarget = null;
        }

        await Task.CompletedTask;
    }

    [RelayCommand]
    private void RemoveTaskDraft(APEX_M_ChatAttachment? file)
    {
        if (file is null)
        {
            return;
        }

        foreach (var room in _taskRooms.Values)
        {
            if (room.ComposeFiles.Remove(file))
            {
                return;
            }
        }
    }

    [RelayCommand]
    private void ClearTaskReply(APEX_M_MessageThread? thread)
    {
        if (thread is not null)
        {
            thread.ComposeReply = null;
        }
    }

    [RelayCommand]
    private async Task PasteTaskAsync(APEX_M_MessageThread? thread, CancellationToken cancellationToken)
    {
        if (thread is null)
        {
            return;
        }

        _queueTarget = thread.ComposeFiles;
        try
        {
            if (Clipboard.ContainsImage())
            {
                var image = Clipboard.GetImage();
                if (image is null)
                {
                    return;
                }

                var encoder = new PngBitmapEncoder();
                encoder.Frames.Add(BitmapFrame.Create(image));
                var path = Path.Combine(Path.GetTempPath(), "apex-paste-" + Guid.NewGuid().ToString("N") + ".png");
                await using (var stream = File.Create(path))
                {
                    encoder.Save(stream);
                }

                QueueDraft(path);
                return;
            }

            if (Clipboard.ContainsFileDropList())
            {
                foreach (var path in Clipboard.GetFileDropList().Cast<string>())
                {
                    QueueDraft(path);
                }

                return;
            }

            if (Clipboard.ContainsText())
            {
                thread.ComposeText = (thread.ComposeText + " " + Clipboard.GetText()).Trim();
            }
        }
        finally
        {
            _queueTarget = null;
        }
    }

    [RelayCommand]
    private async Task SendTaskAsync(APEX_M_MessageThread? thread, CancellationToken cancellationToken)
    {
        if (thread is null || App.CurrentUser is null)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(thread.ComposeText) && thread.ComposeFiles.Count == 0)
        {
            return;
        }

        var text = thread.ComposeText.Trim();
        var files = thread.ComposeFiles.ToList();
        var reply = thread.ComposeReply;
        thread.ComposeText = string.Empty;
        thread.ComposeFiles.Clear();
        thread.ComposeReply = null;
        if (text.Length > 0)
        {
            var kind = text.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || text.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                ? "link"
                : "text";
            await PostLineAsync(kind, text, cancellationToken, reply?.Id, thread);
        }

        foreach (var file in files)
        {
            if (!string.IsNullOrWhiteSpace(file.Data) && File.Exists(file.Data))
            {
                await PostFileAsync(file.Data, voice: false, cancellationToken, thread);
            }
        }
    }

    [RelayCommand]
    private Task ConfirmTaskDraftAsync(APEX_M_MessageThread? thread, CancellationToken cancellationToken) =>
        SendTaskAsync(thread, cancellationToken);

    private APEX_M_MessageThread? TaskRoom(Guid roomId) =>
        _taskRooms.Values.FirstOrDefault(room => room.Id == roomId);

    private APEX_M_MessageThread? RoomOf(APEX_M_ChatLine? line)
    {
        if (line is not null)
        {
            var taskRoom = _taskRooms.Values.FirstOrDefault(room => room.Lines.Contains(line));
            if (taskRoom is not null)
            {
                return taskRoom;
            }
        }

        return Model.Selected;
    }

    private void BindTaskView(APEX_M_MessageThread thread)
    {
        TaskLinesView = CollectionViewSource.GetDefaultView(thread.Lines);
        OnPropertyChanged(nameof(TaskLinesView));
        OnPropertyChanged(nameof(HasTaskPins));
        TaskLinesView?.Refresh();
    }

    public async Task OpenFromNotifyAsync(Guid roomId)
    {
        var thread = Model.Threads.FirstOrDefault(item => item.Id == roomId);
        if (thread is null)
        {
            await JoinRoomAsync(roomId);
            thread = Model.Threads.FirstOrDefault(item => item.Id == roomId);
        }

        if (thread is not null)
        {
            Model.Selected = thread;
        }
    }

    private async Task OpenRoomAsync(APEX_M_MessageThread thread, CancellationToken cancellationToken, bool bindChat = true)
    {
        if (bindChat)
        {
            BindChatView(thread);
        }
        if (thread.Id == Guid.Empty)
        {
            return;
        }

        try
        {
            var lines = await F_Supabase.GetMessageLinesAsync(thread.Id, cancellationToken);
            var files = await F_Supabase.GetMessageFilesAsync(thread.Id, cancellationToken);
            FillLines(thread, lines, files);
            FillFiles(thread, files);
            FillPeople(thread);
            thread.Unread = 0;
            thread.LastReadAt = DateTimeOffset.Now;
            App.Notify.Items.Where(item => item.RoomId == thread.Id && !item.IsRead).ToList()
                .ForEach(item => item.IsRead = true);
            App.Notify.UnreadCount = App.Notify.Items.Count(item => !item.IsRead);
            App.NotifyBadge = App.Notify.UnreadCount;
            if (App.CurrentUser is not null)
            {
                await F_Supabase.PatchMessageMemberAsync(
                    thread.Id,
                    App.CurrentUser.Id,
                    new { last_read_at = DateTimeOffset.UtcNow },
                    cancellationToken);
                _ = F_Supabase.MarkNotifiesReadAsync(App.CurrentUser.Id, thread.Id, null, cancellationToken);
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task PostLineAsync(
        string kind,
        string body,
        CancellationToken cancellationToken,
        Guid? replyToId = null,
        APEX_M_MessageThread? thread = null)
    {
        var me = App.CurrentUser;
        thread ??= Model.Selected;
        if (me is null || thread is null)
        {
            return;
        }

        try
        {
            var roomId = await EnsureRoomAsync(thread, cancellationToken);
            var line = await F_Supabase.InsertMessageLineAsync(
                new { room_id = roomId, user_id = me.Id, kind, body, reply_to_id = replyToId },
                cancellationToken);
            await TouchRoomAsync(roomId, F_Message.Preview(kind, body, null), cancellationToken);
            PushLine(thread, line, null, me.Id);
            var tid = thread.TaskId ?? (_taskRoomMap.TryGetValue(roomId, out var mappedTid) ? mappedTid : (Guid?)null);
            if (tid is Guid validTid)
            {
                _ = NotifyTaskChatAsync(thread, validTid, F_Message.Preview(kind, body, null), CancellationToken.None);
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task NotifyTaskChatAsync(
        APEX_M_MessageThread thread,
        Guid taskId,
        string preview,
        CancellationToken cancellationToken)
    {
        var me = App.CurrentUser;
        if (me is null)
        {
            return;
        }

        try
        {
            var task = App.Task.Tasks.FirstOrDefault(t => t.Id == taskId);

            var recipients = new HashSet<Guid>();
            if (task is not null)
            {
                if (task.AssignedToId is Guid to && to != me.Id) recipients.Add(to);
                if (task.AssignedById is Guid by && by != me.Id) recipients.Add(by);
                if (task.CreateById is Guid creator && creator != me.Id) recipients.Add(creator);
            }
            else
            {
                try
                {
                    var fetched = await F_Supabase.GetTasksByIdsAsync([taskId], cancellationToken);
                    var dto = fetched.FirstOrDefault();
                    if (dto is not null)
                    {
                        if (dto.AssignedToId is Guid to && to != me.Id) recipients.Add(to);
                        if (dto.AssignedById is Guid by && by != me.Id) recipients.Add(by);
                        if (dto.CreateById is Guid creator && creator != me.Id) recipients.Add(creator);
                    }
                }
                catch
                {
                }
            }

            foreach (var person in thread.People)
            {
                if (person.User.Id != Guid.Empty && person.User.Id != me.Id)
                {
                    recipients.Add(person.User.Id);
                }
            }

            if (recipients.Count == 0)
            {
                return;
            }

            var projectTag = task is not null && !string.IsNullOrWhiteSpace(task.ProjectKey) && task.ProjectKey != "-"
                ? $"[{task.ProjectKey}] "
                : (task is not null && !string.IsNullOrWhiteSpace(task.ProjectName) && task.ProjectName != "-" ? $"[{task.ProjectName}] " : string.Empty);
            var taskTitle = task is not null ? $"{projectTag}{task.Name ?? "Task"}" : thread.Title;
            var title = $"{me.Name ?? "Someone"} • {taskTitle}";
            var body = preview.Length > 200 ? preview[..197] + "..." : preview;

            foreach (var sendToId in recipients)
            {
                try
                {
                    await F_Supabase.InsertNotifyAsync(new
                    {
                        id = Guid.NewGuid(),
                        send_to_id = sendToId,
                        create_by_id = me.Id,
                        kind = "task_chat",
                        title,
                        body,
                        is_read = false,
                        task_id = taskId
                    }, cancellationToken);
                }
                catch
                {
                }
            }
        }
        catch
        {
        }
    }

    private async Task PostFileAsync(
        string path,
        bool voice,
        CancellationToken cancellationToken,
        APEX_M_MessageThread? thread = null)
    {
        var me = App.CurrentUser;
        thread ??= Model.Selected;
        if (me is null || thread is null || !File.Exists(path))
        {
            return;
        }

        try
        {
            var roomId = await EnsureRoomAsync(thread, cancellationToken);
            var name = Path.GetFileName(path);
            var mime = F_File.Mime(path);
            var fileKind = F_Message.FileKind(name, mime);
            var kind = F_Message.LineKind(fileKind, voice);
            var bytes = await File.ReadAllBytesAsync(path, cancellationToken);
            var line = await F_Supabase.InsertMessageLineAsync(
                new { room_id = roomId, user_id = me.Id, kind, body = name },
                cancellationToken);
            var ext = Path.GetExtension(name);
            if (ext.Length > 12)
            {
                ext = "";
            }

            var storagePath = roomId.ToString("N") + "/" + line.Id.ToString("N") + ext.ToLowerInvariant();
            string url;
            try
            {
                url = await F_Supabase.PutBytesAsync(F_Supabase.MessageBucket, storagePath, bytes, mime, cancellationToken);
            }
            catch (Exception ex)
            {
                F_Toast.Push(App, ex.Message);
                return;
            }

            var file = new APEX_MessageFileDto
            {
                Id = Guid.NewGuid(),
                LineId = line.Id,
                RoomId = roomId,
                FileName = name,
                Mime = mime,
                Bytes = bytes.LongLength,
                StoragePath = storagePath,
                PublicUrl = url,
                FileKind = fileKind
            };
            await F_Supabase.InsertMessageFileRowAsync(
                new
                {
                    line_id = file.LineId,
                    room_id = file.RoomId,
                    file_name = file.FileName,
                    mime = file.Mime,
                    bytes = file.Bytes,
                    storage_path = file.StoragePath,
                    public_url = file.PublicUrl,
                    file_kind = file.FileKind
                },
                cancellationToken);
            await TouchRoomAsync(roomId, F_Message.Preview(kind, name, name), cancellationToken);
            PushLine(thread, line, file, me.Id);
            if (file.FileKind == "image" && !string.IsNullOrWhiteSpace(url) && thread.PhotoThumbs.Count < 4)
            {
                thread.PhotoThumbs.Add(url);
            }

            thread.Files.Insert(0, new APEX_M_ChatFile
            {
                Id = file.Id,
                LineId = file.LineId,
                FileName = name,
                PublicUrl = url,
                FileKind = fileKind
            });

            var tid = thread.TaskId ?? (_taskRoomMap.TryGetValue(roomId, out var mappedTid) ? mappedTid : (Guid?)null);
            if (tid is Guid validTid)
            {
                _ = NotifyTaskChatAsync(thread, validTid, F_Message.Preview(kind, name, name), CancellationToken.None);
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task<Guid> EnsureRoomAsync(APEX_M_MessageThread thread, CancellationToken cancellationToken)
    {
        if (thread.Id != Guid.Empty)
        {
            return thread.Id;
        }

        var me = App.CurrentUser ?? throw new InvalidOperationException("No user");
        var peerId = thread.PeerId ?? throw new InvalidOperationException("No peer");
        var (lo, hi) = F_Message.Pair(me.Id, peerId);
        var existing = await F_Supabase.GetDirectPairAsync(lo, hi, cancellationToken);
        if (existing.Count > 0)
        {
            thread.Id = existing[0].RoomId;
            return thread.Id;
        }

        try
        {
            var room = await F_Supabase.InsertMessageRoomAsync(
                new { kind = "direct", create_by_id = me.Id, title = (string?)null },
                cancellationToken);
            await F_Supabase.InsertMessageMemberAsync(
                new object[]
                {
                    new { room_id = room.Id, user_id = me.Id, is_admin = true },
                    new { room_id = room.Id, user_id = peerId, is_admin = false }
                },
                cancellationToken);
            await F_Supabase.InsertMessageDirectAsync(
                new { user_lo = lo, user_hi = hi, room_id = room.Id },
                cancellationToken);
            thread.Id = room.Id;
            return room.Id;
        }
        catch
        {
            existing = await F_Supabase.GetDirectPairAsync(lo, hi, cancellationToken);
            if (existing.Count > 0)
            {
                thread.Id = existing[0].RoomId;
                return thread.Id;
            }

            throw;
        }
    }

    private static Task TouchRoomAsync(Guid roomId, string preview, CancellationToken cancellationToken) =>
        F_Supabase.PatchMessageRoomAsync(
            roomId,
            new { last_preview = preview, last_at = DateTimeOffset.UtcNow },
            cancellationToken);

    private void BindChatView(APEX_M_MessageThread thread)
    {
        ChatLinesView = CollectionViewSource.GetDefaultView(thread.Lines);
        if (ChatLinesView is not null)
        {
            ChatLinesView.Filter = MatchLine;
        }

        var pins = new ListCollectionView(thread.Lines)
        {
            Filter = static item => item is APEX_M_ChatLine line && line.IsPinned,
            IsLiveFiltering = true
        };
        pins.LiveFilteringProperties.Add(nameof(APEX_M_ChatLine.IsPinned));
        PinnedLinesView = pins;
        OnPropertyChanged(nameof(ChatLinesView));
        OnPropertyChanged(nameof(PinnedLinesView));
        ChatLinesView?.Refresh();
        RefreshPins();
    }

    private void RefreshPins()
    {
        PinnedLinesView?.Refresh();
        OnPropertyChanged(nameof(HasPinnedLines));
        OnPropertyChanged(nameof(HasTaskPins));
    }

    private bool MatchLine(object item)
    {
        if (item is not APEX_M_ChatLine line)
        {
            return false;
        }

        var q = Model.ChatQuery.Trim();
        if (q.Length == 0)
        {
            return true;
        }

        return (line.Text?.Contains(q, StringComparison.OrdinalIgnoreCase) ?? false)
            || (line.FileName?.Contains(q, StringComparison.OrdinalIgnoreCase) ?? false);
    }

    private static APEX_M_MessageThread NewThread(
        APEX_M_UserItem peer,
        APEX_MessageRoomDto? room,
        APEX_MessageMemberDto? mine)
    {
        var last = room?.LastAt;
        var read = mine?.LastReadAt;
        var unread = last is not null && (read is null || last > read) ? 1 : 0;
        return new APEX_M_MessageThread
        {
            Id = room?.Id ?? Guid.Empty,
            PeerId = peer.Id,
            Title = peer.Name ?? peer.Email ?? "User",
            Preview = room?.LastPreview ?? "",
            TimeLabel = F_Message.Age(last),
            LastAt = last,
            LastReadAt = read,
            Unread = unread,
            Pinned = mine?.Pinned ?? false,
            PinnedAt = mine?.Pinned == true ? DateTimeOffset.UtcNow : null,
            AvatarUser = peer,
            MemberSummary = "Direct message",
            IsGroup = false
        };
    }

    private static APEX_M_MessageThread NewGroup(
        APEX_MessageRoomDto room,
        APEX_MessageMemberDto? mine,
        List<APEX_MessageMemberDto> members,
        IReadOnlyList<APEX_M_UserItem> users)
    {
        var byId = users.ToDictionary(u => u.Id);
        var thread = new APEX_M_MessageThread
        {
            Id = room.Id,
            Title = room.Title ?? "Group",
            IsGroup = true,
            TaskId = room.TaskId,
            Preview = room.LastPreview ?? "",
            TimeLabel = F_Message.Age(room.LastAt),
            LastAt = room.LastAt,
            LastReadAt = mine?.LastReadAt,
            Unread = room.LastAt is not null && (mine?.LastReadAt is null || room.LastAt > mine.LastReadAt) ? 1 : 0,
            Pinned = mine?.Pinned ?? false,
            PinnedAt = mine?.Pinned == true ? DateTimeOffset.UtcNow : null,
            MemberSummary = members.Count + " members",
            IsGroupAdmin = mine?.IsAdmin ?? false,
            Image = room.Image,
            AvatarUser = new APEX_M_UserItem
            {
                Name = room.Title ?? "Group",
                Initials = string.IsNullOrWhiteSpace(room.Title) ? "GR" : new string(room.Title.Where(char.IsLetterOrDigit).Take(2).ToArray()).ToUpperInvariant(),
                Image = room.Image
            }
        };
        foreach (var mem in members)
        {
            if (!byId.TryGetValue(mem.UserId, out var user))
            {
                user = new APEX_M_UserItem { Id = mem.UserId, Name = "User", Initials = "?" };
            }

            thread.People.Add(new APEX_M_MessagePerson { User = user, IsAdmin = mem.IsAdmin });
        }

        return thread;
    }

    private void PushLine(
        APEX_M_MessageThread thread,
        APEX_MessageLineDto row,
        APEX_MessageFileDto? file,
        Guid? me)
    {
        if (thread.Lines.Any(l => l.Id == row.Id))
        {
            return;
        }

        var people = App.User.Users.ToDictionary(u => u.Id);
        APEX_M_UserItem? sender = null;
        if (row.UserId is Guid uid)
        {
            people.TryGetValue(uid, out sender);
            sender ??= uid == me ? App.CurrentUser : thread.AvatarUser;
        }

        var kind = row.Kind ?? "text";
        thread.Lines.Add(ToLine(row, file, sender, me));
        F_Message.Cluster(thread.Lines);
        BindReplies(thread);
        thread.Preview = F_Message.Preview(kind, row.Body, file?.FileName);
        thread.LastAt = row.CreatedAt;
        thread.TimeLabel = F_Message.Age(row.CreatedAt);
        if (kind is "link" or "call" || (row.Body?.StartsWith("http", StringComparison.OrdinalIgnoreCase) ?? false))
        {
            thread.LinkCount++;
        }

        if (kind == "voice")
        {
            thread.VoiceCount++;
        }
    }

    private void FillLines(
        APEX_M_MessageThread thread,
        IReadOnlyList<APEX_MessageLineDto> lines,
        IReadOnlyList<APEX_MessageFileDto> files)
    {
        var fileByLine = files.GroupBy(f => f.LineId).ToDictionary(g => g.Key, g => g.First());
        var people = App.User.Users.ToDictionary(u => u.Id);
        var me = App.CurrentUser?.Id;
        var have = thread.Lines.Select(l => l.Id).ToHashSet();
        foreach (var row in lines)
        {
            if (!have.Add(row.Id))
            {
                continue;
            }

            fileByLine.TryGetValue(row.Id, out var file);
            APEX_M_UserItem? sender = null;
            if (row.UserId is Guid uid)
            {
                people.TryGetValue(uid, out sender);
            }

            thread.Lines.Add(ToLine(row, file, sender, me));
        }

        F_Message.Cluster(thread.Lines);
        BindReplies(thread);

        thread.LinkCount = thread.Lines.Count(l =>
            l.Kind is "link" or "call" || l.Text.StartsWith("http", StringComparison.OrdinalIgnoreCase));
        thread.VoiceCount = thread.Lines.Count(l => l.Kind == "voice");
        if (thread.Lines.LastOrDefault() is { } last)
        {
            thread.Preview = F_Message.Preview(last.Kind, last.Text, last.FileName);
            thread.LastAt = last.CreatedAt;
            thread.TimeLabel = F_Message.Age(last.CreatedAt);
        }

        RefreshPins();
    }

    private static void BindReplies(APEX_M_MessageThread thread)
    {
        var byId = thread.Lines.ToDictionary(l => l.Id);
        foreach (var line in thread.Lines)
        {
            if (line.ReplyToId is Guid id && byId.TryGetValue(id, out var parent))
            {
                var name = parent.Sender?.Name ?? "message";
                var snippet = string.IsNullOrWhiteSpace(parent.Text) ? parent.FileName : parent.Text;
                line.ReplyLabel = "@" + name + ": " + (snippet ?? "").Trim();
                if (line.ReplyLabel.Length > 80)
                {
                    line.ReplyLabel = line.ReplyLabel[..77] + "…";
                }
            }
        }
    }

    private static APEX_M_ChatLine ToLine(
        APEX_MessageLineDto row,
        APEX_MessageFileDto? file,
        APEX_M_UserItem? sender,
        Guid? me)
    {
        var kind = row.Kind ?? "text";
        return new APEX_M_ChatLine
        {
            Id = row.Id,
            Sender = sender,
            Text = row.Body ?? "",
            TimeLabel = F_Message.Age(row.CreatedAt),
            CreatedAt = row.CreatedAt,
            IsMine = row.UserId is Guid id && id == me,
            Kind = kind,
            Image = kind == "image" || file?.FileKind == "image" ? file?.PublicUrl : null,
            FileUrl = file?.PublicUrl ?? (kind is "link" or "call" ? row.Body : null),
            FileName = file?.FileName,
            Duration = kind == "voice" ? "▶" : "",
            IsPinned = row.IsPinned,
            ReplyToId = row.ReplyToId
        };
    }

    private static void FillFiles(APEX_M_MessageThread thread, IReadOnlyList<APEX_MessageFileDto> files)
    {
        var have = thread.Files.Select(f => f.Id).ToHashSet();
        foreach (var file in files)
        {
            if (!have.Add(file.Id))
            {
                continue;
            }

            thread.Files.Add(new APEX_M_ChatFile
            {
                Id = file.Id,
                LineId = file.LineId,
                FileName = file.FileName,
                PublicUrl = file.PublicUrl,
                FileKind = file.FileKind ?? "file"
            });
            if (file.FileKind == "image" && !string.IsNullOrWhiteSpace(file.PublicUrl) && thread.PhotoThumbs.Count < 4)
            {
                thread.PhotoThumbs.Add(file.PublicUrl);
            }
        }

        thread.PhotoCount = files.Count(f => f.FileKind == "image");
        thread.VideoCount = files.Count(f => f.FileKind == "video");
        thread.AudioCount = files.Count(f => f.FileKind == "audio");
        thread.FileCount = files.Count(f => f.FileKind is "file" or null);
    }

    private void FillPeople(APEX_M_MessageThread thread)
    {
        if (thread.People.Count > 0)
        {
            return;
        }

        if (App.CurrentUser is { } me)
        {
            thread.People.Add(new APEX_M_MessagePerson { User = me, IsAdmin = true });
        }

        if (thread.AvatarUser is { } peer && thread.People.All(p => p.User.Id != peer.Id))
        {
            thread.People.Add(new APEX_M_MessagePerson { User = peer });
        }
    }

    public void LiveLine(F_LiveHit hit)
    {
        var row = F_Supabase.FromJson<APEX_MessageLineDto>(hit.Record);
        if (row is null || row.Id == Guid.Empty || row.RoomId == Guid.Empty)
        {
            return;
        }

        var thread = Model.Threads.FirstOrDefault(item => item.Id == row.RoomId) ?? TaskRoom(row.RoomId);
        if (thread is null)
        {
            return;
        }

        var me = App.CurrentUser?.Id;
        PushLine(thread, row, null, me);
        if (row.UserId != me)
        {
            if (Model.Selected?.Id != thread.Id)
            {
                thread.Unread++;
            }

            var isTaskRoom = thread.TaskId != null || _taskRoomMap.ContainsKey(thread.Id);
            if (!isTaskRoom)
            {
                var senderName = thread.Lines.LastOrDefault(l => l.Id == row.Id)?.Sender?.Name
                    ?? App.User.Users.FirstOrDefault(u => u.Id == row.UserId)?.Name
                    ?? thread.Title;
                var textPreview = string.IsNullOrWhiteSpace(row.Body) ? "Sent an attachment" : row.Body;
                F_TaskBar.Alert(senderName + " · " + thread.Title, textPreview);
            }
        }

        if (row.UserId != me
            && row.Kind == "call"
            && (row.Body?.StartsWith("http", StringComparison.OrdinalIgnoreCase) ?? false)
            && !Model.IsCallOpen)
        {
            Model.IncomingCallUrl = row.Body;
            Model.IncomingCallTitle = "Call · " + thread.Title;
            Model.IsIncomingCall = true;
        }
    }

    public void LiveFile(F_LiveHit hit)
    {
        var file = F_Supabase.FromJson<APEX_MessageFileDto>(hit.Record);
        if (file is null || file.RoomId == Guid.Empty)
        {
            return;
        }

        var thread = Model.Threads.FirstOrDefault(item => item.Id == file.RoomId) ?? TaskRoom(file.RoomId);
        if (thread is null)
        {
            return;
        }

        FillFiles(thread, [file]);
        var line = thread.Lines.FirstOrDefault(item => item.Id == file.LineId);
        if (line is null)
        {
            return;
        }

        line.FileName = file.FileName ?? line.FileName;
        line.FileUrl = file.PublicUrl ?? line.FileUrl;
        if (file.FileKind == "image")
        {
            line.Image = file.PublicUrl;
            line.Kind = "image";
        }
    }

    public void LiveMember(F_LiveHit hit)
    {
        var mem = F_Supabase.FromJson<APEX_MessageMemberDto>(hit.Record);
        if (mem is null || mem.RoomId == Guid.Empty || mem.UserId == Guid.Empty)
        {
            return;
        }

        var me = App.CurrentUser?.Id;
        if (mem.UserId != me)
        {
            var open = Model.Threads.FirstOrDefault(item => item.Id == mem.RoomId);
            if (open is null)
            {
                return;
            }

            if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase))
            {
                var person = open.People.FirstOrDefault(p => p.User.Id == mem.UserId);
                if (person is not null)
                {
                    open.People.Remove(person);
                    open.MemberSummary = open.People.Count + " members";
                }

                return;
            }

            if (open.People.All(p => p.User.Id != mem.UserId))
            {
                var user = App.User.Users.FirstOrDefault(u => u.Id == mem.UserId)
                    ?? new APEX_M_UserItem { Id = mem.UserId, Name = "User", Initials = "?" };
                open.People.Add(new APEX_M_MessagePerson { User = user, IsAdmin = mem.IsAdmin });
                open.MemberSummary = open.People.Count + " members";
            }

            return;
        }

        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase))
        {
            var gone = Model.Threads.FirstOrDefault(item => item.Id == mem.RoomId);
            if (gone is not null)
            {
                Model.Threads.Remove(gone);
                if (Model.Selected == gone)
                {
                    Model.Selected = Model.Threads.FirstOrDefault();
                }
            }

            return;
        }

        if (Model.Threads.Any(item => item.Id == mem.RoomId))
        {
            return;
        }

        _ = JoinRoomAsync(mem.RoomId);
    }

    public void LiveRoom(F_LiveHit hit)
    {
        var room = F_Supabase.FromJson<APEX_MessageRoomDto>(hit.Record);
        if (room is null || room.Id == Guid.Empty)
        {
            return;
        }

        var thread = Model.Threads.FirstOrDefault(item => item.Id == room.Id);
        if (thread is null)
        {
            return;
        }

        if (thread.IsGroup && !string.IsNullOrWhiteSpace(room.Title))
        {
            thread.Title = room.Title;
        }
        else if (!thread.IsGroup && thread.AvatarUser is not null && !string.IsNullOrWhiteSpace(thread.AvatarUser.Name))
        {
            thread.Title = thread.AvatarUser.Name;
        }

        if (!string.IsNullOrWhiteSpace(room.LastPreview))
        {
            thread.Preview = room.LastPreview;
        }

        if (room.LastAt is not null)
        {
            thread.LastAt = room.LastAt;
            thread.TimeLabel = F_Message.Age(room.LastAt);
        }
    }

    private async Task JoinRoomAsync(Guid roomId)
    {
        try
        {
            var me = App.CurrentUser;
            if (me is null)
            {
                return;
            }

            var rooms = await F_Supabase.GetMessageRoomsAsync([roomId], CancellationToken.None);
            var room = rooms.FirstOrDefault();
            if (room is null || room.TaskId is not null || string.Equals(room.Kind, "task", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            var mems = (await F_Supabase.GetMessageMembersForRoomsAsync([roomId], CancellationToken.None)).ToList();
            var users = await ResolveUsersAsync(CancellationToken.None);
            var mine = mems.FirstOrDefault(m => m.UserId == me.Id);
            if (string.Equals(room.Kind, "group", StringComparison.OrdinalIgnoreCase))
            {
                if (Model.Threads.Any(t => t.Id == room.Id))
                {
                    return;
                }

                Model.Threads.Insert(0, NewGroup(room, mine, mems, users));
                return;
            }

            var peerId = mems.Select(m => m.UserId).FirstOrDefault(id => id != me.Id);
            var dm = Model.Threads.FirstOrDefault(t => t.Id == room.Id || t.PeerId == peerId);
            if (dm is not null)
            {
                dm.Id = room.Id;
                dm.Pinned = mine?.Pinned ?? dm.Pinned;
                if (!dm.IsGroup && dm.AvatarUser is not null && !string.IsNullOrWhiteSpace(dm.AvatarUser.Name))
                {
                    dm.Title = dm.AvatarUser.Name;
                }
            }
            else
            {
                var peer = users.FirstOrDefault(u => u.Id == peerId)
                    ?? new APEX_M_UserItem { Id = peerId, Name = "-", Initials = "?" };
                Model.Threads.Insert(0, NewThread(peer, room, mine));
            }
        }
        catch
        {
        }
    }

    private async Task MergeRoomsAsync(CancellationToken cancellationToken)
    {
        var me = App.CurrentUser;
        if (me is null)
        {
            return;
        }

        var users = await ResolveUsersAsync(cancellationToken);
        var myMembers = await F_Supabase.GetMessageMembersForUserAsync(me.Id, cancellationToken);
        var roomIds = myMembers.Select(m => m.RoomId).Distinct().ToList();
        var rooms = await F_Supabase.GetMessageRoomsAsync(roomIds, cancellationToken);
        var roomMembers = await F_Supabase.GetMessageMembersForRoomsAsync(roomIds, cancellationToken);
        var membersByRoom = roomMembers.GroupBy(m => m.RoomId).ToDictionary(g => g.Key, g => g.ToList());
        var mineByRoom = myMembers.GroupBy(m => m.RoomId).ToDictionary(g => g.Key, g => g.First());
        var have = Model.Threads.Where(t => t.Id != Guid.Empty).ToDictionary(t => t.Id);

        foreach (var room in rooms.Where(r =>
            r.TaskId is null
            && string.Equals(r.Kind, "group", StringComparison.OrdinalIgnoreCase)))
        {
            mineByRoom.TryGetValue(room.Id, out var mine);
            membersByRoom.TryGetValue(room.Id, out var mems);
            mems ??= [];
            if (have.TryGetValue(room.Id, out var thread))
            {
                thread.Title = room.Title ?? thread.Title;
                thread.IsGroupAdmin = mine?.IsAdmin ?? false;
                thread.Pinned = mine?.Pinned ?? thread.Pinned;
                thread.MemberSummary = mems.Count + " members";
                if (!string.IsNullOrWhiteSpace(room.LastPreview))
                {
                    thread.Preview = room.LastPreview;
                }

                if (room.LastAt is not null)
                {
                    thread.LastAt = room.LastAt;
                    thread.TimeLabel = F_Message.Age(room.LastAt);
                }

                MergePeople(thread, mems, users);
            }
            else
            {
                Model.Threads.Add(NewGroup(room, mine, mems, users));
            }
        }

        foreach (var thread in Model.Threads.Where(t => t.IsGroup && t.Id != Guid.Empty && !mineByRoom.ContainsKey(t.Id)).ToList())
        {
            Model.Threads.Remove(thread);
            if (Model.Selected == thread)
            {
                Model.Selected = Model.Threads.FirstOrDefault();
            }
        }
    }

    private static void MergePeople(
        APEX_M_MessageThread thread,
        List<APEX_MessageMemberDto> members,
        IReadOnlyList<APEX_M_UserItem> users)
    {
        var byId = users.ToDictionary(u => u.Id);
        var keep = members.Select(m => m.UserId).ToHashSet();
        foreach (var person in thread.People.Where(p => !keep.Contains(p.User.Id)).ToList())
        {
            thread.People.Remove(person);
        }

        foreach (var mem in members)
        {
            var existing = thread.People.FirstOrDefault(p => p.User.Id == mem.UserId);
            if (!byId.TryGetValue(mem.UserId, out var user))
            {
                user = existing?.User ?? new APEX_M_UserItem { Id = mem.UserId, Name = "User", Initials = "?" };
            }

            if (existing is null)
            {
                thread.People.Add(new APEX_M_MessagePerson { User = user, IsAdmin = mem.IsAdmin });
            }
            else
            {
                existing.User = user;
                existing.IsAdmin = mem.IsAdmin;
            }
        }
    }
}
