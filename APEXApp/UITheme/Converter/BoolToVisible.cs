using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class BoolToVisible : IValueConverter
{
    public bool Reverse { get; set; }

    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var flag = value is true;
        if (Reverse)
        {
            flag = !flag;
        }

        return flag ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var visible = value is Visibility.Visible;
        return Reverse ? !visible : visible;
    }
}
