using System.Reflection;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Identity.Application.Accounts;
using Restaurant.Modules.Sales.Domain;
using Restaurant.Modules.Seating.Application;
using Xunit;

namespace Restaurant.IntegrationTests;

/// <summary>HIE-6.2: every error code a module can return is described in docs/api/error-codes.md.</summary>
public sealed class ErrorCodeDocumentationTests
{
    private static readonly string[] ModulePrefixes = ["identity.", "seating.", "sales.", "fulfillment."];

    public static TheoryData<Type> ErrorHolders => new()
    {
        typeof(AccountErrors), typeof(SeatingErrors), typeof(SalesErrors), typeof(FulfillmentErrors)
    };

    [Theory]
    [MemberData(nameof(ErrorHolders))]
    public void Every_declared_error_code_is_documented(Type holder)
    {
        var document = File.ReadAllText(Path.Combine(RepositoryRoot(), "docs", "api", "error-codes.md"));
        var missing = Codes(holder).Where(code => !document.Contains($"`{code}`", StringComparison.Ordinal)).ToArray();
        Assert.True(missing.Length == 0, $"{holder.Name}: add to docs/api/error-codes.md: {string.Join(", ", missing)}");
    }

    [Theory]
    [MemberData(nameof(ErrorHolders))]
    public void Declared_error_codes_are_stable_lowercase_dotted_names(Type holder) =>
        Assert.All(Codes(holder), code =>
            Assert.Matches(@"^[a-z]+(\.[a-z_]+)+$", code));

    [Fact]
    public void Each_documented_module_code_is_still_declared()
    {
        var declared = new[] { typeof(AccountErrors), typeof(SeatingErrors), typeof(SalesErrors), typeof(FulfillmentErrors) }
            .SelectMany(Codes).ToHashSet(StringComparer.Ordinal);
        var document = File.ReadAllText(Path.Combine(RepositoryRoot(), "docs", "api", "error-codes.md"));
        var documented = System.Text.RegularExpressions.Regex.Matches(document, @"`((?:identity|seating|sales|fulfillment)\.[a-z_.]+)`")
            .Select(match => match.Groups[1].Value).Distinct();
        // Codes owned by another module (a closed day, a rejected portion) are described here but declared elsewhere.
        var stale = documented.Where(code => !declared.Contains(code) && !ForeignCodes.Contains(code)).ToArray();
        Assert.True(stale.Length == 0, $"Documented but no longer declared: {string.Join(", ", stale)}");
    }

    /// <summary>Codes this document explains but that are not declared in the four holders above.</summary>
    private static readonly HashSet<string> ForeignCodes = new(StringComparer.Ordinal)
    {
        // Written as literals by the portion endpoint and the incident flow rather than declared as constants.
        "sales.idempotency.required", "sales.portion.changed", "sales.portion.cancelled"
    };

    private static IEnumerable<string> Codes(Type holder) => holder
        .GetFields(BindingFlags.Public | BindingFlags.Static | BindingFlags.FlattenHierarchy)
        .Where(field => field is { IsLiteral: true, IsInitOnly: false } && field.FieldType == typeof(string))
        .Select(field => (string)field.GetRawConstantValue()!)
        // SeatingErrors re-exports the SalesDay code so every module reports a closed day the same way.
        .Where(code => ModulePrefixes.Any(prefix => code.StartsWith(prefix, StringComparison.Ordinal)));

    private static string RepositoryRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "RestaurantManagement.slnx")))
            directory = directory.Parent;
        return directory?.FullName ?? throw new InvalidOperationException("Repository root not found.");
    }
}
