using Microsoft.AspNetCore.Mvc;
using Restaurant.Modules.Billing.Application;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using System.Globalization;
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
            ? ServiceResult<GuestSalesSession>.Ok(new(grant.Id, grant.SessionId, grant.BusinessDayId, grant.TableName, grant.TableId))
            : ServiceResult<GuestSalesSession>.Fail(access.Error!);
    }

    public Task<string?> LockAsync(string token, GuestSalesSession session, CancellationToken ct) =>
        grants.LockAsync(token, session.GrantId, session.SessionId,
            sales.Database.CurrentTransaction!.GetDbTransaction(), ct);
}

public sealed record GuestOrderItem(string Name, string Variant, string Status, int Quantity, Guid MenuItemId,
    long UnitPrice, string? Note, string[] Options)
{
    public long Total => Status is BatchStatus.Cancelled or BatchStatus.Rejected ? 0 : Quantity * UnitPrice;
}
public sealed record GuestPayment(string Status, decimal Paid, decimal Due);
public sealed record GuestOrderBatch(string Id, DateTime CreatedAt, IReadOnlyList<GuestOrderItem> Items,
    string OrderCode, int Number, string Status, GuestPayment? Payment)
{
    public long Total => Items.Sum(i => i.Total);
}

internal static class GuestOrders
{
    private const string Batches = "/api/public/guest-access/batches";
    private sealed record GuestBatchRequest(IReadOnlyList<BatchLine>? Lines, Guid? CartRevision = null);

    public static void MapGuestOrders(this IEndpointRouteBuilder endpoints)
    {
        var cart = endpoints.MapGroup("/api/public/guest-access/cart").AllowAnonymous().WithTags("Guest orders");
        cart.MapGet("", (HttpContext http, [FromServices] GuestCartService service, CancellationToken ct) =>
            CartAsync(http, service, null, ct)).RequireRateLimiting("qr-read").WithName("GuestCartRead").Produces<GuestCart>();
        cart.MapPut("", (CartChange change, HttpContext http, [FromServices] GuestCartService service, CancellationToken ct) =>
            CartAsync(http, service, change, ct)).RequireRateLimiting("qr-cart").WithName("GuestCartChange").Produces<GuestCart>()
            .ProducesProblem(400).ProducesProblem(401).ProducesProblem(409).ProducesProblem(429);
        var batches = endpoints.MapGroup(Batches).AllowAnonymous().WithTags("Guest orders");
        batches.MapGet("", async (HttpContext http, [FromServices] IBillingLedger billing, [FromServices] IGuestOrderSessions sessions,
            [FromServices] SalesDbContext sales, [FromServices] FulfillmentDbContext fulfillment, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            if (GuestBrowserAccess.Token(http.Request) is not { } token) return Problem("qr.token.missing", 401);
            var access = await sessions.FindAsync(token, ct);
            if (access.Value is not { } session) return Problem(access.Error!, 401);

            var portions = await (from batch in sales.Batches.AsNoTracking()
                                  join order in sales.Orders on batch.DonHangId equals order.Id
                                  join portion in sales.Portions on batch.Id equals portion.DotGoiMonId
                                  where order.PhienSuDungId == session.SessionId && order.NgayBanId == session.BusinessDayId &&
                                      batch.Nguon == BatchSource.Guest
                                  orderby batch.Id descending, portion.Id
                                  select new
                                  {
                                      BatchId = batch.Id,
                                      batch.TaoLuc,
                                      batch.SoDot,
                                      batch.DonHangId,
                                      order.MaDon,
                                      OrderState = order.TrangThai,
                                      portion.MonId,
                                      portion.GiaMonChot,
                                      portion.GhiChu,
                                      BatchStatus = batch.TrangThai,
                                      PortionId = portion.Id,
                                      PortionStatus = portion.TrangThai,
                                      portion.TenMonChot,
                                      portion.TenBienTheChot
                                  }).ToArrayAsync(ct);
            var activeIds = portions.Where(p => p.BatchStatus == BatchStatus.Confirmed &&
                p.PortionStatus != PortionStatus.Cancelled).Select(p => p.PortionId).ToArray();
            var tickets = await ReadLatestStatusesAsync(activeIds, fulfillment, ct);
            var ids = portions.Select(p => p.PortionId).ToArray();
            var extras = (await sales.PortionOptions.AsNoTracking().Where(o => ids.Contains(o.ChiTietDonId))
                .OrderBy(o => o.TuyChonId).Select(o => new { o.ChiTietDonId, o.TenTuyChonChot, o.GiaCongChot })
                .ToArrayAsync(ct)).ToLookup(o => o.ChiTietDonId);
            var payments = new Dictionary<long, GuestPayment>();
            foreach (var id in portions.Select(p => p.DonHangId).Distinct())
            {
                if (await billing.ForOrderAsync(id, ct) is { } invoiceId &&
                    await billing.FindAsync(invoiceId, ct) is { } invoice && invoice.OrderId == id)
                    payments[id] = new(invoice.PaymentStatus, invoice.NetCollected, invoice.Due);
            }
            var history = portions.GroupBy(p => p.BatchId).Select(batch =>
            {
                var first = batch.First();
                var items = batch.GroupBy(p => new
                {
                    p.MonId,
                    p.TenMonChot,
                    p.TenBienTheChot,
                    p.GhiChu,
                    Price = p.GiaMonChot + extras[p.PortionId].Sum(o => o.GiaCongChot),
                    Options = System.Text.Json.JsonSerializer.Serialize(extras[p.PortionId].Select(o => o.TenTuyChonChot)),
                    Status = p.OrderState == OrderStatus.Cancelled ? BatchStatus.Cancelled :
                        GuestItemStatus(p.BatchStatus, p.PortionStatus, tickets.GetValueOrDefault(p.PortionId))
                }).Select(line => new GuestOrderItem(line.Key.TenMonChot, line.Key.TenBienTheChot,
                    line.Key.Status, line.Count(), line.Key.MonId, line.Key.Price, line.Key.GhiChu,
                    extras[line.First().PortionId].Select(o => o.TenTuyChonChot).ToArray())).ToArray();
                var states = items.Select(i => i.Status).Distinct().ToArray();
                var status = states.Length == 1 ? states[0] :
                    states.All(v => v is "DA_PHUC_VU" or BatchStatus.Cancelled) ? "DA_HOAN_TAT" : first.BatchStatus;
                return new GuestOrderBatch(batch.Key.ToString(CultureInfo.InvariantCulture),
                    DateTime.SpecifyKind(first.TaoLuc, DateTimeKind.Utc), items, first.MaDon, first.SoDot,
                    status, payments.GetValueOrDefault(first.DonHangId));
            }).ToArray();
            return Results.Ok(history);
        }).RequireRateLimiting("qr-read").WithName("GuestListBatches").Produces<GuestOrderBatch[]>()
            .ProducesProblem(401).ProducesProblem(429);

        batches.MapPost("", async (GuestBatchRequest body, HttpContext http, [FromServices] GuestOrderService service,
            [FromHeader(Name = "Idempotency-Key")] string? requestKey, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            if (GuestBrowserAccess.Token(http.Request) is not { } token) return Problem("qr.token.missing", 401);
            Guid.TryParse(requestKey, out var key);
            var result = await service.SubmitAsync(token, key, body.Lines, ct, body.CartRevision);
            if (result.Value is { } receipt)
                return result.Replayed ? Results.Ok(receipt) : Results.Created($"{Batches}/{receipt.Id}", receipt);
            var status = result.Error switch
            {
                "qr.token.invalid" or "qr.token.expired" or "qr.token.revoked" => 401,
                GuestCart.Changed or GuestCart.PriceChanged or SalesErrors.OrderNotOpen or SalesErrors.OrderChanged or SalesErrors.OrderSessionHasOpenOrder => 409,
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
                SalesErrors.BatchGuestReadOnly or SalesErrors.BatchNotPending or SalesErrors.OrderNotOpen or
                    SalesErrors.OrderChanged or SalesDayErrorCodes.DayNotOpen => 409,
                _ => 400
            };
            return Problem(result.Error!, status);
        }).RequireRateLimiting("qr-submit").WithName("GuestCancelBatch").Produces<GuestBatchReceipt>()
            .ProducesProblem(401).ProducesProblem(404).ProducesProblem(409).ProducesProblem(429);
    }

