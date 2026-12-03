using System.Globalization;
using System.Windows.Data;

namespace APEXApp.UITheme.Converter;

public sealed class EndAngleConverter : IMultiValueConverter
{
    public object Convert(object[] values, Type targetType, object parameter, CultureInfo culture)
    {
        var value = ToDouble(values.Length > 0 ? values[0] : 0);
        var maximum = ToDouble(values.Length > 1 ? values[1] : 100);
        if (maximum <= 0)
        {
            return 0d;
        }

        return Math.Clamp(value / maximum * 360d, 0d, 360d);
    }

    public object[] ConvertBack(object value, Type[] targetTypes, object parameter, CultureInfo culture) =>
        throw new NotSupportedException();

    private static double ToDouble(object? value) =>
        value switch
        {
            double d => d,
            int i => i,
            float f => f,
            decimal m => (double)m,
            _ => 0d
        };
}
