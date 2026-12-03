using System.Collections.ObjectModel;
using System.Windows.Media;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_ProjectItem : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private string? name;

    [ObservableProperty]
    private string? key;

    [ObservableProperty]
    private string? number;

    [ObservableProperty]
    private int memberCount;

    public ObservableCollection<APEX_M_UserItem> Members { get; } = [];

    public bool HasMembers => Members.Count > 0;

    [ObservableProperty]
    private string? description;

    [ObservableProperty]
    private string? revitVersion;

    [ObservableProperty]
    private DateTimeOffset? createdAt;

    [ObservableProperty]
    private string? image;

    [ObservableProperty]
    private string initials = "?";

    [ObservableProperty]
    private bool hasImage;

    [ObservableProperty]
    private Brush avatarBackground = Brushes.Gray;

    [ObservableProperty]
    private Brush avatarForeground = Brushes.White;

    [ObservableProperty]
    private string? layout;

    [ObservableProperty]
    private bool hasMenu;

    [ObservableProperty]
    private bool isRowBusy;

    public bool ShowMenuButton => HasMenu && !IsRowBusy;

    public bool IsDeleted =>
        string.Equals(Layout, "delete", StringComparison.OrdinalIgnoreCase);

    public bool IsTimesheet =>
        string.Equals(Layout, "timesheet", StringComparison.OrdinalIgnoreCase);

    public string Title
    {
        get
        {
            var name = string.IsNullOrWhiteSpace(Name) ? "" : Name.Trim();
            if (IsTimesheet)
            {
                return string.IsNullOrWhiteSpace(name) ? "-" : name;
            }
            var key = Key?.Trim();
            var hasKey = !string.IsNullOrWhiteSpace(key) && key != "-";
            if (!hasKey)
            {
                return string.IsNullOrWhiteSpace(name) ? "-" : name;
            }

            return string.IsNullOrWhiteSpace(name) ? (key ?? "-") : key + " - " + name;
        }
    }

    public string GroupTitle
    {
        get
        {
            var name = string.IsNullOrWhiteSpace(Name) ? "" : Name.Trim();
            var key = Key?.Trim();
            var hasKey = !string.IsNullOrWhiteSpace(key) && key != "-";

            var revit = RevitVersion?.Trim();
            var hasRevit = !string.IsNullOrWhiteSpace(revit) && revit != "-";
            string? formattedRevit = null;
            if (hasRevit)
            {
                formattedRevit = revit!.StartsWith("R", StringComparison.OrdinalIgnoreCase)
                    ? "R" + revit[1..].Trim()
                    : "R" + revit;
            }

            if (IsTimesheet)
            {
                if (!string.IsNullOrWhiteSpace(formattedRevit))
                {
                    return string.IsNullOrWhiteSpace(name) ? formattedRevit : formattedRevit + " - " + name;
                }
                return string.IsNullOrWhiteSpace(name) ? "-" : name;
            }

            var parts = new List<string>(3);
            if (!string.IsNullOrWhiteSpace(formattedRevit))
            {
                parts.Add(formattedRevit);
            }
            if (hasKey)
            {
                parts.Add(key!);
            }
            if (!string.IsNullOrWhiteSpace(name) && name != "-")
            {
                parts.Add(name);
            }

            return parts.Count > 0 ? string.Join(" - ", parts) : "-";
        }
    }

    public override string ToString() => Title;

    partial void OnNameChanged(string? value)
    {
        OnPropertyChanged(nameof(Title));
        OnPropertyChanged(nameof(GroupTitle));
    }

    partial void OnKeyChanged(string? value)
    {
        OnPropertyChanged(nameof(Title));
        OnPropertyChanged(nameof(GroupTitle));
    }

    partial void OnRevitVersionChanged(string? value)
    {
        OnPropertyChanged(nameof(GroupTitle));
    }

    partial void OnLayoutChanged(string? value)
    {
        OnPropertyChanged(nameof(IsDeleted));
        OnPropertyChanged(nameof(IsTimesheet));
        OnPropertyChanged(nameof(Title));
        OnPropertyChanged(nameof(GroupTitle));
    }

    partial void OnHasMenuChanged(bool value) => OnPropertyChanged(nameof(ShowMenuButton));

    public void SetMembers(IEnumerable<APEX_M_UserItem> users)
    {
        Members.Clear();
        foreach (var user in users)
        {
            Members.Add(user);
        }

        MemberCount = Members.Count;
        OnPropertyChanged(nameof(HasMembers));
    }

    partial void OnIsRowBusyChanged(bool value) => OnPropertyChanged(nameof(ShowMenuButton));
}
