namespace Restaurant.Modules.Sales.Application;

public sealed record OpenOrderBatch(long Id, int Number, string Status, long Total, IReadOnlyList<PortionView> Portions);
public sealed record OpenOrder(long Id, string Code, string Type, Guid BusinessDayId, long? SessionId,
    string? TableLabel, string? CustomerName, IReadOnlyList<OpenOrderBatch> Batches);
public sealed record OpenOrdersPage(IReadOnlyList<OpenOrder> Items, int Total);
public sealed record OrderDetailView(OrderView Order, IReadOnlyList<OpenOrderBatch> Batches)
{
    public OrderDetailContext? Context { get; init; }
}
public sealed record OrderPortionProgress(long PortionId, string Status);
public sealed record OrderDetailContext(string? Staff, string? CurrentTable, IReadOnlyList<OrderPortionProgress> Portions);

public interface IOrderDetailContext
{
    Task<OrderDetailContext?> ReadAsync(long orderId, CancellationToken ct);
}

public interface IOrderQueries
{
    Task<OpenOrdersPage> ReadOpenAsync(int page, int pageSize, CancellationToken ct);
    Task<OrderDetailView?> FindAsync(long orderId, CancellationToken ct);
    Task<OrderDetailView?> FindOpenBySessionAsync(long sessionId, CancellationToken ct);
}
