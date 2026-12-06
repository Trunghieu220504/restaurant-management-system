using System.Globalization;
using System.Security.Cryptography;
using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.SalesDay.Contracts;

namespace Restaurant.Modules.Sales.Application;

public sealed record GuestSalesSession(Guid GrantId, long SessionId, Guid BusinessDayId, string TableLabel);
public sealed record GuestBatchProgress(string Status, int Total, int Served, int Cancelled);

public sealed record GuestBatchReceipt(string Id, string Status)
{
    public GuestBatchProgress? Progress { get; init; }
    public static GuestBatchReceipt From(long id, string status) => new(id.ToString(CultureInfo.InvariantCulture), status);
}

public interface IGuestOrderSessions
{
    Task<ServiceResult<GuestSalesSession>> FindAsync(string token, CancellationToken ct);
    Task<string?> LockAsync(string token, GuestSalesSession session, CancellationToken ct);
}

public sealed class GuestOrderService(IOrderStore store, ISalesDayGate days, IGuestOrderSessions sessions,
    IMenuPricing menu, TimeProvider clock)
{
    private const int MaxPortionsPerBatch = 30;
    private const int MaxPortionsPerItem = 10;
    private const int PreviousMaxPortionsPerBatch = 50;

    public async Task<ServiceResult<GuestBatchReceipt>> SubmitAsync(string token, Guid key,
        IReadOnlyList<BatchLine>? lines, CancellationToken ct)
    {
        var access = await sessions.FindAsync(token, ct);
        if (access.Value is not { } session) return ServiceResult<GuestBatchReceipt>.Fail(access.Error!);
        if (key == Guid.Empty || lines is not { Count: > 0 })
            return ServiceResult<GuestBatchReceipt>.Fail(SalesErrors.InputInvalid);
        if (lines.Count > PreviousMaxPortionsPerBatch)
            return ServiceResult<GuestBatchReceipt>.Fail(SalesErrors.GuestBatchLimit);
        if (lines.Any(line => line is null || line.OptionIds is { Count: > 20 }))
            return ServiceResult<GuestBatchReceipt>.Fail(SalesErrors.InputInvalid);

        await using var tx = await store.BeginAsync(ct);
        var day = await days.RequireOpenAsync(session.BusinessDayId, ct);
        if (!day.IsOpen) return ServiceResult<GuestBatchReceipt>.Fail(day.ErrorCode ?? SalesDayErrorCodes.DayNotOpen);

        // Seating close holds the same update lock while checking for open orders and revoking grants.
        var error = await sessions.LockAsync(token, session, ct);
        if (error is not null) return ServiceResult<GuestBatchReceipt>.Fail(error);
        var scopedKey = ScopeKey(session.GrantId, key);
        // Previously accepted batches may still be retried after the limit changes.
        if (await tx.FindGuestBatchAsync(session, scopedKey, ct) is { } earlier)
            return ServiceResult<GuestBatchReceipt>.Ok(earlier, replayed: true);
        if (lines.Count > MaxPortionsPerBatch)
            return ServiceResult<GuestBatchReceipt>.Fail(SalesErrors.GuestBatchLimit);
        if (lines.GroupBy(line => line.MenuItemId).Any(item => item.Count() > MaxPortionsPerItem))
            return ServiceResult<GuestBatchReceipt>.Fail(SalesErrors.GuestItemLimit);

        var existing = await tx.FindOpenOrderIdBySessionAsync(session.SessionId, ct);
        DonHang order;
        if (existing is { } id)
        {
            var locked = await tx.LockOrderAsync(id, ct);
            if (locked is null || locked.TrangThai != OrderStatus.Open)
                return ServiceResult<GuestBatchReceipt>.Fail(SalesErrors.OrderNotOpen);
            order = locked;
        }
        else
        {
            var created = DonHang.Create(await tx.NextOrderCodeAsync(ct), OrderTypes.DineIn,
                session.BusinessDayId, session.SessionId, session.TableLabel, null, null, clock.GetUtcNow().UtcDateTime);
            if (!created.Succeeded) return ServiceResult<GuestBatchReceipt>.Fail(created.Error!);
            order = created.Value!;
        }

        var priced = await OrderService.PriceBatchAsync(menu, session.BusinessDayId, lines, ct);
        if (!priced.Succeeded) return ServiceResult<GuestBatchReceipt>.Fail(priced.Error!, priced.LineErrors);
        var added = order.AddBatch(BatchSource.Guest, session.GrantId, null, scopedKey, priced.Value,
            clock.GetUtcNow().UtcDateTime);
        if (added.Value is not { } batch) return ServiceResult<GuestBatchReceipt>.Fail(added.Error!);
        if (existing is null) tx.Add(order);
        return await OrderService.SaveAndCommitAsync(tx, () =>
            ServiceResult<GuestBatchReceipt>.Ok(GuestBatchReceipt.From(batch.Id, batch.TrangThai)), ct);
    }

    /// <summary>
    /// Lets the guest withdraw a batch they sent while it still waits for staff (ADR-02 section 5). Locks are taken in
    /// the same order as <see cref="SubmitAsync"/>: business day, guest session, then order. A batch staff already
    /// decided on is refused, and cancelling twice returns the same receipt.
    /// </summary>
    public async Task<ServiceResult<GuestBatchReceipt>> CancelAsync(string token, long batchId, CancellationToken ct)
    {
        var access = await sessions.FindAsync(token, ct);
        if (access.Value is not { } session) return ServiceResult<GuestBatchReceipt>.Fail(access.Error!);

        await using var tx = await store.BeginAsync(ct);
        var day = await days.RequireOpenAsync(session.BusinessDayId, ct);
        if (!day.IsOpen) return ServiceResult<GuestBatchReceipt>.Fail(day.ErrorCode ?? SalesDayErrorCodes.DayNotOpen);

        var error = await sessions.LockAsync(token, session, ct);
        if (error is not null) return ServiceResult<GuestBatchReceipt>.Fail(error);

        // Another guest's or another session's batch looks the same as a missing one, like tracking does.
        if (await tx.FindGuestBatchOrderIdAsync(session, batchId, ct) is not { } orderId ||
            await tx.LockOrderAsync(orderId, ct) is not { } order ||
            order.Dots.SingleOrDefault(batch => batch.Id == batchId) is not { } target)
            return ServiceResult<GuestBatchReceipt>.Fail(SalesErrors.BatchNotFound);
        if (target.TrangThai == BatchStatus.Cancelled)
            return ServiceResult<GuestBatchReceipt>.Ok(GuestBatchReceipt.From(batchId, target.TrangThai), replayed: true);

        var cancelled = order.CancelBatch(target.SoDot);
        if (!cancelled.Succeeded) return ServiceResult<GuestBatchReceipt>.Fail(cancelled.Error!);
        return await OrderService.SaveAndCommitAsync(tx,
            () => ServiceResult<GuestBatchReceipt>.Ok(GuestBatchReceipt.From(batchId, target.TrangThai)), ct);
    }

    private static Guid ScopeKey(Guid grant, Guid requestKey)
    {
        Span<byte> input = stackalloc byte[32];
        grant.TryWriteBytes(input[..16]);
        requestKey.TryWriteBytes(input[16..]);
        return new Guid(SHA256.HashData(input).AsSpan(0, 16));
    }
}
