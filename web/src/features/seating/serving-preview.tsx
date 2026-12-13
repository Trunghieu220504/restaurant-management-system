"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
    ArrowRight,
    ChefHat,
    ClipboardCheck,
    CupSoda,
    Plus,
    ReceiptText,
} from "lucide-react";
import { usePermissions } from "@/components/permission-provider";
import { readOperation } from "@/features/operations/operation-request";
import type { FulfillmentTicket } from "@/features/kitchen/api";
import { canAccess } from "@/lib/auth/route-permissions";

export function ServingPreview() {
    const { can } = usePermissions();
    const serve = can("fulfillment.portions.serve");
    const ready = useQuery({
        queryKey: ["fulfillment", "serving-preview"],
        queryFn: ({ signal }) =>
            readOperation<{ tickets: FulfillmentTicket[] }>(
                "/api/fulfillment/snapshot",
                signal,
            ),
        enabled: serve,
        refetchInterval: 5000,
        retry: false,
    });
    const rows = ready.isError
        ? undefined
        : ready.data?.tickets.filter((ticket) => ticket.status === "SAN_SANG");
    return (
        <aside className="floor-side" aria-label="Ưu tiên phục vụ">
            {serve && (
                <section className="serving-preview">
                    <header>
                        <h2>Món chờ giao</h2>
                        <span className="workspace-count">
                            {rows ? rows.length : "—"}
                        </span>
                    </header>
                    {ready.isPending ? (
                        <p role="status">Đang tải món chờ giao…</p>
                    ) : ready.isError ? (
                        <p role="alert">
                            Chưa tải được món chờ giao. Hãy mở danh sách để thử
                            lại.
                        </p>
                    ) : rows?.length ? (
                        <ul>
                            {rows.slice(0, 4).map((ticket) => (
                                <li key={String(ticket.id)}>
                                    <span
                                        className="serving-dish-icon"
                                        aria-hidden="true"
                                    >
                                        {ticket.station === "BAR" ? (
                                            <CupSoda size={19} />
                                        ) : (
                                            <ChefHat size={19} />
                                        )}
                                    </span>
                                    <div>
                                        <strong>
                                            {ticket.dishName ??
                                                `Phiếu #${ticket.id}`}
                                        </strong>
                                        <small>
                                            {ticket.orderCode ??
                                                `Phiếu #${ticket.id}`}{" "}
                                            ·{" "}
                                            {ticket.station === "BAR"
                                                ? "Bar"
                                                : "Bếp"}
                                        </small>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p>Chưa có món chờ giao.</p>
                    )}
                    <Link className="workspace-primary-link" href="/service">
                        Mở danh sách phục vụ
                        <ArrowRight aria-hidden="true" size={16} />
                    </Link>
                </section>
            )}
            {(canAccess("/orders", can) || canAccess("/inventory", can)) && (
                <section className="floor-shortcuts">
                    <h2>Thao tác nhanh</h2>
                    {canAccess("/orders", can) && (
                        <>
                            <Link href="/orders">
                                <ReceiptText aria-hidden="true" size={18} />
                                Theo dõi đơn hàng
                                <ArrowRight aria-hidden="true" size={14} />
                            </Link>
                            {can("sales.orders.manage") && (
                                <Link href="/orders?view=create">
                                    <Plus aria-hidden="true" size={18} />
                                    Tạo đơn
                                    <ArrowRight aria-hidden="true" size={14} />
                                </Link>
                            )}
                        </>
                    )}
                    {canAccess("/inventory", can) && (
                        <Link href="/inventory">
                            <ClipboardCheck aria-hidden="true" size={18} />
                            Kiểm kê
                            <ArrowRight aria-hidden="true" size={14} />
                        </Link>
                    )}
                </section>
            )}
        </aside>
    );
}
