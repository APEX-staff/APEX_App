using System.Collections.Concurrent;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;

namespace APEXApp.Functions;

public static class F_Cache
{
    public const string Host = "apex.files";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromMinutes(5) };
    private static readonly ConcurrentDictionary<string, Task<string?>> Inflight = new(StringComparer.OrdinalIgnoreCase);

    public static string Root { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "APEXApp",
        "cache");

    public static string? Peek(string? url, string? fileName = null)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return null;
        }

        if (File.Exists(url))
        {
            return url;
        }

        var path = PathFor(url, fileName);
        return File.Exists(path) ? path : null;
    }

    public static Task<string?> GetAsync(string? url, string? fileName = null)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return Task.FromResult<string?>(null);
        }

        if (File.Exists(url))
        {
            return Task.FromResult<string?>(url);
        }

        var path = PathFor(url, fileName);
        if (File.Exists(path))
        {
            return Task.FromResult<string?>(path);
        }

        return Inflight.GetOrAdd(url, key => DownloadAsync(key, path));
    }

    public static string WebUrl(string localPath) =>
        "https://" + Host + "/" + Path.GetFileName(localPath);

    private static async Task<string?> DownloadAsync(string url, string path)
    {
        try
        {
            Directory.CreateDirectory(Root);
            if (url.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
            {
                var comma = url.IndexOf(',');
                if (comma < 0)
                {
                    return null;
                }

                await File.WriteAllBytesAsync(path, Convert.FromBase64String(url[(comma + 1)..]));
                return path;
            }

            if (!url.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var part = path + ".part";
            using var response = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
            response.EnsureSuccessStatusCode();
            await using (var input = await response.Content.ReadAsStreamAsync())
            await using (var output = File.Create(part))
            {
                await input.CopyToAsync(output);
            }

            if (File.Exists(path))
            {
                File.Delete(path);
            }

            File.Move(part, path);
            return path;
        }
        catch
        {
            try
            {
                var part = path + ".part";
                if (File.Exists(part))
                {
                    File.Delete(part);
                }
            }
            catch
            {
            }

            return File.Exists(path) ? path : null;
        }
        finally
        {
            Inflight.TryRemove(url, out _);
        }
    }

    private static string PathFor(string url, string? fileName)
    {
        Directory.CreateDirectory(Root);
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(url))).ToLowerInvariant();
        var ext = Path.GetExtension(fileName ?? "");
        if (string.IsNullOrWhiteSpace(ext))
        {
            try
            {
                ext = Path.GetExtension(new Uri(url).AbsolutePath);
            }
            catch
            {
                ext = "";
            }
        }

        if (string.IsNullOrWhiteSpace(ext) || ext.Length > 10)
        {
            ext = ".bin";
        }

        return Path.Combine(Root, hash + ext.ToLowerInvariant());
    }
}
