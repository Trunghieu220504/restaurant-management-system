namespace Restaurant.Modules.Sales.Contracts;

/// <summary>
/// Payload of <c>sales.portion.edited</c> and <c>sales.portion.cancelled</c>. <c>Reason</c> is set for a cancellation
/// and null for a note edit.
/// </summary>
public sealed record PortionChanged(long PortionId, long OrderId, Guid ActorId, Guid NgayBanId, string? Reason);
