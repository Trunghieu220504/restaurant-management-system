"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Forbidden } from "@/components/forbidden";
import { usePermissions } from "@/components/permission-provider";
import { KitchenLive } from "./kitchen-live";
import {
    KitchenIncidents,
    type IncidentDialogHandle,
} from "./kitchen-incidents";
import type { FulfillmentStation } from "./api";

export function StationWorkspace({
    station,
}: {
    station?: FulfillmentStation;
}) {
    const { can } = usePermissions();
    const selected =
        station ?? (can("fulfillment.kitchen.process") ? "BEP" : "BAR");
    const permission =
        selected === "BEP"
            ? "fulfillment.kitchen.process"
            : "fulfillment.bar.process";
    const [focused, focus] = useState(false);
    const incidents = useRef<IncidentDialogHandle>(null);
    useEffect(() => {
        if (focused) document.documentElement.dataset.stationFocus = "true";
        else delete document.documentElement.dataset.stationFocus;
        return () => {
            delete document.documentElement.dataset.stationFocus;
        };
    }, [focused]);
    useEffect(() => {
        if (!focused) return;
        function escape(event: KeyboardEvent) {
            if (
                event.key === "Escape" &&
                !document.querySelector("dialog[open]")
            )
                focus(false);
        }
        window.addEventListener("keydown", escape);
        return () => window.removeEventListener("keydown", escape);
    }, [focused]);
    if (!can(permission)) return <Forbidden />;
    return (
        <div
            className="station-workspace redesign-page"
            data-station={selected}
        >
            <header className="workspace-heading">
                <div>
                    <p className="role-label">
                        {selected === "BEP" ? "Trạm bếp" : "Trạm Bar"}
                    </p>
                    <h1>Phiếu chế biến</h1>
                    <p>
                        {selected === "BEP"
                            ? "Món ăn được phân đến trạm bếp."
                            : "Đồ uống được phân đến trạm bar."}
                    </p>
                </div>
                <div className="station-actions">
                    <Button
                        variant="outline"
                        aria-pressed={focused}
                        onClick={() => focus(!focused)}
                    >
                        {focused ? (
                            <Minimize2 size={17} aria-hidden="true" />
                        ) : (
                            <Maximize2 size={17} aria-hidden="true" />
                        )}
                        {focused ? "Thoát tập trung" : "Chế độ tập trung"}
                    </Button>
                    <KitchenIncidents ref={incidents} />
                </div>
            </header>
            <KitchenLive
                key={selected}
                permissions={[permission]}
                fixedStation={selected}
                onReportTicket={
                    can("fulfillment.incidents.report")
                        ? (ticket) => incidents.current?.open(String(ticket.id))
                        : undefined
                }
            />
        </div>
    );
}
