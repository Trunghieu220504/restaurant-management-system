"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/auth-provider";
import { CancelPendingOrder } from "./cancel-pending-order";
import { money } from "@/components/ops/controls";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import {
    OperationError,
    readOperation,
} from "@/features/operations/operation-request";
import type { components } from "@/lib/api/generated";

type Order = components["schemas"]["OrderDetailView"];
type Invoice = components["schemas"]["InvoiceView"];
const createdAt = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
});
const orderStatus: Record<string, string> = {
    MO: "Đang mở",
    DONG: "Đã hoàn thành",
    HUY: "Đã hủy",
};
const kitchenStatus: Record<string, string> = {
    MOI: "Đã vào hàng đợi",
    DANG_LAM: "Đang chế biến",
    SAN_SANG: "Chờ giao món",
    DA_GIAO: "Đã giao",
    DA_HUY: "Đã hủy phiếu",
};
const batchStatus: Record<string, string> = {
    CHO_XAC_NHAN: "Chờ xác nhận",
    DA_XAC_NHAN: "Đã xác nhận",
    DA_TU_CHOI: "Đã từ chối",
    DA_HUY: "Đã hủy",
};

export function OrderDetails({ orderId }: { orderId: string }) {
    const detail = useQuery({
        queryKey: ["order-review", "detail", orderId],
        queryFn: ({ signal }) =>
            readOperation<Order>(`/api/sales/orders/${orderId}`, signal),
        refetchInterval: 5000,
    });
    const result = detail.data;
    const { can } = usePermissions();
    const { user } = useAuth();
    const manager = user?.roles.includes("Manager");
    const kitchen = new Map(
        result?.context?.portions.map((portion) => [
            String(portion.portionId),
            portion.status,
        ]),
    );

    return (
        <div className="max-w-4xl space-y-5">
            <Link href="/orders" className="inline-block text-sm underline">
                Về danh sách đơn
            </Link>
            {detail.isPending && (
                <p role="status">Đang tải thông tin đơn hàng…</p>
            )}
            {detail.isError && (
                <p role="alert">
                    {detail.error instanceof OperationError &&
                    detail.error.status === 404
                        ? "Không tìm thấy đơn hàng."
                        : "Không tải được thông tin đơn hàng."}{" "}
                    <Button
                        variant="outline"
                        onClick={() => void detail.refetch()}
                    >
                        Thử lại
                    </Button>
                </p>
            )}
            {result && (
                <>
                    <header className="space-y-1">
                        <h1 className="text-2xl font-semibold">
                            Đơn hàng {result.order.code}
                        </h1>
                        <p className="text-muted-foreground">
                            {result.context?.currentTable ??
                                result.order.tableLabel ??
                                result.order.customerName ??
                                "Mang về"}
                        </p>
                    </header>
                    {result.order.status === "MO" && (
                        <div className="flex flex-wrap gap-2">
                            <Button asChild variant="outline">
                                <Link href={`/orders?orderId=${orderId}`}>
                                    Gọi thêm món
                                </Link>
                            </Button>
                            {can("billing.payments.collect") && (
                                <Button asChild>
                                    <Link
                                        href={`/orders/invoice?orderId=${orderId}`}
                                    >
                                        Hóa đơn / Thu tiền
                                    </Link>
                                </Button>
                            )}
                            {manager &&
                                result.batches.every(
                                    (batch) => batch.status !== "DA_XAC_NHAN",
                                ) && (
                                    <CancelPendingOrder
                                        orderId={orderId}
                                        code={result.order.code}
                                        onCancelled={() =>
                                            void detail.refetch()
                                        }
                                    />
                                )}
                        </div>
                    )}
                    <dl className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-3">
                        {result.order.createdAt && (
                            <div>
                                <dt className="text-sm text-muted-foreground">
                                    Thời gian tạo
                                </dt>
                                <dd className="mt-1">
                                    {createdAt.format(
                                        new Date(result.order.createdAt),
                                    )}
                                </dd>
                            </div>
                        )}
                        <div>
                            <dt className="text-sm text-muted-foreground">
                                Loại đơn
                            </dt>
                            <dd className="mt-1">
                                {result.order.type === "TAI_BAN"
                                    ? "Tại bàn"
                                    : "Mang về"}
                            </dd>
                        </div>
                        {result.context?.staff && (
                            <div>
                                <dt className="text-sm text-muted-foreground">
                                    Nhân viên tạo đơn
                                </dt>
                                <dd className="mt-1 break-words">
                                    {result.context.staff}
                                </dd>
                            </div>
                        )}
                        {result.order.customerName && (
                            <div>
                                <dt className="text-sm text-muted-foreground">
                                    Khách hàng
                                </dt>
                                <dd className="mt-1 break-words">
                                    {result.order.customerName}
                                </dd>
                            </div>
                        )}
                        {result.order.customerPhone && (
                            <div>
                                <dt className="text-sm text-muted-foreground">
                                    Số điện thoại
                                </dt>
                                <dd className="mt-1">
                                    {result.order.customerPhone}
                                </dd>
                            </div>
                        )}
                        <div>
                            <dt className="text-sm text-muted-foreground">
                                Trạng thái đơn hàng
                            </dt>
                            <dd className="mt-1 font-semibold">
                                {orderStatus[result.order.status] ??
                                    result.order.status}
                            </dd>
                        </div>
                        <OrderAmount orderId={orderId} detail={result} />
                    </dl>
                    {result.order.note && (
                        <section className="space-y-2 rounded-lg border bg-card p-4">
                            <h2 className="font-medium">Ghi chú đơn</h2>
                            <p className="whitespace-pre-wrap break-words text-sm">
                                {result.order.note}
                            </p>
                        </section>
                    )}

                    <section aria-label="Món đã gọi" className="space-y-3">
                        <h2 className="text-lg font-semibold">Món đã gọi</h2>
                        {!result.batches.length && <p>Đơn hàng chưa có món.</p>}
                        {result.batches.map((batch) => (
                            <section
                                key={batch.id}
                                className="rounded-lg border bg-card"
                            >
                                <header className="flex flex-wrap justify-between gap-2 border-b px-4 py-3">
                                    <h3 className="font-medium">
                                        Đợt {batch.number}
                                    </h3>
                                    <p className="text-sm text-muted-foreground">
                                        {batchStatus[batch.status] ??
                                            batch.status}
                                    </p>
                                </header>
                                <ul className="divide-y">
                                    {batch.portions.map((portion) => (
                                        <li
                                            key={portion.id}
                                            className="flex flex-wrap justify-between gap-2 px-4 py-3"
                                        >
                                            <div className="min-w-0">
                                                <p className="font-medium">
                                                    {portion.menuItemName}
                                                </p>
                                                <p className="text-sm text-muted-foreground">
                                                    {[
                                                        portion.variantName,
                                                        ...portion.optionNames,
                                                    ].join(" · ")}
                                                </p>
                                                {portion.note && (
                                                    <p className="text-sm break-words">
                                                        {portion.note}
                                                    </p>
                                                )}
                                                {kitchen.has(
                                                    String(portion.id),
                                                ) && (
                                                    <p className="text-sm text-muted-foreground">
                                                        {kitchenStatus[
                                                            kitchen.get(
                                                                String(
                                                                    portion.id,
                                                                ),
                                                            )!
                                                        ] ??
                                                            "Đã cập nhật tiến độ"}
                                                    </p>
                                                )}
                                                {portion.status ===
                                                    "DA_HUY" && (
                                                    <p className="text-sm">
                                                        Món đã hủy
                                                    </p>
                                                )}
                                            </div>
                                            <span className="tabular-nums">
                                                {money(
                                                    Number(portion.unitPrice),
                                                )}{" "}
                                                VND
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </section>
                    {manager && <OrderHistory orderId={orderId} />}
                </>
            )}
        </div>
    );
}

const activityLabels: Record<string, string> = {
    "sales.order.created": "Tạo đơn",
    "sales.order.updated": "Cập nhật đơn",
    "sales.order.closed": "Đóng đơn",
    "sales.order.cancelled": "Hủy đơn",
};

function OrderHistory({ orderId }: { orderId: string }) {
    const [open, setOpen] = useState(false);
    const history = useQuery({
        queryKey: ["order-review", "activity", orderId],
        enabled: open,
        queryFn: ({ signal }) =>
            readOperation<components["schemas"]["AuditLogPage"]>(
                `/api/audit/logs?sourceModule=Sales&entityType=DonHang&entityId=${orderId}&pageSize=20`,
                signal,
            ),
    });
    return (
        <details
            className="rounded-lg border bg-card p-4"
            onToggle={(event) => setOpen(event.currentTarget.open)}
        >
            <summary className="cursor-pointer font-medium">
                Nhật ký hoạt động gần đây
            </summary>
            {open && history.isLoading && (
                <p role="status" className="mt-3 text-sm">
                    Đang tải nhật ký…
                </p>
            )}
            {history.isError && (
                <p role="alert" className="mt-3 text-sm">
                    Không tải được nhật ký.{" "}
                    <button
                        className="underline"
                        onClick={() => void history.refetch()}
                    >
                        Thử lại
                    </button>
                </p>
            )}
            {history.data?.items.length === 0 && (
                <p className="mt-3 text-sm text-muted-foreground">
                    Chưa có nhật ký cho đơn này.
                </p>
            )}
            {history.data && (
                <ul className="mt-3 divide-y text-sm">
                    {history.data.items.map((event) => (
                        <li key={event.eventId} className="space-y-1 py-2">
                            <p className="font-medium">
                                {activityLabels[event.action] ?? event.action}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {createdAt.format(
                                    new Date(event.occurredAtUtc),
                                )}
                            </p>
                            {event.reason && (
                                <p className="break-words">{event.reason}</p>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </details>
    );
}

function OrderAmount({ orderId, detail }: { orderId: string; detail: Order }) {
    const { can } = usePermissions();
    const allowed =
        can("billing.payments.collect") || can("billing.waivers.approve");
    const invoice = useQuery({
        queryKey: ["order-review", "invoice", orderId],
        enabled: allowed,
        refetchInterval: 5000,
        queryFn: async ({ signal }) => {
            try {
                return await readOperation<Invoice>(
                    `/api/billing/orders/${orderId}/invoice`,
                    signal,
                );
            } catch (error) {
                if (error instanceof OperationError && error.status === 404)
                    return null;
                throw error;
            }
        },
    });
    const amount = invoice.data;
    const estimate =
        amount === null && detail.order.status === "MO"
            ? detail.batches
                  .filter(
                      (batch) =>
                          batch.status === "CHO_XAC_NHAN" ||
                          batch.status === "DA_XAC_NHAN",
                  )
                  .reduce((total, batch) => total + Number(batch.total), 0)
            : null;
    let display = "Đang tải…";
    if (!allowed) display = "Bạn không có quyền xem số tiền thanh toán.";
    else if (invoice.isError) display = "Chưa tải được hóa đơn.";
    else if (amount) display = `${money(Number(amount.due))} VND`;
    else if (estimate !== null) display = `${money(estimate)} VND`;
    else if (amount === null) display = "Chưa có hóa đơn";

    return (
        <div>
            <dt className="text-sm text-muted-foreground">
                {estimate === null ? "Khách còn phải trả" : "Tạm tính"}
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">{display}</dd>
            {amount && (
                <dd className="mt-1 text-xs tabular-nums text-muted-foreground">
                    Tổng phải thu {money(Number(amount.obligation))} VND · Đã
                    thu ròng {money(Number(amount.netCollected))} VND
                </dd>
            )}
        </div>
    );
}
