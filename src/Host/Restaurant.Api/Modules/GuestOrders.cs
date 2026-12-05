using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Contracts;
using Restaurant.Modules.Seating.Application;
using Restaurant.Modules.Seating.Presentation;

namespace Restaurant.Api.Modules;

internal sealed class SessionOrderGuard(SalesDbContext sales) : ISessionClosureGuard
{
    public Task<bool> HasOpenOrdersAsync(long sessionId, CancellationToken ct) => sales.Orders.AsNoTracking()
        .AnyAsync(order => order.PhienSuDungId == sessionId && order.TrangThai == OrderStatus.Open, ct);
}

internal sealed class GuestOrderSessions(IGuestGrants grants, SalesDbContext sales) : IGuestOrderSessions
{
    public async Task<ServiceResult<GuestSalesSession>> FindAsync(string token, CancellationToken ct)
    {
        var access = await grants.ResolveAsync(token, ct);
        return access.Value is { } grant
            ? ServiceResult<GuestSalesSession>.Ok(new(grant.Id, grant.SessionId, grant.BusinessDayId, grant.TableName))
            : ServiceResult<GuestSalesSession>.Fail(access.Error!);
    }

    public Task<string?> LockAsync(string token, GuestSalesSession session, CancellationToken ct) =>
        grants.LockAsync(token, session.GrantId, session.SessionId,
            sales.Database.CurrentTransaction!.GetDbTransaction(), ct);
}

internal static class GuestOrders
{
    private const string Batches = "/api/public/guest-access/batches";
    private sealed record GuestBatchRequest(IReadOnlyList<BatchLine>? Lines);

    public static void MapGuestOrders(this IEndpointRouteBuilder endpoints)
    {
        var batches = endpoints.MapGroup(Batches).AllowAnonymous().WithTags("Guest orders");
        batches.MapPost("", async (GuestBatchRequest body, HttpContext http, [FromServices] GuestOrderService service,
            [FromHeader(Name = "Idempotency-Key")] string? requestKey, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            if (GuestBrowserAccess.Token(http.Request) is not { } token) return Problem("qr.token.missing", 401);
            Guid.TryParse(requestKey, out var key);
            var result = await service.SubmitAsync(token, key, body.Lines, ct);
            if (result.Value is { } receipt)
                return result.Replayed ? Results.Ok(receipt) : Results.Created($"{Batches}/{receipt.Id}", receipt);
            var status = result.Error switch
            {
                "qr.token.invalid" or "qr.token.expired" or "qr.token.revoked" => 401,
                SalesErrors.OrderNotOpen or SalesErrors.OrderChanged or SalesErrors.OrderSessionHasOpenOrder => 409,
                _ => 400
            };
            return Problem(result.Error!, status, result.LineErrors);
        }).RequireRateLimiting("qr-submit").WithName("GuestSubmitBatch")
            .Produces<GuestBatchReceipt>(201).Produces<GuestBatchReceipt>().ProducesProblem(400)
            .ProducesProblem(401).ProducesProblem(409).ProducesProblem(429);

        batches.MapGet("/{id:long}", async (long id, HttpContext http, [FromServices] IGuestOrderSessions sessions,
            [FromServices] SalesDbContext sales, [FromServices] FulfillmentDbContext fulfillment, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            if (GuestBrowserAccess.Token(http.Request) is not { } token) return Problem("qr.token.missing", 401);
            var access = await sessions.FindAsync(token, ct);
            if (access.Value is not { } session) return Problem(access.Error!, 401);
            var batch = await (from b in sales.Batches.AsNoTracking()
                               join order in sales.Orders on b.DonHangId equals order.Id
                               where b.Id == id && b.QuyenTruyCapKhachId == session.GrantId &&
                                   order.PhienSuDungId == session.SessionId
                               select new { b.Id, b.TrangThai, OrderClosed = order.TrangThai == OrderStatus.Closed }).SingleOrDefaultAsync(ct);
            if (batch is null) return Problem(SalesErrors.BatchNotFound, 404);
            var receipt = GuestBatchReceipt.From(batch.Id, batch.TrangThai);
            if (batch.TrangThai == BatchStatus.Confirmed)
                receipt = receipt with { Progress = await ReadProgressAsync(batch.Id, batch.OrderClosed, sales, fulfillment, ct) };
            return Results.Ok(receipt);
        }).RequireRateLimiting("qr-read").WithName("GuestTrackBatch").Produces<GuestBatchReceipt>()
            .ProducesProblem(401).ProducesProblem(404).ProducesProblem(429);

        batches.MapPost("/{id:long}/cancel", async (long id, HttpContext http, [FromServices] GuestOrderService service,
            CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            if (GuestBrowserAccess.Token(http.Request) is not { } token) return Problem("qr.token.missing", 401);
            var result = await service.CancelAsync(token, id, ct);
            if (result.Value is { } receipt) return Results.Ok(receipt);
            var status = result.Error switch
            {
                "qr.token.invalid" or "qr.token.expired" or "qr.token.revoked" => 401,
                SalesErrors.BatchNotFound => 404,
                SalesErrors.BatchNotPending or SalesErrors.OrderNotOpen or SalesErrors.OrderChanged or
                    SalesDayErrorCodes.DayNotOpen => 409,
                _ => 400
            };
            return Problem(result.Error!, status);
        }).RequireRateLimiting("qr-submit").WithName("GuestCancelBatch").Produces<GuestBatchReceipt>()
            .ProducesProblem(401).ProducesProblem(404).ProducesProblem(409).ProducesProblem(429);
    }

