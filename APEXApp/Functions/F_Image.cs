using System.Collections.Concurrent;
using System.IO;
using System.Windows.Media.Imaging;

namespace APEXApp.Functions;

public static class F_Image
{
    private static readonly ConcurrentDictionary<string, BitmapImage> Memory = new(StringComparer.OrdinalIgnoreCase);

    public static bool HasContent(string? value) =>
        !string.IsNullOrWhiteSpace(value)
        && (value.StartsWith("data:", StringComparison.OrdinalIgnoreCase)
            || value.StartsWith("http", StringComparison.OrdinalIgnoreCase)
            || File.Exists(value)
            || value.Length > 64);

    public static byte[]? ToPngBytes(string path, int decodeWidth = 256)
    {
        try
        {
            var bitmap = new BitmapImage();
            using var file = File.OpenRead(path);
            using var copy = new MemoryStream();
            file.CopyTo(copy);
            copy.Position = 0;
            bitmap.BeginInit();
            bitmap.StreamSource = copy;
            bitmap.CacheOption = BitmapCacheOption.OnLoad;
            bitmap.DecodePixelWidth = decodeWidth;
            bitmap.EndInit();
            bitmap.Freeze();

            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(bitmap));
            using var stream = new MemoryStream();
            encoder.Save(stream);
            return stream.ToArray();
        }
        catch
        {
            return null;
        }
    }

    public static string? ToDataUri(string path)
    {
        var bytes = ToPngBytes(path);
        return bytes is null ? null : "data:image/png;base64," + Convert.ToBase64String(bytes);
    }

    public static BitmapImage? ToBitmap(string? value, int decodeWidth = 0)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        try
        {
            var source = value;
            if (value.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || value.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                var local = F_Cache.Peek(value);
                if (local is not null)
                {
                    source = local;
                }
                else
                {
                    _ = F_Cache.GetAsync(value);
                }
            }

            var key = decodeWidth + "|" + source;
            if (Memory.TryGetValue(key, out var hit))
            {
                return hit;
            }

            if (source.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
            {
                var comma = source.IndexOf(',');
                if (comma < 0)
                {
                    return null;
                }

                var data = FromBytes(Convert.FromBase64String(source[(comma + 1)..]), decodeWidth);
                Remember(key, data);
                return data;
            }

            if (source.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || source.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                || File.Exists(source))
            {
                var image = new BitmapImage();
                image.BeginInit();
                image.UriSource = new Uri(source, UriKind.RelativeOrAbsolute);
                image.CacheOption = File.Exists(source) ? BitmapCacheOption.OnLoad : BitmapCacheOption.OnDemand;
                image.CreateOptions = BitmapCreateOptions.IgnoreColorProfile;
                if (decodeWidth > 0)
                {
                    image.DecodePixelWidth = decodeWidth;
                }

                image.EndInit();
                if (File.Exists(source))
                {
                    image.Freeze();
                    Remember(key, image);
                }

                return image;
            }

            var fromBytes = FromBytes(Convert.FromBase64String(source), decodeWidth);
            Remember(key, fromBytes);
            return fromBytes;
        }
        catch
        {
            return null;
        }
    }

    private static BitmapImage FromBytes(byte[] bytes, int decodeWidth = 0)
    {
        var image = new BitmapImage();
        using var stream = new MemoryStream(bytes);
        image.BeginInit();
        image.CacheOption = BitmapCacheOption.OnLoad;
        image.StreamSource = stream;
        if (decodeWidth > 0)
        {
            image.DecodePixelWidth = decodeWidth;
        }

        image.EndInit();
        image.Freeze();
        return image;
    }

    private static void Remember(string key, BitmapImage image)
    {
        if (Memory.Count > 250)
        {
            Memory.Clear();
        }

        Memory[key] = image;
    }
}
