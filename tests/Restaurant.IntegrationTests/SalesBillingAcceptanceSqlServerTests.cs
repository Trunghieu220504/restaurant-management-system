using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Security.Cryptography;
using Microsoft.Data.SqlClient;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Api.Modules;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Catalog.Application;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Infrastructure.Messaging;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Application;
using Restaurant.Shared.Contracts;
using Restaurant.Api.Configuration;
using Restaurant.Modules.Identity.Infrastructure.Persistence;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class SalesBillingAcceptanceSqlServerTests
{
    [SqlServerFact]
    public async Task Concurrent_confirmation_and_replayed_outbox_create_one_charge_and_one_initial_ticket()
    {
        var database = "RestaurantDemo_" + Guid.NewGuid().ToString("N");
        var connection = new SqlConnectionStringBuilder(Environment.GetEnvironmentVariable("IDENTITY_TEST_SQLSERVER")!) { InitialCatalog = database }.ConnectionString;
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Restaurant"] = connection,
            ["DemoSeed:Password"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)) + "Aa1!"
        }).Build();
        try
        {
            await DemoSeedCommand.ExecuteAsync("--seed-demo", configuration, "Testing");
            await using var factory = new ApiFactory().WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, config) =>
                config.AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:Restaurant"] = connection })));
            var services = factory.Services;
            await using var scope = services.CreateAsyncScope();
            var p = scope.ServiceProvider;
            var staff = (await p.GetRequiredService<IdentityDbContext>().Users.SingleAsync(u => u.UserName == "demo.staff")).Id;
            var day = (await p.GetRequiredService<IBusinessDays>().CurrentAsync(default))!;
            var item = (await p.GetRequiredService<ICatalogMenu>().GetMenuAsync(default)).Items.Single(i => i.Code == "HAI_DEMO_TEA");
            var orders = p.GetRequiredService<IOrderCommands>();
            var created = await orders.CreateOrderAsync(new("MANG_DI", null, day.Id, "QA acceptance", staff), default);
            Assert.Null(created.Error);
            var order = created.Value!;
            var added = await orders.AddBatchAsync(new(order.Id, "NHAN_VIEN", null, staff, Guid.NewGuid(),
                [new(item.Id, item.Variants.Single().Id, [], null)]), default);
            Assert.Null(added.Error);
            var batch = added.Value!;
            async Task<ServiceResult<BatchView>> Confirm()
            {
                await using var request = services.CreateAsyncScope();
                return await request.ServiceProvider.GetRequiredService<IOrderCommands>().ConfirmBatchAsync(new(order.Id, batch.Number, staff), default);
            }
            var salesDb = p.GetRequiredService<SalesDbContext>();
            await salesDb.Database.ExecuteSqlRawAsync("""
                CREATE TRIGGER sales.FailConfirmationOutbox ON sales.Outbox AFTER INSERT AS
                BEGIN THROW 51087, 'Injected confirmation Outbox failure', 1; END
                """);
            await Assert.ThrowsAsync<DbUpdateException>(() => Confirm());
            Assert.Null(await p.GetRequiredService<IBillingLedger>().ForOrderAsync(order.Id, default));
            Assert.Equal(0, await salesDb.Set<OutboxEntry>().CountAsync());
            await salesDb.Database.ExecuteSqlRawAsync("DROP TRIGGER sales.FailConfirmationOutbox");
            var confirmations = await Task.WhenAll(Confirm(), Confirm());
            Assert.Single(confirmations, result => result.Succeeded);
            Assert.Equal("sales.batch.not_pending", Assert.Single(confirmations, result => !result.Succeeded).Error);
            var ledger = p.GetRequiredService<IBillingLedger>();
            var invoiceId = await ledger.ForOrderAsync(order.Id, default);
            Assert.NotNull(invoiceId);
            var invoice = (await ledger.FindAsync(invoiceId.Value, default))!;
            Assert.Single(invoice.Lines);
            Assert.Equal(20000, invoice.Due);
            using var client = factory.CreateClient();
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/sales/orders/")).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync($"/api/sales/orders/{order.Id}")).StatusCode);
            using var login = await client.PostAsJsonAsync("/api/identity/login", new { userName = "demo.staff", password = configuration["DemoSeed:Password"] });
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
            using var loginJson = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
            client.DefaultRequestHeaders.Authorization = new("Bearer", loginJson.RootElement.GetProperty("accessToken").GetString());
            var listed = await client.GetFromJsonAsync<OpenOrdersPage>("/api/sales/orders/?page=0&pageSize=50");
            Assert.Equal(1, listed!.Total);
            Assert.Equal(order.Id, Assert.Single(listed.Items).Id);
            Assert.Equal("DA_XAC_NHAN", Assert.Single(listed.Items[0].Batches).Status);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/sales/orders/?page=-1")).StatusCode);
            var detail = await client.GetFromJsonAsync<OrderDetailView>($"/api/sales/orders/{order.Id}");
            Assert.Equal("MO", detail!.Order.Status);
            var line = Assert.Single(Assert.Single(detail.Batches).Portions);
            Assert.Equal(batch.Portions.Single().Id, line.Id);
            Assert.Equal(20000, line.UnitPrice);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/sales/orders/{long.MaxValue}")).StatusCode);

            var emptyOrder = await orders.CreateOrderAsync(new("MANG_DI", null, day.Id, "Closed order", staff), default);
            var closed = await salesDb.Orders.SingleAsync(o => o.Id == emptyOrder.Value!.Id);
            Assert.True(closed.Close(DateTime.UtcNow).Succeeded);
            await salesDb.SaveChangesAsync();
            var closedDetail = await client.GetFromJsonAsync<OrderDetailView>($"/api/sales/orders/{closed.Id}");
            Assert.Equal("DONG", closedDetail!.Order.Status);
            Assert.Empty(closedDetail.Batches);
            var persisted = Assert.Single(await p.GetRequiredService<SalesDbContext>().Set<OutboxEntry>().AsNoTracking()
                .Where(e => e.Type == "sales.batch_confirmed").ToArrayAsync());
            var message = new StoredIntegrationEvent(persisted.Id, persisted.AggregateId, persisted.AggregateVersion,
                persisted.Type, persisted.SchemaVersion, persisted.Payload, new DateTimeOffset(DateTime.SpecifyKind(persisted.OccurredAt, DateTimeKind.Utc)), 1);
            async Task Deliver()
            {
                await using var request = services.CreateAsyncScope();
                var handler = Assert.Single(request.ServiceProvider.GetServices<IIntegrationEventHandler>(), h => h.EventType == message.Type);
                await handler.HandleAsync(message, default);
            }
            await Task.WhenAll(Deliver(), Deliver());
            await Deliver();
            var fulfillment = p.GetRequiredService<FulfillmentDbContext>();
            var ticket = Assert.Single(await fulfillment.Tickets.AsNoTracking().ToArrayAsync());
            Assert.Equal(batch.Portions.Single().Id, ticket.ChiTietDonId);
            Assert.Equal(1, ticket.Lan);
            Assert.Equal(1, await fulfillment.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS Value FROM fulfillment.Inbox").SingleAsync());
            var voidKey = Guid.NewGuid();
            async Task<HttpResponseMessage> VoidUnpaid()
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/billing/orders/{order.Id}/invoice/void")
                {
                    Content = JsonContent.Create(new CloseOrderRequest(day.Id))
                };
                request.Headers.Add("Idempotency-Key", voidKey.ToString());
                return await client.SendAsync(request);
            }
            Assert.Equal(HttpStatusCode.OK, (await VoidUnpaid()).StatusCode);
            var replay = await VoidUnpaid();
            Assert.True((await replay.Content.ReadFromJsonAsync<MoneyResult>())!.Replayed);
            var voided = await client.GetFromJsonAsync<InvoiceView>($"/api/billing/orders/{order.Id}/invoice");
            Assert.True(voided!.Voided);
            Assert.Equal("DA_HUY", voided.PaymentStatus);
            Assert.Equal(0, voided.Due);
            Assert.Single(voided.Adjustments);
            Assert.Equal("demo.staff", voided.Display!.CreatedByName);
            Assert.Equal("DA_HUY", (await fulfillment.Tickets.AsNoTracking().SingleAsync()).TrangThai);
            var cancelled = await client.GetFromJsonAsync<OrderDetailView>($"/api/sales/orders/{order.Id}");
            Assert.Equal("HUY", cancelled!.Order.Status);
            Assert.Equal("DA_HUY", Assert.Single(Assert.Single(cancelled.Batches).Portions).Status);

            var paidOrder = (await orders.CreateOrderAsync(new("MANG_DI", null, day.Id, "Checkout", staff), default)).Value!;
            var paidBatch = (await orders.AddBatchAsync(new(paidOrder.Id, "NHAN_VIEN", null, staff, Guid.NewGuid(),
                [new(item.Id, item.Variants.Single().Id, [], null)]), default)).Value!;
            async Task<MoneyResult?> ClosePaidOrder(HttpStatusCode expected)
            {
                using var response = await client.PostAsJsonAsync($"/api/billing/orders/{paidOrder.Id}/close", new CloseOrderRequest(day.Id));
                Assert.Equal(expected, response.StatusCode);
                if (expected == HttpStatusCode.OK) return await response.Content.ReadFromJsonAsync<MoneyResult>();
                using var error = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                Assert.Equal("sales.order.has_pending_batches", error.RootElement.GetProperty("code").GetString());
                return null;
            }
            await ClosePaidOrder(HttpStatusCode.Conflict);
            Assert.Null((await orders.ConfirmBatchAsync(new(paidOrder.Id, paidBatch.Number, staff), default)).Error);
            var paidInvoice = (await ledger.ForOrderAsync(paidOrder.Id, default))!.Value;
            Assert.Null((await ledger.CollectAsync(paidInvoice, new(day.Id, "TIEN_MAT", 20000, 20000, null), staff, Guid.NewGuid(), default)).Error);
            var paidLine = Assert.Single(paidBatch.Portions);
            var deliveredTicket = PhieuCheBien.CreateInitial(paidLine.Id, paidLine.Station, DateTime.UtcNow).Value!;
            Assert.True(deliveredTicket.Start(staff, DateTime.UtcNow).Succeeded);
            Assert.True(deliveredTicket.MarkReady(staff, DateTime.UtcNow).Succeeded);
            Assert.True(deliveredTicket.Deliver(staff, DateTime.UtcNow).Succeeded);
            fulfillment.Tickets.Add(deliveredTicket);
            await fulfillment.SaveChangesAsync();
            Assert.Equal(paidOrder.Id, (await ClosePaidOrder(HttpStatusCode.OK))!.ResourceId);
            Assert.True((await ClosePaidOrder(HttpStatusCode.OK))!.Replayed);
            var completed = await client.GetFromJsonAsync<OrderDetailView>($"/api/sales/orders/{paidOrder.Id}");
            Assert.Equal("DONG", completed!.Order.Status);
            Assert.True((await ledger.FindAsync(paidInvoice, default))!.Closed);
        }
        finally
        {
            await DemoSeedCommand.ExecuteAsync("--reset-demo", configuration, "Testing");
        }
    }

}
