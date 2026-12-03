namespace APEX.Mobile.Services;

public static class ThemeService
{
    public static bool IsDark { get; private set; }

    public static void Load() =>
        Apply(string.Equals(Preferences.Default.Get("apex.theme", "Light"), "Dark", StringComparison.OrdinalIgnoreCase));

    public static void Toggle() => Apply(!IsDark);

    public static void Apply(bool dark)
    {
        IsDark = dark;
        Preferences.Default.Set("apex.theme", dark ? "Dark" : "Light");
        var app = Application.Current;
        if (app is null)
        {
            return;
        }

        var r = app.Resources;
        if (dark)
        {
            Set(r, "BaseBackground", "#3A3A3A");
            Set(r, "BaseForeground", "#F3F3F3");
            Set(r, "BaseBorder", "#4E4E4E");
            Set(r, "ControlBackground", "#2A2A2A");
            Set(r, "ControlForeground", "#F3F3F3");
            Set(r, "ControlForegroundIsEnable", "#8A8A8A");
            Set(r, "ThemeAction", "#FFFFFF");
            Set(r, "ThemeActionForeground", "#1F1F1F");
            Set(r, "Muted", "#B0B0B0");
            Set(r, "ChatBubble", "#2A2A2A");
            Set(r, "ChatBubbleMine", "#1F1F1F");
            Set(r, "Red", "#C62828");
        }
        else
        {
            Set(r, "BaseBackground", "#F3F3F3");
            Set(r, "BaseForeground", "#1A1A1A");
            Set(r, "BaseBorder", "#E5E5E5");
            Set(r, "ControlBackground", "#FFFFFF");
            Set(r, "ControlForeground", "#1A1A1A");
            Set(r, "ControlForegroundIsEnable", "#9A9A9A");
            Set(r, "ThemeAction", "#111111");
            Set(r, "ThemeActionForeground", "#F5F5F5");
            Set(r, "Muted", "#9A9A9A");
            Set(r, "ChatBubble", "#FFFFFF");
            Set(r, "ChatBubbleMine", "#E5E5E5");
            Set(r, "Red", "#C62828");
        }

        PaintShell();
    }

    public static void PaintShell()
    {
        if (Application.Current?.Windows.Count is not > 0)
        {
            return;
        }

        if (Application.Current.Windows[0].Page is not Shell shell)
        {
            return;
        }

        Color C(string key, string fallback)
        {
            var resources = Application.Current?.Resources;
            return resources is not null && resources.TryGetValue(key, out var value) && value is Color color
                ? color
                : Color.FromArgb(fallback);
        }

        var bg = C("BaseBackground", "#F3F3F3");
        var fg = C("BaseForeground", "#1A1A1A");
        var card = C("ControlBackground", "#FFFFFF");
        var muted = C("Muted", "#9A9A9A");
        var action = C("ThemeAction", "#111111");
        shell.BackgroundColor = bg;
        Shell.SetBackgroundColor(shell, bg);
        Shell.SetForegroundColor(shell, fg);
        Shell.SetTabBarBackgroundColor(shell, card);
        Shell.SetTabBarForegroundColor(shell, action);
        Shell.SetTabBarTitleColor(shell, fg);
        Shell.SetTabBarUnselectedColor(shell, muted);
    }

    private static void Set(ResourceDictionary r, string key, string hex) =>
        r[key] = Color.FromArgb(hex);
}
