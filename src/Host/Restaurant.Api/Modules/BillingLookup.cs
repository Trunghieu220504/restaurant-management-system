using Microsoft.EntityFrameworkCore;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Sales.Infrastructure.Persistence;

namespace Restaurant.Api.Modules;

internal static class BillingLookup
{
    public static void MapBillingLookup(this IEndpointRouteBuilder endpoints) =>
        endpoints.MapGet("/api/billing/invoice-lookup", async (string code, SalesDbContext sales, IBillingLedger ledger, CancellationToken ct) =>
        {
            code = code.Trim().ToUpperInvariant();
            if (code.Length > 32) return Missing();
            long? invoiceId = null;
            if (code.StartsWith("DH-", StringComparison.Ordinal))
            {
                var orderId = await sales.Orders.AsNoTracking().Where(order => order.MaDon == code)
                    .Select(order => (long?)order.Id).SingleOrDefaultAsync(ct);
                if (orderId.HasValue) invoiceId = await ledger.ForOrderAsync(orderId.Value, ct);
            }
            else if (code.StartsWith("HD-", StringComparison.Ordinal))
                invoiceId = await ledger.ForNumberAsync(code, ct);

            return invoiceId.HasValue && await ledger.FindAsync(invoiceId.Value, ct) is { } bill
                ? Results.Ok(bill) : Missing();
        }).RequireAuthorization(policy => policy.RequireClaim("permission", "billing.payments.collect", "billing.waivers.approve"))
            .WithTags("Billing").WithName("BillingInvoiceLookup").Produces<InvoiceView>().ProducesProblem(404);

    private static IResult Missing() => Results.Problem(statusCode: 404, title: "billing.invoice.not_found",
        extensions: new Dictionary<string, object?> { ["code"] = "billing.invoice.not_found" });
}
