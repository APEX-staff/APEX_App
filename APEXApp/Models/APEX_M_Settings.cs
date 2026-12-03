using System.Collections.ObjectModel;
using APEXApp.Functions;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Settings : ObservableObject
{
    public ObservableCollection<string> Themes { get; } = new(F_ThemeColors.ListNames());

    public ObservableCollection<string> Languages { get; } = ["English", "Tiếng Việt", "日本語"];

    public ObservableCollection<string> Roles { get; } = [];

    public ObservableCollection<APEX_M_UserItem> Accounts { get; } = [];

    [ObservableProperty]
    private string selectedTheme = "Light";

    [ObservableProperty]
    private string selectedLanguage = "English";

    [ObservableProperty]
    private string? selectedRole;

    [ObservableProperty]
    private APEX_M_UserItem? selectedAccount;

    public const string AccountPrimary = "Primary (cvecpplwoduujrvoduku)";
    public const string AccountSecondary = "Secondary (enmhmvlngohnyjyqcuvn)";

    public ObservableCollection<string> SupabaseAccounts { get; } =
    [
        AccountSecondary,
        AccountPrimary
    ];

    [ObservableProperty]
    private string selectedSupabaseAccount =
#if DEBUG
        AccountSecondary;
#else
        AccountPrimary;
#endif

    [ObservableProperty]
    private bool isOpen;
}
