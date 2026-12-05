using Microsoft.AspNetCore.Http;

namespace Restaurant.Modules.Seating.Presentation;

public static class GuestBrowserAccess
{
    // The tab ID selects a cookie. Only the HttpOnly cookie grants access.
    public const string ClientHeader = "X-Guest-Client";

    public static string? CookieName(HttpRequest request) =>
        Guid.TryParseExact(request.Headers[ClientHeader], "D", out var client) && client != Guid.Empty
            ? "restaurant-guest-" + client.ToString("N") : null;

    public static string? Token(HttpRequest request)
    {
        var header = request.Headers.Authorization.ToString();
        if (header.Length != 0)
            return header.StartsWith("Guest ", StringComparison.OrdinalIgnoreCase) ? header[6..] : null;
        return CookieName(request) is { } name ? request.Cookies[name] : null;
    }

    public static CookieOptions Cookie(DateTimeOffset? expires = null) => new()
    {
        Path = "/api/public",
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Strict,
        Expires = expires
    };
}
