using Microsoft.Extensions.DependencyInjection;
using Restaurant.Modules.Inventory.Application;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class InventoryPurchaseCorrectionSqlServerTests : DayLedgerSqlFixture
{
    [SqlServerFact]
    public async Task Correcting_a_posted_receipt_keeps_its_recorded_conversion_for_existing_units()
    {
        await using var scope = services!.CreateAsyncScope();
        var provider = scope.ServiceProvider;
        var stock = provider.GetRequiredService<IInventory>();
        var corrections = provider.GetRequiredService<IInventoryCorrections>();
        var (ingredient, unit) = await MaterialAsync(provider, "RICE", "KHOI_LUONG");
        var bag = (await stock.UnitAsync(new("BAG", "Bag", "DEM"), default)).Id!.Value;
        var box = (await stock.UnitAsync(new("BOX", "Box", "DEM"), default)).Id!.Value;
        Assert.Null((await stock.ConversionAsync(ingredient, bag, new(day, 5), default)).Error);
        var original = new PurchaseInput(day, null, true, null, [new(ingredient, bag, 2, 90000)]);
        var draft = await stock.DraftAsync(original, actor, Guid.NewGuid(), default);
        Assert.Null(draft.Error);
        var id = draft.Id!.Value;
        Assert.Null((await stock.TransitionAsync(id, day, true, default)).Error);
        Assert.Null((await stock.ConversionAsync(ingredient, bag, new(day, 8), default)).Error);
        Assert.Null((await stock.ConversionAsync(ingredient, box, new(day, 20), default)).Error);

        var note = await corrections.CorrectAsync(id, new(original with { Note = "Corrected note" }, "Note typo"),
            actor, Guid.NewGuid(), default);
        Assert.Null(note.Error);
        var revised = (await stock.PurchaseAsync(note.Id!.Value, default))!;
        var unchanged = Assert.Single(revised.Lines);
        Assert.Equal(unit, unchanged.DonViChuanChotId);
        Assert.Equal(5, unchanged.HeSoChot);
        Assert.Equal(10, unchanged.SoLuongChuan);
        Assert.Equal(180000, revised.Total);
        Assert.Equal("HUY", (await stock.PurchaseAsync(id, default))!.Header.Status);

        var input = new PurchaseCorrection(original with { Lines = [new(ingredient, bag, 3, 90000), new(ingredient, box, 1, 100000)] },
            "Correct quantities");
        var key = Guid.NewGuid();
        var correction = await corrections.CorrectAsync(revised.Header.Id, input, actor, key, default);
        Assert.Null(correction.Error);
        Assert.Equal(correction, await corrections.CorrectAsync(revised.Header.Id, input, actor, key, default));
        var amended = (await stock.PurchaseAsync(correction.Id!.Value, default))!;
        Assert.Equal("HIEU_LUC", amended.Header.Status);
        Assert.Equal(15, amended.Lines.Single(line => line.DonViId == bag).SoLuongChuan);
        Assert.Equal(20, amended.Lines.Single(line => line.DonViId == box).SoLuongChuan);
        Assert.Equal(370000, amended.Total);
    }

    [SqlServerFact]
    public async Task Correcting_a_receipt_can_keep_its_supplier_after_deactivation()
    {
        await using var scope = services!.CreateAsyncScope();
        var provider = scope.ServiceProvider;
        var stock = provider.GetRequiredService<IInventory>();
        var corrections = provider.GetRequiredService<IInventoryCorrections>();
        var (ingredient, unit) = await MaterialAsync(provider, "TEA");
        var supplier = new SupplierInput("Original supplier", null, null, true);
        var supplierId = (await stock.SupplierAsync(null, supplier, default)).Id!.Value;
        var otherInactive = (await stock.SupplierAsync(null, new("Other supplier", null, null, false), default)).Id!.Value;
        var receipt = new PurchaseInput(day, supplierId, false, null, [new(ingredient, unit, 2, 100)]);
        var draft = await stock.DraftAsync(receipt, actor, Guid.NewGuid(), default);
        Assert.Null(draft.Error);
        var id = draft.Id!.Value;
        Assert.Null((await stock.TransitionAsync(id, day, true, default)).Error);
        Assert.Null((await stock.SupplierAsync(supplierId, supplier with { Active = false }, default)).Error);

        Assert.Equal("inventory.reference.not_found", (await corrections.CorrectAsync(id,
            new(receipt with { SupplierId = otherInactive }, "Change supplier"), actor, Guid.NewGuid(), default)).Error);
        Assert.Equal("HIEU_LUC", (await stock.PurchaseAsync(id, default))!.Header.Status);
        var corrected = await corrections.CorrectAsync(id, new(receipt with { Note = "Correct delivery note" }, "Note typo"),
            actor, Guid.NewGuid(), default);
        Assert.Null(corrected.Error);
        Assert.Equal(supplierId, (await stock.PurchaseAsync(corrected.Id!.Value, default))!.Header.SupplierId);
        Assert.Equal("inventory.reference.not_found", (await stock.DraftAsync(receipt, actor, Guid.NewGuid(), default)).Error);
    }
}
