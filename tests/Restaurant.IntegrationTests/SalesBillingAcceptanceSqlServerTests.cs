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
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/sales/orders/directory")).StatusCode);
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

            var newOrder = new PlaceOrderRequest("MANG_DI", null, day.Id, "Nguyễn Hà", "0901234567", "Giao tại quầy",
                [new(item.Id, item.Variants.Single().Id, [], null)]);
            var retryKey = Guid.NewGuid();
            Task<HttpResponseMessage> PlaceOrder()
            {
                var request = new HttpRequestMessage(HttpMethod.Post, "/api/sales/orders/with-first-batch")
                { Content = JsonContent.Create(newOrder) };
                request.Headers.Add("Idempotency-Key", retryKey.ToString());
                return client.SendAsync(request);
            }
            var placements = await Task.WhenAll(PlaceOrder(), PlaceOrder());
            using var createdResponse = Assert.Single(placements, x => x.StatusCode == HttpStatusCode.Created);
            using var replayedResponse = Assert.Single(placements, x => x.StatusCode == HttpStatusCode.OK);
            var placed = (await createdResponse.Content.ReadFromJsonAsync<OrderView>())!;
            Assert.Equal(placed.Id, (await replayedResponse.Content.ReadFromJsonAsync<OrderView>())!.Id);
            Assert.Single((await client.GetFromJsonAsync<OrderDetailView>($"/api/sales/orders/{placed.Id}"))!.Batches);

            async Task<OrderDirectoryPage> Directory(string query) =>
                (await client.GetFromJsonAsync<OrderDirectoryPage>($"/api/sales/orders/directory?{query}"))!;

            var all = await Directory("pageSize=1");
            Assert.Equal(3, all.Counts.Total);
            Assert.Equal(1, all.Counts.Pending);
            Assert.Equal(1, all.Counts.Processing);
            Assert.Equal(1, all.Counts.Completed);
            Assert.Equal(placed.Id, Assert.Single(all.Items).Id);
            var secondPage = await Directory("page=1&pageSize=1");
            Assert.Equal(closed.Id, Assert.Single(secondPage.Items).Id);
            var found = await Directory("q=nguyen&stage=PENDING&payment=UNPAID&staff=demo.staff&type=MANG_DI&sort=total-desc");
            var pendingItem = Assert.Single(found.Items);
            Assert.Equal(placed.Id, pendingItem.Id);
            Assert.True(pendingItem.IsEstimate);
            Assert.Equal(20000, pendingItem.Total);
            Assert.Equal(placed.Id, Assert.Single((await Directory("q=0901234567")).Items).Id);
            Assert.Equal(closed.Id, Assert.Single((await Directory($"q={closed.MaDon}")).Items).Id);
            var localDate = placed.CreatedAt.ToOffset(TimeSpan.FromHours(7)).ToString("yyyy-MM-dd");
            Assert.Equal(3, (await Directory($"from={localDate}&to={localDate}")).FilteredCount);
            Assert.Empty((await Directory("from=2000-01-01&to=2000-01-01")).Items);
            var beyond = await Directory("page=1&stage=COMPLETED");
            Assert.Empty(beyond.Items);
            Assert.Equal(1, beyond.FilteredCount);
            Assert.Equal(3, beyond.Counts.Total);
            Assert.Empty((await Directory("q=%25")).Items);
            Assert.Equal(HttpStatusCode.BadRequest,
                (await client.GetAsync("/api/sales/orders/directory?from=2026-12-31&to=2026-12-01")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/sales/orders/{placed.Id}/cancel", new { reason = "Khách đổi ý" })).StatusCode);
            using var manager = factory.CreateClient();
            using var managerLogin = await manager.PostAsJsonAsync("/api/identity/login", new { userName = "demo.manager", password = configuration["DemoSeed:Password"] });
            using var managerIdentity = JsonDocument.Parse(await managerLogin.Content.ReadAsStringAsync());
            manager.DefaultRequestHeaders.Authorization = new("Bearer", managerIdentity.RootElement.GetProperty("accessToken").GetString());
            Assert.Equal(HttpStatusCode.Conflict, (await manager.PostAsJsonAsync($"/api/sales/orders/{order.Id}/cancel", new { reason = "Đã có hóa đơn" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await manager.PostAsJsonAsync($"/api/sales/orders/{placed.Id}/cancel", new { reason = "" })).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync($"/api/sales/orders/{placed.Id}/cancel", new { reason = "Khách đổi ý" })).StatusCode);
            var cancelledOrder = (await client.GetFromJsonAsync<OrderDetailView>($"/api/sales/orders/{placed.Id}"))!;
            Assert.Equal("HUY", cancelledOrder.Order.Status);
            Assert.Equal("DA_HUY", Assert.Single(cancelledOrder.Batches).Status);
            Assert.Equal(placed.Id, Assert.Single((await Directory("stage=CANCELLED")).Items).Id);
            using var audit = JsonDocument.Parse(await manager.GetStringAsync($"/api/audit/logs?entityType=DonHang&entityId={placed.Id}"));
            Assert.Contains(audit.RootElement.GetProperty("items").EnumerateArray(), entry =>
                entry.GetProperty("action").GetString() == "sales.order.cancelled" &&
                entry.GetProperty("reason").GetString() == "MO | 20000 VND | Khách đổi ý");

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
            var progress = (await client.GetFromJsonAsync<OrderDetailView>($"/api/sales/orders/{order.Id}"))!.Context;
            Assert.Equal("demo.staff", progress!.Staff);
            Assert.Equal(new OrderPortionProgress(ticket.ChiTietDonId, ticket.TrangThai), Assert.Single(progress.Portions));
            Assert.Equal(batch.Portions.Single().Id, ticket.ChiTietDonId);
            Assert.Equal(1, ticket.Lan);
            Assert.Equal(1, await fulfillment.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS Value FROM fulfillment.Inbox").SingleAsync());
            var voidKey = Guid.NewGuid();
            async Task<HttpResponseMessage> Void(long id, Guid key, string? reason = null)
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/billing/orders/{id}/invoice/void")
                {
                    Content = JsonContent.Create(new VoidInvoiceRequest(day.Id, reason))
                };
                request.Headers.Add("Idempotency-Key", key.ToString());
                return await client.SendAsync(request);
            }
            using var badReason = await Void(order.Id, Guid.NewGuid(), "  ");
            Assert.Equal(HttpStatusCode.BadRequest, badReason.StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await Void(order.Id, voidKey, "Khách báo đổi món")).StatusCode);
            using var replay = await Void(order.Id, voidKey, "Khách báo đổi món");
            Assert.True((await replay.Content.ReadFromJsonAsync<MoneyResult>())!.Replayed);
            var voided = await client.GetFromJsonAsync<InvoiceView>($"/api/billing/orders/{order.Id}/invoice");
            Assert.True(voided!.Voided);
            Assert.Equal("DA_HUY", voided.PaymentStatus);
            Assert.Equal(0, voided.Due);
            Assert.Equal("Khách báo đổi món", Assert.Single(voided.Adjustments).Reason);
            using var billingAudit = JsonDocument.Parse(await manager.GetStringAsync($"/api/audit/logs?sourceModule=Billing&entityType=HoaDon&entityId={voided.Id}"));
            Assert.Contains(billingAudit.RootElement.GetProperty("items").EnumerateArray(), entry =>
                entry.GetProperty("action").GetString() == "billing.invoice.voided" &&
                entry.GetProperty("reason").GetString() == "Khách báo đổi món");
            Assert.Equal("demo.staff", voided.Display!.CreatedByName);
            using var salesAudit = JsonDocument.Parse(await manager.GetStringAsync($"/api/audit/logs?sourceModule=Sales&entityType=DonHang&entityId={order.Id}"));
            Assert.Single(salesAudit.RootElement.GetProperty("items").EnumerateArray(), entry =>
                entry.GetProperty("action").GetString() == "sales.order.cancelled" &&
                entry.GetProperty("reason").GetString() == $"MO | Hóa đơn {voided.Id} | Khách báo đổi món");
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
            async Task AssertVoidBlocked(string expected)
            {
                using var response = await Void(paidOrder.Id, Guid.NewGuid());
                Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
                using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                Assert.Equal(expected, problem.RootElement.GetProperty("code").GetString());
                var untouched = (await ledger.FindAsync(paidInvoice, default))!;
                Assert.False(untouched.Voided);
                Assert.Equal(20000, untouched.NetCollected);
                Assert.Single(untouched.Payments);
            }
            await AssertVoidBlocked("billing.invoice.payment_exists");

            var paidLine = Assert.Single(paidBatch.Portions);
            var deliveredTicket = PhieuCheBien.CreateInitial(paidLine.Id, paidLine.Station, DateTime.UtcNow).Value!;
            Assert.True(deliveredTicket.Start(staff, DateTime.UtcNow).Succeeded);
            fulfillment.Tickets.Add(deliveredTicket);
            await fulfillment.SaveChangesAsync();
            await AssertVoidBlocked("billing.invoice.preparation_started");
            Assert.Equal(TicketStatus.InProgress, (await fulfillment.Tickets.AsNoTracking()
                .SingleAsync(x => x.Id == deliveredTicket.Id)).TrangThai);
            Assert.True(deliveredTicket.MarkReady(staff, DateTime.UtcNow).Succeeded);
            Assert.True(deliveredTicket.Deliver(staff, DateTime.UtcNow).Succeeded);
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
