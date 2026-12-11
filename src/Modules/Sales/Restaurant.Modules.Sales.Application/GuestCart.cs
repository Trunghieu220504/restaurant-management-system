using Restaurant.Modules.Catalog.Contracts;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.SalesDay.Contracts;

namespace Restaurant.Modules.Sales.Application;

public sealed record CartItem(Guid Id, Guid MenuItemId, Guid VariantId, Guid[] OptionIds, string? Note,
    int Quantity, string Name, string Variant, string[] Options, long UnitPrice);
public sealed record GuestCart(Guid Revision, CartItem[] Items)
{
    public long Total => Items.Sum(i => i.UnitPrice * i.Quantity);
    public static readonly GuestCart Empty = new(Guid.Empty, []);
    public const string Changed = "guest.cart.changed";
    public const string PriceChanged = "guest.cart.price_changed";
}
public sealed record CartChange([property: System.Text.Json.Serialization.JsonRequired] Guid Revision, Guid? Id, Guid MenuItemId, Guid VariantId, Guid[]? OptionIds,
    string? Note, [property: System.Text.Json.Serialization.JsonRequired] int Quantity);

public interface IGuestCartStore
{
    Task<GuestCart> ReadAsync(long sessionId, CancellationToken ct);
    Task SaveAsync(GuestSalesSession session, GuestCart before, GuestCart after, string action, Guid? item, CancellationToken ct);
}

public sealed class GuestCartService(IGuestCartStore carts, IOrderStore store, IGuestOrderSessions sessions,
    ISalesDayGate days, IMenuPricing pricing)
{
    public async Task<ServiceResult<GuestCart>> ExecuteAsync(string token, CartChange? change, CancellationToken ct)
    {
        static ServiceResult<GuestCart> Fail(string code) => ServiceResult<GuestCart>.Fail(code);
        var access = await sessions.FindAsync(token, ct);
        if (access.Value is not { } session) return Fail(access.Error!);
        if (change is null) return ServiceResult<GuestCart>.Ok(await carts.ReadAsync(session.SessionId, ct));
        if (change.Quantity is < 0 or > 10 || change.Note?.Length > 2000 || change.OptionIds?.Length > 20 ||
            (change.Id is null && change.Quantity == 0)) return Fail(SalesErrors.InputInvalid);

        await using var tx = await store.BeginAsync(ct);
        var day = await days.RequireOpenAsync(session.BusinessDayId, ct);
        if (!day.IsOpen) return Fail(day.ErrorCode ?? SalesDayErrorCodes.DayNotOpen);
        var error = await sessions.LockAsync(token, session, ct);
        if (error is not null) return Fail(error);
        var cart = await carts.ReadAsync(session.SessionId, ct);
        // Check inside the session lock: a delayed edit can never resurrect a submitted line.
        if (cart.Revision != change.Revision) return Fail(GuestCart.Changed);
        var items = cart.Items.ToList();
        var index = items.FindIndex(i => i.Id == change.Id);
        if (change.Id.HasValue && index < 0) return Fail(GuestCart.Changed);
        var id = change.Id ?? Guid.NewGuid();
        var action = "CART_ITEM_REMOVED";
        if (change.Quantity == 0) items.RemoveAt(index);
        else
        {
            var options = (change.OptionIds ?? []).Order().ToArray();
            if (options.Distinct().Count() != options.Length) return Fail(SalesErrors.InputInvalid);
            var check = await pricing.PriceAsync(new(session.BusinessDayId,
                [new(1, change.MenuItemId, change.VariantId, options)]), ct);
            if (!check.IsValid || check.Lines.Count != 1) return Fail(SalesErrors.BatchLineInvalid);
            var price = check.Lines[0];
            var note = string.IsNullOrWhiteSpace(change.Note) ? null : change.Note.Trim();
            var quantity = change.Quantity;
            if (index < 0)
            {
                index = items.FindIndex(i => i.MenuItemId == price.MenuItemId && i.VariantId == price.VariantId &&
                    i.Note == note && i.OptionIds.SequenceEqual(options));
                if (index >= 0)
                {
                    id = items[index].Id;
                    quantity += items[index].Quantity;
                }
            }
            var item = new CartItem(id, price.MenuItemId, price.VariantId, options, note, quantity, price.MenuItemName,
                price.VariantName, price.Options.Select(o => o.OptionName).ToArray(), price.UnitPrice);
            action = index < 0 ? "CART_ITEM_ADDED" : "CART_ITEM_UPDATED";
            if (index < 0) items.Add(item);
            else items[index] = item;
            if (items.Sum(i => i.Quantity) > 30) return Fail(SalesErrors.GuestBatchLimit);
            if (items.Where(i => i.MenuItemId == item.MenuItemId).Sum(i => i.Quantity) > 10)
                return Fail(SalesErrors.GuestItemLimit);
        }

        var result = new GuestCart(Guid.NewGuid(), items.ToArray());
        await carts.SaveAsync(session, cart, result, action, id, ct);
        await tx.CommitAsync(ct);
        return ServiceResult<GuestCart>.Ok(result);
    }
}
