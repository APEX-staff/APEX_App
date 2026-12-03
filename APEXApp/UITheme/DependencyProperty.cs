using System.Windows;
using Material.Icons;
using Microsoft.Expression.Media;

namespace APEXApp.UITheme;

public static class ThemeProperties
{
  #region Icon

  public static readonly DependencyProperty IconKindProperty =
      DependencyProperty.RegisterAttached(
          "IconKind",
          typeof(MaterialIconKind?),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetIconKind(DependencyObject element, MaterialIconKind? value) =>
      element.SetValue(IconKindProperty, value);

  public static MaterialIconKind? GetIconKind(DependencyObject element) =>
      (MaterialIconKind?)element.GetValue(IconKindProperty);

  public static readonly DependencyProperty IconWidthProperty =
      DependencyProperty.RegisterAttached(
          "IconWidth",
          typeof(double),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(24.0, FrameworkPropertyMetadataOptions.Inherits | FrameworkPropertyMetadataOptions.AffectsMeasure));

  public static void SetIconWidth(DependencyObject element, double value) =>
      element.SetValue(IconWidthProperty, value);

  public static double GetIconWidth(DependencyObject element) =>
      (double)element.GetValue(IconWidthProperty);

  public static readonly DependencyProperty IconHeightProperty =
      DependencyProperty.RegisterAttached(
          "IconHeight",
          typeof(double),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(24.0, FrameworkPropertyMetadataOptions.Inherits | FrameworkPropertyMetadataOptions.AffectsMeasure));

  public static void SetIconHeight(DependencyObject element, double value) =>
      element.SetValue(IconHeightProperty, value);

  public static double GetIconHeight(DependencyObject element) =>
      (double)element.GetValue(IconHeightProperty);

  public static readonly DependencyProperty IconKindTrueProperty =
      DependencyProperty.RegisterAttached(
          "IconKindTrue",
          typeof(MaterialIconKind?),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetIconKindTrue(DependencyObject element, MaterialIconKind? value) =>
      element.SetValue(IconKindTrueProperty, value);

  public static MaterialIconKind? GetIconKindTrue(DependencyObject element) =>
      (MaterialIconKind?)element.GetValue(IconKindTrueProperty);

  public static readonly DependencyProperty IconKindFalseProperty =
      DependencyProperty.RegisterAttached(
          "IconKindFalse",
          typeof(MaterialIconKind?),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetIconKindFalse(DependencyObject element, MaterialIconKind? value) =>
      element.SetValue(IconKindFalseProperty, value);

  public static MaterialIconKind? GetIconKindFalse(DependencyObject element) =>
      (MaterialIconKind?)element.GetValue(IconKindFalseProperty);

  #endregion

  #region Spinner

  public static readonly DependencyProperty IsSpinnerProperty =
      DependencyProperty.RegisterAttached(
          "IsSpinner",
          typeof(bool),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(false, FrameworkPropertyMetadataOptions.AffectsRender | FrameworkPropertyMetadataOptions.AffectsMeasure));

  public static void SetIsSpinner(DependencyObject element, bool value) =>
      element.SetValue(IsSpinnerProperty, value);

  public static bool GetIsSpinner(DependencyObject element) =>
      (bool)element.GetValue(IsSpinnerProperty);

  public static readonly DependencyProperty SpinnerThicknessProperty =
      DependencyProperty.RegisterAttached(
          "SpinnerThickness",
          typeof(double),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(3.0, FrameworkPropertyMetadataOptions.AffectsRender | FrameworkPropertyMetadataOptions.Inherits));

  public static void SetSpinnerThickness(DependencyObject element, double value) =>
      element.SetValue(SpinnerThicknessProperty, value);

  public static double GetSpinnerThickness(DependencyObject element) =>
      (double)element.GetValue(SpinnerThicknessProperty);

  public static readonly DependencyProperty IsPixelProperty =
      DependencyProperty.RegisterAttached(
          "IsPixel",
          typeof(bool),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(true, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetIsPixel(DependencyObject element, bool value) =>
      element.SetValue(IsPixelProperty, value);

  public static bool GetIsPixel(DependencyObject element) =>
      (bool)element.GetValue(IsPixelProperty);

  public static readonly DependencyProperty SpinnerUnitProperty =
      DependencyProperty.RegisterAttached(
          "SpinnerUnit",
          typeof(UnitType),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(UnitType.Pixel, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetSpinnerUnit(DependencyObject element, UnitType value) =>
      element.SetValue(SpinnerUnitProperty, value);

  public static UnitType GetSpinnerUnit(DependencyObject element) =>
      (UnitType)element.GetValue(SpinnerUnitProperty);

  #endregion

  #region Corner

  public static readonly DependencyProperty CornerRadiusProperty =
      DependencyProperty.RegisterAttached(
          "CornerRadius",
          typeof(CornerRadius),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(new CornerRadius(4), FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetCornerRadius(DependencyObject element, CornerRadius value) =>
      element.SetValue(CornerRadiusProperty, value);

  public static CornerRadius GetCornerRadius(DependencyObject element) =>
      (CornerRadius)element.GetValue(CornerRadiusProperty);

  #endregion

  #region Hint

  public static readonly DependencyProperty HintProperty =
      DependencyProperty.RegisterAttached(
          "Hint",
          typeof(string),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(string.Empty, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetHint(DependencyObject element, string value) =>
      element.SetValue(HintProperty, value);

  public static string GetHint(DependencyObject element) =>
      (string)element.GetValue(HintProperty);

  public static readonly DependencyProperty HintSuffixProperty =
      DependencyProperty.RegisterAttached(
          "HintSuffix",
          typeof(string),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(string.Empty, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetHintSuffix(DependencyObject element, string value) =>
      element.SetValue(HintSuffixProperty, value);

  public static string GetHintSuffix(DependencyObject element) =>
      (string)element.GetValue(HintSuffixProperty);

  public static readonly DependencyProperty ContentFalseProperty =
      DependencyProperty.RegisterAttached(
          "ContentFalse",
          typeof(string),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(string.Empty, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetContentFalse(DependencyObject element, string value) =>
      element.SetValue(ContentFalseProperty, value);

  public static string GetContentFalse(DependencyObject element) =>
      (string)element.GetValue(ContentFalseProperty);

  public static readonly DependencyProperty ContentTrueProperty =
      DependencyProperty.RegisterAttached(
          "ContentTrue",
          typeof(string),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(string.Empty, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetContentTrue(DependencyObject element, string value) =>
      element.SetValue(ContentTrueProperty, value);

  public static string GetContentTrue(DependencyObject element) =>
      (string)element.GetValue(ContentTrueProperty);

  #endregion

  #region Badge

  public static readonly DependencyProperty BadgeCountProperty =
      DependencyProperty.RegisterAttached(
          "BadgeCount",
          typeof(int),
          typeof(ThemeProperties),
          new FrameworkPropertyMetadata(0, FrameworkPropertyMetadataOptions.AffectsRender));

  public static void SetBadgeCount(DependencyObject element, int value) =>
      element.SetValue(BadgeCountProperty, value);

  public static int GetBadgeCount(DependencyObject element) =>
      (int)element.GetValue(BadgeCountProperty);

  #endregion
}
