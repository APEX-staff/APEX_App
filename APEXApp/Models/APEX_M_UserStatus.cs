using System.Windows.Media;
using APEXApp.Functions;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_UserStatus : ObservableObject
{
    public string Code { get; }

    public string LangKey { get; }

    public string Tip => F_Lang.Get(LangKey);

    [ObservableProperty]
    private SolidColorBrush color;

    private APEX_M_UserStatus(string code, string langKey, Color color)
    {
        Code = code;
        LangKey = langKey;
        this.color = CreateFrozenBrush(color);
    }

    static APEX_M_UserStatus()
    {
        F_Lang.Changed += () =>
        {
            foreach (var status in All)
            {
                status.OnPropertyChanged(nameof(Tip));
            }
        };
    }

    public static APEX_M_UserStatus Free { get; } = new("Free", "L.Free", System.Windows.Media.Color.FromRgb(46, 125, 50));

    public static APEX_M_UserStatus Busy { get; } = new("Busy", "L.Busy", System.Windows.Media.Color.FromRgb(198, 40, 40));

    public static APEX_M_UserStatus Leave { get; } = new("Leave", "L.UserLeave", System.Windows.Media.Color.FromRgb(251, 140, 0));

    public static APEX_M_UserStatus Offline { get; } = new("Offline", "L.Offline", System.Windows.Media.Color.FromRgb(96, 125, 139));

    public static APEX_M_UserStatus Delete { get; } = new("Delete", "L.Delete", System.Windows.Media.Color.FromRgb(97, 97, 97));

    public static IReadOnlyList<APEX_M_UserStatus> All { get; } = [Free, Busy, Leave, Offline, Delete];

    public static APEX_M_UserStatus FromCode(string? code) =>
        All.FirstOrDefault(status => status.Code.Equals(code, StringComparison.OrdinalIgnoreCase)) ?? Free;

    public static void SetStatusColor(string code, Color newColor)
    {
        var target = FromCode(code);
        if (target is not null)
        {
            target.Color = CreateFrozenBrush(newColor);
        }
    }

    private static SolidColorBrush CreateFrozenBrush(Color color)
    {
        var brush = new SolidColorBrush(color);
        if (brush.CanFreeze)
        {
            brush.Freeze();
        }

        return brush;
    }
}
