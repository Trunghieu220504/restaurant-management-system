"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { money } from "@/components/ops/controls";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import {
    OperationError,
    readOperation,
} from "@/features/operations/operation-request";
import type { components } from "@/lib/api/generated";

type Order = components["schemas"]["OrderDetailView"];
type Orders = components["schemas"]["OpenOrdersPage"];
type Invoice = components["schemas"]["InvoiceView"];
const pageSize = 20;
const orderStatus: Record<string, string> = {
    MO: "Đang mở",
    DONG: "Đã hoàn thành",
    HUY: "Đã hủy",
};
const batchStatus: Record<string, string> = {
    CHO_XAC_NHAN: "Chờ xác nhận",
    DA_XAC_NHAN: "Đã xác nhận",
    DA_TU_CHOI: "Đã từ chối",
    DA_HUY: "Đã hủy",
};

export function OrderList() {
    const [page, setPage] = useState(0);
    const orders = useQuery({
        queryKey: ["order-review", "list", page],
        queryFn: ({ signal }) =>
            readOperation<Orders>(
                `/api/sales/orders/?page=${page}&pageSize=${pageSize}`,
                signal,
            ),
    });
    const result = orders.data;
    const more =
        result !== undefined && (page + 1) * pageSize < Number(result.total);

    return (
        <div className="space-y-5">
            <h1 className="text-2xl font-semibold">Đơn hàng đang mở</h1>
            {orders.isPending && <p role="status">Đang tải danh sách đơn…</p>}
            {orders.isError && (
                <p role="alert">
                    Không tải được danh sách đơn.{" "}
                    <Button
                        variant="outline"
                        onClick={() => void orders.refetch()}
                    >
                        Thử lại
                    </Button>
                </p>
            )}
            {result?.items.length === 0 && <p>Chưa có đơn đang mở.</p>}
            {result && (
                <ul className="divide-y rounded-lg border bg-card">
                    {result.items.map((order) => (
                        <li key={order.id}>
                            <Link
                                href={`/orders/view?orderId=${order.id}`}
                                className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-muted"
                            >
                                <span className="font-semibold">
                                    {order.code}
                                </span>
                                <span>
                                    {order.tableLabel ??
                                        order.customerName ??
                                        "Mang về"}
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
            {(page > 0 || more) && (
                <nav aria-label="Trang danh sách đơn" className="flex gap-2">
                    <Button
                        variant="outline"
                        disabled={page === 0}
                        onClick={() => setPage(page - 1)}
                    >
                        Trang trước
                    </Button>
                    <Button
                        variant="outline"
                        disabled={!more}
                        onClick={() => setPage(page + 1)}
                    >
                        Trang sau
                    </Button>
                </nav>
            )}
        </div>
    );
}

export function OrderDetails({ orderId }: { orderId: string }) {
    const detail = useQuery({
        queryKey: ["order-review", "detail", orderId],
        queryFn: ({ signal }) =>
            readOperation<Order>(`/api/sales/orders/${orderId}`, signal),
        refetchInterval: 5000,
    });
    const result = detail.data;

    return (
        <div className="max-w-4xl space-y-5">
            <Link
                href="/orders/view"
                className="inline-block text-sm underline"
            >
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
                            {result.order.tableLabel ??
                                result.order.customerName ??
                                "Mang về"}
                        </p>
                    </header>
                    <dl className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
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
                                                {portion.status === "DA_HUY" &&
                                                    batch.status ===
                                                        "DA_XAC_NHAN" && (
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
                </>
            )}
        </div>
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
        </div>
    );
}
