using System.Globalization;
using System.Windows.Data;

namespace APEXApp.UITheme.Dashboard;

public sealed class DashBarWidthConverter : IMultiValueConverter
{
    public object Convert(object[] values, Type targetType, object parameter, CultureInfo culture)
    {
        var ratio = ToDouble(values.Length > 0 ? values[0] : 0);
        var track = ToDouble(values.Length > 1 ? values[1] : 0);
        if (track <= 0)
        {
            return 0d;
        }

        return Math.Max(2d, Math.Clamp(ratio, 0, 1) * track);
    }

    public object[] ConvertBack(object value, Type[] targetTypes, object parameter, CultureInfo culture) =>
        throw new NotSupportedException();

    private static double ToDouble(object? value) =>
        value switch
        {
            double d => d,
            int i => i,
            float f => f,
            _ => 0d
        };
}