    private static async Task<GuestBatchProgress> ReadProgressAsync(long batchId, bool orderClosed, SalesDbContext sales,
        FulfillmentDbContext fulfillment, CancellationToken ct)
    {
        var portions = await sales.Portions.AsNoTracking().Where(portion => portion.DotGoiMonId == batchId)
            .Select(portion => new { portion.Id, portion.TrangThai }).ToArrayAsync(ct);
        var activeIds = portions.Where(portion => portion.TrangThai != PortionStatus.Cancelled).Select(portion => portion.Id).ToArray();
        var latest = await fulfillment.Tickets.AsNoTracking()
            .Where(ticket => activeIds.Contains(ticket.ChiTietDonId) &&
                !fulfillment.Tickets.Any(newer => newer.ChiTietDonId == ticket.ChiTietDonId && newer.Lan > ticket.Lan))
            .ToDictionaryAsync(ticket => ticket.ChiTietDonId, ticket => ticket.TrangThai, ct);
        var statuses = activeIds.Select(id => latest.GetValueOrDefault(id)).ToArray();
        var served = statuses.Count(status => status == TicketStatus.Served);
        var cancelled = portions.Length - activeIds.Length + statuses.Count(status => status == TicketStatus.Cancelled);
        var remaining = portions.Length - served - cancelled;
        var status = portions.Length switch
        {
            0 => BatchStatus.Confirmed,
            _ when cancelled == portions.Length => BatchStatus.Cancelled,
            _ when remaining == 0 => orderClosed ? "DA_HOAN_TAT" : "DA_PHUC_VU",
            _ when statuses.Count(state => state == TicketStatus.Ready) == remaining => TicketStatus.Ready,
            _ when statuses.Any(state => state is TicketStatus.InProgress or TicketStatus.Ready or TicketStatus.Served or TicketStatus.Failed)
                => TicketStatus.InProgress,
            _ when latest.Count > 0 => "CHO_CHE_BIEN",
            _ => BatchStatus.Confirmed
        };
        return new(status, portions.Length, served, cancelled);
    }

    private static IResult Problem(string code, int status, IReadOnlyList<LineError>? lineErrors = null) =>
        Results.Problem(statusCode: status, title: code, extensions: new Dictionary<string, object?>
        {
            ["code"] = code,
            ["lineErrors"] = lineErrors ?? []
        });
}