    private static async Task<IResult> CartAsync(HttpContext http, GuestCartService service, CartChange? change, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (GuestBrowserAccess.Token(http.Request) is not { } token) return Problem("qr.token.missing", 401);
        var result = await service.ExecuteAsync(token, change, ct);
        if (result.Value is { } cart) return Results.Ok(cart);
        var error = result.Error!;
        return Problem(error, error.StartsWith("qr.token.", StringComparison.Ordinal) ? 401 :
            error == GuestCart.Changed ? 409 : 400);
    }

    private static async Task<GuestBatchProgress> ReadProgressAsync(long batchId, bool orderClosed, SalesDbContext sales,
        FulfillmentDbContext fulfillment, CancellationToken ct)
    {
        var portions = await sales.Portions.AsNoTracking().Where(portion => portion.DotGoiMonId == batchId)
            .Select(portion => new { portion.Id, portion.TrangThai }).ToArrayAsync(ct);
        var activeIds = portions.Where(portion => portion.TrangThai != PortionStatus.Cancelled).Select(portion => portion.Id).ToArray();
        var latest = await ReadLatestStatusesAsync(activeIds, fulfillment, ct);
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

    private static Task<Dictionary<long, string>> ReadLatestStatusesAsync(long[] portionIds,
        FulfillmentDbContext fulfillment, CancellationToken ct) =>
        fulfillment.Tickets.AsNoTracking()
            .Where(ticket => portionIds.Contains(ticket.ChiTietDonId) &&
                !fulfillment.Tickets.Any(newer => newer.ChiTietDonId == ticket.ChiTietDonId && newer.Lan > ticket.Lan))
            .ToDictionaryAsync(ticket => ticket.ChiTietDonId, ticket => ticket.TrangThai, ct);

    private static string GuestItemStatus(string batchStatus, string portionStatus, string? ticketStatus)
    {
        if (batchStatus is BatchStatus.Rejected or BatchStatus.Cancelled) return batchStatus;
        if (portionStatus == PortionStatus.Cancelled) return BatchStatus.Cancelled;
        if (batchStatus != BatchStatus.Confirmed) return batchStatus;
        return ticketStatus switch
        {
            TicketStatus.Served => "DA_PHUC_VU",
            TicketStatus.InProgress or TicketStatus.Ready or TicketStatus.Cancelled => ticketStatus,
            _ => "CHO_CHE_BIEN"
        };
    }

    private static IResult Problem(string code, int status, IReadOnlyList<LineError>? lineErrors = null) =>
        Results.Problem(statusCode: status, title: code, extensions: new Dictionary<string, object?>
        {
            ["code"] = code,
            ["lineErrors"] = lineErrors ?? []
        });
}
