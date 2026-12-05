using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Fulfillment.Domain;
using Restaurant.Modules.Fulfillment.Infrastructure.Persistence;
using Restaurant.Modules.Sales.Contracts;
using Restaurant.Shared.Contracts;
using Restaurant.Shared.SqlServer;

namespace Restaurant.Modules.Fulfillment.Infrastructure.Messaging;

/// <summary>
/// A portion cancelled in Sales must leave the kitchen/bar queue, otherwise staff keep preparing a dish nobody will pay for
/// and the ticket stays open forever (the ticket commands refuse a cancelled portion, so nobody could close it).
/// The handler cancels the portion's open tickets (New, InProgress, Ready) and rejects an incident still waiting for a decision
/// on them, because that decision could no longer be taken. Served, Failed and Cancelled tickets are history and stay as they are.
/// A portion without a ticket (cancelled before confirmation, or the confirmation not delivered yet) needs nothing: the
/// confirmation handler never creates a ticket for a portion Sales already cancelled.
/// </summary>
internal sealed class PortionCancelledHandler(FulfillmentDbContext db, TimeProvider clock, IBusinessAudit audit) : IIntegrationEventHandler
{
    public const string EventName = "sales.portion.cancelled";
    public const string ConsumerName = "fulfillment.tickets";

    private const string IncidentRejectedReason = "Phần món đã bị hủy ở Bán hàng; sự cố không còn cần xử lý.";

    public string EventType => EventName;
    public string Consumer => ConsumerName;

    public async Task HandleAsync(StoredIntegrationEvent message, CancellationToken cancellationToken)
    {
        var envelope = IntegrationEventJson.Read<PortionChanged>(message);
        if (envelope.Version != 1)
            throw new InvalidOperationException($"Unsupported {EventName} schema version {envelope.Version}.");
        var change = envelope.Payload;
        if (change.PortionId <= 0 || change.ActorId == Guid.Empty)
            throw new InvalidOperationException($"Invalid {EventName} payload for portion {change.PortionId}.");

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var connection = db.Database.GetDbConnection();
        if (!await InboxStore.TryRecordAsync(connection, transaction.GetDbTransaction(), FulfillmentDbContext.Schema, Consumer,
                message.EventId, clock.GetUtcNow(), cancellationToken))
        {
            await transaction.RollbackAsync(cancellationToken);
            return;
        }

        var now = clock.GetUtcNow();
        // Same lock as every ticket command, so a station cannot move a ticket while it is being cancelled.
        var open = await db.Tickets.FromSqlInterpolated(
                $"SELECT * FROM fulfillment.PhieuCheBien WITH (UPDLOCK,HOLDLOCK) WHERE ChiTietDonId={change.PortionId} AND TrangThai IN ({TicketStatus.New},{TicketStatus.InProgress},{TicketStatus.Ready})")
            .ToArrayAsync(cancellationToken);
        var ids = open.Select(x => x.Id).ToArray();
        var waiting = await db.Incidents
            .Where(x => ids.Contains(x.PhieuCheBienId) && x.TrangThai == IncidentStatus.Pending)
            .ToArrayAsync(cancellationToken);

        foreach (var ticket in open)
        {
            var cancelled = ticket.Cancel(change.ActorId, now.UtcDateTime);
            if (!cancelled.Succeeded)
                throw new InvalidOperationException($"Cannot cancel ticket {ticket.Id} of portion {change.PortionId}: {cancelled.Error}.");
        }
        foreach (var incident in waiting)
        {
            var rejected = incident.Decide(null, IncidentRejectedReason, change.ActorId, now.UtcDateTime);
            if (!rejected.Succeeded)
                throw new InvalidOperationException($"Cannot close incident {incident.Id} of portion {change.PortionId}: {rejected.Error}.");
        }

        await db.SaveChangesAsync(cancellationToken);
        foreach (var ticket in open) TicketEvents.Stage(db, ticket, now);
        await db.SaveChangesAsync(cancellationToken);
        foreach (var incident in waiting)
            await audit.AppendAsync(new("Fulfillment", "fulfillment.incident.rejected", "SuCoMon", Key(incident.Id),
                change.ActorId, Reason: IncidentRejectedReason, ResolveActor: false), cancellationToken);
        foreach (var ticket in open)
            await audit.AppendAsync(new("Fulfillment", "fulfillment.ticket.cancelled", "PhieuCheBien", Key(ticket.Id),
                change.ActorId, change.NgayBanId, change.Reason, ResolveActor: false), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private static string Key(long id) => id.ToString(System.Globalization.CultureInfo.InvariantCulture);
}
