using Restaurant.Modules.Seating.Application;
using Restaurant.Modules.Seating.Presentation;

namespace Restaurant.Api.Configuration;

public static class GuestMenuAccess
{
    public static IApplicationBuilder UseGuestMenuAccess(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        if ((HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method)) &&
            string.Equals(context.Request.Path.Value?.TrimEnd('/'), "/api/public/menu", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.Headers.CacheControl = "no-store";
            context.Response.Headers.Pragma = "no-cache";
            // The existing public menu is read-only. A supplied session credential must still be validated.
            if (context.Request.Headers.Authorization.Count == 0 &&
                !context.Request.Headers.ContainsKey(GuestBrowserAccess.ClientHeader))
            {
                await next(context);
                return;
            }
            string? error = "qr.token.missing";
            if (GuestBrowserAccess.Token(context.Request) is { } token)
            {
                var access = context.RequestServices.GetRequiredService<IGuestAccess>();
                error = (await access.CheckAsync(token, context.RequestAborted)).Error;
            }
            if (error is not null)
            {
                await Results.Problem(statusCode: StatusCodes.Status401Unauthorized,
                    title: "Guest session access is required.",
                    extensions: new Dictionary<string, object?> { ["code"] = error }).ExecuteAsync(context);
                return;
            }
        }
        await next(context);
    });
}
