using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Restaurant.Modules.Identity.Infrastructure.Persistence;
using Restaurant.Modules.SalesDay.Infrastructure.Persistence;
using Restaurant.Shared.SqlServer;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class SettlementPreviewSqlServerTests : DayLedgerSqlFixture
{
    [SqlServerFact]
    public async Task Settlement_preview_returns_a_retryable_conflict_when_the_day_lock_times_out()
    {
        await using var scope = services!.CreateAsyncScope();
        var config = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        await using var factory = new ApiFactory().WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, settings) => settings.AddInMemoryCollection(new Dictionary<string, string?>
            { ["ConnectionStrings:Restaurant"] = config.GetConnectionString("Restaurant") })));
        await using var webScope = factory.Services.CreateAsyncScope();
        await webScope.ServiceProvider.GetRequiredService<IdentityDbContext>().Database.MigrateAsync();
        var users = webScope.ServiceProvider.GetRequiredService<UserManager<IdentityUser<Guid>>>();
        var manager = new IdentityUser<Guid> { Id = actor, UserName = "preview-manager", Email = "preview-manager@example.invalid" };
        var password = "Aa1!" + Guid.NewGuid().ToString("N");
        Assert.True((await users.CreateAsync(manager, password)).Succeeded);
        Assert.True((await users.AddToRoleAsync(manager, "Manager")).Succeeded);
        using var client = factory.CreateClient();
        using var login = await client.PostAsJsonAsync("/api/identity/login", new { userName = manager.UserName, password });
        login.EnsureSuccessStatusCode();
        using var session = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
        client.DefaultRequestHeaders.Authorization = new("Bearer", session.RootElement.GetProperty("accessToken").GetString());

        var url = $"/api/salesday/{day}/settlement-preview";
        var db = scope.ServiceProvider.GetRequiredService<SalesDayDbContext>();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await BusinessDayLock.AcquireAsync(db.Database.GetDbConnection(), transaction.GetDbTransaction(), day, BusinessDayLockMode.Exclusive);
            using var response = await client.GetAsync(url);
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.Equal("salesday.close.busy", problem.RootElement.GetProperty("code").GetString());
        }
        using var retry = await client.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
    }
}
