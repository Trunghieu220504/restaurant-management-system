"use client";
import { ValidatedInput } from "@/components/ui/validated-control";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { usePermissions } from "@/components/permission-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { LiveOrders } from "@/features/orders/live-orders";
import { OrderDirectory } from "@/features/orders/order-directory";
import { PlaceOrder } from "@/features/orders/place-order";
import { RefundPanel } from "@/features/billing/refund-panel";
import { IncidentPanel } from "@/features/kitchen/incident-panel";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import { Button } from "@/components/ui/button";
function OrderRoute() {
    const params = useSearchParams();
    const { can } = usePermissions();
    const { user } = useAuth();
    const view = params.get("view");
    const orderId = params.get("orderId") ?? undefined;
    const refunds =
        view === "refunds" &&
        ["request", "approve", "pay"].some((action) =>
            can("billing.refunds." + action),
        );
    const incidents =
        view === "incidents" && can("fulfillment.incidents.report");
    if (user && (refunds || incidents)) {
        return (
            <LiveQueryScope key={user.id}>
                <div className="grid gap-5">
                    <Link
                        className="justify-self-start text-sm underline"
                        href="/orders"
                    >
                        Về đơn hàng
                    </Link>
                    {refunds ? (
                        <RefundPanel key={orderId} orderId={orderId} />
                    ) : (
                        <OrderIncidents key={orderId} orderId={orderId} />
                    )}
                </div>
            </LiveQueryScope>
        );
    }
    if (user && view === "create")
        return (
            <LiveQueryScope key={user.id}>
                <PlaceOrder />
            </LiveQueryScope>
        );
    if (
        view === "work" ||
        orderId ||
        params.has("sessionId") ||
        params.has("tab")
    )
        return <LiveOrders key={params.toString()} />;
    return user ? (
        <LiveQueryScope key={user.id}>
            <OrderDirectory />
        </LiveQueryScope>
    ) : null;
}
function OrderIncidents({ orderId }: { orderId?: string }) {
    const [input, setInput] = useState(orderId ?? "");
    const [lookup, setLookup] = useState(
        orderId && /^[1-9][0-9]{0,18}$/.test(orderId) ? orderId : undefined,
    );
    return (
        <>
            <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    setLookup(input || undefined);
                }}
            >
                <label className="grid gap-1">
                    Mã đơn hàng
                    <ValidatedInput
                        className="min-h-11 rounded-md border bg-background px-3 py-2"
                        inputMode="numeric"
                        pattern="[1-9][0-9]*"
                        title="Nhập mã đơn bằng số nguyên dương, không bắt đầu bằng 0."
                        maxLength={19}
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                    />
                </label>
                <Button className="min-h-11" type="submit">
                    Tìm phiếu theo đơn
                </Button>
                <Button
                    className="min-h-11"
                    type="button"
                    variant="outline"
                    onClick={() => {
                        setInput("");
                        setLookup(undefined);
                    }}
                >
                    Xem tất cả đơn đang mở
                </Button>
            </form>
            <IncidentPanel key={lookup} orderId={lookup} />
        </>
    );
}
export default function OrdersPage() {
    return (
        <Suspense
            fallback={
                <div className="p-8 text-center text-sm text-gray-500">
                    Đang tải đơn hàng...
                </div>
            }
        >
            <OrderRoute />
        </Suspense>
    );
}
