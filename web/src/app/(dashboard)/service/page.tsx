"use client";

import { usePermissions } from "@/components/permission-provider";
import { KitchenLive } from "@/features/kitchen/kitchen-live";
import { Forbidden } from "@/components/forbidden";

export default function ServicePage() {
    const { can } = usePermissions();
    if (!can("fulfillment.portions.serve")) return <Forbidden />;
    return (
        <div className="redesign-page service-workspace">
            <header className="workspace-heading">
                <div>
                    <p className="role-label">Không gian phục vụ</p>
                    <h1>Phục vụ món</h1>
                    <p>Nhận món sẵn sàng từ bếp và bar để giao cho khách.</p>
                </div>
            </header>
            <KitchenLive permissions={["fulfillment.portions.serve"]} />
        </div>
    );
}
