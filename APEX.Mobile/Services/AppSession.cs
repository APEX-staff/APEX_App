using APEX.Core.Models;

namespace APEX.Mobile.Services;

public sealed class AppSession
{
    private const string IdKey = "apex.user.id";
    private const string NameKey = "apex.user.name";
    private const string EmailKey = "apex.user.email";
    private const string ImageKey = "apex.user.image";

    public SessionUser? User { get; private set; }

    public ThreadItem? SelectedThread { get; set; }

    public bool IsLoggedIn => User is not null;

    public AppSession()
    {
        var raw = Preferences.Default.Get(IdKey, "");
        if (Guid.TryParse(raw, out var id) && id != Guid.Empty)
        {
            User = new SessionUser
            {
                Id = id,
                Name = Preferences.Default.Get(NameKey, "User"),
                Email = Preferences.Default.Get(EmailKey, ""),
                Image = Preferences.Default.Get(ImageKey, "")
            };
        }
    }

    public void SignIn(SessionUser user)
    {
        User = user;
        Preferences.Default.Set(IdKey, user.Id.ToString());
        Preferences.Default.Set(NameKey, user.Name);
        Preferences.Default.Set(EmailKey, user.Email ?? "");
        Preferences.Default.Set(ImageKey, user.Image ?? "");
    }

    public void SignOut()
    {
        User = null;
        SelectedThread = null;
        Preferences.Default.Remove(IdKey);
        Preferences.Default.Remove(NameKey);
        Preferences.Default.Remove(EmailKey);
        Preferences.Default.Remove(ImageKey);
    }
}
