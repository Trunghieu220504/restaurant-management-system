#:project ../tests/Restaurant.IntegrationTests/Restaurant.IntegrationTests.csproj
#:property PublishAot=false
#:property RestorePackagesWithLockFile=false

using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Restaurant.IntegrationTests;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

// Export the current-day KPI endpoint without replacing other modules' curated contracts.
var root = Directory.GetCurrentDirectory();
var contentRoot = Path.Combine(root, "src", "Host", "Restaurant.Api");
if (args.Length != 0 || !File.Exists(Path.Combine(contentRoot, "Restaurant.Api.csproj")))
    throw new InvalidOperationException("Run without arguments from the repository root.");
var output = Path.Combine(root, "docs", "api", "openapi.json");
var committed = JsonNode.Parse(await File.ReadAllTextAsync(output))!.AsObject();
Environment.SetEnvironmentVariable("ASPNETCORE_TEST_CONTENTROOT_RESTAURANT_API", contentRoot);
await using var factory = new ApiFactory().WithWebHostBuilder(builder =>
{
    builder.UseEnvironment("Development");
    builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Logging:LogLevel:Default"] = "Warning"
    }));
});
using var client = factory.CreateClient();
using var response = await client.GetAsync("/openapi/v1.json");
response.EnsureSuccessStatusCode();
var actual = JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject();
const string path = "/api/reporting/current";
var operation = actual["paths"]![path]?.AsObject() ?? throw new InvalidOperationException("Current-day KPI endpoint is missing.");
var schema = actual["components"]!["schemas"]!["CurrentDayKpis"]?.DeepClone()
    ?? throw new InvalidOperationException("CurrentDayKpis schema is missing.");
committed["paths"]![path] = operation.DeepClone();
var currentGet = committed["paths"]![path]!["get"]!;
currentGet["responses"]!["200"]!["content"]!["application/json"]!["schema"] = new JsonObject
{
    ["anyOf"] = new JsonArray(new JsonObject { ["$ref"] = "#/components/schemas/CurrentDayKpis" }, new JsonObject { ["type"] = "null" })
};
currentGet["responses"]!["401"] = new JsonObject { ["description"] = "Unauthorized" };
currentGet["responses"]!["403"] = new JsonObject { ["description"] = "Forbidden" };
committed["paths"]![path]!["get"]!["description"] = "Manager with reporting.read only. Returns null when no business day is active. Live provisional totals; successful receipts/refunds are attributed to their execution day. No-store. May return reporting.current.busy (503).";
committed["components"]!["schemas"]!["CurrentDayKpis"] = schema;
// CashMovement is already used by the closed-day report contract.
if (committed["components"]!["schemas"]!["CashMovement"] is null)
    throw new InvalidOperationException("Shared CashMovement contract is missing.");
var options = new JsonSerializerOptions { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
await File.WriteAllTextAsync(output, committed.ToJsonString(options).Replace("\r\n", "\n") + "\n", new UTF8Encoding(false));
Console.WriteLine("Exported current-day KPI metadata. No database operation ran.");
