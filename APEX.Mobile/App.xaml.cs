using APEX.Mobile.Services;
using APEX.Mobile.Views;

namespace APEX.Mobile;

public partial class App : Application
{
    public static IServiceProvider Services { get; private set; } = default!;

    public App(IServiceProvider services)
    {
        InitializeComponent();
        Services = services;
        ThemeService.Load();
    }

    protected override Window CreateWindow(IActivationState? activationState)
    {
        try
        {
            return new Window(RootPage());
        }
        catch
        {
            return new Window(Services.GetRequiredService<LoginPage>());
        }
    }

    public static void ShowShell()
    {
        SetRoot(Services.GetRequiredService<AppShell>());
        ThemeService.PaintShell();
    }

    public static void ShowLogin() => SetRoot(Services.GetRequiredService<LoginPage>());

    private static Page RootPage() =>
        Services.GetRequiredService<AppSession>().IsLoggedIn
            ? Services.GetRequiredService<AppShell>()
            : Services.GetRequiredService<LoginPage>();

    private static void SetRoot(Page page)
    {
        if (Current?.Windows.Count > 0)
        {
            Current.Windows[0].Page = page;
        }
    }
}
