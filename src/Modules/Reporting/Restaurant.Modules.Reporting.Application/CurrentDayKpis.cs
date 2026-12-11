namespace Restaurant.Modules.Reporting.Application;

public interface ICurrentDayKpis
{
    Task<CurrentDayKpis?> ReadAsync(CancellationToken ct);
}

public sealed record CurrentDayKpis(Guid DayId, DateOnly BusinessDate, string Status, DateTimeOffset UpdatedAt,
    decimal Charges, decimal Adjustments, decimal Waivers, decimal NetRevenue,
    decimal Receipts, decimal Refunds, decimal NetCollected, IReadOnlyList<CashMovement> Methods);
