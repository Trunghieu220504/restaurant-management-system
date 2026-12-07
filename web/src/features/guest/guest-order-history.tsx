import { useEffect, useState } from "react";
import { vietnamDateTime } from "@/lib/vietnam-date";
import type { components } from "@/lib/api/generated";
import { guestOrderStatuses } from "./guest-checkout";
import { guestHeaders } from "./guest-storage";

type OrderBatch = components["schemas"]["GuestOrderBatch"];

export function GuestOrderHistory({ client }: { client: string | null }) {
    const [orders, setOrders] = useState<OrderBatch[] | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!client) return;
        const headers = guestHeaders(client);
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout>;

        async function refresh() {
            let delay = 5000;
            try {
                const response = await fetch(
                    "/api/public/guest-access/batches",
                    {
                        headers,
                        cache: "no-store",
                        credentials: "same-origin",
                        signal: controller.signal,
                    },
                );
                if (controller.signal.aborted) return;
                if (response.status === 401 || response.status === 403) {
                    setOrders(null);
                    setError("Phiên bàn đã hết hiệu lực. Hãy quét mã mới.");
                    return;
                }
                if (response.status === 429) {
                    const seconds = Number(
                        response.headers.get("Retry-After") ?? 60,
                    );
                    delay =
                        1000 *
                        (Number.isFinite(seconds) ? Math.max(1, seconds) : 60);
                }
                if (!response.ok) throw new Error();
                const data: OrderBatch[] = await response.json();
                if (controller.signal.aborted) return;
                setOrders(data);
                setError("");
            } catch {
                if (controller.signal.aborted) return;
                setError("Chưa tải được đơn hàng. Đang thử lại.");
            }
            timer = setTimeout(refresh, delay);
        }

        void refresh();
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [client]);

    return (
        <section
            className="mx-auto max-w-3xl space-y-4 p-4"
            aria-labelledby="guest-orders-title"
        >
            <h2 id="guest-orders-title" className="text-xl font-semibold">
                Đơn hàng
            </h2>
            {!client ? (
                <p role="status">Đang kiểm tra kết nối với phiên bàn…</p>
            ) : error ? (
                <p role="alert" className="text-sm text-danger">
                    {error}
                </p>
            ) : !orders ? (
                <p role="status">Đang tải đơn hàng…</p>
            ) : orders.length === 0 ? (
                <p>Chưa có món nào được gọi qua QR trong phiên bàn này.</p>
            ) : null}
            {client &&
                orders?.map((batch) => (
                    <article
                        key={batch.id}
                        className="rounded-xl border bg-card p-4"
                    >
                        <h3 className="font-semibold">
                            Đợt gọi món ·{" "}
                            <time dateTime={batch.createdAt}>
                                {vietnamDateTime.format(
                                    new Date(batch.createdAt),
                                )}
                            </time>
                        </h3>
                        <ul className="mt-2 divide-y">
                            {batch.items.map((item) => (
                                <li
                                    key={JSON.stringify([
                                        item.name,
                                        item.variant,
                                        item.status,
                                    ])}
                                    className="flex flex-wrap items-start justify-between gap-2 py-3"
                                >
                                    <span className="min-w-0 break-words">
                                        <strong>
                                            {item.quantity} × {item.name}
                                        </strong>
                                        <span className="block text-sm text-muted-foreground">
                                            {item.variant}
                                        </span>
                                        {item.totalAmount != null && (
                                            <span className="block text-sm">
                                                {item.totalAmount.toLocaleString(
                                                    "vi-VN",
                                                )}{" "}
                                                đ
                                            </span>
                                        )}
                                    </span>
                                    <span className="rounded-md bg-muted px-2 py-1 text-sm font-medium">
                                        {guestOrderStatuses[item.status] ??
                                            "Đang cập nhật"}
                                    </span>
                                </li>
                            ))}
                        </ul>
                        {batch.totalAmount != null && (
                            <p className="border-t pt-2 font-semibold">
                                Giá trị đợt gọi món{" "}
                                {batch.totalAmount.toLocaleString("vi-VN")} đ
                            </p>
                        )}
                    </article>
                ))}
        </section>
    );
}
