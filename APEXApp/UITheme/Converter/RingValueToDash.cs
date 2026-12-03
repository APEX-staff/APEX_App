using System.Globalization;
using System.Windows.Data;
using System.Windows.Media;

namespace APEXApp.UITheme.Converter;

public sealed class RingValueToDash : IMultiValueConverter
{
    public object Convert(object[] values, Type targetType, object parameter, CultureInfo culture)
    {
        var percent = ToDouble(values.Length > 0 ? values[0] : 0);
        var thickness = values.Length > 1 ? ToDouble(values[1]) : 3;
        if (thickness <= 0)
        {
            thickness = 3;
        }

        const double size = 24;
        const double margin = 2;
        var radius = size / 2 - margin - thickness / 2;
        if (radius <= 0)
        {
            radius = 1;
        }

        var circumference = 2 * Math.PI * radius;
        var ratio = Math.Clamp(percent, 0, 100) / 100;
        return new DoubleCollection { ratio * circumference, circumference };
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
