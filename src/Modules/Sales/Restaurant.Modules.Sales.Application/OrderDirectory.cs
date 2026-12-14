namespace Restaurant.Modules.Sales.Application;

public sealed record OrderDirectoryFilter(string? Query, string? Type, string? Stage, string? Payment, string? Staff,
    DateOnly? From, DateOnly? To, string? Sort, int Page, int PageSize)
{
    public bool IsValid =>
        Query?.Length is not > 150 && Staff?.Length is not > 150 &&
        Type is null or "TAI_BAN" or "MANG_DI" &&
        Stage is null or "PENDING" or "PROCESSING" or "CHECKOUT" or "COMPLETED" or "CANCELLED" &&
        Payment is null or "UNPAID" or "PARTIALLY_PAID" or "PAID" or "TRANSFER_PENDING" or "REFUND_PENDING"
            or "PARTIALLY_REFUNDED" or "REFUNDED" or "NOT_REQUIRED" &&
        Sort is null or "newest" or "oldest" or "total-desc" or "total-asc" &&
        From != DateOnly.MinValue && To != DateOnly.MaxValue && !(From.HasValue && To.HasValue && From > To) &&
        Page is >= 0 and <= 10000 && PageSize is >= 1 and <= 100;
}

public sealed record OrderDirectoryItem(long Id, string Code, string Type, string? TableLabel, string? CustomerName,
    string? Staff, DateTimeOffset CreatedAt, long ItemCount, decimal Total, bool IsEstimate,
    string Stage, string Payment, bool ReadyToClose);

public sealed record OrderDirectoryCounts(long Total, long Pending, long Processing, long Checkout, long Completed, long Cancelled);

public sealed record OrderDirectoryPage(IReadOnlyList<OrderDirectoryItem> Items, long FilteredCount, OrderDirectoryCounts Counts);

public interface IOrderDirectory
{
    Task<OrderDirectoryPage> SearchAsync(OrderDirectoryFilter filter, CancellationToken ct);
}
