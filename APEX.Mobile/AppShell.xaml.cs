using APEX.Mobile.Services;
using APEX.Mobile.Views;

namespace APEX.Mobile;

public partial class AppShell : Shell
{
    public AppShell()
    {
        InitializeComponent();
        Routing.RegisterRoute("chat", typeof(ChatPage));
        Routing.RegisterRoute("assign", typeof(AssignPage));
        ThemeService.PaintShell();
    }
}
