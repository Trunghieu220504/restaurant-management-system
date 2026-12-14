using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.SalesDay.Contracts;
using Restaurant.Modules.SalesDay.Infrastructure.Persistence;
using Restaurant.Api.Configuration;
using Restaurant.Modules.Identity.Infrastructure;
using Restaurant.Modules.Identity.Presentation;
using Restaurant.Modules.Seating.Application;
using Restaurant.Modules.Seating.Infrastructure;
using Restaurant.Modules.Seating.Presentation;
using Restaurant.Modules.Catalog.Infrastructure;
using Restaurant.Modules.Catalog.Presentation;
using Restaurant.Modules.Sales.Infrastructure;
using Restaurant.Modules.Sales.Application;
using Restaurant.Modules.Sales.Presentation;
using Restaurant.Modules.Fulfillment.Infrastructure;
using Restaurant.Modules.Fulfillment.Presentation;
using Restaurant.Modules.Billing.Infrastructure;
using Restaurant.Modules.Billing.Presentation;
using Restaurant.Modules.Inventory.Infrastructure;
using Restaurant.Modules.Inventory.Presentation;
using Restaurant.Modules.SalesDay.Infrastructure;
using Restaurant.Modules.SalesDay.Presentation;
using Restaurant.Modules.Audit.Infrastructure;
using Restaurant.Modules.Audit.Presentation;
using Restaurant.Modules.Reporting.Infrastructure;
using Restaurant.Modules.Reporting.Presentation;

namespace Restaurant.Api.Modules;

