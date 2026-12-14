using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Restaurant.Modules.Billing.Application;

namespace Restaurant.Modules.Billing.Presentation;

public static class BillingEndpoints
{
    public static RouteGroupBuilder MapBillingEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var billing = endpoints.MapGroup("/api/billing").WithTags("Billing").RequireAuthorization();
        var read = billing.MapGroup("").RequireAuthorization(policy => policy.RequireClaim("permission",
            "billing.payments.collect", "billing.waivers.approve"));
        read.MapGet("/invoices/{id:long}", (long id, IBillingLedger ledger, [FromServices] IInvoiceDisplayDirectory directory, CancellationToken ct) =>
            ReadInvoiceAsync(id, ledger, directory, ct))
            .WithName("BillingInvoice").Produces<InvoiceView>();
        read.MapGet("/orders/{orderId:long}/invoice", async (long orderId, IBillingLedger ledger, [FromServices] IInvoiceDisplayDirectory directory, CancellationToken ct) =>
            await ReadInvoiceAsync(await ledger.ForOrderAsync(orderId, ct), ledger, directory, ct))
            .WithName("BillingOrderInvoice").Produces<InvoiceView>();
        read.MapGet("/documents/{id:long}", async (long id, IBillingLedger ledger, CancellationToken ct) =>
            await ledger.DocumentAsync(id, ct) is { } json ? Results.Content(json, "application/json") : Problem("billing.document.not_found", 404))
            .WithName("BillingDocument").Produces<PrintableBill>();
        var collect = billing.MapGroup("/invoices/{id:long}/payments").RequireAuthorization(policy => policy.RequireClaim("permission", "billing.payments.collect"));
        var editInvoice = billing.MapGroup("").RequireAuthorization(policy => policy.RequireRole("Staff", "Manager")
            .RequireClaim("permission", "billing.payments.collect"));
        editInvoice.MapPut("/invoices/{id:long}/discount", (long id, SetInvoiceDiscount body, HttpContext http,
            [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
            Write(http, requestKey, (actor, key) => ledger.SetDiscountAsync(id, body, actor, key, ct)))
            .WithName("BillingSetInvoiceDiscount").Produces<MoneyResult>().ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
        editInvoice.MapPost("/orders/{orderId:long}/invoice/void", (long orderId, VoidInvoiceRequest body, HttpContext http,
            [FromHeader(Name = "Idempotency-Key")] string? requestKey, [FromServices] IVoidUnpaidInvoice service, CancellationToken ct) =>
            Write(http, requestKey, (actor, key) => service.VoidAsync(orderId, body.BusinessDayId, actor, key, body.Reason, ct)))
            .RequireAuthorization(policy => policy.RequireClaim("permission", "sales.orders.manage"))
            .WithName("BillingVoidUnpaidInvoice").Produces<MoneyResult>().ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
        collect.MapPost("", (long id, CollectPayment body, HttpContext http, [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
            Write(http, requestKey, (actor, key) => body.BankReference?.Trim().StartsWith("SePay-", StringComparison.OrdinalIgnoreCase) == true
                ? Task.FromResult(new MoneyResult(null, "billing.input.invalid"))
                : ledger.CollectAsync(id, body, actor, key, ct))).WithName("BillingCollect").Produces<MoneyResult>().ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
        collect.MapPost("/{paymentId:long}/confirm", (long id, long paymentId, TransferDecision body, HttpContext http, [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
            Write(http, requestKey, (actor, key) => ledger.DecideAsync(id, paymentId, body, true, actor, key, ct))).WithName("BillingConfirm").Produces<MoneyResult>().ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
        collect.MapPost("/{paymentId:long}/cancel", (long id, long paymentId, TransferDecision body, HttpContext http, [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
            Write(http, requestKey, (actor, key) => ledger.DecideAsync(id, paymentId, body, false, actor, key, ct))).WithName("BillingCancel").Produces<MoneyResult>().ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
        billing.MapPost("/invoices/{id:long}/waivers", (long id, WaiveBalance body, HttpContext http, [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
            Write(http, requestKey, (actor, key) => ledger.WaiveAsync(id, body, actor, key, ct)))
            .RequireAuthorization(policy => policy.RequireClaim("permission", "billing.waivers.approve")).WithName("BillingWaive").Produces<MoneyResult>().ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
        billing.MapPost("/orders/{orderId:long}/close", async (long orderId, CloseOrderRequest body, ICloseOrder service, CancellationToken ct) =>
        {
            var result = await service.CloseAsync(orderId, body.BusinessDayId, ct);
            return result.Error is { } error ? Problem(error, error.EndsWith(".not_found", StringComparison.Ordinal) ? 404 : 409) : Results.Ok(result);
        }).RequireAuthorization(p => p.RequireClaim("permission", "sales.orders.manage"))
            .WithName("BillingCloseOrder").Produces<MoneyResult>().ProducesProblem(409).ProducesProblem(404);
        var refunds = billing.MapGroup("/invoices/{id:long}");
        refunds.MapGet("/refunds", (long id, IBillingLedger ledger, CancellationToken ct) => ledger.RefundsAsync(id, ct))
            .RequireAuthorization(p => p.RequireClaim("permission", "billing.refunds.request", "billing.refunds.approve", "billing.refunds.pay"));
        billing.MapPost("/payments/{paymentId:long}/refunds", (long paymentId, RefundRequest body, HttpContext http,
            [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
            Write(http, requestKey, (actor, key) => ledger.RequestRefundAsync(paymentId, body, actor, key, ct)))
            .RequireAuthorization(p => p.RequireClaim("permission", "billing.refunds.request")).Produces<MoneyResult>();
        var decisions = billing.MapGroup("/refunds/{refundId:long}");
        MapReview("approve", RefundAction.Approve);
        MapReview("reject", RefundAction.Reject);
        MapPayout("pay", false);
        MapPayout("reconcile", true);
        refunds.MapPost("/obligation-adjustments", (long id, ObligationChange body, HttpContext http, [FromHeader(Name = "Idempotency-Key")] string? requestKey,
            IBillingLedger ledger, CancellationToken ct) => Write(http, requestKey, (actor, key) => ledger.AdjustAsync(id, body, actor, key, ct)))
            .RequireAuthorization(p => p.RequireClaim("permission", "billing.waivers.approve")).Produces<MoneyResult>();
        return billing;

        void MapReview(string route, RefundAction action) =>
            decisions.MapPost("/" + route, (long refundId, RefundDecision body, HttpContext http,
                [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
                Write(http, requestKey, (actor, key) => ledger.ChangeRefundAsync(refundId, action, body, actor, key, ct)))
                .RequireAuthorization(p => p.RequireClaim("permission", "billing.refunds.approve")).Produces<MoneyResult>();

        void MapPayout(string route, bool reconcile) =>
            decisions.MapPost("/" + route, (long refundId, PayoutDecision body, HttpContext http,
                [FromHeader(Name = "Idempotency-Key")] string? requestKey, IBillingLedger ledger, CancellationToken ct) =>
            {
                RefundAction? action = (reconcile, body.Outcome) switch
                {
                    (false, "DANG_CHI") => RefundAction.BeginPayout,
                    (false, "THANH_CONG") => RefundAction.Success,
                    (false, "CHO_DOI_SOAT") => RefundAction.Unknown,
                    (true, "THANH_CONG") => RefundAction.ConfirmPaid,
                    (true, "HUY") => RefundAction.ConfirmUnpaid,
                    _ => null
                };
                return action.HasValue ? Write(http, requestKey, (actor, key) =>
                    ledger.ChangeRefundAsync(refundId, action.Value, new(body.BusinessDayId, body.Reference), actor, key, ct)) :
                    Task.FromResult(Problem("billing.input.invalid", 400));
            }).RequireAuthorization(p => p.RequireClaim("permission", "billing.refunds.pay")).Produces<MoneyResult>();
    }

    private static async Task<IResult> ReadInvoiceAsync(long? id, IBillingLedger ledger, IInvoiceDisplayDirectory directory, CancellationToken ct)
    {
        if (id is null || await ledger.FindAsync(id.Value, ct) is not { } invoice)
            return Problem("billing.invoice.not_found", 404);
        var collectedBy = invoice.Payments.LastOrDefault(payment => payment.Status == "THANH_CONG")?.CollectedBy;
        return Results.Ok(invoice with { Display = await directory.FindAsync(invoice.OrderId, invoice.CreatedBy, collectedBy, ct) });
    }

    private static async Task<IResult> Write(HttpContext http, string? requestKey, Func<Guid, Guid, Task<MoneyResult>> action)
    {
        if (!Guid.TryParse(http.User.FindFirst("sub")?.Value, out var actor)) return Results.Unauthorized();
        if (!Guid.TryParse(requestKey, out var key) || key == Guid.Empty)
            return Problem("billing.idempotency.required", 400);
        var result = await action(actor, key);
        if (result.Error is not { } error) return Results.Ok(result);
        return Problem(error, error.EndsWith(".not_found", StringComparison.Ordinal) ? 404 : error == "billing.input.invalid" ? 400 : 409);
    }

    private static IResult Problem(string code, int status) => Results.Problem(statusCode: status, title: code,
        extensions: new Dictionary<string, object?> { ["code"] = code });
}
