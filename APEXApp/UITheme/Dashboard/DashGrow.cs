using System.Windows;
using System.Windows.Media.Animation;
using Microsoft.Expression.Shapes;

namespace APEXApp.UITheme.Dashboard;

public static class DashGrow
{
    public static readonly DependencyProperty HeightToProperty =
        DependencyProperty.RegisterAttached(
            "HeightTo",
            typeof(double),
            typeof(DashGrow),
            new PropertyMetadata(0d, OnHeightTo));

    public static readonly DependencyProperty WidthToProperty =
        DependencyProperty.RegisterAttached(
            "WidthTo",
            typeof(double),
            typeof(DashGrow),
            new PropertyMetadata(0d, OnWidthTo));

    public static readonly DependencyProperty AngleToProperty =
        DependencyProperty.RegisterAttached(
            "AngleTo",
            typeof(double),
            typeof(DashGrow),
            new PropertyMetadata(0d, OnAngleTo));

    public static double GetHeightTo(DependencyObject element) =>
        (double)element.GetValue(HeightToProperty);

    public static void SetHeightTo(DependencyObject element, double value) =>
        element.SetValue(HeightToProperty, value);

    public static double GetWidthTo(DependencyObject element) =>
        (double)element.GetValue(WidthToProperty);

    public static void SetWidthTo(DependencyObject element, double value) =>
        element.SetValue(WidthToProperty, value);

    public static double GetAngleTo(DependencyObject element) =>
        (double)element.GetValue(AngleToProperty);

    public static void SetAngleTo(DependencyObject element, double value) =>
        element.SetValue(AngleToProperty, value);

    private static void OnHeightTo(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is FrameworkElement element)
        {
            Play(element, FrameworkElement.HeightProperty, 0, To(e.NewValue), 720);
        }
    }

    private static void OnWidthTo(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is FrameworkElement element)
        {
            Play(element, FrameworkElement.WidthProperty, 0, To(e.NewValue), 720);
        }
    }

    private static void OnAngleTo(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is Arc arc)
        {
            var from = arc.StartAngle;
            Play(arc, Arc.EndAngleProperty, from, To(e.NewValue), 900);
        }
    }

    private static double To(object value) =>
        value is double number ? Math.Max(0, Math.Round(number, 2)) : 0;

    private static void Play(UIElement element, DependencyProperty property, double from, double to, int ms)
    {
        var anim = new DoubleAnimation(from, to, TimeSpan.FromMilliseconds(ms))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        };
        element.BeginAnimation(property, anim);
    }
}
