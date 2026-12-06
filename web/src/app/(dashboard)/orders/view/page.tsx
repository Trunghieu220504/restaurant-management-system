"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { OrderDetails } from "@/features/orders/order-review";
import { OrderDirectory } from "@/features/orders/order-directory";
import { LiveQueryScope } from "@/lib/realtime/live-query";

function OrderViewRoute() {
    const { user } = useAuth();
    const { can } = usePermissions();
    const orderId = useSearchParams().get("orderId");

    if (!user) return null;
    if (!can("sales.orders.manage"))
        return <p role="status">Bạn không có quyền xem đơn hàng.</p>;
    if (
        orderId !== null &&
        (!/^[1-9][0-9]{0,18}$/.test(orderId) ||
            BigInt(orderId) > BigInt("9223372036854775807"))
    )
        return <p role="alert">Mã đơn hàng không hợp lệ.</p>;

    return (
        <LiveQueryScope key={user.id}>
            {orderId ? <OrderDetails orderId={orderId} /> : <OrderDirectory />}
        </LiveQueryScope>
    );
}

export default function OrderViewPage() {
    return (
        <Suspense fallback={<p role="status">Đang tải thông tin đơn hàng…</p>}>
            <OrderViewRoute />
        </Suspense>
    );
}
