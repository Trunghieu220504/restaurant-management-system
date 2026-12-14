using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Api.Configuration;
using Restaurant.Api.Modules;
using Restaurant.Modules.Catalog.Application;
using Restaurant.Modules.Identity.Infrastructure.Persistence;
using Restaurant.Modules.Billing.Application;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Seating.Presentation;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Sales.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Application;
using Restaurant.Modules.Seating.Application;
using Restaurant.Modules.Seating.Infrastructure.Persistence;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class GuestOrdersSqlServerTests : IAsyncLifetime
{
    private const string GuestApi = "/api/public/guest-access";
    private IConfiguration? configuration;
    private WebApplicationFactory<Program>? factory;
    private Guid manager;
    private BatchLine line = null!;
    private IServiceProvider Services => factory!.Services;

    public async Task InitializeAsync()
    {
        var supplied = Environment.GetEnvironmentVariable("IDENTITY_TEST_SQLSERVER");
        if (string.IsNullOrWhiteSpace(supplied)) return;
        var connection = new SqlConnectionStringBuilder(supplied)
        {
            InitialCatalog = "RestaurantDemo_" + Guid.NewGuid().ToString("N")
        }.ConnectionString;
        var values = new Dictionary<string, string?>
        {
            ["ConnectionStrings:Restaurant"] = connection,
            ["DemoSeed:Password"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)) + "Aa1!"
        };
        configuration = new ConfigurationBuilder().AddInMemoryCollection(values).Build();
        await DemoSeedCommand.ExecuteAsync("--seed-demo", configuration, "Testing");
        factory = new ApiFactory().WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(values)));
        await using var scope = Services.CreateAsyncScope();
        var provider = scope.ServiceProvider;
        manager = await provider.GetRequiredService<IdentityDbContext>().Users.Where(u => u.UserName == "demo.manager")
            .Select(u => u.Id).SingleAsync();
        var item = (await provider.GetRequiredService<ICatalogMenu>().GetMenuAsync(default)).Items.Single(i => i.Code == "HAI_DEMO_TEA");
        line = new(item.Id, item.Variants.Single().Id, [], null);
    }

    public async Task DisposeAsync()
    {
        if (factory is not null) await factory.DisposeAsync();
        if (configuration is not null) await DemoSeedCommand.ExecuteAsync("--reset-demo", configuration, "Testing");
    }

    [SqlServerFact]
    public async Task Concurrent_takeaway_orders_receive_distinct_order_codes()
    {
        await using var setup = Services.CreateAsyncScope();
        var day = (await setup.ServiceProvider.GetRequiredService<IBusinessDays>().CurrentAsync(default))!;
        var command = new CreateOrderCommand("MANG_DI", null, day.Id, null, manager);
        var start = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var requests = Enumerable.Range(0, 8).Select(async _ =>
        {
            await using var scope = Services.CreateAsyncScope();
            await start.Task;
            return await scope.ServiceProvider.GetRequiredService<IOrderCommands>().CreateOrderAsync(command, default);
        }).ToArray();

        start.SetResult();
        var results = await Task.WhenAll(requests);
        Assert.All(results, result => Assert.Null(result.Error));
        var codes = results.Select(result => result.Value!.Code).Order().ToArray();
        Assert.Equal(Enumerable.Range(1, 8).Select(number => $"DH-{number:D4}"), codes);
    }

    [SqlServerFact]
    public async Task Guest_can_submit_and_track_only_its_own_batch_and_replay_once()
    {
        var first = await OpenAsync("HAI_DEMO_01");
        var second = await OpenAsync("HAI_DEMO_02");
        var original = await GuestAsync(first);
        var sameSession = await GuestAsync(first);
        var otherSession = await GuestAsync(second);
        using var client = factory!.CreateClient();
        var key = Guid.NewGuid();
        using var anonymous = await SubmitAsync(client, null, key);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        using var locator = await SubmitAsync(client, original.TableCode, key);
        Assert.Equal(HttpStatusCode.Unauthorized, locator.StatusCode);
        using var created = await SubmitAsync(client, original.Token, key);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var receipt = (await created.Content.ReadFromJsonAsync<GuestBatchReceipt>())!;
        Assert.Equal("CHO_XAC_NHAN", receipt.Status);
        using var replay = await SubmitAsync(client, original.Token, key);
        Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        Assert.Equal(receipt, await replay.Content.ReadFromJsonAsync<GuestBatchReceipt>());
        using var own = await TrackAsync(client, original.Token, receipt.Id);
        Assert.Equal(receipt, await own.Content.ReadFromJsonAsync<GuestBatchReceipt>());
        using var other = await TrackAsync(client, otherSession.Token, receipt.Id);
        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
        using var sameTableOtherGuest = await TrackAsync(client, sameSession.Token, receipt.Id);
        Assert.Equal(HttpStatusCode.NotFound, sameTableOtherGuest.StatusCode);

        using var sharedHistory = await ReadHistoryAsync(client, sameSession.Token);
        Assert.Equal(HttpStatusCode.OK, sharedHistory.StatusCode);
        var savedBatch = Assert.Single((await sharedHistory.Content.ReadFromJsonAsync<GuestOrderBatch[]>())!);
        Assert.Equal(receipt.Id, savedBatch.Id);
        Assert.Equal("CHO_XAC_NHAN", Assert.Single(savedBatch.Items).Status);
        using var isolatedHistory = await ReadHistoryAsync(client, otherSession.Token);
        Assert.Empty((await isolatedHistory.Content.ReadFromJsonAsync<GuestOrderBatch[]>())!);
        using var anonymousHistory = await ReadHistoryAsync(client, null);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymousHistory.StatusCode);

        await using var scope = Services.CreateAsyncScope();
        var provider = scope.ServiceProvider;
        var sales = provider.GetRequiredService<SalesDbContext>();
        var order = await sales.Orders.AsNoTracking().SingleAsync();
        var batch = await sales.Batches.AsNoTracking().SingleAsync();
        Assert.Equal(first, order.PhienSuDungId);
        Assert.NotNull(batch.QuyenTruyCapKhachId);
        var result = await provider.GetRequiredService<IOrderCommands>().ConfirmBatchAsync(new(order.Id, batch.SoDot, manager), default);
        Assert.Null(result.Error);
        using var confirmed = await TrackAsync(client, original.Token, receipt.Id);
        Assert.Equal("DA_XAC_NHAN", (await confirmed.Content.ReadFromJsonAsync<GuestBatchReceipt>())!.Status);
    }

    [SqlServerFact]
    public async Task Browser_cookie_resumes_guest_access_and_is_removed_when_the_table_closes()
    {
        var session = await OpenAsync("HAI_DEMO_01");
        await using var scope = Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IGuestAccess>();
        var invite = (await access.InviteAsync(session, manager, default)).Value!;
        using var client = factory!.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        var tab = Guid.NewGuid().ToString("D");
        client.DefaultRequestHeaders.Add(GuestBrowserAccess.ClientHeader, tab);
        using var response = await client.PostAsJsonAsync(GuestApi + "/exchange", new GuestExchange(invite.TableCode, invite.JoinCode));
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        var grant = await client.GetFromJsonAsync<GuestSession>(GuestApi + "/session");
        Assert.NotNull(grant?.GrantId);
        Assert.Equal(grant, await client.GetFromJsonAsync<GuestSession>(GuestApi + "/session"));
        client.DefaultRequestHeaders.Remove(GuestBrowserAccess.ClientHeader);
        using var noTab = await client.GetAsync(GuestApi + "/session");
        Assert.Equal(HttpStatusCode.Unauthorized, noTab.StatusCode);
        client.DefaultRequestHeaders.Add(GuestBrowserAccess.ClientHeader, tab);
        Assert.Null((await CloseAsync(session)).Error);
        using var revoked = await client.GetAsync(GuestApi + "/session");
        await AssertUnauthorizedAsync(revoked, "qr.token.revoked");
        Assert.Contains("expires=", Assert.Single(revoked.Headers.GetValues("Set-Cookie")), StringComparison.OrdinalIgnoreCase);
    }

    [SqlServerFact]
    public async Task Guest_progress_follows_the_latest_attempt_and_invoice_lookup_uses_the_displayed_code()
    {
        var session = await OpenAsync("HAI_DEMO_01");
        var guest = await GuestAsync(session);
        using var client = factory!.CreateClient();
        var receipt = await SubmitReceiptAsync(client, guest.Token);
        await using var scope = Services.CreateAsyncScope();
        var provider = scope.ServiceProvider;
        var sales = provider.GetRequiredService<SalesDbContext>();
        var order = await sales.Orders.AsNoTracking().SingleAsync();
        var batch = await sales.Batches.AsNoTracking().SingleAsync();
        var commands = provider.GetRequiredService<IOrderCommands>();
        Assert.Null((await commands.ConfirmBatchAsync(new(order.Id, batch.SoDot, manager), default)).Error);
        var portion = await sales.Portions.AsNoTracking().SingleAsync();
        var fulfillment = provider.GetRequiredService<FulfillmentDbContext>();
        var now = DateTime.UtcNow;
        var ticket = PhieuCheBien.CreateInitial(portion.Id, portion.TramChot, now).Value!;
        fulfillment.Tickets.Add(ticket);
        await fulfillment.SaveChangesAsync();
        async Task AssertProgress(string expected, int served = 0)
        {
            var actual = (await TrackReceiptAsync(client, guest.Token, receipt.Id)).Progress;
            Assert.Equal(new GuestBatchProgress(expected, 1, served, 0), actual);
            using var history = await ReadHistoryAsync(client, guest.Token);
            var historyBatch = Assert.Single((await history.Content.ReadFromJsonAsync<GuestOrderBatch[]>())!);
            var historyStatus = expected == "DA_HOAN_TAT" ? "DA_PHUC_VU" : expected;
            Assert.Equal(historyStatus, Assert.Single(historyBatch.Items).Status);
        }
        await AssertProgress("CHO_CHE_BIEN");
        Assert.True(ticket.Start(manager, now).Succeeded);
        await fulfillment.SaveChangesAsync();
        await AssertProgress("DANG_LAM");
        Assert.True(ticket.MarkReady(manager, now).Succeeded);
        await fulfillment.SaveChangesAsync();
        await AssertProgress("SAN_SANG");
        Assert.True(ticket.Deliver(manager, now).Succeeded);
        await fulfillment.SaveChangesAsync();
        await AssertProgress("DA_PHUC_VU", 1);

        var incident = SuCoMon.Report(ticket.Id, "Remake requested", manager, Guid.NewGuid(), now).Value!;
        fulfillment.Add(incident);
        await fulfillment.SaveChangesAsync();
        Assert.True(incident.Decide(IncidentDecision.Remake, "Approved", manager, now).Succeeded);
        var remake = ticket.ResolveIncident(incident, manager, now).Value!;
        fulfillment.Add(remake);
        await fulfillment.SaveChangesAsync();
        await AssertProgress("CHO_CHE_BIEN");
        Assert.True(remake.Start(manager, now).Succeeded);
        Assert.True(remake.MarkReady(manager, now).Succeeded);
        Assert.True(remake.Deliver(manager, now).Succeeded);
        await fulfillment.SaveChangesAsync();

        var ledger = provider.GetRequiredService<IBillingLedger>();
        var invoiceId = (await ledger.ForOrderAsync(order.Id, default))!.Value;
        var bill = (await ledger.FindAsync(invoiceId, default))!;
        var amount = (long)bill.Due;
        Assert.Null((await ledger.CollectAsync(invoiceId, new(bill.BusinessDayId, "TIEN_MAT", amount, amount, null),
            manager, Guid.NewGuid(), default)).Error);
        Assert.Null((await provider.GetRequiredService<ICloseOrder>().CloseAsync(order.Id, bill.BusinessDayId, default)).Error);
        await AssertProgress("DA_HOAN_TAT", 1);
        Assert.Null((await CloseAsync(session)).Error);
        var nextGuest = await GuestAsync(await OpenAsync("HAI_DEMO_01"));
        using var oldHistory = await ReadHistoryAsync(client, guest.Token);
        Assert.Equal(HttpStatusCode.Unauthorized, oldHistory.StatusCode);
        using var nextHistory = await ReadHistoryAsync(client, nextGuest.Token);
        Assert.Empty((await nextHistory.Content.ReadFromJsonAsync<GuestOrderBatch[]>())!);
        Assert.True(await sales.Batches.AsNoTracking().AnyAsync(b => b.Id == batch.Id));

        var lookup = "/api/billing/invoice-lookup?code=";
        using var unauthorized = await client.GetAsync(lookup + order.MaDon);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        using var login = await client.PostAsJsonAsync("/api/identity/login",
            new { userName = "demo.manager", password = configuration!["DemoSeed:Password"] });
        login.EnsureSuccessStatusCode();
        using var auth = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
        client.DefaultRequestHeaders.Authorization = new("Bearer", auth.RootElement.GetProperty("accessToken").GetString());
        var byOrderCode = await client.GetFromJsonAsync<InvoiceView>(lookup + order.MaDon.ToLowerInvariant());
        Assert.Equal(order.Id, byOrderCode!.OrderId);
        var byInvoiceNumber = await client.GetFromJsonAsync<InvoiceView>(lookup + byOrderCode.Number);
        Assert.Equal(byOrderCode.Id, byInvoiceNumber!.Id);
    }

    [SqlServerFact]
    public async Task Submitted_guest_batches_are_read_only_even_while_pending_and_staff_can_still_decide()
    {
        var session = await OpenAsync("HAI_DEMO_01");
        var otherSession = await OpenAsync("HAI_DEMO_02");
        var owner = await GuestAsync(session);
        var sameTable = await GuestAsync(session);
        var elsewhere = await GuestAsync(otherSession);
        using var client = factory!.CreateClient();
        var pending = await SubmitReceiptAsync(client, owner.Token);

        using (var anonymous = await CancelAsync(client, null, pending.Id))
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        using (var locator = await CancelAsync(client, owner.TableCode, pending.Id))
            Assert.Equal(HttpStatusCode.Unauthorized, locator.StatusCode);
        // A batch of another guest or another session is indistinguishable from a missing one.
        foreach (var stranger in new[] { sameTable.Token, elsewhere.Token })
        {
            using var denied = await CancelAsync(client, stranger, pending.Id);
            Assert.Equal(HttpStatusCode.NotFound, denied.StatusCode);
        }
        Assert.Equal("CHO_XAC_NHAN", (await TrackReceiptAsync(client, owner.Token, pending.Id)).Status);

        for (var attempt = 0; attempt < 2; attempt++)
        {
            using var denied = await CancelAsync(client, owner.Token, pending.Id);
            Assert.Equal(HttpStatusCode.Conflict, denied.StatusCode);
            using var problem = JsonDocument.Parse(await denied.Content.ReadAsStringAsync());
            Assert.Equal(SalesErrors.BatchGuestReadOnly, problem.RootElement.GetProperty("code").GetString());
        }
        Assert.Equal("CHO_XAC_NHAN", (await TrackReceiptAsync(client, owner.Token, pending.Id)).Status);

        var confirmed = await SubmitReceiptAsync(client, owner.Token);
        var rejected = await SubmitReceiptAsync(client, owner.Token);
        await using (var scope = Services.CreateAsyncScope())
        {
            var commands = scope.ServiceProvider.GetRequiredService<IOrderCommands>();
            var sales = scope.ServiceProvider.GetRequiredService<SalesDbContext>();
            var batches = await sales.Batches.AsNoTracking().ToListAsync();
            var orderId = batches.Select(x => x.DonHangId).Distinct().Single();
            Assert.Null((await commands.ConfirmBatchAsync(new(orderId, BatchNumber(batches, confirmed.Id), manager), default)).Error);
            Assert.Null((await commands.RejectBatchAsync(new(orderId, BatchNumber(batches, rejected.Id), manager, "Het mon"), default)).Error);
            var pendingPortions = await sales.Portions.AsNoTracking()
                .Where(x => x.DotGoiMonId == long.Parse(pending.Id)).ToListAsync();
            Assert.NotEmpty(pendingPortions);
            Assert.All(pendingPortions, portion => Assert.Equal(PortionStatus.Pending, portion.TrangThai));
            Assert.Null((await commands.ConfirmBatchAsync(new(orderId, BatchNumber(batches, pending.Id), manager), default)).Error);
        }
        foreach (var (receipt, expected) in new[] { (confirmed, "DA_XAC_NHAN"), (rejected, "DA_TU_CHOI") })
        {
            using var late = await CancelAsync(client, owner.Token, receipt.Id);
            Assert.Equal(HttpStatusCode.Conflict, late.StatusCode);
            using var problem = JsonDocument.Parse(await late.Content.ReadAsStringAsync());
            Assert.Equal(SalesErrors.BatchGuestReadOnly, problem.RootElement.GetProperty("code").GetString());
            Assert.Equal(expected, (await TrackReceiptAsync(client, owner.Token, receipt.Id)).Status);
        }
    }

    [SqlServerFact]
    public async Task Expired_and_revoked_grants_cannot_submit_and_close_cannot_race_past_submission()
    {
        var unused = await OpenAsync("HAI_DEMO_01");
        var expired = await GuestAsync(unused);
        await using (var scope = Services.CreateAsyncScope())
        {
            var seating = scope.ServiceProvider.GetRequiredService<SeatingDbContext>();
            var now = DateTime.UtcNow;
            await seating.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE seating.QuyenTruyCapKhach SET TaoLuc={now.AddHours(-6)}, HetHanLuc={now.AddHours(-2)}
                WHERE PhienSuDungId={unused}
                """);
        }
        using var client = factory!.CreateClient();
        using var expiredResult = await SubmitAsync(client, expired.Token, Guid.NewGuid());
        await AssertUnauthorizedAsync(expiredResult, "qr.token.expired");
        using var expiredCancel = await CancelAsync(client, expired.Token, "1");
        await AssertUnauthorizedAsync(expiredCancel, "qr.token.expired");
        var revoked = await GuestAsync(unused);
        Assert.Null((await CloseAsync(unused)).Error);
        using var revokedResult = await SubmitAsync(client, revoked.Token, Guid.NewGuid());
        await AssertUnauthorizedAsync(revokedResult, "qr.token.revoked");
        using var revokedCancel = await CancelAsync(client, revoked.Token, "1");
        await AssertUnauthorizedAsync(revokedCancel, "qr.token.revoked");

        var active = await OpenAsync("HAI_DEMO_02");
        var guest = await GuestAsync(active);
        var submitting = SubmitAsync(client, guest.Token, Guid.NewGuid());
        var closing = CloseAsync(active);
        await Task.WhenAll(submitting, closing);
        using var sent = await submitting;
        var closed = await closing;
        await using var read = Services.CreateAsyncScope();
        var sales = read.ServiceProvider.GetRequiredService<SalesDbContext>();
        var count = await sales.Orders.CountAsync(x => x.PhienSuDungId == active);
        if (closed.Error is null)
        {
            await AssertUnauthorizedAsync(sent, "qr.token.revoked");
            Assert.Equal(0, count);
        }
        else
        {
            Assert.Equal(SeatingErrors.SessionHasOpenOrders, closed.Error);
            Assert.Equal(HttpStatusCode.Created, sent.StatusCode);
            Assert.Equal(1, count);
        }
    }

    [SqlServerFact]
    public async Task Shared_QR_cart_is_authoritative_versioned_and_submitted_once()
    {
        var session = await OpenAsync("HAI_DEMO_01");
        await using var scope = Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IGuestAccess>();
        var invite = (await access.InviteAsync(session, manager, default, shared: true)).Value!;
        var exchange = new GuestExchange(invite.TableCode, invite.JoinCode);
        var a = (await access.ExchangeAsync(exchange, default)).Value!;
        var b = (await access.ExchangeAsync(exchange, default)).Value!;
        Assert.NotEqual(a.Token, b.Token);
        Assert.NotNull((await access.ExchangeAsync(exchange with { JoinCode = invite.JoinCode[2..] }, default)).Error);
        var other = await GuestAsync(await OpenAsync("HAI_DEMO_02"));
        using var client = factory!.CreateClient();
        async Task<HttpResponseMessage> Request(string token, HttpMethod method, string path, object? body = null, Guid? key = null)
        {
            using var req = new HttpRequestMessage(method, GuestApi + path);
            req.Headers.Authorization = new("Guest", token);
            if (body != null) req.Content = JsonContent.Create(body);
            if (key.HasValue) req.Headers.Add("Idempotency-Key", key.Value.ToString());
            return await client.SendAsync(req);
        }
        async Task<GuestCart> Read(string token)
        {
            using var r = await Request(token, HttpMethod.Get, "/cart");
            r.EnsureSuccessStatusCode();
            return (await r.Content.ReadFromJsonAsync<GuestCart>())!;
        }
        var empty = await Read(a.Token);
        Assert.Empty(empty.Items);
        using var noItems = await Request(a.Token, HttpMethod.Post, "/batches", new { cartRevision = empty.Revision }, Guid.NewGuid());
        Assert.Equal(HttpStatusCode.BadRequest, noItems.StatusCode);
        var add = new CartChange(empty.Revision, null, line.MenuItemId, line.VariantId, [], "Ít đá", 2);
        using var bad = await Request(a.Token, HttpMethod.Put, "/cart", add with { Quantity = -1 });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        using var missingQuantity = await Request(a.Token, HttpMethod.Put, "/cart", new { revision = empty.Revision });
        Assert.Equal(HttpStatusCode.BadRequest, missingQuantity.StatusCode);
        var writes = await Task.WhenAll(Request(a.Token, HttpMethod.Put, "/cart", add),
            Request(b.Token, HttpMethod.Put, "/cart", add));
        Assert.Single(writes, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Single(writes, r => r.StatusCode == HttpStatusCode.Conflict);
        foreach (var r in writes) r.Dispose();
        var draft = await Read(b.Token);
        var item = Assert.Single(draft.Items);
        Assert.Equal(2 * item.UnitPrice, draft.Total);
        Assert.Equal("Ít đá", item.Note);
        Assert.Empty((await Read(other.Token)).Items);
        using var forged = await Request(other.Token, HttpMethod.Put, "/cart", new
        {
            sessionId = session,
            tableId = 1,
            id = item.Id,
            revision = draft.Revision,
            quantity = 0
        });
        Assert.Equal(HttpStatusCode.Conflict, forged.StatusCode);
        using var stale = await Request(a.Token, HttpMethod.Post, "/batches", new { cartRevision = empty.Revision }, Guid.NewGuid());
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Equal(draft.Revision, (await Read(a.Token)).Revision);
        var body = new { cartRevision = draft.Revision };
        var sends = await Task.WhenAll(Request(a.Token, HttpMethod.Post, "/batches", body, draft.Revision),
            Request(b.Token, HttpMethod.Post, "/batches", body, draft.Revision));
        Assert.Single(sends, r => r.StatusCode == HttpStatusCode.Created);
        Assert.Single(sends, r => r.StatusCode == HttpStatusCode.Conflict);
        var winner = sends[0].IsSuccessStatusCode ? a : b;
        foreach (var r in sends) r.Dispose();
        var after = await Read(a.Token);
        Assert.Empty(after.Items);
        using var next = await Request(b.Token, HttpMethod.Put, "/cart", add with { Revision = after.Revision });
        next.EnsureSuccessStatusCode();
        using var replay = await Request(winner.Token, HttpMethod.Post, "/batches", body, draft.Revision);
        Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        Assert.Single((await Read(a.Token)).Items);
        using var history = await ReadHistoryAsync(client, b.Token);
        var batch = Assert.Single((await history.Content.ReadFromJsonAsync<GuestOrderBatch[]>())!);
        Assert.Equal(draft.Total, batch.Total);
        Assert.Equal(item.Note, Assert.Single(batch.Items).Note);
    }

    [SqlServerFact]
    public async Task Closed_shared_invitation_cannot_access_a_reopened_table()
    {
        long previous = await OpenAsync("HAI_DEMO_01");
        await using var scope = Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IGuestAccess>();
        var old = (await access.InviteAsync(previous, manager, default, shared: true)).Value!;
        var code = new GuestExchange(old.TableCode, old.JoinCode);
        var grant = (await access.ExchangeAsync(code, default)).Value!;
        using var client = factory!.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Guest", grant.Token);
        var add = new CartChange(Guid.Empty, null, line.MenuItemId, line.VariantId, [], null, 1);
        using var saved = await client.PutAsJsonAsync(GuestApi + "/cart", add);
        saved.EnsureSuccessStatusCode();
        Assert.Null((await CloseAsync(previous)).Error);
        long next = await OpenAsync("HAI_DEMO_01");
        Assert.NotEqual(previous, next);
        var fresh = (await access.InviteAsync(next, manager, default, shared: true)).Value!;
        Assert.NotEqual(old.JoinCode, fresh.JoinCode);
        Assert.Equal("qr.token.revoked", (await access.ExchangeAsync(code, default)).Error);
        using var blocked = await client.GetAsync(GuestApi + "/cart");
        Assert.Equal(HttpStatusCode.Unauthorized, blocked.StatusCode);
        using var update = await client.PutAsJsonAsync(GuestApi + "/cart", add);
        Assert.Equal(HttpStatusCode.Unauthorized, update.StatusCode);
        var guest = (await access.ExchangeAsync(new(fresh.TableCode, fresh.JoinCode), default)).Value!;
        client.DefaultRequestHeaders.Authorization = new("Guest", guest.Token);
        var cart = await client.GetFromJsonAsync<GuestCart>(GuestApi + "/cart");
        Assert.Empty(cart!.Items);
        Assert.Equal(0, cart.Total);
        Assert.Empty((await client.GetFromJsonAsync<GuestOrderBatch[]>(GuestApi + "/batches"))!);
    }

    private async Task<long> OpenAsync(string code)
    {
        await using var scope = Services.CreateAsyncScope();
        var provider = scope.ServiceProvider;
        var table = (await provider.GetRequiredService<ISeatingCatalog>().ListTablesAsync(default)).Single(t => t.Code == code);
        var result = await provider.GetRequiredService<ISeatingSessions>().OpenAsync(table.Id, manager, Guid.NewGuid(), default);
        Assert.Null(result.Error);
        return result.Value!.Id;
    }

    private async Task<(string TableCode, string Token)> GuestAsync(long session)
    {
        await using var scope = Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IGuestAccess>();
        var invite = await access.InviteAsync(session, manager, default);
        Assert.Null(invite.Error);
        var exchanged = await access.ExchangeAsync(new(invite.Value!.TableCode, invite.Value.JoinCode), default);
        Assert.Null(exchanged.Error);
        return (invite.Value.TableCode, exchanged.Value!.Token);
    }

    private async Task<SeatingResult<SessionDto>> CloseAsync(long session)
    {
        await using var scope = Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ISeatingSessions>().CloseAsync(session, manager, Guid.NewGuid(), default);
    }

    [SqlServerFact]
    public async Task Guest_batch_limits_count_portions_across_variants()
    {
        var session = await OpenAsync("HAI_DEMO_01");
        var guest = await GuestAsync(session);
        using var client = factory!.CreateClient();
        var tooManyOfOne = Enumerable.Repeat(line, 10)
            .Append(line with { VariantId = Guid.NewGuid() }).ToArray();
        using var rejectedItem = await SubmitAsync(client, guest.Token, Guid.NewGuid(), tooManyOfOne);
        Assert.Equal(HttpStatusCode.BadRequest, rejectedItem.StatusCode);
        Assert.Equal(SalesErrors.GuestItemLimit,
            (await rejectedItem.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        var tooManyInBatch = Enumerable.Range(0, 31)
            .Select(_ => line with { MenuItemId = Guid.NewGuid() }).ToArray();
        using var rejectedBatch = await SubmitAsync(client, guest.Token, Guid.NewGuid(), tooManyInBatch);
        Assert.Equal(HttpStatusCode.BadRequest, rejectedBatch.StatusCode);
        Assert.Equal(SalesErrors.GuestBatchLimit,
            (await rejectedBatch.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        using var accepted = await SubmitAsync(client, guest.Token, Guid.NewGuid(), Enumerable.Repeat(line, 10).ToArray());
        Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
    }

    private async Task<HttpResponseMessage> SubmitAsync(HttpClient client, string? token, Guid key, BatchLine[]? lines = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, GuestApi + "/batches")
        {
            Content = JsonContent.Create(new { lines = lines ?? [line] })
        };
        request.Headers.Add("Idempotency-Key", key.ToString());
        if (token is not null) request.Headers.Authorization = new("Guest", token);
        return await client.SendAsync(request);
    }

    private async Task<GuestBatchReceipt> SubmitReceiptAsync(HttpClient client, string token)
    {
        using var response = await SubmitAsync(client, token, Guid.NewGuid());
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<GuestBatchReceipt>())!;
    }

    private static async Task<GuestBatchReceipt> TrackReceiptAsync(HttpClient client, string token, string id)
    {
        using var response = await TrackAsync(client, token, id);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<GuestBatchReceipt>())!;
    }

    private static int BatchNumber(IEnumerable<DotGoiMon> batches, string id) =>
        batches.Single(x => x.Id == long.Parse(id)).SoDot;

    private static async Task<HttpResponseMessage> CancelAsync(HttpClient client, string? token, string id)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, GuestApi + "/batches/" + id + "/cancel");
        if (token is not null) request.Headers.Authorization = new("Guest", token);
        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> ReadHistoryAsync(HttpClient client, string? token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, GuestApi + "/batches");
        if (token is not null) request.Headers.Authorization = new("Guest", token);
        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> TrackAsync(HttpClient client, string token, string id)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, GuestApi + "/batches/" + id);
        request.Headers.Authorization = new("Guest", token);
        return await client.SendAsync(request);
    }

    private static async Task AssertUnauthorizedAsync(HttpResponseMessage response, string expectedCode)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(expectedCode, body.RootElement.GetProperty("code").GetString());
    }
}
