using APEX.Core.Api;
using APEX.Core.Models;

namespace APEX.Core.Services;

public sealed class AuthService(ApexClient client)
{
    public async Task<SessionUser> SignInAsync(string login, string? password = null, CancellationToken cancellationToken = default)
    {
        var key = (login ?? "").Trim();
        if (key.Length == 0)
        {
            throw new InvalidOperationException("Enter email or name.");
        }

        var rows = (await client.FindUsersAsync(key, cancellationToken))
            .Where(u => !u.IsDeleted)
            .ToList();
        var match = rows.FirstOrDefault();
        if (match is null)
        {
            throw new InvalidOperationException("Account not found.");
        }

        return new SessionUser
        {
            Id = match.Id,
            Name = match.DisplayName,
            Email = match.Email,
            Image = match.Image
        };
    }
}
