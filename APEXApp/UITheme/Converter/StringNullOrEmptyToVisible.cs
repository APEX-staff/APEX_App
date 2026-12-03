using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class StringNullOrEmptyToVisible : IValueConverter
{
    public bool Reverse { get; set; }

    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var isEmpty = value is null || value is string text && string.IsNullOrWhiteSpace(text);
        var visible = Reverse ? isEmpty : !isEmpty;
        return visible ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        throw new NotSupportedException();
    }
}
