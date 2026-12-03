using APEX.Core.Api;
using APEX.Core.Models;

namespace APEX.Core.Services;

public sealed class MessageService(ApexClient client)
{
    public async Task<IReadOnlyList<ThreadItem>> LoadThreadsAsync(SessionUser me, CancellationToken ct = default)
    {
        var users = (await client.GetUsersAsync(ct)).Where(u => !u.IsDeleted).ToList();
        var myMembers = await client.GetMembersForUserAsync(me.Id, ct);
        var roomIds = myMembers.Select(m => m.RoomId).Distinct().ToList();
        var rooms = await client.GetRoomsAsync(roomIds, ct);
        var roomMembers = await client.GetMembersForRoomsAsync(roomIds, ct);
        var membersByRoom = roomMembers.GroupBy(m => m.RoomId).ToDictionary(g => g.Key, g => g.ToList());
        var mineByRoom = myMembers.GroupBy(m => m.RoomId).ToDictionary(g => g.Key, g => g.First());
        var list = new List<ThreadItem>();

        foreach (var peer in users.Where(u => u.Id != me.Id))
        {
            var room = rooms.FirstOrDefault(r =>
                string.Equals(r.Kind, "direct", StringComparison.OrdinalIgnoreCase)
                && membersByRoom.TryGetValue(r.Id, out var mem)
                && mem.Any(x => x.UserId == peer.Id)
                && mem.Any(x => x.UserId == me.Id));
            var mine = room is not null ? mineByRoom.GetValueOrDefault(room.Id) : null;
            list.Add(ToDirect(peer, room, mine));
        }

        foreach (var room in rooms.Where(r => string.Equals(r.Kind, "group", StringComparison.OrdinalIgnoreCase)))
        {
            mineByRoom.TryGetValue(room.Id, out var mine);
            membersByRoom.TryGetValue(room.Id, out var mems);
            list.Add(ToGroup(room, mine, mems ?? [], users));
        }

        return list
            .OrderByDescending(t => t.Pinned)
            .ThenByDescending(t => t.LastAt ?? DateTimeOffset.MinValue)
            .ThenBy(t => t.IsGroup)
            .ThenBy(t => t.Title, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<Dictionary<Guid, string>> LoadNamesAsync(CancellationToken ct = default) =>
        (await client.GetUsersAsync(ct))
            .GroupBy(u => u.Id)
            .ToDictionary(g => g.Key, g => g.First().DisplayName);

    public async Task<IReadOnlyList<ChatLineItem>> LoadLinesAsync(
        SessionUser me,
        Guid roomId,
        IReadOnlyDictionary<Guid, string> names,
        CancellationToken ct = default)
    {
        if (roomId == Guid.Empty)
        {
            return [];
        }

        var lines = await client.GetLinesAsync(roomId, ct);
        var files = await client.GetFilesAsync(roomId, ct);
        var fileByLine = files.GroupBy(f => f.LineId).ToDictionary(g => g.Key, g => g.First());
        var items = new List<ChatLineItem>();
        Guid? lastSender = null;
        foreach (var row in lines)
        {
            fileByLine.TryGetValue(row.Id, out var file);
            var mine = row.UserId == me.Id;
            var showName = !mine && row.UserId != lastSender;
            lastSender = row.UserId;
            var text = row.Kind is "image" or "video" or "file" or "audio" or "voice"
                ? (file?.FileName ?? row.Body ?? row.Kind)
                : (row.Body ?? "");
            items.Add(new ChatLineItem
            {
                Id = row.Id,
                Text = text,
                TimeLabel = Age(row.CreatedAt),
                SenderName = row.UserId is Guid id && names.TryGetValue(id, out var name) ? name : "",
                IsMine = mine,
                ShowName = showName,
                Kind = row.Kind ?? "text",
                FileUrl = file?.PublicUrl
            });
        }

        return items;
    }

    public async Task<Guid> EnsureRoomAsync(SessionUser me, ThreadItem thread, CancellationToken ct = default)
    {
        if (thread.RoomId != Guid.Empty)
        {
            return thread.RoomId;
        }

        var peerId = thread.PeerId ?? throw new InvalidOperationException("No peer");
        var (lo, hi) = Pair(me.Id, peerId);
        var existing = await client.GetDirectPairAsync(lo, hi, ct);
        if (existing.Count > 0)
        {
            thread.RoomId = existing[0].RoomId;
            return thread.RoomId;
        }

        try
        {
            var room = await client.InsertRoomAsync(new { kind = "direct", create_by_id = me.Id, title = thread.Title }, ct);
            await client.InsertMembersAsync(
                new object[]
                {
                    new { room_id = room.Id, user_id = me.Id, is_admin = true },
                    new { room_id = room.Id, user_id = peerId, is_admin = false }
                },
                ct);
            await client.InsertDirectAsync(new { user_lo = lo, user_hi = hi, room_id = room.Id }, ct);
            thread.RoomId = room.Id;
            return thread.RoomId;
        }
        catch
        {
            existing = await client.GetDirectPairAsync(lo, hi, ct);
            if (existing.Count > 0)
            {
                thread.RoomId = existing[0].RoomId;
                return thread.RoomId;
            }

            throw;
        }
    }

    public async Task SendTextAsync(SessionUser me, ThreadItem thread, string text, CancellationToken ct = default)
    {
        var body = text.Trim();
        if (body.Length == 0)
        {
            return;
        }

        var roomId = await EnsureRoomAsync(me, thread, ct);
        await client.InsertLineAsync(
            new { room_id = roomId, user_id = me.Id, kind = "text", body },
            ct);
        await client.PatchRoomAsync(
            roomId,
            new { last_preview = body, last_at = DateTimeOffset.UtcNow },
            ct);
        thread.Preview = body;
        thread.LastAt = DateTimeOffset.Now;
        thread.TimeLabel = "now";
    }

    public static string Initials(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return "?";
        }

        var parts = name.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 1)
        {
            return char.ToUpperInvariant(parts[0][0]).ToString();
        }

        return string.Concat(char.ToUpperInvariant(parts[0][0]), char.ToUpperInvariant(parts[^1][0]));
    }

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

