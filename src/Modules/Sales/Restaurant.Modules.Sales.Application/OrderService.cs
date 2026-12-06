using System.Security.Cryptography;
using System.Text.Json;
using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Billing.Contracts;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Contracts;
using Restaurant.Modules.SalesDay.Contracts;
using Restaurant.Modules.Seating.Contracts;

namespace Restaurant.Modules.Sales.Application;

/// <summary>
/// Create an order, add a batch, withdraw a batch. Every write follows the same order (ADR-01): open the transaction,
/// pass the business day gate (shared day lock), then lock and change the order. It talks to the other modules only
/// through their Contracts, so each of them can be replaced by a fake in tests.
/// </summary>
public sealed class OrderService(
    IOrderStore store, ISessionLookup sessions, IOrderSessionLock sessionLock, ISalesDayGate dayGate, IMenuPricing menu,
    IInvoiceCharging charging, TimeProvider clock) : IOrderCommands
{
    public async Task<ServiceResult<OrderView>> CreateOrderAsync(CreateOrderCommand command, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(command);
        var validation = ValidateDestination(command);
        if (validation is not null) return Fail<OrderView>(validation);

        await using var tx = await store.BeginAsync(ct);
        return await CreateAsync(tx, command, null, Guid.Empty, null, ct);
    }

    public async Task<ServiceResult<OrderView>> CreateWithBatchAsync(PlaceOrderRequest request, Guid actor, Guid key, CancellationToken ct)
    {
        if (key == Guid.Empty || actor == Guid.Empty) return Fail<OrderView>(SalesErrors.InputInvalid);
        if (request.Lines is null || request.Lines.Count == 0) return Fail<OrderView>(SalesErrors.BatchEmpty);
        if (request.Lines.Count > 20 || request.Lines.Any(x => x is null)) return Fail<OrderView>(SalesErrors.InputInvalid);

        var command = new CreateOrderCommand(request.Type, request.SessionId, request.BusinessDayId, request.CustomerName, actor);
        var validation = ValidateDestination(command);
        if (validation is not null) return Fail<OrderView>(validation);
        var fingerprint = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(request)));
        await using var tx = await store.BeginAsync(ct);
        var previous = await tx.FindByInitialBatchKeyAsync(key, ct);
        if (previous is not null) return Replay(previous, actor, fingerprint);

        return await CreateAsync(tx, command, request, key, fingerprint, ct);
    }

    private static string? ValidateDestination(CreateOrderCommand command)
    {
        var dineIn = command.Type == OrderTypes.DineIn;
        if (!dineIn && command.Type != OrderTypes.Takeaway) return SalesErrors.InputInvalid;
        if (dineIn && command.SessionId is null) return SalesErrors.OrderSessionRequired;
        if (!dineIn && command.SessionId is not null) return SalesErrors.OrderSessionForbidden;
        return (dineIn ? command.BusinessDayId is not null : command.BusinessDayId is null || command.BusinessDayId == Guid.Empty)
            ? SalesErrors.InputInvalid : null;
    }

    private static ServiceResult<OrderView> Replay(DonHang previous, Guid actor, string fingerprint) =>
        previous.NguoiTaoId == actor && previous.DauVanTayTao == fingerprint
            ? ServiceResult<OrderView>.Ok(ToView(previous), replayed: true)
            : Fail<OrderView>(SalesErrors.OrderChanged);

    private async Task<ServiceResult<OrderView>> CreateAsync(IOrderTransaction tx, CreateOrderCommand command,
        PlaceOrderRequest? request, Guid key, string? fingerprint, CancellationToken ct)
    {
        var dineIn = command.Type == OrderTypes.DineIn;

        var dayId = command.BusinessDayId.GetValueOrDefault();
        string? tableLabel = null;
        if (dineIn)
        {
            // Read-only and lock-free: "closed" is final, and the session's day never changes.
            var check = await sessions.CheckOpenAsync(command.SessionId!.Value, ct);
            if (check.Session is null) return Fail<OrderView>(check.ErrorCode ?? SalesErrors.InputInvalid);
            dayId = check.Session.BusinessDayId;
            tableLabel = check.Session.TableLabel;
        }

        var gate = await dayGate.RequireOpenAsync(dayId, ct);
        if (!gate.IsOpen) return Fail<OrderView>(gate.ErrorCode ?? SalesDayErrorCodes.DayNotOpen);
        if (dineIn)
        {
            // Seating closes sessions under the same row lock. Hold it until the first batch commits.
            var locked = await sessionLock.LockOpenAsync(command.SessionId!.Value, ct);
            if (locked.Session is null) return Fail<OrderView>(locked.ErrorCode ?? SalesErrors.InputInvalid);
            tableLabel = locked.Session.TableLabel;
        }

        // Order-code allocation holds the creation lock through commit. Recheck retries after acquiring it.
        var code = await tx.NextOrderCodeAsync(ct);
        if (request is not null && await tx.FindByInitialBatchKeyAsync(key, ct) is { } previous)
            return Replay(previous, command.Actor, fingerprint!);
        if (dineIn && await tx.FindOpenOrderIdBySessionAsync(command.SessionId!.Value, ct) is not null)
            return Fail<OrderView>(SalesErrors.OrderSessionHasOpenOrder);

        var now = clock.GetUtcNow().UtcDateTime;
        var created = DonHang.Create(code, command.Type, dayId, command.SessionId, tableLabel,
            command.CustomerName, command.Actor, now, request?.CustomerPhone, request?.Note, fingerprint);
        if (!created.Succeeded) return Fail<OrderView>(created.Error!);

        var order = created.Value!;
        if (request is not null)
        {
            var priced = await PriceBatchAsync(menu, dayId, request.Lines!, ct);
            if (!priced.Succeeded) return Fail<OrderView>(priced.Error!, priced.LineErrors);
            var added = order.AddBatch(BatchSource.Staff, null, command.Actor, key, priced.Value, now);
            if (!added.Succeeded) return Fail<OrderView>(added.Error!);
        }
        tx.Add(order);
        return await SaveAndCommitAsync(tx, () => ServiceResult<OrderView>.Ok(ToView(order)), ct);
    }

    public async Task<ServiceResult<BatchView>> AddBatchAsync(AddBatchCommand command, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(command);
        if (command.OrderId <= 0 || command.RequestKey == Guid.Empty) return Fail<BatchView>(SalesErrors.InputInvalid);
        if (command.Lines is null || command.Lines.Count == 0) return Fail<BatchView>(SalesErrors.BatchEmpty);
        if (command.Lines.Any(x => x is null)) return Fail<BatchView>(SalesErrors.InputInvalid);

        await using var tx = await store.BeginAsync(ct);

        var gated = await GateOrderDayAsync(tx, command.OrderId, ct);
        if (gated is not null) return Fail<BatchView>(gated);
        var order = await tx.LockOrderAsync(command.OrderId, ct);
        if (order is null) return Fail<BatchView>(SalesErrors.OrderNotFound);

        // A retried request must not add a second batch, even if the order has moved on since.
        var earlier = order.Dots.FirstOrDefault(x => x.KhoaYeuCau == command.RequestKey);
        if (earlier is not null) return ServiceResult<BatchView>.Ok(ToView(order, earlier), replayed: true);
        if (order.TrangThai != OrderStatus.Open) return Fail<BatchView>(SalesErrors.OrderNotOpen);

        var priced = await PriceBatchAsync(menu, order.NgayBanId, command.Lines, ct);
        if (!priced.Succeeded) return Fail<BatchView>(priced.Error!, priced.LineErrors);
        var added = order.AddBatch(command.Source, command.GuestGrantId, command.StaffId, command.RequestKey, priced.Value,
            clock.GetUtcNow().UtcDateTime);
        if (!added.Succeeded) return Fail<BatchView>(added.Error!);

        var batch = added.Value!;
        return await SaveAndCommitAsync(tx, () => ServiceResult<BatchView>.Ok(ToView(order, batch)), ct);
    }

    internal static async Task<ServiceResult<IReadOnlyList<NewPortion>>> PriceBatchAsync(
        IMenuPricing menu, Guid dayId, IReadOnlyList<BatchLine> lines, CancellationToken ct)
    {
        var priced = await menu.PriceAsync(new MenuPricingRequest(dayId,
            [.. lines.Select((line, index) =>
                new MenuLineSelection(index + 1, line.MenuItemId, line.VariantId, line.OptionIds ?? []))]), ct);
        if (!priced.IsValid)
            return Fail<IReadOnlyList<NewPortion>>(SalesErrors.BatchLineInvalid, [.. priced.Errors.Select(e => new LineError(e.LineNo, e.Code))]);
        var byLine = priced.Lines.GroupBy(x => x.LineNo).ToDictionary(x => x.Key, x => x.First());
        if (priced.Lines.Count != lines.Count || Enumerable.Range(1, lines.Count).Any(n => !byLine.ContainsKey(n)))
            return Fail<IReadOnlyList<NewPortion>>(SalesErrors.PricingInconsistent);
        // The snapshot stored on the portion (and later charged) must be of what was asked for, line by line.
        if (lines.Select((line, index) => (line, priced: byLine[index + 1])).Any(x => !Answers(x.line, x.priced)))
            return Fail<IReadOnlyList<NewPortion>>(SalesErrors.PricingInconsistent);

        var portions = lines.Select((line, index) =>
        {
            var p = byLine[index + 1];
            return new NewPortion(p.MenuItemId, p.VariantId, p.MenuItemName, p.VariantName, p.VariantPrice, p.Station, line.Note,
                [.. p.Options.Select(o => new NewOption(o.OptionId, o.GroupId, o.GroupName, o.GroupKind, o.OptionName, o.Surcharge))]);
        }).ToList();

        return ServiceResult<IReadOnlyList<NewPortion>>.Ok(portions);
    }

    /// <summary>True when the priced line is for the same dish, variant and options as the requested one.</summary>
    private static bool Answers(BatchLine requested, PricedMenuLine priced) =>
        priced.MenuItemId == requested.MenuItemId && priced.VariantId == requested.VariantId &&
        priced.Options.Select(o => o.OptionId).Order().SequenceEqual((requested.OptionIds ?? []).Order());

    private static bool Answers(ChiTietDon portion, PricedMenuLine? priced) =>
        priced is not null && priced.MenuItemId == portion.MonId && priced.VariantId == portion.BienTheId &&
        priced.Options.Select(x => x.OptionId).Order().SequenceEqual(portion.Options.Select(x => x.TuyChonId).Order());

    /// <summary>Withdraws a batch that has not been decided yet (confirmed batches are reduced portion by portion).</summary>
    public async Task<ServiceResult<BatchView>> CancelBatchAsync(CancelBatchCommand command, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(command);
        if (command.OrderId <= 0 || command.BatchNumber <= 0) return Fail<BatchView>(SalesErrors.InputInvalid);

        await using var tx = await store.BeginAsync(ct);

        var gated = await GateOrderDayAsync(tx, command.OrderId, ct);
        if (gated is not null) return Fail<BatchView>(gated);
        var order = await tx.LockOrderAsync(command.OrderId, ct);
        if (order is null) return Fail<BatchView>(SalesErrors.OrderNotFound);

        var cancelled = order.CancelBatch(command.BatchNumber);
        if (!cancelled.Succeeded) return Fail<BatchView>(cancelled.Error!);

        var batch = order.Dots.Single(x => x.SoDot == command.BatchNumber);
        return await SaveAndCommitAsync(tx, () => ServiceResult<BatchView>.Ok(ToView(order, batch)), ct);
    }

    public async Task<ServiceResult<BatchView>> ConfirmBatchAsync(ConfirmBatchCommand command, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(command);
        if (command.OrderId <= 0 || command.BatchNumber <= 0 || command.Actor == Guid.Empty)
            return Fail<BatchView>(SalesErrors.InputInvalid);

        await using var tx = await store.BeginAsync(ct);
        var gated = await GateOrderDayAsync(tx, command.OrderId, ct);
        if (gated is not null) return Fail<BatchView>(gated);
        var order = await tx.LockOrderAsync(command.OrderId, ct);
        if (order is null) return Fail<BatchView>(SalesErrors.OrderNotFound);
        var batch = order.Dots.SingleOrDefault(x => x.SoDot == command.BatchNumber);
        if (batch is null) return Fail<BatchView>(SalesErrors.BatchNotFound);
        if (batch.TrangThai != BatchStatus.Pending) return Fail<BatchView>(SalesErrors.BatchNotPending);

        var pending = batch.Portions.Where(x => x.TrangThai == PortionStatus.Pending).ToArray();
        if (pending.Length == 0) return Fail<BatchView>(SalesErrors.BatchEmpty);
        var priced = await menu.PriceAsync(new MenuPricingRequest(order.NgayBanId,
            [.. pending.Select((portion, index) => new MenuLineSelection(index + 1, portion.MonId, portion.BienTheId,
                [.. portion.Options.Select(option => option.TuyChonId)]))]), ct);
        if (!priced.IsValid)
            return Fail<BatchView>(SalesErrors.BatchLineInvalid, [.. priced.Errors.Select(e => new LineError(e.LineNo, e.Code))]);
        var byLine = priced.Lines.GroupBy(x => x.LineNo).ToDictionary(x => x.Key, x => x.First());
        if (priced.Lines.Count != pending.Length || pending.Select((portion, index) =>
                byLine.TryGetValue(index + 1, out var answer) && Answers(portion, answer)).Any(valid => !valid))
            return Fail<BatchView>(SalesErrors.PricingInconsistent);
        if (pending.Select(portion => portion.GiaMonChot + portion.Options.Sum(x => x.GiaCongChot))
            .Zip(priced.Lines.OrderBy(x => x.LineNo), (stored, current) => stored == current.UnitPrice).Any(equal => !equal))
            return Fail<BatchView>(SalesErrors.PricingChanged);

        var confirmed = order.ConfirmBatch(command.BatchNumber, command.Actor, clock.GetUtcNow().UtcDateTime);
        if (!confirmed.Succeeded) return Fail<BatchView>(confirmed.Error!);
        // Billing joins the Sales transaction through the host adapter. A charge or Outbox failure
        // must roll back the obligation and confirmation together.
        var charged = await charging.ChargeConfirmedBatchAsync(new ChargeBatchRequest(order.Id, batch.Id,
            order.NgayBanId, batch.KhoaYeuCau, command.Actor,
            [.. batch.Portions.Where(x => x.TrangThai == PortionStatus.Confirmed).Select(x => new ChargeLine(x.Id,
                string.Join(", ", new[] { x.TenMonChot, x.TenBienTheChot }.Concat(x.Options.Select(o => o.TenTuyChonChot))),
                x.GiaMonChot + x.Options.Sum(o => o.GiaCongChot)))]), ct);
        if (!charged.IsCharged) return Fail<BatchView>(charged.ErrorCode ?? BillingErrorCodes.LineInvalid);

        await tx.StageBatchConfirmedAsync(new BatchConfirmed(order.Id, batch.Id, batch.SoDot,
            [.. batch.Portions.Where(x => x.TrangThai == PortionStatus.Confirmed)
                .Select(x => new ConfirmedPortion(x.Id, x.TramChot))]),
            batch.Id, order.SoLanCapNhat, ct);
        return await SaveAndCommitAsync(tx, () => ServiceResult<BatchView>.Ok(ToView(order, batch)), ct);
    }

    public async Task<ServiceResult<BatchView>> RejectBatchAsync(RejectBatchCommand command, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(command);
        if (command.OrderId <= 0 || command.BatchNumber <= 0 || command.Actor == Guid.Empty)
            return Fail<BatchView>(SalesErrors.InputInvalid);

        await using var tx = await store.BeginAsync(ct);
        var gated = await GateOrderDayAsync(tx, command.OrderId, ct);
        if (gated is not null) return Fail<BatchView>(gated);
        var order = await tx.LockOrderAsync(command.OrderId, ct);
        if (order is null) return Fail<BatchView>(SalesErrors.OrderNotFound);
        var rejected = order.RejectBatch(command.BatchNumber, command.Actor, command.Reason, clock.GetUtcNow().UtcDateTime);
        if (!rejected.Succeeded) return Fail<BatchView>(rejected.Error!);
        var batch = order.Dots.Single(x => x.SoDot == command.BatchNumber);
        return await SaveAndCommitAsync(tx, () => ServiceResult<BatchView>.Ok(ToView(order, batch)), ct);
    }

    /// <summary>
    /// Finds the order's day without a lock, then takes the day lock through the gate (day before order).
    /// Returns an error code, or null when the day is open.
    /// </summary>
    private async Task<string?> GateOrderDayAsync(IOrderTransaction tx, long orderId, CancellationToken ct)
    {
        var dayId = await tx.FindBusinessDayAsync(orderId, ct);
        if (dayId is null) return SalesErrors.OrderNotFound;
        var gate = await dayGate.RequireOpenAsync(dayId.Value, ct);
        return gate.IsOpen ? null : gate.ErrorCode ?? SalesDayErrorCodes.DayNotOpen;
    }

    internal static async Task<ServiceResult<T>> SaveAndCommitAsync<T>(
        IOrderTransaction tx, Func<ServiceResult<T>> success, CancellationToken ct) where T : class
    {
        try
        {
            await tx.SaveAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (StoreConflictException conflict)
        {
            return Fail<T>(conflict.Reason == StoreConflict.OpenOrderForSession
                ? SalesErrors.OrderSessionHasOpenOrder : SalesErrors.OrderChanged);
        }

        // Built after the save so database-generated ids are filled in.
        return success();
    }

    private static ServiceResult<T> Fail<T>(string error, IReadOnlyList<LineError>? lines = null) where T : class =>
        ServiceResult<T>.Fail(error, lines);

    private static OrderView ToView(DonHang order) => new(
        order.Id, order.MaDon, order.Loai, order.NgayBanId, order.PhienSuDungId, order.NhanBanLucTao, order.TenKhach,
        order.TrangThai, new DateTimeOffset(order.TaoLuc, TimeSpan.Zero), order.SoDienThoaiKhach, order.GhiChu);

    private static BatchView ToView(DonHang order, DotGoiMon batch)
    {
        var portions = batch.Portions.Select(p => new PortionView(
            p.Id, p.TenMonChot, p.TenBienTheChot, p.TramChot, p.GhiChu, p.GiaMonChot + p.Options.Sum(o => o.GiaCongChot),
            [.. p.Options.Select(o => o.TenTuyChonChot)], p.TrangThai)).ToList();
        return new BatchView(order.Id, batch.Id, batch.SoDot, batch.TrangThai, portions,
            portions.Where(x => x.Status != PortionStatus.Cancelled).Sum(x => x.UnitPrice));
    }
}
