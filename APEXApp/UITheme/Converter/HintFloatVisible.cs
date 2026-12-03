using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class HintFloatVisible : IMultiValueConverter
{
    public object Convert(object[] values, Type targetType, object parameter, CultureInfo culture)
    {
        var hint = values.Length > 0 ? values[0] as string : null;
        var text = values.Length > 1 ? values[1] as string : null;
        var hasHint = !string.IsNullOrWhiteSpace(hint);
        var hasText = !string.IsNullOrWhiteSpace(text);
        return hasHint && hasText ? Visibility.Visible : Visibility.Collapsed;
    }

    public object[] ConvertBack(object value, Type[] targetTypes, object parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
