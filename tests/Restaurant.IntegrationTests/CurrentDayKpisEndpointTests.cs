using System.Net;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Restaurant.Modules.Reporting.Application;
using Restaurant.Modules.Reporting.Presentation;
using Xunit;

namespace Restaurant.IntegrationTests;

public sealed class CurrentDayKpisEndpointTests
{
    [Theory]
    [InlineData(null, false, HttpStatusCode.Unauthorized)]
    [InlineData("Staff", true, HttpStatusCode.Forbidden)]
    [InlineData("Kitchen", true, HttpStatusCode.Forbidden)]
    [InlineData("Bar", true, HttpStatusCode.Forbidden)]
    [InlineData("Admin", true, HttpStatusCode.Forbidden)]
    [InlineData("Manager", false, HttpStatusCode.Forbidden)]
    [InlineData("Manager", true, HttpStatusCode.OK)]
    public async Task Financial_kpis_require_both_manager_role_and_reporting_permission(string? role, bool permission, HttpStatusCode expected)
    {
        var reader = new Reader();
        await using var app = await AppAsync(reader);
        using var client = app.GetTestClient();
        if (role != null) client.DefaultRequestHeaders.Add("Test-Role", role);
        if (permission) client.DefaultRequestHeaders.Add("Test-Reporting", "yes");
        using var response = await client.GetAsync("/api/reporting/current");
        Assert.Equal(expected, response.StatusCode);
        Assert.Equal(expected == HttpStatusCode.OK ? 1 : 0, reader.Reads);
        if (expected == HttpStatusCode.OK)
        {
            Assert.True(response.Headers.CacheControl!.NoStore);
            Assert.Equal("null", await response.Content.ReadAsStringAsync());
        }
    }

    [Fact]
    public async Task Busy_day_returns_retryable_error_instead_of_zero_totals()
    {
        await using var app = await AppAsync(new Reader { Busy = true });
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("Test-Role", "Manager");
        client.DefaultRequestHeaders.Add("Test-Reporting", "yes");
        using var response = await client.GetAsync("/api/reporting/current");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Contains("reporting.current.busy", await response.Content.ReadAsStringAsync());
        Assert.True(response.Headers.CacheControl!.NoStore);
    }

    private static async Task<WebApplication> AppAsync(Reader reader)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddAuthentication("Test").AddScheme<AuthenticationSchemeOptions, TestAuthentication>("Test", _ => { });
        builder.Services.AddAuthorization();
        builder.Services.AddSingleton<ICurrentDayKpis>(reader);
        // Other report endpoints are registered but are not invoked by this fixture.
        builder.Services.AddScoped<IBusinessReports>(_ => throw new InvalidOperationException());
        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapReportingEndpoints();
        await app.StartAsync();
        return app;
    }

    private sealed class Reader : ICurrentDayKpis
    {
        public int Reads { get; private set; }
        public bool Busy { get; init; }
        public Task<CurrentDayKpis?> ReadAsync(CancellationToken ct)
        {
            Reads++;
            return Busy ? throw new TimeoutException() : Task.FromResult<CurrentDayKpis?>(null);
        }
    }

    private sealed class TestAuthentication(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var role = Request.Headers["Test-Role"].ToString();
            if (role.Length == 0) return Task.FromResult(AuthenticateResult.NoResult());
            var claims = new List<Claim> { new(ClaimTypes.Role, role) };
            if (Request.Headers["Test-Reporting"] == "yes") claims.Add(new("permission", "reporting.read"));
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme.Name)), Scheme.Name)));
        }
    }
}
