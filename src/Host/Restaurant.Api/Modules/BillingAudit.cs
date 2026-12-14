using System.Globalization;
using Restaurant.Modules.Billing.Application;
using Restaurant.Shared.Contracts;

namespace Restaurant.Api.Modules;

internal sealed class BillingAudit(IBusinessAudit audit) : IBillingAudit
{
    public Task AppendAsync(string action, string entity, long id, Guid actor, Guid day, string? reason, CancellationToken ct) =>
        audit.AppendAsync(new("Billing", action, entity, id.ToString(CultureInfo.InvariantCulture), actor, day, reason), ct);
}
