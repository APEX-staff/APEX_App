using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;

namespace APEXApp.Functions;

public static class F_ThemeColors
{
    private static readonly string[] ColorKeys =
    [
        "BaseBackground", "BaseForeground", "BaseBorder", "PopupBorder", "TableRowBackground",
        "ControlBackground", "ControlForeground", "ControlBorder",
        "ControlBackgroundHover", "ControlForegroundHover", "ControlBorderHover",
        "ControlBackgroundIsEnable", "ControlForegroundIsEnable", "ControlBorderIsEnable",
        "ControlBackgroundIsCheck", "ControlForegroundIsCheck", "ControlBorderIsCheck",
        "ThemeActionBackground", "ThemeActionForeground", "ThemeActionBorder",
        "ThemeActionBackgroundHover", "ThemeActionForegroundHover", "ThemeActionBorderHover",
        "ThemeActionBackgroundIsEnable", "ThemeActionForegroundIsEnable", "ThemeActionBorderIsEnable",
        "OverlayBackground", "BadgeBackground", "BadgeForeground",
        "StatusNewForeground", "StatusStartForeground", "StatusCheckForeground",
        "StatusRecheckForeground", "StatusCompleteForeground", "StatusHoldForeground",
        "ChatBubbleBackground", "ChatBubbleMineBackground", "SnackbarBackground", "SnackbarForeground",
        "MsgMuted", "MsgRowHover", "MsgRowSelected", "MsgTag", "MsgAccentSoft",
        "RedBackground", "RedForeground", "RedBorder",
        "RedBackgroundHover", "RedForegroundHover", "RedBorderHover",
        "RedBackgroundIsEnable", "RedForegroundIsEnable", "RedBorderIsEnable",
        "SpinnerAccent", "SpinnerTrack"
    ];

