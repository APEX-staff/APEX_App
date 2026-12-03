using System.Globalization;
using System.Windows.Data;
using APEXApp.Functions;

namespace APEXApp.UITheme.Converter;

public sealed class StringToImage : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        F_Image.ToBitmap(value as string);

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
