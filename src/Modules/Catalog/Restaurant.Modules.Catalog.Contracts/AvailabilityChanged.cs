namespace Restaurant.Modules.Catalog.Contracts;

/// <summary>Integration event types published by Catalog.</summary>
public static class CatalogEvents
{
    /// <summary>A sold-out flag of one item, variant, topping or option really changed for a business day.</summary>
    public const string AvailabilityChanged = "catalog.availability_changed";
}

/// <summary>
/// Payload of <see cref="CatalogEvents.AvailabilityChanged"/> (schema version 1).
/// </summary>
/// <param name="BusinessDayId">Day the flag applies to; sold-out flags never carry over to another day.</param>
/// <param name="Kind"><c>ITEM</c>, <c>VARIANT</c>, <c>TOPPING</c> or <c>OPTION</c>.</param>
/// <param name="TargetId">Id of the flagged item, variant, topping or option.</param>
/// <param name="SoldOut">The new state: true when it can no longer be ordered today.</param>
/// <param name="Version">SQL rowversion of the flag, base64. Compare decoded eight-byte values as unsigned
/// big-endian numbers for the same target and ignore events that are not newer than the one already applied.</param>
public sealed record AvailabilityChanged(Guid BusinessDayId, string Kind, Guid TargetId, bool SoldOut, string Version);