public static class ModuleRegistration
{
    public static IServiceCollection AddRestaurantModules(
        this IServiceCollection services)
    {
        services.AddOptions<DatabaseSettings>()
            .BindConfiguration("ConnectionStrings")
            .Validate(settings => !string.IsNullOrWhiteSpace(settings.Restaurant),
                "Configure ConnectionStrings:Restaurant.")
            .ValidateOnStart();

        services.AddIdentityModule();
        services.AddScoped<ISessionClosureGuard, SessionOrderGuard>();
        services.AddScoped<ISessionActivityLookup, SessionActivityLookup>();
        services.AddSeatingModule();
        services.AddCatalogModule();
        services.AddSalesModule();
        services.AddScoped<Restaurant.Modules.Sales.Application.IOrderDirectory, OrderDirectory>();
        services.AddScoped<Restaurant.Modules.Sales.Application.IOrderDetailContext, OrderDetailReader>();
        services.AddScoped<Restaurant.Modules.Sales.Application.IOrderSessionLock, SalesOrderSessionLock>();
        services.AddScoped<Restaurant.Modules.Sales.Application.ICancelPendingOrder, CancelPendingOrder>();
        services.AddScoped<IGuestOrderSessions, GuestOrderSessions>();
        services.AddScoped<GuestOrderService>();
        services.AddScoped<IGuestCartStore, SqlGuestCartStore>();
        services.AddScoped<GuestCartService>();
        services.AddScoped<Restaurant.Modules.Sales.Contracts.IOrderSettlement, SettledPortions>();
        services.AddFulfillmentModule();
        services.AddScoped<Restaurant.Modules.Fulfillment.Application.IFulfillmentIncidentContext, FulfillmentIncidentContext>();
        services.AddSignalR();
        services.AddSingleton<OperationsConnections>();
        services.AddScoped<Restaurant.Modules.Fulfillment.Application.IOperationsSnapshot, OperationsSnapshotReader>();
        services.AddScoped<Restaurant.Modules.Fulfillment.Application.IIncidentTickets, IncidentTicketReader>();
        services.AddScoped<Restaurant.Shared.Contracts.IIntegrationEventHandler, TicketChangedHandler>();
        services.AddScoped<Restaurant.Shared.Contracts.IIntegrationEventHandler, IncidentDecidedHandler>();
        services.AddScoped<Restaurant.Shared.Contracts.IIntegrationEventHandler, AvailabilityChangedHandler>();
        // Published for future consumers; no module keeps state that depends on them today (see docs/outbox-inbox.md).
        // sales.portion.edited only changes the note of a Pending portion, which has no ticket yet.
        // salesday.day.closed is a fact about a day that can only close once its orders are settled.
        services.AddSingleton<Restaurant.Shared.Contracts.IIntegrationEventHandler>(new AcknowledgedEventHandler("sales.portion.edited"));
        services.AddSingleton<Restaurant.Shared.Contracts.IIntegrationEventHandler>(new AcknowledgedEventHandler("salesday.day.closed"));
        services.AddBillingModule();
        services.AddScoped<Restaurant.Modules.Billing.Application.IBillingAudit, BillingAudit>();
        services.AddScoped<SepayPayments>();
        services.AddScoped<Restaurant.Modules.Billing.Application.ICloseOrder, OrderClosing>();
        services.AddScoped<Restaurant.Modules.Billing.Application.IInvoiceDisplayDirectory, InvoiceDisplayDirectory>();
        services.AddScoped<Restaurant.Modules.Billing.Application.IVoidUnpaidInvoice, OrderInvoiceVoiding>();
        services.AddInventoryModule();
        services.AddScoped<Restaurant.Modules.Inventory.Application.IInventoryAudit, InventoryAudit>();
        services.AddScoped<Restaurant.Modules.Inventory.Application.IInventoryDayGate, BusinessDayDirectory>();
        services.AddSalesDayModule();
        services.AddScoped<Restaurant.Modules.SalesDay.Application.IOpeningInventory, OpeningInventory>();
        services.AddScoped<DayClosing>();
        services.AddScoped<Restaurant.Modules.SalesDay.Application.IDayClosing>(p => p.GetRequiredService<DayClosing>());
        services.AddScoped<Restaurant.Modules.SalesDay.Application.IDaySettlement>(p => p.GetRequiredService<DayClosing>());
        services.AddScoped<ISalesDayGate>(provider =>
        {
            var db = provider.GetRequiredService<SalesDayDbContext>();
            var sales = provider.GetRequiredService<Restaurant.Modules.Sales.Infrastructure.Persistence.SalesDbContext>();
            return new SqlSalesDayGate(() => sales.Database.CurrentTransaction?.GetDbTransaction() ?? db.Database.CurrentTransaction?.GetDbTransaction()
                ?? throw new InvalidOperationException("Begin the Sales or SalesDay transaction before calling the day gate."));
        });
        services.AddScoped<Restaurant.Modules.Billing.Application.IBillingDayGate, BusinessDayDirectory>();
        services.AddScoped<Restaurant.Modules.Catalog.Application.ICatalogBusinessDays, BusinessDayDirectory>();
        services.AddScoped<Restaurant.Modules.Billing.Contracts.IInvoiceCharging, SalesInvoiceCharging>();
        services.AddScoped<IBusinessDayDirectory, BusinessDayDirectory>();
        services.AddScoped<Restaurant.Modules.Sales.Application.IStaffPortionDay, BusinessDayDirectory>();
        services.AddAuditModule();
        services.AddHttpContextAccessor();
        services.AddScoped<Restaurant.Shared.Contracts.IBusinessAudit, BusinessAudit>();
        services.AddReportingModule();
        services.AddScoped<Restaurant.Modules.Reporting.Application.IBusinessReports, BusinessReports>();
        services.AddScoped<Restaurant.Modules.Reporting.Application.ICurrentDayKpis, CurrentDayKpisReader>();
        services.AddHostedService<OutboxDispatcherService>();
        services.AddHealthChecks().AddCheck<SqlServerHealthCheck>("sqlserver", tags: ["ready"]);
        return services;
    }

    public static void MapRestaurantModules(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapIdentityEndpoints();
        endpoints.MapSeatingEndpoints();
        endpoints.MapCatalogEndpoints();
        endpoints.MapSalesEndpoints();
        endpoints.MapGuestOrders();
        endpoints.MapFulfillmentEndpoints();
        endpoints.MapHub<OperationsHub>("/hubs/operations", options => options.CloseOnAuthenticationExpiration = true);
        endpoints.MapBillingEndpoints();
        SepayPayments.Map(endpoints);
        endpoints.MapBillingLookup();
        endpoints.MapInventoryEndpoints();
        endpoints.MapSalesDayEndpoints();
        endpoints.MapAuditEndpoints();
        endpoints.MapReportingEndpoints();
    }

    public static IReadOnlyList<string> Names { get; } = Array.AsReadOnly<string>(
        ["Identity", "Seating", "Catalog", "Sales", "Fulfillment", "Billing", "Inventory", "SalesDay", "Audit", "Reporting"]);
}
