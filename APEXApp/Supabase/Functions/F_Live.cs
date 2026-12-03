using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Windows;
using APEXApp.Functions;

namespace APEXApp.Supabase.Functions;

public sealed class F_LiveHit
{
    public string Table { get; init; } = "";

    public string Type { get; init; } = "";

    public JsonElement Record { get; init; }
}

public static class F_Live
{
    private static ClientWebSocket? _socket;
    private static Guid _tracked;

    public static void UseUser(Guid id)
    {
        F_Presence.Self = id;
        F_Presence.Join(id);
        if (_tracked == id)
        {
            return;
        }

        _tracked = id;
        try
        {
            _socket?.Abort();
        }
        catch
        {
        }
    }

    public static void Reconnect()
    {
        try
        {
            _socket?.Abort();
        }
        catch
        {
        }
    }

    public static void Leave()
    {
        var socket = _socket;
        if (socket is null || socket.State != WebSocketState.Open)
        {
            return;
        }

        try
        {
            var json = JsonSerializer.Serialize(new
            {
                topic = "realtime:apex-live",
                @event = "presence",
                payload = new
                {
                    type = "presence",
                    @event = "untrack"
                },
                @ref = "9",
                join_ref = "1"
            });
            socket.SendAsync(Encoding.UTF8.GetBytes(json), WebSocketMessageType.Text, true, CancellationToken.None).Wait(500);
        }
        catch
        {
        }

        try
        {
            socket.Abort();
        }
        catch
        {
        }
    }
    public static async Task RunAsync(Action<F_LiveHit> onHit, CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            try
            {
                await RunSocketAsync(onHit, cancellationToken);
            }
            catch
            {
            }

            try
            {
                await Task.Delay(2000, cancellationToken);
            }
            catch (TaskCanceledException)
            {
                break;
            }
        }
    }

    private static async Task RunSocketAsync(Action<F_LiveHit> onHit, CancellationToken cancellationToken)
    {
        using var socket = new ClientWebSocket();
        _socket = socket;
        var host = new Uri(F_Supabase.Url).Host;
        var url = $"wss://{host}/realtime/v1/websocket?apikey={Uri.EscapeDataString(F_Supabase.Key)}&vsn=1.0.0";
        await socket.ConnectAsync(new Uri(url), cancellationToken);
        var join = JsonSerializer.Serialize(new
        {
            topic = "realtime:apex-live",
            @event = "phx_join",
            payload = new
            {
                config = new
                {
                    broadcast = new { ack = false, self = false },
                    presence = new { key = _tracked == Guid.Empty ? "" : _tracked.ToString() },
                    postgres_changes = F_Load.ChatOnly
                        ? new object[]
                        {
                            new { @event = "*", schema = "public", table = "APEX_User" },
                            new { @event = "*", schema = "public", table = "APEX_Message_Room" },
                            new { @event = "*", schema = "public", table = "APEX_Message_Line" },
                            new { @event = "*", schema = "public", table = "APEX_Message_File" },
                            new { @event = "*", schema = "public", table = "APEX_Message_Member" },
                            new { @event = "*", schema = "public", table = "APEX_Notify" },
                            new { @event = "*", schema = "public", table = "APEX_Team" },
                            new { @event = "*", schema = "public", table = "APEX_Task_Type" },
                            new { @event = "*", schema = "public", table = "APEX_Leave" },
                            new { @event = "*", schema = "public", table = "APEX_Leave_Span" },
                            new { @event = "*", schema = "public", table = "APEX_Status_Color" }
                        }
                        : new object[]
                        {
                            new { @event = "*", schema = "public", table = "APEX_Task" },
                            new { @event = "*", schema = "public", table = "APEX_Task_Hold" },
                            new { @event = "*", schema = "public", table = "APEX_Task_Borrow" },
                            new { @event = "*", schema = "public", table = "APEX_Task_Share" },
                            new { @event = "*", schema = "public", table = "APEX_Project" },
                            new { @event = "*", schema = "public", table = "APEX_User" },
                            new { @event = "*", schema = "public", table = "APEX_Task_Chat" },
                            new { @event = "*", schema = "public", table = "APEX_Task_File" },
                            new { @event = "*", schema = "public", table = "APEX_Task_Reaction" },
                            new { @event = "*", schema = "public", table = "APEX_Message_Room" },
                            new { @event = "*", schema = "public", table = "APEX_Message_Line" },
                            new { @event = "*", schema = "public", table = "APEX_Message_File" },
                            new { @event = "*", schema = "public", table = "APEX_Message_Member" },
                            new { @event = "*", schema = "public", table = "APEX_Notify" },
                            new { @event = "*", schema = "public", table = "APEX_Team" },
                            new { @event = "*", schema = "public", table = "APEX_Task_Type" },
                            new { @event = "*", schema = "public", table = "APEX_Leave" },
                            new { @event = "*", schema = "public", table = "APEX_Leave_Span" },
                            new { @event = "*", schema = "public", table = "APEX_Project_User" },
                            new { @event = "*", schema = "public", table = "APEX_Role" },
                            new { @event = "*", schema = "public", table = "APEX_User_Role" },
                            new { @event = "*", schema = "public", table = "APEX_App_Setting" },
                            new { @event = "*", schema = "public", table = "APEX_TimeSheet" },
                            new { @event = "*", schema = "public", table = "APEX_TimeSheetType" },
                            new { @event = "*", schema = "public", table = "APEX_Status_Color" }
                        }
                },
                access_token = F_Supabase.Key
            },
            @ref = "1",
            join_ref = "1"
        });
        await socket.SendAsync(Encoding.UTF8.GetBytes(join), WebSocketMessageType.Text, true, cancellationToken);
        if (_tracked != Guid.Empty)
        {
            var track = JsonSerializer.Serialize(new
            {
                topic = "realtime:apex-live",
                @event = "presence",
                payload = new
                {
                    type = "presence",
                    @event = "track",
                    payload = new { user_id = _tracked }
                },
                @ref = "2",
                join_ref = "1"
            });
            await socket.SendAsync(Encoding.UTF8.GetBytes(track), WebSocketMessageType.Text, true, cancellationToken);
        }

        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        var beat = HeartbeatAsync(socket, linked.Token);
        var buffer = new byte[32 * 1024];
        var text = new StringBuilder();
        try
        {
            while (socket.State == WebSocketState.Open && !cancellationToken.IsCancellationRequested)
            {
                var result = await socket.ReceiveAsync(buffer, cancellationToken);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    break;
                }

                text.Append(Encoding.UTF8.GetString(buffer, 0, result.Count));
                if (!result.EndOfMessage)
                {
                    continue;
                }

                var frame = text.ToString();
                text.Clear();
                ReadPresence(frame);
                foreach (var hit in Parse(frame))
                {
                    Dispatch(onHit, hit);
                }
            }
        }
        finally
        {
            linked.Cancel();
            if (ReferenceEquals(_socket, socket))
            {
                _socket = null;
            }

            try
            {
                await beat;
            }
            catch
            {
            }
        }
    }

    private static async Task HeartbeatAsync(ClientWebSocket socket, CancellationToken cancellationToken)
    {
        var n = 2;
        while (socket.State == WebSocketState.Open && !cancellationToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(25000, cancellationToken);
                var json = JsonSerializer.Serialize(new
                {
                    topic = "phoenix",
                    @event = "heartbeat",
                    payload = new { },
                    @ref = n.ToString()
                });
                n++;
                await socket.SendAsync(Encoding.UTF8.GetBytes(json), WebSocketMessageType.Text, true, cancellationToken);
            }
            catch
            {
                break;
            }
        }
    }

    private static void ReadPresence(string text)
    {
        JsonDocument doc;
        try
        {
            doc = JsonDocument.Parse(text);
        }
        catch
        {
            return;
        }

        using (doc)
        {
            if (doc.RootElement.ValueKind != JsonValueKind.Object
                || !doc.RootElement.TryGetProperty("event", out var eventEl))
            {
                return;
            }

            var name = eventEl.GetString();
            if (doc.RootElement.TryGetProperty("payload", out var payload) && payload.ValueKind == JsonValueKind.Object)
            {
                if (name == "presence_state")
                {
                    var ids = Keys(payload).ToList();
                    DispatchPresence(() => F_Presence.Replace(ids));
                }
                else if (name == "presence_diff")
                {
                    var joins = payload.TryGetProperty("joins", out var joinEl) ? Keys(joinEl).ToList() : [];
                    var leaves = payload.TryGetProperty("leaves", out var leaveEl) ? Keys(leaveEl).ToList() : [];
                    DispatchPresence(() =>
                    {
                        foreach (var id in joins)
                        {
                            F_Presence.Join(id);
                        }

                        foreach (var id in leaves)
                        {
                            F_Presence.Leave(id);
                        }
                    });
                }
            }
        }
    }

    private static IEnumerable<Guid> Keys(JsonElement map)
    {
        if (map.ValueKind != JsonValueKind.Object)
        {
            yield break;
        }

        foreach (var item in map.EnumerateObject())
        {
            if (Guid.TryParse(item.Name, out var id))
            {
                yield return id;
            }
        }
    }

    private static void DispatchPresence(Action action)
    {
        var app = Application.Current;
        if (app is null)
        {
            action();
            return;
        }

        app.Dispatcher.BeginInvoke(action);
    }

    private static IEnumerable<F_LiveHit> Parse(string text)
    {
        JsonDocument doc;
        try
        {
            doc = JsonDocument.Parse(text);
        }
        catch
        {
            yield break;
        }

        using (doc)
        {
            foreach (var hit in Walk(doc.RootElement))
            {
                yield return hit;
            }
        }
    }

    private static IEnumerable<F_LiveHit> Walk(JsonElement node)
    {
        if (node.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in node.EnumerateArray())
            {
                foreach (var hit in Walk(item))
                {
                    yield return hit;
                }
            }

            yield break;
        }

        if (node.ValueKind != JsonValueKind.Object)
        {
            yield break;
        }

        if (node.TryGetProperty("payload", out var payload))
        {
            foreach (var hit in Walk(payload))
            {
                yield return hit;
            }
        }

        if (node.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object)
        {
            foreach (var hit in Walk(data))
            {
                yield return hit;
            }
        }

        if (!node.TryGetProperty("table", out var tableEl))
        {
            yield break;
        }

        var table = tableEl.GetString() ?? "";
        if (table.Length == 0)
        {
            yield break;
        }

        var type = node.TryGetProperty("type", out var typeEl) ? typeEl.GetString() ?? "" : "";
        JsonElement record = default;
        if (node.TryGetProperty("record", out var rec) && rec.ValueKind == JsonValueKind.Object)
        {
            record = rec.Clone();
        }
        else if (node.TryGetProperty("old_record", out var old) && old.ValueKind == JsonValueKind.Object)
        {
            record = old.Clone();
        }
        else
        {
            yield break;
        }

        yield return new F_LiveHit { Table = table, Type = type, Record = record };
    }

    private static void Dispatch(Action<F_LiveHit> onHit, F_LiveHit hit)
    {
        var app = Application.Current;
        if (app is null)
        {
            onHit(hit);
            return;
        }

        app.Dispatcher.BeginInvoke(() => onHit(hit));
    }
}
