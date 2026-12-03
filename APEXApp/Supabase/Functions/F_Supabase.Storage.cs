using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;

namespace APEXApp.Supabase.Functions;

public static partial class F_Supabase
{
    public const string BucketUser = "apex-user";
    public const string BucketProject = "apex-project";
    public const string BucketTaskChat = "apex-task-chat";
    public const string BucketTaskFile = "apex-task-file";

    public static string StoragePublicUrl(string bucket, string storagePath) =>
        Url.TrimEnd('/') + "/storage/v1/object/public/" + bucket + "/" + storagePath.TrimStart('/');

    public static async Task UploadBlobAsync(
        string bucket,
        string storagePath,
        byte[] bytes,
        string? mime,
        CancellationToken cancellationToken = default)
    {
        var encoded = string.Join("/", storagePath.Split('/', StringSplitOptions.RemoveEmptyEntries).Select(Uri.EscapeDataString));
        using var request = new HttpRequestMessage(HttpMethod.Post, "storage/v1/object/" + bucket + "/" + encoded);
        request.Content = new ByteArrayContent(bytes);
        request.Content.Headers.ContentType = new MediaTypeHeaderValue(
            string.IsNullOrWhiteSpace(mime) ? "application/octet-stream" : mime);
        request.Headers.TryAddWithoutValidation("x-upsert", "true");
        await SendAsync(request, cancellationToken);
    }

    public static async Task<string> PutStorageAsync(
        string bucket,
        string storagePath,
        string? source,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(source))
        {
            return source ?? "";
        }

        if (source.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || source.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
        {
            return source;
        }

        byte[] bytes;
        string? mime = null;
        if (source.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
        {
            var comma = source.IndexOf(',');
            bytes = Convert.FromBase64String(source[(comma + 1)..]);
            var semi = source.IndexOf(';');
            if (semi > 5)
            {
                mime = source[5..semi];
            }
        }
        else if (File.Exists(source))
        {
            bytes = await File.ReadAllBytesAsync(source, cancellationToken);
            mime = APEXApp.Functions.F_File.Mime(source);
        }
        else
        {
            return source;
        }

        await UploadBlobAsync(bucket, storagePath, bytes, mime, cancellationToken);
        return StoragePublicUrl(bucket, storagePath);
    }

    public static async Task<string> PutBytesAsync(
        string bucket,
        string storagePath,
        byte[] bytes,
        string? mime,
        CancellationToken cancellationToken = default)
    {
        await UploadBlobAsync(bucket, storagePath, bytes, mime, cancellationToken);
        return StoragePublicUrl(bucket, storagePath);
    }

    public static string ObjectName(Guid folder, string fileName)
    {
        var ext = Path.GetExtension(fileName);
        if (ext.Length > 12)
        {
            ext = "";
        }

        return folder.ToString("N") + "/" + Guid.NewGuid().ToString("N") + ext.ToLowerInvariant();
    }
}
