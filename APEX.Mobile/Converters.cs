using System.Globalization;

namespace APEX.Mobile;

public sealed class InvertBoolConverter : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        value is bool flag ? !flag : true;

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        value is bool flag ? !flag : false;
}

public sealed class MineAlignConverter : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        value is true ? LayoutOptions.End : LayoutOptions.Start;

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

public sealed class MineColorConverter : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var mine = value is true;
        var key = mine ? "ChatBubbleMine" : "ChatBubble";
        return ThemeLookup.ThemeColor(key, mine ? "#E5E5E5" : "#FFFFFF");
    }

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

public sealed class HexColorConverter : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var color = value is string hex && hex.Length > 0 ? Color.FromArgb(hex) : Color.FromArgb("#9CA3AF");
        return new SolidColorBrush(color);
    }

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

public sealed class SegmentBgConverter : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var on = value is true;
        var wantOn = !string.Equals(parameter as string, "off", StringComparison.OrdinalIgnoreCase);
        return ThemeLookup.ThemeColor(on == wantOn ? "ThemeAction" : "ControlBackground", on == wantOn ? "#111111" : "#FFFFFF");
    }

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

public sealed class SegmentFgConverter : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var on = value is true;
        var wantOn = !string.Equals(parameter as string, "off", StringComparison.OrdinalIgnoreCase);
        return ThemeLookup.ThemeColor(
            on == wantOn ? "ThemeActionForeground" : "ControlForeground",
            on == wantOn ? "#F5F5F5" : "#1A1A1A");
    }

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

internal static class ThemeLookup
{
    public static Color ThemeColor(string key, string fallback) =>
        Application.Current?.Resources.TryGetValue(key, out var color) == true && color is Color c
            ? c
            : Color.FromArgb(fallback);
}
