using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class CountToVisible : IValueConverter
{
    public bool Reverse { get; set; }

    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var count = value switch
        {
            int n => n,
            long l => l,
            double d => d,
            _ => 0d
        };
        var visible = count > 0;
        if (Reverse)
        {
            visible = !visible;
        }

        return visible ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
