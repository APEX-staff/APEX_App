using APEXApp.Models;

namespace APEXApp.Functions;

public static class F_Message
{
    public static string Age(DateTimeOffset? at)
    {
        if (at is null)
        {
            return "";
        }

        var local = at.Value.ToLocalTime();
        var span = DateTimeOffset.Now - local;
        if (span.TotalMinutes < 1)
        {
            return "now";
        }

        if (span.TotalHours < 1)
        {
            return (int)span.TotalMinutes + "m";
        }

        if (local.Date == DateTime.Today)
        {
            return local.ToString("HH:mm");
        }

        return local.ToString("dd/MM");
    }

    public static string FileKind(string? fileName, string? mime)
    {
        if (F_File.IsImage(fileName, mime, null))
        {
            return "image";
        }

        var name = fileName ?? "";
        if (mime?.StartsWith("video/", StringComparison.OrdinalIgnoreCase) == true
            || name.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".mov", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".webm", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".avi", StringComparison.OrdinalIgnoreCase))
        {
            return "video";
        }

        if (mime?.StartsWith("audio/", StringComparison.OrdinalIgnoreCase) == true
            || name.EndsWith(".mp3", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".wav", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".m4a", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".ogg", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".aac", StringComparison.OrdinalIgnoreCase))
        {
            return "audio";
        }

        return "file";
    }

    public static string LineKind(string fileKind, bool voice) =>
        voice ? "voice" : fileKind is "image" or "video" or "audio" ? fileKind : "file";

    public static string KindIcon(string? kind) =>
        kind switch
        {
            "image" => "Image",
            "video" => "Video",
            "file" => "FileOutline",
            "audio" => "Music",
            "voice" => "Microphone",
            "call" => "Phone",
            "link" => "Link",
            _ => "MessageText"
        };

    public static string Preview(string kind, string? body, string? fileName) =>
        kind switch
        {
            "image" => "Photo",
            "video" => "Video",
            "voice" => "Voice message",
            "audio" => fileName ?? "Audio",
            "file" => fileName ?? "File",
            "call" => "Call",
            "link" => body ?? "Link",
            _ => body ?? ""
        };

    public static (Guid Lo, Guid Hi) Pair(Guid a, Guid b) =>
        a.CompareTo(b) < 0 ? (a, b) : (b, a);

    public static void Cluster(IList<APEX_M_ChatLine> lines)
    {
        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            var prev = i > 0 && Same(lines[i - 1], line);
            line.ShowAvatar = !prev;
            line.ShowTail = true;
            line.Tight = false;
        }
    }

    private static bool Same(APEX_M_ChatLine a, APEX_M_ChatLine b) =>
        a.IsMine == b.IsMine && (a.Sender?.Id ?? Guid.Empty) == (b.Sender?.Id ?? Guid.Empty);
}
