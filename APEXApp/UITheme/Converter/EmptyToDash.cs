using System.Globalization;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class EmptyToDash : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        if (value is null)
        {
            return "-";
        }

        if (value is string text)
        {
            return string.IsNullOrWhiteSpace(text) ? "-" : text;
        }

        if (value is DateTimeOffset date)
        {
            return date.ToString(parameter as string ?? "yyyy-MM-dd", culture);
        }

        if (value is DateTime dateTime)
        {
            return dateTime.ToString(parameter as string ?? "yyyy-MM-dd", culture);
        }

        var textValue = value.ToString();
        return string.IsNullOrWhiteSpace(textValue) ? "-" : textValue;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
