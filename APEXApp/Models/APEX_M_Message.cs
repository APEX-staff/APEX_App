using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Message : ObservableObject
{
    public ObservableCollection<APEX_M_MessageThread> Threads { get; } = [];

    [ObservableProperty]
    private string searchText = string.Empty;

    [ObservableProperty]
    private APEX_M_MessageThread? selected;

    [ObservableProperty]
    private string draft = string.Empty;

    [ObservableProperty]
    private string taskDraft = string.Empty;

    [ObservableProperty]
    private APEX_M_ChatLine? taskReply;

    public ObservableCollection<APEX_M_ChatAttachment> TaskFiles { get; } = [];

    [ObservableProperty]
    private bool isInfoOpen;

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private bool isRecording;

    [ObservableProperty]
    private bool isChatSearchOpen;

    [ObservableProperty]
    private string chatQuery = string.Empty;

    [ObservableProperty]
    private bool isImageViewerOpen;

    [ObservableProperty]
    private bool isTaskViewerOpen;

    [ObservableProperty]
    private string taskViewerTab = string.Empty;

    [ObservableProperty]
    private bool groupForTask;

    [ObservableProperty]
    private bool forwardForTask;

    [ObservableProperty]
    private bool deleteForTask;

    public bool ShowMessageGroup => IsGroupOpen && !GroupForTask;

    public bool ShowTaskGroup => IsGroupOpen && GroupForTask;

    public bool ShowMessageForward => IsForwardOpen && !ForwardForTask;

    public bool ShowTaskForward => IsForwardOpen && ForwardForTask;

    public bool ShowMessageDelete => PendingDelete is not null && !DeleteForTask;

    public bool ShowTaskDelete => PendingDelete is not null && DeleteForTask;

    public bool ShowTaskViewerInTask => IsTaskViewerOpen && (string.IsNullOrWhiteSpace(TaskViewerTab) || string.Equals(TaskViewerTab, "Task", StringComparison.OrdinalIgnoreCase));

    public bool ShowTaskViewerInPlan => IsTaskViewerOpen && string.Equals(TaskViewerTab, "Plan", StringComparison.OrdinalIgnoreCase);

    partial void OnIsGroupOpenChanged(bool value)
    {
        OnPropertyChanged(nameof(ShowMessageGroup));
        OnPropertyChanged(nameof(ShowTaskGroup));
    }

    partial void OnGroupForTaskChanged(bool value)
    {
        OnPropertyChanged(nameof(ShowMessageGroup));
        OnPropertyChanged(nameof(ShowTaskGroup));
    }

    partial void OnIsForwardOpenChanged(bool value)
    {
        OnPropertyChanged(nameof(ShowMessageForward));
        OnPropertyChanged(nameof(ShowTaskForward));
    }

    partial void OnForwardForTaskChanged(bool value)
    {
        OnPropertyChanged(nameof(ShowMessageForward));
        OnPropertyChanged(nameof(ShowTaskForward));
    }

    partial void OnPendingDeleteChanged(APEX_M_ChatLine? value)
    {
        OnPropertyChanged(nameof(ShowMessageDelete));
        OnPropertyChanged(nameof(ShowTaskDelete));
    }

    partial void OnDeleteForTaskChanged(bool value)
    {
        OnPropertyChanged(nameof(ShowMessageDelete));
        OnPropertyChanged(nameof(ShowTaskDelete));
    }

    partial void OnIsTaskViewerOpenChanged(bool value)
    {
        OnPropertyChanged(nameof(ShowTaskViewerInTask));
        OnPropertyChanged(nameof(ShowTaskViewerInPlan));
    }

    partial void OnTaskViewerTabChanged(string value)
    {
        OnPropertyChanged(nameof(ShowTaskViewerInTask));
        OnPropertyChanged(nameof(ShowTaskViewerInPlan));
    }

    [ObservableProperty]
    private string? viewerImage;

    [ObservableProperty]
    private string? viewerMedia;

    [ObservableProperty]
    private string? viewerWeb;

    [ObservableProperty]
    private string viewerKind = "image";

    [ObservableProperty]
    private bool viewerBusy;

    [ObservableProperty]
    private int viewerIndex;

    [ObservableProperty]
    private string viewerLabel = "";

    [ObservableProperty]
    private bool viewerHasMany;

    public List<string> ViewerAlbum { get; set; } = [];

    [ObservableProperty]
    private bool filesExpanded = true;

    [ObservableProperty]
    private string listHint = "Loading users…";

    [ObservableProperty]
    private bool isGroupOpen;

    [ObservableProperty]
    private string groupTitle = "Group chat";

    [ObservableProperty]
    private bool isIncomingCall;

    [ObservableProperty]
    private string? incomingCallUrl;

    [ObservableProperty]
    private string incomingCallTitle = "Incoming call";

    [ObservableProperty]
    private Guid? groupEditId;

    public bool ShowGroupName => GroupEditId is null;

    partial void OnGroupEditIdChanged(Guid? value) => OnPropertyChanged(nameof(ShowGroupName));

    [ObservableProperty]
    private string groupDialogTitle = "New group";

    [ObservableProperty]
    private bool isCallOpen;

    [ObservableProperty]
    private Uri? callSource;

    [ObservableProperty]
    private bool isForwardOpen;

    [ObservableProperty]
    private APEX_M_ChatLine? forwardLine;

    public ObservableCollection<APEX_M_GroupPick> GroupPicks { get; } = [];

    public ObservableCollection<APEX_M_ForwardPick> ForwardPicks { get; } = [];

    public ObservableCollection<APEX_M_ChatAttachment> DraftFiles { get; } = [];

    public ObservableCollection<APEX_M_UserItem> TagHits { get; } = [];

    [ObservableProperty]
    private bool isTagOpen;

    [ObservableProperty]
    private APEX_M_ChatLine? replyTo;

    [ObservableProperty]
    private string forwardSearch = string.Empty;

    [ObservableProperty]
    private string forwardNote = string.Empty;

    [ObservableProperty]
    private string groupSearch = string.Empty;

    [ObservableProperty]
    private APEX_M_ChatLine? pendingDelete;

    [ObservableProperty]
    private APEX_M_ChatLine? focusLine;

    [ObservableProperty]
    private bool focusDraft;
}

