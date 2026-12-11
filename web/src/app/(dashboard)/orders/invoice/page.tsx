"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { InvoiceScreen } from "@/features/billing/invoice-screen";
import { LiveQueryScope } from "@/lib/realtime/live-query";

function InvoiceRoute() {
    const { user } = useAuth();
    const { can } = usePermissions();
    const orderId = Number(useSearchParams().get("orderId"));
    if (!user) return null;
    if (!can("billing.payments.collect") && !can("billing.waivers.approve"))
        return <p role="status">Bạn không có quyền xem hóa đơn.</p>;
    if (!Number.isSafeInteger(orderId) || orderId <= 0)
        return <p role="alert">Mã đơn hàng không hợp lệ.</p>;
    return (
        <LiveQueryScope key={user.id}>
            <InvoiceScreen key={orderId} orderId={orderId} />
        </LiveQueryScope>
    );
}

export default function InvoicePage() {
    return (
        <Suspense fallback={<p role="status">Đang tải hóa đơn…</p>}>
            <InvoiceRoute />
        </Suspense>
    );
}
