using System.Linq;
using System.Windows;
using APEXApp.Functions;
using APEXApp.Supabase.Functions;

namespace APEXApp;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        F_ThemeColors.EnsureStore();
        _ = F_AppSetting.LoadAsync();
        F_Lang.Apply(F_Lang.ReadLast());
        var last = F_ThemeColors.ReadLastTheme();
        ApplyTheme(string.IsNullOrWhiteSpace(last) ? "Light" : last);
    }

    protected override void OnSessionEnding(SessionEndingCancelEventArgs e)
    {
        F_Supabase.StopClock();
        base.OnSessionEnding(e);
    }

    public static void ApplyTheme(string theme)
    {
        if (Current is null)
        {
            return;
        }

        var dictionaries = Current.Resources.MergedDictionaries;
        var themeDictionary = dictionaries.FirstOrDefault(static dictionary =>
            dictionary.Source is not null &&
            (dictionary.Source.OriginalString.Contains("LightTheme.xaml", StringComparison.OrdinalIgnoreCase) ||
             dictionary.Source.OriginalString.Contains("DarkTheme.xaml", StringComparison.OrdinalIgnoreCase)));

        var source = F_ThemeColors.IsDark(theme)
            ? "UITheme/DarkTheme.xaml"
            : "UITheme/LightTheme.xaml";

        var replacement = new ResourceDictionary { Source = new Uri(source, UriKind.Relative) };
        if (themeDictionary is null)
        {
            dictionaries.Add(replacement);
        }
        else
        {
            var index = dictionaries.IndexOf(themeDictionary);
            dictionaries[index] = replacement;
        }

        F_ThemeColors.Apply(theme);
        if (Current.MainWindow is MainWindow window)
        {
            window.SetHolidayFx(theme);
        }
    }
}