public partial class APEX_M_MessageThread : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private Guid? peerId;

    [ObservableProperty]
    private Guid? taskId;

    [ObservableProperty]
    private string title = string.Empty;

    [ObservableProperty]
    private bool isGroup;

    [ObservableProperty]
    private string composeText = string.Empty;

    [ObservableProperty]
    private APEX_M_ChatLine? composeReply;

    public ObservableCollection<APEX_M_ChatAttachment> ComposeFiles { get; } = [];

    public string Section => IsGroup ? "Groups" : "Users";

    public int SectionOrder => IsGroup ? 0 : 1;

    partial void OnIsGroupChanged(bool value)
    {
        OnPropertyChanged(nameof(Section));
        OnPropertyChanged(nameof(SectionOrder));
    }

    [ObservableProperty]
    private string preview = string.Empty;

    [ObservableProperty]
    private string timeLabel = string.Empty;

    [ObservableProperty]
    private DateTimeOffset? lastAt;

    [ObservableProperty]
    private DateTimeOffset? lastReadAt;

    [ObservableProperty]
    private int unread;

    [ObservableProperty]
    private bool pinned;

    [ObservableProperty]
    private DateTimeOffset? pinnedAt;

    [ObservableProperty]
    private int photoCount;

    [ObservableProperty]
    private int videoCount;

    [ObservableProperty]
    private int fileCount;

    [ObservableProperty]
    private int audioCount;

    [ObservableProperty]
    private int linkCount;

    [ObservableProperty]
    private int voiceCount;

    [ObservableProperty]
    private string memberSummary = string.Empty;

    [ObservableProperty]
    private APEX_M_UserItem? avatarUser;

    [ObservableProperty]
    private string? image;

    [ObservableProperty]
    private bool isGroupAdmin;

    [ObservableProperty]
    private bool isRenaming;

    [ObservableProperty]
    private bool photosOpen;

    [ObservableProperty]
    private bool videosOpen;

    [ObservableProperty]
    private bool filesOpen;

    [ObservableProperty]
    private bool audioOpen;

    [ObservableProperty]
    private bool linksOpen;

    [ObservableProperty]
    private bool voicesOpen;

    public bool HasImage => Functions.F_Image.HasContent(Image);

    public string KeyLabel =>
        string.IsNullOrWhiteSpace(Title) ? "?" : new string(Title.Where(char.IsLetterOrDigit).Take(2).ToArray()).ToUpperInvariant();

    partial void OnImageChanged(string? value) => OnPropertyChanged(nameof(HasImage));

    partial void OnTitleChanged(string value)
    {
        OnPropertyChanged(nameof(KeyLabel));
        if (AvatarUser is not null && !HasImage)
        {
            AvatarUser.Initials = KeyLabel;
        }
    }

    public ObservableCollection<APEX_M_MessagePerson> People { get; } = [];

    public ObservableCollection<APEX_M_ChatLine> Lines { get; } = [];

    public ObservableCollection<string> PhotoThumbs { get; } = [];

    public ObservableCollection<APEX_M_ChatFile> Files { get; } = [];
}