    public static string Folder =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "APEXApp");

    public static string LastThemePath => Path.Combine(Folder, "last-theme.txt");

    public static string IndexPath => Path.Combine(Folder, "themes.json");

    public static string FileFor(string theme)
    {
        var name = NormalizeName(theme);
        if (string.Equals(name, "Dark", StringComparison.OrdinalIgnoreCase))
        {
            return Path.Combine(Folder, "theme-dark.json");
        }

        if (string.Equals(name, "Light", StringComparison.OrdinalIgnoreCase))
        {
            return Path.Combine(Folder, "theme-light.json");
        }

        return Path.Combine(Folder, "theme-" + Slug(name) + ".json");
    }

    public static bool IsDark(string? theme)
    {
        var name = NormalizeName(theme);
        if (string.Equals(name, "Dark", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return name.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Any(part => string.Equals(part, "Dark", StringComparison.OrdinalIgnoreCase));
    }

    public static IReadOnlyList<string> ListNames(bool includeHidden = false)
    {
        EnsureStore();
        var names = new List<string> { "Light", "Dark", "Spring", "Summer", "Autumn", "Winter Dark" };
        foreach (var extra in ReadIndex())
        {
            if (names.Any(item => string.Equals(item, extra, StringComparison.OrdinalIgnoreCase)))
            {
                continue;
            }

            names.Add(extra);
        }

        foreach (var holiday in F_Holiday.VisibleNames(includeHidden))
        {
            if (!names.Any(item => string.Equals(item, holiday, StringComparison.OrdinalIgnoreCase)))
            {
                names.Add(holiday);
            }
        }

        return names;
    }

    public static void SyncThemes(System.Collections.ObjectModel.ObservableCollection<string> themes, bool includeHidden = false)
    {
        var names = ListNames(includeHidden);
        themes.Clear();
        foreach (var name in names)
        {
            themes.Add(name);
        }
    }

    public static bool HasSavedTheme()
    {
        try
        {
            return File.Exists(LastThemePath) && !string.IsNullOrWhiteSpace(File.ReadAllText(LastThemePath));
        }
        catch
        {
            return false;
        }
    }

    public static string ReadLastTheme()
    {
        try
        {
            if (File.Exists(LastThemePath))
            {
                var value = NormalizeName(File.ReadAllText(LastThemePath));
                if (value.Length > 0)
                {
                    return value;
                }
            }
        }
        catch
        {
        }

        return "Light";
    }

    public static void SaveLastTheme(string theme) =>
        File.WriteAllText(LastThemePath, NormalizeName(theme));

    public static void EnsureStore()
    {
        Directory.CreateDirectory(Folder);
        MigrateLegacy();
        WriteForce("Light", LightDefaults());
        WriteForce("Dark", DarkDefaults());
        WriteIfMissing("Spring", SpringDefaults());
        WriteIfMissing("Summer", SummerDefaults());
        WriteIfMissing("Autumn", AutumnDefaults());
        WriteIfMissing("Winter Dark", WinterDefaults());
        WriteIfMissing("Christmas", ChristmasDefaults());
        WriteIfMissing("New Year Dark", NewYearDefaults());
        WriteIfMissing("Tet", TetDefaults());
        WriteIfMissing("Halloween Dark", HalloweenDefaults());
        WriteIfMissing("Valentine", ValentineDefaults());
        WriteIfMissing("National Day", NationalDefaults());
    }

    public static void Apply(string theme)
    {
        var name = string.IsNullOrWhiteSpace(theme) ? "Light" : theme;
        EnsureStore();
        SaveLastTheme(name);
        var map = ReadTheme(name);
        var defaults = IsDark(name) ? DarkDefaults() : LightDefaults();
        if (Application.Current is null)
        {
            return;
        }

        foreach (var key in ColorKeys)
        {
            var hex = map.TryGetValue(key, out var stored) && !string.IsNullOrWhiteSpace(stored)
                ? stored
                : defaults.GetValueOrDefault(key);
            if (!string.IsNullOrWhiteSpace(hex) && TryBrush(hex, out var brush))
            {
                Application.Current.Resources[key] = brush;
            }
        }
    }

    public static void ExportTo(string path, string theme)
    {
        EnsureStore();
        var name = NormalizeName(theme);
        var document = new ThemeFile
        {
            Theme = name,
            Colors = ReadTheme(name)
        };
        File.WriteAllText(path, JsonSerializer.Serialize(document, WriteOptions()));
    }

    public static string ImportFrom(string path, string currentTheme)
    {
        var json = File.ReadAllText(path);
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var hasTitle = root.TryGetProperty("theme", out _);
        var nested = TryMap(root, "light", out _) || TryMap(root, "Light", out _) ||
                     TryMap(root, "dark", out _) || TryMap(root, "Dark", out _);

        if (!hasTitle && nested)
        {
            TryMap(root, "light", out var light);
            if (light.Count == 0)
            {
                TryMap(root, "Light", out light);
            }

            TryMap(root, "dark", out var dark);
            if (dark.Count == 0)
            {
                TryMap(root, "Dark", out dark);
            }

            if (light.Count > 0)
            {
                WriteTheme("Light", light);
            }

            if (dark.Count > 0)
            {
                WriteTheme("Dark", dark);
            }

            var legacy = NormalizeName(currentTheme);
            Apply(legacy);
            return legacy;
        }

        var theme = ReadTitle(root, path, currentTheme);
        Dictionary<string, string> colors;
        if (root.TryGetProperty("colors", out var colorsEl) && colorsEl.ValueKind == JsonValueKind.Object)
        {
            colors = JsonSerializer.Deserialize<Dictionary<string, string>>(colorsEl.GetRawText(), ReadOptions()) ?? [];
        }
        else
        {
            colors = JsonSerializer.Deserialize<Dictionary<string, string>>(json, ReadOptions()) ?? [];
        }

        WriteTheme(theme, colors);
        RememberName(theme);
        Apply(theme);
        return theme;
    }

    private static string ReadTitle(JsonElement root, string path, string currentTheme)
    {
        if (root.TryGetProperty("theme", out var themeEl))
        {
            var named = (themeEl.GetString() ?? string.Empty).Trim();
            if (named.Length > 0)
            {
                return named;
            }
        }

        var fromFile = Path.GetFileNameWithoutExtension(path)?.Trim();
        return string.IsNullOrWhiteSpace(fromFile) ? NormalizeName(currentTheme) : fromFile;
    }

    private static void WriteTheme(string theme, Dictionary<string, string> colors)
    {
        Merge(colors, IsDark(theme) ? DarkDefaults() : LightDefaults());
        var document = new ThemeFile
        {
            Theme = NormalizeName(theme),
            Colors = colors
        };
        Directory.CreateDirectory(Folder);
        File.WriteAllText(FileFor(theme), JsonSerializer.Serialize(document, WriteOptions()));
    }

    private static string NormalizeName(string? value)
    {
        var name = (value ?? string.Empty).Trim();
        return name.Length == 0 ? "Light" : name;
    }

    private static string Slug(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var chars = name.Trim().Select(ch => invalid.Contains(ch) || ch == ' ' ? '-' : char.ToLowerInvariant(ch));
        var slug = new string(chars.ToArray());
        while (slug.Contains("--", StringComparison.Ordinal))
        {
            slug = slug.Replace("--", "-", StringComparison.Ordinal);
        }

        return string.IsNullOrWhiteSpace(slug) ? "custom" : slug.Trim('-');
    }

    private static List<string> ReadIndex()
    {
        try
        {
            if (File.Exists(IndexPath))
            {
                return JsonSerializer.Deserialize<List<string>>(File.ReadAllText(IndexPath), ReadOptions())
                    ?.Select(NormalizeName)
                    .Where(name => name.Length > 0)
                    .ToList()
                    ?? [];
            }
        }
        catch
        {
        }

        return [];
    }

    private static void RememberName(string theme)
    {
        var name = NormalizeName(theme);
        if (string.Equals(name, "Light", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(name, "Dark", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var names = ReadIndex();
        if (!names.Any(item => string.Equals(item, name, StringComparison.OrdinalIgnoreCase)))
        {
            names.Add(name);
            File.WriteAllText(IndexPath, JsonSerializer.Serialize(names, WriteOptions()));
        }
    }

    private static bool TryMap(JsonElement root, string name, out Dictionary<string, string> map)
    {
        map = [];
        if (!root.TryGetProperty(name, out var el) || el.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        map = JsonSerializer.Deserialize<Dictionary<string, string>>(el.GetRawText(), ReadOptions()) ?? [];
        return map.Count > 0;
    }

    private static void WriteForce(string theme, Dictionary<string, string> defaults)
    {
        Directory.CreateDirectory(Folder);
        File.WriteAllText(FileFor(theme), JsonSerializer.Serialize(defaults, WriteOptions()));
    }

    private static void WriteIfMissing(string theme, Dictionary<string, string> defaults)
    {
        var path = FileFor(theme);
        if (!File.Exists(path))
        {
            File.WriteAllText(path, JsonSerializer.Serialize(defaults, WriteOptions()));
            return;
        }

        var map = ReadTheme(theme);
        Merge(map, defaults);
        File.WriteAllText(path, JsonSerializer.Serialize(map, WriteOptions()));
    }

    private static Dictionary<string, string> ReadTheme(string theme)
    {
        try
        {
            var json = File.ReadAllText(FileFor(theme));
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("colors", out var colors) && colors.ValueKind == JsonValueKind.Object)
            {
                return JsonSerializer.Deserialize<Dictionary<string, string>>(colors.GetRawText(), ReadOptions()) ?? [];
            }

            return JsonSerializer.Deserialize<Dictionary<string, string>>(json, ReadOptions()) ?? [];
        }
        catch
        {
            return [];
        }
    }

    private static void MigrateLegacy()
    {
        var legacy = Path.Combine(Folder, "theme-colors.json");
        if (!File.Exists(legacy) || File.Exists(FileFor("Light")))
        {
            return;
        }

        try
        {
            var doc = JsonSerializer.Deserialize<LegacyDocument>(File.ReadAllText(legacy), ReadOptions());
            if (doc?.Light.Count > 0)
            {
                File.WriteAllText(FileFor("Light"), JsonSerializer.Serialize(doc.Light, WriteOptions()));
            }

            if (doc?.Dark.Count > 0)
            {
                File.WriteAllText(FileFor("Dark"), JsonSerializer.Serialize(doc.Dark, WriteOptions()));
            }
        }
        catch
        {
        }
    }

    private static void Merge(Dictionary<string, string> target, Dictionary<string, string> source)
    {
        foreach (var pair in source)
        {
            if (!target.ContainsKey(pair.Key) || string.IsNullOrWhiteSpace(target[pair.Key]))
            {
                target[pair.Key] = pair.Value;
            }
        }
    }

    private static bool TryBrush(string hex, out SolidColorBrush brush)
    {
        brush = Brushes.Transparent;
        try
        {
            var color = (Color)ColorConverter.ConvertFromString(hex)!;
            brush = new SolidColorBrush(color);
            brush.Freeze();
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static JsonSerializerOptions WriteOptions() =>
        new()
        {
            WriteIndented = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        };

    private static JsonSerializerOptions ReadOptions() =>
        new()
        {
            PropertyNameCaseInsensitive = true
        };

    private static Dictionary<string, string> LightDefaults() => new()
    {
        ["BaseBackground"] = "#F3F3F3",
        ["BaseForeground"] = "#1A1A1A",
        ["BaseBorder"] = "#E5E5E5",
        ["PopupBorder"] = "#D4D4D4",
        ["TableRowBackground"] = "#FFFFFF",
        ["ControlBackground"] = "#FFFFFF",
        ["ControlForeground"] = "#1A1A1A",
        ["ControlBorder"] = "#E5E5E5",
        ["ControlBackgroundHover"] = "#D0D0D0",
        ["ControlForegroundHover"] = "#111111",
        ["ControlBorderHover"] = "#A8A8A8",
        ["ControlBackgroundIsEnable"] = "#F0F0F0",
        ["ControlForegroundIsEnable"] = "#9A9A9A",
        ["ControlBorderIsEnable"] = "#F0F0F0",
        ["ControlBackgroundIsCheck"] = "#D6D6D6",
        ["ControlForegroundIsCheck"] = "#1A1A1A",
        ["ControlBorderIsCheck"] = "#C8C8C8",
        ["ThemeActionBackground"] = "#1A1A1A",
        ["ThemeActionForeground"] = "#FFFFFF",
        ["ThemeActionBorder"] = "#1A1A1A",
        ["ThemeActionBackgroundHover"] = "#2A2A2A",
        ["ThemeActionForegroundHover"] = "#FFFFFF",
        ["ThemeActionBorderHover"] = "#2A2A2A",
        ["ThemeActionBackgroundIsEnable"] = "#3A3A3A",
        ["ThemeActionForegroundIsEnable"] = "#8A8A8A",
        ["ThemeActionBorderIsEnable"] = "#3A3A3A",
        ["SpinnerAccent"] = "#2FD25F",
        ["SpinnerTrack"] = "#D7D7D7",
        ["OverlayBackground"] = "#80000000",
        ["BadgeBackground"] = "#C2410C",
        ["BadgeForeground"] = "#FFFFFF",
        ["StatusNewForeground"] = "#22C55E",
        ["StatusStartForeground"] = "#7E22CE",
        ["StatusCheckForeground"] = "#C2410C",
        ["StatusRecheckForeground"] = "#1D4ED8",
        ["StatusCompleteForeground"] = "#15803D",
        ["StatusHoldForeground"] = "#DC2626",
        ["ChatBubbleBackground"] = "#FFFFFF",
        ["ChatBubbleMineBackground"] = "#E5E5E5",
        ["SnackbarBackground"] = "#323232",
        ["SnackbarForeground"] = "#FFFFFF",
        ["MsgMuted"] = "#9A9A9A",
        ["MsgRowHover"] = "#0F000000",
        ["MsgRowSelected"] = "#18000000",
        ["MsgTag"] = "#2563EB",
        ["MsgAccentSoft"] = "#14000000",
        ["RedBackground"] = "#C62828",
        ["RedForeground"] = "#FFFFFF",
        ["RedBorder"] = "#B71C1C",
        ["RedBackgroundHover"] = "#E53935",
        ["RedForegroundHover"] = "#FFFFFF",
        ["RedBorderHover"] = "#C62828",
        ["RedBackgroundIsEnable"] = "#EF9A9A",
        ["RedForegroundIsEnable"] = "#FFEBEE",
        ["RedBorderIsEnable"] = "#EF9A9A"
    };

    private static Dictionary<string, string> DarkDefaults() => new()
    {
        ["BaseBackground"] = "#3A3A3A",
        ["BaseForeground"] = "#F3F3F3",
        ["BaseBorder"] = "#4E4E4E",
        ["PopupBorder"] = "#6A6A6A",
        ["TableRowBackground"] = "#2A2A2A",
        ["ControlBackground"] = "#2A2A2A",
        ["ControlForeground"] = "#F3F3F3",
        ["ControlBorder"] = "#1F1F1F",
        ["ControlBackgroundHover"] = "#4E4E4E",
        ["ControlForegroundHover"] = "#FFFFFF",
        ["ControlBorderHover"] = "#6E6E6E",
        ["ControlBackgroundIsEnable"] = "#242424",
        ["ControlForegroundIsEnable"] = "#8A8A8A",
        ["ControlBorderIsEnable"] = "#242424",
        ["ControlBackgroundIsCheck"] = "#4A4A4A",
        ["ControlForegroundIsCheck"] = "#F3F3F3",
        ["ControlBorderIsCheck"] = "#5C5C5C",
        ["ThemeActionBackground"] = "#FFFFFF",
        ["ThemeActionForeground"] = "#1F1F1F",
        ["ThemeActionBorder"] = "#C8C8C8",
        ["ThemeActionBackgroundHover"] = "#F5F5F5",
        ["ThemeActionForegroundHover"] = "#111111",
        ["ThemeActionBorderHover"] = "#B0B0B0",
        ["ThemeActionBackgroundIsEnable"] = "#F0F0F0",
        ["ThemeActionForegroundIsEnable"] = "#9A9A9A",
        ["ThemeActionBorderIsEnable"] = "#E0E0E0",
        ["SpinnerAccent"] = "#2FD25F",
        ["SpinnerTrack"] = "#555555",
        ["OverlayBackground"] = "#80000000",
        ["BadgeBackground"] = "#FB923C",
        ["BadgeForeground"] = "#111111",
        ["StatusNewForeground"] = "#4ADE80",
        ["StatusStartForeground"] = "#C084FC",
        ["StatusCheckForeground"] = "#FB923C",
        ["StatusRecheckForeground"] = "#60A5FA",
        ["StatusCompleteForeground"] = "#4ADE80",
        ["StatusHoldForeground"] = "#F87171",
        ["ChatBubbleBackground"] = "#2A2A2A",
        ["ChatBubbleMineBackground"] = "#1F1F1F",
        ["SnackbarBackground"] = "#111111",
        ["SnackbarForeground"] = "#F5F5F5",
        ["MsgMuted"] = "#B0B0B0",
        ["MsgRowHover"] = "#18FFFFFF",
        ["MsgRowSelected"] = "#28FFFFFF",
        ["MsgTag"] = "#60A5FA",
        ["MsgAccentSoft"] = "#22FFFFFF",
        ["RedBackground"] = "#C62828",
        ["RedForeground"] = "#FFFFFF",
        ["RedBorder"] = "#E57373",
        ["RedBackgroundHover"] = "#E53935",
        ["RedForegroundHover"] = "#FFFFFF",
        ["RedBorderHover"] = "#EF5350",
        ["RedBackgroundIsEnable"] = "#5C2A2A",
        ["RedForegroundIsEnable"] = "#E57373",
        ["RedBorderIsEnable"] = "#5C2A2A"
    };

    private static Dictionary<string, string> CloneLight(params (string Key, string Value)[] overlay)
    {
        var map = LightDefaults();
        foreach (var (key, value) in overlay)
        {
            map[key] = value;
        }

        return map;
    }

    private static Dictionary<string, string> CloneDark(params (string Key, string Value)[] overlay)
    {
        var map = DarkDefaults();
        foreach (var (key, value) in overlay)
        {
            map[key] = value;
        }

        return map;
    }

    private static Dictionary<string, string> SpringDefaults() => CloneLight(
        ("BaseBackground", "#F4FBF6"),
        ("ControlBackground", "#FFFFFF"),
        ("ChatBubbleMineBackground", "#E3F6E8"));

    private static Dictionary<string, string> SummerDefaults() => CloneLight(
        ("BaseBackground", "#FFF8EC"),
        ("ControlBackground", "#FFFFFF"),
        ("ChatBubbleMineBackground", "#FFE9C7"));

    private static Dictionary<string, string> AutumnDefaults() => CloneLight(
        ("BaseBackground", "#F8F1E8"),
        ("ControlBackground", "#FFF8F1"),
        ("ChatBubbleMineBackground", "#F3D3B3"));

    private static Dictionary<string, string> WinterDefaults() => CloneDark(
        ("BaseBackground", "#1C2430"),
        ("ControlBackground", "#243040"),
        ("ChatBubbleMineBackground", "#2E4A63"));

    private static Dictionary<string, string> ChristmasDefaults() => CloneLight(
        ("BaseBackground", "#F8F4F4"),
        ("ControlBackground", "#FFFFFF"),
        ("ThemeActionBackground", "#B91C1C"),
        ("ChatBubbleMineBackground", "#F8D7DA"),
        ("BadgeBackground", "#B91C1C"));

    private static Dictionary<string, string> NewYearDefaults() => CloneDark(
        ("BaseBackground", "#16120A"),
        ("ControlBackground", "#2A2316"),
        ("ThemeActionBackground", "#EAB308"),
        ("ChatBubbleMineBackground", "#3F2E12"));

    private static Dictionary<string, string> TetDefaults() => CloneLight(
        ("BaseBackground", "#FFF5F5"),
        ("ControlBackground", "#FFFFFF"),
        ("ThemeActionBackground", "#DC2626"),
        ("ChatBubbleMineBackground", "#FECACA"));

    private static Dictionary<string, string> HalloweenDefaults() => CloneDark(
        ("BaseBackground", "#1A120C"),
        ("ControlBackground", "#2A1B12"),
        ("ThemeActionBackground", "#EA580C"),
        ("ChatBubbleMineBackground", "#431407"));

    private static Dictionary<string, string> ValentineDefaults() => CloneLight(
        ("BaseBackground", "#FFF1F5"),
        ("ControlBackground", "#FFFFFF"),
        ("ChatBubbleMineBackground", "#FECDD3"));

    private static Dictionary<string, string> NationalDefaults() => CloneLight(
        ("BaseBackground", "#FFF7ED"),
        ("ControlBackground", "#FFFFFF"),
        ("ThemeActionBackground", "#DC2626"),
        ("ChatBubbleMineBackground", "#FED7AA"));

    private sealed class ThemeFile
    {
        public string Theme { get; set; } = "Light";

        public Dictionary<string, string> Colors { get; set; } = [];
    }

    private sealed class LegacyDocument
    {
        public Dictionary<string, string> Light { get; set; } = [];
        public Dictionary<string, string> Dark { get; set; } = [];
    }
}
