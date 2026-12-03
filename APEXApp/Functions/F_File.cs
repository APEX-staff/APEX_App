using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Windows.Media.Imaging;

namespace APEXApp.Functions;

public static class F_File
{
    public static bool IsDataUri(string? value) =>
        value is not null && value.StartsWith("data:", StringComparison.OrdinalIgnoreCase);

    public static bool IsImage(string? fileName, string? mime, string? data)
    {
        if (mime?.StartsWith("image/", StringComparison.OrdinalIgnoreCase) == true)
        {
            return true;
        }

        if (IsDataUri(data) && data!.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        if (data is not null
            && (data.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || data.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
        {
            try
            {
                return IsImage(Path.GetFileName(new Uri(data).AbsolutePath), mime, null);
            }
            catch
            {
                return false;
            }
        }

        return fileName is string name
            && (name.EndsWith(".png", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".webp", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".gif", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".bmp", StringComparison.OrdinalIgnoreCase));
    }

    public static BitmapImage? ToImage(string? data)
    {
        if (string.IsNullOrWhiteSpace(data))
        {
            return null;
        }

        try
        {
            if (data.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || data.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                var remote = new BitmapImage();
                remote.BeginInit();
                remote.UriSource = new Uri(data, UriKind.Absolute);
                remote.CacheOption = BitmapCacheOption.OnLoad;
                remote.EndInit();
                remote.Freeze();
                return remote;
            }

            byte[] bytes;
            if (IsDataUri(data))
            {
                var comma = data.IndexOf(',');
                if (comma < 0)
                {
                    return null;
                }

                bytes = Convert.FromBase64String(data[(comma + 1)..]);
            }
            else if (File.Exists(data))
            {
                bytes = File.ReadAllBytes(data);
            }
            else
            {
                return null;
            }

            var image = new BitmapImage();
            using var stream = new MemoryStream(bytes);
            image.BeginInit();
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.StreamSource = stream;
            image.EndInit();
            image.Freeze();
            return image;
        }
        catch
        {
            return null;
        }
    }

    public static async Task<string> ToDataUriAsync(string path, CancellationToken cancellationToken = default)
    {
        var bytes = await File.ReadAllBytesAsync(path, cancellationToken);
        var mime = Mime(path);
        return "data:" + mime + ";base64," + Convert.ToBase64String(bytes);
    }

    public static void OpenExternal(string? fileName, string? data)
    {
        if (string.IsNullOrWhiteSpace(data))
        {
            return;
        }

        try
        {
            if (data.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || data.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                Process.Start(new ProcessStartInfo(data) { UseShellExecute = true });
                return;
            }

            if (File.Exists(data))
            {
                Process.Start(new ProcessStartInfo(data) { UseShellExecute = true });
                return;
            }

            var path = WriteTemp(fileName, data);
            if (path is not null)
            {
                Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
            }
        }
        catch
        {
        }
    }

    public static string Mime(string path)
    {
        var ext = Path.GetExtension(path).ToLowerInvariant();
        return ext switch
        {
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".gif" => "image/gif",
            ".webp" => "image/webp",
            ".bmp" => "image/bmp",
            ".mp4" => "video/mp4",
            ".mov" => "video/quicktime",
            ".webm" => "video/webm",
            ".mp3" => "audio/mpeg",
            ".wav" => "audio/wav",
            ".m4a" => "audio/mp4",
            ".ogg" => "audio/ogg",
            ".pdf" => "application/pdf",
            ".txt" => "text/plain",
            ".csv" => "text/csv",
            ".json" => "application/json",
            ".zip" => "application/zip",
            ".xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            ".xls" => "application/vnd.ms-excel",
            ".docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ".doc" => "application/msword",
            ".pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            ".ppt" => "application/vnd.ms-powerpoint",
            _ => "application/octet-stream"
        };
    }

    public static string ViewKind(string? url, string? fileName = null)
    {
        var name = fileName;
        if (string.IsNullOrWhiteSpace(name) && !string.IsNullOrWhiteSpace(url))
        {
            try
            {
                name = Path.GetFileName(new Uri(url).AbsolutePath);
            }
            catch
            {
                name = Path.GetFileName(url);
            }
        }

        name ??= "";
        if (IsImage(name, null, url))
        {
            return "image";
        }

        var ext = Path.GetExtension(name).ToLowerInvariant();
        if (ext is ".mp4" or ".mov" or ".webm" or ".avi" or ".mkv" or ".wmv")
        {
            return "video";
        }

        if (ext is ".mp3" or ".wav" or ".m4a" or ".ogg" or ".aac")
        {
            return "audio";
        }

        if (ext is ".pdf")
        {
            return "pdf";
        }

        if (ext is ".doc" or ".docx" or ".xls" or ".xlsx" or ".ppt" or ".pptx" or ".rtf")
        {
            return "office";
        }

        return "file";
    }

    public static bool CanView(string? url, string? fileName = null) =>
        ViewKind(url, fileName) is not "file";

    public static async Task<(string Kind, string? Image, string? Media, string? Web, string? Local)> PrepareViewAsync(
        string url,
        string? fileName = null)
    {
        var kind = ViewKind(url, fileName);
        var local = await F_Cache.GetAsync(url, fileName);
        return kind switch
        {
            "image" => (kind, local ?? url, null, null, local),
            "video" or "audio" => (kind, null, local ?? url, null, local),
            "pdf" => (kind, null, null, local is null ? url : F_Cache.WebUrl(local), local),
            "office" when url.StartsWith("http", StringComparison.OrdinalIgnoreCase) =>
                (kind, null, null, "https://view.officeapps.live.com/op/embed.aspx?src=" + Uri.EscapeDataString(url), local),
            _ => (kind, null, null, null, local)
        };
    }

    private static string? WriteTemp(string? fileName, string data)
    {
        try
        {
            byte[] bytes;
            if (IsDataUri(data))
            {
                var comma = data.IndexOf(',');
                if (comma < 0)
                {
                    return null;
                }

                bytes = Convert.FromBase64String(data[(comma + 1)..]);
            }
            else
            {
                bytes = Convert.FromBase64String(data);
            }

            var name = string.IsNullOrWhiteSpace(fileName) ? "file.bin" : Path.GetFileName(fileName);
            var folder = Path.Combine(Path.GetTempPath(), "APEXApp");
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, name);
            File.WriteAllBytes(path, bytes);
            return path;
        }
        catch
        {
            return null;
        }
    }

    public static async Task SaveWithDialogAsync(string? fileName, string? data, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(data))
        {
            return;
        }

        var defaultName = string.IsNullOrWhiteSpace(fileName) ? "file.bin" : Path.GetFileName(fileName);
        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            FileName = defaultName
        };

        var ext = Path.GetExtension(defaultName);
        if (!string.IsNullOrWhiteSpace(ext))
        {
            var filterExt = ext.TrimStart('.');
            dialog.DefaultExt = ext;
            dialog.Filter = $"{filterExt.ToUpperInvariant()} Files (*{ext})|*{ext}|All Files (*.*)|*.*";
        }

        if (dialog.ShowDialog() != true)
        {
            return;
        }

        var targetPath = dialog.FileName;
        try
        {
            if (File.Exists(data))
            {
                File.Copy(data, targetPath, overwrite: true);
                return;
            }

            if (IsDataUri(data))
            {
                var comma = data.IndexOf(',');
                if (comma >= 0)
                {
                    var bytes = Convert.FromBase64String(data[(comma + 1)..]);
                    await File.WriteAllBytesAsync(targetPath, bytes, cancellationToken);
                }
                return;
            }

            if (data.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                || data.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                var cached = F_Cache.Peek(data, fileName);
                if (!string.IsNullOrWhiteSpace(cached) && File.Exists(cached))
                {
                    File.Copy(cached, targetPath, overwrite: true);
                    return;
                }

                var downloaded = await F_Cache.GetAsync(data, fileName);
                if (!string.IsNullOrWhiteSpace(downloaded) && File.Exists(downloaded))
                {
                    File.Copy(downloaded, targetPath, overwrite: true);
                    return;
                }

                using var client = new HttpClient();
                var bytes = await client.GetByteArrayAsync(data, cancellationToken);
                await File.WriteAllBytesAsync(targetPath, bytes, cancellationToken);
                return;
            }

            var base64Bytes = Convert.FromBase64String(data);
            await File.WriteAllBytesAsync(targetPath, base64Bytes, cancellationToken);
        }
        catch (Exception ex)
        {
            Debug.WriteLine($"Save failed: {ex.Message}");
        }
    }

    public static void SaveWithName(string? fileName, string? data)
    {
        _ = SaveWithDialogAsync(fileName, data);
    }
}
