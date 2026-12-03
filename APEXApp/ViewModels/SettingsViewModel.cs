using System.ComponentModel;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class SettingsViewModel : ObservableObject
{
    private bool _restoringTheme;
    private bool _restoringLanguage;
    [ObservableProperty]
    private APEX_M_Settings model = new();

    [ObservableProperty]
    private APEX_M app = new();

    public SettingsViewModel()
    {
        HookModel(null, Model);
    }

    public void Bind(APEX_M app, APEX_M_Settings model)
    {
        App = app;
        Model = model;
        F_ThemeColors.SyncThemes(Model.Themes, App.CanManageAdmins);
        ShowTheme(Model);
        ShowLanguage(Model);
        System.Windows.Application.Current?.Dispatcher.BeginInvoke(() => ShowTheme(Model));
        ApplyAccount(model.SelectedAccount);
    }

    private void ShowTheme(APEX_M_Settings settings)
    {
        var pick = PickTheme(settings);
        _restoringTheme = true;
        settings.SelectedTheme = string.Empty;
        settings.SelectedTheme = pick;
        _restoringTheme = false;
        if (!string.IsNullOrWhiteSpace(pick))
        {
            global::APEXApp.App.ApplyTheme(pick);
        }
    }

    private void ShowLanguage(APEX_M_Settings settings)
    {
        _restoringLanguage = true;
        settings.SelectedLanguage = F_Lang.Display(F_Lang.Code);
        _restoringLanguage = false;
    }

    private static string PickTheme(APEX_M_Settings settings)
    {
        var saved = F_ThemeColors.HasSavedTheme() ? F_ThemeColors.ReadLastTheme() : "Light";
        return settings.Themes.FirstOrDefault(item => string.Equals(item, saved, StringComparison.OrdinalIgnoreCase))
            ?? settings.Themes.FirstOrDefault(item => string.Equals(item, "Light", StringComparison.OrdinalIgnoreCase))
            ?? "Light";
    }

    partial void OnModelChanged(APEX_M_Settings? oldValue, APEX_M_Settings newValue) =>
        HookModel(oldValue, newValue);

    [RelayCommand]
    private void ExportTheme()
    {
        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            Filter = "Theme JSON|*.json",
            FileName = "theme-" + Model.SelectedTheme.Replace(' ', '-').ToLowerInvariant() + ".json"
        };
        if (dialog.ShowDialog() == true)
        {
            F_ThemeColors.ExportTo(dialog.FileName, Model.SelectedTheme);
        }
    }

    [RelayCommand]
    private void ImportTheme()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Filter = "Theme JSON|*.json"
        };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        try
        {
            var theme = F_ThemeColors.ImportFrom(dialog.FileName, Model.SelectedTheme);
            F_ThemeColors.SyncThemes(Model.Themes, App.CanManageAdmins);
            if (string.Equals(Model.SelectedTheme, theme, StringComparison.OrdinalIgnoreCase))
            {
                global::APEXApp.App.ApplyTheme(theme);
            }
            else
            {
                Model.SelectedTheme = theme;
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand(CanExecute = nameof(CanPickAvatar))]
    private async Task PickAvatarAsync(CancellationToken cancellationToken)
    {
        if (App.CurrentUser is not { } user)
        {
            return;
        }

        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Filter = "Images|*.png;*.jpg;*.jpeg;*.webp;*.bmp"
        };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        var bytes = F_Image.ToPngBytes(dialog.FileName);
        if (bytes is null || bytes.Length == 0)
        {
            return;
        }

        try
        {
            var url = await F_Supabase.PutBytesAsync(
                F_Supabase.BucketUser,
                user.Id.ToString("N") + "/avatar.png",
                bytes,
                "image/png",
                cancellationToken);
            user.Image = url;
            user.HasImage = true;
            await F_Supabase.PatchUserAsync(user.Id, new Dictionary<string, object?>
            {
                ["image"] = url,
                ["update_by_id"] = user.Id
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private bool CanPickAvatar() => App.CurrentUser is not null;

    private bool _applyingAccount;

    private void ApplyAccount(APEX_M_UserItem? user)
    {
        if (user is null || _applyingAccount)
        {
            return;
        }

        _applyingAccount = true;
        try
        {
            if (IsDefaultAccount(user)
                && !user.Roles.Any(role =>
                    string.Equals(F_Permission.NormalizeRole(role), "AdminApp", StringComparison.OrdinalIgnoreCase)))
            {
                user.Roles.Add("AdminApp");
                user.IsAdminApp = true;
                user.IsAdminGroup = true;
            }

            App.CurrentUser = user;
            F_Live.UseUser(user.Id);
            _ = F_Supabase.MarkMachineOnAsync(user.Id);
            App.Settings.Roles.Clear();
            foreach (var role in user.Roles)
            {
                App.Settings.Roles.Add(role);
            }

            if (user.Roles.Count == 0 && !string.IsNullOrWhiteSpace(user.UserRole))
            {
                App.Settings.Roles.Add(F_Permission.NormalizeRole(user.UserRole));
            }

            App.Settings.SelectedRole = IsDefaultAccount(user)
                ? "AdminApp"
                : F_Permission.PrimaryRole(App.Settings.Roles);
            F_Permission.Apply(App, App.Settings.SelectedRole);
        }
        finally
        {
            _applyingAccount = false;
        }
    }

    private static bool IsDefaultAccount(APEX_M_UserItem user) =>
        string.Equals(user.Email, "khanh.nguyen@rincovitch.com.au", StringComparison.OrdinalIgnoreCase)
        || (!string.IsNullOrWhiteSpace(user.Name)
            && user.Name.Contains("Khanh", StringComparison.OrdinalIgnoreCase));

    public bool CanSwitchSupabaseAccount
    {
        get
        {
#if DEBUG
            return App.OperatorIsAdminApp || App.CanManageAdmins || (App.CurrentUser?.IsAdminApp ?? false);
#else
            return false;
#endif
        }
    }

    public Func<Task>? OnAccountSwitchedAsync { get; set; }

    partial void OnAppChanged(APEX_M? oldValue, APEX_M newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnAppPropertyChanged;
        }

        newValue.PropertyChanged += OnAppPropertyChanged;
        PickAvatarCommand.NotifyCanExecuteChanged();
        OnPropertyChanged(nameof(CanSwitchSupabaseAccount));
    }

    private void OnAppPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M.CurrentUser)
            || e.PropertyName == nameof(APEX_M.OperatorIsAdminApp)
            || e.PropertyName == nameof(APEX_M.CanManageAdmins))
        {
            PickAvatarCommand.NotifyCanExecuteChanged();
            OnPropertyChanged(nameof(CanSwitchSupabaseAccount));
        }
    }

    private void HookModel(APEX_M_Settings? oldValue, APEX_M_Settings newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnModelPropertyChanged;
        }

        newValue.PropertyChanged += OnModelPropertyChanged;
    }

    private void OnModelPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (sender is not APEX_M_Settings settings)
        {
            return;
        }

        if (e.PropertyName == nameof(APEX_M_Settings.SelectedTheme))
        {
            if (_restoringTheme)
            {
                return;
            }

            if (string.IsNullOrWhiteSpace(settings.SelectedTheme))
            {
                System.Windows.Application.Current?.Dispatcher.BeginInvoke(() => ShowTheme(settings));
                return;
            }

            global::APEXApp.App.ApplyTheme(settings.SelectedTheme);
        }
        else if (e.PropertyName == nameof(APEX_M_Settings.SelectedLanguage))
        {
            if (_restoringLanguage)
            {
                return;
            }

            F_Lang.Apply(F_Lang.CodeOf(settings.SelectedLanguage));
        }
        else if (e.PropertyName == nameof(APEX_M_Settings.SelectedAccount))
        {
            ApplyAccount(settings.SelectedAccount);
        }
        else if (e.PropertyName == nameof(APEX_M_Settings.SelectedRole))
        {
            if (_applyingAccount)
            {
                return;
            }

            F_Permission.Apply(App, settings.SelectedRole);
        }
        else if (e.PropertyName == nameof(APEX_M_Settings.SelectedSupabaseAccount))
        {
            var isPrimary = settings.SelectedSupabaseAccount?.Contains("Primary") == true;
            F_Supabase.SetAccount(isPrimary);
            if (OnAccountSwitchedAsync is not null)
            {
                _ = OnAccountSwitchedAsync.Invoke();
            }
            F_Toast.Push(App, $"Switched to {(isPrimary ? "Primary" : "Secondary")} Supabase account.");
        }
    }
}
