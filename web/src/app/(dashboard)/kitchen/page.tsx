"use client";

import { usePermissions } from "@/components/permission-provider";
import { KitchenLive } from "@/features/kitchen/kitchen-live";
import { KitchenIncidents } from "@/features/kitchen/kitchen-incidents";

export default function KitchenPage() {
    const { can } = usePermissions();
    const permissions = [
        "fulfillment.kitchen.process",
        "fulfillment.bar.process",
    ].filter(can);
    return (
        <div className="redesign-page">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-semibold">Phiếu chế biến</h1>
                <KitchenIncidents />
            </header>
            <KitchenLive permissions={permissions} />
        </div>
    );
}
