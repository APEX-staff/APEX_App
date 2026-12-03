using System.Globalization;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class EqualsToBool : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        string.Equals(value as string, parameter as string, StringComparison.OrdinalIgnoreCase);

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        if (value is true)
        {
            return parameter as string ?? "";
        }

        return Binding.DoNothing;
    }
}
