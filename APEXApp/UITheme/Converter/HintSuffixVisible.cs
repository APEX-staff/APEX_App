using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class HintSuffixVisible : IMultiValueConverter
{
    public object Convert(object[] values, Type targetType, object parameter, CultureInfo culture)
    {
        var suffix = values.Length > 0 ? values[0] as string : null;
        var text = values.Length > 1 ? values[1] as string : null;
        if (string.IsNullOrEmpty(suffix))
        {
            return Visibility.Collapsed;
        }

        if (!string.IsNullOrEmpty(text) && text.Contains('@'))
        {
            return Visibility.Collapsed;
        }

        return Visibility.Visible;
    }

    public object[] ConvertBack(object value, Type[] targetTypes, object parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