        return local.Date == DateTime.Today ? local.ToString("HH:mm") : local.ToString("dd/MM");
    }

    private static (Guid Lo, Guid Hi) Pair(Guid a, Guid b) =>
        a.CompareTo(b) < 0 ? (a, b) : (b, a);

    private static ThreadItem ToDirect(UserDto peer, MessageRoomDto? room, MessageMemberDto? mine) =>
        new()
        {
            RoomId = room?.Id ?? Guid.Empty,
            PeerId = peer.Id,
            IsGroup = false,
            Pinned = mine?.Pinned ?? false,
            Title = peer.DisplayName,
            Preview = room?.LastPreview ?? "",
            LastAt = room?.LastAt,
            TimeLabel = Age(room?.LastAt),
            Initials = Initials(peer.DisplayName),
            Image = peer.Image
        };

    private static ThreadItem ToGroup(
        MessageRoomDto room,
        MessageMemberDto? mine,
        List<MessageMemberDto> mems,
        List<UserDto> users)
    {
        var names = mems
            .Select(m => users.FirstOrDefault(u => u.Id == m.UserId)?.DisplayName)
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Take(3);
        return new ThreadItem
        {
            RoomId = room.Id,
            IsGroup = true,
            Pinned = mine?.Pinned ?? false,
            Title = string.IsNullOrWhiteSpace(room.Title) ? "Group" : room.Title,
            Preview = room.LastPreview ?? string.Join(", ", names),
            LastAt = room.LastAt,
            TimeLabel = Age(room.LastAt),
            Initials = Initials(room.Title),
            Image = room.Image
        };
    }
}