public partial class APEX_M_MessagePerson : ObservableObject
{
    [ObservableProperty]
    private APEX_M_UserItem user = new();

    [ObservableProperty]
    private bool isAdmin;
}

public partial class APEX_M_ChatLine : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private APEX_M_UserItem? sender;

    [ObservableProperty]
    private string text = string.Empty;

    [ObservableProperty]
    private string timeLabel = string.Empty;

    [ObservableProperty]
    private DateTimeOffset createdAt;

    [ObservableProperty]
    private bool isMine;

    [ObservableProperty]
    private string kind = "text";

    [ObservableProperty]
    private string? image;

    [ObservableProperty]
    private string? fileUrl;

    [ObservableProperty]
    private string? fileName;

    [ObservableProperty]
    private string duration = string.Empty;

    [ObservableProperty]
    private string reactions = string.Empty;

    [ObservableProperty]
    private bool showAvatar = true;

    [ObservableProperty]
    private bool showTail = true;

    [ObservableProperty]
    private bool tight;

    [ObservableProperty]
    private bool isPinned;

    [ObservableProperty]
    private Guid? replyToId;

    [ObservableProperty]
    private string? replyLabel;

    [ObservableProperty]
    private bool isEditing;

    [ObservableProperty]
    private string editText = string.Empty;

    public bool HasFile =>
        !string.IsNullOrWhiteSpace(FileUrl) || !string.IsNullOrWhiteSpace(Image);

    public Material.Icons.MaterialIconKind KindIcon =>
        Kind switch
        {
            "image" => Material.Icons.MaterialIconKind.Image,
            "video" => Material.Icons.MaterialIconKind.Video,
            "file" => Material.Icons.MaterialIconKind.FileOutline,
            "audio" => Material.Icons.MaterialIconKind.Music,
            "voice" => Material.Icons.MaterialIconKind.Microphone,
            "call" => Material.Icons.MaterialIconKind.Phone,
            "link" => Material.Icons.MaterialIconKind.Link,
            _ => Material.Icons.MaterialIconKind.MessageText
        };

    partial void OnKindChanged(string value) => OnPropertyChanged(nameof(KindIcon));

    partial void OnFileUrlChanged(string? value) => OnPropertyChanged(nameof(HasFile));

    partial void OnImageChanged(string? value) => OnPropertyChanged(nameof(HasFile));
}

public partial class APEX_M_ChatFile : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private Guid lineId;

    [ObservableProperty]
    private string? fileName;

    [ObservableProperty]
    private string? publicUrl;

    [ObservableProperty]
    private string fileKind = "file";
}

public partial class APEX_M_GroupPick : ObservableObject
{
    [ObservableProperty]
    private APEX_M_UserItem user = new();

    [ObservableProperty]
    private bool isPicked;

    [ObservableProperty]
    private bool isAdmin;

    [ObservableProperty]
    private bool isMember;
}

public partial class APEX_M_ForwardPick : ObservableObject
{
    [ObservableProperty]
    private APEX_M_MessageThread thread = new();

    [ObservableProperty]
    private bool isPicked;
}
