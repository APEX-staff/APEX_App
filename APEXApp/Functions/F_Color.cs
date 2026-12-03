using System.Windows.Media;

namespace APEXApp.Functions;

public static class F_Color
{
    public static IReadOnlyList<SolidColorBrush> CreateBackgroundsWhiteText(int count = 100)
    {
        var list = new List<SolidColorBrush>(count);
        for (var i = 0; i < count; i++)
        {
            var hue = i * 360.0 / count;
            list.Add(CreateFrozenBrush(FromHsl(hue, 0.58, 0.36)));
        }

        return list;
    }

    public static IReadOnlyList<SolidColorBrush> CreateBackgroundsBlackText(int count = 100)
    {
        var list = new List<SolidColorBrush>(count);
        for (var i = 0; i < count; i++)
        {
            var hue = i * 360.0 / count;
            list.Add(CreateFrozenBrush(FromHsl(hue, 0.48, 0.82)));
        }

        return list;
    }

    private static readonly Dictionary<int, SolidColorBrush> _taskStatusBrushes = new()
    {
        [0] = CreateFrozenBrush(Color.FromRgb(21, 128, 61)),
        [1] = CreateFrozenBrush(Color.FromRgb(34, 197, 94)),
        [2] = CreateFrozenBrush(Color.FromRgb(126, 34, 206)),
        [3] = CreateFrozenBrush(Color.FromRgb(194, 65, 12)),
        [4] = CreateFrozenBrush(Color.FromRgb(29, 78, 216)),
        [5] = CreateFrozenBrush(Color.FromRgb(220, 38, 38))
    };

    public static event Action? TaskStatusColorChanged;

    public static SolidColorBrush ForTaskStatus(int status) =>
        _taskStatusBrushes.TryGetValue(status, out var brush) ? brush : CreateFrozenBrush(Color.FromRgb(156, 163, 175));

    public static void SetTaskStatusColor(int status, Color color)
    {
        _taskStatusBrushes[status] = CreateFrozenBrush(color);
        TaskStatusColorChanged?.Invoke();
    }

    public static SolidColorBrush ForPerformance(double value) =>
        value switch
        {
            <= 0 => CreateFrozenBrush(Color.FromRgb(156, 163, 175)),
            <= 30 => CreateFrozenBrush(Color.FromRgb(220, 38, 38)),
            <= 70 => CreateFrozenBrush(Color.FromRgb(234, 88, 12)),
            <= 100 => CreateFrozenBrush(Color.FromRgb(29, 78, 216)),
            _ => CreateFrozenBrush(Color.FromRgb(21, 128, 61))
        };

    public static SolidColorBrush PickWhite(IReadOnlyList<SolidColorBrush> whiteText, int index)
    {
        if (whiteText.Count == 0)
        {
            return CreateFrozenBrush(Colors.Gray);
        }

        return whiteText[Math.Abs(index) % whiteText.Count];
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

    private static Color FromHsl(double hue, double saturation, double lightness)
    {
        hue = (hue % 360 + 360) % 360;
        var c = (1 - Math.Abs(2 * lightness - 1)) * saturation;
        var x = c * (1 - Math.Abs(hue / 60 % 2 - 1));
        var m = lightness - c / 2;
        double r, g, b;
        if (hue < 60)
        {
            (r, g, b) = (c, x, 0);
        }
        else if (hue < 120)
        {
            (r, g, b) = (x, c, 0);
        }
        else if (hue < 180)
        {
            (r, g, b) = (0, c, x);
        }
        else if (hue < 240)
        {
            (r, g, b) = (0, x, c);
        }
        else if (hue < 300)
        {
            (r, g, b) = (x, 0, c);
        }
        else
        {
            (r, g, b) = (c, 0, x);
        }

        byte ToByte(double v) => (byte)Math.Clamp((v + m) * 255, 0, 255);
        return Color.FromRgb(ToByte(r), ToByte(g), ToByte(b));
    }
}
